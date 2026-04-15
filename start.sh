#!/usr/bin/env bash
set -e

ROOT="$(cd "$(dirname "$0")" && pwd)"

echo "▶ Starting wa-dashboard..."

# Backend
cd "$ROOT/backend"
if [ ! -d ".venv" ]; then
  python3 -m venv .venv
  .venv/bin/pip install -r requirements.txt -q
fi
.venv/bin/uvicorn main:app --reload --port 8000 &
BACKEND_PID=$!
echo "  backend PID $BACKEND_PID → http://localhost:8000"

# Frontend
cd "$ROOT/frontend"
if [ ! -d "node_modules" ]; then
  npm install
fi
npm run dev &
FRONTEND_PID=$!
echo "  frontend PID $FRONTEND_PID → http://localhost:5173"

echo ""
echo "✓ Dashboard running at http://localhost:5173"
echo "  Press Ctrl+C to stop both processes."

trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; exit" INT TERM
wait
