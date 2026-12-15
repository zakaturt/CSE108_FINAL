"""Co'de'Bugging — co-op JavaScript debugging rooms.

PythonAnywhere has no WebSockets and no timer threads. Room state stays in the
database, and each request checks the clock. Flask also serves the built React
app, so the client and the API share one origin and the login cookie works.
"""

import os

from dotenv import load_dotenv
from flask import Flask, jsonify, redirect, send_from_directory

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
PROJECT_DIR = os.path.dirname(BASE_DIR)
DIST_DIR = os.path.join(PROJECT_DIR, "frontend", "dist")

# Only for local testing. A public site must set its own key.
DEFAULT_SECRET_KEY = "dev-only-change-me"

load_dotenv(os.path.join(BASE_DIR, ".env"))

from auth_utils import current_user  # noqa: E402
from extensions import db  # noqa: E402
from models import (  # noqa: E402
    STATUS_APPROVED,
    STATUS_REJECTED,
    ActiveRoom,
    BugChallenge,
    Match,
    MatchParticipant,
    User,
)
from routes import register_blueprints  # noqa: E402


def database_uri():
    """Full SQLite path, so the working directory does not matter."""
    url = (os.environ.get("DATABASE_URL") or "").strip()
    if not url:
        return "sqlite:///" + os.path.join(BASE_DIR, "codebug.db")
    # Hosts send mysql:// links. Add the driver name.
    if url.startswith("mysql://"):
        url = "mysql+pymysql://" + url[len("mysql://"):]
    return url


def ensure_schema():
    """Add the columns create_all skips, so old databases still work."""
    from sqlalchemy import inspect as sa_inspect, text

    columns = {column["name"] for column in sa_inspect(db.engine).get_columns("bug_challenges")}
    if "status" not in columns:
        db.session.execute(
            text(
                "ALTER TABLE bug_challenges ADD COLUMN status VARCHAR(10) "
                "NOT NULL DEFAULT 'approved'"
            )
        )
        db.session.commit()

    if "hint" not in columns:
        db.session.execute(
            text("ALTER TABLE bug_challenges ADD COLUMN hint TEXT NOT NULL DEFAULT ''")
        )
        db.session.commit()

    # The pool started with JavaScript only, so old rows are JavaScript.
    if "language" not in columns:
        db.session.execute(
            text(
                "ALTER TABLE bug_challenges ADD COLUMN language VARCHAR(4) "
                "NOT NULL DEFAULT 'js'"
            )
        )
        db.session.commit()

    match_columns = {
        column["name"] for column in sa_inspect(db.engine).get_columns("matches")
    }
    if "mode" not in match_columns:
        db.session.execute(
            text("ALTER TABLE matches ADD COLUMN mode VARCHAR(8) NOT NULL DEFAULT 'coop'")
        )
        # Old comp rows are the ones with one winner.
        db.session.execute(
            text("UPDATE matches SET mode = 'comp' WHERE winner_id IS NOT NULL")
        )
        db.session.commit()


def register_admin(app):
    """Admin pages behind the same login. Password hashes stay hidden."""
    from flask import flash
    from flask_admin import Admin, AdminIndexView, expose
    from flask_admin.actions import action
    from flask_admin.contrib.sqla import ModelView

    def signed_in_admin():
        user = current_user()
        return bool(user and user.is_admin)

    class SecureView:
        def is_accessible(self):
            return signed_in_admin()

        def inaccessible_callback(self, name, **kwargs):
            return redirect("/")

    class SecureIndexView(AdminIndexView):
        @expose("/")
        def index(self):
            if not signed_in_admin():
                return redirect("/")
            return super().index()

    class SecureModelView(SecureView, ModelView):
        pass

    class UserView(SecureModelView):
        column_exclude_list = ["password_hash"]
        form_excluded_columns = ["password_hash", "created_at"]
        column_searchable_list = ["username"]
        column_default_sort = ("elo", True)
        # Sign-up makes the password hash. No new users here.
        can_create = False

    class ChallengeView(SecureModelView):
        column_list = (
            "id",
            "title",
            "language",
            "fn_name",
            "difficulty",
            "status",
            "author",
        )
        column_searchable_list = ["title", "fn_name"]
        column_filters = ["status", "difficulty"]
        column_editable_list = ["status", "difficulty"]
        form_columns = (
            "title",
            "language",
            "prompt",
            "hint",
            "buggy_code",
            "fn_name",
            "test_cases_json",
            "difficulty",
            "status",
            "author",
        )
        column_default_sort = ("id", False)

        def _stamp(self, ids, status, label):
            rows = BugChallenge.query.filter(BugChallenge.id.in_(ids)).all()
            for row in rows:
                row.status = status
            db.session.commit()
            flash(f"{len(rows)} bug(s) {label}.", "success")

        @action("approve", "Approve", "Approve the selected bugs into the match pool?")
        def action_approve(self, ids):
            self._stamp(ids, STATUS_APPROVED, "approved")

        @action("reject", "Reject", "Reject the selected bugs?")
        def action_reject(self, ids):
            self._stamp(ids, STATUS_REJECTED, "rejected")

    class MatchView(SecureModelView):
        column_default_sort = ("id", True)

    class ParticipantView(SecureModelView):
        column_default_sort = ("id", True)

    class RoomView(SecureModelView):
        # The room engine writes this. View only.
        can_create = False
        can_edit = False
        column_searchable_list = ["room_code"]

    admin = Admin(
        app,
        name="Co'de'Bugging",
        url="/admin",
        index_view=SecureIndexView(name="Co'de'Bugging admin"),
    )
    admin.add_view(UserView(User, db.session, name="Users", endpoint="users"))
    admin.add_view(
        ChallengeView(BugChallenge, db.session, name="Bug challenges", endpoint="challenges")
    )
    admin.add_view(MatchView(Match, db.session, name="Matches", endpoint="matches"))
    admin.add_view(
        ParticipantView(MatchParticipant, db.session, name="Match results", endpoint="results")
    )
    admin.add_view(RoomView(ActiveRoom, db.session, name="Live rooms", endpoint="rooms"))


def register_spa(app):
    """Serve the React build. Send unknown paths to index.html."""

    index_path = os.path.join(DIST_DIR, "index.html")

    @app.get("/")
    @app.get("/<path:path>")
    def serve_client(path=""):
        if path == "admin":
            return redirect("/admin/", code=307)
        if path.startswith(("api/", "admin/")):
            return jsonify(error="Not found"), 404
        if not os.path.isfile(index_path):
            return (
                jsonify(
                    error="Frontend not built. Run: cd frontend && npm install && npm run build"
                ),
                404,
            )
        if path and os.path.isfile(os.path.join(DIST_DIR, path)):
            return send_from_directory(DIST_DIR, path)
        return send_from_directory(DIST_DIR, "index.html")


def create_app():
    app = Flask(__name__, static_folder=None)

    # A site on HTTPS must not keep the test key: anyone could forge a cookie.
    if (
        os.environ.get("SECRET_KEY", DEFAULT_SECRET_KEY) == DEFAULT_SECRET_KEY
        and os.environ.get("COOKIE_SECURE", "0") == "1"
    ):
        raise RuntimeError(
            "SECRET_KEY is still the test value. Set a real SECRET_KEY in "
            "backend/.env before you serve this site over HTTPS."
        )
    app.config.update(
        SECRET_KEY=os.environ.get("SECRET_KEY", DEFAULT_SECRET_KEY),
        SQLALCHEMY_DATABASE_URI=database_uri(),
        SQLALCHEMY_TRACK_MODIFICATIONS=False,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_HTTPONLY=True,
        JWT_COOKIE_NAME="cdb_token",
        JWT_DAYS=7,
    )

    db.init_app(app)

    # Only the Vite dev server (:5173) calls from another origin.
    origins = [
        origin.strip()
        for origin in (os.environ.get("CORS_ORIGINS") or "http://localhost:5173").split(",")
        if origin.strip()
    ]
    if origins:
        from flask_cors import CORS

        CORS(
            app,
            resources={r"/api/*": {"origins": origins}},
            supports_credentials=True,
        )

    @app.get("/api/health")
    def health():
        return jsonify(ok=True)

    register_blueprints(app)
    register_admin(app)
    register_spa(app)

    with app.app_context():
        db.create_all()
        ensure_schema()

    return app


app = create_app()


if __name__ == "__main__":
    app.run(
        host="0.0.0.0",
        port=int(os.environ.get("PORT", "5000")),
        debug=os.environ.get("FLASK_DEBUG", "0") == "1",
    )
