"""Point d'entrée: `python -m smartwaste demo` ou `python -m smartwaste live`."""
from __future__ import annotations

import argparse
import os
import threading
import webbrowser


def main() -> None:
    ap = argparse.ArgumentParser(prog="python -m smartwaste")
    ap.add_argument("mode", choices=["demo", "live"],
                    help="demo: capteurs simulés intégrés, sans broker. live: lit les capteurs via MQTT.")
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--host", default="127.0.0.1", help="0.0.0.0 pour ouvrir l'application aux téléphones du même réseau")
    ap.add_argument("--no-browser", action="store_true")
    args = ap.parse_args()

    os.environ["DEMO"] = "1" if args.mode == "demo" else "0"
    url = f"http://127.0.0.1:{args.port}"
    if not args.no_browser:
        threading.Timer(2.0, lambda: webbrowser.open(url)).start()
    print(f"Kòkòlita démarre en mode {args.mode}. Ouvre {url}  (Ctrl+C pour arrêter)")

    import uvicorn
    uvicorn.run("smartwaste.api:app", host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
