"""JWT-in-HttpOnly-cookie auth.

Single-origin deployment means the cookie needs no CORS workarounds. Bearer
tokens are also accepted (same JWT) so scripts and tests can drive the API.
"""

import datetime as dt
import os
from functools import wraps

import bcrypt
import jwt
from flask import current_app, g, jsonify, request

from extensions import db
from models import User

COOKIE_NAME = "cdb_token"
PASSWORD_MAX_BYTES = 72  # bcrypt's hard limit


def hash_password(password):
    raw = (password or "").encode("utf-8")[:PASSWORD_MAX_BYTES]
    return bcrypt.hashpw(raw, bcrypt.gensalt()).decode("utf-8")


def check_password(password, password_hash):
    if not password_hash:
        return False
    try:
        return bcrypt.checkpw(
            (password or "").encode("utf-8")[:PASSWORD_MAX_BYTES],
            password_hash.encode("utf-8"),
        )
    except ValueError:
        return False


def _secret():
    return current_app.config["SECRET_KEY"]


def make_token(user_id):
    now = dt.datetime.now(dt.timezone.utc)
    days = int(current_app.config["JWT_DAYS"])
    payload = {
        "sub": str(user_id),
        "iat": int(now.timestamp()),
        "exp": int((now + dt.timedelta(days=days)).timestamp()),
    }
    return jwt.encode(payload, _secret(), algorithm="HS256")


def issue_login(response, user):
    days = int(current_app.config["JWT_DAYS"])
    response.set_cookie(
        COOKIE_NAME,
        make_token(user.id),
        max_age=days * 24 * 3600,
        httponly=True,
        samesite="Lax",
        secure=os.environ.get("COOKIE_SECURE", "0") == "1",
        path="/",
    )
    return response


def clear_login(response):
    response.delete_cookie(COOKIE_NAME, path="/")
    return response


def _raw_token():
    token = request.cookies.get(COOKIE_NAME)
    if token:
        return token
    header = request.headers.get("Authorization", "")
    if header.startswith("Bearer "):
        return header[7:].strip() or None
    return None


def current_user():
    """The signed-in User, or None. Cached per request in ``g``."""
    if getattr(g, "_cdb_user_loaded", False):
        return g._cdb_user
    g._cdb_user_loaded = True
    g._cdb_user = None
    token = _raw_token()
    if token:
        try:
            payload = jwt.decode(token, _secret(), algorithms=["HS256"])
            user_id = int(payload["sub"])
        except (jwt.InvalidTokenError, KeyError, TypeError, ValueError):
            user_id = None
        if user_id is not None:
            g._cdb_user = db.session.get(User, user_id)
    return g._cdb_user


def login_required(view):
    @wraps(view)
    def wrapper(*args, **kwargs):
        user = current_user()
        if not user:
            return jsonify(error="Sign in required"), 401
        return view(user, *args, **kwargs)

    return wrapper
