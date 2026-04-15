import type { ReactNode } from 'react'
import { clsx } from 'clsx'

interface PanelProps {
  children: ReactNode
  className?: string
}

export function Panel({ children, className }: PanelProps) {
  return (
    <section
      className={clsx(
        'rounded-2xl border border-[color:var(--line)] bg-[color:var(--paper-elevated)] shadow-[var(--shadow-panel)] backdrop-blur-md',
        className,
      )}
    >
      {children}
    </section>
  )
}
