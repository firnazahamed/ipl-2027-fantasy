#!/usr/bin/env python3
"""Download the final tables and running totals for 2018-2026 that the old honour board
showed (Cloud Storage bucket "ipl-seasons"), so seasons before 2023 get a page too.

Uses the same service account as export_sheets.py; the key is read in place and never
printed. Needs only google-auth, which gspread already installed. Run on your Mac:

    cd ~/Documents/CT/Summer-2027/sic-2027
    python3 scripts/export_past_seasons.py

Writes data/past_seasons/<year>_standings.csv and <year>_cumsum.csv. Read-only.
"""

from __future__ import annotations

import sys
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from export_sheets import REPO, credentials  # noqa: E402

BUCKET = "ipl-seasons"
OUT = REPO / "data" / "past_seasons"


def main() -> None:
    try:
        from google.auth.transport.requests import AuthorizedSession
        from google.oauth2 import service_account
    except ImportError:
        sys.exit("google-auth is missing. Run:  python3 -m pip install gspread")

    creds = service_account.Credentials.from_service_account_file(
        str(credentials()), scopes=["https://www.googleapis.com/auth/devstorage.read_only"])
    s = AuthorizedSession(creds)
    OUT.mkdir(parents=True, exist_ok=True)
    got, missing = [], []
    for year in range(2018, 2027):
        for kind in ("standings", "cumsum"):
            name = f"{year}_{kind}.csv"
            url = f"https://storage.googleapis.com/storage/v1/b/{BUCKET}/o/{urllib.parse.quote(name, safe='')}?alt=media"
            r = s.get(url, timeout=60)
            if r.status_code == 200:
                (OUT / name).write_bytes(r.content)
                got.append(name)
            else:
                missing.append(f"{name} (HTTP {r.status_code})")
    print(f"Saved {len(got)} files to {OUT}")
    if missing:
        print("Not found or not allowed:", ", ".join(missing))


if __name__ == "__main__":
    main()
