import { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { fetchImportLeadsPreview, startImportLeads } from '../lib/api'
import { queryKeys } from '../lib/query-keys'
import { Panel } from './panel'
import type { BiMarketState, ImportLeadsStatus } from '../types/api'

const TARGET_ACTIVIDADES = [
  'Salones y clínicas de belleza y peluquerías',
  'Consultorios de medicina especializada del sector privado',
]

interface ImportDrawerProps {
  state: BiMarketState | null
  importStatus: ImportLeadsStatus | undefined
  onClose: () => void
  onImported: () => Promise<void>
}

export function ImportPanel({ state, importStatus, onClose, onImported }: ImportDrawerProps) {
  const isOpen = Boolean(state)
  const isRunningForState = Boolean(importStatus?.running && state && importStatus.cve_entidad === state.cve_entidad)
  const isBlockedByOtherImport = Boolean(importStatus?.running && state && importStatus.cve_entidad !== state.cve_entidad)
  const [selectedActivities, setSelectedActivities] = useState<string[]>(TARGET_ACTIVIDADES)
  const [minScore, setMinScore] = useState('20')
  const [limit, setLimit] = useState('500')
  const [waReadyOnly, setWaReadyOnly] = useState(true)
  const [debouncedFilters, setDebouncedFilters] = useState({
    actividades: TARGET_ACTIVIDADES,
    min_score: 20,
    wa_ready_only: true,
  })

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setDebouncedFilters({
        actividades: selectedActivities,
        min_score: Number(minScore) || 0,
        wa_ready_only: waReadyOnly,
      })
    }, 800)

    return () => window.clearTimeout(timeout)
  }, [selectedActivities, minScore, waReadyOnly])

  useEffect(() => {
    if (!isOpen) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  const previewQuery = useQuery({
    queryKey: state
      ? queryKeys.biImportPreview({
        cve_entidad: state.cve_entidad,
        actividades: debouncedFilters.actividades.join(','),
        min_score: debouncedFilters.min_score,
        wa_ready_only: debouncedFilters.wa_ready_only,
      })
      : ['bi', 'import-preview', 'closed'],
    queryFn: () =>
      fetchImportLeadsPreview({
        cve_entidad: state?.cve_entidad ?? '',
        actividades: debouncedFilters.actividades,
        min_score: debouncedFilters.min_score,
        wa_ready_only: debouncedFilters.wa_ready_only,
      }),
    enabled: Boolean(state && debouncedFilters.actividades.length),
  })

  const importMutation = useMutation({
    mutationFn: () =>
      startImportLeads({
        cve_entidad: state?.cve_entidad ?? '',
        nombre: state?.nombre ?? '',
        actividades: selectedActivities,
        limit: Number(limit) || 0,
        min_score: Number(minScore) || 0,
        wa_ready_only: waReadyOnly,
      }),
    onSuccess: async () => {
      await onImported()
    },
  })

  const progressPercent = !importStatus?.fetched ? 0 : Math.min(100, Math.round((importStatus.imported / importStatus.fetched) * 100))

  function toggleActivity(activity: string) {
    setSelectedActivities((current) =>
      current.includes(activity) ? current.filter((item) => item !== activity) : [...current, activity],
    )
  }

  if (!isOpen || !state) return null

  return (
    <Panel className="animate-in fade-in slide-in-from-top-2 duration-300">
      <div className="flex flex-col items-start gap-4 border-b border-[color:var(--line)] bg-[rgba(255,255,255,0.02)] p-5 sm:flex-row sm:justify-between lg:p-6">
        <div className="min-w-0 max-w-full">
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.3em] text-[color:var(--accent)]">Import leads</p>
          <h2 className="mt-2 break-words font-[var(--font-display)] text-3xl text-[color:var(--ink-strong)]">{state.nombre}</h2>
          <p className="mt-3 text-sm text-[color:var(--ink-soft)]">
            Negocios disponibles: ~{new Intl.NumberFormat('en-US').format(state.without_website)} sin web
          </p>
        </div>
        <button
          className="shrink-0 rounded-full border border-[color:var(--line)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-soft)] transition hover:border-[color:var(--line-strong)] hover:text-[color:var(--ink-strong)]"
          onClick={onClose}
          type="button"
        >
          Cerrar
        </button>
      </div>

      <div className="space-y-6 p-5 lg:p-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--ink-soft)]">Clases de actividad</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {TARGET_ACTIVIDADES.map((activity) => (
              <label key={activity} className="flex items-start gap-3 rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-sm text-[color:var(--ink-strong)]">
                <input
                  checked={selectedActivities.includes(activity)}
                  className="mt-0.5 shrink-0"
                  disabled={isRunningForState}
                  onChange={() => toggleActivity(activity)}
                  type="checkbox"
                />
                <span className="break-words">{activity}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <LabeledNumber label="Min score" value={minScore} onChange={setMinScore} disabled={isRunningForState} />
          <LabeledNumber label="Límite" value={limit} onChange={setLimit} disabled={isRunningForState} />
          <label className="flex h-full items-center gap-3 rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-sm text-[color:var(--ink-strong)]">
            <input checked={waReadyOnly} disabled={isRunningForState} onChange={(event) => setWaReadyOnly(event.target.checked)} type="checkbox" />
            <span>Solo teléfono válido</span>
          </label>
        </div>

        <div className="flex flex-col gap-5 rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.02)] p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="text-sm text-[color:var(--ink-soft)]">
            <p>Estimado disponible: <span className="text-[color:var(--ink-strong)]">~{previewQuery.data ? new Intl.NumberFormat('en-US').format(previewQuery.data.estimated_after_filter) : '...'} leads</span></p>
            <p className="mt-1">Ya importados: <span className="text-[color:var(--ink-strong)]">{previewQuery.data ? new Intl.NumberFormat('en-US').format(previewQuery.data.already_imported) : '...'}</span></p>
          </div>

          <div className="flex-1 lg:max-w-md">
            {previewQuery.error ? <p className="mb-3 text-sm text-[color:var(--danger)]">{previewQuery.error.message}</p> : null}
            {importMutation.error ? <p className="mb-3 text-sm text-[color:var(--danger)]">{importMutation.error.message}</p> : null}
            {isBlockedByOtherImport ? <p className="mb-3 text-sm text-amber-300">Ya hay otro estado importándose. Espera a que termine.</p> : null}

            {isRunningForState ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-[color:var(--ink-strong)]">Importando...</span>
                  <span className="text-[color:var(--ink-soft)]">
                    F: {importStatus?.fetched ?? 0} | I: {importStatus?.imported ?? 0}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/8">
                    <div className="h-full rounded-full bg-[color:var(--accent)]" style={{ width: `${progressPercent}%` }} />
                  </div>
                  <span className="text-xs font-semibold">{progressPercent}%</span>
                </div>
              </div>
            ) : (
              <div className="flex justify-end gap-3">
                <button
                  className="rounded-full bg-[color:var(--ink-strong)] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.18em] text-white transition hover:bg-[color:var(--accent-strong)] disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={importMutation.isPending || isBlockedByOtherImport || !selectedActivities.length}
                  onClick={() => importMutation.mutate()}
                  type="button"
                >
                  Confirmar e Importar -&gt;
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </Panel>
  )
}

function LabeledNumber(props: { label: string; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  return (
    <label className="block space-y-2 text-sm text-[color:var(--ink-soft)]">
      <span className="block text-xs font-semibold uppercase tracking-[0.2em]">{props.label}</span>
      <input
        className="w-full rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
        disabled={props.disabled}
        onChange={(event) => props.onChange(event.target.value)}
        type="number"
        value={props.value}
      />
    </label>
  )
}
