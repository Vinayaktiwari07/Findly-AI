"""Local server. Use the matching database for the chosen engine."""

import os, socket, threading, time, webbrowser
from pathlib import Path

root = Path(__file__).resolve().parent
os.chdir(root)
os.environ.setdefault("HF_HOME", str(root / "data" / "huggingface"))
ai = os.getenv("FINDLY_ENGINE") == "clip"
if ai:
    os.environ.setdefault(
        "DATABASE_URL",
        "sqlite:///" + (root / "data" / "findly-clip.sqlite3").as_posix(),
    )
from server.main import app
from server import rank
import uvicorn


def main():
    if ai:
        print(
            "Loading CLIP. The first run downloads pretrained weights. Keep this window open.",
            flush=True,
        )
        rank.classes()
    sock = socket.socket()
    try:
        sock.bind(("127.0.0.1", 8866))
    except OSError:
        sock.bind(("127.0.0.1", 0))
    url = "http://127.0.0.1:" + str(sock.getsockname()[1]) + "/"
    print("Findly AI is starting at " + url + "\nPress Ctrl+C to stop.", flush=True)
    server = uvicorn.Server(uvicorn.Config(app, log_level="warning"))

    def open_tab():
        for _ in range(200):
            if server.started:
                webbrowser.open(url)
                return
            time.sleep(0.1)

    threading.Thread(target=open_tab, daemon=True).start()
    server.run(sockets=[sock])


if __name__ == "__main__":
    main()
