'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Search, Compass, Calendar, MapPin, MessageCircle } from 'lucide-react'
import { useAuth } from '@/context/auth-context'
import { supabaseApi } from '@/lib/supabase-api'
import { api } from '@/lib/api-client'
import type { Trip } from '@/types/api'
import { Navbar } from '@/components/layout/navbar'
import { Toast } from './components/Toast'
import { ExploreTripCard } from './components/ExploreTripCard'
import { SaasTripCard } from '@/components/trips/SaasTripCard'
import { DashboardTrustSections } from '@/components/dashboard/DashboardTrustSections'
import {
  EXPLORE_CARDS,
  CATEGORY_PILLS,
  HERO_IMAGE,
  cloneTripHref,
  communityInviteToCard,
  type ExploreTripCardData,
} from '@/lib/explore-data'

export default function DashboardPage() {
  const router = useRouter()
  const { isAuthenticated, isReady, isLoading, user } = useAuth()

  const [trips, setTrips] = useState<Trip[]>([])
  const [tripsLoading, setTripsLoading] = useState(true)
  const [tripsError, setTripsError] = useState<string | null>(null)
  const [toast, setToast] = useState('')

  const [activeTab, setActiveTab] = useState<'explore' | 'mine'>('explore')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<string>('All Trips')
  const [liveInvites, setLiveInvites] = useState<ExploreTripCardData[]>([])

  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Trip | null>(null)

  useEffect(() => {
    if (isReady && !isAuthenticated && !isLoading) {
      router.replace('/login')
    }
  }, [isReady, isAuthenticated, isLoading, router])

  const loadUserTrips = async () => {
    setTripsLoading(true)
    setTripsError(null)
    try {
      const result = await supabaseApi.supabaseListTrips()
      setTrips(result.items || [])
    } catch (err) {
      setTripsError(err instanceof Error ? err.message : 'Failed to load trips')
    } finally {
      setTripsLoading(false)
    }
  }

  useEffect(() => {
    if (isAuthenticated) loadUserTrips()
  }, [isAuthenticated])

  // Load real user-published community trip invites (rendered first).
  const loadLiveInvites = async () => {
    try {
      const invites = await api.getCommunityInvites(100)
      setLiveInvites((Array.isArray(invites) ? invites : []).map(communityInviteToCard))
    } catch {
      // Non-fatal: the explore grid still shows demo templates.
      setLiveInvites([])
    }
  }

  useEffect(() => {
    if (isAuthenticated) loadLiveInvites()
  }, [isAuthenticated])

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 4000)
  }

  const handleDelete = async (tripId: string) => {
    const target = trips.find((t) => t.id === tripId)
    if (!target) return
    const remaining = trips.filter((t) => t.id !== tripId)
    setTrips(remaining)
    try {
      await supabaseApi.supabaseDeleteTrip(tripId)
      showToast('Trip deleted successfully.')
    } catch (err: unknown) {
      setTrips((t) => [target, ...t])
      const e = err as { status?: number; message?: string }
      const status = e?.status ? ` (HTTP ${e.status})` : ''
      showToast(`Failed to delete trip${status}: ${e?.message || 'Request failed'}`)
    }
  }

  const handleCardAction = (card: ExploreTripCardData) => {
    if (card.kind === 'curated') {
      router.push(cloneTripHref(card))
    } else {
      router.push('/community')
    }
  }

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase()
    // Real user-published trips first, then built-in demo templates.
    return [...liveInvites, ...EXPLORE_CARDS].filter((card) => {
      const matchesCategory =
        category === 'All Trips' || card.categories.includes(category)
      if (!matchesCategory) return false
      if (!q) return true
      const haystack = [card.title, card.destination, ...card.styles]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [search, category, liveInvites])

  if (!isReady || isLoading || !isAuthenticated) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center">
        <p className="text-xs text-ink-500 uppercase tracking-wider">Loading</p>
      </div>
    )
  }

  const displayName = user?.display_name?.trim() || 'Explorer'

  return (
    <div className="min-h-screen bg-white flex flex-col">
      <Navbar />

      {/* Floating World Chat quick-access dock (xl+ only, never overlaps cards) */}
      <button
        type="button"
        onClick={() => router.push('/community')}
        aria-label="Open World Chat — Live Traveler Lounge"
        className="fixed right-5 top-1/2 -translate-y-1/2 z-30 hidden xl:flex flex-col items-center gap-1.5 rounded-2xl border border-emerald-200 bg-white/90 px-3.5 py-3 text-emerald-700 shadow-card backdrop-blur-md transition-colors hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
      >
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
        </span>
        <MessageCircle size={20} />
        <span className="text-[10px] font-semibold uppercase tracking-wider [writing-mode:vertical-rl] rotate-180">
          World Chat
        </span>
      </button>

      {/* Full-bleed editorial hero banner */}
      <section
        className="relative w-full overflow-hidden"
        style={{
          backgroundImage: `linear-gradient(180deg, rgba(12,20,28,0.55) 0%, rgba(12,20,28,0.45) 55%, rgba(12,20,28,0.65) 100%), url("${HERO_IMAGE}")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8 py-16 sm:py-20 text-center">
          <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white drop-shadow-sm">
            Explore &amp; Upcoming Trips
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-sm sm:text-base text-white/90">
            Discover curated group journeys &amp; AI-crafted itineraries, or build your own
          </p>

          {/* Centered white search bar with orange Search button */}
          <form
            className="mx-auto mt-8 flex w-full max-w-2xl items-center gap-2 rounded-full bg-white p-1.5 shadow-card"
            onSubmit={(e) => e.preventDefault()}
            role="search"
          >
            <Search size={18} className="ml-3 shrink-0 text-ink-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search trips, destinations, or travel styles..."
              aria-label="Search trips, destinations, or travel styles"
              className="min-w-0 flex-1 bg-transparent px-1 py-2 text-sm text-ink-900 placeholder-ink-500 focus:outline-none"
            />
            <button
              type="submit"
              className="shrink-0 rounded-full bg-[#FF8832] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#f57a20] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8832] focus-visible:ring-offset-2"
            >
              Search
            </button>
          </form>

          {/* Quick category filter pills */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            {CATEGORY_PILLS.map((pill) => {
              const active = category === pill
              return (
                <button
                  key={pill}
                  type="button"
                  onClick={() => setCategory(pill)}
                  aria-pressed={active}
                  className={
                    active
                      ? 'rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-ink-900 shadow-sm'
                      : 'rounded-full border border-white/50 bg-white/10 px-4 py-1.5 text-xs font-medium text-white backdrop-blur-sm transition-colors hover:bg-white/20'
                  }
                >
                  {pill}
                </button>
              )
            })}
          </div>

          {/* Hero action bar: prominent forest-green Create Trip */}
          <div className="mt-8">
            <button
              type="button"
              onClick={() => router.push('/trips/new')}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white shadow-card transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
            >
              <Plus size={18} /> Create Trip
            </button>
          </div>
        </div>
      </section>

      {/* Main content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 lg:px-8 py-10">
        {/* Tab switcher */}
        <div className="mb-6 flex items-center justify-between gap-4">
          <div className="inline-flex rounded-xl bg-sand-100 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('explore')}
              aria-pressed={activeTab === 'explore'}
              className={
                activeTab === 'explore'
                  ? 'inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-ink-900 shadow-subtle'
                  : 'inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium text-ink-500 hover:text-ink-700'
              }
            >
              <Compass size={16} /> Explore Trips
            </button>
            {trips.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('mine')}
                aria-pressed={activeTab === 'mine'}
                className={
                  activeTab === 'mine'
                    ? 'inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-ink-900 shadow-subtle'
                    : 'inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium text-ink-500 hover:text-ink-700'
                }
              >
                <Calendar size={16} /> My Trips ({trips.length})
              </button>
            )}
          </div>

          {/* World Chat quick-access — fills the previously empty right half */}
          <button
            type="button"
            onClick={() => router.push('/community')}
            aria-label="World Chat — Live Traveler Lounge"
            className="group inline-flex items-center gap-2.5 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-800 shadow-subtle transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
          >
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </span>
            <MessageCircle size={16} />
            <span>World Chat</span>
            <span className="hidden md:inline text-emerald-600 font-normal">· Live Traveler Lounge</span>
          </button>
        </div>

        {activeTab === 'explore' ? (
          <section>
            <div className="mb-4 flex items-center gap-2">
              <h2 className="font-serif text-xl font-bold text-ink-900">
                {search.trim()
                  ? `Results for “${search.trim()}”`
                  : category === 'All Trips'
                    ? 'Curated & Community Trips'
                    : category}
              </h2>
              <span className="text-sm text-ink-400">({filteredCards.length})</span>
            </div>

            {filteredCards.length === 0 ? (
              <div className="glass-card p-12 text-center shadow-subtle">
                <p className="text-sm text-ink-500">
                  No trips match your search. Try another destination or category.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredCards.map((card) => (
                  <ExploreTripCard key={card.id} card={card} onAction={handleCardAction} />
                ))}
              </div>
            )}
          </section>
        ) : (
          <section>
            <div className="mb-4 flex items-center gap-2">
              <h2 className="font-serif text-xl font-bold text-ink-900">Your Trips</h2>
              <span className="text-sm text-ink-400">({trips.length})</span>
            </div>

            {tripsLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {[1, 2].map((i) => (
                  <div key={i} className="glass-card p-6 shadow-subtle animate-pulse">
                    <div className="h-4 bg-ink-200 rounded-xl w-3/4 mb-2" />
                    <div className="h-3 bg-ink-200 rounded-xl w-1/2 mb-4" />
                  </div>
                ))}
              </div>
            ) : tripsError ? (
              <div className="glass-card p-6 text-center shadow-subtle">
                <p className="text-sm text-ink-500">Failed to load trips: {tripsError}</p>
                <button
                  type="button"
                  onClick={loadUserTrips}
                  className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-terracotta-500 hover:text-terracotta-600"
                >
                  Retry
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {trips.map((trip) => (
                  <SaasTripCard
                    key={trip.id}
                    trip={trip}
                    ctaLabel="Open Workspace"
                    onOpen={() => router.push(`/trips/${trip.id}`)}
                    footer={
                      <div className="flex items-center justify-between gap-2 border-t border-ink-200/50 pt-2.5">
                        <button
                          type="button"
                          onClick={() => router.push(`/trips/new?edit=${trip.id}`)}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-forest-600 transition-colors hover:bg-forest-50 hover:text-forest-700"
                        >
                          <MapPin size={14} /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget(trip)
                            setIsDeleteConfirmOpen(true)
                          }}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-terracotta-600 transition-colors hover:bg-terracotta-50 hover:text-terracotta-700"
                        >
                          Delete
                        </button>
                      </div>
                    }
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {/* Traveler FAQ accordion + SaaS footer */}
        <div className="mt-12">
          <DashboardTrustSections />
        </div>

        <p className="mt-8 text-center text-sm text-ink-400">
          Welcome back, {displayName}. Where to next?
        </p>
      </main>

      {isDeleteConfirmOpen && deleteTarget && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-ink-900/30 backdrop-blur-sm"
          onClick={() => setIsDeleteConfirmOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Delete"
        >
          <div className="glass-card w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-2 font-serif text-lg font-bold text-ink-900">Delete Trip?</h3>
            <p className="mb-6 text-ink-500">
              Are you sure you want to delete{' '}
              <strong className="text-ink-900">&quot;{deleteTarget.title}&quot;</strong>? This
              action cannot be undone.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsDeleteConfirmOpen(false)}
                className="rounded-xl border border-ink-200 px-4 py-2 font-medium text-ink-700 transition-colors hover:bg-terracotta-50 hover:text-terracotta-600"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsDeleteConfirmOpen(false)
                  handleDelete(deleteTarget.id)
                }}
                className="rounded-xl bg-terracotta-500 px-4 py-2 font-bold text-white transition-colors hover:bg-terracotta-600"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      <Toast toast={toast} />
    </div>
  )
}