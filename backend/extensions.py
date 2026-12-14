"""Shared Flask extensions.

Kept in its own module so models, routes and the app factory can all import the
same ``db`` object without circular imports.
"""

from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()
