import { useState } from 'react'
import { StatusBadge } from './status-badge'
import { usePatchLead } from '../hooks/use-patch-lead'
import type { Lead } from '../types/api'

const statusOptions = ['scheduled', 'pending_monday', 'contacted', 'interested', 'callback', 'no_interest', 'closed', 'failed', 'skip']

export function LeadEditorForm({ lead }: { lead: Lead }) {
  const patchMutation = usePatchLead(lead.lead_key)
  const [notes, setNotes] = useState(lead.notes ?? '')
  const [status, setStatus] = useState(lead.status)
  const [nextAction, setNextAction] = useState(lead.next_action ?? '')
  const [outreachMessage, setOutreachMessage] = useState(lead.outreach_msg ?? '')
  const [outreachAngle, setOutreachAngle] = useState(lead.outreach_angle ?? '')

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await patchMutation.mutateAsync({
      notes,
      status,
      next_action: nextAction,
      outreach_msg: outreachMessage,
      outreach_angle: outreachAngle,
    })
  }

  return (
    <form className="space-y-6" onSubmit={handleSubmit}>
      <div className="flex flex-wrap items-center gap-3 border-b border-[color:var(--line)] pb-5">
        <StatusBadge status={status} />
        <span className="text-xs uppercase tracking-[0.18em] text-[color:var(--ink-soft)]">{lead.wa_phone_mx}</span>
        <span className="text-xs uppercase tracking-[0.18em] text-[color:var(--ink-soft)]">
          {[lead.municipio, lead.entidad].filter(Boolean).join(', ') || 'Unknown territory'}
        </span>
      </div>

      <label className="block space-y-2 text-sm text-[color:var(--ink-soft)]">
        <span className="block text-xs font-semibold uppercase tracking-[0.2em]">Lead status</span>
        <select
          aria-label="Lead status"
          className="w-full rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          {statusOptions.map((option) => (
            <option key={option} value={option} className="bg-zinc-900 text-white">
              {option}
            </option>
          ))}
        </select>
      </label>

      <label className="block space-y-2 text-sm text-[color:var(--ink-soft)]">
        <span className="block text-xs font-semibold uppercase tracking-[0.2em]">Next action</span>
        <input
          aria-label="Next action"
          className="w-full rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]"
          value={nextAction}
          onChange={(event) => setNextAction(event.target.value)}
        />
      </label>

      <label className="block space-y-2 text-sm text-[color:var(--ink-soft)]">
        <span className="block text-xs font-semibold uppercase tracking-[0.2em]">Notes</span>
        <textarea
          aria-label="Notes"
          className="min-h-32 w-full rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-4 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      </label>

      <label className="block space-y-2 text-sm text-[color:var(--ink-soft)]">
        <span className="block text-xs font-semibold uppercase tracking-[0.2em]">Angle / Copy hook</span>
        <input
          aria-label="Angle / Copy hook"
          className="w-full rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]"
          placeholder="ej. amplificador orgánico, web vacía, bilingual market"
          value={outreachAngle}
          onChange={(event) => setOutreachAngle(event.target.value)}
        />
      </label>

      <label className="block space-y-2 text-sm text-[color:var(--ink-soft)]">
        <span className="block text-xs font-semibold uppercase tracking-[0.2em]">Outreach message</span>
        <textarea
          aria-label="Outreach message"
          className="min-h-40 w-full rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-4 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]"
          value={outreachMessage}
          onChange={(event) => setOutreachMessage(event.target.value)}
        />
      </label>

      <div className="flex items-center gap-3">
        <button
          className="inline-flex rounded-xl bg-[color:var(--accent)] px-5 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-[color:var(--accent-strong)] disabled:cursor-not-allowed disabled:opacity-60"
          disabled={patchMutation.isPending}
          type="submit"
        >
          Save lead updates
        </button>
        {patchMutation.isSuccess ? <span className="text-xs uppercase tracking-[0.18em] text-[color:var(--accent)]">Saved</span> : null}
        {patchMutation.error ? <span className="text-xs uppercase tracking-[0.18em] text-[color:var(--danger)]">{patchMutation.error.message}</span> : null}
      </div>
    </form>
  )
}
