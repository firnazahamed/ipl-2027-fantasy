#!/usr/bin/env python3
"""Export the league's Google Sheets to CSV, so their data can move into Supabase.

Uses the same Google service account as the 2026 app; the key file is read in
place and never printed or copied. Run on your Mac:

    cd ~/Documents/CT/Summer-2027/sic-2027
    python3 -m pip install gspread        # once, if it isn't installed
    python3 scripts/export_sheets.py

Writes data/sheets/<sheet>/<tab>.csv (gitignored). Read-only: nothing in the
Sheets is changed. Reports any sheet the service account can't open.
"""

from __future__ import annotations

import csv
import re
import sys
import time
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
CT = REPO.parents[1]
OUT = REPO / "data" / "sheets"

SHEETS = {
    # Current-season sheets from the 2026 app's settings.py
    "2026_trades": "1LRGRU9ZYUA6XMQKR0maaaaXbv88RZy6Wp8Z2YpQVlQ8",
    "2026_unsold": "11W5lg-qqZdIO97iCdDDF6rlcyXStQDumMVYaNDDjl_k",
    "2026_price_list": "1Yj6Bx5RVyRhAvHSa55VDTghhrzc0RHx5nnpm0kQ2vfI",
    "2026_squads": "1LppmTsHXmr97cxYCo2rWNffKXNeATsrFR4MmbksQ1WA",
    "2025_trades": "1ZmtYLXSHLK_a1VBYFIFnV4aB8nSbrgz12kDWLegvHeQ",
    "2025_unsold": "1fjAAHr11yVIqSDvf6d1ifUx1OlrbamC3Q4pFtNfd7kY",
    "2024_trades": "1ETA4v6Lb6cIWaR1WPaBhwEIet2Og7yipSL4WLrNh7TU",
    "2024_unsold": "1TaBtVrQYrHdaYGrAGlA61fhs6e7bYVctaQ_CD8v1nKo",
    # History used by the 2026 Player Profile page
    "history_points": "1sJnoa6wxt7kn7TtzyfFrbWpBh3U3iUblqPX3JkqcOb8",
    "history_ownership": "1_euk8aJLKVaRp4OFe0FDaydgxMCu-gpZnSfTE0Hr6no",
    "2019_squads": "1d5ncP9PD1DhSg7Qmg3tgMBcbyLYLZ0_niiBjVxx4tU0",
    "2020_squads": "1FPJr7Abr02P3ZBU4aAG9GNVoMPn04YLzi6ltg2phrcc",
    "2021_squads": "1PhNDFueutzj7SNVJpbpGTJAgQL1iztdTYU1JbKNWLmQ",
    "2022_squads": "1OvwBDgzw7PwNpO9rFlQR3iV4bpGdpY_1WiwP2NvK31o",
    "2023_squads": "1RLMHNKf9U8RgPbkOvFxVWHY9-7T_EVA8ByXMfPIVi6M",
}


def credentials() -> Path:
    for folder in [CT / "Summer-2026" / "ipl-2026-fantasy" / "credentials", CT / "Summer-2025" / "ipl-2025-fantasy" / "credentials"]:
        keys = sorted(folder.glob("*.json")) if folder.exists() else []
        if keys:
            return keys[0]
    sys.exit("No service-account key found in Summer-2026/ipl-2026-fantasy/credentials/.")


def safe(name: str) -> str:
    return re.sub(r"[^\w.-]+", "_", name).strip("_") or "tab"


def main() -> None:
    try:
        import gspread
    except ImportError:
        sys.exit("gspread is not installed. Run:  python3 -m pip install gspread")

    gc = gspread.service_account(filename=str(credentials()))
    failed = []
    for label, key in SHEETS.items():
        try:
            book = gc.open_by_key(key)
        except Exception as e:  # no access, deleted, etc.
            failed.append(f"{label}: {type(e).__name__}")
            continue
        folder = OUT / label
        folder.mkdir(parents=True, exist_ok=True)
        tabs = book.worksheets()
        for ws in tabs:
            for attempt in range(4):
                try:
                    rows = ws.get_all_values()
                    break
                except gspread.exceptions.APIError as e:
                    if getattr(e, "response", None) is not None and e.response.status_code == 429 and attempt < 3:
                        time.sleep(15 * (attempt + 1))  # Sheets read quota: wait and retry
                    else:
                        raise
            with open(folder / f"{safe(ws.title)}.csv", "w", newline="", encoding="utf-8") as fh:
                csv.writer(fh).writerows(rows)
            time.sleep(1.1)  # stay under the 60 reads/minute quota
        print(f"  {label}: {len(tabs)} tabs")
    print(f"\nSaved to {OUT}")
    if failed:
        print("Could not open:\n  " + "\n  ".join(failed))


if __name__ == "__main__":
    main()
