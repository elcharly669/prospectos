import { useState, useEffect, useRef, useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { startEnrich, stopEnrich, fetchRecentEnrichLogs, fetchEnrichStates } from '../lib/api'
import { useEnrichStatus } from '../hooks/use-enrich-status'
import { queryKeys } from '../lib/query-keys'
import { Panel } from './panel'

export function EnrichmentControlCard() {
    const queryClient = useQueryClient()
    const { data, isPending, error } = useEnrichStatus()
    const [showStartDialog, setShowStartDialog] = useState(false)
    const [limit, setLimit] = useState('10')
    const [selectedStates, setSelectedStates] = useState<string[]>([])

    const statesQuery = useQuery({
        queryKey: ['enrich-states'],
        queryFn: fetchEnrichStates,
        staleTime: 60_000,
    })

    const stateMap = useMemo(() => {
        const map = new Map<string, { total: number; enriched: number; pending: number; enriched_pct: number }>()
        for (const row of statesQuery.data?.states ?? []) {
            map.set(row.entidad, row)
        }
        return map
    }, [statesQuery.data])

    // Total pending for selected states (or global if none selected)
    const maxBatchForSelection = useMemo(() => {
        if (selectedStates.length === 0) return data?.pending_enrich ?? 0
        return selectedStates.reduce((sum, s) => sum + (stateMap.get(s)?.pending ?? 0), 0)
    }, [selectedStates, stateMap, data?.pending_enrich])

    const [liveLines, setLiveLines] = useState<string[]>([])
    const terminalRef = useRef<HTMLDivElement | null>(null)
    const shouldAutoScrollRef = useRef(true)

    useEffect(() => {
        async function pollLogs() {
            try {
                const result = await fetchRecentEnrichLogs(200)
                setLiveLines(result.lines)
            } catch {
                return
            }
        }

        pollLogs()
        const interval = setInterval(pollLogs, 1000)

        return () => clearInterval(interval)
    }, [])

    useEffect(() => {
        if (!shouldAutoScrollRef.current || !terminalRef.current) return
        terminalRef.current.scrollTop = terminalRef.current.scrollHeight
    }, [liveLines])

    function handleTerminalScroll() {
        if (!terminalRef.current) return
        const { scrollHeight, scrollTop, clientHeight } = terminalRef.current
        shouldAutoScrollRef.current = scrollHeight - scrollTop - clientHeight < 48
    }

    const startMutation = useMutation({
        mutationFn: (payload: { limit: number; states: string[] }) => startEnrich(payload),
        onSuccess: async () => {
            setShowStartDialog(false)
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: queryKeys.enrichStatus }),
                queryClient.invalidateQueries({ queryKey: ['leads'] }),
            ])
        },
    })

    const stopMutation = useMutation({
        mutationFn: stopEnrich,
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: queryKeys.enrichStatus })
        },
    })

    const limitNum = Number(limit)
    const effectiveLimit = Math.min(limitNum, maxBatchForSelection)
    const submitDisabled = Number.isNaN(limitNum) || limitNum < 1 || limitNum > 500 || maxBatchForSelection === 0

    return (
        <Panel className="p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div>
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.24em] text-[color:var(--accent)]">Enrichment pipeline</p>
                    <h3 className="mt-3 font-[var(--font-display)] text-2xl text-[color:var(--ink-strong)]">Batch Data Extraction</h3>
                    <p className="mt-2 text-sm leading-6 text-[color:var(--ink-soft)]">Deep-enrich pending leads via Google Maps. Will skip previously verified places to save cost.</p>
                </div>

                <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-2 rounded-full border border-[color:var(--line)] px-3 py-1 text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-soft)]">
                        <span className={['h-2.5 w-2.5 rounded-full', data?.running ? 'bg-emerald-500' : 'bg-neutral-400'].join(' ')} />
                        {data?.running ? 'Running' : 'Idle'}
                    </span>
                    <button
                        className="inline-flex rounded-full border border-[color:var(--line)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-soft)] transition hover:border-[color:var(--line-strong)] hover:text-[color:var(--ink-strong)] disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={Boolean(data?.running) || (data?.pending_enrich ?? 0) === 0}
                        onClick={() => setShowStartDialog(true)}
                        type="button"
                    >
                        Start Enrichment
                    </button>
                    <button
                        className="inline-flex rounded-full bg-[color:var(--ink-strong)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--paper)] transition hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={!data?.running}
                        onClick={() => stopMutation.mutate()}
                        type="button"
                    >
                        Stop
                    </button>
                </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Metric label="Pending enrichable" value={isPending ? '...' : data?.pending_enrich ?? '—'} />
                <Metric label="Enriched leads" value={isPending ? '...' : data?.enriched_count ?? '—'} />
                <Metric label="Enriched %" value={isPending ? '...' : data?.enriched_pct != null ? `${data.enriched_pct}%` : '—'} />
                <Metric label="Status" value={isPending ? '...' : data?.running ? 'Extracting via Maps' : 'Awaiting start'} />
            </div>

            {showStartDialog ? (
                <div className="mt-5 rounded-2xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] p-4 shadow-sm backdrop-blur-sm">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                        <label className="block flex-1 space-y-2 text-sm text-[color:var(--ink-soft)]">
                            <span className="block text-xs font-semibold uppercase tracking-[0.2em]">Batch Limit (Max 500)</span>
                            <input
                                aria-label="Batch limit"
                                className="w-full rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]"
                                max="500"
                                min="1"
                                type="number"
                                value={limit}
                                onChange={(event) => setLimit(event.target.value)}
                            />
                        </label>
                    </div>

                    <div className="mt-4 space-y-2">
                        <div className="flex items-center justify-between">
                            <span className="block text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--ink-soft)]">Target States (Optional)</span>
                            <button
                                type="button"
                                onClick={() => setSelectedStates([])}
                                className="text-[0.65rem] font-semibold uppercase tracking-wider text-[color:var(--accent)] hover:opacity-80"
                            >
                                Clear All
                            </button>
                        </div>
                        <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-1 scrollbar-thin scrollbar-thumb-[rgba(255,255,255,0.1)]">
                            {(statesQuery.data?.states ?? []).filter(s => s.pending > 0 || selectedStates.includes(s.entidad)).map(row => {
                                const isSelected = selectedStates.includes(row.entidad)
                                return (
                                    <button
                                        key={row.entidad}
                                        type="button"
                                        onClick={() => setSelectedStates(prev =>
                                            prev.includes(row.entidad) ? prev.filter(s => s !== row.entidad) : [...prev, row.entidad]
                                        )}
                                        className={`flex flex-col items-start rounded-xl px-3 py-2 text-left transition-colors ${isSelected
                                            ? "bg-[color:var(--accent)] text-white"
                                            : "bg-[rgba(255,255,255,0.05)] text-[color:var(--ink-soft)] hover:bg-[rgba(255,255,255,0.1)]"
                                            }`}
                                    >
                                        <span className="text-[0.65rem] font-semibold uppercase tracking-wide">{row.entidad}</span>
                                        <span className={`text-[0.6rem] mt-0.5 ${isSelected ? 'text-white/70' : 'text-[color:var(--ink-soft)] opacity-70'}`}>
                                            {row.enriched}/{row.total} enriched ({row.enriched_pct}%) · {row.pending} pending
                                        </span>
                                    </button>
                                )
                            })}
                        </div>
                        {selectedStates.length > 0 ? (
                            <div className="rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[0.65rem] text-[color:var(--ink-soft)]">
                                <div className="flex items-center justify-between">
                                    <span>Pending in selection</span>
                                    <span className="font-semibold text-[color:var(--ink-strong)]">{maxBatchForSelection}</span>
                                </div>
                                {limitNum > maxBatchForSelection && maxBatchForSelection > 0 && (
                                    <p className="mt-1 text-amber-400">Limit capped to {maxBatchForSelection} (no more pending leads in selection)</p>
                                )}
                                {maxBatchForSelection === 0 && (
                                    <p className="mt-1 text-rose-400">No pending leads in selected states</p>
                                )}
                                <div className="mt-1">
                                    Distributed evenly: ~{Math.max(1, Math.floor(effectiveLimit / selectedStates.length))} per state
                                </div>
                            </div>
                        ) : (
                            <p className="text-[0.65rem] text-[color:var(--ink-soft)] opacity-70">
                                No states selected — enrichment will process all {data?.pending_enrich ?? 0} pending leads country-wide.
                            </p>
                        )}
                    </div>

                    <div className="mt-5 flex flex-wrap justify-end gap-3 border-t border-[rgba(255,255,255,0.05)] pt-4">
                        <button
                            className="inline-flex rounded-full border border-[color:var(--line)] px-4 py-3 text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-soft)] transition hover:border-[color:var(--line-strong)] hover:text-[color:var(--ink-strong)]"
                            onClick={() => setShowStartDialog(false)}
                            type="button"
                        >
                            Cancelar
                        </button>
                        <button
                            className="inline-flex rounded-full bg-[color:var(--ink-strong)] px-4 py-3 text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--paper)] transition hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50"
                            disabled={submitDisabled || startMutation.isPending}
                            onClick={() => startMutation.mutate({ limit: Number(limit), states: selectedStates })}
                            type="button"
                        >
                            Start Scraper
                        </button>
                    </div>
                </div>
            ) : null}

            {error ? <p className="mt-4 text-sm text-[color:var(--danger)]">{error.message}</p> : null}
            {startMutation.error ? <p className="mt-2 text-sm text-[color:var(--danger)]">{startMutation.error.message}</p> : null}
            {stopMutation.error ? <p className="mt-2 text-sm text-[color:var(--danger)]">{stopMutation.error.message}</p> : null}

            <div className="mt-6 overflow-hidden rounded-2xl border border-[color:var(--line)] bg-[#101214]">
                <div className="flex items-center justify-between border-b border-[#25282c] px-5 py-3">
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.24em] text-[color:var(--accent)]">Enrichment Logs</p>
                    <span className="rounded-full border border-[#25282c] bg-[rgba(255,255,255,0.03)] px-3 py-0.5 text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-[color:var(--ink-soft)]">
                        {liveLines.length} lines
                    </span>
                </div>
                <div
                    ref={terminalRef}
                    className="max-h-[16rem] min-h-[8rem] overflow-auto px-5 py-4 text-sm text-[#e9ecef]"
                    onScroll={handleTerminalScroll}
                >
                    {liveLines.length ? (
                        <ul className="space-y-1 font-mono text-[0.8rem] leading-6">
                            {liveLines.map((line, index) => (
                                <li key={`${index}-${line.substring(0, 10)}`} className="text-[color:var(--ink-soft)]">
                                    {line}
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="text-[color:var(--ink-soft)]">No log lines available yet.</p>
                    )}
                </div>
            </div>
        </Panel>
    )
}

function Metric({ label, value }: { label: string; value: number | string }) {
    return (
        <div className="rounded-2xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-4 backdrop-blur-sm transition-colors hover:bg-[rgba(255,255,255,0.06)]">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--ink-soft)]">{label}</p>
            <p className="mt-3 font-[var(--font-display)] text-3xl font-semibold tracking-tight text-[color:var(--ink-strong)]">{value}</p>
        </div>
    )
}
