#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

if [ ! -d backend/.venv ]; then
  python3 -m venv backend/.venv
fi
backend/.venv/bin/pip install -r backend/requirements.txt

if [ ! -f backend/.env ]; then
  SECRET="$(backend/.venv/bin/python -c 'import secrets; print(secrets.token_hex(32))')"
  cat > backend/.env <<EOF
SECRET_KEY=${SECRET}
DATABASE_URL=sqlite:///${ROOT}/backend/app.db
EOF
fi

(cd frontend && npm install && npm run build)

export FLASK_DEBUG=1
export PORT="${PORT:-5050}"
exec backend/.venv/bin/python backend/app.py
