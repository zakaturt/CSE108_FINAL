"""Public profiles, match history, and the leaderboard."""

from flask import Blueprint, jsonify

from extensions import db
from models import Match, MatchParticipant, User

bp = Blueprint("api_users", __name__, url_prefix="/api")

HISTORY_LIMIT = 15
LEADERBOARD_LIMIT = 25


@bp.get("/users/<username>")
def get_user(username):
    user = User.query.filter(db.func.lower(User.username) == username.lower()).first()
    if not user:
        return jsonify(error="No such player"), 404

    rows = (
        MatchParticipant.query.filter_by(user_id=user.id)
        .order_by(MatchParticipant.id.desc())
        .limit(HISTORY_LIMIT)
        .all()
    )
    history = []
    for row in rows:
        match = row.match
        history.append(
            {
                "match_id": row.match_id,
                "room_code": match.room_code if match else "",
                "rounds": match.rounds if match else 0,
                "created_at": match.created_at.isoformat() + "Z" if match else None,
                "won": bool(match and match.winner_id == user.id),
                "mode": (match.mode if match else None) or "coop",
                "winner": match.winner.username if match and match.winner else "",
                "elo_before": row.elo_before,
                "elo_after": row.elo_after,
                "elo_delta": row.elo_delta,
                "tests_passed": row.tests_passed,
                "time_ms": row.time_ms,
                "badges": row.badges,
            }
        )

    profile = user.public()
    profile["matches"] = history
    return jsonify(profile)


@bp.get("/leaderboard")
def leaderboard():
    rows = (
        User.query.order_by(User.elo.desc(), User.username.asc())
        .limit(LEADERBOARD_LIMIT)
        .all()
    )
    return jsonify(
        [
            {
                "rank": index + 1,
                **row.public(),
            }
            for index, row in enumerate(rows)
        ]
    )
