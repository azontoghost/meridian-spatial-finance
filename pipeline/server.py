"""
Optional Local Re-Estimation Sidecar (Python stdlib http.server)
Listens on http://127.0.0.1:8765 and lets the Meridian web workbench trigger
Stages 03 -> 04 -> 05 (R + Stata 17 + Figures/Bundle) locally on demand.
"""

from __future__ import annotations

from http.server import BaseHTTPRequestHandler, HTTPServer
import json
from pathlib import Path
import subprocess
import sys


ROOT_DIR = Path(__file__).resolve().parents[1]
CONFIG_PATH = ROOT_DIR / "pipeline" / "config.json"
RSCRIPT_EXE = Path(r"C:\Program Files\R\R-4.5.2\bin\x64\Rscript.exe")
STATA_EXE = Path(r"C:\Program Files\Stata17\StataMP-64.exe")


def run_stages_3_to_5() -> dict[str, object]:
    # Export CSV inputs for R
    subprocess.run(
        [
            sys.executable,
            "-c",
            "import pandas as pd; "
            "pd.read_parquet('data/assets_owners.parquet').to_csv('data/_r_assets.csv', index=False); "
            "pd.read_parquet('data/asset_shocks_daily.parquet').to_csv('data/_r_shocks.csv', index=False); "
            "pd.read_parquet('data/market_returns_daily.parquet').to_csv('data/_r_market.csv', index=False)",
        ],
        cwd=ROOT_DIR,
        check=True,
    )
    subprocess.run([str(RSCRIPT_EXE), "--vanilla", "pipeline/r/03_spatial_agg.R"], cwd=ROOT_DIR, check=True)
    subprocess.run(
        [sys.executable, "-c", "import pandas as pd; pd.read_csv('data/firm_panel_weekly.csv').to_parquet('data/firm_panel_weekly.parquet', index=False)"],
        cwd=ROOT_DIR,
        check=True,
    )
    subprocess.run([str(STATA_EXE), "/e", "do", "pipeline/stata/04_econometrics.do"], cwd=ROOT_DIR, check=True)
    subprocess.run([sys.executable, "pipeline/python/05_generate_figures.py"], cwd=ROOT_DIR, check=True)
    return {"status": "ok", "message": "Re-estimated R Stage 03, Stata Stage 04, and empirical_bundle.json"}


class SidecarHandler(BaseHTTPRequestHandler):
    def _send_json(self, code: int, payload: dict[str, object]) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self._send_json(200, {"ok": True})

    def do_GET(self) -> None:
        if self.path == "/health":
            self._send_json(200, {"status": "ready", "r_available": RSCRIPT_EXE.exists(), "stata_available": STATA_EXE.exists()})
            return
        self._send_json(404, {"error": "Not found"})

    def do_POST(self) -> None:
        if self.path != "/rerun":
            self._send_json(404, {"error": "Not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length) if length > 0 else b"{}"
            patch = json.loads(raw.decode("utf-8"))
            cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
            for k in ("spatial_cutoff_km", "gpd_threshold_percentile", "buffer_km"):
                if k in patch:
                    cfg[k] = patch[k]
            CONFIG_PATH.write_text(json.dumps(cfg, indent=2), encoding="utf-8")
            result = run_stages_3_to_5()
            self._send_json(200, result)
        except Exception as exc:
            self._send_json(500, {"status": "error", "error": str(exc)})


def main() -> None:
    server = HTTPServer(("127.0.0.1", 8765), SidecarHandler)
    print("Meridian Local Re-Estimation Sidecar listening on http://127.0.0.1:8765")
    server.serve_forever()


if __name__ == "__main__":
    main()
