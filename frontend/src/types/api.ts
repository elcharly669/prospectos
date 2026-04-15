export interface DashboardStats {
  total: number
  pending: number
  contacted: number
  skipped: number
  by_status: Record<string, number>
}

export interface Lead {
  lead_key: string
  business_name: string
  maps_name?: string | null
  wa_phone_mx: string
  municipio?: string | null
  entidad?: string | null
  latitud?: number | null
  longitud?: number | null
  status: string
  score?: number | null
  notes?: string | null
  next_action?: string | null
  outreach_msg?: string | null
  outreach_angle?: string | null
  maps_place_id?: string | null
  maps_best_url?: string | null
  maps_verified?: number | null
  maps_resolved_via?: string | null
  maps_best_score?: number | null
  maps_validated_at?: string | null
  maps_last_error?: string | null
  maps_phone?: string | null
  maps_rating?: number | null
  maps_total_reviews?: number | null
  ig_url?: string | null
  fb_url?: string | null
  updated_at?: string | null

  outreach_score?: string | null
  outreach_notes?: string | null
  outreach_checklist?: string | null
  outreach_canal?: string | null
  outreach_status?: string | null
  outreach_contacted_at?: string | null
  fallback_search_query?: string | null
  ads_active?: number | null
  web_status?: string | null
  maps_photos_count?: number | null
  maps_has_hours?: number | null
  maps_is_open?: string | null
}

export interface OutreachPatch {
  outreach_notes?: string | null
  outreach_checklist?: string | null
  outreach_canal?: string | null
  outreach_status?: string | null
  outreach_contacted_at?: string | null
  ig_url?: string | null
  fb_url?: string | null
  maps_best_url?: string | null
  outreach_angle?: string | null
  maps_verified?: number | null
  maps_place_id?: string | null
  maps_name?: string | null
  maps_rating?: number | null
  maps_total_reviews?: number | null
}

export interface LeadListResponse {
  total: number
  offset: number
  limit: number
  leads: Lead[]
}

export interface LeadPatch {
  status?: string
  notes?: string
  next_action?: string
  outreach_msg?: string
  outreach_angle?: string
}

export interface LogRecentResponse {
  lines: string[]
  count?: number
  warning?: string
}

export interface ScriptStatus {
  running: boolean
  pid: number | null
  queue_ready: number
  contacted_today: number
  failed_today: number
  next_window: string
  config: ScriptConfig
}

export interface ScriptConfig {
  daily_limit: number
  delay_min: number
  delay_max: number
  schedule: [string, string][]
}

export interface ScriptStartRequest {
  limit?: number
}

export interface ScriptStartResponse {
  ok: boolean
  pid: number
}

export interface ScriptStopResponse {
  ok: boolean
}

export interface ScriptConfigResponse {
  ok: boolean
  config: ScriptConfig
}

export interface ScriptSafetyCheck {
  safe: boolean
  time_needed_min: number
  time_remaining_min: number
  suggested_limit: number
  warning: string | null
}

export interface CopyMetricVariant {
  index: number
  label: string
  sent: number
  responses: number
  closed: number
  failed: number
  response_rate: number
  close_rate: number
}

export interface CopyMetricsResponse {
  variants: CopyMetricVariant[]
}

export interface EnrichStatus {
  running: boolean
  pid: number | null
  pending_enrich: number
  enriched_count: number
  enriched_pct: number
  total: number
}

export interface EnrichStateRow {
  entidad: string
  total: number
  enriched: number
  pending: number
  enriched_pct: number
}

export interface EnrichStartRequest {
  limit?: number
  states?: string[]
}

export interface EnrichStartResponse {
  ok: boolean
  pid: number
}

export interface EnrichStopResponse {
  ok: boolean
}

export interface BiLocalResponse {
  funnel: {
    pending: number
    contacted: number
    interested: number
    callback: number
    closed: number
    failed: number
    skip: number
  }
  by_keyword: Array<{
    keyword: string
    count: number
  }>
  by_municipio: Array<{
    municipio: string
    entidad: string
    total: number
    contacted: number
    response_rate: number
  }>
  score_buckets: Array<{
    bucket: string
    count: number
  }>
  by_state: Array<{
    entidad: string
    total_leads: number
    contacted: number
    interested: number
    failed: number
    response_rate: number
  }>
}

export interface BiMarketState {
  cve_entidad: string
  nombre: string
  total_businesses: number
  with_website: number
  without_website: number
  pct_without_web: number
  micro_count: number
  opportunity_score: number
  leads_imported: number
  penetration_pct: number
}

export interface BiMarketResponse {
  last_updated: string | null
  states: BiMarketState[]
}

export interface BiMarketRefreshResponse {
  started: boolean
}

export interface BiMarketRefreshStatus {
  running: boolean
  progress: {
    done: number
    total: number
  }
  last_updated: string | null
}

export interface ImportLeadsRequest {
  cve_entidad: string
  nombre: string
  actividades: string[]
  limit: number
  min_score: number
  wa_ready_only: boolean
}

export interface ImportLeadsStatus {
  running: boolean
  cve_entidad: string | null
  nombre: string | null
  fetched: number
  filtered: number
  imported: number
  skipped_duplicates: number
  skipped_score: number
  done: boolean
}

export interface ImportLeadsPreview {
  estimated_total: number
  estimated_after_filter: number
  already_imported: number
}
