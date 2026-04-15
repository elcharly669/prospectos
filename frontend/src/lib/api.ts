import type {
  DashboardStats,
  Lead,
  LeadListResponse,
  LeadPatch,
  LogRecentResponse,
  ScriptStartRequest,
  ScriptConfig,
  ScriptConfigResponse,
  ScriptSafetyCheck,
  ScriptStartResponse,
  ScriptStatus,
  ScriptStopResponse,
  CopyMetricsResponse,
  EnrichStatus,
  EnrichStateRow,
  EnrichStartRequest,
  EnrichStartResponse,
  EnrichStopResponse,
  BiLocalResponse,
  BiMarketResponse,
  BiMarketRefreshResponse,
  BiMarketRefreshStatus,
  ImportLeadsPreview,
  ImportLeadsRequest,
  ImportLeadsStatus,
  OutreachPatch,
} from '../types/api'

const API_BASE = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') ?? ''

function buildUrl(path: string) {
  return API_BASE ? `${API_BASE}${path}` : path
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(buildUrl(path), {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  })

  if (!response.ok) {
    let detail = 'Request failed'
    try {
      const body = (await response.json()) as { detail?: string }
      if (body.detail) detail = body.detail
    } catch {
      detail = response.statusText || detail
    }
    throw new Error(detail)
  }

  return (await response.json()) as T
}

export async function fetchStats() {
  return apiFetch<DashboardStats>('/api/stats')
}

export async function fetchLeads(params: { search: string; status: string; sort_by?: string; pageParam?: number; has_web?: string; has_fb?: string; has_ig?: string; cve_entidad?: string; no_angle?: string }) {
  const query = new URLSearchParams()
  if (params.search) query.set('search', params.search)
  if (params.status && params.status !== 'all') query.set('status', params.status)
  if (params.sort_by) query.set('sort_by', params.sort_by)
  if (params.has_web) query.set('has_web', params.has_web)
  if (params.has_fb) query.set('has_fb', params.has_fb)
  if (params.has_ig) query.set('has_ig', params.has_ig)
  if (params.cve_entidad && params.cve_entidad !== 'all') query.set('cve_entidad', params.cve_entidad)
  if (params.no_angle) query.set('no_angle', params.no_angle)
  query.set('limit', '50')
  query.set('offset', String(params.pageParam ?? 0))

  const suffix = query.toString()
  return apiFetch<LeadListResponse>(`/api/leads${suffix ? `?${suffix}` : ''}`)
}

export async function fetchLead(leadKey: string) {
  return apiFetch<Lead>(`/api/leads/${leadKey}`)
}

export async function patchLead(leadKey: string, body: LeadPatch) {
  return apiFetch<{ ok: boolean; updated: string[] }>(`/api/leads/${leadKey}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export async function patchLeadOutreach(leadKey: string, body: OutreachPatch) {
  return apiFetch<{ ok: boolean; updated: string[] }>(`/api/leads/${leadKey}/outreach`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export async function fetchRecentLog(lineCount = 120) {
  return apiFetch<LogRecentResponse>(`/api/log/recent?n=${lineCount}`)
}

export async function fetchScriptStatus() {
  return apiFetch<ScriptStatus>('/api/script/status')
}

export async function startScript(body: ScriptStartRequest) {
  return apiFetch<ScriptStartResponse>('/api/script/start', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function stopScript() {
  return apiFetch<ScriptStopResponse>('/api/script/stop', {
    method: 'POST',
  })
}

export async function updateScriptConfig(body: ScriptConfig) {
  return apiFetch<ScriptConfigResponse>('/api/script/config', {
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export async function fetchScriptSafetyCheck(limit?: number) {
  const suffix = typeof limit === 'number' ? `?limit=${limit}` : ''
  return apiFetch<ScriptSafetyCheck>(`/api/script/safety-check${suffix}`)
}

export async function fetchCopyMetrics() {
  return apiFetch<CopyMetricsResponse>('/api/metrics/copy')
}

export async function fetchEnrichStatus() {
  return apiFetch<EnrichStatus>('/api/enrich/status')
}

export async function startEnrich(body: EnrichStartRequest) {
  return apiFetch<EnrichStartResponse>('/api/enrich/start', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function stopEnrich() {
  return apiFetch<EnrichStopResponse>('/api/enrich/stop', {
    method: 'POST',
  })
}

export async function fetchEnrichStates() {
  return apiFetch<{ states: EnrichStateRow[] }>('/api/enrich/states')
}

export async function fetchRecentLogs(n: number = 100) {
  return apiFetch<{ lines: string[] }>(`/api/log/recent?n=${n}`)
}

export async function fetchRecentEnrichLogs(n: number = 100) {
  return apiFetch<{ lines: string[] }>(`/api/enrich/recent?n=${n}`)
}

export async function fetchBiLocal() {
  return apiFetch<BiLocalResponse>('/api/bi/local')
}

export async function fetchBiMarket() {
  return apiFetch<BiMarketResponse>('/api/bi/market')
}

export async function refreshBiMarket() {
  return apiFetch<BiMarketRefreshResponse>('/api/bi/market/refresh', {
    method: 'POST',
  })
}

export async function fetchBiMarketRefreshStatus() {
  return apiFetch<BiMarketRefreshStatus>('/api/bi/market/refresh/status')
}

export async function startImportLeads(body: ImportLeadsRequest) {
  return apiFetch<{ started: boolean; state: string }>('/api/bi/import-leads', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function fetchImportLeadsStatus() {
  return apiFetch<ImportLeadsStatus>('/api/bi/import-leads/status')
}

export async function fetchImportLeadsPreview(params: {
  cve_entidad: string
  actividades: string[]
  min_score: number
  wa_ready_only: boolean
}) {
  const query = new URLSearchParams()
  query.set('cve_entidad', params.cve_entidad)
  query.set('actividades', params.actividades.join(','))
  query.set('min_score', String(params.min_score))
  query.set('wa_ready_only', String(params.wa_ready_only))
  return apiFetch<ImportLeadsPreview>(`/api/bi/import-leads/preview?${query.toString()}`)
}
