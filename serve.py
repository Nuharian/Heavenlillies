"""Local server for Heavenlillies, plus the one-time download of its libraries.

The game is a web page, so it needs to be served over http:// rather than
opened as a file:// URL (browsers only grant webcam access to a "secure
context", and localhost counts as one).

Standard library only: no pip install, nothing to compile.

    python serve.py            fetch anything missing, serve, open a browser
    python serve.py --setup    just fetch the libraries and exit
    python serve.py --no-open  serve without opening a browser
"""

from __future__ import annotations

import http.server
import os
import shutil
import socket
import socketserver
import sys
import threading
import urllib.request
import webbrowser
from pathlib import Path

HERE = Path(__file__).resolve().parent
VENDOR = HERE / "vendor"

THREE_VERSION = "0.169.0"
TASKS_VISION_VERSION = "0.10.14"

THREE_CDN = f"https://unpkg.com/three@{THREE_VERSION}"
# three's postprocessing add-ons import each other by relative path, so the
# examples/jsm folder layout has to be kept exactly as it is upstream.
THREE_FILES = [
    "build/three.module.js",
    "examples/jsm/postprocessing/EffectComposer.js",
    "examples/jsm/postprocessing/Pass.js",
    "examples/jsm/postprocessing/MaskPass.js",
    "examples/jsm/postprocessing/ShaderPass.js",
    "examples/jsm/postprocessing/RenderPass.js",
    "examples/jsm/postprocessing/UnrealBloomPass.js",
    "examples/jsm/postprocessing/OutputPass.js",
    "examples/jsm/shaders/CopyShader.js",
    "examples/jsm/shaders/LuminosityHighPassShader.js",
    "examples/jsm/shaders/OutputShader.js",
]

MP_CDN = f"https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@{TASKS_VISION_VERSION}"
MP_FILES = [
    "vision_bundle.mjs",
    "wasm/vision_wasm_internal.js",
    "wasm/vision_wasm_internal.wasm",
    "wasm/vision_wasm_nosimd_internal.js",
    "wasm/vision_wasm_nosimd_internal.wasm",
]

MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
    "hand_landmarker/float16/latest/hand_landmarker.task"
)


def _reader_model_cache() -> Path | None:
    """The hand model Gesture Reader already downloaded, if it is there."""
    base = os.environ.get("LOCALAPPDATA") or os.environ.get("XDG_CACHE_HOME")
    root = Path(base) if base else Path.home() / ".cache"
    path = root / "gesture-reader" / "hand_landmarker.task"
    return path if path.exists() and path.stat().st_size > 1_000_000 else None


def _download(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    request = urllib.request.Request(url, headers={"User-Agent": "heavenlillies-setup"})
    with urllib.request.urlopen(request, timeout=60) as response, open(tmp, "wb") as f:
        shutil.copyfileobj(response, f)
    tmp.replace(dest)


def ensure_assets() -> None:
    """Fetch three.js, MediaPipe and the hand model into vendor/ (first run only)."""
    jobs: list[tuple[str, Path]] = []
    for name in THREE_FILES:
        jobs.append((f"{THREE_CDN}/{name}", VENDOR / "three" / name))
    for name in MP_FILES:
        jobs.append((f"{MP_CDN}/{name}", VENDOR / "mediapipe" / name))

    missing = [(url, dest) for url, dest in jobs if not dest.exists()]

    model = VENDOR / "mediapipe" / "hand_landmarker.task"
    if not model.exists():
        cached = _reader_model_cache()
        if cached:
            model.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(cached, model)
            print("Reused the hand model from Gesture Reader.")
        else:
            missing.append((MODEL_URL, model))

    if not missing:
        return

    print(f"First run: downloading {len(missing)} files (about 10 MB)...")
    for i, (url, dest) in enumerate(missing, 1):
        print(f"  [{i}/{len(missing)}] {dest.relative_to(VENDOR)}")
        try:
            _download(url, dest)
        except Exception as e:
            raise SystemExit(
                f"\nCould not download {url}\n  {e}\n"
                "Check your internet connection and run this again."
            ) from e
    print("Done.\n")


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".wasm": "application/wasm",
        ".task": "application/octet-stream",
        ".json": "application/json",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(HERE), **kwargs)

    def end_headers(self) -> None:
        # Always serve fresh code while developing the game.
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt: str, *args) -> None:
        if not str(args[1] if len(args) > 1 else "").startswith("2"):
            super().log_message(fmt, *args)  # only log problems


def _free_port(preferred: int = 8765) -> int:
    for port in range(preferred, preferred + 20):
        with socket.socket() as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
    return 0  # let the OS pick


def main(argv: list[str]) -> int:
    ensure_assets()
    if "--setup" in argv:
        return 0

    port = _free_port()
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.ThreadingTCPServer(("127.0.0.1", port), Handler) as httpd:
        port = httpd.server_address[1]
        url = f"http://localhost:{port}/"
        print(f"Heavenlillies is running at {url}")
        print("Allow camera access when the browser asks. Press Ctrl+C to stop.\n")
        if "--no-open" not in argv:
            threading.Timer(0.5, webbrowser.open, [url]).start()
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nBye.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
