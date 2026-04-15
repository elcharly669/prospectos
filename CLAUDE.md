# WA Dashboard

## Purpose
Local web dashboard for WhatsApp outreach operations — monitoring, lead management, and enrichment.

## Stack
- **Backend:** FastAPI (Python) — `backend/`
- **Frontend:** React + Vite + Tailwind — `frontend/`
- **DB:** SQLite (`denue_crm.db`) — read/write, sourced from wa_sender
- **Dev:** `localhost:8000` (API) + `localhost:5173` (UI)

## Data Sources
- `~/Documents/obs-claude/tools/wa_sender/denue_crm.db` — leads, status, Maps enrichment
- `~/Documents/obs-claude/tools/wa_sender/log_denue.txt` — sender log (tailed via SSE)
- Google Places API — on-demand enrichment, cached in DB

## Key Features
1. **Dashboard** — daily stats (sent, responses, pipeline, conversion rate)
2. **Leads table** — filterable by status, search, sortable; link to Maps
3. **Lead detail** — full profile, Maps card (rating, reviews, photo, hours), editable notes/status
4. **Live log** — SSE tail of sender script output
5. **Script status** — running/stopped indicator

## DB Path (env override)
Set `DB_PATH` and `LOG_PATH` in `backend/.env` to override defaults.
Set `GOOGLE_MAPS_API_KEY` for Places enrichment.

## Run
```bash
# Backend
cd backend && pip install -r requirements.txt
uvicorn main:app --reload --port 8000

# Frontend
cd frontend && npm install && npm run dev
```

## Design Principles
- Minimal, modern UI (dark or light, clean typography)
- UX-first: fast load, keyboard nav, no clutter
- Maps enrichment cached — never redundant API calls
- Barebones structure — AI coding tools extend from here
