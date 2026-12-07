"""Silent Desktop Fast-Launcher and local repo-scanner server for MapGraph Studio.

1. Checks if the local MapGraph server is healthy on 127.0.0.1:4179/api/health.
2. If not, starts this script in --serve mode silently in the background.
3. Opens MapGraph Studio as a standalone app window (Edge/Chrome --app) or browser.
"""

from __future__ import annotations

import functools
import http.client
import http.server
import json
import os
import shutil
import socketserver
import subprocess
import sys
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path

# Allow large Cookie headers accumulated on shared loopback hosts (> 64KB default)
http.client._MAXLINE = 1048576

HOST = "127.0.1.79" if os.name == "nt" else "127.0.0.1"
PORT = 4179
URL = f"http://{HOST}:{PORT}"
HEALTH_URL = f"{URL}/api/health"
ROOT_DIR = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT_DIR / "dist"

IGNORED_DIRS = {
    ".git",
    ".gradle",
    ".dart_tool",
    ".flutter-plugins",
    ".expo",
    ".angular",
    ".svelte-kit",
    "node_modules",
    "dist",
    "dist-cli",
    "build",
    ".next",
    ".nuxt",
    "out",
    "target",
    "__pycache__",
    ".venv",
    "venv",
    "env",
    ".idea",
    ".vscode",
    "coverage",
    ".turbo",
    "bin",
    "obj",
    ".cache",
    "vendor",
    "Pods",
}

TEXT_EXTS = {
    "ts",
    "tsx",
    "js",
    "jsx",
    "mjs",
    "cjs",
    "py",
    "go",
    "rs",
    "cs",
    "java",
    "json",
    "md",
    "txt",
    "yml",
    "yaml",
    "toml",
    "sql",
    "html",
    "css",
    "scss",
    "bat",
    "sh",
}


def scan_local_repo(repo_path: str, max_files: int = 2000) -> dict:
    resolved = Path(repo_path).expanduser().resolve()
    if not resolved.exists() or not resolved.is_dir():
        raise ValueError(f"Directory not found: {resolved}")

    files: list[dict] = []
    for dirpath, dirnames, filenames in os.walk(resolved):
        dirnames[:] = sorted(d for d in dirnames if d not in IGNORED_DIRS)
        for fname in sorted(filenames):
            if len(files) >= max_files:
                break
            full = Path(dirpath) / fname
            rel = full.relative_to(resolved).as_posix()
            ext = full.suffix.lstrip(".").lower()
            entry: dict = {"path": rel}
            if ext in TEXT_EXTS or fname.lower() == "dockerfile":
                try:
                    if full.stat().st_size <= 130_000:
                        entry["content"] = full.read_text(encoding="utf-8", errors="ignore")
                except OSError:
                    pass
            files.append(entry)
        if len(files) >= max_files:
            break

    return {
        "repoName": resolved.name or "Repository",
        "rootPath": str(resolved),
        "files": files,
    }


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".svg": "image/svg+xml",
        ".json": "application/json; charset=utf-8",
        ".wasm": "application/wasm",
    }

    def log_message(self, format: str, *args: object) -> None:
        return

    def log_error(self, format: str, *args: object) -> None:
        return

    def _send_json(self, status: int, payload: dict) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        if self.path == "/api/health":
            self._send_json(200, {"status": "ok"})
            return
        if self.path == "/api/pick-folder":
            try:
                import tkinter as tk
                from tkinter import filedialog

                root = tk.Tk()
                root.withdraw()
                root.attributes("-topmost", True)
                chosen = filedialog.askdirectory(title="Select Local Repository Folder")
                root.destroy()
                self._send_json(200, {"path": chosen or ""})
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})
            return
        try:
            super().do_GET()
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            pass

    def do_POST(self) -> None:
        if self.path == "/api/scan-repo":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                body = self.rfile.read(length).decode("utf-8")
                data = json.loads(body or "{}")
                target = data.get("path", "")
                max_files = int(data.get("maxFiles", 400))
                if not target:
                    self._send_json(400, {"error": "Missing path"})
                    return
                result = scan_local_repo(target, max_files=max_files)
                self._send_json(200, result)
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})
            return
        self._send_json(404, {"error": "Not found"})


class ReusableTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def is_server_healthy() -> bool:
    try:
        with urllib.request.urlopen(HEALTH_URL, timeout=0.6) as resp:
            return resp.status == 200
    except (urllib.error.URLError, TimeoutError, OSError):
        return False


def serve_forever() -> None:
    if not DIST_DIR.exists():
        raise FileNotFoundError(f"Built dist directory not found: {DIST_DIR}")
    handler = functools.partial(QuietHandler, directory=str(DIST_DIR))
    with ReusableTCPServer((HOST, PORT), handler) as httpd:
        httpd.serve_forever()


def start_background_server() -> None:
    log_path = ROOT_DIR / ".mapgraph-server.log"
    python_exe = Path(sys.executable)
    pythonw_exe = python_exe.with_name("pythonw.exe")
    runner = str(pythonw_exe if pythonw_exe.is_file() else python_exe)

    creationflags = 0
    if os.name == "nt":
        creationflags = (
            getattr(subprocess, "DETACHED_PROCESS", 0x00000008)
            | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0x00000200)
            | getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
        )

    with log_path.open("a", encoding="utf-8") as log_file:
        subprocess.Popen(
            [runner, str(Path(__file__).resolve()), "--serve"],
            cwd=str(ROOT_DIR),
            stdin=subprocess.DEVNULL,
            stdout=log_file,
            stderr=log_file,
            creationflags=creationflags,
            close_fds=True,
        )


def open_app_window() -> None:
    candidates = [
        shutil.which("msedge"),
        shutil.which("chrome"),
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        os.path.expandvars(r"%LOCALAPPDATA%\Programs\Opera\opera.exe"),
    ]
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            subprocess.Popen(
                [candidate, f"--app={URL}", "--window-size=1440,900"],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return
    webbrowser.open(URL)


def main() -> int:
    if "--serve" in sys.argv:
        serve_forever()
        return 0

    if not is_server_healthy():
        start_background_server()
        deadline = time.monotonic() + 6.0
        while time.monotonic() < deadline:
            if is_server_healthy():
                break
            time.sleep(0.15)

    open_app_window()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
