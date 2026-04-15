import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const leadsResponse = {
  total: 1,
  offset: 0,
  limit: 50,
  leads: [
    {
      lead_key: 'lead-1',
      business_name: 'Clinica Aurora',
      wa_phone_mx: '523312345678',
      municipio: 'Guadalajara',
      entidad: 'Jalisco',
      status: 'contacted',
      score: 91,
      notes: 'Requested pricing.',
      next_action: 'Follow up tomorrow',
      outreach_msg: 'Hola, te comparto detalles.',
      maps_place_id: 'maps-1',
      maps_best_url: 'https://maps.google.com/example',
      maps_verified: 1,
      updated_at: '2026-03-09 12:00:00',
    },
  ],
}

const leadDetailResponse = {
  lead_key: 'lead-1',
  business_name: 'Clinica Aurora',
  wa_phone_mx: '523312345678',
  municipio: 'Guadalajara',
  entidad: 'Jalisco',
  status: 'contacted',
  score: 91,
  notes: 'Requested pricing.',
  next_action: 'Follow up tomorrow',
  outreach_msg: 'Hola, te comparto detalles.',
  maps_place_id: 'maps-1',
  maps_best_url: 'https://maps.google.com/example',
  maps_verified: 1,
  maps_rating: 4.8,
  maps_review_count: 124,
  maps_hours: 'Mon-Fri 9:00-18:00',
  maps_category: 'Skin care clinic',
  updated_at: '2026-03-09 12:00:00',
}

const statsResponse = {
  total: 12,
  pending: 7,
  contacted: 3,
  skipped: 2,
  by_status: {
    pending_monday: 7,
    contacted: 3,
    skip: 2,
  },
}

const scriptStatusResponse = {
  running: false,
  pid: null,
  queue_ready: 8,
  contacted_today: 3,
  failed_today: 1,
  next_window: '09:00-21:00',
  config: {
    daily_limit: 10,
    delay_min: 60,
    delay_max: 180,
    schedule: [['09:00', '21:00']],
  },
}

const copyMetricsResponse = {
  variants: [
    {
      index: 0,
      label: 'Hola, soy Carlos de Belitee...',
      sent: 10,
      responses: 4,
      closed: 1,
      failed: 2,
      response_rate: 0.4,
      close_rate: 0.1,
    },
  ],
}

const biLocalResponse = {
  funnel: {
    pending: 7,
    contacted: 3,
    interested: 1,
    callback: 0,
    closed: 0,
    failed: 1,
    skip: 0,
  },
  by_keyword: [
    { keyword: 'estetica', count: 12 },
    { keyword: 'clinica', count: 4 },
  ],
  by_municipio: [
    { municipio: 'Guadalajara', entidad: 'JALISCO', total: 10, contacted: 3, response_rate: 0.3 },
  ],
  score_buckets: [
    { bucket: '0-25', count: 2 },
    { bucket: '26-50', count: 4 },
    { bucket: '51-75', count: 3 },
  ],
  by_state: [
    { entidad: 'JALISCO', total_leads: 12, contacted: 3, interested: 1, failed: 1, response_rate: 0.083 },
  ],
}

const biMarketResponse = {
  last_updated: '2026-03-09T12:00:00',
  states: [
    {
      cve_entidad: '14',
      nombre: 'Jalisco',
      total_businesses: 4797,
      with_website: 320,
      without_website: 4477,
      pct_without_web: 93.3,
      micro_count: 4348,
      opportunity_score: 4477,
      leads_imported: 5077,
      penetration_pct: 105.8,
    },
  ],
}

const biMarketRefreshStatusResponse = {
  running: false,
  progress: { done: 32, total: 32 },
  last_updated: '2026-03-09T12:00:00',
}

function renderApp(initialEntries: string[] = ['/']) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

function mockApi(overrides?: Partial<Record<string, unknown>>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)

    if (path.startsWith('/api/leads/lead-1') && init?.method === 'PATCH') {
      return jsonResponse({ ok: true, updated: ['status'] })
    }

    if (path.startsWith('/api/leads/lead-1')) {
      return jsonResponse(overrides?.leadDetail ?? leadDetailResponse)
    }

    if (path.startsWith('/api/leads')) {
      return jsonResponse(overrides?.leads ?? leadsResponse)
    }

    if (path.startsWith('/api/stats')) {
      return jsonResponse(overrides?.stats ?? statsResponse)
    }

    if (path.startsWith('/api/script/status')) {
      return jsonResponse(overrides?.scriptStatus ?? scriptStatusResponse)
    }

    if (path.startsWith('/api/script/config')) {
      return jsonResponse({ ok: true, config: scriptStatusResponse.config })
    }

    if (path.startsWith('/api/script/safety-check')) {
      return jsonResponse({
        safe: true,
        time_needed_min: 20,
        time_remaining_min: 120,
        suggested_limit: 10,
        warning: null,
      })
    }

    if (path.startsWith('/api/script/start')) {
      return jsonResponse({ ok: true, pid: 123 })
    }

    if (path.startsWith('/api/script/stop')) {
      return jsonResponse({ ok: true })
    }

    if (path.startsWith('/api/metrics/copy')) {
      return jsonResponse(overrides?.copyMetrics ?? copyMetricsResponse)
    }

    if (path.startsWith('/api/bi/local')) {
      return jsonResponse(overrides?.biLocal ?? biLocalResponse)
    }

    if (path.startsWith('/api/bi/market/refresh/status')) {
      return jsonResponse(overrides?.biMarketRefreshStatus ?? biMarketRefreshStatusResponse)
    }

    if (path.startsWith('/api/bi/market/refresh')) {
      return jsonResponse({ started: true })
    }

    if (path.startsWith('/api/bi/market')) {
      return jsonResponse(overrides?.biMarket ?? biMarketResponse)
    }

    if (path.startsWith('/api/log/recent')) {
      return jsonResponse({ lines: ['[14:11:31] ✓ Enviado', '[14:12:58] Session complete'], count: 2 })
    }

    throw new Error(`Unhandled fetch: ${path}`)
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('App shell', () => {
  it('shows the editorial dashboard shell and primary navigation', async () => {
    mockApi()
    renderApp(['/leads'])

    expect(screen.getByText('Outreach Control Room')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Overview' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Leads Base' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'BI' })).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByText('Clinica Aurora')).toBeInTheDocument()
    })
  })
})

describe('Leads page', () => {
  it('renders the lead table and opens a side panel from the row', async () => {
    const user = userEvent.setup()
    mockApi()
    renderApp(['/leads'])

    await waitFor(() => {
      expect(screen.getByText('Clinica Aurora')).toBeInTheDocument()
    })

    await user.click(screen.getByText('Clinica Aurora'))

    await waitFor(() => {
      expect(screen.getByText('Lead panel')).toBeInTheDocument()
    })

    expect(screen.getByLabelText('Next action')).toHaveValue('Follow up tomorrow')
    expect(screen.getByLabelText('Outreach message')).toHaveValue('Hola, te comparto detalles.')
  })

  it('updates status inline from the leads table', async () => {
    const user = userEvent.setup()
    const fetchSpy = mockApi()
    renderApp(['/leads'])

    await waitFor(() => {
      expect(screen.getByText('Clinica Aurora')).toBeInTheDocument()
    })

    await user.selectOptions(screen.getByLabelText('Status for lead-1'), 'failed')

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/leads/lead-1',
        expect.objectContaining({ method: 'PATCH' }),
      )
    })
  })
})

describe('Lead detail page', () => {
  it('loads a lead and renders expanded editable fields', async () => {
    mockApi()
    renderApp(['/leads/lead-1'])

    await waitFor(() => {
      expect(screen.getByText('Clinica Aurora')).toBeInTheDocument()
    })

    expect(screen.getByLabelText('Notes')).toHaveValue('Requested pricing.')
    expect(screen.getByLabelText('Next action')).toHaveValue('Follow up tomorrow')
    expect(screen.getByLabelText('Outreach message')).toHaveValue('Hola, te comparto detalles.')
  })
})

describe('Dashboard page', () => {
  it('loads stats and script control metrics', async () => {
    mockApi()
    renderApp(['/'])

    await waitFor(() => {
      expect(screen.getByText('12')).toBeInTheDocument()
    })

    expect(screen.getByText('Queue ready')).toBeInTheDocument()
    expect(screen.getByText('8')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show config' })).toBeInTheDocument()
  })
})

describe('BI page', () => {
  it('renders local and market intelligence sections', async () => {
    mockApi()
    renderApp(['/bi'])

    await waitFor(() => {
      expect(screen.getByText('estetica')).toBeInTheDocument()
    })

    expect(screen.getByText('Whitespace by state')).toBeInTheDocument()
    expect(screen.getByText('Jalisco')).toBeInTheDocument()
  })
})
