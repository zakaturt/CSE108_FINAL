"""Registration, sign-in, sign-out."""

import re

from flask import Blueprint, jsonify, make_response, request

from auth_utils import (
    check_password,
    clear_login,
    current_user,
    hash_password,
    issue_login,
)
from extensions import db
from models import User

bp = Blueprint("api_auth", __name__, url_prefix="/api/auth")

USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{3,20}$")
MIN_PASSWORD = 6


def _find(username):
    return User.query.filter(db.func.lower(User.username) == username.lower()).first()


@bp.post("/register")
def register():
    data = request.get_json(silent=True) or {}
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""

    if not USERNAME_RE.match(username):
        return jsonify(error="Use 3–20 letters, numbers, or underscores"), 400
    if len(password) < MIN_PASSWORD:
        return jsonify(error=f"Password needs at least {MIN_PASSWORD} characters"), 400
    if _find(username):
        return jsonify(error="That username is already taken"), 409

    user = User(username=username, password_hash=hash_password(password))
    db.session.add(user)
    db.session.commit()

    return issue_login(make_response(jsonify(user.public()), 201), user)


@bp.post("/login")
def login():
    data = request.get_json(silent=True) or {}
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""

    user = _find(username) if username else None
    if not user or not check_password(password, user.password_hash):
        return jsonify(error="Invalid username or password"), 401

    return issue_login(make_response(jsonify(user.public())), user)


@bp.post("/logout")
def logout():
    return clear_login(make_response(jsonify(ok=True)))


@bp.get("/me")
def me():
    user = current_user()
    if not user:
        return jsonify(error="Not signed in"), 401
    return jsonify(user.public())
