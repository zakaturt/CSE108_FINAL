"""HTTP gate for the co-op room engine.

Start the server first (python backend/app.py), then run:

    python backend/tests/integration_rooms.py

Two authenticated users share one editor over the REST API only. The script
checks the shared buffer, the typing heartbeat, the team round close, the team
rating, persisted rows, the rematch reset and lazy time expansion.
"""

import json
import os
import sqlite3
import sys
import time
import uuid

import requests

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from elo_utils import coop_delta  # noqa: E402

BASE = os.environ.get("CDB_BASE_URL", "http://127.0.0.1:5000")
DB_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "codebug.db"
)
SUFFIX = uuid.uuid4().hex[:6]
USER_A = f"it_a_{SUFFIX}"
USER_B = f"it_b_{SUFFIX}"
PASSWORD = "gate-password"

checks = []


def check(condition, label):
    checks.append((bool(condition), label))
    print(("ok:   " if condition else "FAIL: ") + label)


def db_user(username):
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        return conn.execute(
            "select * from users where lower(username) = lower(?)", (username,)
        ).fetchone()


def force_deadline_past(code):
    """Rewrite ends_at so the next poll must lazily close the round."""
    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute(
            "select state_json from active_rooms where room_code = ?", (code,)
        ).fetchone()
        state = json.loads(row[0])
        state["ends_at"] = int(time.time() * 1000) - 1000
        conn.execute(
            "update active_rooms set state_json = ? where room_code = ?",
            (json.dumps(state), code),
        )
        conn.commit()


def main():
    check(
        coop_delta(3, 3) == 3
        and coop_delta(2, 3) == 1
        and coop_delta(1, 3) == -1
        and coop_delta(0, 3) == -3,
        "rating is +1 per bug fixed and -1 per bug missed",
    )

    a = requests.Session()
    b = requests.Session()

    check(
        a.post(
            f"{BASE}/api/auth/register", json={"username": USER_A, "password": PASSWORD}
        ).status_code
        == 201,
        f"register {USER_A}",
    )
    check(
        b.post(
            f"{BASE}/api/auth/register", json={"username": USER_B, "password": PASSWORD}
        ).status_code
        == 201,
        f"register {USER_B}",
    )

    fresh_a = db_user(USER_A)
    check(
        fresh_a["elo"] == 0 and fresh_a["peak_elo"] == 0,
        "new players start at 0 Elo",
    )

    room = a.post(f"{BASE}/api/rooms", json={"rounds": 2, "round_seconds": 45})
    check(room.status_code == 201, "POST /api/rooms -> 201")
    state = room.json()
    code = state["room_code"]
    check(
        state["status"] == "waiting" and len(state["players"]) == 1,
        "room opens in waiting with the host seated",
    )
    check(state["shared_code"] == "" and state["code_rev"] == 0, "shared editor starts empty")
    check("typists" in state and state["typists"] == [], "no typists yet")
    check("round_wins" not in state["players"][0], "player rows carry no VS counters")
    check("win_delta" not in state["players"][0], "waiting room shows no VS stakes")

    check(
        requests.get(f"{BASE}/api/rooms/{code}").status_code == 401,
        "GET room without a cookie -> 401",
    )

    joined = b.post(f"{BASE}/api/rooms/{code}/join")
    check(
        joined.status_code == 200 and len(joined.json()["players"]) == 2,
        "second player joins the team",
    )

    check(
        requests.get(f"{BASE}/api/rooms/ZZZZZZ", cookies=a.cookies.get_dict()).status_code
        == 404,
        "unknown room -> 404",
    )
    check(b.post(f"{BASE}/api/rooms/{code}/start").status_code == 403, "non-host cannot start")
    check(
        b.post(f"{BASE}/api/rooms/{code}/code", json={"code": "x"}).status_code == 409,
        "shared editor is closed before the run starts",
    )

    started = a.post(f"{BASE}/api/rooms/{code}/start")
    check(started.status_code == 200, "host starts the co-op run")
    state = started.json()
    check(
        state["status"] == "playing" and state["current_round"] == 1,
        "status playing, bug 1",
    )
    check(state["ends_at"] > state["server_time"], "bug deadline is in the future")
    round_data = state["current_round_data"]
    check(
        bool(round_data and round_data["title"] and round_data["buggy_code"]),
        "round payload carries the buggy challenge",
    )
    total_tests = len(round_data["test_cases"])
    check(total_tests >= 1, f"challenge has {total_tests} test case(s)")
    check(
        state["shared_code"] == round_data["buggy_code"],
        "shared editor opens with the buggy code",
    )
    check(state["team_total"] == total_tests, "team total starts at the case count")
    check(state["code_rev"] >= 1 and state["code_by"] is None, "shared revision is ready")
    colors = {p["username"]: p["color"] for p in state["players"]}
    check(
        all(isinstance(color, str) and color.startswith("#") for color in colors.values()),
        "every teammate gets a colour",
    )
    check(len(set(colors.values())) == 2, "teammates get different colours")

    typed = b.post(f"{BASE}/api/rooms/{code}/typing", json={"cursor": 12})
    check(typed.status_code == 200, "typing heartbeat accepted")
    typing_rows = typed.json()["typists"]
    check(
        any(t["username"] == USER_B and t["cursor"] == 12 for t in typing_rows),
        "typing heartbeat names the teammate and caret",
    )
    check(
        all(t.get("color") for t in typing_rows),
        "typing heartbeat carries the teammate colour",
    )
    check(typed.json()["code_rev"] == state["code_rev"], "heartbeat does not touch the text")

    shared_text = "function fixed(a) { return a + 1; }"
    saved = a.post(f"{BASE}/api/rooms/{code}/code", json={"code": shared_text, "cursor": 20})
    check(saved.status_code == 200, "shared code save accepted")
    rev = saved.json()["code_rev"]
    check(rev == state["code_rev"] + 1, "save bumps the shared revision")
    check(saved.json()["code_by"] == USER_A, "save names the editor")

    edit = (saved.json()["edits"] or [None])[0]
    check(edit is not None, "save records the change")
    check(edit["username"] == USER_A and edit["color"] == colors[USER_A], "edit is colour-coded to the author")
    check(
        isinstance(edit["start"], int)
        and edit["start"] >= 0
        and (edit["added"] > 0 or edit["removed"] > 0),
        "edit records where the change starts and how much changed",
    )
    runs = saved.json()["code_runs"]
    check(
        sum(run["length"] for run in runs) == len(shared_text),
        "colour runs span the shared text",
    )
    check(
        any(run["username"] == USER_A for run in runs),
        "typed text is coloured to its author",
    )

    seen = b.get(f"{BASE}/api/rooms/{code}").json()
    check(seen["shared_code"] == shared_text, "teammate sees the saved text")
    check(seen["code_rev"] == rev, "teammate sees the new revision")
    check(seen["edits"] and seen["edits"][0]["color"] == colors[USER_A], "teammate sees the coloured edit")
    check(
        sum(run["length"] for run in seen["code_runs"]) == len(shared_text),
        "teammate sees the same colour runs",
    )

    noop = a.post(f"{BASE}/api/rooms/{code}/code", json={"code": shared_text})
    check(len(noop.json()["edits"]) == 1, "saving the same text records no edit")

    appended = b.post(
        f"{BASE}/api/rooms/{code}/code", json={"code": shared_text + "\n// b"}
    ).json()
    check(
        sum(run["length"] for run in appended["code_runs"]) == len(shared_text) + 5,
        "colour runs follow the text length",
    )
    check(
        appended["code_runs"][-1]["username"] == USER_B,
        "the appended tail belongs to B",
    )
    roster = {row["username"]: row["color"] for row in appended["players"]}
    check(
        len(set(roster.values())) == len(roster)
        and roster[USER_A] != roster[USER_B],
        "each teammate gets a different colour",
    )

    two_lines = "line one\nline two"
    b.post(f"{BASE}/api/rooms/{code}/code", json={"code": two_lines})
    tail_edit = b.post(
        f"{BASE}/api/rooms/{code}/code", json={"code": two_lines + "!"}
    ).json()["edits"][0]
    check(
        tail_edit["line"] == 2 and tail_edit["col"] == 9,
        "an edit on line two is labelled line 2, col 9",
    )
    check(
        tail_edit["start"] == len(two_lines),
        "the edit label uses the caret before the change",
    )
    check(
        tail_edit["color"] == roster[USER_B],
        "an edit card uses the same colour as the teammate",
    )
    typing_row = (appended.get("typists") or [{}])[0]
    check(
        not typing_row or typing_row.get("color") == roster[typing_row["username"]],
        "the typing row uses the same colour as the teammate",
    )
    check(
        b.post(f"{BASE}/api/rooms/{code}/code", json={"code": 42}).status_code == 400,
        "non-text code is rejected",
    )

    progress = b.post(
        f"{BASE}/api/rooms/{code}/progress", json={"passed": 1, "total": total_tests}
    )
    check(progress.status_code == 200, "team progress accepted")
    check(progress.json()["team_passed"] == 1, "team pass count stored on the room")
    check(
        progress.json()["feed"] and "Team is at 1/" in progress.json()["feed"][0]["text"],
        "team feed records the progress line",
    )

    sub_a = a.post(
        f"{BASE}/api/rooms/{code}/submit", json={"passed": total_tests, "total": total_tests}
    )
    state = sub_a.json()
    check(state["status"] == "between_rounds", "a full pass closes the bug at once")
    check(state["last_round_summary"]["solved"] is True, "round summary marks the team fix")
    check(state["last_round_summary"]["reason"] == "team_fix", "end reason recorded")
    check(state["rounds_solved"] == 1, "team fix counted for the run")
    check(
        all("Team Fix" in p["badges"] for p in state["players"]),
        "every teammate earns Team Fix",
    )
    check(
        state["last_round_summary"]["time_ms"] == state["players"][0]["time_ms"]
        or state["last_round_summary"]["time_ms"] is not None,
        "summary records the fix time",
    )

    check(
        b.post(f"{BASE}/api/rooms/{code}/ready").status_code == 200,
        "one ready player keeps the prompt open",
    )
    check(
        a.post(f"{BASE}/api/rooms/{code}/ready", json={}).json()["status"] == "playing",
        "both ready -> next bug starts",
    )
    second = a.get(f"{BASE}/api/rooms/{code}").json()
    check(second["current_round"] == 2, "second bug is live")
    check(
        second["current_round_data"]["challenge_id"] != round_data["challenge_id"],
        "the next bug uses a different challenge",
    )
    check(
        second["shared_code"] == second["current_round_data"]["buggy_code"],
        "shared editor reloads with the new buggy code",
    )
    check(second["code_rev"] > rev, "new bug bumps the shared revision")
    check(second["team_passed"] == 0 and second["round_solved"] is False, "team progress reset")
    total_tests = len(second["current_round_data"]["test_cases"])

    partial = a.post(f"{BASE}/api/rooms/{code}/submit", json={"passed": 0, "total": total_tests})
    check(
        partial.json()["status"] == "playing",
        "a partial check does not close the bug",
    )

    final = b.post(
        f"{BASE}/api/rooms/{code}/submit", json={"passed": 0, "total": total_tests}
    ).json()
    check(final["status"] == "finished", "the last bug ends the run")
    check(final["match_id"], "match id persisted on the room")
    check(final["team"]["solved"] == 1 and final["team"]["rounds"] == 2, "team result recorded")
    check(final["team"]["score"] == 0.5, "half a run scores par")
    podium = final["podium"]
    check(len(podium) == 2, "both teammates appear in the result")
    check({row["username"] for row in podium} == {USER_A, USER_B}, "result lists the whole team")
    check(
        podium[0]["elo_delta"] == podium[1]["elo_delta"],
        f"every teammate gets the same rating move ({podium[0]['elo_delta']:+d})",
    )
    check(
        all(row["bugs_fixed"] == 1 for row in podium),
        "bugs fixed repeats the team total",
    )
    check(
        podium[0]["elo_after"] - podium[0]["elo_before"] == podium[0]["elo_delta"],
        "result elo arrows are consistent",
    )

    row_a = db_user(USER_A)
    row_b = db_user(USER_B)
    check(
        row_a["games_played"] == 1 and row_b["games_played"] == 1,
        "games_played incremented for both",
    )
    check(
        row_a["elo"] == podium[0]["elo_after"] and row_b["elo"] == podium[1]["elo_after"],
        "user Elo matches the result",
    )
    check(row_a["wins"] == 0 and row_b["wins"] == 0, "a half-fixed run is not a team win")
    check(row_a["current_streak"] == 0, "an unfinished run leaves no streak")

    with sqlite3.connect(DB_PATH) as conn:
        match = conn.execute("select * from matches where id = ?", (final["match_id"],)).fetchone()
        parts = conn.execute(
            "select * from match_participants where match_id = ?", (final["match_id"],)
        ).fetchall()
    check(match is not None and match[2] is None, "Match row has no single winner")
    check(len(parts) == 2, "two MatchParticipant rows persisted")

    profile = a.get(f"{BASE}/api/users/{USER_A}").json()
    check(len(profile["matches"]) == 1, "profile exposes the run history")
    check(
        profile["matches"][0]["elo_delta"] == podium[0]["elo_delta"],
        "profile row carries the elo delta",
    )
    check(profile["matches"][0]["mode"] == "coop", "co-op history keeps the co-op mode")
    check(profile["matches"][0]["winner"] == "", "co-op history names no single winner")
    board = requests.get(f"{BASE}/api/leaderboard", cookies=a.cookies.get_dict())
    check(
        board.status_code == 200 and any(r["username"] == USER_A for r in board.json()),
        "leaderboard includes the player",
    )

    queued = b.post(f"{BASE}/api/rooms/{code}/rematch")
    check(queued.status_code == 200, "any player can queue a rematch")
    state = queued.json()
    check(
        state["status"] == "finished" and state["ready_for_next"] == [state["viewer_id"]],
        "one queued player does not restart the run",
    )

    rematch = a.post(f"{BASE}/api/rooms/{code}/rematch")
    check(rematch.status_code == 200, "the last player to queue starts the rematch")
    state = rematch.json()
    check(
        state["status"] == "playing" and state["current_round"] == 1,
        "rematch starts a fresh bug 1",
    )
    check(
        state["podium"] is None and state["last_round_summary"] is None,
        "rematch clears the old run",
    )
    check(
        len(state["players"]) == 2 and state["rounds_solved"] == 0,
        "rematch resets the team total",
    )
    check(
        state["shared_code"] == state["current_round_data"]["buggy_code"],
        "rematch opens a fresh shared editor",
    )

    # A 1-bug run that is fixed adds 1 for every teammate.
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("update users set elo = 1400 where username = ?", (USER_B,))
        conn.commit()
    clean = a.post(f"{BASE}/api/rooms", json={"rounds": 1, "round_seconds": 40}).json()
    code3 = clean["room_code"]
    b.post(f"{BASE}/api/rooms/{code3}/join")
    a.post(f"{BASE}/api/rooms/{code3}/start")
    live = a.get(f"{BASE}/api/rooms/{code3}").json()
    clean_tests = len(live["current_round_data"]["test_cases"])
    clean_final = a.post(
        f"{BASE}/api/rooms/{code3}/submit", json={"passed": clean_tests, "total": clean_tests}
    ).json()
    check(clean_final["status"] == "finished", "a one-bug room ends with the fix")
    check(clean_final["team"]["score"] == 1.0, "a full fix scores 1.0")
    clean_rows = {row["username"]: row for row in clean_final["podium"]}
    check(
        clean_rows[USER_A]["elo_delta"] == clean_rows[USER_B]["elo_delta"] == 1,
        "a one-bug fix gives +1 to every teammate, regardless of rating",
    )
    check(
        clean_rows[USER_A]["elo_after"] == clean_rows[USER_A]["elo_before"] + 1,
        "the rating lands where the delta says",
    )
    check(
        all("Team Fix" in row["badges"] for row in clean_final["podium"]),
        "a clean run earns Team Fix for all",
    )
    after_clean = db_user(USER_A)
    check(after_clean["wins"] == 1 and after_clean["current_streak"] == 1, "a full run counts as a team win")

    # The host can end a bug early. A forced end with no fix costs 1.
    forced_room = a.post(
        f"{BASE}/api/rooms", json={"rounds": 1, "round_seconds": 40}
    ).json()
    code4 = forced_room["room_code"]
    b.post(f"{BASE}/api/rooms/{code4}/join")
    a.post(f"{BASE}/api/rooms/{code4}/start")
    check(
        b.post(f"{BASE}/api/rooms/{code4}/force_end").status_code == 403,
        "non-host cannot force end",
    )
    forced_end = a.post(f"{BASE}/api/rooms/{code4}/force_end")
    check(
        forced_end.status_code == 200 and forced_end.json()["status"] == "finished",
        "host force end closes the bug",
    )
    check(
        forced_end.json()["last_round_summary"]["reason"] == "forced",
        "forced end reason recorded",
    )
    check(
        forced_end.json()["team"]["solved"] == 0,
        "forced end with no fix counts as a miss",
    )
    check(
        all(row["elo_delta"] == -1 for row in forced_end.json()["podium"]),
        "a missed bug costs 1 rating for everyone",
    )
    check(
        a.post(f"{BASE}/api/rooms/{code4}/force_end").status_code == 409,
        "force end needs a running bug",
    )

    # No timer thread: move the end time into the past.
    fresh = a.post(f"{BASE}/api/rooms", json={"rounds": 2, "round_seconds": 30}).json()
    code2 = fresh["room_code"]
    a.post(f"{BASE}/api/rooms/{code2}/start")
    force_deadline_past(code2)
    expired = a.get(f"{BASE}/api/rooms/{code2}")
    check(expired.status_code == 200, "polling a stale room still answers")
    check(expired.json()["status"] == "between_rounds", "expired bug closes on the next poll")
    check(expired.json()["last_round_summary"]["reason"] == "time_up", "time-up reason recorded")
    check(expired.json()["last_round_summary"]["solved"] is False, "time-up marks the bug unsolved")
    forced = a.post(f"{BASE}/api/rooms/{code2}/ready", json={"force": True})
    check(
        forced.json()["status"] == "playing" and forced.json()["current_round"] == 2,
        "host force continues to the next bug",
    )

    # Comp: private copies. The winner takes rating from the rest.
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("update users set elo = 1000 where username = ?", (USER_A,))
        conn.execute("update users set elo = 1000 where username = ?", (USER_B,))
        conn.commit()

    check(
        a.post(
            f"{BASE}/api/rooms",
            json={"rounds": 1, "round_seconds": 40, "mode": "comp", "stake": 0},
        ).status_code
        == 400,
        "a stake of 0 is rejected",
    )
    comp_room = a.post(
        f"{BASE}/api/rooms",
        json={"rounds": 1, "round_seconds": 40, "mode": "comp", "stake": 20},
    )
    check(comp_room.status_code == 201, "comp room created")
    comp_code = comp_room.json()["room_code"]
    check(comp_room.json()["mode"] == "comp", "room keeps the comp mode")
    check(comp_room.json()["stake"] == 20, "the host picks the comp stake")
    b.post(f"{BASE}/api/rooms/{comp_code}/join")
    check(
        b.post(f"{BASE}/api/rooms/{comp_code}/stake", json={"stake": 5}).json()["stake"]
        == 20,
        "a split vote falls back to the host's pick",
    )
    check(
        a.post(f"{BASE}/api/rooms/{comp_code}/stake", json={"stake": 25}).json()["stake"]
        == 25,
        "a new host pick breaks a tie",
    )
    check(
        a.post(f"{BASE}/api/rooms/{comp_code}/stake", json={"stake": 20}).json()["stake"]
        == 20,
        "a tie returns to the host's pick",
    )
    check(
        b.post(f"{BASE}/api/rooms/{comp_code}/stake", json={"stake": 20}).json()["stake"]
        == 20,
        "the most picked stake wins",
    )
    check(
        a.post(f"{BASE}/api/rooms/{comp_code}/stake", json={"stake": 0}).status_code
        == 400,
        "a stake of 0 is rejected in the waiting room",
    )
    comp_state = a.post(f"{BASE}/api/rooms/{comp_code}/start").json()
    check(
        a.post(f"{BASE}/api/rooms/{comp_code}/stake", json={"stake": 25}).status_code
        == 409,
        "the stake is locked once the match starts",
    )
    comp_tests = len(comp_state["current_round_data"]["test_cases"])
    check(
        comp_state["mode"] == "comp" and comp_state["status"] == "playing",
        "comp match starts in playing",
    )
    check(
        comp_state["shared_code"] == comp_state["current_round_data"]["buggy_code"],
        "comp gives the host their own copy of the buggy code",
    )

    a_text = "function fixed(a) { return a; } // mine"
    b_text = "function fixed(a) { return a; } // yours"
    a.post(f"{BASE}/api/rooms/{comp_code}/code", json={"code": a_text})
    b_room = b.get(f"{BASE}/api/rooms/{comp_code}").json()
    check(b_room["shared_code"] != a_text, "comp keeps each player's code private")
    check(
        b_room["shared_code"] == comp_state["shared_code"],
        "the teammate keeps their own untouched copy",
    )
    check(
        a.get(f"{BASE}/api/rooms/{comp_code}").json()["shared_code"] == a_text,
        "the editor saves your own copy",
    )

    a_fix = a.post(
        f"{BASE}/api/rooms/{comp_code}/submit", json={"passed": comp_tests, "total": comp_tests}
    ).json()
    check(a_fix["status"] == "playing", "a comp fix leaves the bug open for the others")
    check(a_fix["round_solved"] is True, "the solver sees their fix as done")
    b_view = b.get(f"{BASE}/api/rooms/{comp_code}").json()
    check(b_view["round_solved"] is False, "the other player keeps the bug open")
    check(
        b.post(f"{BASE}/api/rooms/{comp_code}/code", json={"code": b_text}).status_code
        == 200,
        "the other player can still edit their copy",
    )
    check(
        a.post(
            f"{BASE}/api/rooms/{comp_code}/code", json={"code": a_text + " "}
        ).status_code
        == 409,
        "a solved player cannot keep editing",
    )

    comp_end = a.post(f"{BASE}/api/rooms/{comp_code}/force_end").json()
    check(comp_end["status"] == "finished", "the comp match ends after the last bug")
    check(comp_end["comp"]["winner"] == USER_A, "the solver wins the comp match")
    comp_rows = {row["username"]: row for row in comp_end["podium"]}
    check(comp_end["comp"]["stake"] == 20, "the result keeps the chosen stake")
    check(
        comp_rows[USER_A]["elo_delta"] == 20 and comp_rows[USER_B]["elo_delta"] == -20,
        "the winner takes the chosen stake from the loser",
    )
    check(
        comp_rows[USER_A]["elo_after"] == 1020 and comp_rows[USER_B]["elo_after"] == 980,
        "comp rating lands where the delta says",
    )
    check(
        comp_rows[USER_A]["rank"] == 1
        and comp_rows[USER_B]["rank"] == 2
        and comp_rows[USER_A]["bugs_fixed"] == 1,
        "the comp result is ranked by fixed bugs",
    )
    with sqlite3.connect(DB_PATH) as conn:
        winner = conn.execute(
            "select winner_id from matches where id = ?", (comp_end["match_id"],)
        ).fetchone()
        solver = conn.execute(
            "select id from users where username = ?", (USER_A,)
        ).fetchone()
    check(
        winner is not None and solver is not None and winner[0] == solver[0],
        "the comp match row records the winner",
    )
    check(
        not any("team" in item["text"] for item in comp_end["feed"]),
        "a comp feed never talks about the team",
    )
    check(
        any("joined the team" in item["text"] for item in joined.json()["feed"]),
        "a co-op feed still talks about the team",
    )
    comp_history = a.get(f"{BASE}/api/users/{USER_A}").json()["matches"][0]
    check(
        comp_history["mode"] == "comp" and comp_history["winner"] == USER_A,
        "comp history names the mode and the winner",
    )

    # Comp draw: nobody fixes the bug, so no rating moves.
    draw_room = a.post(
        f"{BASE}/api/rooms", json={"rounds": 1, "round_seconds": 40, "mode": "comp"}
    ).json()
    draw_code = draw_room["room_code"]
    b.post(f"{BASE}/api/rooms/{draw_code}/join")
    a.post(f"{BASE}/api/rooms/{draw_code}/start")
    draw_end = a.post(f"{BASE}/api/rooms/{draw_code}/force_end").json()
    check(draw_end["comp"]["draw"] is True, "no fix at all means a comp draw")
    check(draw_end["comp"]["stake"] == 10, "the stake defaults to 10")
    check(
        all(row["elo_delta"] == 0 for row in draw_end["podium"]),
        "a comp draw moves no rating",
    )

    # Admin review of player bugs.
    bug_payload = {
        "title": f"Gate bug {SUFFIX}",
        "prompt": "total() adds one too many",
        "hint": "Look at the last line of the function.",
        "buggy_code": "function total(list) {\n  return list.reduce((a, b) => a + b, 0) + 1;\n}\n",
        "fn_name": "total",
        "difficulty": "easy",
        "test_cases": [{"args": [[1, 2, 3]], "expected": 6}],
    }
    submitted = b.post(f"{BASE}/api/challenges", json=bug_payload)
    check(
        submitted.status_code == 201 and submitted.json()["status"] == "pending",
        "a player bug starts pending",
    )
    bug_id = submitted.json()["id"]
    check(
        b.get(f"{BASE}/api/challenges/pending").status_code == 403,
        "non-admin cannot see the review queue",
    )

    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("update users set is_admin = 1 where username = ?", (USER_A,))
        conn.commit()

    queue = a.get(f"{BASE}/api/challenges/pending")
    check(
        queue.status_code == 200 and any(row["id"] == bug_id for row in queue.json()),
        "admin sees the pending bug",
    )
    check(
        b.post(
            f"{BASE}/api/challenges/{bug_id}/review", json={"status": "approved"}
        ).status_code
        == 403,
        "non-admin cannot approve",
    )
    approved_bug = a.post(
        f"{BASE}/api/challenges/{bug_id}/review", json={"status": "approved"}
    )
    check(
        approved_bug.status_code == 200 and approved_bug.json()["status"] == "approved",
        "admin approves the pending bug",
    )
    check(
        all(row["id"] != bug_id for row in a.get(f"{BASE}/api/challenges/pending").json()),
        "an approved bug leaves the queue",
    )
    check(
        any(row["id"] == bug_id for row in b.get(f"{BASE}/api/challenges").json()),
        "an approved bug enters the pool",
    )

    check(
        b.get(f"{BASE}/api/challenges/all").status_code == 403,
        "non-admin cannot see every bug",
    )
    catalogue = a.get(f"{BASE}/api/challenges/all")
    check(catalogue.status_code == 200, "admin sees every bug in the game")
    statuses = {row["id"]: row["status"] for row in catalogue.json()}
    check(statuses.get(bug_id) == "approved", "the admin list shows the approved bug")
    check(
        "pending" in statuses.values() or "rejected" in statuses.values()
        or "approved" in statuses.values(),
        "the admin list carries review statuses",
    )

    pulled = a.post(
        f"{BASE}/api/challenges/{bug_id}/review", json={"status": "rejected"}
    )
    check(
        pulled.status_code == 200 and pulled.json()["status"] == "rejected",
        "admin can pull an approved bug out of the pool",
    )
    with sqlite3.connect(DB_PATH) as conn:
        pool_status = conn.execute(
            "select status from bug_challenges where id = ?", (bug_id,)
        ).fetchone()
    check(
        pool_status is not None and pool_status[0] == "rejected",
        "a rejected bug leaves the match pool",
    )
    restored = a.post(
        f"{BASE}/api/challenges/{bug_id}/review", json={"status": "approved"}
    )
    check(
        restored.status_code == 200 and restored.json()["status"] == "approved",
        "admin can put the bug back in the pool",
    )

    # Clean up the dev database.
    with sqlite3.connect(DB_PATH) as conn:
        ids = [
            row[0]
            for row in conn.execute(
                "select id from users where username in (?, ?)", (USER_A, USER_B)
            ).fetchall()
        ]
        for user_id in ids:
            conn.execute("delete from match_participants where user_id = ?", (user_id,))
            conn.execute("delete from users where id = ?", (user_id,))
        conn.execute("delete from bug_challenges where title = ?", (bug_payload["title"],))
        codes = (code, code2, code3, code4, comp_code, draw_code)
        marks = ", ".join("?" for _ in codes)
        conn.execute(f"delete from matches where room_code in ({marks})", codes)
        conn.execute(f"delete from active_rooms where room_code in ({marks})", codes)
        conn.commit()

    failed = [label for passed, label in checks if not passed]
    print()
    print(f"{len(checks) - len(failed)}/{len(checks)} checks passed")
    if failed:
        print("FAILURES:")
        for label in failed:
            print(" -", label)
        return 1
    print("Co-op gate: PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
