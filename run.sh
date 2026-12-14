#!/usr/bin/env bash
# Start Co'de'Bugging locally on http://localhost:5000.
# Installs Python and Node dependencies on first run, then serves Flask + the
# built React app from one origin.
set -euo pipefail
cd "$(dirname "$0")"

PORT="${PORT:-5000}"

if [ -d ".venv/Scripts" ]; then
  PYTHON=".venv/Scripts/python.exe"   # Windows (Git Bash)
else
  PYTHON=".venv/bin/python"
fi

if [ ! -x "$PYTHON" ]; then
  echo "Creating the Python virtual environment…"
  python3 -m venv .venv 2>/dev/null || python -m venv .venv
  if [ -d ".venv/Scripts" ]; then PYTHON=".venv/Scripts/python.exe"; else PYTHON=".venv/bin/python"; fi
fi

"$PYTHON" -m pip install --disable-pip-version-check -q -r backend/requirements.txt

if [ ! -f "backend/.env" ]; then
  "$PYTHON" -c "import pathlib, secrets; pathlib.Path('backend/.env').write_text('SECRET_KEY=' + secrets.token_hex(32) + '\nCOOKIE_SECURE=0\n', encoding='utf-8')"
  echo "Wrote backend/.env with a fresh SECRET_KEY."
fi

echo "Building the React client…"
(cd frontend && npm install --no-audit --no-fund && npm run build)

echo "Seeding challenges (idempotent)…"
"$PYTHON" backend/seed.py

echo
echo "Open http://localhost:${PORT}"
echo "Press Ctrl+C to stop."
echo
PORT="$PORT" "$PYTHON" backend/app.py
