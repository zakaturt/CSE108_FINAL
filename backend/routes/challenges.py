"""Bug challenge catalogue, player authoring, and admin review.

Every bug a player writes is stored as ``pending``. It only becomes part of the
match pool when an admin approves it, either from /admin or through the review
endpoint below. Authors can always see their own submissions and their status.
"""

import json
import re

from flask import Blueprint, jsonify, request

from auth_utils import current_user, login_required
from extensions import db
from models import (
    LANG_JS,
    LANGUAGES,
    STATUS_APPROVED,
    STATUS_PENDING,
    STATUS_REJECTED,
    BugChallenge,
)

bp = Blueprint("api_challenges", __name__, url_prefix="/api/challenges")

# JavaScript names may hold $, Python names may not.
FN_NAME_RE = re.compile(r"^[A-Za-z_$][A-Za-z0-9_$]*$")
PY_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
DIFFICULTIES = ("easy", "medium", "hard")
MAX_TESTS = 20


def clean_test_cases(raw, fn_name):
    """Validate ``[{"args": [...], "expected": ...}]`` and return compact JSON."""
    if not isinstance(raw, list) or not raw:
        return None, "Add at least one test case"
    if len(raw) > MAX_TESTS:
        return None, f"A challenge can have at most {MAX_TESTS} test cases"

    cases = []
    for item in raw:
        if not isinstance(item, dict):
            return None, "Each test case needs args and expected"
        args = item.get("args")
        if not isinstance(args, list):
            return None, f"{fn_name} takes its arguments as a JSON list, like [2, 5]"
        if "expected" not in item:
            return None, "Each test case needs an expected value"
        try:
            text = json.dumps({"args": args, "expected": item["expected"]})
        except (TypeError, ValueError):
            return None, "Test values must be JSON: numbers, strings, lists, or objects"
        if len(text) > 4000:
            return None, "A test case is too long"
        cases.append({"args": args, "expected": item["expected"]})
    return json.dumps(cases), None


def visible_to(challenge, user):
    """Approved bugs are public; authors and admins also see everything else."""
    if challenge.status == STATUS_APPROVED:
        return True
    if not user:
        return False
    return bool(user.is_admin or challenge.author_id == user.id)


@bp.get("")
def list_challenges():
    user = current_user()
    rows = BugChallenge.query.order_by(BugChallenge.id.asc()).all()
    return jsonify([row.public() for row in rows if visible_to(row, user)])


@bp.get("/mine")
@login_required
def my_challenges(user):
    """A player's own submissions, newest first, with their review status."""
    rows = (
        BugChallenge.query.filter_by(author_id=user.id)
        .order_by(BugChallenge.id.desc())
        .all()
    )
    return jsonify([row.public() for row in rows])


@bp.get("/pending")
@login_required
def pending_challenges(user):
    """The review queue: player submissions waiting for an admin decision."""
    if not user.is_admin:
        return jsonify(error="Only an admin can see the review queue"), 403

    rows = (
        BugChallenge.query.filter_by(status=STATUS_PENDING)
        .order_by(BugChallenge.id.asc())
        .all()
    )
    return jsonify([row.public() for row in rows])


@bp.get("/all")
@login_required
def all_challenges(user):
    """Admin view of every bug: pending, approved and rejected, newest first."""
    if not user.is_admin:
        return jsonify(error="Only an admin can see every bug"), 403

    rows = BugChallenge.query.order_by(BugChallenge.id.desc()).all()
    return jsonify([row.public() for row in rows])


@bp.post("")
@login_required
def create_challenge(user):
    data = request.get_json(silent=True) or {}
    title = (data.get("title") or "").strip()
    prompt = (data.get("prompt") or "").strip()
    hint = (data.get("hint") or "").strip()
    buggy_code = data.get("buggy_code") or ""
    fn_name = (data.get("fn_name") or "").strip()
    difficulty = (data.get("difficulty") or "medium").strip().lower()
    language = (data.get("language") or LANG_JS).strip().lower()

    if not title or len(title) > 120:
        return jsonify(error="Give the challenge a title (max 120 characters)"), 400
    if not prompt or len(prompt) > 5000:
        return jsonify(error="Describe the bug in the prompt"), 400
    if len(hint) > 1000:
        return jsonify(error="Keep the hint under 1000 characters"), 400
    if not buggy_code.strip() or len(buggy_code) > 20000:
        return jsonify(error="Paste the broken function"), 400
    if language not in LANGUAGES:
        return jsonify(error="Language must be js or py"), 400
    name_re = PY_NAME_RE if language == "py" else FN_NAME_RE
    if not name_re.match(fn_name):
        return jsonify(
            error=(
                "Name the function with letters, numbers and _ (Python)"
                if language == "py"
                else "Name the function with letters, numbers, _ or $"
            )
        ), 400
    if difficulty not in DIFFICULTIES:
        return jsonify(error="Difficulty must be easy, medium, or hard"), 400
    existing = BugChallenge.query.filter(
        db.func.lower(BugChallenge.title) == title.lower()
    ).first()
    if existing and existing.status != STATUS_REJECTED:
        return jsonify(error="A challenge with that title already exists"), 409
    # A title is unique, so a resubmission reuses its rejected row.
    if existing and existing.author_id != user.id:
        return jsonify(error="That rejected title belongs to another author"), 409

    cases_json, error = clean_test_cases(data.get("test_cases"), fn_name)
    if error:
        return jsonify(error=error), 400

    challenge = existing or BugChallenge()
    challenge.title = title
    challenge.prompt = prompt
    challenge.hint = hint
    challenge.language = language
    challenge.buggy_code = buggy_code
    challenge.fn_name = fn_name
    challenge.test_cases_json = cases_json
    challenge.difficulty = difficulty
    challenge.status = STATUS_APPROVED if user.is_admin else STATUS_PENDING
    challenge.author_id = user.id
    db.session.add(challenge)
    db.session.commit()
    return jsonify(challenge.public()), 201


@bp.post("/<int:challenge_id>/review")
@login_required
def review_challenge(user, challenge_id):
    """Admin decision on a submitted bug: approve into the pool, or reject."""
    if not user.is_admin:
        return jsonify(error="Only an admin can review submitted bugs"), 403

    challenge = db.session.get(BugChallenge, challenge_id)
    if not challenge:
        return jsonify(error="That challenge does not exist"), 404

    status = str((request.get_json(silent=True) or {}).get("status", "")).strip().lower()
    if status not in (STATUS_APPROVED, STATUS_REJECTED):
        return jsonify(error="Status must be approved or rejected"), 400

    challenge.status = status
    db.session.commit()
    return jsonify(challenge.public())
