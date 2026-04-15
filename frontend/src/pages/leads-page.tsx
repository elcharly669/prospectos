import { useEffect, useMemo, useState } from 'react'
import { LeadPanel } from '../components/lead-panel'
import { Panel } from '../components/panel'
import { useLeads } from '../hooks/use-leads'
import { usePatchLead } from '../hooks/use-patch-lead'
import { useScriptStatus } from '../hooks/use-script-status'

const statusOptions = [
  { value: 'all', label: 'All statuses' },
  { value: 'pending_monday', label: 'Pending' },
  { value: 'enriched', label: 'Enriched (Maps)' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'interested', label: 'Interested' },
  { value: 'callback', label: 'Callback' },
  { value: 'no_interest', label: 'No interest' },
  { value: 'closed', label: 'Closed' },
  { value: 'failed', label: 'Failed' },
  { value: 'skip', label: 'Skip' },
]

const sortOptions = [
  { value: 'score_desc', label: 'Best Score' },
  { value: 'rating_desc', label: 'Highest Rating' },
  { value: 'reviews_desc', label: 'Most Reviews' },
  { value: 'rating_reviews_desc', label: 'Rating + Reviews' },
]

export function LeadsPage() {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [sortBy, setSortBy] = useState('score_desc')
  const [hasWeb, setHasWeb] = useState('any')
  const [hasFb, setHasFb] = useState('any')
  const [hasIg, setHasIg] = useState('any')
  const [selectedLeadKey, setSelectedLeadKey] = useState<string | null>(null)
  const query = useMemo(() => ({
    search,
    status,
    sort_by: sortBy,
    has_web: hasWeb === 'any' ? undefined : hasWeb,
    has_fb: hasFb === 'any' ? undefined : hasFb,
    has_ig: hasIg === 'any' ? undefined : hasIg,
  }), [search, status, sortBy, hasWeb, hasFb, hasIg])
  const { data, isPending, error, hasNextPage, fetchNextPage, isFetchingNextPage } = useLeads(query)
  const { data: scriptStatus } = useScriptStatus({ runningIntervalMs: 5_000, idleIntervalMs: 15_000 })
  const allLeads = data?.pages.flatMap((page) => page.leads) ?? []
  const totalLeads = data?.pages[0]?.total ?? 0

  return (
    <div className={['grid items-start gap-6', selectedLeadKey ? 'xl:grid-cols-[minmax(0,1fr)_600px]' : ''].join(' ')}>
      <div className="space-y-5 min-w-0">
        <header className="flex flex-col gap-3 border-b border-[color:var(--line)] pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.3em] text-[color:var(--accent)]">Leads</p>
            <h2 className="mt-2 font-[var(--font-display)] text-4xl text-[color:var(--ink-strong)]">Work the next best conversation</h2>
          </div>
          <p className="max-w-xl text-sm leading-6 text-[color:var(--ink-soft)]">
            Search quickly, filter by status, and jump into the one lead that needs your attention next.
          </p>
        </header>

        <Panel className="p-4 sm:p-5">
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex-1 min-w-[200px] space-y-2 text-sm text-[color:var(--ink-soft)]">
              <span className="block text-xs font-semibold uppercase tracking-[0.2em]">Search leads</span>
              <input
                aria-label="Search leads"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Business, phone, municipality"
                className="w-full rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]"
              />
            </label>

            <label className="w-full sm:w-[200px] space-y-2 text-sm text-[color:var(--ink-soft)]">
              <span className="block text-xs font-semibold uppercase tracking-[0.2em]">Status</span>
              <select
                aria-label="Filter by status"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                className="w-full rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]"
              >
                {statusOptions.map((option) => (
                  <option key={option.value} value={option.value} className="bg-zinc-900 text-white">
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="w-full sm:w-[200px] space-y-2 text-sm text-[color:var(--ink-soft)]">
              <span className="block text-xs font-semibold uppercase tracking-[0.2em]">Sort by</span>
              <select
                aria-label="Sort leads"
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value)}
                className="w-full rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]"
              >
                {sortOptions.map((option) => (
                  <option key={option.value} value={option.value} className="bg-zinc-900 text-white">
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="w-full sm:w-[140px] space-y-2 text-sm text-[color:var(--ink-soft)]">
              <span className="block text-xs font-semibold uppercase tracking-[0.2em]">Website</span>
              <select
                aria-label="Filter by Website"
                value={hasWeb}
                onChange={(event) => setHasWeb(event.target.value)}
                className="w-full rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]"
              >
                <option value="any" className="bg-zinc-900 text-white">Any</option>
                <option value="true" className="bg-zinc-900 text-white">Has Web</option>
                <option value="false" className="bg-zinc-900 text-white">No Web</option>
              </select>
            </label>

            <label className="w-full sm:w-[140px] space-y-2 text-sm text-[color:var(--ink-soft)]">
              <span className="block text-xs font-semibold uppercase tracking-[0.2em]">Facebook</span>
              <select
                aria-label="Filter by Facebook"
                value={hasFb}
                onChange={(event) => setHasFb(event.target.value)}
                className="w-full rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]"
              >
                <option value="any" className="bg-zinc-900 text-white">Any</option>
                <option value="true" className="bg-zinc-900 text-white">Has FB</option>
                <option value="false" className="bg-zinc-900 text-white">No FB</option>
              </select>
            </label>

            <label className="w-full sm:w-[140px] space-y-2 text-sm text-[color:var(--ink-soft)]">
              <span className="block text-xs font-semibold uppercase tracking-[0.2em]">Instagram</span>
              <select
                aria-label="Filter by Instagram"
                value={hasIg}
                onChange={(event) => setHasIg(event.target.value)}
                className="w-full rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]"
              >
                <option value="any" className="bg-zinc-900 text-white">Any</option>
                <option value="true" className="bg-zinc-900 text-white">Has IG</option>
                <option value="false" className="bg-zinc-900 text-white">No IG</option>
              </select>
            </label>

            <div className="w-full sm:w-[120px] rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 backdrop-blur-sm">
              <p className="text-xs uppercase tracking-[0.22em] text-[color:var(--ink-soft)]">Visible</p>
              <p className="mt-2 font-[var(--font-display)] text-3xl font-semibold text-[color:var(--ink-strong)]">{totalLeads}</p>
            </div>

            <div className="w-full sm:w-[160px] rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 backdrop-blur-sm relative overflow-hidden group">
              {scriptStatus?.running && (
                <div className="absolute top-0 right-0 -mt-2 -mr-2 w-8 h-8 bg-emerald-500/20 blur-xl rounded-full animate-pulse" />
              )}
              <div className="flex justify-between items-start">
                <p className="text-xs uppercase tracking-[0.22em] text-[color:var(--ink-soft)]">Sender Queue</p>
                <span className={['h-2 w-2 rounded-full mt-1 flex-shrink-0', scriptStatus?.running ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]' : (scriptStatus?.contacted_today ?? 0) > 0 ? 'bg-amber-500' : 'bg-neutral-500'].join(' ')} />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <p className="font-[var(--font-display)] text-3xl font-semibold text-[color:var(--ink-strong)]">{scriptStatus?.queue_ready ?? 0}</p>
                <p className="text-[0.68rem] uppercase tracking-[0.1em] text-[color:var(--ink-soft)]">Ready</p>
              </div>
            </div>
          </div>
        </Panel>

        <Panel className="overflow-hidden">
          {error ? (
            <div className="p-6 text-sm text-[color:var(--danger)]">{error.message}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full border-collapse">
                <thead className="bg-[rgba(255,255,255,0.03)] text-left text-xs uppercase tracking-[0.2em] text-[color:var(--ink-soft)]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Lead</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Next action</th>
                    <th className="px-4 py-3 font-medium">Territory</th>
                  </tr>
                </thead>
                <tbody>
                  {isPending ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-sm text-[color:var(--ink-soft)]">
                        Loading leads...
                      </td>
                    </tr>
                  ) : allLeads.length ? (
                    allLeads.map((lead) => {
                      const isActive = selectedLeadKey === lead.lead_key
                      return (
                        <tr
                          key={lead.lead_key}
                          className={[
                            'border-t text-sm transition cursor-pointer',
                            isActive
                              ? 'border-blue-500/30 bg-blue-500/[0.08] text-blue-50 hover:bg-blue-500/[0.12]'
                              : 'border-[color:var(--line)] text-[color:var(--ink-strong)] hover:bg-[rgba(255,255,255,0.05)]'
                          ].join(' ')}
                          onClick={() => setSelectedLeadKey(lead.lead_key)}
                        >
                          <td className="px-4 py-4">
                            <div className="block rounded-xl text-left">
                              <p className="font-semibold">{lead.business_name}</p>
                              <p className="mt-1 text-xs uppercase tracking-[0.16em] text-[color:var(--ink-soft)]">{lead.wa_phone_mx}</p>
                            </div>
                          </td>
                          <td className="px-4 py-4" onClick={(e) => e.stopPropagation()}>
                            <InlineStatusField leadKey={lead.lead_key} status={lead.status} />
                          </td>
                          <td className="px-4 py-4 text-[color:var(--ink-soft)]">{lead.next_action || 'No next action set'}</td>
                          <td className="px-4 py-4 opacity-80">{[lead.municipio, lead.entidad].filter(Boolean).join(', ') || '—'}</td>
                        </tr>
                      )
                    })
                  ) : (
                    <tr>
                      <td colSpan={4} className="px-4 py-10 text-sm text-[color:var(--ink-soft)]">
                        No leads match the current filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              {hasNextPage && (
                <div className="p-4 border-t border-[color:var(--line)] flex justify-center">
                  <button
                    onClick={() => fetchNextPage()}
                    disabled={isFetchingNextPage}
                    className="px-6 py-2 rounded-xl border border-[color:var(--line)] text-sm font-semibold uppercase tracking-[0.14em] text-[color:var(--ink-soft)] transition hover:border-[color:var(--accent)] hover:text-[color:var(--accent)]"
                  >
                    {isFetchingNextPage ? 'Loading...' : 'Load More'}
                  </button>
                </div>
              )}
            </div>
          )}
        </Panel>
      </div>

      <LeadPanel leadKey={selectedLeadKey} onClose={() => setSelectedLeadKey(null)} />
    </div>
  )
}

function InlineStatusField({ leadKey, status }: { leadKey: string; status: string }) {
  const patchMutation = usePatchLead(leadKey)
  const [value, setValue] = useState(status)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    setValue(status)
  }, [status])

  useEffect(() => {
    if (!saved) return
    const timeout = window.setTimeout(() => setSaved(false), 1200)
    return () => window.clearTimeout(timeout)
  }, [saved])

  async function handleChange(nextValue: string) {
    setValue(nextValue)
    await patchMutation.mutateAsync({ status: nextValue })
    setSaved(true)
  }

  return (
    <div className="flex items-center gap-2">
      <select
        aria-label={`Status for ${leadKey}`}
        className="w-full min-w-40 rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-3 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]"
        disabled={patchMutation.isPending}
        value={value}
        onChange={(event) => void handleChange(event.target.value)}
      >
        {statusOptions.slice(1).map((option) => (
          <option key={option.value} value={option.value} className="bg-zinc-900 text-white">
            {option.value}
          </option>
        ))}
      </select>
      {patchMutation.isPending ? <span className="text-xs text-[color:var(--ink-soft)]">...</span> : null}
      {!patchMutation.isPending && saved ? <span className="text-xs text-emerald-700">✓</span> : null}
    </div>
  )
}
