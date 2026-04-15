import logging
import os
import sqlite3
import time
from datetime import datetime
from typing import Optional

import requests
from bs4 import BeautifulSoup
from urllib.parse import urlparse
from dotenv import load_dotenv

# Setup minimal logging to the expected file
LOG_PATH = os.getenv("LOG_ENRICH_PATH", "/tmp/log_enrichment.txt")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[
        logging.FileHandler(LOG_PATH),
        logging.StreamHandler()
    ]
)
logger = logging.getLogger("enricher")

load_dotenv()

DB_PATH = os.environ.get("DB_PATH")
MAPS_API_KEY = os.environ.get("GOOGLE_MAPS_API_KEY")

class LeadEnricher:
    def __init__(self, db_path: str, limit: int = 10, states: list[str] = None):
        self.db_path = db_path
        self.limit = limit
        self.states = states or []
        
    def get_pending_leads(self) -> list:
        # Get leads that haven't been maps verified yet and are valid candidates
        with sqlite3.connect(self.db_path) as conn:
            conn.row_factory = sqlite3.Row
            cur = conn.cursor()
            
            if self.states:
                # Distribute the limit evenly among requested states
                per_state_limit = max(1, self.limit // len(self.states))
                all_leads = []
                
                for state in self.states:
                    cur.execute("""
                        SELECT lead_key, business_name, municipio, entidad, latitud, longitud, direccion
                        FROM denue_leads 
                        WHERE (maps_verified IS NULL OR maps_verified = 0)
                          AND status IN ('pending_monday', 'callback', 'no_interest')
                          AND entidad = ?
                        LIMIT ?
                    """, (state, per_state_limit))
                    all_leads.extend([dict(row) for row in cur.fetchall()])
                
                # If we didn't reach the global limit, try to fill it with remaining global leads 
                # (in case some states had fewer leads than their per_state_limit)
                remaining = self.limit - len(all_leads)
                if remaining > 0:
                    state_placeholders = ",".join("?" * len(self.states))
                    # Fallback fill
                    cur.execute(f"""
                        SELECT lead_key, business_name, municipio, entidad, latitud, longitud, direccion
                        FROM denue_leads 
                        WHERE (maps_verified IS NULL OR maps_verified = 0)
                          AND status IN ('pending_monday', 'callback', 'no_interest')
                          AND entidad IN ({state_placeholders})
                          AND lead_key NOT IN ({",".join("?" * len(all_leads)) if all_leads else "''"})
                        LIMIT ?
                    """, (*self.states, *[L["lead_key"] for L in all_leads], remaining))
                    all_leads.extend([dict(row) for row in cur.fetchall()])
                    
                return all_leads
            else:
                # Global query if no specific states
                cur.execute("""
                    SELECT lead_key, business_name, municipio, entidad, latitud, longitud, direccion
                    FROM denue_leads 
                    WHERE (maps_verified IS NULL OR maps_verified = 0)
                      AND status IN ('pending_monday', 'callback', 'no_interest')
                    LIMIT ?
                """, (self.limit,))
                return [dict(row) for row in cur.fetchall()]
            
    def place_id_already_used(self, place_id: str, current_lead_key: str) -> bool:
        with sqlite3.connect(self.db_path) as conn:
            cur = conn.cursor()
            cur.execute(
                "SELECT lead_key FROM denue_leads WHERE maps_place_id = ? AND lead_key != ? LIMIT 1",
                (place_id, current_lead_key)
            )
            return cur.fetchone() is not None

    def update_lead(self, lead_key: str, data: dict):
        # We only update columns that are present in the provided dict
        # Known existing maps_* enrichment columns (assumed from the frontend context):
        # maps_place_id, maps_best_url, maps_verified (we will write 1 to mark it done)
        # However, we need to make sure these columns exist or fail gracefully.
        
        valid_cols = [
            "maps_place_id", "maps_best_url", "maps_verified", "wa_phone_mx",
            "maps_rating", "maps_total_reviews", "ig_url", "fb_url", "maps_name"
        ]
        updates = []
        values = []
        for k, v in data.items():
            if k in valid_cols:
                updates.append(f"{k} = ?")
                values.append(v)
                
        if not updates:
            return
            
        values.append(lead_key)
        set_clause = ", ".join(updates)
        
        with sqlite3.connect(self.db_path) as conn:
            cur = conn.cursor()
            cur.execute(f"UPDATE denue_leads SET {set_clause} WHERE lead_key = ?", values)
            conn.commit()

    def search_google_maps(self, query: str, lat: float = None, lng: float = None) -> Optional[dict]:
        if not MAPS_API_KEY:
            logger.warning("Missing GOOGLE_MAPS_API_KEY")
            return None
            
        loc_str = f" near {lat},{lng}" if lat and lng else ""
        logger.info(f"🔎 Maps Search: {query}{loc_str}")
        
        place_id = None
        
        logger.info("   -> Using Places API (New)")
        
        url = "https://places.googleapis.com/v1/places:searchText"
        headers = {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": MAPS_API_KEY,
            "X-Goog-FieldMask": "places.id"
        }
        
        payload = {
            "textQuery": query,
            "languageCode": "es",
            "regionCode": "MX"
        }
        
        if lat and lng:
            lat_f = float(lat)
            lng_f = float(lng)
            delta = 0.05  # roughly ~5km
            payload["locationRestriction"] = {
                "rectangle": {
                    "low": {
                        "latitude": lat_f - delta,
                        "longitude": lng_f - delta
                    },
                    "high": {
                        "latitude": lat_f + delta,
                        "longitude": lng_f + delta
                    }
                }
            }
            
        res = requests.post(url, headers=headers, json=payload)
        
        if res.ok:
            data = res.json()
            places = data.get("places", [])
            if places:
                # The New API returns {"places": [{"id": "ChI..."}]}
                place_id = places[0].get("id")
        else:
            logger.error(f"   ✗ Maps API Error: {res.status_code} - {res.text}")
                
        if not place_id:
            logger.info("   ✗ No results found on GMaps.")
            return None
        
        # 2. Place Details to get phone, website, and reviews using New API
        details_url = f"https://places.googleapis.com/v1/places/{place_id}"
        details_headers = {
            "X-Goog-Api-Key": MAPS_API_KEY,
            "X-Goog-FieldMask": "id,displayName,internationalPhoneNumber,nationalPhoneNumber,websiteUri,rating,userRatingCount"
        }
        
        res_det = requests.get(details_url, headers=details_headers)
        if not res_det.ok:
            logger.error(f"   ✗ Maps Details API Error: {res_det.status_code} - {res_det.text}")
            return None
            
        details = res_det.json()
        
        phone = details.get("internationalPhoneNumber") or details.get("nationalPhoneNumber")
        website = details.get("websiteUri")
        rating = details.get("rating")
        total_reviews = details.get("userRatingCount")
        name_obj = details.get("displayName") or {}
        maps_name = name_obj.get("text")
        
        logger.info(f"   ✓ Found place_id: {place_id}")
        if phone:
            logger.info(f"   📞 Phone: {phone}")
        if website:
            logger.info(f"   🌐 Web: {website}")
        if rating:
            logger.info(f"   ⭐ Rating: {rating} ({total_reviews} reviews)")
            
        return {
            "place_id": place_id,
            "name": maps_name,
            "phone": phone,
            "website": website,
            "rating": rating,
            "total_reviews": total_reviews
        }

    def _scrape_socials_direct(self, url: str) -> dict:
        logger.info(f"   🕷️  Direct scraping socials for: {url}")
        
        try:
            # Mask as a standard browser to avoid basic blocks
            headers = {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
            }
            res = requests.get(url, headers=headers, timeout=10)
            if not res.ok:
                logger.warning(f"   ✗ Request failed {res.status_code}: {url}")
                return {"_website_broken": True}
                
            soup = BeautifulSoup(res.text, "html.parser")
            socials = {}
            
            for a_tag in soup.find_all("a", href=True):
                href = a_tag["href"]
                parsed = urlparse(href)
                domain = parsed.netloc.lower()
                
                if not "ig_url" in socials and ("instagram.com" in domain):
                    # Filter out share links, keep profile links
                    if "share" not in href.lower():
                        socials["ig_url"] = href
                        
                if not "fb_url" in socials and ("facebook.com" in domain or "fb.com" in domain):
                    if "sharer" not in href.lower():
                        socials["fb_url"] = href
                        
                if "ig_url" in socials and "fb_url" in socials:
                    break
                    
            if "ig_url" in socials:
                logger.info(f"   📸 Found IG: {socials['ig_url']}")
            if "fb_url" in socials:
                logger.info(f"   📘 Found FB: {socials['fb_url']}")
                
            return socials
            
        except requests.exceptions.Timeout:
            logger.warning("   ✗ Scrape timed out.")
            return {"_website_broken": True}
        except Exception as e:
            logger.error(f"   ✗ Scrape failed: {str(e)}")
            return {"_website_broken": True}

    def format_phone_to_wa(self, raw_phone: str) -> Optional[str]:
        if not raw_phone:
            return None
        # Clean non-digits
        digits = "".join(filter(str.isdigit, raw_phone))
        # MX logic: if it starts with 52, keep it. If it's a 10 digit local number, prepend 52
        if digits.startswith("52") and len(digits) == 12:
            return digits
        elif len(digits) == 10:
            return f"52{digits}"
        return digits

    def run(self):
        logger.info(f"🚀 Starting Batch Enrichment run. Limit: {self.limit}")
        
        if not DB_PATH or not os.path.exists(DB_PATH):
            logger.error(f"Database not found at DB_PATH: {DB_PATH}")
            return

        leads = self.get_pending_leads()
        if not leads:
            logger.info("✓ Zero leads found needing enrichment.")
            return
            
        logger.info(f"Found {len(leads)} leads to enrich.")
        
        for i, lead in enumerate(leads, 1):
            name = lead["business_name"]
            city = lead["municipio"] or lead["entidad"]
            address = lead.get("direccion") or ""
            lat = lead.get("latitud")
            lng = lead.get("longitud")
            
            # Clean up query string
            raw_query = f"{name} {address} {city} Mexico"
            query = " ".join(raw_query.split())
            
            logger.info(f"[{i}/{len(leads)}] Fetching: {name}")
            
            maps_data = self.search_google_maps(query, lat=lat, lng=lng)
            
            db_updates: dict = {
                "maps_verified": 1
            }
            
            if maps_data:
                if self.place_id_already_used(maps_data["place_id"], lead["lead_key"]):
                    logger.info(f"   ⚠️  Duplicate place_id {maps_data['place_id']} — skipping lead.")
                    self.update_lead(lead["lead_key"], {"maps_verified": -2})
                    time.sleep(2)
                    continue
                db_updates["maps_place_id"] = maps_data["place_id"]
                if maps_data.get("name"):
                    db_updates["maps_name"] = maps_data["name"]
                if maps_data["rating"] is not None:
                    db_updates["maps_rating"] = float(maps_data["rating"])
                if maps_data["total_reviews"] is not None:
                    db_updates["maps_total_reviews"] = int(maps_data["total_reviews"])
                    
                if maps_data["website"]:
                    url = maps_data["website"]
                    parsed = urlparse(url)
                    domain = parsed.netloc.lower()
                    
                    if "facebook.com" in domain or "fb.com" in domain:
                        db_updates["fb_url"] = url
                    elif "instagram.com" in domain:
                        db_updates["ig_url"] = url
                    else:
                        db_updates["maps_best_url"] = url
                        # Only deep scrape true domains
                        socials = self._scrape_socials_direct(url)
                        if socials.pop("_website_broken", False):
                            db_updates["maps_last_error"] = "WEB_CAIDA"
                        db_updates.update(socials)
                    
                wa_phone = self.format_phone_to_wa(maps_data["phone"])
                if wa_phone:
                    db_updates["wa_phone_mx"] = wa_phone

            logger.info("   💾 Saving data to DB...")
            self.update_lead(lead["lead_key"], db_updates)
            logger.info("   ✅ Saved successfully.")
            
            # Simple rate limiting
            time.sleep(2)

        logger.info("🏁 Enrichment batch complete.")

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=10, help="Number of leads to enrich")
    parser.add_argument("--states", type=str, default="", help="Comma separated list of states")
    args = parser.parse_args()
    
    states_list = [s.strip() for s in args.states.split(",")] if args.states else []
    
    DB_PATH_VAL = DB_PATH or ""
    enricher = LeadEnricher(DB_PATH_VAL, args.limit, states_list)
    enricher.run()
