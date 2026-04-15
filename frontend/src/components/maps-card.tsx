import { Panel } from './panel'
import type { Lead } from '../types/api'

export function MapsCard({ lead }: { lead: Lead }) {
  return (
    <Panel className="p-5">
      <p className="text-[0.68rem] font-semibold uppercase tracking-[0.24em] text-[color:var(--accent)]">Maps context</p>
      <h3 className="mt-3 font-[var(--font-display)] text-2xl text-[color:var(--ink-strong)]">Location signal</h3>

      <dl className="mt-5 space-y-4 text-sm text-[color:var(--ink-soft)]">
        <div>
          <dt className="text-xs uppercase tracking-[0.2em]">Verified</dt>
          <dd className="mt-1 text-[color:var(--ink-strong)]">{lead.maps_verified ? 'Yes' : 'No'}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.2em]">Resolved via</dt>
          <dd className="mt-1 text-[color:var(--ink-strong)]">{lead.maps_resolved_via || '—'}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.2em]">Match score</dt>
          <dd className="mt-1 text-[color:var(--ink-strong)]">
            {lead.maps_best_score != null ? lead.maps_best_score : '—'}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.2em]">Phone (Maps)</dt>
          <dd className="mt-1 text-[color:var(--ink-strong)]">{lead.maps_phone || '—'}</dd>
        </div>
        {lead.maps_last_error ? (
          <div>
            <dt className="text-xs uppercase tracking-[0.2em] text-[color:var(--danger)]">Last error</dt>
            <dd className="mt-1 text-[color:var(--ink-strong)]">{lead.maps_last_error}</dd>
          </div>
        ) : null}
        {(lead.maps_rating || lead.maps_total_reviews) && (
          <div>
            <dt className="text-xs uppercase tracking-[0.2em] text-[color:var(--accent)]">Google Reviews</dt>
            <dd className="mt-1 text-[color:var(--ink-strong)]">
              ⭐ {lead.maps_rating || 'N/A'} ({lead.maps_total_reviews || 0} reviews)
            </dd>
          </div>
        )}
      </dl>

      {(lead.ig_url || lead.fb_url) && (
        <div className="mt-6 flex flex-wrap gap-3">
          {lead.ig_url ? (
            <a
              className="inline-flex items-center justify-center gap-1.5 rounded-full border border-pink-500/30 bg-pink-500/10 px-4 py-2 text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-pink-400 transition-colors hover:bg-pink-500/20 flex-shrink-0"
              href={lead.ig_url}
              rel="noreferrer"
              target="_blank"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="20" height="20" x="2" y="2" rx="5" ry="5" /><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" /><line x1="17.5" x2="17.51" y1="6.5" y2="6.5" /></svg> <span className="mt-0.5">Instagram</span>
            </a>
          ) : null}

          {lead.fb_url ? (
            <a
              className="inline-flex items-center justify-center gap-1.5 rounded-full border border-blue-500/30 bg-blue-500/10 px-4 py-2 text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-blue-400 transition-colors hover:bg-blue-500/20 flex-shrink-0"
              href={lead.fb_url}
              rel="noreferrer"
              target="_blank"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" /></svg> <span className="mt-0.5">Facebook</span>
            </a>
          ) : null}
        </div>
      )}
    </Panel>
  )
}
