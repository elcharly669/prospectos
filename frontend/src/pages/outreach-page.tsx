import { useState, useMemo } from 'react'
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchLeads, patchLeadOutreach } from '../lib/api'
import { useDebounce } from '../hooks/use-debounce'
import type { Lead, OutreachPatch } from '../types/api'

const ESTADOS = [
    { code: "01", name: "Aguascalientes" }, { code: "02", name: "Baja California" },
    { code: "03", name: "Baja California Sur" }, { code: "04", name: "Campeche" },
    { code: "05", name: "Coahuila" }, { code: "06", name: "Colima" },
    { code: "07", name: "Chiapas" }, { code: "08", name: "Chihuahua" },
    { code: "09", name: "CDMX" }, { code: "10", name: "Durango" },
    { code: "11", name: "Guanajuato" }, { code: "12", name: "Guerrero" },
    { code: "13", name: "Hidalgo" }, { code: "14", name: "Jalisco" },
    { code: "15", name: "Estado de Mexico" }, { code: "16", name: "Michoacan" },
    { code: "17", name: "Morelos" }, { code: "18", name: "Nayarit" },
    { code: "19", name: "Nuevo Leon" }, { code: "20", name: "Oaxaca" },
    { code: "21", name: "Puebla" }, { code: "22", name: "Queretaro" },
    { code: "23", name: "Quintana Roo" }, { code: "24", name: "San Luis Potosi" },
    { code: "25", name: "Sinaloa" }, { code: "26", name: "Sonora" },
    { code: "27", name: "Tabasco" }, { code: "28", name: "Tamaulipas" },
    { code: "29", name: "Tlaxcala" }, { code: "30", name: "Veracruz" },
    { code: "31", name: "Yucatan" }, { code: "32", name: "Zacatecas" },
]


export function OutreachPage() {
    const queryClient = useQueryClient()
    const [search, setSearch] = useState('')
    const debouncedSearch = useDebounce(search, 300)

    const [statusFilter, setStatusFilter] = useState('all')
    const [sortBy, setSortBy] = useState('rating_reviews_desc')
    const [hasWeb, setHasWeb] = useState('any')
    const [hasFb, setHasFb] = useState('any')
    const [hasIg, setHasIg] = useState('any')
    const [cveEntidad, setCveEntidad] = useState('all')
    const [noAngle, setNoAngle] = useState(false)
    const [selectedLead, setSelectedLead] = useState<Lead | null>(null)

    const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading } = useInfiniteQuery({
        queryKey: ['leads-outreach', debouncedSearch, statusFilter, sortBy, hasWeb, hasFb, hasIg, cveEntidad, noAngle],
        queryFn: ({ pageParam = 0 }) =>
            fetchLeads({
                search: debouncedSearch,
                status: statusFilter,
                sort_by: sortBy,
                has_web: hasWeb === 'any' ? undefined : hasWeb,
                has_fb: hasFb === 'any' ? undefined : hasFb,
                has_ig: hasIg === 'any' ? undefined : hasIg,
                no_angle: noAngle ? 'true' : undefined,
                cve_entidad: cveEntidad === 'all' ? undefined : cveEntidad,
                pageParam: pageParam as number,
            }),
        getNextPageParam: (lastPage) => {
            if (lastPage.leads.length < lastPage.limit) return undefined
            return lastPage.offset + lastPage.limit
        },
        initialPageParam: 0,
    })

    const leads = useMemo(() => data?.pages.flatMap((page) => page.leads) ?? [], [data])

    const patchMutation = useMutation({
        mutationFn: (updates: OutreachPatch) => {
            if (!selectedLead) throw new Error('No lead selected')
            return patchLeadOutreach(selectedLead.lead_key, updates)
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['leads-outreach'] })
        }
    })

    // Local state for the drawer form to allow fast typing
    const [draftNotes, setDraftNotes] = useState('')
    const [draftAngle, setDraftAngle] = useState('')
    const [draftStatus, setDraftStatus] = useState('')
    const [draftIgUrl, setDraftIgUrl] = useState('')
    const [draftFbUrl, setDraftFbUrl] = useState('')
    const [draftWebUrl, setDraftWebUrl] = useState('')
    const [isEditingLinks, setIsEditingLinks] = useState(false)

    const openDrawer = (lead: Lead) => {
        setSelectedLead(lead)
        setDraftNotes(lead.outreach_notes || '')
        setDraftAngle(lead.outreach_angle || '')
        setDraftStatus(lead.outreach_status || 'pending')
        setDraftIgUrl(lead.ig_url || '')
        setDraftFbUrl(lead.fb_url || '')
        setDraftWebUrl(lead.maps_best_url || '')
        setIsEditingLinks(false)
    }

const handleSaveOutreach = () => {
        if (!selectedLead) return
        const updates: OutreachPatch = {
            outreach_notes: draftNotes,
            outreach_angle: draftAngle,
            outreach_status: draftStatus,
            ig_url: draftIgUrl,
            fb_url: draftFbUrl,
            maps_best_url: draftWebUrl,
            ...(draftStatus === 'contacted' && !selectedLead.outreach_contacted_at
                ? { outreach_contacted_at: new Date().toISOString() }
                : {})
        }
        patchMutation.mutate(updates)
        setSelectedLead({ ...selectedLead, ...updates } as Lead)
        setIsEditingLinks(false)
    }

    const handleSocialClick = (canal: 'IG' | 'FB' | 'web') => {
        if (!selectedLead) return
        patchMutation.mutate({
            outreach_canal: canal,
            outreach_contacted_at: new Date().toISOString()
        })
    }

    return (
        <div className="flex h-full w-full text-[color:var(--ink-strong)] overflow-hidden">

            {/* Left Side: List & Filters */}
            <div className="flex-1 flex flex-col min-w-0 border-r border-[color:var(--line)] bg-[rgba(10,10,12,0.8)]">
                <header className="flex-none px-6 py-4 border-b border-[color:var(--line)] bg-[rgba(255,255,255,0.02)] flex items-center justify-between z-10">
                    <div>
                        <h1 className="text-2xl font-[var(--font-display)] tracking-tight text-[color:var(--ink-strong)]">Outreach Dashboard</h1>
                        <p className="text-sm text-[color:var(--ink-soft)] mt-1">Deep enrich analysis & outreach pipeline</p>
                    </div>
                </header>

                <div className="flex-none px-6 py-4 border-b border-[color:var(--line)] bg-[rgba(255,255,255,0.01)] flex flex-wrap gap-4 items-center">
                    <div className="w-64">
                        <input
                            placeholder="Search leads..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="w-full rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]"
                        />
                    </div>

                    <label className="flex items-center gap-2 text-sm text-[color:var(--ink-soft)] cursor-pointer">
                        <input type="checkbox" checked={hasWeb === 'true'} onChange={(e) => setHasWeb(e.target.checked ? 'true' : 'any')} className="rounded border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] text-[color:var(--accent)] focus:ring-[color:var(--accent)] focus:ring-offset-0 h-4 w-4" />
                        Web
                    </label>

                    <label className="flex items-center gap-2 text-sm text-[color:var(--ink-soft)] cursor-pointer">
                        <input type="checkbox" checked={hasFb === 'true'} onChange={(e) => setHasFb(e.target.checked ? 'true' : 'any')} className="rounded border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] text-[#1877F2] focus:ring-[#1877F2] focus:ring-offset-0 h-4 w-4" />
                        Facebook
                    </label>

                    <label className="flex items-center gap-2 text-sm text-[color:var(--ink-soft)] cursor-pointer">
                        <input type="checkbox" checked={hasIg === 'true'} onChange={(e) => setHasIg(e.target.checked ? 'true' : 'any')} className="rounded border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] text-[#E1306C] focus:ring-[#E1306C] focus:ring-offset-0 h-4 w-4" />
                        Instagram
                    </label>

                    <label className="flex items-center gap-2 text-sm text-[color:var(--ink-soft)] cursor-pointer">
                        <input type="checkbox" checked={noAngle} onChange={(e) => setNoAngle(e.target.checked)} className="rounded border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] text-[color:var(--accent)] focus:ring-[color:var(--accent)] focus:ring-offset-0 h-4 w-4" />
                        Sin ángulo
                    </label>

                    <div className="flex-1"></div>

                    <select value={cveEntidad} onChange={(e) => setCveEntidad(e.target.value)} className="w-48 rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]">
                        <option value="all" className="bg-zinc-900 text-white">All States</option>
                        {ESTADOS.map(st => (
                            <option key={st.code} value={st.code} className="bg-zinc-900 text-white">{st.name}</option>
                        ))}
                    </select>

                    <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-40 rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]">
                        <option value="all" className="bg-zinc-900 text-white">All Statuses</option>
                        <option value="scheduled" className="bg-zinc-900 text-white">Scheduled</option>
                        <option value="pending" className="bg-zinc-900 text-white">Pending</option>
                        <option value="contacted" className="bg-zinc-900 text-white">Contacted</option>
                        <option value="replied" className="bg-zinc-900 text-white">Replied</option>
                        <option value="destacado" className="bg-zinc-900 text-white">★ Destacado</option>
                    </select>

                    <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="w-48 rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]">
                        <option value="rating_reviews_desc" className="bg-zinc-900 text-white">Score (High-Low)</option>
                        <option value="rating_desc" className="bg-zinc-900 text-white">Maps Rating</option>
                        <option value="reviews_desc" className="bg-zinc-900 text-white">Maps Reviews</option>
                    </select>
                </div>

                <div className="flex-1 overflow-y-auto p-6 bg-[rgba(0,0,0,0.2)]">
                    {isLoading ? (
                        <div className="text-center text-[color:var(--ink-soft)] py-12">Loading...</div>
                    ) : leads.length === 0 ? (
                        <div className="text-center text-[color:var(--ink-soft)] py-12">No leads found matching your criteria.</div>
                    ) : (
                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                            {leads.map((lead) => (
                                <div
                                    key={lead.lead_key}
                                    className={`border rounded-2xl p-5 shadow-sm transition cursor-pointer ${selectedLead?.lead_key === lead.lead_key ? 'border-[color:var(--accent)] bg-[rgba(255,255,255,0.04)]' : 'border-[color:var(--line)] bg-[rgba(255,255,255,0.02)] hover:border-[color:var(--accent)]'}`}
                                    onClick={() => openDrawer(lead)}
                                >
                                    <div className="flex justify-between items-start mb-2">
                                        <h3 className="font-semibold text-lg text-[color:var(--ink-strong)] line-clamp-1 pr-2" title={lead.maps_name || lead.business_name}>{lead.maps_name || lead.business_name}</h3>
                                        <span className={`px-2 py-1 flex-shrink-0 text-xs font-semibold uppercase tracking-wider rounded-md ${lead.outreach_score === 'high' ? 'bg-emerald-500/20 text-emerald-400' : lead.outreach_score === 'medium' ? 'bg-amber-500/20 text-amber-400' : 'bg-[rgba(255,255,255,0.1)] text-[color:var(--ink-soft)]'}`}>
                                            {lead.outreach_score?.toUpperCase() || 'NONE'}
                                        </span>
                                    </div>
                                    <div className="text-sm text-[color:var(--ink-soft)] mb-3 line-clamp-1">{[lead.municipio, lead.entidad].filter(Boolean).join(', ') || 'Unknown location'}</div>

                                    <div className="flex flex-wrap gap-2 text-xs mb-4">
                                        {lead.maps_verified === 1 && <span className="text-blue-400 font-medium">Maps✓</span>}
                                        {lead.maps_rating && <span className="text-amber-400">⭐ {lead.maps_rating}</span>}
                                        {lead.maps_rating && <span className="text-[color:var(--ink-soft)]">({lead.maps_total_reviews})</span>}
                                        {lead.ads_active === 1 && <span className="text-purple-400 font-medium">Ads: Active</span>}
                                    </div>

                                    <div className="flex justify-between items-center text-xs pt-3 border-t border-[color:var(--line)]">
                                        <span className={`px-2 py-1 rounded-full ${lead.outreach_status ? 'bg-blue-500/20 text-blue-400' : 'bg-[rgba(255,255,255,0.05)] text-[color:var(--ink-soft)]'}`}>
                                            {lead.outreach_status || 'Pending'}
                                        </span>
                                        <span className="text-[color:var(--ink-soft)] opacity-70">
                                            {lead.outreach_contacted_at ? new Date(lead.outreach_contacted_at).toLocaleDateString() : 'Not contacted'}
                                        </span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {hasNextPage && (
                        <div className="mt-8 flex justify-center">
                            <button
                                onClick={() => fetchNextPage()}
                                disabled={isFetchingNextPage}
                                className="px-6 py-2 rounded-xl border border-[color:var(--line)] text-sm font-semibold uppercase tracking-[0.14em] text-[color:var(--ink-soft)] transition hover:border-[color:var(--accent)] hover:text-[color:var(--accent)]"
                            >
                                {isFetchingNextPage ? 'Loading more...' : 'Load More'}
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* Right Side: Persistent Panel */}
            <div className="w-[450px] flex flex-col flex-none bg-[rgba(15,15,18,0.5)] border-l border-[color:var(--line)] shadow-2xl relative">
                {selectedLead ? (
                    <>
                        <div className="p-6 border-b border-[color:var(--line)] flex justify-between items-center bg-[rgba(255,255,255,0.02)]">
                            <h2 className="text-xl font-bold line-clamp-1 text-[color:var(--ink-strong)] pr-4">{selectedLead.maps_name || selectedLead.business_name}</h2>
                            <button className="text-[color:var(--ink-soft)] hover:text-[color:var(--accent)] transition text-sm flex-shrink-0" onClick={() => setSelectedLead(null)}>✕ Close</button>
                        </div>

                        <div className="flex-1 overflow-y-auto p-6 space-y-8 animate-in fade-in duration-200">
                            <section>
                                <h3 className="text-xs font-semibold text-[color:var(--ink-soft)] uppercase tracking-[0.2em] mb-3 flex justify-between items-center">
                                    Contacto / Social Links
                                    <div className="flex items-center gap-3">
                                        <button
                                            onClick={() => { patchMutation.mutate({ outreach_status: 'destacado' }); setSelectedLead({ ...selectedLead, outreach_status: 'destacado' } as Lead); }}
                                            className={`capitalize font-normal text-xs transition ${selectedLead.outreach_status === 'destacado' ? 'text-yellow-400' : 'text-zinc-500 hover:text-yellow-400'}`}
                                            title="Marcar como destacado"
                                        >★ Destacado</button>
                                        <button
                                            onClick={() => { patchMutation.mutate({ outreach_status: 'skip' }); setSelectedLead({ ...selectedLead, outreach_status: 'skip' } as Lead); }}
                                            className="text-zinc-500 hover:text-zinc-300 capitalize font-normal text-xs"
                                            title="Marcar como skip"
                                        >⏭ Skip</button>
                                        <button onClick={() => setIsEditingLinks(!isEditingLinks)} className="text-[color:var(--accent)] hover:underline capitalize font-normal border-b border-transparent">
                                            {isEditingLinks ? 'Cancel' : 'Edit Links'}
                                        </button>
                                    </div>
                                </h3>

                                {isEditingLinks ? (
                                    <div className="space-y-3 bg-[rgba(255,255,255,0.03)] p-4 rounded-xl border border-[color:var(--line)]">
                                        <div>
                                            <label className="text-xs text-[color:var(--ink-soft)] block mb-1">Instagram URL</label>
                                            <input className="w-full text-sm rounded-lg border border-[color:var(--line)] bg-[rgba(0,0,0,0.2)] px-3 py-2 text-white outline-none focus:border-[color:var(--accent)]" placeholder="https://instagram.com/..." value={draftIgUrl} onChange={e => setDraftIgUrl(e.target.value)} />
                                        </div>
                                        <div>
                                            <label className="text-xs text-[color:var(--ink-soft)] block mb-1">Facebook URL</label>
                                            <input className="w-full text-sm rounded-lg border border-[color:var(--line)] bg-[rgba(0,0,0,0.2)] px-3 py-2 text-white outline-none focus:border-[color:var(--accent)]" placeholder="https://facebook.com/..." value={draftFbUrl} onChange={e => setDraftFbUrl(e.target.value)} />
                                        </div>
                                        <div>
                                            <label className="text-xs text-[color:var(--ink-soft)] block mb-1">Website URL</label>
                                            <input className="w-full text-sm rounded-lg border border-[color:var(--line)] bg-[rgba(0,0,0,0.2)] px-3 py-2 text-white outline-none focus:border-[color:var(--accent)]" placeholder="https://..." value={draftWebUrl} onChange={e => setDraftWebUrl(e.target.value)} />
                                        </div>
                                        <button
                                            className="w-full py-2 bg-[color:var(--accent)]/10 text-[color:var(--accent)] border border-[color:var(--accent)] font-semibold rounded-lg text-sm transition hover:bg-[color:var(--accent)] hover:text-white mt-1"
                                            onClick={handleSaveOutreach}
                                            disabled={patchMutation.isPending}
                                        >
                                            {patchMutation.isPending ? 'Saving...' : 'Save Links'}
                                        </button>
                                    </div>
                                ) : (
                                    <div className="flex flex-wrap gap-2">
                                        {selectedLead.ig_url && <button className="px-3 py-1.5 rounded-lg border text-xs transition text-white border-transparent bg-gradient-to-tr from-[#fd5949] to-[#d6249f] hover:-translate-y-0.5 hover:shadow-lg font-medium" title="Instagram" onClick={() => { window.open(selectedLead.ig_url!, '_blank'); handleSocialClick('IG') }}>IG</button>}
                                        {selectedLead.fb_url && <button className="px-3 py-1.5 rounded-lg border text-xs transition text-white border-transparent bg-[#1877F2] hover:-translate-y-0.5 hover:bg-[#1877F2]/90 hover:shadow-lg font-medium" title="Facebook" onClick={() => { window.open(selectedLead.fb_url!, '_blank'); handleSocialClick('FB') }}>FB</button>}
                                        {selectedLead.maps_best_url && <button className="px-3 py-1.5 rounded-lg border text-xs transition text-zinc-900 border-transparent bg-white hover:-translate-y-0.5 hover:bg-zinc-100 font-medium hover:shadow-lg" title="Website" onClick={() => { window.open(selectedLead.maps_best_url!, '_blank'); handleSocialClick('web') }}>Web</button>}
                                        <button className="px-3 py-1.5 rounded-lg border text-xs transition text-white border-transparent bg-[#34A853] hover:-translate-y-0.5 hover:bg-[#34A853]/90 font-medium hover:shadow-lg" title="Google Maps" onClick={() => { window.open(`https://www.google.com/maps/place/?q=place_id:${selectedLead.maps_place_id}`, '_blank'); }}>🗺️</button>
                                        <button className="px-3 py-1.5 rounded-lg border text-xs transition text-white border-transparent bg-zinc-700 hover:bg-zinc-600 hover:-translate-y-0.5 hover:shadow-lg font-medium" onClick={() => { const q = `"${selectedLead.maps_name || selectedLead.business_name}" ${selectedLead.entidad || selectedLead.municipio || ''} site:instagram.com OR site:facebook.com`; window.open(`https://www.google.com/search?q=${encodeURIComponent(q)}`, '_blank'); }} title="Google Search">🔍</button>
                                        <button className="px-3 py-1.5 rounded-lg border text-xs transition text-white border-transparent bg-purple-700/80 hover:bg-purple-600 hover:-translate-y-0.5 hover:shadow-lg font-medium" onClick={() => { let url = ''; if (selectedLead.fb_url) { try { const handle = new URL(selectedLead.fb_url).pathname.replace(/\//g, '').split('?')[0]; url = `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=MX&search_type=page&q=${handle}`; } catch (e) { url = `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=MX&search_type=keyword_unordered&q=${encodeURIComponent(selectedLead.maps_name || selectedLead.business_name)}`; } } else { url = `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=MX&search_type=keyword_unordered&q=${encodeURIComponent(selectedLead.maps_name || selectedLead.business_name)}`; } window.open(url, '_blank'); }} title="Ads Library">📢</button>
                                        <button className="px-3 py-1.5 rounded-lg border text-xs transition text-white border-transparent bg-[#25D366] hover:bg-[#25D366]/90 hover:-translate-y-0.5 hover:shadow-lg font-medium" onClick={() => { if (selectedLead.wa_phone_mx) { window.open(`https://web.whatsapp.com/send?phone=${selectedLead.wa_phone_mx}`, '_blank'); } else { alert('No hay número telefónico disponible para este lead.'); } }} title={selectedLead.wa_phone_mx || 'Sin teléfono'}>💬</button>
                                    </div>
                                )}
                                {selectedLead.maps_verified === 1 && selectedLead.latitud && selectedLead.longitud && (
                                    <button
                                        className="w-full mt-2 py-2 bg-red-500/10 text-red-500 hover:bg-red-500/20 border border-red-500/20 font-semibold rounded-xl text-sm transition flex justify-center items-center gap-2"
                                        onClick={() => {
                                            if (confirm('¿Marcar este lugar de Maps como incorrecto? Esto borrará los datos incorrectos e intentará buscar manualmente por coordenadas.')) {
                                                patchMutation.mutate({
                                                    maps_verified: -1,
                                                    maps_place_id: "",
                                                    maps_name: "",
                                                    maps_best_url: "",
                                                    maps_rating: 0,
                                                    maps_total_reviews: 0
                                                });
                                                window.open(`https://www.google.com/maps/search/?api=1&query=${selectedLead.latitud},${selectedLead.longitud}`, '_blank');
                                            }
                                        }}
                                        disabled={patchMutation.isPending}
                                    >
                                        ❌ Wrong Maps? Unlink & Search Coords
                                    </button>
                                )}
                            </section>

                            <section>
                                <h3 className="text-xs font-semibold text-[color:var(--ink-soft)] uppercase tracking-[0.2em] mb-3">Ángulo</h3>
                                <textarea
                                    className="w-full text-sm rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)] min-h-[150px]"
                                    placeholder="Notes for the pitch angle..."
                                    value={draftAngle}
                                    onChange={e => setDraftAngle(e.target.value)}
                                />
                            </section>

                            <section>
                                <h3 className="text-xs font-semibold text-[color:var(--ink-soft)] uppercase tracking-[0.2em] mb-3">Notas</h3>
                                <textarea
                                    className="w-full text-sm rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)] min-h-[120px]"
                                    placeholder="Notas generales del lead..."
                                    value={draftNotes}
                                    onChange={e => setDraftNotes(e.target.value)}
                                />
                            </section>

                            <section>
                                <h3 className="text-xs font-semibold text-[color:var(--ink-soft)] uppercase tracking-[0.2em] mb-3">Acciones</h3>
                                <select
                                    value={draftStatus}
                                    onChange={e => setDraftStatus(e.target.value)}
                                    className="w-full mb-4 rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-[color:var(--ink-strong)] outline-none transition focus:border-[color:var(--accent)]"
                                >
                                    <option value="scheduled" className="bg-zinc-900 text-white">Scheduled</option>
                                    <option value="pending" className="bg-zinc-900 text-white">Pending</option>
                                    <option value="reviewed" className="bg-zinc-900 text-white">Reviewed</option>
                                    <option value="contacted" className="bg-zinc-900 text-white">Contacted</option>
                                    <option value="replied" className="bg-zinc-900 text-white">Replied</option>
                                    <option value="no_interest" className="bg-zinc-900 text-white">No Interest</option>
                                    <option value="destacado" className="bg-zinc-900 text-white">★ Destacado</option>
                                    <option value="skip" className="bg-zinc-900 text-white">Skip</option>

                                </select>
                                <button
                                    className="w-full px-6 py-3 rounded-xl border border-[color:var(--line)] bg-[rgba(255,255,255,0.03)] text-[color:var(--accent)] font-semibold uppercase tracking-[0.14em] transition hover:border-[color:var(--accent)] hover:bg-[color:var(--accent)]/10 disabled:opacity-50"
                                    onClick={handleSaveOutreach}
                                    disabled={patchMutation.isPending}
                                >
                                    {patchMutation.isPending ? 'Saving...' : 'Save & Close'}
                                </button>
                            </section>
                        </div>
                    </>
                ) : (
                    <div className="flex flex-col items-center justify-center h-full text-center px-8 animate-in fade-in duration-500">
                        <div className="w-16 h-16 bg-[rgba(255,255,255,0.02)] rounded-2xl border border-[color:var(--line)] flex items-center justify-center mb-6 shadow-inner">
                            <span className="text-2xl opacity-50">🎯</span>
                        </div>
                        <h3 className="text-lg font-[var(--font-display)] tracking-tight text-[color:var(--ink-strong)] mb-2">No Lead Selected</h3>
                        <p className="text-sm text-[color:var(--ink-soft)] leading-relaxed">Select a priority lead from the dashboard to review its deep enrichment data and execute your outreach protocol.</p>
                    </div>
                )}
            </div>
        </div>
    )
}
