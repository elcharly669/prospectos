import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchBiLocal, fetchBiMarket, fetchBiMarketRefreshStatus, fetchImportLeadsStatus, refreshBiMarket } from '../lib/api'
import { ImportPanel } from '../components/import-drawer'
import { queryKeys } from '../lib/query-keys'
import { Panel } from '../components/panel'
import { useEnrichStatus } from '../hooks/use-enrich-status'
import type { BiMarketState } from '../types/api'

type MarketSortKey = 'opportunity_score' | 'nombre' | 'total_businesses' | 'without_website' | 'leads_imported' | 'penetration_pct'

export function BiPage() {
  const queryClient = useQueryClient()
  const [marketSort, setMarketSort] = useState<{ key: MarketSortKey; direction: 'asc' | 'desc' }>({
    key: 'opportunity_score',
    direction: 'desc',
  })
  const [expandedState, setExpandedState] = useState<string | null>(null)
  const [importDrawerState, setImportDrawerState] = useState<BiMarketState | null>(null)
  const previousRunningRef = useRef(false)
  const previousImportRunningRef = useRef(false)

  const localQuery = useQuery({
    queryKey: queryKeys.biLocal,
    queryFn: fetchBiLocal,
  })

  const { data: enrichStatus } = useEnrichStatus()

  const marketQuery = useQuery({
    queryKey: queryKeys.biMarket,
    queryFn: fetchBiMarket,
  })

  const refreshStatusQuery = useQuery({
    queryKey: queryKeys.biMarketRefreshStatus,
    queryFn: fetchBiMarketRefreshStatus,
    refetchInterval: (query) => (query.state.data?.running ? 5_000 : 30_000),
  })

  const importStatusQuery = useQuery({
    queryKey: queryKeys.biImportStatus,
    queryFn: fetchImportLeadsStatus,
    refetchInterval: (query) => (query.state.data?.running ? 2_000 : 15_000),
  })

  const refreshMutation = useMutation({
    mutationFn: refreshBiMarket,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.biMarketRefreshStatus })
    },
  })

  useEffect(() => {
    const running = Boolean(refreshStatusQuery.data?.running)
    if (previousRunningRef.current && !running) {
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.biMarket }),
        queryClient.invalidateQueries({ queryKey: queryKeys.biMarketRefreshStatus }),
      ])
    }
    previousRunningRef.current = running
  }, [queryClient, refreshStatusQuery.data?.running])

  useEffect(() => {
    const running = Boolean(importStatusQuery.data?.running)
    if (previousImportRunningRef.current && !running) {
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.biMarket }),
        queryClient.invalidateQueries({ queryKey: queryKeys.biLocal }),
        queryClient.invalidateQueries({ queryKey: queryKeys.stats }),
        queryClient.invalidateQueries({ queryKey: queryKeys.biImportStatus }),
      ])
    }
    previousImportRunningRef.current = running
  }, [importStatusQuery.data?.running, queryClient])

  const funnelTotal = useMemo(() => {
    const funnel = localQuery.data?.funnel
    if (!funnel) return 0
    return Object.values(funnel).reduce((sum, value) => sum + value, 0)
  }, [localQuery.data?.funnel])

  const maxBucketCount = useMemo(() => {
    const buckets = localQuery.data?.score_buckets ?? []
    return buckets.reduce((max, bucket) => Math.max(max, bucket.count), 0)
  }, [localQuery.data?.score_buckets])

  const municipios = useMemo(() => {
    return [...(localQuery.data?.by_municipio ?? [])].sort((a, b) => b.response_rate - a.response_rate)
  }, [localQuery.data?.by_municipio])

  const sortedStates = useMemo(() => {
    const states = [...(marketQuery.data?.states ?? [])]
    states.sort((left, right) => {
      const leftValue = left[marketSort.key]
      const rightValue = right[marketSort.key]
      if (typeof leftValue === 'string' && typeof rightValue === 'string') {
        return marketSort.direction === 'asc' ? leftValue.localeCompare(rightValue) : rightValue.localeCompare(leftValue)
      }
      const leftNumber = Number(leftValue)
      const rightNumber = Number(rightValue)
      return marketSort.direction === 'asc' ? leftNumber - rightNumber : rightNumber - leftNumber
    })
    return states
  }, [marketQuery.data?.states, marketSort])

  const topOpportunityStates = useMemo(() => {
    return new Set(
      [...(marketQuery.data?.states ?? [])]
        .sort((a, b) => b.opportunity_score - a.opportunity_score)
        .slice(0, 3)
        .map((state) => state.cve_entidad),
    )
  }, [marketQuery.data?.states])

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 border-b border-[color:var(--line)] pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.3em] text-[color:var(--accent)]">BI</p>
          <h2 className="mt-2 font-[var(--font-display)] text-4xl text-[color:var(--ink-strong)]">Pipeline and market intelligence</h2>
        </div>
        <p className="max-w-2xl text-sm leading-6 text-[color:var(--ink-soft)]">
          Compare the local outreach funnel against national whitespace, monitor refresh progress, and surface where imported coverage still trails the market.
        </p>
      </header>

      <section className="space-y-4">
        <div>
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.24em] text-[color:var(--accent)]">Local pipeline</p>
          <h3 className="mt-2 font-[var(--font-display)] text-2xl text-[color:var(--ink-strong)]">Live DB funnel</h3>
        </div>

        <Panel className="p-5">
          {localQuery.isPending ? (
            <p className="text-sm text-[color:var(--ink-soft)]">Loading local BI...</p>
          ) : localQuery.error ? (
            <p className="text-sm text-[color:var(--danger)]">{localQuery.error.message}</p>
          ) : (
            <>
              <div className="overflow-hidden rounded-2xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)]">
                <div className="flex min-h-16 w-full overflow-hidden">
                  {[
                    ['pending', 'Pending', 'bg-zinc-500/70'],
                    ['contacted', 'Contacted', 'bg-sky-500/80'],
                    ['interested', 'Interested', 'bg-emerald-500/80'],
                    ['callback', 'Callback', 'bg-amber-500/80'],
                    ['closed', 'Closed', 'bg-emerald-700/90'],
                    ['failed', 'Failed', 'bg-rose-500/80'],
                    ['skip', 'Skip', 'bg-zinc-700/70'],
                  ].map(([key, label, tone]) => {
                    const count = localQuery.data?.funnel[key as keyof typeof localQuery.data.funnel] ?? 0
                    const width = funnelTotal ? `${Math.max((count / funnelTotal) * 100, count > 0 ? 4 : 0)}%` : '0%'
                    return (
                      <div key={key} className={[tone, 'flex min-w-0 items-center justify-center px-3 py-3 text-center text-xs font-semibold uppercase tracking-[0.14em] text-white'].join(' ')} style={{ width }} title={`${label}: ${count} (${formatPercent(funnelTotal ? count / funnelTotal : 0)})`}>
                        <span className="truncate">{label} {count}</span>
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="mt-4 flex items-center gap-4 rounded-2xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-5 py-3">
                <div className="flex-1">
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-[color:var(--ink-soft)]">Enriched (Maps verified)</p>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[rgba(255,255,255,0.07)]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400 transition-all"
                      style={{ width: `${enrichStatus?.enriched_pct ?? 0}%` }}
                    />
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-[var(--font-display)] text-2xl font-semibold text-[color:var(--ink-strong)]">
                    {enrichStatus?.enriched_pct != null ? `${enrichStatus.enriched_pct}%` : '—'}
                  </p>
                  <p className="text-[0.68rem] text-[color:var(--ink-soft)]">
                    {enrichStatus?.enriched_count ?? '—'} / {enrichStatus?.total ?? '—'}
                  </p>
                </div>
              </div>

              <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
                <div>
                  <div className="flex items-end gap-3">
                    {(localQuery.data?.score_buckets ?? []).map((bucket) => (
                      <div key={bucket.bucket} className="flex flex-1 flex-col items-center gap-3">
                        <div
                          className="w-full rounded-t-xl bg-gradient-to-t from-[color:var(--accent)] to-[color:var(--signal)] opacity-90"
                          style={{ height: `${maxBucketCount ? Math.max((bucket.count / maxBucketCount) * 220, bucket.count > 0 ? 12 : 4) : 4}px` }}
                          title={`${bucket.bucket}: ${bucket.count}`}
                        />
                        <div className="text-center text-xs uppercase tracking-[0.14em] text-[color:var(--ink-soft)]">
                          <div>{bucket.bucket}</div>
                          <div className="mt-1 text-[color:var(--ink-strong)]">{bucket.count}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--ink-soft)]">Keyword breakdown</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(localQuery.data?.by_keyword ?? []).map((item) => (
                      <span key={item.keyword} className="inline-flex items-center gap-2 rounded-full border border-[color:var(--line)] bg-[rgba(255,255,255,0.04)] px-3 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[color:var(--ink-strong)]">
                        <span>{item.keyword}</span>
                        <span className="text-[color:var(--ink-soft)]">{item.count}</span>
                      </span>
                    ))}
                  </div>

                  <div className="mt-5 rounded-2xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--ink-soft)]">State responses</p>
                    <div className="mt-3 space-y-2 text-sm text-[color:var(--ink-soft)]">
                      {(localQuery.data?.by_state ?? []).slice(0, 6).map((state) => (
                        <div key={state.entidad} className="flex items-center justify-between gap-3 rounded-xl border border-[color:var(--line)] px-3 py-2">
                          <span>{state.entidad}</span>
                          <span className="text-[color:var(--ink-strong)]">{formatPercent(state.response_rate)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </Panel>

        <Panel className="overflow-hidden">
          <div className="border-b border-[color:var(--line)] px-5 py-4">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.24em] text-[color:var(--accent)]">Top municipios</p>
          </div>
          <div className="overflow-x-auto px-5 py-4">
            <table className="min-w-full border-collapse text-sm">
              <thead className="text-left text-xs uppercase tracking-[0.2em] text-[color:var(--ink-soft)]">
                <tr>
                  <th className="pb-3 pr-4 font-medium">Municipio</th>
                  <th className="pb-3 pr-4 font-medium">Total leads</th>
                  <th className="pb-3 pr-4 font-medium">Contacted</th>
                  <th className="pb-3 font-medium">Response rate</th>
                </tr>
              </thead>
              <tbody>
                {municipios.map((row) => (
                  <tr key={`${row.entidad}-${row.municipio}`} className="border-t border-[color:var(--line)] text-[color:var(--ink-strong)]">
                    <td className="py-3 pr-4">{row.municipio}, {row.entidad}</td>
                    <td className="py-3 pr-4">{row.total}</td>
                    <td className="py-3 pr-4">{row.contacted}</td>
                    <td className="py-3">{formatPercent(row.response_rate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </section>

      <ImportPanel
        key={importDrawerState?.cve_entidad ?? 'closed'}
        importStatus={importStatusQuery.data}
        onClose={() => setImportDrawerState(null)}
        onImported={async () => {
          await queryClient.invalidateQueries({ queryKey: queryKeys.biImportStatus })
        }}
        state={importDrawerState}
      />

      <section className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.24em] text-[color:var(--accent)]">National market intelligence</p>
            <h3 className="mt-2 font-[var(--font-display)] text-2xl text-[color:var(--ink-strong)]">Whitespace by state</h3>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm text-[color:var(--ink-soft)]">
            <span>Last updated: {marketQuery.data?.last_updated ? formatDateTime(marketQuery.data.last_updated) : 'Never'}</span>
            {refreshStatusQuery.data?.running ? <span>Fetching... {refreshStatusQuery.data.progress.done}/{refreshStatusQuery.data.progress.total} states</span> : null}
            <button
              className="inline-flex rounded-full border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-strong)] transition hover:border-[color:var(--accent)] hover:text-[color:var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
              disabled={Boolean(refreshStatusQuery.data?.running) || refreshMutation.isPending}
              onClick={() => refreshMutation.mutate()}
              type="button"
            >
              Refresh data
            </button>
          </div>
        </div>

        <Panel className="overflow-hidden">
          {marketQuery.isPending ? (
            <div className="p-5 text-sm text-[color:var(--ink-soft)]">Loading market intelligence...</div>
          ) : marketQuery.error ? (
            <div className="p-5 text-sm text-[color:var(--danger)]">{marketQuery.error.message}</div>
          ) : (
            <div className="overflow-x-auto px-5 py-4">
              <table className="min-w-full border-collapse text-sm">
                <thead className="text-left text-xs uppercase tracking-[0.2em] text-[color:var(--ink-soft)]">
                  <tr>
                    {[
                      ['nombre', 'Estado'],
                      ['total_businesses', 'Total negocios'],
                      ['without_website', 'Sin web'],
                      ['leads_imported', 'Leads importados'],
                      ['penetration_pct', 'Penetracion %'],
                      ['opportunity_score', 'Oportunidad score'],
                    ].map(([key, label]) => (
                      <th key={key} className="pb-3 pr-4 font-medium">
                        <button
                          className="inline-flex items-center gap-2"
                          onClick={() => setMarketSort((current) => ({
                            key: key as MarketSortKey,
                            direction: current.key === key && current.direction === 'desc' ? 'asc' : 'desc',
                          }))}
                          type="button"
                        >
                          <span>{label}</span>
                          {marketSort.key === key ? <span>{marketSort.direction === 'desc' ? '↓' : '↑'}</span> : null}
                        </button>
                      </th>
                    ))}
                    <th className="pb-3 font-medium">Importar</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedStates.map((state) => (
                    <MarketStateRow
                      key={state.cve_entidad}
                      expanded={expandedState === state.cve_entidad}
                      importStatus={importStatusQuery.data}
                      isTopOpportunity={topOpportunityStates.has(state.cve_entidad)}
                      onImport={() => setImportDrawerState(state)}
                      onToggle={() => setExpandedState((current) => (current === state.cve_entidad ? null : state.cve_entidad))}
                      state={state}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        {refreshMutation.error ? <p className="text-sm text-[color:var(--danger)]">{refreshMutation.error.message}</p> : null}
      </section>
    </div>
  )
}

function MarketStateRow(props: {
  expanded: boolean
  importStatus?: { running: boolean; cve_entidad: string | null }
  isTopOpportunity: boolean
  onImport: () => void
  onToggle: () => void
  state: BiMarketState
}) {
  const { state, expanded, onToggle, isTopOpportunity, onImport, importStatus } = props

  const rowClassName = [
    'border-t border-[color:var(--line)] text-[color:var(--ink-strong)] transition',
    isTopOpportunity ? 'border-l-4 border-l-emerald-500' : '',
    state.penetration_pct > 5 ? 'bg-white/5' : '',
    state.leads_imported === 0 ? 'bg-amber-500/5' : '',
  ].join(' ')

  return (
    <>
      <tr className={rowClassName} onClick={onToggle}>
        <td className="py-3 pr-4 font-medium">{state.nombre}</td>
        <td className="py-3 pr-4">{formatNumber(state.total_businesses)}</td>
        <td className="py-3 pr-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span>{formatNumber(state.without_website)}</span>
              <span className="text-[color:var(--ink-soft)]">{formatPercent(state.pct_without_web / 100)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/6">
              <div className="h-full rounded-full bg-amber-400/80" style={{ width: `${Math.min(state.pct_without_web, 100)}%` }} />
            </div>
          </div>
        </td>
        <td className="py-3 pr-4">
          <div className="flex items-center gap-2">
            <span>{formatNumber(state.leads_imported)}</span>
            {state.leads_imported === 0 ? <span className="rounded-full bg-amber-500/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-300">Sin datos</span> : null}
          </div>
        </td>
        <td className="py-3 pr-4">{formatPercent(state.penetration_pct / 100)}</td>
        <td className="py-3">
          <div className="space-y-2">
            <div>{formatNumber(state.opportunity_score)}</div>
            <div className="h-2 overflow-hidden rounded-full bg-white/6">
              <div className="h-full rounded-full bg-emerald-500/80" style={{ width: `${Math.min(state.pct_without_web, 100)}%` }} />
            </div>
          </div>
        </td>
        <td className="py-3 pl-4" onClick={(event) => event.stopPropagation()}>
          <button
            className="rounded-full border border-[color:var(--line)] px-3 py-2 text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-strong)] transition hover:border-[color:var(--accent)] hover:text-[color:var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={Boolean(importStatus?.running && importStatus.cve_entidad !== state.cve_entidad)}
            onClick={onImport}
            type="button"
          >
            {importStatus?.running && importStatus.cve_entidad === state.cve_entidad
              ? 'Importando...'
              : state.leads_imported > 0
                ? '+ mas leads'
                : 'Import leads'}
          </button>
        </td>
      </tr>
      {expanded ? (
        <tr className="border-t border-[color:var(--line)] bg-white/3 text-sm text-[color:var(--ink-soft)]">
          <td className="px-4 py-4" colSpan={7}>
            <div className="grid gap-3 md:grid-cols-3">
              <InlineStat label="Micro negocios" value={formatNumber(state.micro_count)} />
              <InlineStat label="Con sitio web" value={formatNumber(state.with_website)} />
              <InlineStat label="Penetracion" value={formatPercent(state.penetration_pct / 100)} />
            </div>
          </td>
        </tr>
      ) : null}
    </>
  )
}

function InlineStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3">
      <p className="text-xs uppercase tracking-[0.2em] text-[color:var(--ink-soft)]">{label}</p>
      <p className="mt-2 font-semibold text-[color:var(--ink-strong)]">{value}</p>
    </div>
  )
}

function formatPercent(value: number) {
  return `${(value * 100).toFixed(value * 100 >= 10 ? 1 : 2)}%`
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('en-US').format(value)
}

function formatDateTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-US')
}
