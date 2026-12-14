"""PythonAnywhere WSGI entry point.

In the PythonAnywhere Web tab, point the WSGI configuration file at this module
and expose ``application`` (see README.md, Phase 6).
"""

import os
import sys

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from app import app  # noqa: E402

application = app
