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

LOG_PATH = os.getenv("LOG_DEEP_ENRICH_PATH", "/tmp/log_deep_enrichment.txt")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[
        logging.FileHandler(LOG_PATH),
        logging.StreamHandler()
    ]
)
logger = logging.getLogger("deep_enricher")

load_dotenv()

DB_PATH = os.environ.get("DB_PATH")
MAPS_API_KEY = os.environ.get("GOOGLE_MAPS_API_KEY")
FACEBOOK_ACCESS_TOKEN = os.environ.get("FACEBOOK_ACCESS_TOKEN")
APIFY_API_TOKEN = os.environ.get("APIFY_API_TOKEN")

class DeepEnricher:
    def __init__(self, db_path: str, limit: int = 10, states: list[str] = None):
        self.db_path = db_path
        self.limit = limit
        self.states = states or []
        
    def get_pending_leads(self) -> list:
        with sqlite3.connect(self.db_path) as conn:
            conn.row_factory = sqlite3.Row
            cur = conn.cursor()
            
            state_filter = ""
            params = []
            if self.states:
                placeholders = ",".join("?" * len(self.states))
                state_filter = f"AND entidad IN ({placeholders})"
                params.extend(self.states)
                
            params.append(self.limit)
            
            # Maps verified and outreach status pending (or not yet deep enriched)
            cur.execute(f"""
                SELECT lead_key, business_name, municipio, entidad, maps_place_id, 
                       maps_best_url, ig_url, fb_url, wa_phone_mx, 
                       maps_rating, maps_total_reviews
                FROM denue_leads 
                WHERE maps_verified = 1 
                  AND outreach_status IS NULL
                  {state_filter}
                ORDER BY maps_rating DESC, maps_total_reviews DESC
                LIMIT ?
            """, params)
            
            return [dict(row) for row in cur.fetchall()]

    def update_lead(self, lead_key: str, data: dict):
        if not data:
            return
            
        columns = list(data.keys())
        set_clause = ", ".join(f"{col} = ?" for col in columns)
        values = list(data.values()) + [lead_key]
        
        with sqlite3.connect(self.db_path) as conn:
            cur = conn.cursor()
            cur.execute(f"UPDATE denue_leads SET {set_clause} WHERE lead_key = ?", values)
            conn.commit()

    def fetch_maps_deep_fields(self, place_id: str) -> dict:
        if not MAPS_API_KEY or not place_id:
            return {}
            
        logger.info(f"   🗺️ Fetching deep maps info: {place_id}")
        url = f"https://places.googleapis.com/v1/places/{place_id}"
        headers = {
            "X-Goog-Api-Key": MAPS_API_KEY,
            "X-Goog-FieldMask": "photos,regularOpeningHours,businessStatus"
        }
        
        try:
            res = requests.get(url, headers=headers, timeout=10)
            if not res.ok:
                logger.warning(f"   ✗ Maps API error: {res.status_code}")
                return {}
                
            data = res.json()
            photos = data.get("photos", [])
            has_hours = 1 if "regularOpeningHours" in data else 0
            status = data.get("businessStatus", "")
            
            return {
                "maps_photos_count": len(photos),
                "maps_has_hours": has_hours,
                "maps_is_open": status
            }
        except Exception as e:
            logger.error(f"   ✗ Maps deep fetch failed: {e}")
            return {}

    def check_web_status(self, url: str) -> str:
        if not url:
            return "NO_WEB"
            
        # Ensure url has scheme
        if not url.startswith("http"):
            url = f"https://{url}"
            
        logger.info(f"   🌐 Checking web status for: {url}")
        try:
            headers = {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
            }
            res = requests.head(url, headers=headers, timeout=5, allow_redirects=True)
            if 200 <= res.status_code < 400:
                return "OK"
            
            res_get = requests.get(url, headers=headers, timeout=5)
            if 200 <= res_get.status_code < 400:
                return "OK"
            else:
                return "DOWN"
        except requests.exceptions.RequestException:
            return "DOWN"

    def check_ads(self, business_name: str, fb_url: str, ig_url: str) -> dict:
        logger.info("   🎯 Checking Ads...")
        result = {"ads_active": None, "ads_count": None, "ads_source": None}
        
        # 1. Meta API
        if FACEBOOK_ACCESS_TOKEN:
            try:
                api_url = "https://graph.facebook.com/v19.0/ads_archive"
                params = {
                    "access_token": FACEBOOK_ACCESS_TOKEN,
                    "search_terms": business_name,
                    "ad_reached_countries": "['MX']",
                    "ad_active_status": "ACTIVE",
                    "limit": 1
                }
                
                res = requests.get(api_url, params=params, timeout=10)
                if res.ok:
                    data = res.json()
                    ads = data.get("data", [])
                    if ads:
                        logger.info("   ✅ Ads found via Meta API")
                        result["ads_active"] = 1
                        result["ads_count"] = len(ads)
                        result["ads_source"] = "meta_api"
                        return result
                    else:
                        logger.info("   ℹ️ No ads found via Meta API")
            except Exception as e:
                logger.error(f"   ✗ Meta API error: {e}")

        # 2. Apify Fallback
        if APIFY_API_TOKEN and fb_url and not result.get("ads_active"):
            page_name = urlparse(fb_url).path.strip('/')
            if page_name:
                logger.info(f"   🤖 Trying Apify for page: {page_name}")
                try:
                    run_url = f"https://api.apify.com/v2/acts/apify~facebook-ads-scraper/runs?token={APIFY_API_TOKEN}"
                    payload = {"startUrls": [{"url": fb_url}], "maxItems": 1}
                    res = requests.post(run_url, json=payload, timeout=20)
                    if res.ok:
                        run_data = res.json().get("data", {})
                        dataset_id = run_data.get("defaultDatasetId")
                        waitForStatusUrl = run_data.get("waitForFinishUrl")
                        if waitForStatusUrl:
                           requests.get(waitForStatusUrl, timeout=45)
                           
                        if dataset_id:
                            dataset_url = f"https://api.apify.com/v2/datasets/{dataset_id}/items?token={APIFY_API_TOKEN}"
                            d_res = requests.get(dataset_url, timeout=10)
                            if d_res.ok and len(d_res.json()) > 0:
                                logger.info("   ✅ Ads found via Apify")
                                result["ads_active"] = 1
                                result["ads_count"] = len(d_res.json())
                                result["ads_source"] = "apify"
                                return result
                                
                    logger.info("   ℹ️ No ads found via Apify")
                except requests.exceptions.Timeout:
                    logger.warning("   ✗ Apify timeout")
                except Exception as e:
                    logger.error(f"   ✗ Apify error: {e}")
                    
        return result

    def get_social_followers(self, ig_url: str, fb_url: str) -> dict:
        result = {"ig_followers": None, "fb_likes": None}
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
        }
        
        if ig_url:
            logger.info(f"   📱 Scraping IG followers: {ig_url}")
            try:
                res = requests.get(ig_url, headers=headers, timeout=10)
                if res.ok:
                    import re
                    match = re.search(r'"edge_followed_by"\s*:\s*\{\s*"count"\s*:\s*(\d+)\s*\}', res.text)
                    if not match:
                        match = re.search(r'follower_count"\s*:\s*(\d+)', res.text)
                    if match:
                        result["ig_followers"] = int(match.group(1))
                        logger.info(f"   ✓ IG Followers: {result['ig_followers']}")
            except Exception as e:
                logger.error(f"   ✗ IG Scrape Error: {e}")
                
        if fb_url:
            logger.info(f"   📱 Scraping FB likes: {fb_url}")
            try:
                res = requests.get(fb_url, headers=headers, timeout=10)
                if res.ok:
                    import re
                    match = re.search(r'"follower_count"\s*:\s*(\d+)', res.text)
                    if match:
                        result["fb_likes"] = int(match.group(1))
                        logger.info(f"   ✓ FB Likes: {result['fb_likes']}")
            except Exception as e:
                logger.error(f"   ✗ FB Scrape Error: {e}")
                
        return result

    def calculate_outreach_score(self, lead: dict, deep_data: dict) -> str:
        score = "low"
        rating = lead.get("maps_rating") or 0.0
        reviews = lead.get("maps_total_reviews") or 0
        has_social = bool(lead.get("ig_url") or lead.get("fb_url"))
        ads_active = deep_data.get("ads_active") == 1
        has_web = deep_data.get("web_status") == "OK"
        has_phone = bool(lead.get("wa_phone_mx"))

        if rating >= 4.0 and reviews >= 20 and has_social and not ads_active:
            score = "high"
        elif (has_social or has_web) and (reviews >= 5 or rating >= 3.5 or ads_active):
            score = "medium"
        elif not has_social and not has_web and not has_phone:
            score = "low"
        else:
            score = "low"
            
        return score

    def run(self):
        logger.info(f"🚀 Starting Deep Enrichment run. Limit: {self.limit}")
        
        if not DB_PATH or not os.path.exists(DB_PATH):
            logger.error(f"Database not found: {DB_PATH}")
            return

        leads = self.get_pending_leads()
        if not leads:
            logger.info("✓ Zero leads found needing deep enrichment.")
            return
            
        logger.info(f"Found {len(leads)} leads for deep enrichment.")
        
        for i, lead in enumerate(leads, 1):
            name = lead["business_name"]
            city = lead["municipio"] or lead["entidad"]
            place_id = lead.get("maps_place_id") or ""
            
            logger.info(f"\n[{i}/{len(leads)}] Deep enriching: {name} ({city})")
            
            deep_updates = {}
            
            # 2a. Maps deep fields
            if place_id:
                maps_data = self.fetch_maps_deep_fields(place_id)
                deep_updates.update(maps_data)
            
            # 2b. Web status
            web_status = self.check_web_status(lead.get("maps_best_url"))
            deep_updates["web_status"] = web_status
            
            # 2c. Ads check
            ads_data = self.check_ads(name, lead.get("fb_url"), lead.get("ig_url"))
            deep_updates.update(ads_data)
            
            # 2d. Followers
            followers_data = self.get_social_followers(lead.get("ig_url"), lead.get("fb_url"))
            deep_updates.update(followers_data)
            
            # 2e. Fallback search query
            # Always construct a query with business_name and location.
            clean_name = name.replace('"', '').strip() if name else ""
            clean_city = city.replace('"', '').strip() if city else ""
            deep_updates["fallback_search_query"] = f'"{clean_name}" {clean_city} site:instagram.com OR site:facebook.com'
            
            # 2f. Automatic score
            score = self.calculate_outreach_score(lead, deep_updates)
            deep_updates["outreach_score"] = score
            deep_updates["outreach_status"] = "pending" # Sets state so it won't be picked again
            
            logger.info(f"   💾 Saving deep data for: {name} (Score: {score})")
            self.update_lead(lead["lead_key"], deep_updates)
            
            time.sleep(1)

        logger.info("🏁 Deep enrichment batch complete.")

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=10, help="Number of leads to deep enrich")
    parser.add_argument("--states", type=str, default="", help="Comma separated list of states")
    args = parser.parse_args()
    
    states_list = [s.strip() for s in args.states.split(",")] if args.states else []
    
    enricher = DeepEnricher(DB_PATH, args.limit, states_list)
    enricher.run()
