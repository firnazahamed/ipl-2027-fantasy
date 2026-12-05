"""What the 2027 jobs share: settings, Supabase's REST API (secret key), and ESPNcricinfo
pages through ScraperAPI. Standard library only, so the Cloud Run image stays tiny.

Settings come from the environment (Cloud Run: Secret Manager) or ./.env on a Mac:
    SUPABASE_URL, SUPABASE_SECRET_KEY, SCRAPER_API_KEY
    SITE_URL, REVALIDATE_SECRET   (optional: tell the website to refresh after a change)
Keys are never printed.
"""

from __future__ import annotations

import json
import os
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO))

try:
    import certifi
    SSL = ssl.create_default_context(cafile=certifi.where())
except ImportError:
    SSL = ssl.create_default_context()


def setting(name: str, required: bool = True) -> str:
    value = os.environ.get(name, "").strip()
    env = REPO / ".env"
    if not value and env.exists():
        for line in env.read_text().splitlines():
            if line.strip().startswith(f"{name}="):
                value = line.split("=", 1)[1].split(" #")[0].strip().strip("'\"")
    if required and not value:
        sys.exit(f"{name} is not set (environment or .env).")
    return value


class DbError(RuntimeError):
    pass


class Supabase:
    """Just enough of PostgREST for the jobs. Uses the secret key, which bypasses row-level security."""

    PAGE = 1000

    def __init__(self, url: str | None = None, key: str | None = None, dry_run: bool = False):
        self.base = (url or setting("SUPABASE_URL")).rstrip("/") + "/rest/v1/"
        key = key or setting("SUPABASE_SECRET_KEY")
        self.headers = {"apikey": key, "Content-Type": "application/json"}
        if key.startswith("eyJ"):
            self.headers["Authorization"] = f"Bearer {key}"
        self.dry_run = dry_run
        self.writes: list[str] = []

    def _call(self, method: str, path: str, body=None, prefer: str | None = None):
        headers = dict(self.headers)
        if prefer:
            headers["Prefer"] = prefer
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.base + path, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=120, context=SSL) as resp:
                raw = resp.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            raise DbError(f"{method} {path.split('?')[0]}: HTTP {e.code}: {e.read().decode()[:400]}") from None

    def get(self, table: str, **filters) -> list[dict]:
        """filters: column=value (eq), or column=("in", [...]) / ("lte", x) / ("is", "null")."""
        q = {"select": filters.pop("select", "*")}
        if "order" in filters:
            q["order"] = filters.pop("order")
        for col, v in filters.items():
            if isinstance(v, tuple):
                op, arg = v
                q[col] = f"in.({','.join(map(str, arg))})" if op == "in" else f"{op}.{arg}"
            else:
                q[col] = f"eq.{v}"
        rows: list[dict] = []
        for offset in range(0, 10**7, self.PAGE):
            page = self._call("GET", f"{table}?{urllib.parse.urlencode(q)}&limit={self.PAGE}&offset={offset}")
            rows += page
            if len(page) < self.PAGE:
                return rows
        return rows

    def upsert(self, table: str, rows: list[dict], on_conflict: str) -> None:
        if not rows:
            return
        self.writes.append(f"upsert {table} x{len(rows)}")
        if self.dry_run:
            return
        for i in range(0, len(rows), 500):
            self._call("POST", f"{table}?on_conflict={urllib.parse.quote(on_conflict, safe=',')}", rows[i:i + 500],
                       prefer="resolution=merge-duplicates,return=minimal")

    def patch(self, table: str, values: dict, **eq) -> None:
        self.writes.append(f"patch {table} {eq}")
        if self.dry_run:
            return
        q = urllib.parse.urlencode({k: f"eq.{v}" for k, v in eq.items()})
        self._call("PATCH", f"{table}?{q}", values, prefer="return=minimal")

    def delete(self, table: str, **eq) -> None:
        self.writes.append(f"delete {table} {eq}")
        if self.dry_run:
            return
        q = urllib.parse.urlencode({k: f"eq.{v}" for k, v in eq.items()})
        self._call("DELETE", f"{table}?{q}", prefer="return=minimal")

    def insert(self, table: str, row: dict) -> dict | None:
        self.writes.append(f"insert {table}")
        if self.dry_run:
            return None
        out = self._call("POST", table, row, prefer="return=representation")
        return out[0] if out else None


def fetch_espn(url: str, key: str | None = None, tries: int = 3) -> bytes:
    """An ESPNcricinfo page through ScraperAPI (ESPN blocks plain requests from cloud servers)."""
    key = key or setting("SCRAPER_API_KEY")
    proxied = "https://api.scraperapi.com/?" + urllib.parse.urlencode({"api_key": key, "url": url})
    last = ""
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(proxied, timeout=90, context=SSL) as resp:
                return resp.read()
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code}"
        except Exception as e:  # network errors
            if "CERTIFICATE_VERIFY_FAILED" in str(e):
                sys.exit("SSL certificates missing for this Python. Run:  python3 -m pip install certifi")
            last = type(e).__name__
        time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"could not fetch {url} through ScraperAPI ({last})")


def tell_site_to_refresh() -> str:
    site, secret = setting("SITE_URL", required=False), setting("REVALIDATE_SECRET", required=False)
    if not site or not secret:
        return "site refresh skipped (SITE_URL / REVALIDATE_SECRET not set)"
    req = urllib.request.Request(site.rstrip("/") + "/api/revalidate", method="POST",
                                 headers={"Authorization": f"Bearer {secret}"})
    try:
        with urllib.request.urlopen(req, timeout=30, context=SSL) as resp:
            return f"site refreshed ({resp.status})"
    except Exception as e:
        return f"site refresh failed ({type(e).__name__})"
