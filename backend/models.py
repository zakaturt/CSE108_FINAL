"""Database models.

Times are UTC without a zone. iso() adds "Z" for the browser.
"""

import json
from datetime import datetime, timezone

from extensions import db
from elo_utils import is_provisional, tier_for

# Only an admin can add a bug to the pool.
STATUS_PENDING = "pending"
STATUS_APPROVED = "approved"
STATUS_REJECTED = "rejected"
STATUSES = (STATUS_PENDING, STATUS_APPROVED, STATUS_REJECTED)


def utcnow():
    """UTC time without a zone. Every column uses this."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def iso(value):
    return value.isoformat() + "Z" if value else None


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(20), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    is_admin = db.Column(db.Boolean, nullable=False, default=False)
    # New players start at 0. Each fixed bug adds a point.
    elo = db.Column(db.Integer, nullable=False, default=0)
    peak_elo = db.Column(db.Integer, nullable=False, default=0)
    games_played = db.Column(db.Integer, nullable=False, default=0)
    wins = db.Column(db.Integer, nullable=False, default=0)
    losses = db.Column(db.Integer, nullable=False, default=0)
    current_streak = db.Column(db.Integer, nullable=False, default=0)
    best_streak = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    def public(self):
        return {
            "id": self.id,
            "username": self.username,
            "is_admin": bool(self.is_admin),
            "elo": self.elo,
            "peak_elo": self.peak_elo,
            "games_played": self.games_played,
            "wins": self.wins,
            "losses": self.losses,
            "win_rate": round(100.0 * self.wins / self.games_played, 1)
            if self.games_played
            else 0.0,
            "current_streak": self.current_streak,
            "best_streak": self.best_streak,
            "tier": tier_for(self.elo),
            "provisional": is_provisional(self.games_played),
            "created_at": iso(self.created_at),
        }


# The pool holds bugs in both languages. Each bug is one language.
LANG_JS = "js"
LANG_PY = "py"
LANGUAGES = (LANG_JS, LANG_PY)


class BugChallenge(db.Model):
    """One broken function, in JavaScript or Python, and its tests."""

    __tablename__ = "bug_challenges"

    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(120), unique=True, nullable=False)
    # "js" or "py". Old rows load as JavaScript.
    language = db.Column(db.String(4), nullable=False, default=LANG_JS)
    prompt = db.Column(db.Text, nullable=False)
    # A nudge, not the fix. Shown after the run.
    hint = db.Column(db.Text, nullable=False, default="")
    buggy_code = db.Column(db.Text, nullable=False)
    fn_name = db.Column(db.String(64), nullable=False)
    # JSON: [{"args": [...], "expected": ...}]
    test_cases_json = db.Column(db.Text, nullable=False, default="[]")
    difficulty = db.Column(db.String(8), nullable=False, default="medium")
    # Seeded bugs start approved. Player bugs wait for an admin.
    status = db.Column(db.String(10), nullable=False, default=STATUS_APPROVED)
    author_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)

    author = db.relationship("User")

    @property
    def test_cases(self):
        try:
            cases = json.loads(self.test_cases_json or "[]")
        except ValueError:
            return []
        return cases if isinstance(cases, list) else []

    def public(self, include_hint=False):
        data = {
            "id": self.id,
            "title": self.title,
            "prompt": self.prompt,
            "language": self.language or LANG_JS,
            "buggy_code": self.buggy_code,
            "fn_name": self.fn_name,
            "test_cases": self.test_cases,
            "difficulty": self.difficulty,
            "status": self.status,
            "author": self.author.username if self.author else "Co'de'Bugging",
        }
        if include_hint:
            data["hint"] = self.hint or ""
        return data


class Match(db.Model):
    __tablename__ = "matches"

    id = db.Column(db.Integer, primary_key=True)
    room_code = db.Column(db.String(8), nullable=False, index=True)
    # "coop" or "comp".
    mode = db.Column(db.String(8), nullable=False, default="coop")
    winner_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    rounds = db.Column(db.Integer, nullable=False, default=1)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    winner = db.relationship("User")
    participants = db.relationship(
        "MatchParticipant",
        back_populates="match",
        cascade="all, delete-orphan",
        order_by="MatchParticipant.elo_delta.desc()",
    )


class MatchParticipant(db.Model):
    __tablename__ = "match_participants"

    id = db.Column(db.Integer, primary_key=True)
    match_id = db.Column(db.Integer, db.ForeignKey("matches.id"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    tests_passed = db.Column(db.Integer, nullable=False, default=0)
    time_ms = db.Column(db.Integer, nullable=False, default=0)
    elo_before = db.Column(db.Integer, nullable=False, default=0)
    elo_after = db.Column(db.Integer, nullable=False, default=0)
    elo_delta = db.Column(db.Integer, nullable=False, default=0)
    badges_json = db.Column(db.Text, nullable=False, default="[]")

    match = db.relationship("Match", back_populates="participants")
    user = db.relationship("User")

    @property
    def badges(self):
        try:
            badges = json.loads(self.badges_json or "[]")
        except ValueError:
            return []
        return badges if isinstance(badges, list) else []


class ActiveRoom(db.Model):
    """One room. Every worker reads the same saved state."""

    __tablename__ = "active_rooms"

    room_code = db.Column(db.String(8), primary_key=True)
    state_json = db.Column(db.Text, nullable=False, default="{}")
    updated_at = db.Column(db.DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    def state(self):
        try:
            return json.loads(self.state_json or "{}")
        except ValueError:
            return {}

    def set_state(self, state):
        self.state_json = json.dumps(state)
        self.updated_at = utcnow()
