import sqlite3
import os
from dotenv import load_dotenv

load_dotenv("/home/noone/tools/wa-dashboard/backend/.env")

columns = [
    ("maps_photos_count", "INTEGER"),
    ("maps_has_hours", "INTEGER"),
    ("maps_is_open", "TEXT"),
    ("web_status", "TEXT"),
    ("ads_active", "INTEGER"),
    ("ads_count", "INTEGER"),
    ("ads_source", "TEXT"),
    ("ig_followers", "INTEGER"),
    ("fb_likes", "INTEGER"),
    ("outreach_score", "TEXT"),
    ("outreach_notes", "TEXT"),
    ("outreach_checklist", "TEXT"),
    ("outreach_canal", "TEXT"),
    ("outreach_status", "TEXT"),
    ("outreach_contacted_at", "TEXT"),
    ("fallback_search_query", "TEXT"),
    ("outreach_angle", "TEXT"),
]

db_path = os.environ.get("DB_PATH", "/home/noone/Documents/obs-claude/tools/wa_sender/denue_crm.db")

print(f"Migrating {db_path}...")
with sqlite3.connect(db_path) as conn:
    cursor = conn.cursor()
    cursor.execute("PRAGMA table_info(denue_leads)")
    existing_columns = {row[1] for row in cursor.fetchall()}
    
    for col_name, col_type in columns:
        if col_name not in existing_columns:
            print(f"Adding column {col_name}...")
            cursor.execute(f"ALTER TABLE denue_leads ADD COLUMN {col_name} {col_type}")

print("Migration complete.")
