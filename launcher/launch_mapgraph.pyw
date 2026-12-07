"""Fast desktop launcher and local repo-scanner server for MapGraph Studio."""

from __future__ import annotations

import functools
import http.server
import json
import os
import shutil
import socket
import socketserver
import subprocess
import sys
import time
import webbrowser
from pathlib import Path

HOST = "127.0.0.1"
PORT = 4179
ROOT_DIR = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT_DIR / "dist"

IGNORED_DIRS = {
    ".git",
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


def scan_local_repo(repo_path: str, max_files: int = 400) -> dict:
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

    def _send_json(self, status: int, payload: dict) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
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
        super().do_GET()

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


def is_port_open(host: str, port: int) -> bool:
    try:
        with socket.create_connection((host, port), timeout=0.25):
            return True
    except OSError:
        return False


def serve_forever() -> None:
    if not DIST_DIR.exists():
        raise FileNotFoundError(f"Built dist directory not found: {DIST_DIR}")
    handler = functools.partial(QuietHandler, directory=str(DIST_DIR))
    with ReusableTCPServer((HOST, PORT), handler) as httpd:
        httpd.serve_forever()


def find_app_browser() -> str | None:
    candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        os.path.expandvars(r"%LOCALAPPDATA%\Programs\Opera\opera.exe"),
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    ]
    for path in candidates:
        if os.path.exists(path):
            return path
    return shutil.which("msedge") or shutil.which("chrome")


def open_app_window(url: str) -> None:
    browser = find_app_browser()
    if browser:
        creation_flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        subprocess.Popen(
            [browser, f"--app={url}", "--window-size=1440,900"],
            creationflags=creation_flags,
        )
    else:
        webbrowser.open(url)


def main() -> None:
    if "--serve" in sys.argv:
        serve_forever()
        return

    url = f"http://{HOST}:{PORT}"

    if not is_port_open(HOST, PORT):
        creation_flags = getattr(subprocess, "CREATE_NO_WINDOW", 0) | getattr(
            subprocess, "DETACHED_PROCESS", 0
        )
        subprocess.Popen(
            [sys.executable, str(Path(__file__).resolve()), "--serve"],
            cwd=str(ROOT_DIR),
            creationflags=creation_flags,
            close_fds=True,
        )
        for _ in range(30):
            if is_port_open(HOST, PORT):
                break
            time.sleep(0.1)

    open_app_window(url)


if __name__ == "__main__":
    main()
