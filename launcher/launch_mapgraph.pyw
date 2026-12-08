"""Silent Desktop Fast-Launcher and local repo-scanner server for Masar.

1. Checks if the local Masar server is healthy on 127.0.1.79:4179/api/health.
2. If not, starts this script in --serve mode silently in the background.
3. Opens Masar as a standalone app window (Edge/Chrome --app) or browser.
"""

from __future__ import annotations

import base64
import functools
import glob
import http.client
import http.server
import json
import os
import re
import shutil
import socketserver
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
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


SYNTHETIC_LAYERS = {
    "01_Entrypoints_&_Runtime",
    "02_UI_&_Presentation",
    "03_Core_Logic_&_Engines",
    "04_Data_Types_&_Config",
    "05_Tests_&_Automation",
}


def detect_installed_apps() -> list[dict]:
    apps: list[dict] = []

    def first_existing(paths: list[str]) -> str | None:
        for p in paths:
            if not p:
                continue
            expanded = os.path.expandvars(p)
            if "*" in expanded:
                matches = sorted(glob.glob(expanded))
                if matches:
                    return matches[-1]
            elif Path(expanded).exists():
                return expanded
            else:
                found = shutil.which(expanded)
                if found:
                    return found
        return None

    specs = [
        ("vscode", "VS Code", "ide", [
            r"%LOCALAPPDATA%\Programs\Microsoft VS Code\Code.exe",
            r"%ProgramFiles%\Microsoft VS Code\Code.exe",
            "/Applications/Visual Studio Code.app",
            "code",
        ]),
        ("vscode-insiders", "VS Code Insiders", "ide", [
            r"%LOCALAPPDATA%\Programs\Microsoft VS Code Insiders\Code - Insiders.exe",
            r"%ProgramFiles%\Microsoft VS Code Insiders\Code - Insiders.exe",
            "/Applications/Visual Studio Code - Insiders.app",
            "code-insiders",
        ]),
        ("vscodium", "VSCodium", "ide", [
            r"%LOCALAPPDATA%\Programs\VSCodium\VSCodium.exe",
            r"%ProgramFiles%\VSCodium\VSCodium.exe",
            "/Applications/VSCodium.app",
            "codium",
        ]),
        ("cursor", "Cursor", "ide", [
            r"%LOCALAPPDATA%\Programs\cursor\Cursor.exe",
            r"%ProgramFiles%\Cursor\Cursor.exe",
            "/Applications/Cursor.app",
            "cursor",
        ]),
        ("windsurf", "Windsurf", "ide", [
            r"%LOCALAPPDATA%\Programs\Windsurf\Windsurf.exe",
            r"%ProgramFiles%\Windsurf\Windsurf.exe",
            "/Applications/Windsurf.app",
            "windsurf",
        ]),
        ("trae", "Trae", "ide", [
            r"%LOCALAPPDATA%\Programs\Trae\Trae.exe",
            r"%ProgramFiles%\Trae\Trae.exe",
            "/Applications/Trae.app",
            "trae",
        ]),
        ("zed", "Zed", "ide", [
            r"%LOCALAPPDATA%\Programs\Zed\Zed.exe",
            r"%LOCALAPPDATA%\Zed\Zed.exe",
            "/Applications/Zed.app",
            "zed",
        ]),
        ("antigravity", "Antigravity", "ide", [
            r"%LOCALAPPDATA%\Programs\Antigravity\Antigravity.exe",
            "/Applications/Antigravity.app",
            "agy",
        ]),
        ("sublime", "Sublime Text", "ide", [
            r"%ProgramFiles%\Sublime Text\subl.exe",
            r"%ProgramFiles%\Sublime Text 3\subl.exe",
            "/Applications/Sublime Text.app",
            "subl",
        ]),
        ("notepadpp", "Notepad++", "ide", [
            r"%ProgramFiles%\Notepad++\notepad++.exe",
            r"%ProgramFiles(x86)%\Notepad++\notepad++.exe",
            "notepad++",
        ]),
        ("pycharm", "PyCharm", "ide", [
            r"%ProgramFiles%\JetBrains\PyCharm*\bin\pycharm64.exe",
            r"%LOCALAPPDATA%\Programs\PyCharm*\bin\pycharm64.exe",
            "/Applications/PyCharm.app",
            "pycharm64",
            "pycharm",
        ]),
        ("webstorm", "WebStorm", "ide", [
            r"%ProgramFiles%\JetBrains\WebStorm*\bin\webstorm64.exe",
            r"%LOCALAPPDATA%\Programs\WebStorm*\bin\webstorm64.exe",
            "/Applications/WebStorm.app",
            "webstorm64",
            "webstorm",
        ]),
        ("idea", "IntelliJ IDEA", "ide", [
            r"%ProgramFiles%\JetBrains\IntelliJ IDEA*\bin\idea64.exe",
            r"%LOCALAPPDATA%\Programs\IntelliJ IDEA*\bin\idea64.exe",
            "/Applications/IntelliJ IDEA.app",
            "idea64",
            "idea",
        ]),
        ("goland", "GoLand", "ide", [
            r"%ProgramFiles%\JetBrains\GoLand*\bin\goland64.exe",
            r"%LOCALAPPDATA%\Programs\GoLand*\bin\goland64.exe",
            "/Applications/GoLand.app",
            "goland64",
            "goland",
        ]),
        ("rider", "Rider", "ide", [
            r"%ProgramFiles%\JetBrains\JetBrains Rider*\bin\rider64.exe",
            r"%LOCALAPPDATA%\Programs\Rider*\bin\rider64.exe",
            "/Applications/Rider.app",
            "rider64",
            "rider",
        ]),
        ("clion", "CLion", "ide", [
            r"%ProgramFiles%\JetBrains\CLion*\bin\clion64.exe",
            r"%LOCALAPPDATA%\Programs\CLion*\bin\clion64.exe",
            "/Applications/CLion.app",
            "clion64",
            "clion",
        ]),
        ("phpstorm", "PhpStorm", "ide", [
            r"%ProgramFiles%\JetBrains\PhpStorm*\bin\phpstorm64.exe",
            r"%LOCALAPPDATA%\Programs\PhpStorm*\bin\phpstorm64.exe",
            "/Applications/PhpStorm.app",
            "phpstorm64",
            "phpstorm",
        ]),
        ("android-studio", "Android Studio", "ide", [
            r"%ProgramFiles%\Android\Android Studio\bin\studio64.exe",
            r"%LOCALAPPDATA%\Programs\Android Studio\bin\studio64.exe",
            "/Applications/Android Studio.app",
            "studio64",
        ]),
        ("obsidian", "Obsidian", "notes", [
            r"%LOCALAPPDATA%\Programs\Obsidian\Obsidian.exe",
            r"%LOCALAPPDATA%\Obsidian\Obsidian.exe",
            "/Applications/Obsidian.app",
            "obsidian",
        ]),
    ]

    for app_id, app_name, kind, cands in specs:
        found = first_existing(cands)
        if found:
            apps.append({"id": app_id, "name": app_name, "kind": kind, "bin": found})

    wt_exe = shutil.which("wt") if os.name == "nt" else None
    apps.append({
        "id": "terminal",
        "name": "Windows Terminal" if wt_exe else "Terminal",
        "kind": "terminal",
        "bin": wt_exe or "terminal",
    })
    apps.append({"id": "explorer", "name": "File Explorer", "kind": "system", "bin": "explorer"})
    apps.append({"id": "default", "name": "Default App", "kind": "system", "bin": "default"})
    return apps


def compute_intended_disk_path(root_path: str, node_path: list[str]) -> tuple[Path, Path]:
    base = Path(root_path).expanduser().resolve()
    if not base.exists():
        raise ValueError(f"Base folder not found: {base}")

    if not node_path or len(node_path) <= 1:
        return base, base

    raw_parts = list(node_path[1:])
    if raw_parts and raw_parts[0] in SYNTHETIC_LAYERS:
        raw_parts = raw_parts[1:]

    clean_segments: list[str] = []
    for part in raw_parts:
        for seg in str(part).replace("\\", "/").split("/"):
            seg = seg.strip()
            if not seg or seg == ".":
                continue
            if seg == "..":
                raise ValueError("Path escapes base folder")
            if os.name == "nt" and any(ch in seg for ch in '<>:"|?*'):
                raise ValueError(f"Invalid Windows path character in '{seg}'")
            clean_segments.append(seg)

    if not clean_segments:
        return base, base

    target = base.joinpath(*clean_segments).resolve()
    # Prevent path traversal outside base folder
    target.relative_to(base)
    return base, target


def resolve_node_disk_path(root_path: str, node_path: list[str], label: str) -> Path:
    base, candidate = compute_intended_disk_path(root_path, node_path)
    if candidate.exists():
        return candidate

    # Expected non-synthetic segments from node_path so sibling repos (e.g. sibling-a vs sibling-b) never cross-match
    raw_parts = [p for p in node_path[1:] if p not in SYNTHETIC_LAYERS]
    expected_segs: list[str] = []
    for part in raw_parts[:-1]:
        for seg in str(part).replace("\\", "/").split("/"):
            seg = seg.strip().lower()
            if seg and seg != ".":
                expected_segs.append(seg)

    leaf_candidate = (base / label).resolve()
    try:
        leaf_candidate.relative_to(base)
        if leaf_candidate.exists() and (not expected_segs or any(s in str(leaf_candidate).lower() for s in expected_segs)):
            return leaf_candidate
    except ValueError:
        pass

    target_name = Path(label).name
    best_match: Path | None = None
    best_score = -1
    for dirpath, dirnames, filenames in os.walk(base):
        dirnames[:] = [d for d in dirnames if d not in IGNORED_DIRS]
        found_path: Path | None = None
        if target_name in filenames:
            found_path = Path(dirpath) / target_name
        elif target_name in dirnames:
            found_path = Path(dirpath) / target_name
        if found_path:
            rel_parts = {p.lower() for p in found_path.relative_to(base).parts[:-1]}
            score = sum(1 for s in expected_segs if s in rel_parts)
            # Reject cross-repo matches if node_path names a top folder missing from this candidate
            if expected_segs and expected_segs[0] not in rel_parts and best_match is None:
                continue
            if score > best_score:
                best_score = score
                best_match = found_path
                if score == len(expected_segs) and expected_segs:
                    return best_match

    if best_match is not None:
        return best_match

    raise ValueError(f"Path not found under {base}: {candidate.relative_to(base)}")


def _extract_verify_rel_segments(sample_paths: list[list[str]]) -> list[list[str]]:
    rels: list[list[str]] = []
    for node_path in sample_paths:
        if not node_path or len(node_path) <= 1:
            continue
        raw_parts = list(node_path[1:])
        if raw_parts and raw_parts[0] in SYNTHETIC_LAYERS:
            raw_parts = raw_parts[1:]
        segs: list[str] = []
        valid = True
        for part in raw_parts:
            for seg in str(part).replace("\\", "/").split("/"):
                seg = seg.strip()
                if not seg or seg == ".":
                    continue
                if seg == ".." or (os.name == "nt" and any(ch in seg for ch in '<>:"|?*')):
                    valid = False
                    break
                segs.append(seg)
            if not valid:
                break
        if valid and segs:
            rels.append(segs)
    return rels


def _candidate_matches(candidate: Path, root_lower: str, verify_rels: list[list[str]], is_priority: bool) -> bool:
    if not candidate.is_dir():
        return False
    name_matches = candidate.name.lower() == root_lower
    if name_matches:
        if not verify_rels:
            return True
        for segs in verify_rels:
            if candidate.joinpath(*segs).exists():
                return True
        # If none of the multi-segment sample files matched, fall back only if 1-segment match exists
        return False
    if is_priority:
        for segs in verify_rels:
            if len(segs) >= 2 and candidate.joinpath(*segs).exists():
                return True
    return False


def auto_detect_root(root_label: str, sample_paths: list[list[str]]) -> str | None:
    clean_label = root_label.strip().rstrip("/\\")
    if not clean_label or clean_label == "Empty Map":
        return None
    root_lower = clean_label.lower()
    verify_rels = _extract_verify_rel_segments(sample_paths)

    home = Path.home()
    priority_roots = [
        ROOT_DIR,
        ROOT_DIR.parent,
        ROOT_DIR.parent.parent,
        Path.cwd(),
        home / "Desktop",
        home / "Documents",
        home / "Projects",
        home / "Downloads",
        home,
    ]
    seen: set[str] = set()
    unique_priority: list[Path] = []
    for p in priority_roots:
        try:
            rp = p.resolve()
        except OSError:
            continue
        key = str(rp).lower()
        if key not in seen and rp.is_dir():
            seen.add(key)
            unique_priority.append(rp)

    for cand in unique_priority:
        if _candidate_matches(cand, root_lower, verify_rels, is_priority=True):
            return str(cand)

    # Bounded BFS starting with sibling active projects dir so neighboring repos resolve first
    search_bases = [
        ROOT_DIR.parent,
        ROOT_DIR.parent.parent,
        home / "Desktop",
        home / "Documents",
        home,
    ]
    queue: list[tuple[Path, int]] = []
    for sb in search_bases:
        try:
            rsb = sb.resolve()
            if rsb.is_dir():
                queue.append((rsb, 0))
        except OSError:
            pass

    checked = 0
    idx = 0
    while idx < len(queue) and checked < 1500:
        cur, depth = queue[idx]
        idx += 1
        if depth >= 3:
            continue
        try:
            with os.scandir(cur) as it:
                for entry in it:
                    if not entry.is_dir(follow_symlinks=False):
                        continue
                    if entry.name.startswith(".") or entry.name in IGNORED_DIRS:
                        continue
                    checked += 1
                    cp = Path(entry.path)
                    key = str(cp).lower()
                    if key not in seen:
                        seen.add(key)
                        if _candidate_matches(cp, root_lower, verify_rels, is_priority=False):
                            return str(cp)
                    if depth + 1 < 3:
                        queue.append((cp, depth + 1))
                    if checked >= 1500:
                        break
        except OSError:
            continue
    return None


VSCODE_FAMILY_IDS = {
    "vscode",
    "vscode-insiders",
    "vscodium",
    "cursor",
    "windsurf",
    "trae",
    "antigravity",
}
JETBRAINS_AND_ZED_IDS = {
    "zed",
    "pycharm",
    "webstorm",
    "idea",
    "goland",
    "rider",
    "clion",
    "phpstorm",
    "android-studio",
}


def resolve_node_disk_path_or_ancestor(
    root_path: str, node_path: list[str], label: str
) -> tuple[Path, bool]:
    try:
        return resolve_node_disk_path(root_path, node_path, label), False
    except ValueError:
        base, intended = compute_intended_disk_path(root_path, node_path)
        cursor = intended.parent
        while cursor != cursor.parent and len(str(cursor)) >= len(str(base)):
            if cursor.exists():
                return cursor, True
            cursor = cursor.parent
        return base, True


def _spawn_detached(args: list[str], cwd: Path) -> None:
    flags = (
        getattr(subprocess, "CREATE_NO_WINDOW", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
        if os.name == "nt"
        else 0
    )
    exe = args[0]
    if sys.platform == "darwin" and exe.endswith(".app"):
        subprocess.Popen(["open", "-a", exe, *args[1:]], cwd=str(cwd), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return
    launch_args = ["cmd.exe", "/c", *args] if (os.name == "nt" and exe.lower().endswith((".cmd", ".bat"))) else args
    subprocess.Popen(
        launch_args,
        cwd=str(cwd),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=flags,
        close_fds=True,
    )


def open_with_installed_app(
    app_id: str,
    target: Path,
    base_dir: Path | None = None,
    force_folder: bool = False,
    custom_bin: str | None = None,
    custom_name: str | None = None,
) -> str:
    apps = {a["id"]: a for a in detect_installed_apps()}
    folder = target if target.is_dir() else (base_dir if force_folder and base_dir else target.parent)
    workspace_dir = base_dir if (base_dir and base_dir.is_dir()) else folder

    if custom_bin:
        resolved_bin = Path(custom_bin).expanduser().resolve()
        if not resolved_bin.is_file():
            raise ValueError(f"Custom application not found: {resolved_bin}")
        open_item = folder if force_folder else target
        _spawn_detached([str(resolved_bin), str(open_item)], folder)
        return custom_name or resolved_bin.stem

    if app_id in VSCODE_FAMILY_IDS or app_id in JETBRAINS_AND_ZED_IDS or app_id in ("sublime", "notepadpp"):
        info = apps.get(app_id)
        if not info:
            raise ValueError(f"Application '{app_id}' is not installed or not found.")
        exe = info["bin"]
        if app_id == "notepadpp":
            args = [exe, str(folder if force_folder else target)]
        elif force_folder or target.is_dir():
            if app_id in VSCODE_FAMILY_IDS:
                args = [exe, "--new-window", str(folder)]
            elif app_id == "sublime":
                args = [exe, "-n", str(folder)]
            else:
                args = [exe, str(folder)]
        else:
            if app_id in VSCODE_FAMILY_IDS:
                args = [exe, "--new-window", str(workspace_dir), str(target)]
            elif app_id == "sublime":
                args = [exe, "-n", str(workspace_dir), str(target)]
            else:
                args = [exe, str(workspace_dir), str(target)]
        _spawn_detached(args, folder)
        return info["name"]

    if app_id == "obsidian":
        open_item = folder if force_folder else target
        uri = f"obsidian://open?path={urllib.parse.quote(str(open_item))}"
        if os.name == "nt":
            os.startfile(uri)  # type: ignore[attr-defined]
        else:
            webbrowser.open(uri)
        return "Obsidian"

    if app_id == "explorer":
        if os.name == "nt":
            if target.is_file() and not force_folder:
                subprocess.Popen(f'explorer.exe /select,"{target}"', close_fds=True)
            else:
                subprocess.Popen(["explorer.exe", str(folder)], close_fds=True)
        elif sys.platform == "darwin":
            subprocess.Popen(["open", "-R", str(target)] if (target.is_file() and not force_folder) else ["open", str(folder)])
        else:
            subprocess.Popen(["xdg-open", str(folder)])
        return "File Explorer"

    if app_id == "terminal":
        term_info = apps.get("terminal", {})
        if os.name == "nt":
            wt_bin = term_info.get("bin", "")
            if wt_bin and wt_bin != "terminal" and (Path(wt_bin).exists() or shutil.which("wt")):
                subprocess.Popen(
                    ["cmd.exe", "/c", "start", "", "wt.exe", "-d", str(folder)],
                    cwd=str(folder),
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                    close_fds=True,
                )
                return term_info.get("name", "Windows Terminal")
            ps_exe = (
                shutil.which("powershell.exe")
                or shutil.which("pwsh.exe")
                or r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe"
            )
            term_flags = getattr(subprocess, "CREATE_NEW_CONSOLE", 0x00000010) | getattr(
                subprocess, "CREATE_NEW_PROCESS_GROUP", 0x00000200
            )
            # Do NOT redirect stdin/stdout/stderr to DEVNULL: PowerShell -NoExit exits immediately on EOF stdin
            subprocess.Popen(
                [ps_exe, "-NoExit"],
                cwd=str(folder),
                creationflags=term_flags,
                close_fds=True,
            )
        elif sys.platform == "darwin":
            subprocess.Popen(["open", "-a", "Terminal", str(folder)])
        else:
            subprocess.Popen(["x-terminal-emulator", "--working-directory", str(folder)])
        return term_info.get("name", "Terminal")

    if app_id == "default":
        open_item = folder if force_folder else target
        if os.name == "nt":
            os.startfile(str(open_item))  # type: ignore[attr-defined]
        elif sys.platform == "darwin":
            subprocess.Popen(["open", str(open_item)])
        else:
            subprocess.Popen(["xdg-open", str(open_item)])
        return "Default App"

    raise ValueError(f"Unsupported app id: {app_id}")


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

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def _send_json(self, status: int, payload: dict) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        if self.path.startswith("/api/read-asset"):
            try:
                parsed = urllib.parse.urlparse(self.path)
                qs = urllib.parse.parse_qs(parsed.query)
                root_path = qs.get("rootPath", [""])[0]
                rel = qs.get("rel", [""])[0]
                if not root_path or not rel:
                    self._send_json(400, {"error": "Missing rootPath or rel"})
                    return
                base = Path(root_path).expanduser().resolve()
                target = (base / rel).resolve()
                target.relative_to(base)
                if not target.is_file():
                    self._send_json(404, {"error": "Asset not found"})
                    return
                ext = target.suffix.lower()
                mime_map = {
                    ".png": "image/png",
                    ".jpg": "image/jpeg",
                    ".jpeg": "image/jpeg",
                    ".webp": "image/webp",
                    ".gif": "image/gif",
                }
                ctype = mime_map.get(ext)
                if not ctype:
                    self._send_json(400, {"error": "Unsupported asset type"})
                    return
                raw = target.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})
            return
        if self.path == "/api/health":
            self._send_json(200, {"status": "ok"})
            return
        if self.path == "/api/installed-apps":
            self._send_json(200, {"apps": detect_installed_apps()})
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
        if self.path == "/api/pick-app":
            try:
                import tkinter as tk
                from tkinter import filedialog

                root = tk.Tk()
                root.withdraw()
                root.attributes("-topmost", True)
                filetypes = (
                    [("Applications", "*.exe *.cmd *.bat *.lnk"), ("All Files", "*.*")]
                    if os.name == "nt"
                    else [("All Files", "*")]
                )
                chosen = filedialog.askopenfilename(title="Select Application to Open With", filetypes=filetypes)
                root.destroy()
                clean = (chosen or "").strip()
                name = Path(clean).stem if clean else ""
                self._send_json(200, {"path": clean, "name": name})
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
        if self.path == "/api/check-path":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                data = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
                root_path = data.get("rootPath", "")
                node_path = data.get("nodePath", [])
                if not root_path:
                    self._send_json(200, {"exists": False, "rootExists": True, "resolvedPath": ""})
                    return
                base = Path(root_path).expanduser().resolve()
                if not base.exists() or not base.is_dir():
                    self._send_json(200, {"exists": False, "rootExists": False, "resolvedPath": ""})
                    return
                _, intended = compute_intended_disk_path(root_path, node_path)
                self._send_json(
                    200,
                    {
                        "exists": intended.exists(),
                        "rootExists": True,
                        "resolvedPath": str(intended),
                        "isDir": intended.is_dir() if intended.exists() else False,
                    },
                )
            except Exception as exc:
                self._send_json(400, {"rootExists": True, "error": str(exc)})
            return
        if self.path == "/api/auto-detect-root":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                data = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
                root_label = str(data.get("rootLabel", ""))
                sample_paths = data.get("samplePaths", [])
                detected = auto_detect_root(root_label, sample_paths if isinstance(sample_paths, list) else [])
                self._send_json(200, {"found": bool(detected), "rootPath": detected or ""})
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})
            return
        if self.path == "/api/create-on-disk":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                data = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
                root_path = data.get("rootPath", "")
                node_path = data.get("nodePath", [])
                kind = data.get("kind", "folder")
                content = data.get("content", "")
                if not root_path:
                    self._send_json(400, {"error": "No Base Folder linked."})
                    return
                _, target = compute_intended_disk_path(root_path, node_path)
                if kind == "folder" or kind == "root":
                    target.mkdir(parents=True, exist_ok=True)
                else:
                    target.parent.mkdir(parents=True, exist_ok=True)
                    if not target.exists():
                        if isinstance(content, str) and content:
                            target.write_bytes(content.encode("utf-8"))
                        else:
                            target.touch()
                self._send_json(200, {"ok": True, "created": str(target), "isDir": target.is_dir()})
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})
            return
        if self.path == "/api/read-file":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                data = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
                root_path = data.get("rootPath", "")
                node_path = data.get("nodePath", [])
                if not root_path:
                    self._send_json(400, {"error": "No Base Folder linked."})
                    return
                _, target = compute_intended_disk_path(root_path, node_path)
                if not target.exists():
                    self._send_json(200, {"exists": False, "path": str(target), "isBinary": False, "content": "", "sizeBytes": 0})
                    return
                if target.is_dir():
                    self._send_json(400, {"error": "Selected node is a folder, not a file."})
                    return
                st = target.stat()
                if st.st_size > 2 * 1024 * 1024:
                    self._send_json(400, {"error": f"File too large to edit inline ({st.st_size} bytes > 2 MB)."})
                    return
                raw_bytes = target.read_bytes()
                if b"\x00" in raw_bytes[:8192]:
                    self._send_json(200, {"exists": True, "path": str(target), "isBinary": True, "content": "", "sizeBytes": st.st_size})
                    return
                text = raw_bytes.decode("utf-8", errors="replace")
                self._send_json(200, {"exists": True, "path": str(target), "isBinary": False, "content": text, "sizeBytes": st.st_size, "modifiedMs": int(st.st_mtime * 1000)})
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})
            return
        if self.path == "/api/write-file":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                data = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
                root_path = data.get("rootPath", "")
                node_path = data.get("nodePath", [])
                content = data.get("content", "")
                if not root_path:
                    self._send_json(400, {"error": "No Base Folder linked."})
                    return
                _, target = compute_intended_disk_path(root_path, node_path)
                if target.exists() and target.is_dir():
                    self._send_json(400, {"error": "Cannot overwrite a folder with file content."})
                    return
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(str(content).encode("utf-8"))
                self._send_json(200, {"ok": True, "path": str(target), "sizeBytes": target.stat().st_size})
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})
            return
        if self.path == "/api/scaffold-tree":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                data = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
                root_path = data.get("rootPath", "")
                entries = data.get("entries", [])
                if not root_path:
                    self._send_json(400, {"error": "No Base Folder linked."})
                    return
                created_dirs = 0
                created_files = 0
                updated_files = 0
                skipped_existing = 0
                for entry in entries:
                    if not isinstance(entry, dict):
                        continue
                    node_path = entry.get("nodePath", [])
                    kind = entry.get("kind", "topic")
                    content = entry.get("content", "")
                    overwrite = bool(entry.get("overwriteExisting", False))
                    _, target = compute_intended_disk_path(root_path, node_path)
                    if kind in ("folder", "root"):
                        if not target.exists():
                            target.mkdir(parents=True, exist_ok=True)
                            created_dirs += 1
                    else:
                        if target.is_dir():
                            continue
                        target.parent.mkdir(parents=True, exist_ok=True)
                        if not target.exists():
                            target.write_bytes(str(content or "").encode("utf-8"))
                            created_files += 1
                        elif overwrite or (target.stat().st_size == 0 and content):
                            target.write_bytes(str(content or "").encode("utf-8"))
                            updated_files += 1
                        else:
                            skipped_existing += 1
                self._send_json(200, {"ok": True, "createdDirs": created_dirs, "createdFiles": created_files, "updatedFiles": updated_files, "skippedExisting": skipped_existing})
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})
            return
        if self.path == "/api/save-asset":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                data = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
                root_path = data.get("rootPath", "")
                file_name = str(data.get("fileName", "pasted.png"))
                b64 = str(data.get("dataBase64", ""))
                if not root_path or not b64:
                    self._send_json(400, {"error": "Missing rootPath or image data"})
                    return
                if b64.startswith("data:") and "," in b64:
                    b64 = b64.split(",", 1)[1]
                raw = base64.b64decode(b64)
                if len(raw) > 12 * 1024 * 1024:
                    self._send_json(400, {"error": "Image too large (> 12 MB)."})
                    return
                base = Path(root_path).expanduser().resolve()
                if not base.exists():
                    self._send_json(400, {"error": "Base folder not found."})
                    return
                assets_dir = (base / ".mapgraph-assets").resolve()
                assets_dir.relative_to(base)
                assets_dir.mkdir(parents=True, exist_ok=True)
                safe_name = re.sub(r"[^a-zA-Z0-9._-]", "-", Path(file_name).name) or "pasted.png"
                if Path(safe_name).suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp", ".gif"):
                    safe_name = f"{safe_name}.png"
                target = (assets_dir / safe_name).resolve()
                target.relative_to(assets_dir)
                target.write_bytes(raw)
                rel_path = f".mapgraph-assets/{safe_name}"
                asset_url = f"/api/read-asset?rootPath={urllib.parse.quote(str(base))}&rel={urllib.parse.quote(rel_path)}"
                self._send_json(200, {"ok": True, "relPath": rel_path, "url": asset_url})
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})
            return
        if self.path == "/api/export-pdf":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                data = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
                html_doc = str(data.get("html", ""))
                if not html_doc:
                    self._send_json(400, {"error": "Empty document HTML."})
                    return
                cands = [
                    shutil.which("msedge"),
                    shutil.which("chrome"),
                    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
                    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
                    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
                ]
                browser = next((c for c in cands if c and Path(c).is_file()), None)
                if not browser:
                    self._send_json(501, {"error": "Headless browser unavailable; use print dialog."})
                    return
                with tempfile.TemporaryDirectory() as td:
                    hp = Path(td) / "export.html"
                    pp = Path(td) / "export.pdf"
                    hp.write_text(html_doc, encoding="utf-8")
                    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if os.name == "nt" else 0
                    subprocess.run(
                        [
                            browser,
                            "--headless=new",
                            "--disable-gpu",
                            "--no-pdf-header-footer",
                            f"--print-to-pdf={pp}",
                            hp.as_uri(),
                        ],
                        timeout=25,
                        check=True,
                        stdin=subprocess.DEVNULL,
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        creationflags=flags,
                    )
                    pdf_bytes = pp.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "application/pdf")
                self.send_header("Content-Length", str(len(pdf_bytes)))
                self.end_headers()
                self.wfile.write(pdf_bytes)
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})
            return
        if self.path == "/api/open-with":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                body = self.rfile.read(length).decode("utf-8")
                data = json.loads(body or "{}")
                app_id = data.get("appId", "default")
                custom_bin = data.get("customBin")
                custom_name = data.get("customName")
                root_path = data.get("rootPath", "")
                node_path = data.get("nodePath", [])
                label = data.get("label", "")
                open_as_folder = bool(data.get("openAsFolder", False))
                if not root_path:
                    self._send_json(400, {"error": "No Base Folder linked to this map yet."})
                    return
                base_dir = Path(root_path).expanduser().resolve()
                if not base_dir.exists():
                    self._send_json(400, {"error": f"Base folder not found: {base_dir}"})
                    return
                if open_as_folder and len(node_path) <= 1:
                    resolved_target, is_fallback = base_dir, False
                else:
                    resolved_target, is_fallback = resolve_node_disk_path_or_ancestor(root_path, node_path, label)
                launched = open_with_installed_app(
                    app_id,
                    resolved_target,
                    base_dir=base_dir,
                    force_folder=open_as_folder,
                    custom_bin=custom_bin,
                    custom_name=custom_name,
                )
                self._send_json(200, {"ok": True, "opened": str(resolved_target), "isFallback": is_fallback, "app": launched})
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
