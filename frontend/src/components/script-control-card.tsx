import { useMemo, useState, useRef, useEffect } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchScriptSafetyCheck, startScript, stopScript, updateScriptConfig, fetchRecentLogs } from '../lib/api'
import { useScriptStatus } from '../hooks/use-script-status'
import { queryKeys } from '../lib/query-keys'
import { Panel } from './panel'
import type { ScriptConfig, ScriptSafetyCheck } from '../types/api'

export function ScriptControlCard() {
  const queryClient = useQueryClient()
  const { data, isPending, error } = useScriptStatus()
  const [showStartDialog, setShowStartDialog] = useState(false)
  const [showConfig, setShowConfig] = useState(false)
  const [limit, setLimit] = useState('10')
  const [safetyCheck, setSafetyCheck] = useState<ScriptSafetyCheck | null>(null)

  // Local state for auto-batching UI
  const [batchSettings, setBatchSettings] = useState({
    enabled: true,
    startTime: '09:00',
    endTime: '18:00',
    batches: 2,
  })

  const [configForm, setConfigForm] = useState<ScriptConfig>({
    daily_limit: 10,
    delay_min: 60,
    delay_max: 180,
    schedule: [['09:00', '18:00']],
  })

  const [liveLines, setLiveLines] = useState<string[]>([])
  const terminalRef = useRef<HTMLDivElement | null>(null)
  const shouldAutoScrollRef = useRef(true)

  const startMutation = useMutation({
    mutationFn: (nextLimit: number) => startScript({ limit: nextLimit }),
    onSuccess: async () => {
      setShowStartDialog(false)
      setSafetyCheck(null)
      await invalidateScriptViews(queryClient)
    },
  })

  const stopMutation = useMutation({
    mutationFn: stopScript,
    onSuccess: async () => {
      await invalidateScriptViews(queryClient)
    },
  })

  const configMutation = useMutation({
    mutationFn: (nextConfig: ScriptConfig) => updateScriptConfig(nextConfig),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.scriptStatus }),
        queryClient.invalidateQueries({ queryKey: queryKeys.stats }),
      ])
    },
  })

  const submitDisabled = useMemo(() => {
    const numericLimit = Number(limit)
    return Number.isNaN(numericLimit) || numericLimit < 1 || numericLimit > 200
  }, [limit])

  const configDisabled = Boolean(data?.running)
  const configDisabledTitle = configDisabled ? 'Stop script first' : undefined

  async function openStartDialog() {
    const contactedToday = data?.contacted_today ?? 0
    const dailyLimit = data?.config.daily_limit ?? Number(limit)
    const remainingLimit = Math.max(1, dailyLimit - contactedToday)

    if (Number.isNaN(remainingLimit) || remainingLimit < 1 || remainingLimit > 200) return
    setLimit(String(remainingLimit))
    const nextSafetyCheck = await fetchScriptSafetyCheck(remainingLimit)
    setSafetyCheck(nextSafetyCheck)
    setShowStartDialog(true)
  }

  async function refreshSafetyCheck() {
    if (submitDisabled) return
    setSafetyCheck(await fetchScriptSafetyCheck(Number(limit)))
  }

  async function continueWithLimit(nextLimit: number) {
    await startMutation.mutateAsync(nextLimit)
  }

  async function saveConfig() {
    await configMutation.mutateAsync(batchSettings.enabled ? { ...configForm, schedule: autoSchedule } : configForm)
  }

  function toggleConfig() {
    if (!showConfig && data) {
      setConfigForm(data.config)
      // Attempt to infer batch settings from existing schedule if possible, otherwise keep defaults
      if (data.config.schedule.length > 0) {
        setBatchSettings(prev => ({
          ...prev,
          startTime: data.config.schedule[0][0] || '09:00',
          endTime: data.config.schedule[data.config.schedule.length - 1][1] || '18:00',
          batches: data.config.schedule.length,
          enabled: true
        }))
      }
    }
    setShowConfig((value) => !value)
  }

  const autoSchedule = batchSettings.enabled ? buildAutoSchedule(batchSettings) : configForm.schedule

  function updateWindow(index: number, part: 0 | 1, value: string) {
    setConfigForm((current) => {
      const schedule = current.schedule.map((window, windowIndex) => {
        if (windowIndex !== index) return window
        return part === 0 ? [value, window[1]] : [window[0], value]
      }) as [string, string][]

      return { ...current, schedule }
    })
  }

  function addWindow() {
    setConfigForm((current) => {
      if (current.schedule.length >= 3) return current
      return { ...current, schedule: [...current.schedule, ['09:00', '17:00']] }
    })
  }

  const schedulePreviewDetails = useMemo(() => {
    if (!autoSchedule.length) {
      return { windows: [], totalCapacity: 0, hasBottleneck: false, leftoverTarget: 0 }
    }

    const avgDelaySec = (configForm.delay_min + configForm.delay_max) / 2
    const avgDelayMin = avgDelaySec / 60

    const now = new Date()
    const currentTotal = now.getHours() * 60 + now.getMinutes()

    const contactedToday = data?.contacted_today || 0
    const remainingTarget = Math.max(0, configForm.daily_limit - contactedToday)

    let accumulatedTarget = remainingTarget
    let totalCapacity = 0

    const windows = autoSchedule.map((window, i) => {
      const [startH, startM] = window[0].split(':').map(Number)
      const [endH, endM] = window[1].split(':').map(Number)

      const startTotal = startH * 60 + (startM || 0)
      let endTotal = endH * 60 + (endM || 0)
      if (endTotal <= startTotal) endTotal += 24 * 60

      const isPast = endTotal <= currentTotal
      const isCurrent = startTotal <= currentTotal && currentTotal < endTotal

      let remainingDurationMin = endTotal - startTotal
      if (isCurrent) {
        remainingDurationMin = endTotal - currentTotal
      }
      if (isPast) remainingDurationMin = 0

      const maxCapacity = Math.floor(remainingDurationMin / avgDelayMin)
      totalCapacity += maxCapacity

      const estimated = Math.min(accumulatedTarget, maxCapacity)
      accumulatedTarget -= estimated

      return {
        index: i + 1,
        time: `${window[0]} - ${window[1]} `,
        isPast,
        isCurrent,
        remainingDurationMin,
        maxCapacity,
        estimated,
      }
    })

    return {
      windows,
      totalCapacity,
      hasBottleneck: accumulatedTarget > 0,
      leftoverTarget: accumulatedTarget
    }
  }, [autoSchedule, configForm.daily_limit, configForm.delay_min, configForm.delay_max, data])

  function autoAdjustLimit() {
    const contactedToday = data?.contacted_today || 0
    const safeRemainingLimit = schedulePreviewDetails.totalCapacity
    const newLimit = contactedToday + safeRemainingLimit

    setConfigForm(current => ({
      ...current,
      daily_limit: Math.max(1, Math.min(current.daily_limit, newLimit))
    }))
  }

  function removeWindow(index: number) {
    setConfigForm((current) => {
      if (current.schedule.length === 1) return current
      return { ...current, schedule: current.schedule.filter((_, windowIndex) => windowIndex !== index) as [string, string][] }
    })
  }

  useEffect(() => {
    async function pollLogs() {
      try {
        const result = await fetchRecentLogs(200)
        setLiveLines(result.lines)
      } catch {
        return
      }
    }

    if (showConfig) return // optional: don't poll if config is open

    pollLogs()
    const interval = setInterval(pollLogs, 1000)

    return () => clearInterval(interval)
  }, [showConfig])

  useEffect(() => {
    if (shouldAutoScrollRef.current && terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight
    }
  }, [liveLines])

  return (
    <Panel className="p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.24em] text-[color:var(--accent)]">Script control</p>
          <h3 className="mt-3 font-[var(--font-display)] text-2xl text-[color:var(--ink-strong)]">Queue and sender controls</h3>
          <p className="mt-2 text-sm leading-6 text-[color:var(--ink-soft)]">Run the sender against the ready queue, adjust pacing, and validate whether the current window can absorb the session safely.</p>
        </div>

        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-2 rounded-full border border-[color:var(--line)] px-3 py-1 text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-soft)]">
            <span className={['h-2.5 w-2.5 rounded-full', data?.running ? 'bg-emerald-500' : (data?.contacted_today ?? 0) > 0 ? 'bg-amber-500' : 'bg-neutral-400'].join(' ')} />
            {data?.running ? 'Running' : (data?.contacted_today ?? 0) > 0 ? 'Paused' : 'Idle'}
          </span>
          <button
            className="inline-flex rounded-full border border-[color:var(--line)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-soft)] transition hover:border-[color:var(--line-strong)] hover:text-[color:var(--ink-strong)] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={Boolean(data?.running) || !data?.queue_ready}
            onClick={openStartDialog}
            type="button"
          >
            {(data?.contacted_today ?? 0) > 0 ? 'Resume' : 'Start'}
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

      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Queue ready" value={isPending ? '...' : data?.queue_ready ?? '—'} />
        <Metric label="Contacted today" value={isPending ? '...' : data?.contacted_today ?? '—'} />
        <Metric label="Failed today" value={isPending ? '...' : data?.failed_today ?? '—'} />
        <Metric label="Next window" value={isPending ? '...' : data?.next_window ?? '—'} />
      </div>

      {showStartDialog ? (
        <div className="mt-5 rounded-2xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] p-4 shadow-sm backdrop-blur-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <label className="block flex-1 space-y-2 text-sm text-[color:var(--ink-soft)]">
              <span className="block text-xs font-semibold uppercase tracking-[0.2em]">Limit</span>
              <input
                aria-label="Start limit"
                className="w-full rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]"
                max="200"
                min="1"
                type="number"
                value={limit}
                onChange={(event) => setLimit(event.target.value)}
              />
            </label>

            <div className="flex flex-wrap gap-3">
              <button
                className="inline-flex rounded-full border border-[color:var(--line)] px-4 py-3 text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-soft)] transition hover:border-[color:var(--line-strong)] hover:text-[color:var(--ink-strong)]"
                onClick={refreshSafetyCheck}
                type="button"
              >
                Revisar seguridad
              </button>
              <button
                className="inline-flex rounded-full border border-[color:var(--line)] px-4 py-3 text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-soft)] transition hover:border-[color:var(--line-strong)] hover:text-[color:var(--ink-strong)]"
                onClick={() => {
                  setShowStartDialog(false)
                  setSafetyCheck(null)
                }}
                type="button"
              >
                Cancelar
              </button>
            </div>
          </div>

          {safetyCheck?.warning ? (
            <div className="mt-4 rounded-2xl border border-amber-600/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-900">
              <p>{safetyCheck.warning}</p>
              <div className="mt-3 flex flex-wrap gap-3">
                <button
                  className="inline-flex rounded-full border border-amber-700/30 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-amber-900 transition hover:bg-amber-500/10"
                  disabled={startMutation.isPending || safetyCheck.suggested_limit < 1}
                  onClick={() => continueWithLimit(safetyCheck.suggested_limit)}
                  type="button"
                >
                  Usar sugerido ({safetyCheck.suggested_limit})
                </button>
                <button
                  className="inline-flex rounded-full bg-[color:var(--ink-strong)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--paper)] transition hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={submitDisabled || startMutation.isPending}
                  onClick={() => continueWithLimit(Number(limit))}
                  type="button"
                >
                  Continuar con {limit} de todas formas
                </button>
              </div>
            </div>
          ) : null}

          {safetyCheck && !safetyCheck.warning ? (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-emerald-700/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-900">
              <p>
                Seguridad validada: necesitas {safetyCheck.time_needed_min} min y hay {safetyCheck.time_remaining_min} min disponibles.
              </p>
              <button
                className="inline-flex rounded-full bg-[color:var(--ink-strong)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--paper)] transition hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={submitDisabled || startMutation.isPending}
                onClick={() => continueWithLimit(Number(limit))}
                type="button"
              >
                Confirmar inicio
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="mt-5 border-t border-[color:var(--line)] pt-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--accent)]">Config</p>
            <p className="mt-2 text-sm text-[color:var(--ink-soft)]">Daily limit, pacing, and up to three active windows.</p>
          </div>
          <button
            className="inline-flex rounded-full border border-[color:var(--line)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-soft)] transition hover:border-[color:var(--line-strong)] hover:text-[color:var(--ink-strong)]"
            onClick={toggleConfig}
            type="button"
          >
            {showConfig ? 'Hide config' : 'Show config'}
          </button>
        </div>

        {showConfig ? (
          <div className="mt-4 space-y-4 rounded-2xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] p-4 shadow-sm backdrop-blur-sm">
            <div className="grid gap-4 md:grid-cols-3">
              <LabeledNumber
                disabled={configDisabled}
                label="Daily limit"
                title={configDisabledTitle}
                value={configForm.daily_limit}
                onChange={(value) => setConfigForm((current) => ({ ...current, daily_limit: value }))}
              />
              <LabeledNumber
                disabled={configDisabled}
                label="Delay min"
                title={configDisabledTitle}
                value={configForm.delay_min}
                onChange={(value) => setConfigForm((current) => ({ ...current, delay_min: value }))}
              />
              <LabeledNumber
                disabled={configDisabled}
                label="Delay max"
                title={configDisabledTitle}
                value={configForm.delay_max}
                onChange={(value) => setConfigForm((current) => ({ ...current, delay_max: value }))}
              />
            </div>

            <div className="space-y-4 pt-2">
              <div className="flex items-center justify-between border-b border-[color:var(--line)] pb-2 gap-3">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--ink-soft)]">Auto-Batched Windows</p>
                <button
                  type="button"
                  onClick={() => setBatchSettings(s => ({ ...s, enabled: !s.enabled }))}
                  className="text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-[color:var(--accent)] hover:text-[color:var(--accent-strong)] transition-colors"
                >
                  {batchSettings.enabled ? 'Switch to manual' : 'Switch to auto'}
                </button>
              </div>

              {batchSettings.enabled ? (
                <div className="grid gap-4 sm:grid-cols-3">
                  <LabeledTime
                    disabled={configDisabled}
                    label="Operating Start"
                    title={configDisabledTitle}
                    value={batchSettings.startTime}
                    onChange={(value) => setBatchSettings(s => ({ ...s, startTime: value }))}
                  />
                  <LabeledTime
                    disabled={configDisabled}
                    label="Operating End"
                    title={configDisabledTitle}
                    value={batchSettings.endTime}
                    onChange={(value) => setBatchSettings(s => ({ ...s, endTime: value }))}
                  />
                  <LabeledNumber
                    disabled={configDisabled}
                    label="Number of Batches"
                    title={configDisabledTitle}
                    value={batchSettings.batches}
                    onChange={(nextValue) => {
                      const clamped = Math.max(1, Math.min(6, nextValue))
                      setBatchSettings(s => ({ ...s, batches: clamped }))
                    }}
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  {configForm.schedule.map((window, index) => (
                    <div key={`${index} -${window[0]} -${window[1]} `} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
                      <LabeledTime
                        disabled={configDisabled}
                        label={`Window ${index + 1} start`}
                        title={configDisabledTitle}
                        value={window[0]}
                        onChange={(value) => updateWindow(index, 0, value)}
                      />
                      <LabeledTime
                        disabled={configDisabled}
                        label={`Window ${index + 1} end`}
                        title={configDisabledTitle}
                        value={window[1]}
                        onChange={(value) => updateWindow(index, 1, value)}
                      />
                      <button
                        className="inline-flex rounded-xl border border-[color:var(--line)] px-3 py-3 text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-soft)] transition hover:border-[color:var(--line-strong)] hover:text-[color:var(--ink-strong)] disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={configDisabled || configForm.schedule.length === 1}
                        onClick={() => removeWindow(index)}
                        title={configDisabledTitle}
                        type="button"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                  <button
                    className="inline-flex rounded-xl border border-[color:var(--line)] px-4 py-2 text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-soft)] transition hover:border-[color:var(--line-strong)] hover:text-[color:var(--ink-strong)] disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={configDisabled || configForm.schedule.length >= 6}
                    onClick={addWindow}
                    title={configDisabledTitle}
                    type="button"
                  >
                    + Add manual window
                  </button>
                </div>
              )}

              {batchSettings.enabled && (
                <div className="mt-2 rounded-xl bg-black/20 p-4 border border-[color:var(--line)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-soft)] mb-3">Schedule Preview Calculation</p>

                  <div className="space-y-3">
                    {schedulePreviewDetails.windows.map((detail) => (
                      <div key={detail.index} className={`flex flex - col sm: flex - row sm: items - center justify - between gap - 2 rounded - lg bg - [rgba(255, 255, 255, 0.04)] px - 4 py - 3 border border - [color:var(--line)] ${detail.isPast ? 'opacity-40 grayscale' : ''} `}>
                        <div>
                          <p className="text-sm font-semibold text-[color:var(--ink-strong)]">
                            <span className="text-[color:var(--accent)] mr-2">#{detail.index}</span>
                            {detail.time}
                            {detail.isCurrent && <span className="ml-2 text-[0.6rem] bg-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded-full">ACTIVE NOW</span>}
                            {detail.isPast && <span className="ml-2 text-[0.6rem] bg-neutral-500/20 text-neutral-400 px-2 py-0.5 rounded-full">PAST</span>}
                          </p>
                          <p className="mt-1 text-xs text-[color:var(--ink-soft)]">
                            {detail.remainingDurationMin} mins remaining • max {detail.maxCapacity} leads
                          </p>
                        </div>
                        <div className="text-right">
                          <p className={`text - sm font - bold ${detail.isPast ? 'text-[color:var(--ink-soft)]' : 'text-[color:var(--ink-strong)]'} `}>
                            {detail.isPast ? '—' : `~${detail.estimated} leads`}
                          </p>
                          <p className={`text - [0.68rem] uppercase tracking - [0.1em] ${detail.isPast ? 'text-[color:var(--ink-soft)]' : detail.estimated === detail.maxCapacity && schedulePreviewDetails.hasBottleneck ? 'text-amber-500 font-semibold' : 'text-[color:var(--ink-soft)]'} `}>
                            {detail.isPast ? 'Window closed' : detail.estimated === detail.maxCapacity && schedulePreviewDetails.hasBottleneck ? `Capacity Capped` : `Fits perfectly`}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {schedulePreviewDetails.hasBottleneck && (
                    <div className="mt-4 flex flex-col sm:flex-row gap-3 sm:items-center justify-between bg-amber-500/10 border border-amber-500/20 px-4 py-3 rounded-lg">
                      <p className="text-xs text-amber-500">
                        <strong>Warning:</strong> Missing capacity for {schedulePreviewDetails.leftoverTarget} leads inside today's remaining time windows.
                      </p>
                      <button
                        type="button"
                        onClick={autoAdjustLimit}
                        className="inline-block whitespace-nowrap rounded-lg bg-amber-500/20 px-3 py-1.5 text-[0.68rem] font-bold uppercase tracking-[0.15em] text-amber-500 transition-colors hover:bg-amber-500/30"
                      >
                        Auto-Adjust Limit
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-4">
              <button
                className="inline-flex rounded-xl bg-[color:var(--accent)] px-5 py-3 text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--paper)] transition hover:bg-[color:var(--accent-strong)] disabled:cursor-not-allowed disabled:opacity-50"
                disabled={configMutation.isPending}
                onClick={saveConfig}
                type="button"
              >
                Save config
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {error ? <p className="mt-4 text-sm text-[color:var(--danger)]">{error.message}</p> : null}
      {startMutation.error ? <p className="mt-2 text-sm text-[color:var(--danger)]">{startMutation.error.message}</p> : null}
      {stopMutation.error ? <p className="mt-2 text-sm text-[color:var(--danger)]">{stopMutation.error.message}</p> : null}
      {configMutation.error ? <p className="mt-2 text-sm text-[color:var(--danger)]">{configMutation.error.message}</p> : null}
    </Panel>
  )
}

async function invalidateScriptViews(queryClient: ReturnType<typeof useQueryClient>) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['leads'] }),
    queryClient.invalidateQueries({ queryKey: queryKeys.stats }),
    queryClient.invalidateQueries({ queryKey: queryKeys.scriptStatus }),
    queryClient.invalidateQueries({ queryKey: queryKeys.copyMetrics }),
  ])
}

function buildAutoSchedule(batchSettings: {
  enabled: boolean
  startTime: string
  endTime: string
  batches: number
}): [string, string][] {
  const { startTime, endTime, batches } = batchSettings
  const [startH, startM] = startTime.split(':').map(Number)
  const [endH, endM] = endTime.split(':').map(Number)

  const startTotal = startH * 60 + (startM || 0)
  let endTotal = endH * 60 + (endM || 0)
  if (endTotal <= startTotal) {
    endTotal += 24 * 60
  }

  const duration = endTotal - startTotal
  const batchDuration = Math.floor(duration / batches)

  return Array.from({ length: batches }, (_, index) => {
    const batchStart = startTotal + index * batchDuration
    const gap = index === batches - 1 ? 0 : 1
    const batchEnd = startTotal + (index + 1) * batchDuration - gap
    return [formatClock(batchStart), formatClock(batchEnd)]
  })
}

function formatClock(totalMinutes: number) {
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60)
  const minutes = Math.floor(totalMinutes % 60)
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-2xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-4 backdrop-blur-sm transition-colors hover:bg-[rgba(255,255,255,0.06)]">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--ink-soft)]">{label}</p>
      <p className="mt-3 font-[var(--font-display)] text-3xl font-semibold tracking-tight text-[color:var(--ink-strong)]">{value}</p>
    </div>
  )
}

function LabeledNumber(props: {
  disabled?: boolean
  label: string
  onChange: (value: number) => void
  title?: string
  value: number
}) {
  return (
    <label className="block space-y-2 text-sm text-[color:var(--ink-soft)]">
      <span className="block text-xs font-semibold uppercase tracking-[0.2em]">{props.label}</span>
      <input
        className="w-full rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
        disabled={props.disabled}
        title={props.title}
        type="number"
        step="1"
        value={props.value}
        onChange={(event) => props.onChange(Number(event.target.value))}
      />
    </label>
  )
}

function LabeledTime(props: {
  disabled?: boolean
  label: string
  onChange: (value: string) => void
  title?: string
  value: string
}) {
  return (
    <label className="block space-y-2 text-sm text-[color:var(--ink-soft)]">
      <span className="block text-xs font-semibold uppercase tracking-[0.2em]">{props.label}</span>
      <input
        className="w-full rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
        disabled={props.disabled}
        title={props.title}
        type="time"
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </label>
  )
}
