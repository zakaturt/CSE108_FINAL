"""Room engine for co-op and comp matches.

Each request loads the room, checks the clock, applies the change and saves it.
State lives in ActiveRoom.state_json, and deadlines are epoch times, so any
worker can answer the next poll. No background thread runs.
"""

import copy
import json
import math
import random
import time
from datetime import timedelta

from flask import Blueprint, jsonify, request

from auth_utils import current_user, login_required
from elo_utils import COMP_STAKE, coop_delta, is_provisional, share_score, tier_for
from extensions import db
from models import (
    STATUS_APPROVED,
    ActiveRoom,
    BugChallenge,
    Match,
    MatchParticipant,
    User,
    utcnow,
)

bp = Blueprint("api_rooms", __name__, url_prefix="/api/rooms")

CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
CODE_LENGTH = 6
FEED_LIMIT = 10
CHAT_LIMIT = 60
MAX_CHAT_CHARS = 400
CHAT_COOLDOWN_MS = 1000
MAX_PLAYERS = 8
MIN_ROUNDS, MAX_ROUNDS = 1, 10
MIN_SECONDS, MAX_SECONDS = 20, 600
CLUTCH_WINDOW_MS = 10_000
MAX_CODE_CHARS = 40_000
TYPING_TTL_MS = 6000
EDIT_LIMIT = 12
EDIT_TTL_MS = 20_000

# Co-op: one shared buffer. Comp: a private copy per player.
MODE_COOP, MODE_COMP = "coop", "comp"
MODES = (MODE_COOP, MODE_COMP)

# Stake limits for comp rooms.
MIN_STAKE, MAX_STAKE = 1, 50

# Player colours, easy to tell apart.
PLAYER_COLORS = [
    "#ff5c8a",
    "#4ea1ff",
    "#2fd18b",
    "#ffb02e",
    "#b388ff",
    "#22d3ee",
    "#a3e635",
    "#f97316",
]


def now_ms():
    return int(time.time() * 1000)


def _new_code():
    while True:
        code = "".join(random.choices(CODE_ALPHABET, k=CODE_LENGTH))
        if not db.session.get(ActiveRoom, code):
            return code


def _load(code):
    return db.session.get(ActiveRoom, (code or "").upper())


def _is_comp(state):
    return state.get("mode") == MODE_COMP


def _feed(state, kind, text):
    state.setdefault("feed", [])
    stamp = now_ms()
    state["feed"].insert(0, {"id": stamp, "at": stamp, "kind": kind, "text": text})
    del state["feed"][FEED_LIMIT:]


def _chat_add(state, player, text):
    """Add a chat message."""
    state.setdefault("chat", [])
    stamp = now_ms()
    player["last_chat_at"] = stamp
    state["chat"].append(
        {
            "id": f"{stamp}-{player['user_id']}-{len(state['chat'])}",
            "at": stamp,
            "user_id": player["user_id"],
            "username": player["username"],
            "color": player.get("color"),
            "text": text,
        }
    )
    del state["chat"][:-CHAT_LIMIT]


def _find_player(state, user_id):
    for player in state.get("players", []):
        if player["user_id"] == user_id:
            return player
    return None


def _color_for(username, used=()):
    """Colour for this name, moved along if taken."""
    taken = set(used)
    start = sum(ord(ch) for ch in (username or "")) % len(PLAYER_COLORS)
    for step in range(len(PLAYER_COLORS)):
        color = PLAYER_COLORS[(start + step) % len(PLAYER_COLORS)]
        if color not in taken:
            return color
    return PLAYER_COLORS[start]


def _next_color(state, username):
    used = {player.get("color") for player in state.get("players", [])}
    return _color_for(username, used)


def _new_player(user, color=None):
    return {
        "user_id": user.id,
        "username": user.username,
        "elo": user.elo,
        "tier": tier_for(user.elo),
        "provisional": is_provisional(user.games_played),
        "games_played": user.games_played,
        "streak": user.current_streak,
        "ready": False,
        "submitted": False,
        # Comp only.
        "solved": False,
        "solved_rounds": 0,
        "passed": 0,
        "total": 0,
        "time_ms": None,
        "total_tests": 0,
        "total_time_ms": 0,
        "badges": [],
        "color": color or PLAYER_COLORS[0],
    }


def _reset_round(player):
    player["ready"] = False
    player["submitted"] = False
    player["solved"] = False
    player["passed"] = 0
    player["total"] = 0
    player["time_ms"] = None


def _award(player, badge):
    if badge not in player["badges"]:
        player["badges"].append(badge)


def _touch_typing(state, player, cursor):
    """Note who is typing and where."""
    typists = state.setdefault("typists", {})
    stamp = now_ms()
    stale = [
        name
        for name, info in typists.items()
        if stamp - int(info.get("at") or 0) > TYPING_TTL_MS
    ]
    for name in stale:
        typists.pop(name, None)
    typists[player["username"]] = {
        "at": stamp,
        "cursor": cursor,
        "color": player.get("color"),
    }


def _diff(old, new):
    """Find the changed range between two texts."""
    start = 0
    limit = min(len(old), len(new))
    while start < limit and old[start] == new[start]:
        start += 1
    old_end, new_end = len(old), len(new)
    while old_end > start and new_end > start and old[old_end - 1] == new[new_end - 1]:
        old_end -= 1
        new_end -= 1
    return start, old_end, new_end


def _split_runs(runs, offset):
    """Split a colour map at an offset."""
    left, right, seen = [], [], 0
    for run in runs:
        length = int(run.get("length") or 0)
        if seen + length <= offset:
            left.append(dict(run))
        elif seen >= offset:
            right.append(dict(run))
        else:
            cut = offset - seen
            left.append({"username": run.get("username"), "length": cut})
            right.append({"username": run.get("username"), "length": length - cut})
        seen += length
    return left, right


def _merge_runs(runs):
    merged = []
    for run in runs:
        length = int(run.get("length") or 0)
        if length <= 0:
            continue
        if merged and merged[-1]["username"] == run.get("username"):
            merged[-1]["length"] += length
        else:
            merged.append({"username": run.get("username"), "length": length})
    return merged


def _attribute_runs(runs, username, old, new):
    """Give each character an author. The writer owns the changed part."""
    start, old_end, new_end = _diff(old, new)

    if not isinstance(runs, list) or sum(
        int(run.get("length") or 0) for run in runs
    ) != len(old):
        runs = [{"username": None, "length": len(old)}] if old else []

    left, rest = _split_runs(runs, start)
    _, right = _split_runs(rest, old_end - start)
    middle = (
        [{"username": username, "length": new_end - start}]
        if new_end > start
        else []
    )
    return _merge_runs(left + middle + right)


def _attribute(state, player, old, new):
    state["code_runs"] = _attribute_runs(
        state.get("code_runs"), player["username"], old, new
    )


def _line_col(text, index):
    """Line and column for a text index."""
    head = text[: max(0, int(index))]
    lines = head.split("\n")
    return len(lines), len(lines[-1]) + 1


def _record_edit(state, player, old, new):
    """Keep only the changed range."""
    start, old_end, new_end = _diff(old, new)

    added = new_end - start
    removed = old_end - start
    if not added and not removed:
        return

    # Line and column in the old text.
    line, col = _line_col(old, start)
    stamp = now_ms()
    state.setdefault("edits", []).insert(
        0,
        {
            "id": stamp,
            "at": stamp,
            "username": player["username"],
            "color": player.get("color"),
            "start": start,
            "line": line,
            "col": col,
            "added": added,
            "removed": removed,
        },
    )
    del state["edits"][EDIT_LIMIT:]


def _seconds_left(state, at):
    if state.get("status") != "playing" or not state.get("ends_at"):
        return 0
    return max(0, math.ceil((state["ends_at"] - at) / 1000))


def _payload(state, viewer=None):
    """State copy plus fields that are never saved."""
    payload = copy.deepcopy(state)
    at = now_ms()
    payload["server_time"] = at
    payload["seconds_left"] = _seconds_left(payload, at)
    payload["viewer_id"] = getattr(viewer, "id", None)

    # Hints show at the end, so drop the old copy in the round.
    round_data = payload.get("current_round_data")
    if round_data:
        round_data.pop("hint", None)

    payload.setdefault("mode", MODE_COOP)
    payload.setdefault("stake", COMP_STAKE)
    payload.setdefault("stake_votes", {})

    # Fill in fields that old rooms lack.
    payload.setdefault("shared_code", "")
    payload.setdefault("code_rev", 0)
    payload.setdefault("code_by", None)
    payload.setdefault("code_at", None)
    payload.setdefault("round_solved", False)
    payload.setdefault("team_passed", 0)
    payload.setdefault("team_total", 0)
    payload.setdefault("rounds_solved", 0)
    payload.setdefault("team", None)
    payload.setdefault("edits", [])
    payload.setdefault("code_runs", [])
    payload.setdefault("comp", None)
    payload.setdefault("chat", [])
    # Old rooms are visible in the open list.
    payload.setdefault("private", False)
    payload.setdefault("kick_vote", None)
    payload.setdefault("kicked", [])

    # Comp: send the viewer only their own buffer.
    if payload.get("mode") == MODE_COMP:
        entry = (payload.pop("codes", None) or {}).get(str(payload.get("viewer_id"))) or {}
        payload["shared_code"] = entry.get("code") or ""
        payload["code_runs"] = entry.get("runs") or []
        payload["code_rev"] = int(entry.get("rev") or 0)
        payload["code_by"] = entry.get("by")
        payload["code_at"] = entry.get("at")
        mine = _find_player(payload, payload.get("viewer_id")) or {}
        payload["round_solved"] = bool(mine.get("solved"))
        payload["team_passed"] = int(mine.get("passed") or 0)
        payload["team_total"] = int(mine.get("total") or 0)
        payload["edits"] = []

    # Fill in missing colours for old rooms.
    code_text = payload.get("shared_code") or ""
    runs = payload["code_runs"]
    covered = (
        sum(int(run.get("length") or 0) for run in runs)
        if isinstance(runs, list)
        else -1
    )
    if covered != len(code_text):
        payload["code_runs"] = (
            [{"username": payload.get("code_by"), "length": len(code_text)}]
            if code_text
            else []
        )

    seen_colors = []
    for player in payload.get("players") or []:
        if player.get("color") not in PLAYER_COLORS or player["color"] in seen_colors:
            player["color"] = _color_for(player.get("username"), seen_colors)
        seen_colors.append(player["color"])

    # Only show vote counts.
    vote = payload["kick_vote"]
    if vote:
        votes = vote.get("votes") or {}
        others = [
            player
            for player in payload.get("players") or []
            if player["user_id"] != vote.get("target_id")
        ]
        viewer = payload.get("viewer_id")
        payload["kick_vote"] = {
            "target_id": vote.get("target_id"),
            "target": vote.get("target"),
            "by": vote.get("by"),
            "yes": sum(1 for value in votes.values() if value),
            "no": sum(1 for value in votes.values() if not value),
            "need": max(1, len(others) // 2 + 1),
            "my_vote": votes.get(str(viewer)),
            "can_vote": bool(viewer)
            and viewer != vote.get("target_id")
            and _find_player(payload, viewer) is not None,
        }

    colors = {p["username"]: p["color"] for p in payload.get("players") or []}
    edits = []
    for item in payload["edits"]:
        stamp = int(item.get("at") or 0)
        if at - stamp <= EDIT_TTL_MS:
            edits.append(
                {
                    **item,
                    # Use the player's room colour.
                    "color": colors.get(item.get("username")) or item.get("color"),
                }
            )
    payload["edits"] = edits

    typists = []
    for name, info in (payload.get("typists") or {}).items():
        stamp = int(info.get("at") or 0)
        if at - stamp <= TYPING_TTL_MS:
            typists.append(
                {
                    "username": name,
                    "cursor": info.get("cursor"),
                    "at": stamp,
                    "color": colors.get(name) or info.get("color"),
                }
            )
    payload["typists"] = sorted(typists, key=lambda item: -item["at"])
    return payload


def _save(room, state):
    state["updated_at"] = now_ms()
    room.set_state(state)
    db.session.commit()


def _reconcile(state):
    """End a round on the next poll if time is up."""
    if (
        state.get("status") == "playing"
        and state.get("ends_at")
        and now_ms() >= state["ends_at"]
    ):
        _close_round(state, "time_up")
        return True
    return False


def _draw_challenges(count, exclude=()):
    """Pick random approved bug ids."""
    rows = BugChallenge.query.filter(BugChallenge.status == STATUS_APPROVED).all()
    if not rows:
        return []
    pool = [row.id for row in rows if row.id not in set(exclude)] or [row.id for row in rows]
    random.shuffle(pool)
    return [pool[index % len(pool)] for index in range(count)]


def _round_data(round_number, challenge_id, started_at, ends_at):
    challenge = db.session.get(BugChallenge, challenge_id) if challenge_id else None
    data = challenge.public() if challenge else None
    return {
        "round": round_number,
        "ends_at": ends_at,
        "started_at": started_at,
        "challenge": data,
        "challenge_id": data["id"] if data else None,
        "title": data["title"] if data else "No challenge available",
        "language": data["language"] if data else "js",
        "prompt": data["prompt"] if data else "Run the seeder to load challenges.",
        "buggy_code": data["buggy_code"] if data else "",
        "fn_name": data["fn_name"] if data else "",
        "test_cases": data["test_cases"] if data else [],
        "difficulty": data["difficulty"] if data else "easy",
    }


def _start_round(state, round_number):
    ids = state.get("challenge_ids") or []
    challenge_id = ids[round_number - 1] if 0 < round_number <= len(ids) else None
    started_at = now_ms()
    ends_at = started_at + int(state["round_seconds"]) * 1000

    for player in state["players"]:
        _reset_round(player)

    round_data = _round_data(round_number, challenge_id, started_at, ends_at)
    state["status"] = "playing"
    state["current_round"] = round_number
    state["round_started_at"] = started_at
    state["ends_at"] = ends_at
    state["current_round_data"] = round_data
    state["last_round_summary"] = None
    state["ready_for_next"] = []

    # code_rev tells clients to reload.
    code = round_data["buggy_code"] or ""
    if _is_comp(state):
        # Comp: one copy per player.
        state["codes"] = {
            str(player["user_id"]): {
                "code": code,
                "runs": [{"username": None, "length": len(code)}] if code else [],
                "rev": 0,
                "by": None,
                "at": None,
            }
            for player in state["players"]
        }
        state["shared_code"] = ""
        state["code_runs"] = []
    else:
        state["shared_code"] = code
        state["code_runs"] = (
            [{"username": None, "length": len(code)}] if code else []
        )
    state["code_rev"] = int(state.get("code_rev") or 0) + 1
    state["code_by"] = None
    state["code_at"] = None
    state["round_solved"] = False
    state["team_passed"] = 0
    state["team_total"] = len(round_data["test_cases"] or [])
    state["solved_ms"] = None
    state["typists"] = {}
    state["edits"] = []

    title = round_data["title"]
    _feed(state, "round", f"Bug {round_number}/{state['rounds']} — {title}")


def _close_round(state, reason):
    players = state["players"]
    comp = _is_comp(state)
    if comp:
        # Comp: each player has their own score.
        solved = any(player.get("solved") for player in players)
        for player in players:
            if player.get("solved"):
                player["solved_rounds"] = int(player.get("solved_rounds") or 0) + 1
    else:
        solved = bool(state.get("round_solved"))
        if solved:
            state["rounds_solved"] = int(state.get("rounds_solved") or 0) + 1

    for player in players:
        player["total_tests"] += player["passed"]
        player["total_time_ms"] += player["time_ms"] or int(state["round_seconds"]) * 1000

    state["last_round_summary"] = {
        "round": state["current_round"],
        "reason": reason,
        "solved": solved,
        "passed": state.get("team_passed") or 0,
        "total": state.get("team_total") or 0,
        "time_ms": state.get("solved_ms"),
        "results": [
            {
                "user_id": player["user_id"],
                "username": player["username"],
                "submitted": player["submitted"],
                "solved": bool(player.get("solved")),
                "passed": player["passed"],
                "total": player["total"],
                "time_ms": player["time_ms"],
            }
            for player in players
        ],
    }

    if comp and solved:
        names = ", ".join(
            player["username"] for player in players if player.get("solved")
        )
        _feed(state, "round_end", f"Bug {state['current_round']} fixed by {names}")
    elif solved:
        seconds = (state.get("solved_ms") or 0) / 1000
        _feed(
            state,
            "round_end",
            f"Bug {state['current_round']} fixed together in {seconds:.1f}s",
        )
    elif comp:
        # Comp: show the best private score.
        best = max((int(player["passed"] or 0) for player in players), default=0)
        total = max((int(player["total"] or 0) for player in players), default=0)
        if reason == "forced":
            text = f"Bug {state['current_round']} ended early by the host"
        elif total:
            text = f"Bug {state['current_round']} ended with no fix — best {best}/{total}"
        else:
            text = f"Bug {state['current_round']} ended with no fix"
        _feed(state, "round_end", text)
    elif reason == "forced":
        _feed(state, "round_end", f"Bug {state['current_round']} ended early by the host")
    else:
        _feed(
            state,
            "round_end",
            f"Bug {state['current_round']} ended at "
            f"{state.get('team_passed') or 0}/{state.get('team_total') or 0}",
        )

    state["current_round_data"] = None
    state["ends_at"] = None

    if state["current_round"] >= state["rounds"]:
        _finish_match(state)
    else:
        state["status"] = "between_rounds"
        state["ready_for_next"] = []
        for player in players:
            player["ready"] = False


def _comp_order(players):
    """Comp order: most bugs, then most tests, then fastest."""
    return sorted(
        players,
        key=lambda player: (
            -int(player.get("solved_rounds") or 0),
            -int(player.get("total_tests") or 0),
            int(player.get("total_time_ms") or 0),
            player["username"].lower(),
        ),
    )


def _settle_stake(state):
    """Most picks wins; ties go to the host."""
    votes = {}
    for key, value in (state.get("stake_votes") or {}).items():
        try:
            votes[int(key)] = int(value)
        except (TypeError, ValueError):
            continue
    if not votes:
        return int(state.get("stake") or COMP_STAKE)

    tally = {}
    for stake in votes.values():
        tally[stake] = tally.get(stake, 0) + 1
    best = max(tally.values())
    leaders = [stake for stake, count in tally.items() if count == best]
    if len(leaders) == 1:
        return leaders[0]

    host_pick = votes.get(int(state.get("host_id") or 0))
    return host_pick or int(state.get("stake") or COMP_STAKE)


def _kick_majority(state, target_id):
    """Yes votes needed to remove the target."""
    others = [player for player in state["players"] if player["user_id"] != target_id]
    return max(1, len(others) // 2 + 1)


def _after_player_out(state):
    """A player left. Move the room on if the rest are done."""
    players = state.get("players") or []
    if not players:
        return
    if state.get("status") == "playing":
        if all(player.get("submitted") for player in players):
            _close_round(state, "all_submitted")
    elif state.get("status") == "between_rounds":
        if all(player.get("ready") for player in players):
            _start_round(state, state["current_round"] + 1)
    elif state.get("status") == "finished":
        if all(player.get("ready") for player in players):
            _start_rematch(state)


def _settle_quit(state, player):
    """Rating lost by quitting a running match."""
    if state.get("status") not in ("playing", "between_rounds"):
        return 0
    # Settle quitters once, even if they rejoin.
    if player["user_id"] in (state.get("left") or []):
        return 0
    user = db.session.get(User, player["user_id"])
    if not user:
        return 0

    if _is_comp(state):
        # Comp: the quitter forfeits the stake.
        delta = -max(MIN_STAKE, int(state.get("stake") or COMP_STAKE))
        won, lost = False, True
    else:
        # Co-op: take the current room score.
        rounds = max(1, int(state.get("rounds") or 1))
        solved = min(int(state.get("rounds_solved") or 0), rounds)
        delta = coop_delta(solved, rounds)
        won, lost = solved >= rounds, solved == 0

    elo_after = user.elo + delta
    user.elo = elo_after
    user.peak_elo = max(user.peak_elo, elo_after)
    user.games_played += 1
    if won:
        user.wins += 1
        user.current_streak += 1
    elif lost:
        user.losses += 1
        user.current_streak = 0
    else:
        user.current_streak = 0
    user.best_streak = max(user.best_streak, user.current_streak)
    return delta


def _kick_out(state, target_id, how):
    """Remove one player from the room."""
    target = _find_player(state, target_id)
    if not target:
        return None

    state["players"] = [
        player for player in state["players"] if player["user_id"] != target_id
    ]
    (state.get("codes") or {}).pop(str(target_id), None)
    state["ready_for_next"] = [
        key for key in state.get("ready_for_next") or [] if key != target_id
    ]
    state.setdefault("kicked", []).append(target_id)
    state["kick_vote"] = None
    _feed(state, "kick", f"{target['username']} {how}")
    _after_player_out(state)
    return target


def _settle_kick_vote(state):
    """Close the vote once it passes or is blocked."""
    vote = state.get("kick_vote")
    if not vote:
        return

    target_id = vote.get("target_id")
    others = [player for player in state["players"] if player["user_id"] != target_id]
    if not others:
        state["kick_vote"] = None
        return

    votes = vote.get("votes") or {}
    yes = sum(1 for value in votes.values() if value)
    no = sum(1 for value in votes.values() if not value)
    need = _kick_majority(state, target_id)

    if yes >= need:
        _kick_out(state, target_id, "was voted out of the room")
    elif no > len(others) - need:
        state["kick_vote"] = None
        _feed(state, "kick", f"The vote on {vote.get('target')} did not pass")


def _comp_purse(ordered, users, stake):
    """Winner takes the stake; a tie moves nothing."""
    rows = [player for player in ordered if player["user_id"] in users]
    if len(rows) < 2:
        return {}, None, None
    stake = max(MIN_STAKE, int(stake or COMP_STAKE))

    top = rows[0]
    tied = (
        int(rows[1].get("solved_rounds") or 0) == int(top.get("solved_rounds") or 0)
        and int(rows[1].get("total_tests") or 0) == int(top.get("total_tests") or 0)
    )
    if tied:
        return {player["user_id"]: 0 for player in rows}, None, None

    deltas = {player["user_id"]: -stake for player in rows[1:]}
    deltas[top["user_id"]] = stake * (len(rows) - 1)
    return deltas, top["user_id"], top["username"]


def _finish_match(state):
    """Score the match and save the results."""
    # Skip players already settled when they quit.
    settled = set(state.get("left") or [])
    players = [
        player for player in state["players"] if player["user_id"] not in settled
    ]
    rounds = max(1, int(state.get("rounds") or 1))
    comp = _is_comp(state)

    if comp:
        ordered = _comp_order(players)
        solved = max(
            (int(player.get("solved_rounds") or 0) for player in players), default=0
        )
    else:
        ordered = sorted(players, key=lambda player: player["username"].lower())
        solved = min(int(state.get("rounds_solved") or 0), rounds)
    score = share_score(solved, rounds)

    users = {
        user.id: user
        for user in User.query.filter(
            User.id.in_([player["user_id"] for player in players])
        ).all()
    }
    before = {user_id: user.elo for user_id, user in users.items()}

    if comp:
        stake = max(MIN_STAKE, int(state.get("stake") or COMP_STAKE))
        deltas, winner_id, winner_name = _comp_purse(ordered, users, stake)
    else:
        # +1 per fix, -1 per miss.
        delta = coop_delta(solved, rounds)
        deltas = {
            player["user_id"]: delta
            for player in players
            if player["user_id"] in users
        }
        winner_id, winner_name = None, None

    match = Match(
        room_code=state["room_code"],
        mode=state.get("mode") or MODE_COOP,
        rounds=state["rounds"],
        winner_id=winner_id,
    )
    db.session.add(match)
    db.session.flush()

    podium = []
    for rank, player in enumerate(ordered, start=1):
        user = users.get(player["user_id"])
        if user is None:
            continue

        elo_before = before.get(user.id, 0)
        delta = deltas.get(user.id, 0)
        elo_after = elo_before + delta
        fixed = int(player.get("solved_rounds") or 0) if comp else solved

        if comp:
            won = winner_id is not None and player["user_id"] == winner_id
            lost = winner_id is not None and not won
            if won:
                _award(player, "Match Win")
            if solved >= rounds:
                _award(player, "Clean Sweep")
        else:
            won = solved >= rounds
            lost = solved == 0
            if won:
                _award(player, "Team Fix")

        if elo_after > user.peak_elo:
            _award(player, "New Peak ELO")

        user.elo = elo_after
        user.peak_elo = max(user.peak_elo, elo_after)
        user.games_played += 1
        if won:
            user.wins += 1
            user.current_streak += 1
        elif lost:
            user.losses += 1
            user.current_streak = 0
        elif not comp:
            user.current_streak = 0
        user.best_streak = max(user.best_streak, user.current_streak)

        db.session.add(
            MatchParticipant(
                match_id=match.id,
                user_id=user.id,
                tests_passed=player["total_tests"],
                time_ms=player["total_time_ms"],
                elo_before=elo_before,
                elo_after=elo_after,
                elo_delta=delta,
                badges_json=json.dumps(player["badges"]),
            )
        )

        podium.append(
            {
                "rank": rank,
                "user_id": user.id,
                "username": user.username,
                "bugs_fixed": fixed,
                "tests_passed": player["total_tests"],
                "time_ms": player["total_time_ms"],
                "elo_before": elo_before,
                "elo_after": elo_after,
                "elo_delta": delta,
                "badges": list(player["badges"]),
                "tier": tier_for(elo_after),
                "peak_elo": user.peak_elo,
                "streak": user.current_streak,
                "provisional": is_provisional(user.games_played),
                "won": won,
            }
        )

        player["elo"] = elo_after
        player["tier"] = tier_for(elo_after)
        player["streak"] = user.current_streak

    state["status"] = "finished"
    state["review"] = _match_review(state)
    state["podium"] = podium
    state["match_id"] = match.id
    state["team"] = {
        "solved": solved,
        "rounds": rounds,
        "score": score,
        "mode": state.get("mode") or MODE_COOP,
    }
    state["current_round_data"] = None
    state["ends_at"] = None
    state["ready_for_next"] = []

    if comp:
        state["comp"] = {
            "winner_id": winner_id,
            "winner": winner_name,
            "stake": stake,
            "draw": winner_id is None and len(podium) > 1,
        }
        if winner_id is not None:
            gain = next(
                (row["elo_delta"] for row in podium if row["user_id"] == winner_id),
                0,
            )
            _feed(state, "match_end", f"{winner_name} wins and takes {gain:+d} ELO")
        else:
            _feed(state, "match_end", "Draw — no rating moved")
        return

    delta_text = f"{podium[0]['elo_delta']:+d} ELO" if podium else "0 ELO"
    _feed(
        state,
        "match_end",
        f"Team fixed {solved}/{rounds} bugs — {delta_text} each",
    )


@bp.post("")
@login_required
def create_room(user):
    data = request.get_json(silent=True) or {}
    try:
        rounds = int(data.get("rounds", 3))
        round_seconds = int(data.get("round_seconds", 120))
    except (TypeError, ValueError):
        return jsonify(error="Rounds and seconds must be numbers"), 400

    mode = str(data.get("mode") or MODE_COOP).strip().lower()
    if mode not in MODES:
        return jsonify(error="Mode must be coop or comp"), 400

    try:
        stake = int(data.get("stake", COMP_STAKE))
    except (TypeError, ValueError):
        return jsonify(error="Stake must be a number"), 400
    if not MIN_STAKE <= stake <= MAX_STAKE:
        return jsonify(
            error=f"Pick a stake between {MIN_STAKE} and {MAX_STAKE}"
        ), 400

    if not MIN_ROUNDS <= rounds <= MAX_ROUNDS:
        return jsonify(error=f"Pick between {MIN_ROUNDS} and {MAX_ROUNDS} rounds"), 400
    if not MIN_SECONDS <= round_seconds <= MAX_SECONDS:
        return jsonify(
            error=f"Pick between {MIN_SECONDS} and {MAX_SECONDS} seconds per round"
        ), 400

    # Private rooms stay off the open list.
    private = bool(data.get("private"))

    code = _new_code()
    state = {
        "room_code": code,
        "host_id": user.id,
        "mode": mode,
        "private": private,
        "stake": stake,
        # Stake picks by player id.
        "stake_votes": {str(user.id): stake} if mode == MODE_COMP else {},
        "status": "waiting",
        "rounds": rounds,
        "round_seconds": round_seconds,
        "current_round": 0,
        "round_started_at": None,
        "ends_at": None,
        "players": [_new_player(user, PLAYER_COLORS[0])],
        "challenge_ids": [],
        "current_round_data": None,
        "last_round_summary": None,
        "ready_for_next": [],
        "podium": None,
        "review": None,
        "team": None,
        "feed": [],
        "chat": [],
        "match_id": None,
        "created_at": now_ms(),
        # Shared editor state.
        "shared_code": "",
        "code_rev": 0,
        "code_by": None,
        "code_at": None,
        "round_solved": False,
        "team_passed": 0,
        "team_total": 0,
        "rounds_solved": 0,
        "solved_ms": None,
        "typists": {},
        "edits": [],
        "code_runs": [],
        # Comp: private buffers by player id.
        "codes": {},
        "comp": None,
        # Kick vote and removed player ids.
        "kick_vote": None,
        "kicked": [],
        # Players already settled this match.
        "left": [],
    }
    _feed(
        state,
        "join",
        f"{user.username} opened a hidden room"
        if private
        else f"{user.username} opened room {code}",
    )

    room = ActiveRoom(room_code=code)
    room.set_state(state)
    db.session.add(room)
    db.session.commit()
    return jsonify(_payload(state, user)), 201


@bp.post("/<code>/join")
@login_required
def join_room(user, code):
    room = _load(code)
    if not room:
        return jsonify(error="That room code does not exist"), 404

    state = room.state()
    _reconcile(state)

    if user.id in (state.get("kicked") or []):
        return jsonify(error="The host removed you from this room"), 403

    player = _find_player(state, user.id)
    if player:
        # Rejoin: keep their code and refresh their rating info.
        player["elo"] = user.elo
        player["tier"] = tier_for(user.elo)
        player["streak"] = user.current_streak
        player["provisional"] = is_provisional(user.games_played)
        player["games_played"] = user.games_played
    else:
        # Running and finished rooms take new players.
        if len(state["players"]) >= MAX_PLAYERS:
            return jsonify(error=f"Rooms hold at most {MAX_PLAYERS} players"), 409
        state["players"].append(
            _new_player(user, _next_color(state, user.username))
        )
        # Give late players their own copy in comp mode.
        if state["status"] == "playing" and _is_comp(state):
            round_data = state.get("current_round_data") or {}
            code_text = round_data.get("buggy_code") or ""
            state.setdefault("codes", {})[str(user.id)] = {
                "code": code_text,
                "runs": (
                    [{"username": None, "length": len(code_text)}]
                    if code_text
                    else []
                ),
                "rev": 0,
                "by": None,
                "at": None,
            }
        _feed(
            state,
            "join",
            f"{user.username} joined the "
            + ("match" if _is_comp(state) else "team")
            + (" mid-run" if state["status"] == "playing" else "")
            + (" after the match" if state["status"] == "finished" else ""),
        )

    _save(room, state)
    return jsonify(_payload(state, user))


@bp.post("/<code>/leave")
@login_required
def leave_room(user, code):
    """Player leaves for the lobby. The last one out closes the room."""
    room = _load(code)
    if not room:
        return jsonify(error="That room code does not exist"), 404

    state = room.state()
    _reconcile(state)
    player = _find_player(state, user.id)
    if not player:
        return jsonify(error="You are not in this room"), 403

    # Quitting a running match costs rating.
    delta = _settle_quit(state, player)
    if state.get("status") in ("playing", "between_rounds"):
        left = state.setdefault("left", [])
        if user.id not in left:
            left.append(user.id)

    state["players"] = [
        other for other in state["players"] if other["user_id"] != user.id
    ]
    (state.get("codes") or {}).pop(str(user.id), None)
    state["ready_for_next"] = [
        key for key in state.get("ready_for_next") or [] if key != user.id
    ]
    if _is_comp(state) and state.get("status") == "waiting":
        (state.get("stake_votes") or {}).pop(str(user.id), None)
        state["stake"] = _settle_stake(state)
    state["kick_vote"] = None

    text = f"{player['username']} went back to the lobby"
    if delta:
        text += f" ({delta:+d} rating)"
    _feed(state, "leave", text)

    # Pass host to another player.
    if state["host_id"] == user.id:
        remaining = state["players"]
        state["host_id"] = remaining[0]["user_id"] if remaining else None
        if remaining:
            _feed(state, "host", f"{remaining[0]['username']} is the host now")

    if not state["players"]:
        # Empty room: close it.
        db.session.delete(room)
        db.session.commit()
        return jsonify(ok=True, closed=True, elo_delta=delta)

    _after_player_out(state)
    _save(room, state)
    return jsonify(ok=True, closed=False, elo_delta=delta)


@bp.post("/<code>/chat")
@login_required
def send_chat(user, code):
    """Send a chat message to the room."""
    room = _load(code)
    if not room:
        return jsonify(error="That room code does not exist"), 404

    state = room.state()
    _reconcile(state)
    player = _find_player(state, user.id)
    if not player:
        return jsonify(error="You are not in this room"), 403

    data = request.get_json(silent=True) or {}
    text = data.get("message")
    if not isinstance(text, str):
        return jsonify(error="Message must be text"), 400
    text = " ".join(text.split())
    if not text:
        return jsonify(error="Type a message first"), 400
    if len(text) > MAX_CHAT_CHARS:
        return jsonify(error=f"Keep messages under {MAX_CHAT_CHARS} characters"), 400

    since = now_ms() - int(player.get("last_chat_at") or 0)
    if since < CHAT_COOLDOWN_MS:
        return jsonify(error="Wait a second, then send again"), 429

    _chat_add(state, player, text)
    _save(room, state)
    return jsonify(_payload(state, user))


@bp.get("/<code>")
@login_required
def get_room(user, code):
    room = _load(code)
    if not room:
        return jsonify(error="That room code does not exist"), 404

    state = room.state()
    if _reconcile(state):
        _save(room, state)
    if not _find_player(state, user.id):
        return jsonify(error="You are not in this room"), 403
    # Keep updated_at fresh for the lobby list.
    if (utcnow() - room.updated_at).total_seconds() > 20:
        room.updated_at = utcnow()
        db.session.commit()
    return jsonify(_payload(state, user))


@bp.post("/<code>/stake")
@login_required
def pick_stake(user, code):
    """Pick a stake. Most picks wins; ties go to the host."""
    room = _load(code)
    if not room:
        return jsonify(error="That room code does not exist"), 404

    state = room.state()
    _reconcile(state)
    if not _is_comp(state):
        return jsonify(error="Only comp rooms have a stake"), 409
    if state["status"] != "waiting":
        return jsonify(error="The stake is locked once the match starts"), 409

    player = _find_player(state, user.id)
    if not player:
        return jsonify(error="You are not in this room"), 403

    data = request.get_json(silent=True) or {}
    try:
        stake = int(data.get("stake"))
    except (TypeError, ValueError):
        return jsonify(error="Stake must be a number"), 400
    if not MIN_STAKE <= stake <= MAX_STAKE:
        return jsonify(
            error=f"Pick a stake between {MIN_STAKE} and {MAX_STAKE}"
        ), 400

    before = int(state.get("stake") or COMP_STAKE)
    state.setdefault("stake_votes", {})[str(user.id)] = stake
    state["stake"] = _settle_stake(state)
    if state["stake"] != before:
        _feed(state, "stake", f"Stake is now {state['stake']} rating")

    _save(room, state)
    return jsonify(_payload(state, user))


@bp.post("/<code>/start")
@login_required
def start_room(user, code):
    room = _load(code)
    if not room:
        return jsonify(error="That room code does not exist"), 404

    state = room.state()
    _reconcile(state)
    if state["host_id"] != user.id or not _find_player(state, user.id):
        return jsonify(error="Only the host in the room can start the match"), 403
    if state["status"] != "waiting":
        return jsonify(error="This match has already started"), 409

    challenge_ids = _draw_challenges(state["rounds"])
    if not challenge_ids:
        return jsonify(error="No challenges loaded. Run: python backend/seed.py"), 400

    state["challenge_ids"] = challenge_ids
    state["rounds_solved"] = 0
    for player in state["players"]:
        player.update(
            {
                "total_tests": 0,
                "total_time_ms": 0,
                "badges": [],
            }
        )
    state["podium"] = None
    state["match_id"] = None
    state["team"] = None
    _start_round(state, 1)
    _save(room, state)
    return jsonify(_payload(state, user))


@bp.post("/<code>/progress")
@login_required
def report_progress(user, code):
    room = _load(code)
    if not room:
        return jsonify(error="That room code does not exist"), 404

    state = room.state()
    _reconcile(state)
    player = _find_player(state, user.id)
    if not player:
        return jsonify(error="You are not in this room"), 403
    if state["status"] != "playing":
        return jsonify(error="The round is not running"), 409

    data = request.get_json(silent=True) or {}
    try:
        passed = max(0, int(data.get("passed", 0)))
        total = max(0, int(data.get("total", 0)))
    except (TypeError, ValueError):
        return jsonify(error="Progress must be numbers"), 400

    fixed = min(passed, total) if total else passed
    before_pass = player.get("passed") or 0
    player["passed"] = fixed
    player["total"] = total

    if _is_comp(state):
        if fixed != before_pass:
            _feed(state, "progress", f"{player['username']} is at {fixed}/{total} tests")
    else:
        if fixed != (state.get("team_passed") or 0):
            _feed(state, "progress", f"Team is at {fixed}/{total} tests")
        state["team_passed"] = fixed
        state["team_total"] = total

    _save(room, state)
    return jsonify(_payload(state, user))


@bp.post("/<code>/code")
@login_required
def update_code(user, code):
    """Save the editor text."""
    room = _load(code)
    if not room:
        return jsonify(error="That room code does not exist"), 404

    state = room.state()
    _reconcile(state)
    player = _find_player(state, user.id)
    if not player:
        return jsonify(error="You are not in this room"), 403
    comp = _is_comp(state)
    if state["status"] != "playing" or (not comp and state.get("round_solved")):
        return jsonify(error="The shared fix is closed for this round"), 409

    data = request.get_json(silent=True) or {}
    text = data.get("code")
    if not isinstance(text, str):
        return jsonify(error="Code must be text"), 400
    if len(text) > MAX_CODE_CHARS:
        return jsonify(error="That fix is too long to share"), 400

    # Comp: update only the writer's copy.
    if comp:
        if player.get("solved"):
            return jsonify(error="You already fixed this bug"), 409
        entry = (state.get("codes") or {}).setdefault(
            str(user.id),
            {"code": "", "runs": [], "rev": 0, "by": None, "at": None},
        )
        previous = entry.get("code") or ""
        if text == previous:
            return jsonify(_payload(state, user))
        entry["code"] = text
        entry["runs"] = _attribute_runs(
            entry.get("runs"), player["username"], previous, text
        )
        entry["rev"] = int(entry.get("rev") or 0) + 1
        entry["by"] = player["username"]
        entry["at"] = now_ms()
        _touch_typing(state, player, data.get("cursor"))
        _save(room, state)
        return jsonify(_payload(state, user))

    if text == state.get("shared_code"):
        return jsonify(_payload(state, user))

    previous = state.get("shared_code") or ""
    state["shared_code"] = text
    _attribute(state, player, previous, text)
    _record_edit(state, player, previous, text)
    state["code_rev"] = int(state.get("code_rev") or 0) + 1
    state["code_by"] = player["username"]
    state["code_at"] = now_ms()
    _touch_typing(state, player, data.get("cursor"))

    _save(room, state)
    return jsonify(_payload(state, user))


@bp.post("/<code>/typing")
@login_required
def report_typing(user, code):
    """Typing and caret heartbeat."""
    room = _load(code)
    if not room:
        return jsonify(error="That room code does not exist"), 404

    state = room.state()
    _reconcile(state)
    player = _find_player(state, user.id)
    if not player:
        return jsonify(error="You are not in this room"), 403
    if state["status"] != "playing" or state.get("round_solved"):
        return jsonify(_payload(state, user))

    data = request.get_json(silent=True) or {}
    cursor = data.get("cursor")
    if cursor is not None:
        try:
            cursor = max(0, int(cursor))
        except (TypeError, ValueError):
            cursor = None

    _touch_typing(state, player, cursor)
    _save(room, state)
    return jsonify(_payload(state, user))


@bp.post("/<code>/force_end")
@login_required
def force_end_round(user, code):
    """Host: end the current bug now."""
    room = _load(code)
    if not room:
        return jsonify(error="That room code does not exist"), 404

    state = room.state()
    _reconcile(state)
    if state["host_id"] != user.id or not _find_player(state, user.id):
        return jsonify(error="Only the host in the room can end the bug"), 403
    if state["status"] != "playing":
        return jsonify(error="No bug is running"), 409

    _close_round(state, "forced")
    _save(room, state)
    return jsonify(_payload(state, user))


@bp.post("/<code>/kick_vote")
@login_required
def start_kick_vote(user, code):
    """Start a vote to remove a player."""
    room = _load(code)
    if not room:
        return jsonify(error="That room code does not exist"), 404

    state = room.state()
    _reconcile(state)
    if not _find_player(state, user.id):
        return jsonify(error="You are not in this room"), 403
    if state.get("kick_vote"):
        return jsonify(error="A vote is already open"), 409

    data = request.get_json(silent=True) or {}
    try:
        target_id = int(data.get("user_id"))
    except (TypeError, ValueError):
        return jsonify(error="Pick a player"), 400

    target = _find_player(state, target_id)
    if not target:
        return jsonify(error="That player is not in the room"), 404
    if target_id == user.id:
        return jsonify(error="You cannot start a vote on yourself"), 409
    if target_id == state["host_id"]:
        return jsonify(error="The host cannot be removed"), 409
    # The target cannot vote, so a vote needs 3 players.
    if len(state["players"]) < 3:
        return jsonify(
            error="A vote needs three players in the room. The host can remove a player now"
        ), 409

    # The starter counts as one yes.
    state["kick_vote"] = {
        "target_id": target_id,
        "target": target["username"],
        "by": user.username,
        "votes": {str(user.id): True},
    }
    _feed(
        state,
        "kick",
        f"{user.username} started a vote to remove {target['username']}",
    )
    _settle_kick_vote(state)

    _save(room, state)
    return jsonify(_payload(state, user))


@bp.post("/<code>/kick_vote/answer")
@login_required
def answer_kick_vote(user, code):
    """Vote yes or no on the open vote."""
    room = _load(code)
    if not room:
        return jsonify(error="That room code does not exist"), 404

    state = room.state()
    _reconcile(state)
    player = _find_player(state, user.id)
    if not player:
        return jsonify(error="You are not in this room"), 403

    vote = state.get("kick_vote")
    if not vote:
        return jsonify(error="No vote is open"), 409
    if user.id == vote.get("target_id"):
        return jsonify(error="You cannot vote on your own removal"), 403

    value = bool((request.get_json(silent=True) or {}).get("vote"))
    vote.setdefault("votes", {})[str(user.id)] = value
    _settle_kick_vote(state)

    _save(room, state)
    return jsonify(_payload(state, user))


@bp.post("/<code>/kick")
@login_required
def kick_player(user, code):
    """Host or admin: remove a player now."""
    room = _load(code)
    if not room:
        return jsonify(error="That room code does not exist"), 404

    state = room.state()
    _reconcile(state)
    if state["host_id"] != user.id and not user.is_admin:
        return jsonify(error="Only the host or an admin can remove a player"), 403

    data = request.get_json(silent=True) or {}
    try:
        target_id = int(data.get("user_id"))
    except (TypeError, ValueError):
        return jsonify(error="Pick a player"), 400

    if target_id == state["host_id"]:
        return jsonify(error="The host cannot be removed"), 409
    how = "was removed by the host" if state["host_id"] == user.id else "was removed by an admin"
    if not _kick_out(state, target_id, how):
        return jsonify(error="That player is not in the room"), 404

    _save(room, state)
    return jsonify(_payload(state, user))


@bp.post("/<code>/submit")
@login_required
def submit_round(user, code):
    room = _load(code)
    if not room:
        return jsonify(error="That room code does not exist"), 404

    state = room.state()
    _reconcile(state)
    player = _find_player(state, user.id)
    if not player:
        return jsonify(error="You are not in this room"), 403
    if state["status"] != "playing":
        return jsonify(error="The round is not running"), 409

    data = request.get_json(silent=True) or {}
    try:
        passed = max(0, int(data.get("passed", 0)))
        total = max(0, int(data.get("total", 0)))
    except (TypeError, ValueError):
        return jsonify(error="Score must be numbers"), 400

    submitted_at = now_ms()

    # Comp: count the fix for this player only.
    if _is_comp(state):
        fixed = min(passed, total) if total else passed
        player["passed"] = fixed
        player["total"] = total
        player["submitted"] = True
        player["time_ms"] = max(0, submitted_at - int(state["round_started_at"]))

        if total > 0 and fixed >= total:
            first = not player.get("solved")
            player["solved"] = True
            if first:
                _award(player, "Solo Fix")
                _feed(
                    state,
                    "submit",
                    f"{player['username']} fixed it in {player['time_ms'] / 1000:.1f}s",
                )
        else:
            _feed(state, "submit", f"{player['username']} is at {fixed}/{total} tests")

        if all(other["submitted"] for other in state["players"]):
            _close_round(state, "all_submitted")

        _save(room, state)
        return jsonify(_payload(state, user))

    player["passed"] = min(passed, total) if total else passed
    player["total"] = total
    player["submitted"] = True
    player["time_ms"] = max(0, submitted_at - int(state["round_started_at"]))
    player["ready"] = False

    state["team_passed"] = player["passed"]
    state["team_total"] = total

    solved = total > 0 and player["passed"] >= total
    if solved and not state.get("round_solved"):
        state["round_solved"] = True
        state["solved_ms"] = player["time_ms"]
        for other in state["players"]:
            _award(other, "Team Fix")
        _feed(
            state,
            "submit",
            f"{player['username']} landed the team fix in {player['time_ms'] / 1000:.1f}s",
        )
        if state.get("ends_at") and state["ends_at"] - submitted_at <= CLUTCH_WINDOW_MS:
            for other in state["players"]:
                _award(other, "Clutch Save")
            _feed(state, "badge", "Clutch Save: fixed with seconds left")
        _close_round(state, "team_fix")
        _save(room, state)
        return jsonify(_payload(state, user))

    _feed(
        state,
        "submit",
        f"{player['username']} checked the fix at {player['passed']}/{total}",
    )

    if all(other["submitted"] for other in state["players"]):
        _close_round(state, "all_submitted")

    _save(room, state)
    return jsonify(_payload(state, user))


@bp.post("/<code>/ready")
@login_required
def ready_for_next(user, code):
    room = _load(code)
    if not room:
        return jsonify(error="That room code does not exist"), 404

    state = room.state()
    _reconcile(state)
    player = _find_player(state, user.id)
    if not player:
        return jsonify(error="You are not in this room"), 403
    if state["status"] == "finished":
        return jsonify(error="The match is over — start a rematch instead"), 409
    if state["status"] != "between_rounds":
        return jsonify(error="The round is still running"), 409

    data = request.get_json(silent=True) or {}
    force = bool(data.get("force"))
    if force and state["host_id"] != user.id:
        return jsonify(error="Only the host can force the next round"), 403

    player["ready"] = True
    state["ready_for_next"] = [
        other["user_id"] for other in state["players"] if other["ready"]
    ]
    _feed(state, "ready", f"{player['username']} is ready for round {state['current_round'] + 1}")

    everyone_ready = all(other["ready"] for other in state["players"])
    if everyone_ready or force:
        _start_round(state, state["current_round"] + 1)

    _save(room, state)
    return jsonify(_payload(state, user))


def _match_review(state):
    """Bugs and hints for the result screen."""
    ids = (state.get("challenge_ids") or [])[: int(state.get("rounds") or 0)]
    rows = {
        row.id: row
        for row in BugChallenge.query.filter(BugChallenge.id.in_(ids)).all()
    } if ids else {}

    review = []
    for index, challenge_id in enumerate(ids, start=1):
        row = rows.get(challenge_id)
        review.append(
            {
                "round": index,
                "title": row.title if row else "No challenge available",
                "difficulty": row.difficulty if row else "easy",
                "hint": (row.hint or "") if row else "",
            }
        )
    return review


def _start_rematch(state):
    """Set up a new match. Returns False if the pool is empty."""
    challenge_ids = _draw_challenges(state["rounds"], exclude=state.get("challenge_ids") or ())
    if not challenge_ids:
        return False

    users = {
        row.id: row
        for row in User.query.filter(
            User.id.in_([player["user_id"] for player in state["players"]])
        ).all()
    }
    state["players"] = [
        _new_player(users[player["user_id"]], player.get("color"))
        for player in state["players"]
        if player["user_id"] in users
    ]
    state["podium"] = None
    state["comp"] = None
    state["review"] = None
    state["team"] = None
    state["rounds_solved"] = 0
    state["last_round_summary"] = None
    state["match_id"] = None
    state["current_round"] = 0
    state["challenge_ids"] = challenge_ids
    state["left"] = []

    _feed(
        state,
        "rematch",
        "Comp match again! Fresh bugs incoming"
        if _is_comp(state)
        else "Co-op run again! Fresh bugs incoming",
    )
    _start_round(state, 1)
    return True


@bp.post("/<code>/rematch")
@login_required
def rematch(user, code):
    room = _load(code)
    if not room:
        return jsonify(error="That room code does not exist"), 404

    state = room.state()
    _reconcile(state)
    player = _find_player(state, user.id)
    if not player:
        return jsonify(error="You are not in this room"), 403
    if state["status"] != "finished":
        return jsonify(error="Finish the current match first"), 409

    data = request.get_json(silent=True) or {}
    force = bool(data.get("force"))
    if force and state["host_id"] != user.id:
        return jsonify(error="Only the host can force a rematch"), 403

    player["ready"] = True
    state["ready_for_next"] = [
        other["user_id"] for other in state["players"] if other["ready"]
    ]
    if not force:
        _feed(state, "rematch", f"{player['username']} queued a rematch")

    everyone_queued = all(other["ready"] for other in state["players"])
    if force or everyone_queued:
        if not _start_rematch(state):
            return jsonify(error="No challenges loaded. Run: python backend/seed.py"), 400

    _save(room, state)
    return jsonify(_payload(state, user))


@bp.get("")
@login_required
def list_open_rooms(user):
    """Rooms that still accept players."""
    rooms = ActiveRoom.query.order_by(ActiveRoom.updated_at.desc()).limit(30).all()
    # Skip running rooms idle for 15 minutes.
    stale_before = utcnow() - timedelta(minutes=15)
    open_rooms = []
    for room in rooms:
        state = room.state()
        # Waiting and playing rooms.
        if state.get("status") not in ("waiting", "playing") or state.get("private"):
            continue
        if state.get("status") == "playing" and room.updated_at < stale_before:
            continue
        open_rooms.append(
            {
                "room_code": state["room_code"],
                "host": next(
                    (
                        player["username"]
                        for player in state.get("players", [])
                        if player["user_id"] == state.get("host_id")
                    ),
                    "",
                ),
                "players": len(state.get("players", [])),
                "rounds": state.get("rounds"),
                "round_seconds": state.get("round_seconds"),
                "mode": state.get("mode") or MODE_COOP,
                "status": state.get("status"),
            }
        )
    return jsonify(open_rooms[:10])
