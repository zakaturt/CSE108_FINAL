"""Chess Site: signup, login, and web-development problems.

Passwords are stored with Werkzeug's PBKDF2 hash. The hash string includes
a random salt, so the same password does not produce the same stored value.
Code is not executed on the server. The browser runs and tests it.
"""

import json
import os
import re
import secrets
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


class Problem(db.Model):
    __tablename__ = "problems"
    id = db.Column(db.Integer, primary_key=True)
    author_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    title = db.Column(db.String(120), nullable=False)
    description = db.Column(db.Text, nullable=False)
    starter_html = db.Column(db.Text, nullable=False, default="")
    starter_css = db.Column(db.Text, nullable=False, default="")
    starter_js = db.Column(db.Text, nullable=False, default="")
    focus = db.Column(db.String(8), nullable=False, default="html")
    official = db.Column(db.Boolean, nullable=False, default=False)
    # Set for problems loaded from backend/official/<slug>/. Empty for problems added on the site.
    slug = db.Column(db.String(80), unique=True)
    author = db.relationship("User")
    tests = db.relationship("ProblemTest", cascade="all, delete-orphan")

    def public(self, include_code=False):
        data = {
            "id": self.id,
            "title": self.title,
            "description": self.description,
            "author": self.author.display_name,
            "authorId": self.author_id,
            "testCount": len(self.tests),
            "focus": self.focus or "html",
            "official": bool(self.official),
        }
        if include_code:
            data["starterHtml"] = self.starter_html
            data["starterCss"] = self.starter_css
            data["starterJs"] = self.starter_js
            data["tests"] = [
                {
                    "id": test.id,
                    "label": test.label,
                    "selector": test.selector,
                    "expected": test.expected,
                }
                for test in self.tests
            ]
        return data


class ProblemTest(db.Model):
    """A check the problem author wrote: text inside a CSS selector."""

    __tablename__ = "problem_tests"
    id = db.Column(db.Integer, primary_key=True)
    problem_id = db.Column(db.Integer, db.ForeignKey("problems.id"), nullable=False)
    label = db.Column(db.String(120), nullable=False)
    selector = db.Column(db.String(200), nullable=False)
    expected = db.Column(db.Text, nullable=False, default="")


class Draft(db.Model):
    __tablename__ = "drafts"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    problem_id = db.Column(db.Integer, db.ForeignKey("problems.id"), nullable=False)
    html = db.Column(db.Text, nullable=False, default="")
    css = db.Column(db.Text, nullable=False, default="")
    js = db.Column(db.Text, nullable=False, default="")
    __table_args__ = (db.UniqueConstraint("user_id", "problem_id"),)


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
    if User.query.filter(db.func.lower(User.username) == username.lower()).first():
        return jsonify(error="That username is already taken"), 400

    user = User(
        username=username,
        display_name=display_name,
        password_hash=hash_password(password),
    )
    db.session.add(user)
    db.session.commit()
    return jsonify(ok=True), 201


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


# ---------- Problems ----------
def clean_code(value, label):
    text = value if isinstance(value, str) else ""
    if len(text) > 50000:
        return None, f"{label} is too long"
    return text, None


def clean_tests(raw):
    if raw in (None, ""):
        return [], None
    if not isinstance(raw, list):
        return None, "Tests must be a list"
    if len(raw) > 20:
        return None, "A problem can have at most 20 tests"
    tests = []
    for item in raw:
        if not isinstance(item, dict):
            return None, "Each test needs a selector and expected text"
        selector = (item.get("selector") or "").strip()
        expected = item.get("expected")
        expected = "" if expected is None else str(expected)
        label = (item.get("label") or "").strip() or selector
        if not selector and not expected:
            continue
        if not selector:
            return None, "Each test needs a CSS selector"
        if len(selector) > 200 or len(label) > 120 or len(expected) > 5000:
            return None, "A test is too long"
        tests.append({"label": label, "selector": selector, "expected": expected})
    return tests, None


@app.get("/api/problems")
@login_required
def list_problems(user):
    rows = Problem.query.order_by(Problem.id.desc()).all()
    return jsonify([row.public() for row in rows])


@app.post("/api/problems")
@login_required
def create_problem(user):
    data = request.get_json() or {}
    title = (data.get("title") or "").strip()
    description = (data.get("description") or "").strip()
    if not title:
        return jsonify(error="Title is required"), 400
    if len(title) > 120:
        return jsonify(error="Title is too long"), 400
    if not description:
        return jsonify(error="Description is required"), 400
    if len(description) > 20000:
        return jsonify(error="Description is too long"), 400
    focus = (data.get("focus") or "html").strip().lower()
    if focus not in ("html", "css", "js"):
        return jsonify(error="Pick HTML, CSS, or JavaScript"), 400
    html, error = clean_code(data.get("starterHtml"), "Starter HTML")
    if error:
        return jsonify(error=error), 400
    css, error = clean_code(data.get("starterCss"), "Starter CSS")
    if error:
        return jsonify(error=error), 400
    js, error = clean_code(data.get("starterJs"), "Starter JavaScript")
    if error:
        return jsonify(error=error), 400
    tests, error = clean_tests(data.get("tests"))
    if error:
        return jsonify(error=error), 400
    if not tests:
        return jsonify(error="Add at least one test"), 400

    problem = Problem(
        author_id=user.id,
        title=title,
        description=description,
        starter_html=html,
        starter_css=css,
        starter_js=js,
        focus=focus,
        official=False,
    )
    db.session.add(problem)
    db.session.flush()
    for test in tests:
        db.session.add(ProblemTest(problem_id=problem.id, **test))
    db.session.commit()
    return jsonify(problem.public()), 201


@app.get("/api/problems/<int:problem_id>")
@login_required
def get_problem(user, problem_id):
    problem = db.session.get(Problem, problem_id)
    if not problem:
        return jsonify(error="Not found"), 404
    draft = Draft.query.filter_by(user_id=user.id, problem_id=problem.id).first()
    data = problem.public(include_code=True)
    data["draft"] = (
        {"html": draft.html, "css": draft.css, "js": draft.js} if draft else None
    )
    return jsonify(data)


@app.put("/api/problems/<int:problem_id>/draft")
@login_required
def save_draft(user, problem_id):
    problem = db.session.get(Problem, problem_id)
    if not problem:
        return jsonify(error="Not found"), 404
    data = request.get_json() or {}
    html, error = clean_code(data.get("html"), "HTML")
    if error:
        return jsonify(error=error), 400
    css, error = clean_code(data.get("css"), "CSS")
    if error:
        return jsonify(error=error), 400
    js, error = clean_code(data.get("js"), "JavaScript")
    if error:
        return jsonify(error=error), 400
    draft = Draft.query.filter_by(user_id=user.id, problem_id=problem.id).first()
    if not draft:
        draft = Draft(user_id=user.id, problem_id=problem.id)
        db.session.add(draft)
    draft.html = html
    draft.css = css
    draft.js = js
    db.session.commit()
    return jsonify(ok=True)


@app.delete("/api/problems/<int:problem_id>")
@login_required
def delete_problem(user, problem_id):
    problem = db.session.get(Problem, problem_id)
    if not problem or problem.author_id != user.id:
        return jsonify(error="Not found"), 404
    ProblemTest.query.filter_by(problem_id=problem.id).delete()
    Draft.query.filter_by(problem_id=problem.id).delete()
    db.session.delete(problem)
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


OFFICIAL_DIR = os.path.join(BASE_DIR, "official")
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def official_files():
    """Every file under backend/official, so debug mode restarts when one changes."""
    found = []
    if not os.path.isdir(OFFICIAL_DIR):
        return found
    for root, dirs, files in os.walk(OFFICIAL_DIR):
        dirs[:] = [name for name in dirs if not name.startswith(".")]
        for name in files:
            if not name.startswith("."):
                found.append(os.path.join(root, name))
    return found


def read_official_text(folder, filename):
    path = os.path.join(folder, filename)
    if not os.path.isfile(path):
        return ""
    with open(path, encoding="utf-8") as handle:
        return handle.read()


def read_official_problem(folder, slug):
    """Read one backend/official/<slug>/ folder. Raises ValueError with the folder name."""
    meta_path = os.path.join(folder, "problem.json")
    label = slug + "/"
    if not os.path.isfile(meta_path):
        raise ValueError(f"{label} needs a problem.json file")
    try:
        with open(meta_path, encoding="utf-8") as handle:
            data = json.load(handle)
    except json.JSONDecodeError as exc:
        raise ValueError(f"{label}problem.json is not valid JSON ({exc})") from exc
    if not isinstance(data, dict):
        raise ValueError(f"{label}problem.json must be a JSON object")

    title = (data.get("title") or "").strip()
    description = (data.get("description") or "").strip()
    focus = (data.get("focus") or "").strip().lower()
    if not title:
        raise ValueError(f"{label}problem.json needs a title")
    if len(title) > 120:
        raise ValueError(f"{label}title is too long")
    if not description:
        raise ValueError(f"{label}problem.json needs a description")
    if len(description) > 20000:
        raise ValueError(f"{label}description is too long")
    if focus not in ("html", "css", "js"):
        raise ValueError(f"{label}focus must be html, css, or js")

    html = read_official_text(folder, "index.html")
    css = read_official_text(folder, "styles.css")
    js = read_official_text(folder, "script.js")
    for text, name in ((html, "index.html"), (css, "styles.css"), (js, "script.js")):
        if len(text) > 50000:
            raise ValueError(f"{label}{name} is too long")

    raw_tests = data.get("tests")
    if not isinstance(raw_tests, list) or not raw_tests:
        raise ValueError(f"{label}problem.json needs at least one test")
    if len(raw_tests) > 20:
        raise ValueError(f"{label}problem.json can have at most 20 tests")
    tests = []
    for item in raw_tests:
        if not isinstance(item, dict):
            raise ValueError(f"{label}each test needs a selector and expected text")
        selector = (item.get("selector") or "").strip()
        expected = item.get("expected")
        expected = "" if expected is None else str(expected)
        test_label = (item.get("label") or "").strip() or selector
        if not selector:
            raise ValueError(f"{label}each test needs a CSS selector")
        if len(selector) > 200 or len(test_label) > 120 or len(expected) > 5000:
            raise ValueError(f"{label}a test is too long")
        tests.append({"label": test_label, "selector": selector, "expected": expected})

    return {
        "title": title,
        "description": description,
        "focus": focus,
        "html": html,
        "css": css,
        "js": js,
        "tests": tests,
    }


def official_author():
    """The account shown as the author of problems that come from the repo."""
    author = User.query.filter_by(username="examples").first()
    if author:
        return author
    author = User(
        username="examples",
        display_name="Examples",
        password_hash=hash_password(secrets.token_urlsafe(24)),
    )
    db.session.add(author)
    db.session.flush()
    return author


def load_official_problems():
    """Create and update Official problems from backend/official/<folder>/.

    Each folder is one problem someone can add in a pull request. Removing a
    folder removes that problem on the next startup. Problems added with the
    form on the site are left alone.
    """
    if not os.path.isdir(OFFICIAL_DIR):
        return
    loaded = []
    seen_titles = set()
    for name in sorted(os.listdir(OFFICIAL_DIR)):
        folder = os.path.join(OFFICIAL_DIR, name)
        if not os.path.isdir(folder) or name.startswith("."):
            continue
        if not SLUG_RE.match(name):
            raise ValueError(
                f"{name}/: rename the folder with lowercase words and hyphens, like say-hello"
            )
        fields = read_official_problem(folder, name)
        title_key = fields["title"].casefold()
        if title_key in seen_titles:
            raise ValueError(f"{name}/: another official problem already uses this title")
        seen_titles.add(title_key)
        loaded.append((name, fields))

    author = official_author() if loaded else None
    slugs = set()
    for slug, fields in loaded:
        slugs.add(slug)
        problem = Problem.query.filter_by(slug=slug).first()
        if not problem:
            problem = Problem.query.filter_by(title=fields["title"], official=True, slug=None).first()
        if problem:
            starters_changed = (
                problem.starter_html != fields["html"]
                or problem.starter_css != fields["css"]
                or problem.starter_js != fields["js"]
                or (problem.focus or "html") != fields["focus"]
            )
        else:
            problem = Problem(author_id=author.id)
            db.session.add(problem)
            starters_changed = False
        problem.slug = slug
        problem.author_id = author.id
        problem.title = fields["title"]
        problem.description = fields["description"]
        problem.starter_html = fields["html"]
        problem.starter_css = fields["css"]
        problem.starter_js = fields["js"]
        problem.focus = fields["focus"]
        problem.official = True
        db.session.flush()
        ProblemTest.query.filter_by(problem_id=problem.id).delete()
        for test in fields["tests"]:
            db.session.add(ProblemTest(problem_id=problem.id, **test))
        if starters_changed:
            Draft.query.filter_by(problem_id=problem.id).delete()

    for problem in Problem.query.filter(Problem.slug.isnot(None), Problem.official.is_(True)).all():
        if problem.slug not in slugs:
            ProblemTest.query.filter_by(problem_id=problem.id).delete()
            Draft.query.filter_by(problem_id=problem.id).delete()
            db.session.delete(problem)
    db.session.commit()


def ensure_official_column():
    """Older database files were created before problems had an official flag."""
    rows = db.session.execute(db.text("PRAGMA table_info(problems)")).fetchall()
    if not rows or any(row[1] == "official" for row in rows):
        return
    db.session.execute(
        db.text("ALTER TABLE problems ADD COLUMN official BOOLEAN NOT NULL DEFAULT 0")
    )
    db.session.commit()


def ensure_slug_column():
    """Older database files were created before official problems had a folder name."""
    rows = db.session.execute(db.text("PRAGMA table_info(problems)")).fetchall()
    if rows and not any(row[1] == "slug" for row in rows):
        db.session.execute(db.text("ALTER TABLE problems ADD COLUMN slug VARCHAR(80)"))
        db.session.commit()
    db.session.execute(db.text("CREATE UNIQUE INDEX IF NOT EXISTS ix_problems_slug ON problems (slug)"))
    db.session.commit()


def ensure_focus_column():
    """Older database files were created before problems had a focus column."""
    rows = db.session.execute(db.text("PRAGMA table_info(problems)")).fetchall()
    if not rows or any(row[1] == "focus" for row in rows):
        return
    db.session.execute(
        db.text("ALTER TABLE problems ADD COLUMN focus VARCHAR(8) NOT NULL DEFAULT 'html'")
    )
    db.session.commit()


with app.app_context():
    db.create_all()
    ensure_focus_column()
    ensure_official_column()
    ensure_slug_column()
    load_official_problems()


if __name__ == "__main__":
    debug = os.environ.get("FLASK_DEBUG", "0") == "1"
    app.run(
        host="0.0.0.0",
        port=int(os.environ.get("PORT", "5050")),
        debug=debug,
        use_reloader=debug,
        extra_files=official_files(),
    )
