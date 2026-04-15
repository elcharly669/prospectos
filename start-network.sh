#!/usr/bin/env bash
set -e

export PATH="/home/noone/.local/share/nvm/v24.11.1/bin:$PATH"

ROOT="$(cd "$(dirname "$0")" && pwd)"

echo "▶ Starting wa-dashboard (network mode)..."

# Backend
cd "$ROOT/backend"
if [ ! -d ".venv" ]; then
  python3 -m venv .venv
  .venv/bin/pip install -r requirements.txt -q
fi
.venv/bin/uvicorn main:app --reload --host 0.0.0.0 --port 8000 &
BACKEND_PID=$!
echo "  backend PID $BACKEND_PID → http://0.0.0.0:8000"

# Frontend
cd "$ROOT/frontend"
if [ ! -d "node_modules" ]; then
  npm install
fi
npm run dev -- --host 0.0.0.0 &
FRONTEND_PID=$!
echo "  frontend PID $FRONTEND_PID → http://0.0.0.0:5173"

echo ""
echo "✓ Dashboard disponible en red Tailscale:"
echo "  http://$(hostname):5173"
echo "  Press Ctrl+C to stop both processes."

trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; exit" INT TERM
wait
