"""
WA Dashboard — Backend v0
Serves denue_crm.db data to the React frontend.

Design decisions:
- Read-only on schema: no ALTER TABLE, no migrations. denue_leads is owned by wa_sender.
- Maps data: read-only from existing maps_* columns, no enrichment endpoint.
- Stats: explicit SQL semantics based on real status taxonomy.
- SSE log stream: best-effort tail, no rotation safety, no replay guarantee.
- Short-lived aiosqlite connections per request (WAL + busy_timeout on each).
"""

import asyncio
import json
import math
import os
import signal
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from pathlib import Path
from typing import AsyncGenerator, Optional

import aiosqlite
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

load_dotenv()

DB_PATH = os.environ["DB_PATH"]
LOG_PATH = os.getenv("LOG_PATH", "")
DENUE_TOKEN = os.getenv("DENUE_TOKEN", "")
SCRIPT_PATH = Path(
    "/home/noone/Documents/obs-claude/tools/wa_sender/send_denue_firefox.py"
)
SCRIPT_CONFIG = {
    "daily_limit": 10,
    "delay_min": 60,
    "delay_max": 180,
    "schedule": [["09:00", "21:00"]],
}

SCRIPT_PROCESS: Optional[subprocess.Popen] = None
SCRIPT_PID: Optional[int] = None

ENRICH_SCRIPT_PATH = Path("/home/noone/tools/wa-dashboard/backend/enrich_denue.py")
ENRICH_LOG_PATH = os.getenv("LOG_ENRICH_PATH", "/tmp/log_enrichment.txt")

ENRICH_PROCESS: Optional[subprocess.Popen] = None
ENRICH_PID: Optional[int] = None

DEEP_ENRICH_SCRIPT_PATH = Path("/home/noone/tools/wa-dashboard/backend/enrich_deep.py")
DEEP_ENRICH_LOG_PATH = os.getenv("LOG_DEEP_ENRICH_PATH", "/tmp/log_deep_enrichment.txt")

DEEP_ENRICH_PROCESS: Optional[subprocess.Popen] = None
DEEP_ENRICH_PID: Optional[int] = None

DENUE_KEYWORDS = ["estetica", "spa", "clinica"]
DENUE_IMPORT_KEYWORDS = ["estetica", "spa", "clinica", "belleza", "facial", "masaje"]
TARGET_ACTIVIDADES = [
    "Salones y clínicas de belleza y peluquerías",
    "Consultorios de medicina especializada del sector privado",
]
ESTADOS = [
    ("01", "Aguascalientes"),
    ("02", "Baja California"),
    ("03", "Baja California Sur"),
    ("04", "Campeche"),
    ("05", "Coahuila"),
    ("06", "Colima"),
    ("07", "Chiapas"),
    ("08", "Chihuahua"),
    ("09", "CDMX"),
    ("10", "Durango"),
    ("11", "Guanajuato"),
    ("12", "Guerrero"),
    ("13", "Hidalgo"),
    ("14", "Jalisco"),
    ("15", "Estado de Mexico"),
    ("16", "Michoacan"),
    ("17", "Morelos"),
    ("18", "Nayarit"),
    ("19", "Nuevo Leon"),
    ("20", "Oaxaca"),
    ("21", "Puebla"),
    ("22", "Queretaro"),
    ("23", "Quintana Roo"),
    ("24", "San Luis Potosi"),
    ("25", "Sinaloa"),
    ("26", "Sonora"),
    ("27", "Tabasco"),
    ("28", "Tamaulipas"),
    ("29", "Tlaxcala"),
    ("30", "Veracruz"),
    ("31", "Yucatan"),
    ("32", "Zacatecas"),
]

BI_MARKET_REFRESH_STATE = {
    "running": False,
    "progress": {"done": 0, "total": len(ESTADOS)},
    "last_updated": None,
}
BI_MARKET_REFRESH_LOCK = threading.Lock()


def default_import_state():
    return {
        "running": False,
        "cve_entidad": None,
        "nombre": None,
        "fetched": 0,
        "filtered": 0,
        "imported": 0,
        "skipped_duplicates": 0,
        "skipped_score": 0,
        "done": False,
    }


_import_state = default_import_state()
IMPORT_LOCK = threading.Lock()

MUTABLE_FIELDS = {"status", "notes", "next_action", "outreach_msg", "outreach_angle"}

# Valid statuses — sourced from actual DB inspection (2026-03-09)
VALID_STATUSES = {
    "pending_monday",
    "contacted",
    "skip",
    "interested",
    "no_interest",
    "callback",
    "failed",
    "closed",
}


# ── Lifespan ──────────────────────────────────────────────────────────────────


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("PRAGMA journal_mode=WAL")
        cursor = await db.execute("PRAGMA table_info(denue_leads)")
        cols = {row[1] for row in await cursor.fetchall()}
        required = {
            "lead_key",
            "business_name",
            "wa_phone_mx",
            "status",
            "notes",
            "next_action",
            "outreach_msg",
            "updated_at",
        }
        missing = required - cols
        if missing:
            raise RuntimeError(f"denue_leads missing expected columns: {missing}")
        await db.execute(
            """
            CREATE TABLE IF NOT EXISTS market_intel (
                cve_entidad TEXT PRIMARY KEY,
                nombre TEXT,
                total_businesses INTEGER,
                with_website INTEGER,
                micro_count INTEGER,
                updated_at TEXT
            )
            """
        )
        await db.commit()
    yield


# ── App ───────────────────────────────────────────────────────────────────────

app = FastAPI(title="WA Dashboard API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_methods=["GET", "PATCH", "POST"],
    allow_headers=["*"],
)


# ── DB helper ─────────────────────────────────────────────────────────────────


async def get_db() -> AsyncGenerator[aiosqlite.Connection, None]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        await db.execute("PRAGMA journal_mode=WAL")
        await db.execute("PRAGMA busy_timeout=3000")
        yield db


# ── Models ────────────────────────────────────────────────────────────────────


class LeadPatch(BaseModel):
    status: Optional[str] = None
    notes: Optional[str] = None
    next_action: Optional[str] = None
    outreach_msg: Optional[str] = None
    outreach_angle: Optional[str] = None


class ScriptStartRequest(BaseModel):
    limit: Optional[int] = None


class ScriptConfigPatch(BaseModel):
    daily_limit: int
    delay_min: int
    delay_max: int
    schedule: list[list[str]]


class BiMarketRefreshResponse(BaseModel):
    started: bool


class ImportLeadsRequest(BaseModel):
    cve_entidad: str
    nombre: str
    actividades: list[str]
    limit: int = 500
    min_score: int = 20
    wa_ready_only: bool = True


def refresh_script_state():
    global SCRIPT_PID, SCRIPT_PROCESS

    if SCRIPT_PROCESS is not None and SCRIPT_PROCESS.poll() is not None:
        SCRIPT_PROCESS = None
        SCRIPT_PID = None


def script_running() -> bool:
    refresh_script_state()
    return SCRIPT_PROCESS is not None and SCRIPT_PID is not None


def refresh_enrich_state():
    global ENRICH_PID, ENRICH_PROCESS

    if ENRICH_PROCESS is not None and ENRICH_PROCESS.poll() is not None:
        ENRICH_PROCESS = None
        ENRICH_PID = None


def enrich_running() -> bool:
    refresh_enrich_state()
    return ENRICH_PROCESS is not None and ENRICH_PID is not None

def refresh_deep_enrich_state():
    global DEEP_ENRICH_PID, DEEP_ENRICH_PROCESS
    if DEEP_ENRICH_PROCESS is not None and DEEP_ENRICH_PROCESS.poll() is not None:
        DEEP_ENRICH_PROCESS = None
        DEEP_ENRICH_PID = None

def deep_enrich_running() -> bool:
    refresh_deep_enrich_state()
    return DEEP_ENRICH_PROCESS is not None and DEEP_ENRICH_PID is not None


def format_schedule_window(schedule: list[list[str]]) -> str:
    return ", ".join(f"{start}-{end}" for start, end in schedule)


def parse_clock(value: str) -> tuple[int, int]:
    hour_text, minute_text = value.split(":", 1)
    hour = int(hour_text)
    minute = int(minute_text)
    if hour < 0 or hour > 23 or minute < 0 or minute > 59:
        raise ValueError("Invalid time")
    return hour, minute


def validate_schedule(schedule: list[list[str]]):
    if len(schedule) < 1 or len(schedule) > 3:
        raise HTTPException(
            status_code=422, detail="Schedule must contain 1 to 3 windows"
        )

    normalized = []
    previous_end = None
    for window in schedule:
        if len(window) != 2:
            raise HTTPException(
                status_code=422,
                detail="Each schedule window must have start and end times",
            )

        start, end = window
        try:
            start_hour, start_minute = parse_clock(start)
            end_hour, end_minute = parse_clock(end)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error

        start_total = start_hour * 60 + start_minute
        end_total = end_hour * 60 + end_minute
        if end_total <= start_total:
            raise HTTPException(
                status_code=422, detail="Schedule end must be after start"
            )
        if previous_end is not None and start_total < previous_end:
            raise HTTPException(
                status_code=422, detail="Schedule windows must not overlap"
            )

        normalized.append([start, end])
        previous_end = end_total

    return normalized


def apply_script_config(config: ScriptConfigPatch):
    if config.daily_limit < 1 or config.daily_limit > 200:
        raise HTTPException(
            status_code=422, detail="Daily limit must be between 1 and 200"
        )
    if config.delay_min < 30:
        raise HTTPException(
            status_code=422, detail="Delay min must be at least 30 seconds"
        )
    if config.delay_max <= config.delay_min:
        raise HTTPException(
            status_code=422, detail="Delay max must be greater than delay min"
        )

    SCRIPT_CONFIG["daily_limit"] = config.daily_limit
    SCRIPT_CONFIG["delay_min"] = config.delay_min
    SCRIPT_CONFIG["delay_max"] = config.delay_max
    SCRIPT_CONFIG["schedule"] = validate_schedule(config.schedule)


def window_datetimes(
    now: datetime, start_text: str, end_text: str
) -> tuple[datetime, datetime]:
    start_hour, start_minute = parse_clock(start_text)
    end_hour, end_minute = parse_clock(end_text)
    start_at = now.replace(
        hour=start_hour, minute=start_minute, second=0, microsecond=0
    )
    end_at = now.replace(hour=end_hour, minute=end_minute, second=0, microsecond=0)
    return start_at, end_at


def remaining_window_seconds(now: datetime) -> int:
    total_remaining_seconds = 0

    for start_text, end_text in SCRIPT_CONFIG["schedule"]:
        start_at, end_at = window_datetimes(now, start_text, end_text)

        # If the window spans past midnight (end <= start), we wrap it to the next day
        if end_at <= start_at:
            end_at += timedelta(days=1)

        # We only care about time remaining *today* logically
        if now < end_at:
            # If we are currently inside the window, count from `now` to `end_at`
            # If we are before the window, count the entire window (`start_at` to `end_at`)
            effective_start = max(now, start_at)
            total_remaining_seconds += int((end_at - effective_start).total_seconds())

    return total_remaining_seconds


def time_needed_seconds(limit: int) -> float:
    delay_average = (SCRIPT_CONFIG["delay_min"] + SCRIPT_CONFIG["delay_max"]) / 2
    return limit * delay_average


def suggested_limit_for_remaining(remaining_seconds: int) -> int:
    best = 0
    for candidate in range(1, SCRIPT_CONFIG["daily_limit"] + 1):
        if time_needed_seconds(candidate) <= remaining_seconds:
            best = candidate
    return best


async def outreach_events_exists() -> bool:
    async with aiosqlite.connect(DB_PATH) as db:
        cur = await db.execute(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'outreach_events'"
        )
        return await cur.fetchone() is not None


def set_bi_refresh_state(
    *, running: bool, done: int, last_updated: Optional[str] = None
):
    with BI_MARKET_REFRESH_LOCK:
        BI_MARKET_REFRESH_STATE["running"] = running
        BI_MARKET_REFRESH_STATE["progress"] = {"done": done, "total": len(ESTADOS)}
        if last_updated is not None:
            BI_MARKET_REFRESH_STATE["last_updated"] = last_updated


async def get_market_last_updated() -> Optional[str]:
    async with aiosqlite.connect(DB_PATH) as db:
        cur = await db.execute("SELECT MAX(updated_at) FROM market_intel")
        row = await cur.fetchone()
        return row[0] if row and row[0] else None


def fetch_market_last_updated_sync() -> Optional[str]:
    con = sqlite3.connect(DB_PATH)
    try:
        cur = con.execute("SELECT MAX(updated_at) FROM market_intel")
        row = cur.fetchone()
        return row[0] if row and row[0] else None
    finally:
        con.close()


def ensure_market_intel_table_sync(con: sqlite3.Connection):
    con.execute(
        """
        CREATE TABLE IF NOT EXISTS market_intel (
            cve_entidad TEXT PRIMARY KEY,
            nombre TEXT,
            total_businesses INTEGER,
            with_website INTEGER,
            micro_count INTEGER,
            updated_at TEXT
        )
        """
    )


def fetch_denue_rows(keyword: str, cve_entidad: str) -> list[dict]:
    rows: list[dict] = []
    page = 1

    while True:
        encoded_keyword = urllib.parse.quote(keyword, safe="")
        url = (
            f"https://www.inegi.org.mx/app/api/denue/v1/consulta/"
            f"BuscarEntidad/{encoded_keyword}/{cve_entidad}/{page}/800/{DENUE_TOKEN}"
        )
        with urllib.request.urlopen(url, timeout=60) as response:
            payload = json.loads(response.read().decode("utf-8"))

        if not isinstance(payload, list):
            break

        rows.extend(item for item in payload if isinstance(item, dict))
        if len(payload) < 800:
            break

        page += 1
        time.sleep(0.15)

    return rows


def aggregate_state_market_rows(rows: list[dict]) -> tuple[int, int, int]:
    unique_businesses: dict[str, dict] = {}
    for item in rows:
        business_id = str(item.get("Id") or item.get("id") or "")
        if not business_id:
            continue
        unique_businesses[business_id] = item

    businesses = list(unique_businesses.values())
    total_businesses = len(businesses)
    with_website = sum(
        1 for item in businesses if str(item.get("Sitio_internet") or "").strip()
    )
    micro_count = sum(
        1
        for item in businesses
        if str(item.get("Estrato") or "").strip() == "0 a 5 personas"
    )
    return total_businesses, with_website, micro_count


def get_state_name(cve_entidad: str) -> Optional[str]:
    for code, name in ESTADOS:
        if code == cve_entidad:
            return name
    return None


def set_import_state(**updates):
    with IMPORT_LOCK:
        _import_state.update(updates)


def get_import_state():
    with IMPORT_LOCK:
        return dict(_import_state)


def normalize_text(value: object) -> str:
    return str(value or "").strip()


def extract_denue_phone(value: object) -> str:
    raw = normalize_text(value)
    if not raw:
        return ""
    return "".join(ch for ch in raw if ch.isdigit())


def format_wa_phone_mx(value: object) -> tuple[str, bool]:
    digits = extract_denue_phone(value)
    if len(digits) == 12 and digits.startswith("52"):
        local_digits = digits[2:]
    elif len(digits) == 10:
        local_digits = digits
    else:
        return "", False
    return f"+52{local_digits}", True


def merge_denue_rows_for_keywords(
    cve_entidad: str, keywords: list[str]
) -> dict[str, dict]:
    merged: dict[str, dict] = {}
    for keyword in keywords:
        for row in fetch_denue_rows(keyword, cve_entidad):
            denue_id = normalize_text(row.get("Id") or row.get("id"))
            if not denue_id:
                continue
            entry = merged.setdefault(denue_id, {**row, "_keyword_hits": set()})
            entry["_keyword_hits"].add(keyword)
            for key, value in row.items():
                if key not in entry or not entry[key]:
                    entry[key] = value
    return merged


def row_activity(row: dict) -> str:
    return normalize_text(row.get("Clase_actividad") or row.get("clase_actividad"))


def row_business_name(row: dict) -> str:
    return normalize_text(
        row.get("Nombre") or row.get("Nom_estab") or row.get("nombre")
    )


def row_municipio(row: dict) -> str:
    return normalize_text(row.get("Municipio") or row.get("municipio"))


def row_entidad(row: dict, fallback_name: str) -> str:
    return normalize_text(row.get("Entidad") or row.get("entidad") or fallback_name)


def row_direccion(row: dict) -> str:
    return normalize_text(
        row.get("Direccion")
        or row.get("Calle")
        or row.get("Ubicacion")
        or row.get("direccion")
    )


def row_website(row: dict) -> str:
    return normalize_text(row.get("Sitio_internet") or row.get("website"))


def row_keyword_hits(row: dict) -> tuple[str, int]:
    hits = sorted(
        str(keyword)
        for keyword in row.get("_keyword_hits", set())
        if str(keyword).strip()
    )
    return ",".join(hits), len(hits)


def compute_score(row: dict) -> int:
    _, keyword_count = row_keyword_hits(row)
    score = keyword_count * 10
    if keyword_count:
        score += 35
    if keyword_count >= 2:
        score += 20
    if not row_website(row):
        score += 15
    if row_activity(row) in TARGET_ACTIVIDADES:
        score += 10
    _, valid_phone = format_wa_phone_mx(row.get("Telefono") or row.get("telefono"))
    if valid_phone:
        score += 5
    if normalize_text(row.get("Estrato")) == "0 a 5 personas" and not valid_phone:
        score -= 20
    return score


def build_import_record(row: dict, state_name: str) -> dict:
    denue_id = normalize_text(row.get("Id") or row.get("id"))
    keyword_hits, keyword_count = row_keyword_hits(row)
    wa_phone_mx, valid_phone = format_wa_phone_mx(
        row.get("Telefono") or row.get("telefono")
    )
    return {
        "lead_key": f"denue:{denue_id}",
        "business_name": row_business_name(row),
        "activity": row_activity(row),
        "entidad": row_entidad(row, state_name),
        "municipio": row_municipio(row),
        "wa_phone_mx": wa_phone_mx,
        "website": row_website(row),
        "latitud": normalize_text(row.get("Latitud") or row.get("latitud")),
        "longitud": normalize_text(row.get("Longitud") or row.get("longitud")),
        "score": compute_score(row),
        "wa_ready": 1 if valid_phone else 0,
        "keyword_hits": keyword_hits,
        "keyword_count": keyword_count,
        "status": "pending_monday",
        "direccion": row_direccion(row),
        "phone_raw": normalize_text(row.get("Telefono") or row.get("telefono")),
        "phone_clean": extract_denue_phone(row.get("Telefono") or row.get("telefono")),
        "strict_ready": 1 if valid_phone else 0,
        "denue_id": denue_id,
        "clee": normalize_text(row.get("CLEE") or row.get("Clee") or row.get("clee")),
        "raw_json": json.dumps({k: list(v) if isinstance(v, set) else v for k, v in row.items()}, ensure_ascii=False),
    }


def preview_import_candidates(
    cve_entidad: str,
    state_name: str,
    actividades: list[str],
    min_score: int,
    wa_ready_only: bool,
) -> tuple[int, int]:
    merged = merge_denue_rows_for_keywords(cve_entidad, DENUE_IMPORT_KEYWORDS)
    filtered_count = 0
    for row in merged.values():
        if row_activity(row) not in actividades:
            continue
        record = build_import_record(row, state_name)
        if record["score"] < min_score:
            continue
        if wa_ready_only and not record["wa_ready"]:
            continue
        filtered_count += 1
    return len(merged), filtered_count


def run_import_leads(payload: dict):
    state_name = payload["nombre"]
    set_import_state(
        running=True,
        cve_entidad=payload["cve_entidad"],
        nombre=state_name,
        fetched=0,
        filtered=0,
        imported=0,
        skipped_duplicates=0,
        skipped_score=0,
        done=False,
    )

    con = sqlite3.connect(DB_PATH)
    try:
        merged = merge_denue_rows_for_keywords(
            payload["cve_entidad"], DENUE_IMPORT_KEYWORDS
        )
        imported = 0
        skipped_duplicates = 0
        skipped_score = 0
        fetched = 0
        filtered = 0

        for row in merged.values():
            if row_activity(row) not in payload["actividades"]:
                continue

            fetched += 1
            record = build_import_record(row, state_name)

            if record["score"] < payload["min_score"] or (
                payload["wa_ready_only"] and not record["wa_ready"]
            ):
                skipped_score += 1
                set_import_state(
                    fetched=fetched,
                    filtered=filtered,
                    imported=imported,
                    skipped_duplicates=skipped_duplicates,
                    skipped_score=skipped_score,
                )
                continue

            filtered += 1
            cursor = con.execute(
                """
                INSERT OR IGNORE INTO denue_leads (
                    lead_key, denue_id, clee, business_name, activity, entidad, municipio,
                    phone_clean, wa_phone_mx, phone_raw, website, latitud, longitud,
                    direccion, keyword_hits, keyword_count, score, wa_ready, strict_ready,
                    status, raw_json, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
                """,
                (
                    record["lead_key"],
                    record["denue_id"],
                    record["clee"],
                    record["business_name"],
                    record["activity"],
                    record["entidad"],
                    record["municipio"],
                    record["phone_clean"],
                    record["wa_phone_mx"],
                    record["phone_raw"],
                    record["website"],
                    record["latitud"],
                    record["longitud"],
                    record["direccion"],
                    record["keyword_hits"],
                    record["keyword_count"],
                    record["score"],
                    record["wa_ready"],
                    record["strict_ready"],
                    record["status"],
                    record["raw_json"],
                ),
            )
            con.commit()
            if cursor.rowcount:
                imported += 1
            else:
                skipped_duplicates += 1

            set_import_state(
                fetched=fetched,
                filtered=filtered,
                imported=imported,
                skipped_duplicates=skipped_duplicates,
                skipped_score=skipped_score,
            )

            if imported >= payload["limit"]:
                break
    finally:
        con.close()
        set_import_state(running=False, done=True)


def run_market_refresh():
    print("Starting market intel refresh...")
    timestamp = datetime.now().isoformat(timespec="seconds")
    con = sqlite3.connect(DB_PATH)
    try:
        ensure_market_intel_table_sync(con)
        set_bi_refresh_state(running=True, done=0)
        state_summaries: list[tuple[str, str, int, int, int, str]] = []

        for index, (cve_entidad, nombre) in enumerate(ESTADOS, start=1):
            print(f"  [{index}/{len(ESTADOS)}] Fetching DENUE data for {nombre}...")
            combined_rows: list[dict] = []
            for keyword in DENUE_KEYWORDS:
                combined_rows.extend(fetch_denue_rows(keyword, cve_entidad))
                time.sleep(0.15)

            total_businesses, with_website, micro_count = aggregate_state_market_rows(
                combined_rows
            )
            state_summaries.append(
                (
                    cve_entidad,
                    nombre,
                    total_businesses,
                    with_website,
                    micro_count,
                    timestamp,
                )
            )
            set_bi_refresh_state(running=True, done=index)

        with con:
            con.executemany(
                """
                INSERT INTO market_intel (
                    cve_entidad, nombre, total_businesses, with_website, micro_count, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(cve_entidad) DO UPDATE SET
                    nombre = excluded.nombre,
                    total_businesses = excluded.total_businesses,
                    with_website = excluded.with_website,
                    micro_count = excluded.micro_count,
                    updated_at = excluded.updated_at
                """,
                state_summaries,
            )
        set_bi_refresh_state(running=False, done=len(ESTADOS), last_updated=timestamp)
        print("Market intel refresh completed successfully.")
    finally:
        con.close()
        if BI_MARKET_REFRESH_STATE["running"]:
            set_bi_refresh_state(
                running=False,
                done=BI_MARKET_REFRESH_STATE["progress"]["done"],
                last_updated=fetch_market_last_updated_sync(),
            )


async def get_script_status_payload():
    refresh_script_state()

    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        await db.execute("PRAGMA journal_mode=WAL")
        await db.execute("PRAGMA busy_timeout=3000")

        cur = await db.execute(
            """
            SELECT
                SUM(CASE WHEN wa_ready = 1 AND outreach_msg != '' AND status NOT IN ('contacted', 'failed') THEN 1 ELSE 0 END) AS queue_ready,
                SUM(CASE WHEN status = 'contacted' AND date(updated_at) = date('now', 'localtime') THEN 1 ELSE 0 END) AS contacted_today,
                SUM(CASE WHEN status = 'failed' AND date(updated_at) = date('now', 'localtime') THEN 1 ELSE 0 END) AS failed_today
            FROM denue_leads
            """
        )
        row = await cur.fetchone()

    return {
        "running": script_running(),
        "pid": SCRIPT_PID,
        "queue_ready": row["queue_ready"] or 0,
        "contacted_today": row["contacted_today"] or 0,
        "failed_today": row["failed_today"] or 0,
        "next_window": format_schedule_window(SCRIPT_CONFIG["schedule"]),
        "config": SCRIPT_CONFIG,
    }


# ── GET /api/stats ────────────────────────────────────────────────────────────
#
# Semantics (explicit, based on real status taxonomy):
#   total        — all leads in DB
#   pending      — status = 'pending_monday' (not yet sent)
#   contacted    — status = 'contacted' (WA message sent at least once)
#   skipped      — status = 'skip'
#   other        — any status not in the three above (future statuses)
#   by_status    — raw GROUP BY status for full transparency


@app.get("/api/stats")
async def get_stats():
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        await db.execute("PRAGMA journal_mode=WAL")
        await db.execute("PRAGMA busy_timeout=3000")

        cur = await db.execute("""
            SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN status = 'pending_monday' THEN 1 ELSE 0 END) AS pending,
                SUM(CASE WHEN status = 'contacted' THEN 1 ELSE 0 END) AS contacted,
                SUM(CASE WHEN status = 'skip' THEN 1 ELSE 0 END) AS skipped
            FROM denue_leads
        """)
        row = await cur.fetchone()
        totals = dict(row)

        cur2 = await db.execute(
            "SELECT status, COUNT(*) as count FROM denue_leads GROUP BY status ORDER BY count DESC"
        )
        by_status = {r[0]: r[1] for r in await cur2.fetchall()}

    return {**totals, "by_status": by_status}


# ── GET /api/leads ────────────────────────────────────────────────────────────


@app.get("/api/leads")
async def list_leads(
    status: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    sort_by: str = Query("score_desc"),
    has_web: Optional[str] = Query(None),
    has_fb: Optional[str] = Query(None),
    has_ig: Optional[str] = Query(None),
    cve_entidad: Optional[str] = Query(None),
    no_angle: Optional[str] = Query(None),
):
    conditions = []
    params = []

    if status:
        if status == "enriched":
            conditions.append("maps_verified = 1")
        elif status in ("scheduled", "contacted", "replied", "pending", "reviewed", "no_interest", "skip", "destacado"):
            conditions.append("outreach_status = ?")
            params.append(status)
        else:
            conditions.append("status = ?")
            params.append(status)

    if search:
        conditions.append(
            "(business_name LIKE ? OR wa_phone_mx LIKE ? OR municipio LIKE ?)"
        )
        like = f"%{search}%"
        params.extend([like, like, like])

    if has_web == "true":
        conditions.append("(maps_best_url IS NOT NULL AND maps_best_url != '' AND (maps_last_error IS NULL OR maps_last_error = ''))")
    elif has_web == "false":
        conditions.append("(maps_best_url IS NULL OR maps_best_url = '' OR maps_last_error IS NOT NULL)")

    if has_fb == "true":
        conditions.append("(fb_url IS NOT NULL AND fb_url != '')")
    elif has_fb == "false":
        conditions.append("(fb_url IS NULL OR fb_url = '')")

    if has_ig == "true":
        conditions.append("(ig_url IS NOT NULL AND ig_url != '')")
    elif has_ig == "false":
        conditions.append("(ig_url IS NULL OR ig_url = '')")

    if no_angle == "true":
        conditions.append("((outreach_angle IS NULL OR outreach_angle = '') AND (outreach_status IS NULL OR outreach_status = 'pending') OR outreach_status = 'destacado')")

    if cve_entidad:
        state_name = get_state_name(cve_entidad)
        if state_name:
            if state_name == "Queretaro":
                conditions.append("entidad COLLATE NOCASE IN ('Queretaro', 'Querétaro')")
            elif state_name == "Estado de Mexico":
                conditions.append("entidad COLLATE NOCASE IN ('Estado de Mexico', 'Estado de México', 'Mexico', 'México')")
            elif state_name == "Michoacan":
                conditions.append("entidad COLLATE NOCASE IN ('Michoacan', 'Michoacán', 'Michoacán de Ocampo', 'Michoacan de Ocampo')")
            elif state_name == "Nuevo Leon":
                conditions.append("entidad COLLATE NOCASE IN ('Nuevo Leon', 'Nuevo León')")
            elif state_name == "San Luis Potosi":
                conditions.append("entidad COLLATE NOCASE IN ('San Luis Potosi', 'San Luis Potosí')")
            elif state_name == "Yucatan":
                conditions.append("entidad COLLATE NOCASE IN ('Yucatan', 'Yucatán')")
            elif state_name == "CDMX":
                conditions.append("entidad COLLATE NOCASE IN ('CDMX', 'Ciudad de Mexico', 'Ciudad de México', 'Distrito Federal')")
            else:
                # Use LIKE to be case-insensitive for ASCII and safe. 
                conditions.append("entidad COLLATE NOCASE = ?")
                params.append(state_name)

    where = f"WHERE {' AND '.join(conditions)}" if conditions else ""

    order_clause = "score DESC, updated_at DESC"
    if sort_by == "rating_desc":
        order_clause = "maps_rating IS NULL, maps_rating DESC, maps_total_reviews DESC, score DESC"
    elif sort_by == "reviews_desc":
        order_clause = "maps_total_reviews IS NULL, maps_total_reviews DESC, maps_rating DESC, score DESC"
    elif sort_by == "rating_reviews_desc":
        order_clause = "maps_rating IS NULL, (maps_rating * maps_total_reviews) DESC, score DESC"

    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        await db.execute("PRAGMA journal_mode=WAL")
        await db.execute("PRAGMA busy_timeout=3000")

        cur = await db.execute(f"SELECT COUNT(*) FROM denue_leads {where}", params)
        total = (await cur.fetchone())[0]

        cur2 = await db.execute(
            f"""
            SELECT lead_key, business_name, maps_name, wa_phone_mx, municipio, entidad, latitud, longitud,
                   status, score, notes, next_action, outreach_msg,
                   maps_place_id, maps_best_url, maps_verified,
                   maps_rating, maps_total_reviews, maps_last_error,
                   ig_url, fb_url,
                   outreach_score, outreach_status, outreach_canal, outreach_checklist, fallback_search_query, ads_active, web_status,
                   outreach_angle, outreach_notes, updated_at
            FROM denue_leads {where}
            ORDER BY {order_clause}
            LIMIT ? OFFSET ?
            """,
            params + [limit, offset],
        )
        leads = [dict(r) for r in await cur2.fetchall()]

    return {"total": total, "offset": offset, "limit": limit, "leads": leads}


# ── GET /api/leads/:lead_key ──────────────────────────────────────────────────


@app.get("/api/leads/{lead_key}")
async def get_lead(lead_key: str):
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        await db.execute("PRAGMA journal_mode=WAL")
        await db.execute("PRAGMA busy_timeout=3000")

        cur = await db.execute(
            "SELECT * FROM denue_leads WHERE lead_key = ?", (lead_key,)
        )
        row = await cur.fetchone()

    if row is None:
        raise HTTPException(status_code=404, detail="Lead not found")

    return dict(row)


# ── PATCH /api/leads/:lead_key ────────────────────────────────────────────────
# Whitelist-only: status, notes, next_action, outreach_msg


@app.patch("/api/leads/{lead_key}")
async def patch_lead(lead_key: str, body: LeadPatch):
    updates = {k: v for k, v in body.model_dump().items() if v is not None}
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update")

    if "status" in updates and updates["status"] not in VALID_STATUSES:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid status. Valid: {sorted(VALID_STATUSES)}",
        )

    set_clause = ", ".join(f"{k} = ?" for k in updates)
    values = list(updates.values()) + [lead_key]

    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("PRAGMA journal_mode=WAL")
        await db.execute("PRAGMA busy_timeout=3000")
        await db.execute(
            f"UPDATE denue_leads SET {set_clause}, updated_at = datetime('now') WHERE lead_key = ?",
            values,
        )
        await db.commit()

    return {"ok": True, "updated": list(updates.keys())}

class OutreachPatch(BaseModel):
    outreach_notes: Optional[str] = None
    outreach_checklist: Optional[str] = None
    outreach_canal: Optional[str] = None
    outreach_status: Optional[str] = None
    outreach_contacted_at: Optional[str] = None
    ig_url: Optional[str] = None
    fb_url: Optional[str] = None
    maps_best_url: Optional[str] = None
    maps_verified: Optional[int] = None
    maps_place_id: Optional[str] = None
    maps_name: Optional[str] = None
    maps_rating: Optional[float] = None
    maps_total_reviews: Optional[int] = None
    outreach_angle: Optional[str] = None

@app.patch("/api/leads/{lead_key}/outreach")
async def patch_lead_outreach(lead_key: str, body: OutreachPatch):
    updates = {k: v for k, v in body.model_dump().items() if v is not None}
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update")

    set_clause = ", ".join(f"{k} = ?" for k in updates)
    values = list(updates.values()) + [lead_key]

    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("PRAGMA journal_mode=WAL")
        await db.execute("PRAGMA busy_timeout=3000")
        await db.execute(
            f"UPDATE denue_leads SET {set_clause}, updated_at = datetime('now') WHERE lead_key = ?",
            values,
        )
        await db.commit()

    return {"ok": True, "updated": list(updates.keys())}


@app.get("/api/bi/local")
async def get_bi_local():
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        await db.execute("PRAGMA journal_mode=WAL")
        await db.execute("PRAGMA busy_timeout=3000")

        funnel_cur = await db.execute(
            """
            SELECT
                SUM(CASE WHEN status = 'pending_monday' THEN 1 ELSE 0 END) AS pending,
                SUM(CASE WHEN status = 'contacted' THEN 1 ELSE 0 END) AS contacted,
                SUM(CASE WHEN status = 'interested' THEN 1 ELSE 0 END) AS interested,
                SUM(CASE WHEN status = 'callback' THEN 1 ELSE 0 END) AS callback,
                SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) AS closed,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
                SUM(CASE WHEN status = 'skip' THEN 1 ELSE 0 END) AS skip
            FROM denue_leads
            """
        )
        funnel_row = await funnel_cur.fetchone()

        keyword_cur = await db.execute(
            "SELECT keyword_hits, COUNT(*) AS count FROM denue_leads GROUP BY keyword_hits ORDER BY count DESC LIMIT 100"
        )
        keyword_rows = await keyword_cur.fetchall()

        municipio_cur = await db.execute(
            """
            SELECT
                municipio,
                entidad,
                COUNT(*) AS total,
                SUM(CASE WHEN status = 'contacted' THEN 1 ELSE 0 END) AS contacted
            FROM denue_leads
            GROUP BY municipio, entidad
            HAVING municipio IS NOT NULL AND municipio != ''
            ORDER BY total DESC
            LIMIT 20
            """
        )
        municipio_rows = await municipio_cur.fetchall()

        score_cur = await db.execute(
            """
            SELECT bucket, count FROM (
                SELECT
                    CASE
                        WHEN score < 0 THEN '< 0'
                        WHEN score <= 25 THEN '0–25'
                        WHEN score <= 50 THEN '26–50'
                        WHEN score <= 75 THEN '51–75'
                        WHEN score <= 100 THEN '76–100'
                        ELSE '> 100'
                    END AS bucket,
                    CASE
                        WHEN score < 0 THEN 0
                        WHEN score <= 25 THEN 1
                        WHEN score <= 50 THEN 2
                        WHEN score <= 75 THEN 3
                        WHEN score <= 100 THEN 4
                        ELSE 5
                    END AS bucket_order,
                    COUNT(*) AS count
                FROM denue_leads
                GROUP BY bucket, bucket_order
            )
            ORDER BY bucket_order ASC
            """
        )
        score_rows = await score_cur.fetchall()

        state_cur = await db.execute(
            """
            SELECT
                entidad,
                COUNT(*) AS total_leads,
                SUM(CASE WHEN status = 'contacted' THEN 1 ELSE 0 END) AS contacted,
                SUM(CASE WHEN status = 'interested' THEN 1 ELSE 0 END) AS interested,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
            FROM denue_leads
            GROUP BY entidad
            HAVING entidad IS NOT NULL AND entidad != ''
            ORDER BY total_leads DESC
            """
        )
        state_rows = await state_cur.fetchall()

    keyword_counts: dict[str, int] = {}
    for row in keyword_rows:
        raw = str(row["keyword_hits"] or "").strip()
        if not raw:
            continue
        for keyword in [part.strip() for part in raw.split(",") if part.strip()]:
            keyword_counts[keyword] = keyword_counts.get(keyword, 0) + (
                row["count"] or 0
            )

    by_keyword = [
        {"keyword": keyword, "count": count}
        for keyword, count in sorted(
            keyword_counts.items(), key=lambda item: item[1], reverse=True
        )[:15]
    ]

    by_municipio = [
        {
            "municipio": row["municipio"],
            "entidad": row["entidad"],
            "total": row["total"] or 0,
            "contacted": row["contacted"] or 0,
            "response_rate": (row["contacted"] or 0) / (row["total"] or 1),
        }
        for row in municipio_rows
    ]

    by_state = [
        {
            "entidad": row["entidad"],
            "total_leads": row["total_leads"] or 0,
            "contacted": row["contacted"] or 0,
            "interested": row["interested"] or 0,
            "failed": row["failed"] or 0,
            "response_rate": (row["interested"] or 0) / (row["total_leads"] or 1),
        }
        for row in state_rows
    ]

    return {
        "funnel": {
            key: funnel_row[key] or 0
            for key in [
                "pending",
                "contacted",
                "interested",
                "callback",
                "closed",
                "failed",
                "skip",
            ]
        },
        "by_keyword": by_keyword,
        "by_municipio": by_municipio,
        "score_buckets": [
            {"bucket": row["bucket"], "count": row["count"] or 0} for row in score_rows
        ],
        "by_state": by_state,
    }


@app.get("/api/bi/market")
async def get_bi_market():
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        await db.execute("PRAGMA journal_mode=WAL")
        await db.execute("PRAGMA busy_timeout=3000")

        market_cur = await db.execute(
            "SELECT cve_entidad, nombre, total_businesses, with_website, micro_count, updated_at FROM market_intel ORDER BY nombre ASC"
        )
        market_rows = await market_cur.fetchall()

        if not market_rows:
            return {"states": [], "last_updated": None}

        leads_cur = await db.execute(
            "SELECT entidad, COUNT(*) AS leads_imported FROM denue_leads GROUP BY entidad"
        )
        lead_rows = await leads_cur.fetchall()

    imported_by_entidad = {
        str(row["entidad"] or "").strip().upper(): row["leads_imported"] or 0
        for row in lead_rows
    }
    last_updated = max(str(row["updated_at"] or "") for row in market_rows) or None

    states = []
    for row in market_rows:
        total_businesses = row["total_businesses"] or 0
        with_website = row["with_website"] or 0
        without_website = max(total_businesses - with_website, 0)
        leads_imported = imported_by_entidad.get(
            str(row["nombre"] or "").strip().upper(), 0
        )
        states.append(
            {
                "cve_entidad": row["cve_entidad"],
                "nombre": row["nombre"],
                "total_businesses": total_businesses,
                "with_website": with_website,
                "without_website": without_website,
                "pct_without_web": (without_website / total_businesses * 100)
                if total_businesses
                else 0,
                "micro_count": row["micro_count"] or 0,
                "opportunity_score": without_website,
                "leads_imported": leads_imported,
                "penetration_pct": (leads_imported / total_businesses * 100)
                if total_businesses
                else 0,
            }
        )

    return {"states": states, "last_updated": last_updated}


@app.post("/api/bi/market/refresh")
async def refresh_bi_market():
    with BI_MARKET_REFRESH_LOCK:
        if BI_MARKET_REFRESH_STATE["running"]:
            raise HTTPException(
                status_code=409, detail="Market refresh already running"
            )
        if not DENUE_TOKEN:
            raise HTTPException(status_code=500, detail="DENUE_TOKEN is not configured")
        BI_MARKET_REFRESH_STATE["running"] = True
        BI_MARKET_REFRESH_STATE["progress"] = {"done": 0, "total": len(ESTADOS)}

    thread = threading.Thread(target=run_market_refresh, daemon=True)
    thread.start()
    return {"started": True}


@app.get("/api/bi/market/refresh/status")
async def get_bi_market_refresh_status():
    with BI_MARKET_REFRESH_LOCK:
        running = bool(BI_MARKET_REFRESH_STATE["running"])
        progress = dict(BI_MARKET_REFRESH_STATE["progress"])
        last_updated = BI_MARKET_REFRESH_STATE["last_updated"]

    if not last_updated:
        last_updated = await get_market_last_updated()

    return {
        "running": running,
        "progress": progress,
        "last_updated": last_updated,
    }


@app.get("/api/bi/import-leads/status")
async def get_bi_import_status():
    return get_import_state()


@app.get("/api/bi/import-leads/preview")
async def get_bi_import_preview(
    cve_entidad: str = Query(...),
    actividades: str = Query(...),
    min_score: int = Query(20, ge=0),
    wa_ready_only: bool = Query(True),
):
    if not DENUE_TOKEN:
        raise HTTPException(status_code=500, detail="DENUE_TOKEN is not configured")

    nombre = get_state_name(cve_entidad)
    if not nombre:
        raise HTTPException(status_code=404, detail="State not found")

    selected_actividades = [
        item.strip() for item in actividades.split(",") if item.strip()
    ]
    if not selected_actividades:
        raise HTTPException(status_code=422, detail="At least one activity is required")

    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        await db.execute("PRAGMA journal_mode=WAL")
        await db.execute("PRAGMA busy_timeout=3000")

        market_cur = await db.execute(
            "SELECT total_businesses, with_website FROM market_intel WHERE cve_entidad = ?",
            (cve_entidad,),
        )
        market_row = await market_cur.fetchone()

        imported_cur = await db.execute(
            "SELECT COUNT(*) FROM denue_leads WHERE entidad = ?",
            (nombre,),
        )
        already_imported = (await imported_cur.fetchone())[0]

    estimated_total = 0
    if market_row:
        estimated_total = max(
            (market_row["total_businesses"] or 0) - (market_row["with_website"] or 0), 0
        )

    _, estimated_after_filter = preview_import_candidates(
        cve_entidad,
        nombre,
        selected_actividades,
        min_score,
        wa_ready_only,
    )

    return {
        "estimated_total": estimated_total,
        "estimated_after_filter": estimated_after_filter,
        "already_imported": already_imported,
    }


@app.post("/api/bi/import-leads")
async def start_bi_import(body: ImportLeadsRequest):
    if body.limit < 1 or body.limit > 5000:
        raise HTTPException(status_code=422, detail="Limit must be between 1 and 5000")
    if not body.actividades:
        raise HTTPException(status_code=422, detail="At least one activity is required")
    if any(activity not in TARGET_ACTIVIDADES for activity in body.actividades):
        raise HTTPException(status_code=422, detail="Invalid activity selection")
    if not DENUE_TOKEN:
        raise HTTPException(status_code=500, detail="DENUE_TOKEN is not configured")

    with IMPORT_LOCK:
        if _import_state["running"]:
            raise HTTPException(status_code=409, detail="Lead import already running")
        _import_state.update(
            {
                "running": True,
                "cve_entidad": body.cve_entidad,
                "nombre": body.nombre,
                "fetched": 0,
                "filtered": 0,
                "imported": 0,
                "skipped_duplicates": 0,
                "skipped_score": 0,
                "done": False,
            }
        )

    thread = threading.Thread(
        target=run_import_leads, args=(body.model_dump(),), daemon=True
    )
    thread.start()
    return {"started": True, "state": body.nombre}


@app.get("/api/script/status")
async def get_script_status():
    return await get_script_status_payload()


@app.post("/api/script/start")
async def start_script(body: ScriptStartRequest):
    global SCRIPT_PID, SCRIPT_PROCESS

    runtime_limit = body.limit or SCRIPT_CONFIG["daily_limit"]

    if runtime_limit < 1 or runtime_limit > 200:
        raise HTTPException(status_code=422, detail="Limit must be between 1 and 50")

    if not SCRIPT_PATH.exists():
        raise HTTPException(status_code=500, detail="Sender script not found")

    if script_running():
        raise HTTPException(status_code=409, detail="Script already running")

    SCRIPT_PROCESS = subprocess.Popen(
        [
            sys.executable,
            str(SCRIPT_PATH),
            "--limit",
            str(runtime_limit),
            "--delay-min",
            str(SCRIPT_CONFIG["delay_min"]),
            "--delay-max",
            str(SCRIPT_CONFIG["delay_max"]),
            "--schedule",
            json.dumps(SCRIPT_CONFIG["schedule"]),
        ],
        cwd=str(SCRIPT_PATH.parent),
        start_new_session=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        stdin=subprocess.DEVNULL,
        close_fds=True,
    )
    SCRIPT_PID = SCRIPT_PROCESS.pid
    return {"ok": True, "pid": SCRIPT_PID}


@app.post("/api/script/stop")
async def stop_script():
    global SCRIPT_PID, SCRIPT_PROCESS

    refresh_script_state()

    if SCRIPT_PID is None:
        return {"ok": True}

    try:
        os.killpg(os.getpgid(SCRIPT_PID), signal.SIGTERM)
    except ProcessLookupError:
        pass
    finally:
        SCRIPT_PROCESS = None
        SCRIPT_PID = None

    return {"ok": True}


@app.patch("/api/script/config")
async def patch_script_config(body: ScriptConfigPatch):
    if script_running():
        raise HTTPException(status_code=409, detail="Stop script first")

    apply_script_config(body)
    return {"ok": True, "config": SCRIPT_CONFIG}


@app.get("/api/script/safety-check")
async def get_script_safety_check(limit: Optional[int] = Query(None)):
    current_limit = limit or SCRIPT_CONFIG["daily_limit"]
    if current_limit < 1:
        raise HTTPException(status_code=422, detail="Limit must be positive")

    remaining_seconds = remaining_window_seconds(datetime.now())
    time_needed = time_needed_seconds(current_limit)
    suggested_limit = suggested_limit_for_remaining(remaining_seconds)
    safe = time_needed <= remaining_seconds

    warning = None
    if not safe:
        warning = (
            f"Solo hay {math.ceil(remaining_seconds / 60)} min disponibles en este horario. "
            f"Con el limite actual necesitas {math.ceil(time_needed / 60)} min. "
            f"Sugerido: {suggested_limit} leads."
        )

    return {
        "safe": safe,
        "time_needed_min": math.ceil(time_needed / 60),
        "time_remaining_min": math.ceil(remaining_seconds / 60),
        "suggested_limit": suggested_limit,
        "warning": warning,
    }


@app.get("/api/metrics/copy")
async def get_copy_metrics():
    if not await outreach_events_exists():
        return {"variants": []}

    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        await db.execute("PRAGMA journal_mode=WAL")
        await db.execute("PRAGMA busy_timeout=3000")

        sent_cur = await db.execute(
            """
            SELECT
                e.copy_variant AS variant_index,
                e.copy_label AS copy_label,
                COUNT(*) AS sent,
                SUM(CASE WHEN l.status IN ('interested', 'callback') THEN 1 ELSE 0 END) AS responses,
                SUM(CASE WHEN l.status = 'closed' THEN 1 ELSE 0 END) AS closed
            FROM outreach_events e
            LEFT JOIN denue_leads l ON l.lead_key = e.lead_key
            WHERE e.event_type = 'sent'
            GROUP BY e.copy_variant, e.copy_label
            ORDER BY e.copy_variant ASC
            """
        )
        failed_cur = await db.execute(
            """
            SELECT
                copy_variant AS variant_index,
                copy_label AS copy_label,
                COUNT(*) AS failed
            FROM outreach_events
            WHERE event_type = 'failed'
            GROUP BY copy_variant, copy_label
            ORDER BY copy_variant ASC
            """
        )

        sent_rows = await sent_cur.fetchall()
        failed_rows = await failed_cur.fetchall()

    variants = {}
    for row in sent_rows:
        sent = row["sent"] or 0
        responses = row["responses"] or 0
        closed = row["closed"] or 0
        variants[row["variant_index"]] = {
            "index": row["variant_index"],
            "label": row["copy_label"] or "",
            "sent": sent,
            "responses": responses,
            "closed": closed,
            "failed": 0,
            "response_rate": responses / sent if sent else 0,
            "close_rate": closed / sent if sent else 0,
        }

    for row in failed_rows:
        entry = variants.setdefault(
            row["variant_index"],
            {
                "index": row["variant_index"],
                "label": row["copy_label"] or "",
                "sent": 0,
                "responses": 0,
                "closed": 0,
                "failed": 0,
                "response_rate": 0,
                "close_rate": 0,
            },
        )
        entry["failed"] = row["failed"] or 0
        if not entry["label"]:
            entry["label"] = row["copy_label"] or ""

    return {
        "variants": list(
            sorted(variants.values(), key=lambda variant: variant["index"])
        )
    }


# ── GET /api/log/recent ───────────────────────────────────────────────────────


@app.get("/api/log/recent")
async def log_recent(n: int = Query(100, ge=1, le=2000)):
    if not LOG_PATH or not os.path.exists(LOG_PATH):
        return {"lines": [], "warning": "Log file not found or LOG_PATH not set"}

    # Read last N lines without loading entire file
    with open(LOG_PATH, "rb") as f:
        f.seek(0, 2)
        size = f.tell()
        chunk = min(size, n * 200)  # rough estimate: 200 bytes/line
        f.seek(max(0, size - chunk))
        raw = f.read().decode("utf-8", errors="replace")

    lines = raw.splitlines()[-n:]
    return {"lines": lines, "count": len(lines)}


# ── GET /api/log/stream ───────────────────────────────────────────────────────
# Best-effort SSE tail. No rotation safety, no replay. Seek to EOF on connect.


@app.get("/api/log/stream")
async def log_stream():
    if not LOG_PATH or not os.path.exists(LOG_PATH):
        raise HTTPException(status_code=404, detail="Log file not found")

    async def event_generator():
        with open(LOG_PATH, "r", errors="replace") as f:
            f.seek(0, 2)  # seek to EOF — no history replay
            while True:
                try:
                    if f.tell() > os.fstat(f.fileno()).st_size:
                        f.seek(0)
                except OSError:
                    pass

                line = f.readline()
                if line:
                    payload = json.dumps({"line": line.rstrip()})
                    yield f"data: {payload}\n\n"
                else:
                    await asyncio.sleep(0.5)

    return StreamingResponse(event_generator(), media_type="text/event-stream")


# ── GET /api/enrich/status ────────────────────────────────────────────────────


@app.get("/api/enrich/status")
async def get_enrich_status():
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("PRAGMA journal_mode=WAL")
        await db.execute("PRAGMA busy_timeout=3000")
        cur = await db.execute("""
            SELECT COUNT(*) FROM denue_leads
            WHERE (maps_verified IS NULL OR maps_verified = 0)
            AND status IN ('pending_monday', 'callback', 'no_interest')
        """)
        pending_enrich = (await cur.fetchone())[0]

        cur2 = await db.execute("SELECT COUNT(*) FROM denue_leads")
        total = (await cur2.fetchone())[0]

        cur3 = await db.execute("SELECT COUNT(*) FROM denue_leads WHERE maps_verified = 1")
        enriched_count = (await cur3.fetchone())[0]

    enriched_pct = round(enriched_count / total * 100, 1) if total > 0 else 0

    return {
        "running": enrich_running(),
        "pid": ENRICH_PID,
        "pending_enrich": pending_enrich,
        "enriched_count": enriched_count,
        "enriched_pct": enriched_pct,
        "total": total,
    }


# ── GET /api/enrich/states ───────────────────────────────────────────────────


@app.get("/api/enrich/states")
async def get_enrich_states():
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("PRAGMA journal_mode=WAL")
        await db.execute("PRAGMA busy_timeout=3000")
        db.row_factory = aiosqlite.Row
        cur = await db.execute("""
            SELECT
                entidad,
                COUNT(*) AS total,
                SUM(CASE WHEN maps_verified = 1 THEN 1 ELSE 0 END) AS enriched,
                SUM(CASE WHEN (maps_verified IS NULL OR maps_verified = 0)
                             AND status IN ('pending_monday', 'callback', 'no_interest')
                         THEN 1 ELSE 0 END) AS pending
            FROM denue_leads
            WHERE entidad IS NOT NULL AND entidad != ''
            GROUP BY entidad
            ORDER BY entidad
        """)
        rows = await cur.fetchall()

    return {
        "states": [
            {
                "entidad": row["entidad"],
                "total": row["total"],
                "enriched": row["enriched"],
                "pending": row["pending"],
                "enriched_pct": round(row["enriched"] / row["total"] * 100, 1) if row["total"] > 0 else 0,
            }
            for row in rows
        ]
    }


# ── POST /api/enrich/start ────────────────────────────────────────────────────


class EnrichStartRequest(BaseModel):
    limit: int = 10
    states: list[str] = []


@app.post("/api/enrich/start")
async def start_enrich(body: EnrichStartRequest):
    global ENRICH_PID, ENRICH_PROCESS

    if body.limit < 1 or body.limit > 500:
        raise HTTPException(status_code=422, detail="Limit must be between 1 and 500")

    if not ENRICH_SCRIPT_PATH.exists():
        raise HTTPException(status_code=500, detail="Enrichment script not found")

    if enrich_running():
        raise HTTPException(status_code=409, detail="Enrichment already running")

    # Clear old log before starting
    if os.path.exists(ENRICH_LOG_PATH):
        try:
            with open(ENRICH_LOG_PATH, "w") as f:
                f.write("--- Pipeline Intialized ---\n")
        except OSError:
            pass

    env = os.environ.copy()
    env["DB_PATH"] = DB_PATH
    env["LOG_ENRICH_PATH"] = ENRICH_LOG_PATH

    cmd = [sys.executable, str(ENRICH_SCRIPT_PATH), "--limit", str(body.limit)]
    if body.states:
        cmd.extend(["--states", ",".join(body.states)])

    ENRICH_PROCESS = subprocess.Popen(
        cmd,
        cwd=str(ENRICH_SCRIPT_PATH.parent),
        start_new_session=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        stdin=subprocess.DEVNULL,
        close_fds=True,
        env=env,
    )
    ENRICH_PID = ENRICH_PROCESS.pid
    return {"ok": True, "pid": ENRICH_PID}


# ── POST /api/enrich/stop ─────────────────────────────────────────────────────


@app.post("/api/enrich/stop")
async def stop_enrich():
    global ENRICH_PID, ENRICH_PROCESS

    refresh_enrich_state()

    if ENRICH_PID is None:
        return {"ok": True}

    try:
        os.killpg(os.getpgid(ENRICH_PID), signal.SIGTERM)
    except ProcessLookupError:
        pass
    finally:
        ENRICH_PROCESS = None
        ENRICH_PID = None

    return {"ok": True}


# ── GET /api/enrich/stream ────────────────────────────────────────────────────


@app.get("/api/enrich/stream")
async def enrich_stream():
    if not ENRICH_LOG_PATH or not os.path.exists(ENRICH_LOG_PATH):
        # We can create it so the frontend tailing doesn't 404 block
        with open(ENRICH_LOG_PATH, "w") as f:
            f.write("Awaiting enrichment start...\n")

    async def event_generator():
        with open(ENRICH_LOG_PATH, "r", errors="replace") as f:
            f.seek(0, 2)  # seek to EOF
            while True:
                try:
                    if f.tell() > os.fstat(f.fileno()).st_size:
                        f.seek(0)
                except OSError:
                    pass

                line = f.readline()
                if line:
                    payload = json.dumps({"line": line.rstrip()})
                    yield f"data: {payload}\n\n"
                else:
                    await asyncio.sleep(0.5)

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@app.get("/api/enrich/recent")
async def get_enrich_recent(n: int = 100):
    if not ENRICH_LOG_PATH or not os.path.exists(ENRICH_LOG_PATH):
        return {"lines": [], "warning": "Log file not found"}

    with open(ENRICH_LOG_PATH, "rb") as f:
        f.seek(0, 2)
        end_pos = f.tell()
        block_size = max(4096, end_pos // (min(n, 1000) or 1))

        if block_size > end_pos:
            f.seek(0)
            lines_list = f.read().decode("utf-8", errors="replace").splitlines()
            return {"lines": lines_list[-n:] if n else lines_list}

        f.seek(end_pos - block_size)
        data = f.read().decode("utf-8", errors="replace")
        lines_list = data.splitlines()

        if len(lines_list) > n:
            return {"lines": lines_list[-n:]}

    with open(ENRICH_LOG_PATH, "r", errors="replace") as f:
        all_lines = f.read().splitlines()
        return {"lines": all_lines[-n:]}


@app.post("/api/enrich/deep/start")
async def start_deep_enrich(body: EnrichStartRequest):
    global DEEP_ENRICH_PID, DEEP_ENRICH_PROCESS

    if body.limit < 1 or body.limit > 500:
        raise HTTPException(status_code=422, detail="Limit must be between 1 and 500")

    if not DEEP_ENRICH_SCRIPT_PATH.exists():
        raise HTTPException(status_code=500, detail="Deep Enrichment script not found")

    if deep_enrich_running():
        raise HTTPException(status_code=409, detail="Deep Enrichment already running")

    if os.path.exists(DEEP_ENRICH_LOG_PATH):
        try:
            with open(DEEP_ENRICH_LOG_PATH, "w") as f:
                f.write("--- Deep Pipeline Intialized ---\n")
        except OSError:
            pass

    env = os.environ.copy()
    env["DB_PATH"] = DB_PATH
    env["LOG_DEEP_ENRICH_PATH"] = DEEP_ENRICH_LOG_PATH

    cmd = [sys.executable, str(DEEP_ENRICH_SCRIPT_PATH), "--limit", str(body.limit)]
    if body.states:
        cmd.extend(["--states", ",".join(body.states)])

    DEEP_ENRICH_PROCESS = subprocess.Popen(
        cmd,
        cwd=str(DEEP_ENRICH_SCRIPT_PATH.parent),
        start_new_session=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        stdin=subprocess.DEVNULL,
        close_fds=True,
        env=env,
    )
    DEEP_ENRICH_PID = DEEP_ENRICH_PROCESS.pid
    return {"ok": True, "pid": DEEP_ENRICH_PID}

@app.post("/api/enrich/deep/stop")
async def stop_deep_enrich():
    global DEEP_ENRICH_PID, DEEP_ENRICH_PROCESS
    refresh_deep_enrich_state()
    if DEEP_ENRICH_PID is None:
        return {"ok": True}
    try:
        os.killpg(os.getpgid(DEEP_ENRICH_PID), signal.SIGTERM)
    except ProcessLookupError:
        pass
    finally:
        DEEP_ENRICH_PROCESS = None
        DEEP_ENRICH_PID = None
    return {"ok": True}

@app.get("/api/enrich/deep/status")
async def get_deep_enrich_status():
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("PRAGMA journal_mode=WAL")
        await db.execute("PRAGMA busy_timeout=3000")
        cur = await db.execute("""
            SELECT COUNT(*) FROM denue_leads
            WHERE maps_verified = 1 AND outreach_status IS NULL
        """)
        pending_deep_enrich = (await cur.fetchone())[0]

        cur2 = await db.execute("SELECT COUNT(*) FROM denue_leads WHERE maps_verified = 1")
        total_enriched = (await cur2.fetchone())[0]

        cur3 = await db.execute("SELECT COUNT(*) FROM denue_leads WHERE outreach_status IS NOT NULL")
        deep_enriched_count = (await cur3.fetchone())[0]
        
    deep_enriched_pct = round(deep_enriched_count / total_enriched * 100, 1) if total_enriched > 0 else 0

    return {
        "running": deep_enrich_running(),
        "pid": DEEP_ENRICH_PID,
        "pending_deep_enrich": pending_deep_enrich,
        "deep_enriched_count": deep_enriched_count,
        "deep_enriched_pct": deep_enriched_pct,
        "total_enriched": total_enriched,
    }
