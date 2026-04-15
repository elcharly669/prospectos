import { NavLink, Outlet } from 'react-router-dom'
import { ChartColumn, LayoutDashboard, Users, TerminalSquare, Target } from './icons'

const navItems = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/leads', label: 'Leads Base', icon: Users },
  { to: '/outreach', label: 'Outreach', icon: Target },
  { to: '/bi', label: 'BI', icon: ChartColumn },
]

export function AppShell() {
  return (
    <div className="flex flex-col h-screen overflow-hidden bg-[rgba(10,10,12,1)]">
      <header className="flex-none px-6 py-4 border-b border-[color:var(--line)] bg-[rgba(24,24,27,0.8)] backdrop-blur-xl flex items-center justify-between z-50">
        <div className="flex items-center gap-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[color:var(--accent)] to-[color:var(--signal)] shadow-lg shadow-[color:var(--accent)]/20">
            <TerminalSquare className="h-5 w-5 text-zinc-950" />
          </div>
          <div>
            <p className="text-[0.68rem] font-bold uppercase tracking-[0.2em] text-[color:var(--accent)]">
              WA Dashboard
            </p>
            <h1 className="mt-0.5 font-[var(--font-display)] text-sm font-semibold text-[color:var(--ink-strong)]">
              Outreach Control Room
            </h1>
          </div>
        </div>

        <nav aria-label="Primary" className="flex items-center gap-2">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  [
                    'group flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-all duration-200',
                    isActive
                      ? 'bg-[rgba(255,255,255,0.06)] shadow-inner ring-1 ring-inset ring-[rgba(255,255,255,0.05)] text-[color:var(--ink-strong)]'
                      : 'text-[color:var(--ink-soft)] hover:bg-[rgba(255,255,255,0.03)] hover:text-[color:var(--ink-strong)]',
                  ].join(' ')
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className={['h-5 w-5 transition-colors', isActive ? 'text-[color:var(--accent)]' : 'text-[color:var(--ink-soft)] group-hover:text-[color:var(--ink-strong)]'].join(' ')} />
                    <span>{item.label}</span>
                    {isActive && (
                      <div className="ml-1 h-1.5 w-1.5 rounded-full bg-[color:var(--accent)] shadow-[0_0_8px_rgba(45,212,191,0.6)]" aria-hidden="true" />
                    )}
                  </>
                )}
              </NavLink>
            )
          })}
        </nav>
      </header>

      <main className="flex-1 overflow-y-auto relative">
        <Outlet />
      </main>
    </div>
  )
}
