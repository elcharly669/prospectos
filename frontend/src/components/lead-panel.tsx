import { useEffect } from 'react'
import { LeadEditorForm } from './lead-editor-form'
import { MapsCard } from './maps-card'
import { Panel } from './panel'
import { useLead } from '../hooks/use-lead'

interface LeadPanelProps {
  leadKey: string | null
  onClose: () => void
}

export function LeadPanel({ leadKey, onClose }: LeadPanelProps) {
  const { data, isPending, error } = useLead(leadKey ?? '')
  const isOpen = Boolean(leadKey)

  useEffect(() => {
    if (!isOpen) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose])

  return (
    <>
      <div
        aria-hidden={!isOpen}
        className={[
          'pointer-events-none fixed inset-0 z-40 transition xl:hidden',
          isOpen ? 'opacity-100' : 'opacity-0',
        ].join(' ')}
      >
        <button
          aria-label="Close lead panel"
          className={[
            'absolute inset-0 bg-black/40 backdrop-blur-sm transition',
            isOpen ? 'pointer-events-auto opacity-100' : 'opacity-0',
          ].join(' ')}
          onClick={onClose}
          type="button"
        />
      </div>

      <aside
        aria-modal="true"
        className={[
          'fixed right-0 top-0 z-50 flex h-full w-full max-w-2xl flex-col border-l border-[color:var(--line)] bg-[rgba(15,15,18,0.95)] p-4 shadow-[var(--shadow-panel)] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] sm:p-6 lg:p-10',
          'xl:sticky xl:top-8 xl:z-auto xl:h-[calc(100vh-6rem)] xl:w-auto xl:max-w-none xl:rounded-2xl xl:border xl:bg-[rgba(255,255,255,0.02)] xl:p-6 xl:shadow-none xl:transition-none',
          isOpen ? 'pointer-events-auto translate-x-0 xl:flex' : 'translate-x-full xl:hidden',
        ].join(' ')}
        role="dialog"
      >
        <div className="flex flex-shrink-0 items-start justify-between gap-4 border-b border-[color:var(--line)] pb-5">
          <div>
            <p className="text-[0.68rem] font-bold uppercase tracking-[0.3em] text-[color:var(--accent)]">Lead panel</p>
            <h2 className="mt-2 font-[var(--font-display)] text-3xl text-[color:var(--ink-strong)]">
              {isPending ? 'Loading lead...' : data?.business_name ?? 'Lead record'}
            </h2>
          </div>
          <div className="flex flex-col items-end gap-3 flex-shrink-0">
            <button
              className="rounded-full border border-[color:var(--line)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--ink-soft)] transition hover:border-[color:var(--line-strong)] hover:text-[color:var(--ink-strong)] flex items-center gap-2"
              onClick={onClose}
              type="button"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg> <span className="hidden sm:inline">Close</span>
            </button>
            <div className="flex gap-2">
              {data ? (
                <a
                  className="inline-flex items-center justify-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-emerald-400 transition-colors hover:bg-emerald-500/20"
                  href={data.maps_place_id
                    ? `https://www.google.com/maps/search/?api=1&query=Google&query_place_id=${data.maps_place_id}`
                    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(data.business_name + ' ' + (data.municipio || ''))}`
                  }
                  rel="noreferrer"
                  target="_blank"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" /></svg> <span className="mt-0.5">Maps</span>
                </a>
              ) : null}
              {data?.maps_best_url ? (
                <div className="flex gap-1.5 flex-shrink-0">
                  <a
                    className="inline-flex items-center justify-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-sky-400 transition-colors hover:bg-sky-500/20"
                    href={data.maps_best_url}
                    rel="noreferrer"
                    target="_blank"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" /><path d="M2 12h20" /></svg> <span className="mt-0.5">Web</span>
                  </a>
                  {data.maps_last_error === 'WEB_CAIDA' && (
                    <span className="inline-flex items-center justify-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-rose-400 cursor-help" title="Web caída o inactiva (painpoint de ventas)">
                      ⚠️ Caída
                    </span>
                  )}
                </div>
              ) : null}
              {data ? (
                <a
                  className={data.ig_url ? "inline-flex items-center justify-center gap-1.5 rounded-full border border-pink-500/30 bg-pink-500/10 px-3 py-1.5 text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-pink-400 transition-colors hover:bg-pink-500/20" : "inline-flex items-center justify-center gap-1.5 rounded-full border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-3 py-1.5 text-[0.6rem] opacity-70 font-semibold uppercase tracking-[0.2em] text-[color:var(--ink-soft)] transition-colors hover:border-[color:var(--line-strong)] hover:text-pink-400"}
                  href={data.ig_url || `https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(data.business_name)}`}
                  rel="noreferrer"
                  target="_blank"
                  title={data.ig_url ? "Open Instagram profile" : "Search on Instagram"}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="20" height="20" x="2" y="2" rx="5" ry="5" /><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" /><line x1="17.5" x2="17.51" y1="6.5" y2="6.5" /></svg> <span className="mt-0.5">{data.ig_url ? "IG" : "Search IG"}</span>
                </a>
              ) : null}
              {data ? (
                <a
                  className={data.fb_url ? "inline-flex items-center justify-center gap-1.5 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1.5 text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-blue-400 transition-colors hover:bg-blue-500/20" : "inline-flex items-center justify-center gap-1.5 rounded-full border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-3 py-1.5 text-[0.6rem] opacity-70 font-semibold uppercase tracking-[0.2em] text-[color:var(--ink-soft)] transition-colors hover:border-[color:var(--line-strong)] hover:text-blue-400"}
                  href={data.fb_url || `https://www.facebook.com/search/top/?q=${encodeURIComponent(data.business_name)}`}
                  rel="noreferrer"
                  target="_blank"
                  title={data.fb_url ? "Open Facebook profile" : "Search on Facebook"}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" /></svg> <span className="mt-0.5">{data.fb_url ? "FB" : "Search FB"}</span>
                </a>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto mt-5 space-y-5 pr-2">
          {error ? <Panel className="p-6 text-sm text-[color:var(--danger)]">{error.message}</Panel> : null}
          {data ? <MapsCard lead={data} /> : null}
          <Panel className="p-5 sm:p-6">
            {isPending || !data ? <div className="text-sm text-[color:var(--ink-soft)]">Loading lead detail...</div> : <LeadEditorForm key={data.lead_key} lead={data} />}
          </Panel>
        </div>
      </aside>
    </>
  )
}
