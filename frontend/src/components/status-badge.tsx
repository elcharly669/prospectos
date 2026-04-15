const palette: Record<string, string> = {
  pending_monday: 'border-zinc-500/30 bg-zinc-500/10 text-zinc-300',
  contacted: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  interested: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  no_interest: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
  closed: 'border-teal-500/30 bg-teal-500/10 text-teal-300',
  callback: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  skip: 'border-stone-500/30 bg-stone-500/10 text-stone-300',
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[0.7rem] font-semibold uppercase tracking-[0.18em] ${palette[status] ?? 'border-zinc-500/30 bg-zinc-500/10 text-zinc-300'}`}
    >
      {status}
    </span>
  )
}
