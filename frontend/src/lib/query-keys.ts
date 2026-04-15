export const queryKeys = {
  stats: ['stats'] as const,
  leads: (params: { search: string; status: string; sort_by?: string; has_web?: string; has_fb?: string; has_ig?: string }) => ['leads', params] as const,
  lead: (leadKey: string) => ['lead', leadKey] as const,
  recentLog: (lineCount: number) => ['log', 'recent', lineCount] as const,
  scriptStatus: ['script-status'] as const,
  copyMetrics: ['copy-metrics'] as const,
  enrichStatus: ['enrich-status'] as const,
  biLocal: ['bi', 'local'] as const,
  biMarket: ['bi', 'market'] as const,
  biMarketRefreshStatus: ['bi', 'market', 'refresh-status'] as const,
  biImportStatus: ['bi', 'import-status'] as const,
  biImportPreview: (params: { cve_entidad: string; actividades: string; min_score: number; wa_ready_only: boolean }) => ['bi', 'import-preview', params] as const,
}
