# Agents & AI Coding Guide

## Project Context
WA Dashboard — local outreach ops tool. FastAPI backend + React frontend.
Read CLAUDE.md first for full stack and feature context.

## Backend Agent (`backend/`)
**Purpose:** FastAPI server exposing denue_crm.db over REST + SSE.

**Key files:**
- `main.py` — all routes (stats, leads, enrichment, log stream, script status)
- `.env` — DB_PATH, LOG_PATH, GOOGLE_MAPS_API_KEY
- `requirements.txt` — dependencies

**Patterns to follow:**
- `aiosqlite` for all DB ops (async)
- Cache Maps enrichment in DB columns — never re-fetch if `maps_enriched_at` is set
- All mutations via `PATCH` endpoints, return `{"ok": true}`
- SSE for log streaming (`/api/log/stream`)

**DB schema reference:**
- `denue_leads` — main table (lead_key PK, business_name, wa_phone_mx, status, score, latitud, longitud, maps_place_id, maps_best_url, maps_rating, maps_review_count, maps_category, maps_hours, maps_photo_url, maps_enriched_at, notes, next_action, outreach_msg, updated_at)
- `lead_events` — event log per lead
- `angle_experiments` — A/B angle tracking

## Frontend Agent (`frontend/`)
**Purpose:** React + Vite + Tailwind dashboard. Minimal, modern, UX-first.

**Key views:**
- `/` — Dashboard (stats cards + recent activity)
- `/leads` — Table with filters (status, search), pagination
- `/leads/:lead_key` — Lead detail: info, Maps card, notes editor, status selector, message preview
- `/log` — Live log stream (SSE)

**Design tokens:**
- Font: Inter or Geist
- Colors: neutral grays + single accent (blue or teal)
- Cards: subtle border, no heavy shadows
- Tables: sticky header, hover row highlight
- Status badges: color-coded (pending=gray, contacted=blue, interested=green, no_interest=red)

**API base:** `http://localhost:8000/api`

**Patterns:**
- React Query for data fetching + caching
- Zustand or Context for global state (minimal)
- No UI library — Tailwind only, build primitives
- Maps card: show photo, rating stars, review count, hours, link to Maps URL
- Lead detail: inline edit notes (textarea + save button), status dropdown

## Extension Points (for future AI coding sessions)
- Add script start/stop controls (POST /api/script/start|stop)
- Bulk status update on leads table
- Response tracking form (log reply type + notes from UI)
- Maps enrichment bulk run (enrich all contacted leads without maps data)
- Export leads to CSV
