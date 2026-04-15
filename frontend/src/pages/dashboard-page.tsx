import { useEffect, useMemo, useRef, useState } from 'react'
import { Panel } from '../components/panel'
import { ScriptControlCard } from '../components/script-control-card'
import { EnrichmentControlCard } from '../components/enrichment-control-card'
import { useDashboardStats } from '../hooks/use-dashboard-stats'
import { useRecentLog } from '../hooks/use-recent-log'
import { useScriptStatus } from '../hooks/use-script-status'
import { Users, Clock, MessageSquare, ShieldAlert } from '../components/icons'

export function DashboardPage() {
  const [timeframe, setTimeframe] = useState<'today' | 'week' | 'month' | 'all'>('today')
  const { data, isPending } = useDashboardStats()
  const { data: logData, isPending: isLogPending, error: logError } = useRecentLog()
  const { data: scriptStatus } = useScriptStatus({ runningIntervalMs: 10_000, idleIntervalMs: 10_000 })

  const [liveLines, setLiveLines] = useState<string[]>([])
  const terminalRef = useRef<HTMLDivElement | null>(null)
  const shouldAutoScrollRef = useRef(true)

  useEffect(() => {
    if (typeof EventSource === 'undefined') return
    const source = new EventSource('/api/log/stream')
    source.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as { line?: string }
        if (payload.line) {
          setLiveLines((current) => [...current.slice(-199), payload.line as string])
        }
      } catch {
        return
      }
    }
    return () => source.close()
  }, [])

  const combinedLines = useMemo(() => {
    const base = logData?.lines ?? []
    return [...base, ...liveLines]
  }, [logData?.lines, liveLines])

  useEffect(() => {
    if (!shouldAutoScrollRef.current || !terminalRef.current) return
    terminalRef.current.scrollTop = terminalRef.current.scrollHeight
  }, [combinedLines])

  function handleTerminalScroll() {
    if (!terminalRef.current) return
    const { scrollHeight, scrollTop, clientHeight } = terminalRef.current
    shouldAutoScrollRef.current = scrollHeight - scrollTop - clientHeight < 48
  }

  const cards = [
    { label: 'Total leads', value: data?.total ?? '—', icon: Users, color: 'text-zinc-400' },
    { label: 'Pending', value: data?.pending ?? '—', icon: Clock, color: 'text-amber-400' },
    { label: 'Contacted', value: data?.contacted ?? '—', icon: MessageSquare, color: 'text-emerald-400' },
    { label: 'Skipped', value: data?.skipped ?? '—', icon: ShieldAlert, color: 'text-zinc-500' },
  ]

  const successRate = useMemo(() => {
    if (!scriptStatus) return '—'
    const total = scriptStatus.contacted_today + scriptStatus.failed_today
    if (total === 0) return '—'
    return `${Math.round((scriptStatus.contacted_today / total) * 100)}%`
  }, [scriptStatus])

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 border-b border-[color:var(--line)] pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[0.68rem] font-bold uppercase tracking-[0.3em] text-[color:var(--accent)]">Overview</p>
          <h2 className="mt-2 font-[var(--font-display)] text-3xl font-semibold tracking-tight text-[color:var(--ink-strong)]">Campaign Metrics</h2>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.02)] p-1 backdrop-blur-sm">
          {(['today', 'week', 'month', 'all'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTimeframe(t)}
              className={[
                'rounded-lg px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.1em] transition-colors',
                timeframe === t
                  ? 'bg-[color:var(--accent)] text-zinc-950'
                  : 'text-[color:var(--ink-soft)] hover:text-[color:var(--ink-strong)]'
              ].join(' ')}
            >
              {t}
            </button>
          ))}
        </div>
      </header>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon
          return (
            <Panel key={card.label} className="group relative overflow-hidden p-5 transition-colors hover:bg-[rgba(255,255,255,0.04)]">
              <div className="absolute right-0 top-0 -mr-4 -mt-4 opacity-[0.03] transition-transform group-hover:scale-110">
                <Icon className="h-32 w-32" />
              </div>
              <div className="relative flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--ink-soft)]">{card.label}</p>
                <Icon className={['h-5 w-5', card.color].join(' ')} />
              </div>
              <p className="relative mt-4 font-[var(--font-display)] text-4xl font-semibold tracking-tight text-[color:var(--ink-strong)]">
                {isPending ? '...' : card.value}
              </p>
            </Panel>
          )
        })}
      </section>

      <ScriptControlCard />

      <EnrichmentControlCard />

      <Panel className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-[color:var(--line)] px-5 py-4">
          <div>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.24em] text-[color:var(--accent)]">Live Log Stream</p>
            <p className="mt-2 text-sm text-[color:var(--ink-soft)]">
              Real-time progression of the outreach script. Success rate:{' '}
              <span className="font-semibold text-[color:var(--ink-strong)]">{successRate}</span>
            </p>
          </div>
          <span className="rounded-full border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-3 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-[color:var(--ink-soft)]">
            {combinedLines.length} lines
          </span>
        </div>

        <div
          ref={terminalRef}
          className="max-h-[28rem] overflow-auto bg-[#101214] px-5 py-4 text-sm text-[#e9ecef]"
          onScroll={handleTerminalScroll}
        >
          {logError ? (
            <p className="text-[color:var(--danger)]">{logError.message}</p>
          ) : isLogPending ? (
            <p className="text-[color:var(--ink-soft)]">Loading recent log lines...</p>
          ) : combinedLines.length ? (
            <ul className="space-y-2 font-mono text-[0.83rem] leading-6">
              {combinedLines.map((line, index) => (
                <li key={`${index}-${line}`} className={getLineToneClass(line)}>
                  {line}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[color:var(--ink-soft)]">No log lines available yet.</p>
          )}
        </div>
      </Panel>
    </div>
  )
}

function getLineToneClass(line: string) {
  if (/✓|contacted/i.test(line)) {
    return 'rounded-xl border border-[color:var(--success)]/20 bg-[color:var(--success)]/10 px-3 py-2 text-[color:var(--success)] shadow-sm'
  }
  if (/✗|failed|error/i.test(line)) {
    return 'rounded-xl border border-[color:var(--danger)]/20 bg-[color:var(--danger)]/10 px-3 py-2 text-[color:var(--danger)] shadow-sm'
  }
  return 'rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.01)] px-3 py-2 text-[color:var(--ink-soft)]'
}
