"""Owner and admin actions (migration 004), run against a real Postgres.

Needs a database with the Supabase auth stub (tests/db_stub.sql), migrations 001-004 and
the history import loaded. Point SIC_TEST_PSQL at a psql command for it, for example
    SIC_TEST_PSQL="psql -h /tmp/pg -p 5499 -X -q sic4"
Skipped otherwise. Each test runs in a transaction that is rolled back.
"""

from __future__ import annotations

import json
import os
import shlex
import subprocess
import uuid

import pytest

PSQL = os.environ.get("SIC_TEST_PSQL")
pytestmark = pytest.mark.skipif(not PSQL, reason="set SIC_TEST_PSQL to run database tests")

FIRI = str(uuid.UUID(int=1))   # admin
SRINI = str(uuid.UUID(int=2))
STRANGER = str(uuid.UUID(int=3))

# A live 2027 season built from 2026: same owners, roles and week-1 squads.
SETUP = f"""
insert into seasons (year, status, rules) select 2027, 'live', rules from seasons where year = 2026;
insert into season_owners select 2027, owner, team_name from season_owners where season = 2026;
insert into weeks (season, week_no, label, lock_at) values
  (2027, 1, 'Week 1', now() - interval '1 day'),
  (2027, 2, 'Week 2', now() + interval '2 days'),
  (2027, 3, 'Week 3', now() + interval '9 days');
insert into season_players (season, player_id, ipl_team, role, overseas, price, sold_at_auction, in_unsold_pool)
  select 2027, player_id, ipl_team, role, overseas, price, sold_at_auction, in_unsold_pool from season_players where season = 2026;
insert into squad_players (season, owner, player_id, from_week, how)
  select 2027, owner, player_id, 1, 'auction' from lineups where season = 2026 and week_no = 1;
insert into auth.users values ('{FIRI}', 'firi@example.com'), ('{SRINI}', 'srini@example.com'), ('{STRANGER}', 'x@example.com');
update owners set email = 'firi@example.com' where handle = 'Firi';
update owners set email = 'SRINI@example.com' where handle = 'Srini';
"""


def run(sql: str, user: str | None = None, email: str | None = None) -> str:
    """Run SQL after SETUP inside one rolled-back transaction, as `user` if given."""
    claims = json.dumps({"sub": user, "email": email, "role": "authenticated"}) if user else "{}"
    as_user = (f"set local role authenticated; select set_config('request.jwt.claims', '{claims}', true);"
               if user else "")
    script = f"begin;\n{SETUP}\n{as_user}\n{sql.rstrip().rstrip(';')};\nrollback;\n"
    p = subprocess.run(shlex.split(PSQL) + ["-At", "-v", "ON_ERROR_STOP=1"], input=script,
                       capture_output=True, text=True)
    if p.returncode:
        err = [l for l in p.stderr.splitlines() if "ERROR" in l]
        raise RuntimeError(err[0] if err else p.stderr.strip() or "psql failed")
    return "\n".join(l for l in p.stdout.splitlines() if l and not l.startswith(("INSERT", "UPDATE", "SET")))


def claim(user, email):
    return f"select set_config('request.jwt.claims', '{json.dumps({'sub': user, 'email': email})}', true); select claim_owner();"


def srini_squad():
    return run("select string_agg(player_id, ',') from squad(2027, 'Srini', 2);").split(",")


def roles(ids):
    out = run(f"select player_id || ':' || coalesce(role,'') || ':' || coalesce(overseas::text,'') from season_players "
              f"where season = 2027 and player_id in ({','.join(repr(i) for i in ids)})")
    return {l.split(":")[0]: (l.split(":")[1], l.split(":")[2] == "true") for l in out.splitlines()}


def valid_xi():
    """Pick 11 from Srini's squad that satisfy 6 bat / 5 bowl / 1 WK / max 4 overseas."""
    squad = srini_squad()
    r = roles(squad)
    from itertools import combinations
    for xi in combinations(squad, 11):
        rs = [r.get(p, ("", False)) for p in xi]
        bat = sum(x[0] in ("BAT", "WK", "AR") for x in rs); bowl = sum(x[0] in ("BOWL", "AR") for x in rs)
        wk = sum(x[0] == "WK" for x in rs); os_ = sum(x[1] for x in rs)
        if bat >= 6 and bowl >= 5 and wk >= 1 and os_ <= 4:
            return list(xi)
    raise AssertionError("no valid XI in Srini's squad")


def arr(xs):
    return "array[" + ",".join(f"'{x}'" for x in xs) + "]"


# ── Sign-in ──────────────────────────────────────────────────────────────────

def test_claim_links_owner_by_email_case_insensitively():
    assert run("select claim_owner();", SRINI, "srini@example.com").splitlines()[-1] == "Srini"


def test_claim_unknown_email_gets_nothing():
    assert run("select coalesce(claim_owner(), 'none');", STRANGER, "x@example.com").splitlines()[-1] == "none"


def test_anon_cannot_call_owner_functions():
    with pytest.raises(RuntimeError, match="permission denied"):
        run("set local role anon; select claim_owner();")


# ── Lineups ──────────────────────────────────────────────────────────────────

def test_submit_valid_lineup_writes_15_rows():
    xi = valid_xi()
    out = run(f"select claim_owner(); select submit_lineup(2027, 2, {arr(xi)})::text;"
              "select count(*) || ' ' || string_agg(distinct slot, ',' order by slot) from lineups where season=2027 and week_no=2 and owner='Srini';",
              SRINI, "srini@example.com")
    assert out.splitlines()[-1] == "15 BENCH,C,VC,XI"
    assert json.loads(out.splitlines()[-2])["captain"] == xi[0]


def test_locked_week_is_refused():
    with pytest.raises(RuntimeError, match="Week 1 is locked"):
        run(f"select claim_owner(); select submit_lineup(2027, 1, {arr(valid_xi())});", SRINI, "srini@example.com")


def test_player_outside_squad_is_refused():
    xi = valid_xi()[:10] + [run("select player_id from squad(2027, 'Firi', 2) limit 1;")]
    with pytest.raises(RuntimeError, match="Not in your week 2 squad"):
        run(f"select claim_owner(); select submit_lineup(2027, 2, {arr(xi)});", SRINI, "srini@example.com")


def test_role_rules_are_enforced():
    squad = srini_squad(); r = roles(squad)
    no_keeper = [p for p in squad if r.get(p, ("", False))[0] != "WK"][:11]
    with pytest.raises(RuntimeError, match="(wicketkeeper|can bat|can bowl|overseas)"):
        run(f"select claim_owner(); select submit_lineup(2027, 2, {arr(no_keeper)});", SRINI, "srini@example.com")


def test_wrong_size_and_duplicates():
    xi = valid_xi()
    with pytest.raises(RuntimeError, match="exactly 11"):
        run(f"select claim_owner(); select submit_lineup(2027, 2, {arr(xi[:10])});", SRINI, "srini@example.com")
    with pytest.raises(RuntimeError, match="twice"):
        run(f"select claim_owner(); select submit_lineup(2027, 2, {arr(xi[:10] + xi[:1])});", SRINI, "srini@example.com")


def test_owner_cannot_submit_for_someone_else_but_admin_can():
    with pytest.raises(RuntimeError, match="only submit your own"):
        run(f"select claim_owner(); select submit_lineup(2027, 2, {arr(valid_xi())}, 'Firi');", SRINI, "srini@example.com")
    out = run(f"select claim_owner(); select submit_lineup(2027, 2, {arr(valid_xi())}, 'Srini')::jsonb ->> 'owner';",
              FIRI, "firi@example.com")
    assert out.splitlines()[-1] == "Srini"


def test_direct_lineup_writes_are_blocked():
    with pytest.raises(RuntimeError, match="permission denied"):
        run("select claim_owner(); delete from lineups where owner = 'Srini';", SRINI, "srini@example.com")


# ── Trades ───────────────────────────────────────────────────────────────────

POOL = "(select player_id from season_players where season = 2027 and in_unsold_pool order by player_id limit 1)"


def propose(week=2, kind="unsold", pick_in=POOL):
    out_player = srini_squad()[0]
    return out_player, (f"select claim_owner(); select propose_trade(2027, {week}, '{out_player}', {pick_in}, '{kind}');")


def test_propose_then_approve_moves_players_and_pool():
    out_player, sql = propose()
    tid = run(sql + " select max(id) from trades where status='proposed';", SRINI, "srini@example.com")
    assert tid  # proposal works as Srini
    script = (sql.replace("select claim_owner();", "") +
              f"select set_config('request.jwt.claims', '{json.dumps({'sub': FIRI, 'email': 'firi@example.com'})}', true);"
              "select claim_owner(); select approve_trade((select max(id) from trades where status='proposed'));"
              f"select (select count(*) from squad(2027,'Srini',1) s where s.player_id='{out_player}') || ' ' ||"
              f"       (select count(*) from squad(2027,'Srini',2) s where s.player_id='{out_player}') || ' ' ||"
              f"       (select in_unsold_pool::text from season_players where season=2027 and player_id='{out_player}') || ' ' ||"
              "       (select status from trades where id=(select max(id) from trades where season=2027));")
    out = run("select claim_owner();" + script, SRINI, "srini@example.com")
    assert out.splitlines()[-1] == "1 0 true completed"   # still his in week 1, gone from week 2, back in the pool


def test_owner_cannot_approve():
    _, sql = propose()
    with pytest.raises(RuntimeError, match="Only the admin"):
        run(sql + " select approve_trade((select max(id) from trades where status='proposed'));", SRINI, "srini@example.com")


def test_cannot_trade_for_an_owned_player_or_into_a_locked_week():
    firi_player = "(select player_id from squad(2027, 'Firi', 2) limit 1)"
    _, sql = propose(pick_in=firi_player, kind="injury")
    with pytest.raises(RuntimeError, match="squad"):
        run(sql, SRINI, "srini@example.com")
    _, sql = propose(week=1)
    with pytest.raises(RuntimeError, match="locked"):
        run(sql, SRINI, "srini@example.com")


def test_injury_replacement_leaves_the_league():
    out_player, sql = propose(kind="injury", pick_in="(select id from players where id like 'x-%' limit 1)")
    script = (sql + f"select set_config('request.jwt.claims', '{json.dumps({'sub': FIRI, 'email': 'firi@example.com'})}', true);"
              "select claim_owner(); select approve_trade((select max(id) from trades where status='proposed'));"
              f"select in_unsold_pool::text from season_players where season=2027 and player_id='{out_player}';")
    assert run(script, SRINI, "srini@example.com").splitlines()[-1] == "false"


def test_approval_fixes_a_lineup_already_sent():
    xi = valid_xi(); out_player = xi[0]   # trade away the captain after submitting the lineup
    sql = (f"select claim_owner(); select submit_lineup(2027, 2, {arr(xi)});"
           f"select propose_trade(2027, 2, '{out_player}', {POOL}, 'unsold');"
           f"select set_config('request.jwt.claims', '{json.dumps({'sub': FIRI, 'email': 'firi@example.com'})}', true);"
           "select claim_owner(); select approve_trade((select max(id) from trades where status='proposed'));"
           "select slot || ' ' || player_id from lineups where season=2027 and week_no=2 and owner='Srini' and position=0;")
    slot, who = run(sql, SRINI, "srini@example.com").splitlines()[-1].split()
    assert slot == "C" and who != out_player   # captain slot kept, now held by the incoming player


def test_double_pending_and_cancel():
    out_player, sql = propose()
    with pytest.raises(RuntimeError, match="already in a trade"):
        run(sql + sql.replace("select claim_owner();", ""), SRINI, "srini@example.com")
    out = run(sql + "select cancel_trade((select max(id) from trades where status='proposed'));"
              "select status from trades where id=(select max(id) from trades where season=2027);", SRINI, "srini@example.com")
    assert out.splitlines()[-1] == "cancelled"


def test_admin_can_approve_for_a_later_week_when_the_week_locked():
    _, sql = propose(week=2)
    script = (sql + "reset role; update weeks set lock_at = now() - interval '1 minute' where season = 2027 and week_no = 2;"
              "set local role authenticated;"
              f"select set_config('request.jwt.claims', '{json.dumps({'sub': FIRI, 'email': 'firi@example.com'})}', true);"
              "select claim_owner();")
    with pytest.raises(RuntimeError, match="Week 2 has locked"):
        run(script + "select approve_trade((select max(id) from trades where status='proposed'));", SRINI, "srini@example.com")
    out = run(script + "select approve_trade((select max(id) from trades where status='proposed'), null, 3);"
              "select week_no || ' ' || status from trades where id = (select max(id) from trades where season = 2027);",
              SRINI, "srini@example.com")
    assert out.splitlines()[-1] == "3 completed"


# ── Bench subs ───────────────────────────────────────────────────────────────

def test_undo_and_restore_sub():
    sub = run("select owner || '|' || player_id from lineups where season = 2026 and week_no = 4 and slot = 'SUB' limit 1;")
    owner, pid = sub.split("|")
    script = (f"reset role; update seasons set status = 'live' where year = 2026; set local role authenticated;"
              f"select claim_owner();"
              f"select undo_sub(2026, 4, '{owner}', '{pid}');"
              f"select slot || ' ' || (select count(*) from sub_overrides) from lineups "
              f"where season=2026 and week_no=4 and owner='{owner}' and player_id='{pid}';")
    assert run(script, FIRI, "firi@example.com").splitlines()[-1] == "BENCH 1"
    with pytest.raises(RuntimeError, match="Only the admin"):
        run(f"select claim_owner(); select undo_sub(2026, 4, '{owner}', '{pid}');", SRINI, "srini@example.com")


def test_owner_emails_are_private():
    with pytest.raises(RuntimeError, match="permission denied"):
        run("set local role anon; select email from owners;")
    assert run("set local role anon; select count(handle) from owners;").splitlines()[-1] == "11"
    with pytest.raises(RuntimeError, match="Only the admin"):
        run("select claim_owner(); select * from owner_accounts();", SRINI, "srini@example.com")
    out = run("select claim_owner(); select count(*) filter (where signed_in) from owner_accounts();", FIRI, "firi@example.com")
    assert out.splitlines()[-1] == "1"
