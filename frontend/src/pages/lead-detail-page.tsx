import { useParams } from 'react-router-dom'
import { LeadEditorForm } from '../components/lead-editor-form'
import { MapsCard } from '../components/maps-card'
import { Panel } from '../components/panel'
import { useLead } from '../hooks/use-lead'

export function LeadDetailPage() {
  const { leadKey } = useParams()
  const { data, isPending, error } = useLead(leadKey ?? '')

  return (
    <div className="space-y-5">
      <header className="border-b border-[color:var(--line)] pb-5">
        <p className="text-[0.68rem] font-semibold uppercase tracking-[0.3em] text-[color:var(--accent)]">Lead detail</p>
        <h2 className="mt-2 font-[var(--font-display)] text-4xl text-[color:var(--ink-strong)]">
          {isPending ? 'Loading lead...' : data?.business_name ?? 'Lead record'}
        </h2>
      </header>

      {error ? <Panel className="p-6 text-sm text-[color:var(--danger)]">{error.message}</Panel> : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_360px]">
        <Panel className="p-5 sm:p-6">
          {isPending || !data ? (
            <div className="text-sm text-[color:var(--ink-soft)]">Loading lead detail...</div>
          ) : (
            <LeadEditorForm key={data.lead_key} lead={data} />
          )}
        </Panel>

        {data ? <MapsCard lead={data} /> : null}
      </div>
    </div>
  )
}
