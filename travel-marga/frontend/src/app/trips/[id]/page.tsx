'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { api, ApiError } from '@/lib/api-client'
import type { Trip, Day, Activity } from '@/types/api'
import { Button } from '@/components/ui/button'
import {
  ArrowLeft,
  MapPin,
  Calendar,
  Users,
  Wallet,
  Sparkles,
  Plus,
  Trash2,
  Wand2,
  Clock,
  Loader2,
  Navigation,
  Route,
} from 'lucide-react'
import { InteractiveMap } from '@/components/workspace/interactive-map'
import { googleMapsUrl, hasCoordinates } from '@/lib/maps'

function formatDateRange(start: string, end: string): string {
  const s = new Date(`${start}T00:00:00`)
  const e = new Date(`${end}T00:00:00`)
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }
  return `${s.toLocaleDateString('en-US', opts)} – ${e.toLocaleDateString('en-US', opts)}`
}

function formatDayDate(date: string): string {
  const d = new Date(`${date}T00:00:00`)
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

function formatCost(minor: number, currency: string): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format((minor || 0) / 100)
}

function to12h(time: string): string {
  const [hRaw, mRaw] = (time || '00:00').split(':')
  let h = parseInt(hRaw, 10)
  if (Number.isNaN(h)) h = 0
  const m = mRaw ?? '00'
  const suffix = h >= 12 ? 'PM' : 'AM'
  h = h % 12 || 12
  return `${String(h).padStart(2, '0')}:${m} ${suffix}`
}

function timeSlot(start: string, durationMin: number): string {
  const [hRaw, mRaw] = (start || '00:00').split(':')
  let h = parseInt(hRaw, 10)
  let m = parseInt(mRaw, 10)
  if (Number.isNaN(h)) h = 0
  if (Number.isNaN(m)) m = 0
  const total = h * 60 + m + (durationMin || 0)
  const eh = Math.floor(total / 60) % 24
  const em = total % 60
  return `${to12h(start)} - ${to12h(`${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`)}`
}

const PACE_LABELS: Record<string, string> = {
  relaxed: 'Relaxed',
  moderate: 'Moderate',
  fast: 'Fast',
}

const TRIP_STYLE_LABELS: Record<string, string> = {
  adventurous: 'Adventurous',
  comfortable: 'Comfortable',
  'budget-backpacker': 'Budget Backpacker',
  luxury: 'Luxury',
  cultural: 'Cultural',
  shopping: 'Shopping',
  family: 'Family',
  relaxed: 'Relaxed',
}

const MAX_PLACES_OPTIONS = [2, 3, 4, 5, 6]

function preferencesRecord(raw: unknown): Record<string, unknown> {
  if (Array.isArray(raw)) return { trip_style: raw }
  if (typeof raw === 'string') return { trip_style: raw }
  if (raw && typeof raw === 'object') return raw as Record<string, unknown>
  return {}
}

function maxPlacesFromPreferences(raw: unknown): number {
  const prefs = preferencesRecord(raw)
  const saved = Number(prefs.max_places_per_day ?? prefs.places_per_day)
  return MAX_PLACES_OPTIONS.includes(saved) ? saved : 4
}

export default function TripDetailPage() {
  const params = useParams<{ id: string }>()
  const tripId = params?.id || ''

  const [trip, setTrip] = useState<Trip | null>(null)
  const [days, setDays] = useState<Day[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [generationWarning, setGenerationWarning] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [isGenerating, setIsGenerating] = useState(false)
  const [generateError, setGenerateError] = useState<string | null>(null)
  const [optimizingDay, setOptimizingDay] = useState<string | null>(null)
  const [addingToDay, setAddingToDay] = useState<string | null>(null)
  const [maxPlacesPerDay, setMaxPlacesPerDay] = useState(4)

  const loadItinerary = useCallback(async () => {
    setLoadError(null)
    try {
      const it = await api.getItinerary(tripId)
      const loadedDays = it?.current_version?.days
      setDays(Array.isArray(loadedDays) ? loadedDays : [])
    } catch (err) {
      // A failed/missing itinerary response must not crash the page. Show the
      // backend message instead of silently pretending there are no days.
      setLoadError(err instanceof Error ? err.message : 'Failed to load itinerary')
      setDays([])
    }
  }, [tripId])

  const loadAll = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const t = await api.getTrip(tripId).catch(() => null)
      if (!t) {
        setLoadError('Trip not found')
        return
      }
      setTrip(t)
      setMaxPlacesPerDay(maxPlacesFromPreferences(t.preferences))
      await loadItinerary()
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load trip')
    } finally {
      setLoading(false)
    }
  }, [tripId, loadItinerary])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  // One-shot banner handed off from /trips/new when the trip was created but
  // AI generation failed. The trip is safe here; the user can retry below.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('travel-marga_generation_warning')
      if (!raw) return
      sessionStorage.removeItem('travel-marga_generation_warning')
      const warning = JSON.parse(raw) as { tripId?: string; message?: string }
      if ((!warning.tripId || warning.tripId === tripId) && warning.message) {
        setGenerationWarning(warning.message)
      }
    } catch {
      // Ignore malformed/unavailable storage; the page still loads normally.
    }
  }, [tripId])

  const handleGenerate = useCallback(async () => {
    setIsGenerating(true)
    setGenerateError(null)
    try {
      await api.generateItinerary(tripId, { max_places_per_day: maxPlacesPerDay })
      await loadItinerary()
    } catch (err) {
      // ApiError carries the backend's readable `detail`; log as a warning so
      // an expected API failure never becomes an unhandled Next.js overlay.
      const message =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Failed to generate itinerary. Please try again.'
      console.warn('Generate itinerary failed:', err)
      setGenerateError(message)
    } finally {
      setIsGenerating(false)
    }
  }, [tripId, loadItinerary, maxPlacesPerDay])

  // Auto-generate once when arriving with no itinerary (e.g. from trip creation).
  const autoGenRef = useRef(false)
  useEffect(() => {
    if (!loading && trip && (days ?? []).length === 0 && !autoGenRef.current) {
      autoGenRef.current = true
      handleGenerate()
    }
  }, [loading, trip, days, handleGenerate])

  const handleAddLocation = useCallback(
    async (dayId: string) => {
      setAddingToDay(dayId)
      setActionError(null)
      try {
        // Use the backend (service role) instead of direct browser writes so
        // Supabase RLS cannot reject inserts into trip-owned tables.
        await api.addActivity(tripId, dayId, {
          name: 'New Place',
          category: 'sightseeing',
          start_time: '10:00',
          duration_min: 60,
          estimated_cost_minor: 0,
          location_name: '',
          notes: '',
        })
        await loadItinerary()
      } catch (err) {
        console.error('Add location failed:', err)
        setActionError(err instanceof Error ? err.message : 'Failed to add location')
      } finally {
        setAddingToDay(null)
      }
    },
    [tripId, loadItinerary]
  )

  const handleDelete = useCallback(
    async (activityId: string) => {
      setActionError(null)
      try {
        await api.deleteActivity(tripId, activityId)
        await loadItinerary()
      } catch (err) {
        console.error('Delete activity failed:', err)
        setActionError(err instanceof Error ? err.message : 'Failed to delete activity')
      }
    },
    [tripId, loadItinerary]
  )

  const handleOptimizeDay = useCallback(
    async (dayId: string) => {
      setOptimizingDay(dayId)
      setActionError(null)
      try {
        await api.optimizeDay(tripId, dayId, { instruction: 'Rebalance this day schedule' })
        await loadItinerary()
      } catch (err) {
        console.error('Optimize day failed:', err)
        setActionError(err instanceof Error ? err.message : 'Failed to optimize day')
      } finally {
        setOptimizingDay(null)
      }
    },
    [tripId, loadItinerary]
  )

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-terracotta-200 border-t-terracotta-500 animate-spin" />
          <span className="text-sm text-ink-500">Loading trip…</span>
        </div>
      </div>
    )
  }

  if (!trip) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas">
        <div className="flex flex-col items-center gap-3">
          <p className="text-sm text-ink-500">{loadError || 'Trip not found'}</p>
          <Link href="/dashboard" className="text-terracotta-600 text-sm font-medium hover:underline">
            Back to Dashboard
          </Link>
        </div>
      </div>
    )
  }

  // Preferences arrive as a dict, a list of styles or a plain style string.
  const prefs = preferencesRecord(trip.preferences)
  const paceLabel = PACE_LABELS[String(prefs.pace || '')] || ''
  const rawStyle = prefs.trip_style ?? prefs.style
  const styleList: string[] = (Array.isArray(rawStyle) ? rawStyle : rawStyle ? [rawStyle] : [])
    .map((s: unknown) => String(s ?? '').trim())
    .filter(Boolean)
  const styleLabel = (styleList ?? []).length
    ? styleList
        .map((s) => {
          const key = s.toLowerCase().replace(/[\s_]+/g, '-')
          return TRIP_STYLE_LABELS[key] || s
        })
        .join(' & ')
    : paceLabel
  const dayList: Day[] = Array.isArray(days) ? days : []

  const paceSelector = (
    <div className="inline-flex items-center gap-2 rounded-full border border-ink-200 bg-[var(--surface-solid)]/80 px-2 py-1 shadow-subtle backdrop-blur-md">
      <span className="pl-1 text-[11px] font-semibold uppercase tracking-wide text-ink-500">
        Places/day
      </span>
      <div className="flex items-center gap-1" role="group" aria-label="Max places per day">
        {MAX_PLACES_OPTIONS.map((count) => {
          const active = maxPlacesPerDay === count
          return (
            <button
              key={count}
              type="button"
              aria-pressed={active}
              onClick={() => setMaxPlacesPerDay(count)}
              className={`h-7 w-7 rounded-full text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-500 ${
                active
                  ? 'bg-gradient-to-r from-terracotta-500 to-terracotta-400 text-white shadow-card'
                  : 'text-ink-500 hover:bg-forest-50 hover:text-forest-700'
              }`}
            >
              {count}
            </button>
          )
        })}
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-canvas">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-terracotta-600 transition-colors mb-6"
        >
          <ArrowLeft size={16} /> Back to Dashboard
        </Link>

        {/* Clean Trip Header */}
        <header className="mb-8">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="min-w-0">
              <h1 className="font-serif text-3xl sm:text-4xl font-bold text-ink-900 leading-tight">
                {trip.title}
              </h1>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-600">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin size={15} className="text-terracotta-500" />
                  {trip.destination}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar size={15} className="text-terracotta-500" />
                  {formatDateRange(trip.start_date, trip.end_date)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Users size={15} className="text-terracotta-500" />
                  {trip.travelers} traveler{trip.travelers === 1 ? '' : 's'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Wallet size={15} className="text-terracotta-500" />
                  {formatCost(trip.budget_minor, trip.currency)} budget
                </span>
                {styleLabel ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-terracotta-50 text-terracotta-700 border border-terracotta-100 text-xs font-semibold">
                    <Sparkles size={12} /> {styleLabel} trip style
                  </span>
                ) : null}
              </div>
            </div>
            {(dayList ?? []).length > 0 ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                {paceSelector}
                <Button
                  onClick={handleGenerate}
                  disabled={isGenerating}
                  variant="secondary"
                  className="flex-shrink-0"
                >
                  {isGenerating ? (
                    <span className="flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" /> Regenerating…
                    </span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4" /> Regenerate AI Plan
                    </span>
                  )}
                </Button>
              </div>
            ) : null}
          </div>
        </header>

        {generationWarning ? (
          <div
            role="alert"
            className="mb-6 flex items-start gap-2 rounded-lg border border-terracotta-200 bg-terracotta-50 px-4 py-3 text-sm text-terracotta-800"
          >
            <span className="flex-1">{generationWarning}</span>
            <button
              type="button"
              onClick={() => setGenerationWarning(null)}
              className="text-terracotta-600 hover:text-terracotta-800 font-semibold"
              aria-label="Dismiss generation warning"
            >
              ×
            </button>
          </div>
        ) : null}

        {loadError ? (
          <div
            role="alert"
            className="mb-6 flex items-start gap-2 rounded-lg border border-terracotta-200 bg-terracotta-50 px-4 py-3 text-sm text-terracotta-700"
          >
            <span className="font-semibold">Could not load itinerary:</span>
            <span className="flex-1">{loadError}</span>
          </div>
        ) : null}

        {actionError ? (
          <div
            role="alert"
            className="mb-6 flex items-start gap-2 rounded-lg border border-terracotta-200 bg-terracotta-50 px-4 py-3 text-sm text-terracotta-700"
          >
            <span className="font-semibold">Action failed:</span>
            <span className="flex-1">{actionError}</span>
          </div>
        ) : null}

        {generateError ? (
          <div
            role="alert"
            className="mb-6 flex items-start gap-2 rounded-lg border border-terracotta-200 bg-terracotta-50 px-4 py-3 text-sm text-terracotta-700"
          >
            <span className="font-semibold">Generation failed:</span>
            <span className="flex-1">{generateError}</span>
            <button
              type="button"
              onClick={() => setGenerateError(null)}
              className="text-terracotta-500 hover:text-terracotta-700 font-semibold"
              aria-label="Dismiss generation error"
            >
              ×
            </button>
          </div>
        ) : null}

        {isGenerating && (dayList ?? []).length === 0 ? (
          <div className="mb-6 flex items-center gap-2 rounded-lg border border-terracotta-100 bg-terracotta-50 px-4 py-3 text-sm text-terracotta-700">
            <Loader2 className="w-4 h-4 animate-spin" />
            Generating your day-by-day itinerary with AI…
          </div>
        ) : null}

        {(dayList ?? []).length === 0 ? (
          /* No itinerary yet */
          <div className="glass-card p-10 text-center">
            <div className="mx-auto w-14 h-14 rounded-full bg-terracotta-100 flex items-center justify-center mb-4">
              <Sparkles size={26} className="text-terracotta-600" />
            </div>
            <h2 className="text-xl font-bold text-ink-900 mb-2">No itinerary yet</h2>
            <p className="text-ink-500 text-sm mb-6 max-w-md mx-auto">
              Generate a complete day-by-day plan with AI, tailored to your destination, budget, and
              travel style.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              {paceSelector}
              <Button onClick={handleGenerate} disabled={isGenerating} variant="terracotta" size="lg">
                {isGenerating ? (
                  <span className="flex items-center gap-2">
                    Generating… <Sparkles className="w-4 h-4 animate-spin" />
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4" /> Generate AI Itinerary Now
                  </span>
                )}
              </Button>
            </div>
          </div>
        ) : (
          /* Day-by-day plan */
          <div className="space-y-8">
            {dayList.map((day) => {
              const activities = Array.isArray(day?.activities) ? day.activities : []
              const dayCost = activities.reduce(
                (sum, a) => sum + (a.estimated_cost_minor || 0),
                0
              )
              const orderedActivities = activities
                .slice()
                .sort((a, b) => a.position - b.position)
              const verifiedActivities = orderedActivities.filter(
                (a) => hasCoordinates(a) && !a.location_unverified
              )
              const mappedActivities = verifiedActivities.length
                ? verifiedActivities
                : orderedActivities.filter((a) => hasCoordinates(a))
              return (
                <section key={day.id} className="glass-card overflow-hidden">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-5 py-4 border-b border-ink-100 bg-sand-50">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="font-serif text-lg font-bold text-ink-900">Day {day.day_index}</h2>
                        <span className="text-xs text-ink-500 inline-flex items-center gap-1">
                          <Calendar size={12} /> {formatDayDate(day.date)}
                        </span>
                      </div>
                      {day.theme ? <p className="text-sm text-ink-600 mt-0.5">{day.theme}</p> : null}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-ink-500">
                        Est. <span className="font-semibold text-ink-800">{formatCost(dayCost, trip.currency)}</span>
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleOptimizeDay(day.id)}
                        disabled={optimizingDay === day.id}
                      >
                        {optimizingDay === day.id ? (
                          <span className="flex items-center gap-1.5">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Optimizing…
                          </span>
                        ) : (
                          <span className="flex items-center gap-1.5">
                            <Wand2 className="w-3.5 h-3.5" /> AI Optimize Day
                          </span>
                        )}
                      </Button>
                    </div>
                  </div>

                  <ol className="divide-y divide-ink-100">
                    {orderedActivities.map((act: Activity) => (
                        <li key={act.id} className="px-5 py-4 flex items-start gap-4 transition-colors hover:bg-[var(--surface-soft)]/50">
                          <div className="hidden sm:flex items-center gap-1.5 text-xs font-medium text-terracotta-600 bg-terracotta-50 border border-terracotta-100 rounded-lg px-2.5 py-1.5 whitespace-nowrap mt-0.5">
                            <Clock size={13} />
                            {timeSlot(act.start_time, act.duration_min)}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-ink-900">{act.name}</span>
                              <span className="text-[10px] uppercase tracking-wide font-bold text-ink-500 bg-sand-100 border border-ink-200 rounded-full px-2 py-0.5">
                                {act.category}
                              </span>
                              {act.location_unverified ? (
                                <span className="text-[10px] font-semibold text-terracotta-600 bg-terracotta-50 border border-terracotta-100 rounded-full px-2 py-0.5">
                                  Approximate pin
                                </span>
                              ) : null}
                            </div>
                            <div className="sm:hidden text-xs text-terracotta-600 mt-1 inline-flex items-center gap-1">
                              <Clock size={12} /> {timeSlot(act.start_time, act.duration_min)}
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-forest-100 bg-forest-50 px-2.5 py-1 text-xs font-medium text-forest-700">
                                <MapPin size={12} className="shrink-0 text-forest-500" />
                                <span className="truncate">{act.location_name || 'Address unavailable'}</span>
                              </span>
                              <a
                                href={googleMapsUrl(act)}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Open ${act.name} in Google Maps`}
                                className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-forest-500 to-forest-400 px-2.5 py-1 text-[11px] font-semibold text-white transition-transform hover:-translate-y-0.5 hover:from-forest-600 hover:to-forest-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-500"
                              >
                                <Navigation size={12} /> Navigate
                              </a>
                            </div>
                            {act.notes ? <p className="text-sm text-ink-500 mt-2">{act.notes}</p> : null}
                          </div>
                          <div className="flex items-center gap-3 flex-shrink-0">
                            <span className="text-sm font-semibold text-ink-800">
                              {formatCost(act.estimated_cost_minor, trip.currency)}
                            </span>
                            <button
                              onClick={() => handleDelete(act.id)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-terracotta-500 hover:text-terracotta-700 hover:bg-terracotta-50 px-2 py-1 rounded transition-colors"
                              aria-label={`Delete ${act.name}`}
                            >
                              <Trash2 size={14} /> Delete
                            </button>
                          </div>
                        </li>
                      ))}
                  </ol>

                  {mappedActivities.length > 0 ? (
                    <div className="px-5 py-4 border-t border-ink-100 bg-[var(--surface-soft)]/40">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-700">
                          <Route size={14} className="text-forest-500" /> Day route
                        </span>
                        <span className="text-[11px] text-ink-500">
                          {mappedActivities.length} mapped stop{mappedActivities.length === 1 ? '' : 's'}
                          {verifiedActivities.length !== mappedActivities.length ? ' · some approximate' : ''}
                        </span>
                      </div>
                      <InteractiveMap
                        activities={mappedActivities}
                        className="border-[var(--border-soft)] bg-[var(--surface-solid)]/70 dark:bg-[#181615]/70"
                      />
                    </div>
                  ) : null}

                  <div className="px-5 py-3 border-t border-ink-100 bg-canvas">
                    <button
                      onClick={() => handleAddLocation(day.id)}
                      disabled={addingToDay === day.id}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-terracotta-600 hover:text-terracotta-700 disabled:opacity-60"
                    >
                      {addingToDay === day.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Plus size={16} />
                      )}
                      + Add Location
                    </button>
                  </div>
                </section>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}