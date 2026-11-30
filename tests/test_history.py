"""History import: built from the old season folders in Documents/CT (skipped if absent)."""

import os
from pathlib import Path

import pytest

from sic_engine.history import SEASONS, build_all, check_tables

CT = Path(os.environ.get("SIC_CT_DIR", Path(__file__).resolve().parents[3]))
present = all((CT / rel / "settings.py").exists() for rel, _ in SEASONS.values())


@pytest.mark.skipif(not present, reason=f"old season folders not found under {CT}")
def test_history_builds_cleanly_and_reproduces_every_final_table():
    imp = build_all(CT)
    assert imp.problems == []
    assert check_tables(imp) == []
    counts = imp.counts()
    assert counts["matches"] == 4 * 74
    assert counts["seasons"] == 4
    champions = {r["season"]: r["owner"] for r in imp.rows["honours"]
                 if r["competition"] == "IPL" and r["place"] == 1}
    assert champions[2026] == "Srini" and champions[2023] == "Firi"
