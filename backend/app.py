"""CSE 108 LEET: signup, login, and web-development problems.

Passwords are stored with Werkzeug's PBKDF2 hash. The hash string includes
a random salt, so the same password does not produce the same stored value.
"""

import json
import os
import re
import secrets
from datetime import datetime, timezone
from functools import wraps

from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_from_directory, session
from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import check_password_hash, generate_password_hash

from python_runner import run_student_python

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
    starter_py = db.Column(db.Text, nullable=False, default="")
    function_name = db.Column(db.String(64), nullable=False, default="")
    focus = db.Column(db.String(8), nullable=False, default="html")
    difficulty = db.Column(db.String(8), nullable=False, default="easy")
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
            "difficulty": self.difficulty or "easy",
            "official": bool(self.official),
        }
        if include_code:
            data["starterHtml"] = self.starter_html
            data["starterCss"] = self.starter_css
            data["starterJs"] = self.starter_js
            data["starterPy"] = self.starter_py or ""
            data["functionName"] = self.function_name or ""
            data["tests"] = [self.test_public(test) for test in self.tests]
        return data

    def test_public(self, test):
        item = {
            "id": test.id,
            "label": test.label,
            "selector": test.selector,
            "expected": test.expected,
        }
        if (self.focus or "") == "python":
            item["args"] = json.loads(test.args or "[]")
            item["expected"] = json.loads(test.expected) if test.expected != "" else None
        return item


class ProblemTest(db.Model):
    """A check the problem author wrote: text inside a CSS selector."""

    __tablename__ = "problem_tests"
    id = db.Column(db.Integer, primary_key=True)
    problem_id = db.Column(db.Integer, db.ForeignKey("problems.id"), nullable=False)
    label = db.Column(db.String(120), nullable=False)
    selector = db.Column(db.String(200), nullable=False)
    expected = db.Column(db.Text, nullable=False, default="")
    # JSON list of arguments for a Python function. Empty for a page test.
    args = db.Column(db.Text, nullable=False, default="")


class Draft(db.Model):
    __tablename__ = "drafts"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    problem_id = db.Column(db.Integer, db.ForeignKey("problems.id"), nullable=False)
    html = db.Column(db.Text, nullable=False, default="")
    css = db.Column(db.Text, nullable=False, default="")
    js = db.Column(db.Text, nullable=False, default="")
    py = db.Column(db.Text, nullable=False, default="")
    __table_args__ = (db.UniqueConstraint("user_id", "problem_id"),)


class Vote(db.Model):
    """One user's thumb on a public problem. 1 is up, -1 is down."""

    __tablename__ = "votes"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    problem_id = db.Column(db.Integer, db.ForeignKey("problems.id"), nullable=False)
    value = db.Column(db.Integer, nullable=False)
    __table_args__ = (db.UniqueConstraint("user_id", "problem_id"),)


class Solved(db.Model):
    """A problem a user has passed every test on."""

    __tablename__ = "solved"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    problem_id = db.Column(db.Integer, db.ForeignKey("problems.id"), nullable=False)
    solved_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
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


def record_solved(user_id, problem_id):
    if not Solved.query.filter_by(user_id=user_id, problem_id=problem_id).first():
        db.session.add(Solved(user_id=user_id, problem_id=problem_id))
        db.session.commit()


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
def registered_user_count():
    """People who signed up. The examples account only owns official problems."""
    return User.query.filter(User.username != "examples").count()


def vote_fields_for(problems, user):
    """Score is thumbs up minus thumbs down. Popular means that score is at least 20% of accounts."""
    user_count = registered_user_count()
    ids = [problem.id for problem in problems]
    votes = Vote.query.filter(Vote.problem_id.in_(ids)).all() if ids else []
    scores = {}
    mine = {}
    for vote in votes:
        scores[vote.problem_id] = scores.get(vote.problem_id, 0) + vote.value
        if vote.user_id == user.id:
            mine[vote.problem_id] = vote.value
    fields = {}
    for problem in problems:
        score = scores.get(problem.id, 0)
        fields[problem.id] = {
            "score": score,
            "myVote": mine.get(problem.id, 0),
            "popular": (not problem.official) and user_count > 0 and score >= 0.2 * user_count,
        }
    return fields


def vote_fields(problem, user):
    return vote_fields_for([problem], user)[problem.id]


def clean_code(value, label):
    text = value if isinstance(value, str) else ""
    if len(text) > 50000:
        return None, f"{label} is too long"
    return text, None


FUNCTION_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


def call_label(function_name, args):
    inside = ", ".join(json.dumps(arg) for arg in args)
    label = f"{function_name}({inside})"
    return label if len(label) <= 120 else function_name


def clean_python_tests(raw, function_name):
    if not isinstance(raw, list):
        return None, "Tests must be a list"
    if len(raw) > 20:
        return None, "A problem can have at most 20 tests"
    tests = []
    for item in raw:
        if not isinstance(item, dict):
            return None, "Each test needs arguments and an expected return value"
        args = item.get("args")
        if not isinstance(args, list):
            return None, "Arguments must be a JSON list, like [1, 2] or [[1, 2, 3]]"
        if "expected" not in item:
            return None, "Each test needs an expected return value"
        expected = item.get("expected")
        try:
            args_text = json.dumps(args)
            expected_text = json.dumps(expected)
        except TypeError:
            return None, "Test values must be JSON: numbers, strings, lists, or dicts"
        if len(args_text) > 5000 or len(expected_text) > 5000:
            return None, "A test is too long"
        tests.append({
            "label": call_label(function_name, args),
            "selector": function_name,
            "expected": expected_text,
            "args": args_text,
        })
    return tests, None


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
        tests.append({"label": label, "selector": selector, "expected": expected, "args": ""})
    return tests, None


@app.get("/api/problems")
@login_required
def list_problems(user):
    rows = Problem.query.order_by(Problem.id.desc()).all()
    votes = vote_fields_for(rows, user)
    solved_ids = {s.problem_id for s in Solved.query.filter_by(user_id=user.id).all()}
    cards = []
    for row in rows:
        card = row.public()
        card.update(votes[row.id])
        card["solved"] = row.id in solved_ids
        cards.append(card)
    return jsonify(cards)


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
    difficulty = (data.get("difficulty") or "easy").strip().lower()
    if difficulty not in ("easy", "medium", "hard"):
        return jsonify(error="Difficulty must be easy, medium, or hard"), 400
    focus = (data.get("focus") or "html").strip().lower()
    if focus not in ("html", "css", "js", "python"):
        return jsonify(error="Pick HTML, CSS, JavaScript, or Python"), 400
    if focus == "python":
        html, css, js = "", "", ""
        py, error = clean_code(data.get("starterPy"), "Python")
        if error:
            return jsonify(error=error), 400
        function_name = (data.get("functionName") or "").strip()
        if not FUNCTION_RE.match(function_name):
            return jsonify(error="Name the function with letters, numbers, and underscores"), 400
        tests, error = clean_python_tests(data.get("tests"), function_name)
    else:
        py = ""
        function_name = ""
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
        starter_py=py,
        function_name=function_name,
        focus=focus,
        difficulty=difficulty,
        official=False,
    )
    db.session.add(problem)
    db.session.flush()
    for test in tests:
        db.session.add(ProblemTest(problem_id=problem.id, **test))
    db.session.commit()
    card = problem.public()
    card.update(vote_fields(problem, user))
    return jsonify(card), 201


@app.get("/api/problems/<int:problem_id>")
@login_required
def get_problem(user, problem_id):
    problem = db.session.get(Problem, problem_id)
    if not problem:
        return jsonify(error="Not found"), 404
    draft = Draft.query.filter_by(user_id=user.id, problem_id=problem.id).first()
    data = problem.public(include_code=True)
    data.update(vote_fields(problem, user))
    data["solved"] = Solved.query.filter_by(user_id=user.id, problem_id=problem.id).first() is not None
    data["draft"] = (
        {"html": draft.html, "css": draft.css, "js": draft.js, "py": draft.py or ""}
        if draft
        else None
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
    py, error = clean_code(data.get("py"), "Python")
    if error:
        return jsonify(error=error), 400
    draft = Draft.query.filter_by(user_id=user.id, problem_id=problem.id).first()
    if not draft:
        draft = Draft(user_id=user.id, problem_id=problem.id)
        db.session.add(draft)
    draft.html = html
    draft.css = css
    draft.js = js
    draft.py = py
    db.session.commit()
    return jsonify(ok=True)


@app.post("/api/problems/<int:problem_id>/python")
@login_required
def run_python_problem(user, problem_id):
    """Run or test the Python function for a backend problem."""
    problem = db.session.get(Problem, problem_id)
    if not problem or (problem.focus or "") != "python":
        return jsonify(error="Not found"), 404
    data = request.get_json() or {}
    code, error = clean_code(data.get("code"), "Python")
    if error:
        return jsonify(error=error), 400
    mode = data.get("mode")
    if mode not in ("run", "test"):
        return jsonify(error="Pick run or test"), 400
    cases = []
    for test in problem.tests:
        cases.append({
            "label": test.label,
            "args": json.loads(test.args or "[]"),
            "expected": json.loads(test.expected) if test.expected != "" else None,
        })
    if not cases:
        return jsonify(error="This problem has no tests"), 400
    outcome = run_student_python(code, problem.function_name, cases, mode)
    if mode == "test":
        results = outcome.get("results") or []
        if results and all(item.get("passed") for item in results):
            record_solved(user.id, problem.id)
    return jsonify(outcome)


@app.delete("/api/problems/<int:problem_id>")
@login_required
def delete_problem(user, problem_id):
    problem = db.session.get(Problem, problem_id)
    if not problem or problem.author_id != user.id:
        return jsonify(error="Not found"), 404
    ProblemTest.query.filter_by(problem_id=problem.id).delete()
    Draft.query.filter_by(problem_id=problem.id).delete()
    Vote.query.filter_by(problem_id=problem.id).delete()
    Solved.query.filter_by(problem_id=problem.id).delete()
    db.session.delete(problem)
    db.session.commit()
    return jsonify(ok=True)


@app.post("/api/problems/<int:problem_id>/vote")
@login_required
def vote_problem(user, problem_id):
    """Set this user's thumb. Sending the same thumb again removes it."""
    problem = db.session.get(Problem, problem_id)
    if not problem:
        return jsonify(error="Not found"), 404
    if problem.official:
        return jsonify(error="Official problems are not rated"), 400
    value = (request.get_json() or {}).get("value")
    if value not in (1, -1):
        return jsonify(error="Choose thumbs up or thumbs down"), 400
    existing = Vote.query.filter_by(user_id=user.id, problem_id=problem.id).first()
    if existing and existing.value == value:
        db.session.delete(existing)
    elif existing:
        existing.value = value
    else:
        db.session.add(Vote(user_id=user.id, problem_id=problem.id, value=value))
    db.session.commit()
    return jsonify({"id": problem.id, **vote_fields(problem, user)})


@app.post("/api/problems/<int:problem_id>/solved")
@login_required
def mark_solved(user, problem_id):
    """Page problems are tested in the browser, so the browser reports the pass."""
    problem = db.session.get(Problem, problem_id)
    if not problem or (problem.focus or "") == "python":
        return jsonify(error="Not found"), 404
    record_solved(user.id, problem.id)
    return jsonify(ok=True)


@app.get("/api/leaderboard")
@login_required
def leaderboard(user):
    solved_count = db.func.count(Solved.id)
    rows = (
        db.session.query(User.display_name, solved_count)
        .join(Solved, Solved.user_id == User.id)
        .group_by(User.id)
        .order_by(solved_count.desc(), User.display_name)
        .limit(20)
        .all()
    )
    return jsonify([{"name": name, "solved": count} for name, count in rows])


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
    if focus not in ("html", "css", "js", "python"):
        raise ValueError(f"{label}focus must be html, css, js, or python")
    difficulty = (data.get("difficulty") or "easy").strip().lower()
    if difficulty not in ("easy", "medium", "hard"):
        raise ValueError(f"{label}difficulty must be easy, medium, or hard")

    html = read_official_text(folder, "index.html")
    css = read_official_text(folder, "styles.css")
    js = read_official_text(folder, "script.js")
    py = read_official_text(folder, "function.py")
    for text, name in (
        (html, "index.html"),
        (css, "styles.css"),
        (js, "script.js"),
        (py, "function.py"),
    ):
        if len(text) > 50000:
            raise ValueError(f"{label}{name} is too long")

    raw_tests = data.get("tests")
    if not isinstance(raw_tests, list) or not raw_tests:
        raise ValueError(f"{label}problem.json needs at least one test")
    if len(raw_tests) > 20:
        raise ValueError(f"{label}problem.json can have at most 20 tests")

    function_name = ""
    if focus == "python":
        function_name = (data.get("function") or "").strip()
        if not FUNCTION_RE.match(function_name):
            raise ValueError(f"{label}problem.json needs a function name, like \"total\"")
        if not py.strip():
            raise ValueError(f"{label}needs a function.py file with the broken function")
        tests, error = clean_python_tests(raw_tests, function_name)
        if error:
            raise ValueError(f"{label}{error}")
        html, css, js = "", "", ""
    else:
        py = ""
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
            tests.append({
                "label": test_label,
                "selector": selector,
                "expected": expected,
                "args": "",
            })

    return {
        "title": title,
        "description": description,
        "focus": focus,
        "difficulty": difficulty,
        "html": html,
        "css": css,
        "js": js,
        "py": py,
        "function": function_name,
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
                or (problem.starter_py or "") != fields["py"]
                or (problem.function_name or "") != fields["function"]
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
        problem.starter_py = fields["py"]
        problem.function_name = fields["function"]
        problem.focus = fields["focus"]
        problem.difficulty = fields["difficulty"]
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


def ensure_python_columns():
    """Older database files were created before Python function problems existed."""
    def names(table):
        rows = db.session.execute(db.text(f"PRAGMA table_info({table})")).fetchall()
        return {row[1] for row in rows}

    problem_cols = names("problems")
    if problem_cols and "starter_py" not in problem_cols:
        db.session.execute(db.text("ALTER TABLE problems ADD COLUMN starter_py TEXT NOT NULL DEFAULT ''"))
    if problem_cols and "function_name" not in problem_cols:
        db.session.execute(
            db.text("ALTER TABLE problems ADD COLUMN function_name VARCHAR(64) NOT NULL DEFAULT ''")
        )
    draft_cols = names("drafts")
    if draft_cols and "py" not in draft_cols:
        db.session.execute(db.text("ALTER TABLE drafts ADD COLUMN py TEXT NOT NULL DEFAULT ''"))
    problem_cols = names("problems")
    if problem_cols and "difficulty" not in problem_cols:
        db.session.execute(
            db.text("ALTER TABLE problems ADD COLUMN difficulty VARCHAR(8) NOT NULL DEFAULT 'easy'")
        )
    test_cols = names("problem_tests")
    if test_cols and "args" not in test_cols:
        db.session.execute(db.text("ALTER TABLE problem_tests ADD COLUMN args TEXT NOT NULL DEFAULT ''"))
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
    ensure_python_columns()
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