"""API blueprints."""

from .auth import bp as auth_bp
from .challenges import bp as challenges_bp
from .rooms import bp as rooms_bp
from .users import bp as users_bp


def register_blueprints(app):
    app.register_blueprint(auth_bp)
    app.register_blueprint(challenges_bp)
    app.register_blueprint(users_bp)
    app.register_blueprint(rooms_bp)
