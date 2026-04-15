# 🚀 WA Dashboard — Full-Funnel B2B Outreach Engine

> **From Mexico's national business registry to a structured, scored, and ready-to-contact lead pipeline — automated.**

🇲🇽 [Leer en Español](#-versión-en-español)

---

## 📈 What this actually does

This system turns Mexico's official business census (INEGI DENUE) into an operational B2B lead generation machine.

Instead of manual prospecting:
```
Search → copy → paste → guess → message
```

You get:
```
Extract → enrich → score → prioritize → contact → track
```

**All in one system.**

**Use case:** targeting local service businesses (aesthetic clinics, spas, wellness centers) for B2B outreach — identifying who to contact, when, and why — before the first message is sent.

---

## ⚡ Operator Outcome

With this system, a single operator can:

- Generate **hundreds to thousands of leads per session** filtered by industry, state, and business size
- Identify **high-opportunity businesses** — low digital presence, high local demand, no active ads
- Run **structured WhatsApp outreach** with full status tracking (contacted → interested → closed)
- **Replace manual prospecting workflows** almost entirely

This shifts the role from:
> *"manual lead generation"*

to:
> *"operating a scalable acquisition system"*

---

## 🎯 Why this matters

Most local B2B outreach fails because:
- Targeting is generic (no geographic or market intelligence)
- Lead quality is unknown before first contact
- There's no prioritization — everyone gets the same message

This system introduces:
- **Geographic segmentation** via INEGI's 500K+ business registry
- **Real-world signals** — Maps rating, review volume, website presence, social activity
- **Opportunity scoring** — who to contact first and why, not just who's available

Result: higher-quality conversations, lower noise, more efficient outreach.

---

## 🧠 The Problem It Solves

The classic local B2B sales op looks like this: someone manually searches Google, copies numbers into a spreadsheet, and sends WhatsApp messages one by one — untracked, unscored, unscalable.

This dashboard replaces that with an end-to-end system:

1. **Ingest** — pulls thousands of businesses from INEGI's DENUE API, filtered by industry and state
2. **Score** — a custom algorithm ranks each lead on phone validity, keyword relevance, and Maps signals
3. **Enrich** — two-pass enrichment: Google Places for business details, then web/social scraping for digital presence
4. **Operate** — a React dashboard to manage statuses, write notes, preview outreach messages, and stream live logs
5. **Track** — every interaction stored, every status change logged

---

## 🗺️ System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│  INEGI DENUE API           Google Places API (New)              │
│  (500K+ MX businesses)     (rating, hours, photos, phone)       │
│          │                         │                            │
│          └──────────┬──────────────┘                            │
│                     ▼                                           │
│           Ingestion + Enrichment Pipeline (Python)              │
│           ├── Lead Scoring Engine (composite, 0–100 pts)        │
│           ├── Phone Normalizer (+52 MX format)                  │
│           ├── Social Signal Scraper (IG / FB via BS4)           │
│           └── Outreach Score Classifier (high / med / low)      │
│                     │                                           │
│                     ▼                                           │
│           SQLite CRM  ←──── WA Sender Bot (Firefox automation)  │
│                     │                                           │
│                     ▼                                           │
│           FastAPI REST + SSE  ──────  React Dashboard           │
│           (live log, stats, lead detail, script controls)       │
└─────────────────────────────────────────────────────────────────┘
```

---

## ⚙️ Tech Stack

| Layer | Technology | Purpose |
|---|---|---|
| Backend | **FastAPI** (Python 3.11) | REST API + Server-Sent Events |
| Database | **SQLite** + aiosqlite | Async CRM, WAL mode |
| Data Source | **INEGI DENUE API** | National business registry (all 32 states) |
| Enrichment Pass 1 | **Google Places API (New)** | Rating, reviews, phone, website |
| Enrichment Pass 2 | **BeautifulSoup + requests** | Social scraping, ad detection |
| Ad Intelligence | **Meta Graph API / Apify** | Active ad detection per business |
| Frontend | **React 18 + Vite + TypeScript** | Operational dashboard SPA |
| Styling | **Tailwind CSS** | Dark-mode, keyboard-first UI |
| Data / State | **React Query** | Caching, background refetch |

---

## 🏗️ Project Structure

```
wa-dashboard/
├── backend/
│   ├── main.py              # FastAPI — all routes + SSE log streaming
│   ├── enrich_denue.py      # Pass 1: DENUE leads → Google Places
│   ├── enrich_deep.py       # Pass 2: social signals, ads, web health
│   ├── migrate_db.py        # DB schema migration helper
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── pages/           # Dashboard, Leads table, Lead detail, Live log
│   │   ├── components/      # MapsCard, StatusBadge, LeadTable, etc.
│   │   ├── hooks/           # useEnrichStatus, useLeads, etc.
│   │   └── types/           # Lead, Events, Script state types
│   └── ...
├── start.sh                 # One-command boot (backend + frontend)
├── start-network.sh         # LAN-accessible boot
└── CLAUDE.md                # AI coding context / agent spec
```

---

## 🔧 Local Setup

### Prerequisites
- Python 3.11+
- Node.js 18+
- INEGI DENUE token → [Registro INEGI](https://www.inegi.org.mx/servicios/api_denue.html) (free)
- Google Maps API key with **Places API (New)** enabled

### 1. Clone & Configure

```bash
git clone https://github.com/elcharly669/prospectos.git
cd prospectos

cp backend/.env.example backend/.env
# Edit .env: set DB_PATH, DENUE_TOKEN, GOOGLE_MAPS_API_KEY
```

### 2. One-Command Boot

```bash
chmod +x start.sh && ./start.sh
```

This auto-creates the Python venv, installs all dependencies, and starts both servers:
- FastAPI → `http://localhost:8000`
- React → `http://localhost:5173`

### 3. Import Your First State

Open the dashboard → "Importar Leads" panel → select a state, target industries, minimum score → click Import. Real-time progress shown via the live log panel.

---

## 📊 Lead Scoring Algorithm

Each DENUE record is scored at import time based on composite signals:

| Signal | Points |
|---|---|
| Base keyword match (estetica, spa, clínica…) | +35 |
| Each additional keyword hit | +10 |
| 2+ keyword hits (strong ICP signal) | +20 |
| No website found (digital gap = opportunity) | +15 |
| Target SCIAN activity code match | +10 |
| Valid WA phone number | +5 |
| Micro business with no phone | −20 |

Leads below `min_score` (default: 20) are filtered before entering the CRM.

---

## 🔄 Enrichment Pipeline

### Pass 1 — Google Places (`enrich_denue.py`)

```bash
python backend/enrich_denue.py --limit 50 --states "Jalisco,CDMX"
```

- Searches Google Places (New API) by business name + GPS coordinates
- Deduplicates by `place_id` — no double-enrichment
- Extracts: rating, review count, phone (normalized to `+52XXXXXXXXXX`), website
- Classifies website domain: real site vs. FB/IG redirect
- If real domain: scrapes for social links via BeautifulSoup

### Pass 2 — Deep Signals (`enrich_deep.py`)

```bash
python backend/enrich_deep.py --limit 20
```

- Google Places deep fields: photo count, opening hours, business status
- Website health check (HEAD → GET fallback)
- Meta Ads Library check (Graph API + Apify fallback)
- Social follower scraping (IG regex, FB count)
- **Outreach Score**: `high / medium / low` based on composite digital signals

---

## 📡 API Reference

| Endpoint | Method | Description |
|---|---|---|
| `/api/stats` | GET | Pipeline stats: sent, interested, closed, conversion |
| `/api/leads` | GET | Paginated leads — status/search filters |
| `/api/leads/{key}` | GET | Full lead + Maps enrichment |
| `/api/leads/{key}` | PATCH | Update status, notes, next action, outreach angle |
| `/api/leads/import` | POST | Import leads from DENUE for a state |
| `/api/enrich/start` | POST | Launch Pass 1 enrichment batch |
| `/api/enrich/deep/start` | POST | Launch Pass 2 deep enrichment |
| `/api/script/start` | POST | Start WA sender bot |
| `/api/log/stream` | GET | SSE — live tail of sender log |
| `/api/market` | GET | BI table: business density per state |

---

## 🗺️ Market Intelligence (BI Panel)

Pulls and caches DENUE aggregate data for all 32 Mexican states:

- **Total businesses** per state (target industries only)
- **% with a website** — lower = more digital gap = better cold outreach territory
- **Micro-business concentration** — `0–5 employees` segment (typically highest gap)

Powers territory prioritization: focus effort where density is high and digital adoption is low.

---

## 💡 Design Decisions

This is operator-grade infrastructure, not a SaaS boilerplate. Key choices:

| Decision | Rationale |
|---|---|
| SQLite over Postgres | Zero-infra setup, WAL handles concurrent reads |
| SSE over WebSockets | One-way log stream — simpler, more reliable |
| Async FastAPI + aiosqlite | Non-blocking I/O — log streaming doesn't starve API |
| Raw SQL, no ORM | Performance + schema clarity |
| Separate enrichment scripts | Run independently, schedulable via cron, or triggered from UI |

---

## 🛣️ Roadmap

- [ ] Gemini AI — personalized outreach message generation per lead profile
- [ ] Response tracking — classify replies (interested / not now / wrong number)
- [ ] Bulk enrichment — enrich all `contacted` leads in one run
- [ ] A/B angle experiment tracker (`angle_experiments` table stub exists)
- [ ] CSV / Google Sheets export
- [ ] VPS deployment guide (Railway / Fly.io)

---

## 🔐 Environment Variables

```bash
# backend/.env — copy from .env.example

DB_PATH=/path/to/denue_crm.db
DENUE_TOKEN=your_inegi_token
GOOGLE_MAPS_API_KEY=your_maps_key

# Optional
LOG_PATH=/path/to/log_denue.txt
LOG_ENRICH_PATH=/tmp/log_enrichment.txt
LOG_DEEP_ENRICH_PATH=/tmp/log_deep_enrichment.txt
FACEBOOK_ACCESS_TOKEN=
APIFY_API_TOKEN=
```

---

## 📄 License

MIT — open for learning and experimentation.

For production or commercial use, adaptation to specific workflows is required.

---

---

# 🇲🇽 Versión en Español

## WA Dashboard — Motor de Prospección B2B Full-Funnel

> **Del censo nacional de negocios de México a un pipeline de leads estructurado, puntuado y listo para contactar — automatizado.**

---

## 📈 Qué hace este sistema

Convierte el directorio oficial de empresas de INEGI (DENUE) en una máquina operacional de generación de leads B2B.

En lugar de prospección manual:
```
Buscar → copiar → pegar → adivinar → enviar mensaje
```

Obtienes:
```
Extraer → enriquecer → puntuar → priorizar → contactar → rastrear
```

**Todo en un solo sistema.**

**Caso de uso:** negocios de servicios locales (clínicas estéticas, spas, centros de bienestar) como objetivo de outreach B2B — identificar a quién contactar, cuándo y por qué, antes de enviar el primer mensaje.

---

## ⚡ Resultado para el Operador

Con este sistema, un solo operador puede:

- Generar **cientos o miles de leads por sesión**, filtrados por giro, estado y tamaño de empresa
- Identificar **negocios de alta oportunidad** — poca presencia digital, alta demanda local, sin anuncios activos
- Ejecutar **outreach estructurado por WhatsApp** con seguimiento completo (contactado → interesado → cerrado)
- **Reemplazar flujos de prospección manual** casi por completo

Esto transforma el rol de:
> *"generación manual de leads"*

a:
> *"operar un sistema de adquisición escalable"*

---

## 🎯 Por qué esto importa

La mayoría del outreach B2B local falla porque:
- La segmentación es genérica (sin inteligencia geográfica ni de mercado)
- La calidad del lead es desconocida antes del primer contacto
- No hay priorización — todos reciben el mismo mensaje

Este sistema introduce:
- **Segmentación geográfica** vía el padrón de +500K negocios de INEGI
- **Señales del mundo real** — calificación en Maps, volumen de reseñas, presencia web, actividad social
- **Puntuación de oportunidad** — a quién contactar primero y por qué, no solo a quién está disponible

Resultado: conversaciones de mayor calidad, menos ruido, outreach más eficiente.

---

## 🧠 El Problema que Resuelve

La operación de ventas B2B local típica funciona así: alguien busca en Google manualmente, copia números a una hoja de cálculo y envía mensajes de WhatsApp uno por uno — sin rastreo, sin puntuación, sin escala.

Este dashboard reemplaza eso con un sistema de extremo a extremo:

1. **Ingesta** — extrae miles de negocios de la API DENUE de INEGI, filtrados por giro y estado
2. **Puntuación** — un algoritmo propio clasifica cada lead por validez de teléfono, relevancia de keywords y señales de Maps
3. **Enriquecimiento** — dos pasadas: Google Places para datos del negocio, luego scraping web/social para presencia digital
4. **Operación** — un dashboard en React para gestionar estados, escribir notas, previsualizar mensajes y transmitir logs en vivo
5. **Rastreo** — cada interacción almacenada, cada cambio de estado registrado

---

## ⚙️ Stack Tecnológico

| Capa | Tecnología | Propósito |
|---|---|---|
| Backend | **FastAPI** (Python 3.11) | API REST + Server-Sent Events |
| Base de datos | **SQLite** + aiosqlite | CRM async con WAL mode |
| Fuente de datos | **API DENUE de INEGI** | Padrón nacional de negocios (32 estados) |
| Enriquecimiento 1 | **Google Places API (New)** | Calificación, reseñas, teléfono, web |
| Enriquecimiento 2 | **BeautifulSoup + requests** | Scraping social, detección de anuncios |
| Inteligencia publicitaria | **Meta Graph API / Apify** | Detección de anuncios activos por negocio |
| Frontend | **React 18 + Vite + TypeScript** | SPA de operaciones |
| Estilos | **Tailwind CSS** | Dark-mode, navegación por teclado |
| Estado / Datos | **React Query** | Caché, refetch en background |

---

## 📊 Algoritmo de Puntuación de Leads

Cada registro DENUE recibe una puntuación compuesta al importarse:

| Señal | Puntos |
|---|---|
| Coincidencia base de keyword (estetica, spa, clínica…) | +35 |
| Cada keyword adicional | +10 |
| 2+ keywords (señal fuerte de ICP) | +20 |
| Sin sitio web (brecha digital = oportunidad) | +15 |
| Código de actividad SCIAN objetivo | +10 |
| Teléfono WA válido | +5 |
| Microempresa sin teléfono | −20 |

Los leads por debajo del `min_score` (por defecto: 20) se filtran antes de entrar al CRM.

---

## 🔄 Pipeline de Enriquecimiento

### Pasada 1 — Google Places (`enrich_denue.py`)

```bash
python backend/enrich_denue.py --limit 50 --states "Jalisco,CDMX"
```

- Busca en Google Places (New API) por nombre + coordenadas GPS
- Deduplica por `place_id`
- Extrae: calificación, reseñas, teléfono (normalizado a `+52XXXXXXXXXX`), web
- Clasifica dominio: sitio real vs. redirect a FB/IG
- Si es dominio real: scraping de links sociales con BeautifulSoup

### Pasada 2 — Señales Profundas (`enrich_deep.py`)

```bash
python backend/enrich_deep.py --limit 20
```

- Campos profundos de Google Places: conteo de fotos, horarios, estado del negocio
- Verificación de salud del sitio web (HEAD → fallback GET)
- Revisión de Meta Ads Library (Graph API + fallback Apify)
- Scraping de seguidores sociales (regex IG, conteo FB)
- **Outreach Score**: clasificador `high / medium / low` con señales digitales compuestas

---

## 🗺️ Inteligencia de Mercado (Panel BI)

Extrae y cachea datos agregados de DENUE para los 32 estados de México:

- **Total de negocios** por estado (solo giros objetivo)
- **% con sitio web** — más bajo = mayor brecha digital = mejor territorio para outreach frío
- **Concentración de microempresas** — segmento `0–5 empleados` (típicamente mayor brecha)

Esto impulsa la priorización de territorios: donde la densidad es alta y la adopción digital es baja.

---

## 💡 Decisiones de Diseño

| Decisión | Razonamiento |
|---|---|
| SQLite sobre Postgres | Setup cero-infraestructura, WAL maneja lecturas concurrentes |
| SSE sobre WebSockets | Stream unidireccional — más simple y confiable |
| FastAPI async + aiosqlite | I/O no bloqueante — el streaming de logs no satura la API |
| SQL puro, sin ORM | Rendimiento + claridad de esquema |
| Scripts de enriquecimiento separados | Ejecutables independientemente, programables con cron o disparables desde la UI |

---

## 🛣️ Roadmap

- [ ] Gemini AI — generación de mensajes de outreach personalizados por perfil de lead
- [ ] Rastreo de respuestas — clasificar respuestas (interesado / ahora no / número incorrecto)
- [ ] Enriquecimiento masivo — enriquecer todos los leads `contacted` en una ejecución
- [ ] Rastreador de experimentos A/B de ángulos (`angle_experiments` ya existe en DB)
- [ ] Exportación a CSV / Google Sheets
- [ ] Guía de despliegue en VPS (Railway / Fly.io)

---

## 👤 Autor

**Carlos** — Operador de Sistemas de Growth  
Construyendo infraestructura full-funnel en la intersección de ingeniería de datos, automatización de procesos y marketing estratégico.

> *"No administro hojas de cálculo. Construyo sistemas que las hacen obsoletas."*

---

## 📄 Licencia

MIT — abierto para aprendizaje y experimentación.

Para uso en producción o comercial, se requiere adaptación a flujos de trabajo específicos.
