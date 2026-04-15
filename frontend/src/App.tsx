import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/app-shell'
import { BiPage } from './pages/bi-page'
import { DashboardPage } from './pages/dashboard-page'
import { LeadDetailPage } from './pages/lead-detail-page'
import { LeadsPage } from './pages/leads-page'
import { OutreachPage } from './pages/outreach-page'

function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="leads" element={<LeadsPage />} />
        <Route path="leads/:leadKey" element={<LeadDetailPage />} />
        <Route path="outreach" element={<OutreachPage />} />
        <Route path="bi" element={<BiPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

export default App
