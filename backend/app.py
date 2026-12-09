"""Chess Site: signup, login, and one sample table.

Replace the Entry model and the /api/entries routes with your own idea.
Passwords are stored with Werkzeug's PBKDF2 hash. The hash string includes
a random salt, so the same password does not produce the same stored value.
"""

import os
import re
from functools import wraps

from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_from_directory, session
from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import check_password_hash, generate_password_hash

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))

app = Flask(__name__)
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY", "dev-only-change-me")
app.config["SQLALCHEMY_DATABASE_URI"] = os.environ.get(
    "DATABASE_URL", "sqlite:///" + os.path.join(BASE_DIR, "app.db")
)
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"

DIST_DIR = os.path.join(BASE_DIR, "..", "frontend", "dist")
db = SQLAlchemy(app)

USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{3,32}$")


# ---------- Models ----------
class User(db.Model):
    __tablename__ = "users"
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(32), unique=True, nullable=False)
    display_name = db.Column(db.String(80), nullable=False)
    # method$iterations$salt$hash — salt is random per password
    password_hash = db.Column(db.String(255), nullable=False)

    def public(self):
        return {"id": self.id, "username": self.username, "displayName": self.display_name}


class Entry(db.Model):
    """Sample rows owned by one user. Rename or delete this when you pick an idea."""

    __tablename__ = "entries"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    title = db.Column(db.String(120), nullable=False)
    body = db.Column(db.Text, nullable=False, default="")
    user = db.relationship("User")

    def public(self):
        return {"id": self.id, "title": self.title, "body": self.body}


# ---------- Helpers ----------
def current_user():
    uid = session.get("user_id")
    return db.session.get(User, uid) if uid else None


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = current_user()
        if not user:
            return jsonify(error="Not logged in"), 401
        return fn(user, *args, **kwargs)

    return wrapper


def hash_password(password):
    return generate_password_hash(password, method="pbkdf2:sha256")


# ---------- Auth ----------
@app.post("/api/signup")
def signup():
    data = request.get_json() or {}
    username = (data.get("username") or "").strip()
    display_name = (data.get("displayName") or "").strip()
    password = data.get("password") or ""

    if not USERNAME_RE.match(username):
        return jsonify(error="Username must be 3–32 letters, numbers, or underscores"), 400
    if not display_name or len(display_name) > 80:
        return jsonify(error="Display name is required"), 400
    if len(password) < 8:
        return jsonify(error="Password must be at least 8 characters"), 400
    if User.query.filter(db.func.lower(User.username) == username.lower()).first():
        return jsonify(error="That username is already taken"), 400

    user = User(
        username=username,
        display_name=display_name,
        password_hash=hash_password(password),
    )
    db.session.add(user)
    db.session.commit()
    session.clear()
    session["user_id"] = user.id
    return jsonify(user.public()), 201


@app.post("/api/login")
def login():
    data = request.get_json() or {}
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    user = User.query.filter(db.func.lower(User.username) == username.lower()).first()
    if not user or not check_password_hash(user.password_hash, password):
        return jsonify(error="Invalid username or password"), 401
    session.clear()
    session["user_id"] = user.id
    return jsonify(user.public())


@app.post("/api/logout")
def logout():
    session.clear()
    return jsonify(ok=True)


@app.get("/api/me")
def me():
    user = current_user()
    if not user:
        return jsonify(error="Not logged in"), 401
    return jsonify(user.public())


# ---------- Sample data (replace this section) ----------
@app.get("/api/entries")
@login_required
def list_entries(user):
    rows = Entry.query.filter_by(user_id=user.id).order_by(Entry.id.desc()).all()
    return jsonify([row.public() for row in rows])


@app.post("/api/entries")
@login_required
def create_entry(user):
    data = request.get_json() or {}
    title = (data.get("title") or "").strip()
    body = (data.get("body") or "").strip()
    if not title:
        return jsonify(error="Title is required"), 400
    if len(title) > 120:
        return jsonify(error="Title is too long"), 400
    row = Entry(user_id=user.id, title=title, body=body)
    db.session.add(row)
    db.session.commit()
    return jsonify(row.public()), 201


@app.delete("/api/entries/<int:entry_id>")
@login_required
def delete_entry(user, entry_id):
    row = db.session.get(Entry, entry_id)
    if not row or row.user_id != user.id:
        return jsonify(error="Not found"), 404
    db.session.delete(row)
    db.session.commit()
    return jsonify(ok=True)


# ---------- Serve the built frontend ----------
@app.get("/")
@app.get("/<path:path>")
def serve_frontend(path=""):
    if path.startswith("api/"):
        return jsonify(error="Not found"), 404
    if not os.path.isfile(os.path.join(DIST_DIR, "index.html")):
        return jsonify(
            error="Frontend not built. From frontend/, run npm install and npm run build."
        ), 404
    if path and os.path.isfile(os.path.join(DIST_DIR, path)):
        return send_from_directory(DIST_DIR, path)
    return send_from_directory(DIST_DIR, "index.html")


with app.app_context():
    db.create_all()


if __name__ == "__main__":
    debug = os.environ.get("FLASK_DEBUG", "0") == "1"
    app.run(
        host="0.0.0.0",
        port=int(os.environ.get("PORT", "5050")),
        debug=debug,
        use_reloader=debug,
    )
