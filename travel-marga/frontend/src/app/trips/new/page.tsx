'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { api, ApiError } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { Navbar } from '@/components/layout/navbar'
import { HERO_IMAGE } from '@/lib/explore-data'
import { useDestinationImage } from '@/lib/destination-images'
import {
  Calendar,
  CalendarDays,
  Users,
  Sparkles,
  MapPin,
  ChevronRight,
  X,
  ArrowLeft,
  ShieldCheck,
  UserCheck,
  Wallet,
  Clock,
  Route,
  Sun,
  CloudSun,
  CheckCircle2,
} from 'lucide-react'

const TRIP_STYLES = [
  { id: 'comfortable', label: 'Comfortable', description: 'Relaxed pace, quality stays', pace: 'relaxed' as const },
  { id: 'adventurous', label: 'Adventurous', description: 'Outdoor thrills, hidden gems', pace: 'fast' as const },
  { id: 'shopping', label: 'Shopping', description: 'Markets, malls, boutiques', pace: 'moderate' as const },
  { id: 'cultural', label: 'Cultural', description: 'Museums, heritage, traditions', pace: 'relaxed' as const },
  { id: 'luxury', label: 'Luxury', description: 'Premium experiences, fine dining', pace: 'moderate' as const },
  { id: 'family', label: 'Family', description: 'Kid-friendly, relaxed pacing', pace: 'relaxed' as const },
  { id: 'budget-backpacker', label: 'Budget Backpacker', description: 'Affordable, public transit', pace: 'moderate' as const },
] as const

const MAX_PLACES_OPTIONS = [2, 3, 4, 5, 6] as const

const GROUP_PREFS = [
  { id: 'both', label: 'Both', Icon: Users, active: 'border-forest-500 bg-forest-500 text-white' },
  { id: 'ladies_only', label: 'Ladies Only', Icon: ShieldCheck, active: 'border-terracotta-500 bg-terracotta-500 text-white' },
  { id: 'gents_only', label: 'Gents Only', Icon: UserCheck, active: 'border-ink-900 bg-ink-900 text-white' },
] as const

const CURRENCIES = [
  { code: 'USD', symbol: '$', label: 'US Dollar' },
  { code: 'EUR', symbol: '€', label: 'Euro' },
  { code: 'GBP', symbol: '£', label: 'British Pound' },
  { code: 'INR', symbol: '₹', label: 'Indian Rupee' },
  { code: 'CAD', symbol: 'C$', label: 'Canadian Dollar' },
  { code: 'AUD', symbol: 'A$', label: 'Australian Dollar' },
  { code: 'JPY', symbol: '¥', label: 'Japanese Yen' },
  { code: 'SGD', symbol: 'S$', label: 'Singapore Dollar' },
  { code: 'THB', symbol: '฿', label: 'Thai Baht' },
] as const

interface TripTemplate {
  title: string
  destination: string
  trip_style: string[]
  must_include_locations: string[]
  max_places_per_day?: number
}

// Curated ready-made getaways cloned in one click from the dashboard.
const TRIP_TEMPLATES: Record<string, TripTemplate> = {
  goa: {
    title: 'Goa Coastal Escape',
    destination: 'Goa, India',
    trip_style: ['comfortable', 'beach'],
    must_include_locations: ['Baga Beach', 'Fort Aguada', 'Anjuna Flea Market'],
    max_places_per_day: 4,
  },
  gokarna: {
    title: 'Gokarna Beach & Temple Trail',
    destination: 'Gokarna, India',
    trip_style: ['budget', 'spiritual'],
    must_include_locations: ['Om Beach', 'Mahabaleshwar Temple', 'Paradise Beach'],
    max_places_per_day: 3,
  },
  coorg: {
    title: 'Coorg Coffee & Mist Retreat',
    destination: 'Coorg, India',
    trip_style: ['nature', 'comfortable'],
    must_include_locations: ['Abbey Falls', 'Dubare Elephant Camp', 'Mandalpatti'],
    max_places_per_day: 3,
  },
}

interface TripFormData {
  title: string
  destination: string
  start_date: string
  end_date: string
  travelers: number | ''
  budget_minor: number | ''
  currency: string
  trip_style: string[]
  must_include_locations: string[]
  max_places_per_day: number
  group_preference: 'both' | 'ladies_only' | 'gents_only'
}

const inputCls =
  'w-full rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 placeholder:text-ink-400 focus:border-forest-500 focus:outline-none focus:ring-2 focus:ring-forest-500/20'

function fmtShortDate(s: string): string {
  if (!s) return ''
  try {
    return new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  } catch {
    return ''
  }
}

export default function NewTripPage() {
  const router = useRouter()

  const [form, setForm] = useState<TripFormData>({
    title: '',
    destination: '',
    start_date: '',
    end_date: '',
    travelers: '',
    budget_minor: '',
    currency: '',
    trip_style: [],
    must_include_locations: [],
    max_places_per_day: 4,
    group_preference: 'both',
  })

  const [selectedStyles, setSelectedStyles] = useState<string[]>([])
  const [isCreating, setIsCreating] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mustIncludeInput, setMustIncludeInput] = useState('')
  const [createdTripId, setCreatedTripId] = useState<string | null>(null)
  const [editId, setEditId] = useState<string | null>(null)
  const [loadingEdit, setLoadingEdit] = useState(false)
  const [summaryImgFailed, setSummaryImgFailed] = useState(false)

  // Edit mode: `/trips/new?edit={tripId}` pre-fills the form from the existing
  // trip so editing uses the exact same full-page layout as creating.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('edit')
    if (!id) return
    setEditId(id)
    setLoadingEdit(true)
    api
      .getTrip(id)
      .then((t) => {
        const prefs = (t.preferences || {}) as Record<string, unknown>
        const mustInclude = Array.isArray(prefs.must_include_locations)
          ? (prefs.must_include_locations as string[])
          : []
        const savedPacing = Number(prefs.max_places_per_day ?? prefs.places_per_day)
        const maxPlacesPerDay = (MAX_PLACES_OPTIONS as readonly number[]).includes(savedPacing)
          ? savedPacing
          : 4
        const savedGroup = prefs.group_preference
        const groupPreference: TripFormData['group_preference'] =
          savedGroup === 'ladies_only' || savedGroup === 'gents_only' ? savedGroup : 'both'
        setForm({
          title: t.title ?? '',
          destination: t.destination ?? '',
          start_date: t.start_date ?? '',
          end_date: t.end_date ?? '',
          travelers: t.travelers ?? '',
          budget_minor: t.budget_minor ?? '',
          currency: t.currency ?? '',
          trip_style: (Array.isArray(prefs.trip_style)
            ? prefs.trip_style
            : prefs.trip_style
              ? [String(prefs.trip_style)]
              : []) as string[],
          must_include_locations: mustInclude,
          max_places_per_day: maxPlacesPerDay,
          group_preference: groupPreference,
        })
        setSelectedStyles(
          (Array.isArray(prefs.trip_style)
            ? prefs.trip_style
            : prefs.trip_style
              ? [String(prefs.trip_style)]
              : []) as string[]
        )
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Failed to load trip for editing')
      )
      .finally(() => setLoadingEdit(false))
  }, [])

  // Template mode: `/trips/new?template={id}` pre-fills the form from a curated
  // ready-made getaway so a traveler can clone it in one click.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('template')
    if (!id) return
    const tpl = TRIP_TEMPLATES[id]
    if (!tpl) return
    setForm((f) => ({
      ...f,
      title: tpl.title,
      destination: tpl.destination,
      trip_style: tpl.trip_style,
      must_include_locations: tpl.must_include_locations,
      max_places_per_day: tpl.max_places_per_day ?? f.max_places_per_day,
    }))
    setSelectedStyles(tpl.trip_style)
  }, [])

  // Clone mode: `/trips/new?destination=...&days=...&budget=...&title=...`
  // pre-fills the form from an Explore card so a traveler can clone a curated
  // package (destination / days / budget) in one click.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const destination = params.get('destination')
    if (!destination) return
    const days = Math.max(1, parseInt(params.get('days') || '1', 10) || 1)
    const budget = params.get('budget')
    const currency = params.get('currency') || 'INR'
    const title = params.get('title') || ''
    const style = (params.get('style') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const iso = (d: Date) => d.toISOString().split('T')[0]
    const start = new Date()
    const end = new Date()
    end.setDate(start.getDate() + days - 1)
    setForm((f) => ({
      ...f,
      title,
      destination,
      currency,
      budget_minor: budget ? Number(budget) : f.budget_minor,
      start_date: iso(start),
      end_date: iso(end),
      trip_style: style,
    }))
    if (style.length > 0) setSelectedStyles(style)
  }, [])

  const today = new Date().toISOString().split('T')[0]

  const numDays = useMemo(() => {
    if (!form.start_date || !form.end_date) return 1
    const start = new Date(form.start_date)
    const end = new Date(form.end_date)
    return Math.max(Math.ceil((end.getTime() - start.getTime()) / 86400000) + 1, 1)
  }, [form.start_date, form.end_date])

  const numNights = Math.max(numDays - 1, 0)
  const durationLabel = `${numDays} Day${numDays === 1 ? '' : 's'} · ${numNights} Night${numNights === 1 ? '' : 's'}`

  const travelersCount = form.travelers === '' ? 1 : Number(form.travelers)
  const budgetValue = typeof form.budget_minor === 'number' ? form.budget_minor : 0
  const currencySymbol =
    CURRENCIES.find((c) => c.code === form.currency)?.symbol || form.currency || '₹'
  const perPersonPerDay =
    budgetValue > 0 && numDays > 0 && travelersCount > 0
      ? budgetValue / numDays / travelersCount
      : 0

  const dateRangeLabel =
    form.start_date && form.end_date
      ? `${fmtShortDate(form.start_date)} – ${fmtShortDate(form.end_date)}`
      : 'Dates not set'

  const destinationPhoto = useDestinationImage(form.destination)
  useEffect(() => {
    setSummaryImgFailed(false)
  }, [destinationPhoto])

  const handleStyleSelect = (styleId: string) => {
    setSelectedStyles((prev) => {
      const next = prev.includes(styleId)
        ? prev.filter((s) => s !== styleId)
        : [...prev, styleId]
      setForm((f) => ({ ...f, trip_style: next }))
      return next
    })
  }

  const handleAddMustInclude = () => {
    const loc = mustIncludeInput.trim()
    if (!loc || form.must_include_locations.includes(loc)) return
    setForm((prev) => ({
      ...prev,
      must_include_locations: [...prev.must_include_locations, loc],
    }))
    setMustIncludeInput('')
  }

  const handleRemoveMustInclude = (loc: string) => {
    setForm((prev) => ({
      ...prev,
      must_include_locations: prev.must_include_locations.filter((l) => l !== loc),
    }))
  }

  const handleSubmit = useCallback(async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (isCreating || isGenerating) return
    setError(null)

    const travelers = form.travelers === '' ? 1 : Number(form.travelers)
    // The backend requires ``budget_minor > 0`` (422 otherwise). When the field
    // is left blank, fall back to a sensible default instead of sending 0.
    const parsedBudget = form.budget_minor === '' ? NaN : Number(form.budget_minor)
    const budgetMinor =
      Number.isFinite(parsedBudget) && parsedBudget > 0 ? Math.round(parsedBudget) : 100000
    const currency = form.currency.trim() || 'USD'
    const tripStyle = form.trip_style.length > 0 ? form.trip_style : ['comfortable']

    const pace = TRIP_STYLES.find((s) => s.id === tripStyle[0])?.pace ?? 'moderate'
    const preferences = {
      pace,
      trip_style: tripStyle,
      must_include_locations: form.must_include_locations,
      interests: form.must_include_locations,
      max_places_per_day: form.max_places_per_day,
      group_preference: form.group_preference,
    }

    // Edit mode: update the existing trip and return to its detail page.
    if (editId) {
      setIsCreating(true)
      try {
        await api.updateTrip(editId, {
          title: form.title,
          destination: form.destination,
          start_date: form.start_date,
          end_date: form.end_date,
          travelers,
          budget_minor: budgetMinor,
          currency,
          preferences,
          max_places_per_day: form.max_places_per_day,
        })
        router.push(`/trips/${editId}`)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update trip')
      } finally {
        setIsCreating(false)
      }
      return
    }

    // Step 1: create the trip (once). Reuse on retry so we never create duplicates.
    let tripId = createdTripId
    if (!tripId) {
      setIsCreating(true)
      try {
        const trip = await api.createTrip({
          title: form.title,
          destination: form.destination,
          start_date: form.start_date,
          end_date: form.end_date,
          travelers,
          budget_minor: budgetMinor,
          currency,
          preferences,
          max_places_per_day: form.max_places_per_day,
        })
        tripId = trip.id
        setCreatedTripId(trip.id)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create trip')
        return
      } finally {
        setIsCreating(false)
      }
    }

    // Step 2: generate the full AI itinerary within budget. The trip already
    // exists at this point, so a generation failure must never strand the user
    // on this page or surface as an unhandled Next.js error overlay.
    setIsGenerating(true)
    try {
      await api.generateItinerary(tripId, {
        destination: form.destination,
        start_date: form.start_date,
        end_date: form.end_date,
        travelers,
        budget_minor: budgetMinor,
        currency,
        preferences,
        max_places_per_day: form.max_places_per_day,
      })
    } catch (err) {
      // ApiError carries the backend's readable message (status included).
      const message =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'AI itinerary generation failed.'
      const generationError = `Your trip was created, but AI itinerary generation failed: ${message} You can retry generation on the trip page.`
      console.warn('Generate itinerary failed:', err)
      setError(generationError)
      // The redirect unmounts this page, so hand the banner off to the trip
      // detail page via sessionStorage (one-shot, cleared after display).
      try {
        sessionStorage.setItem(
          'travel-marga_generation_warning',
          JSON.stringify({ tripId, message: generationError })
        )
      } catch {
        // Storage can be unavailable (private mode); the redirect still works.
      }
    } finally {
      setIsGenerating(false)
    }

    // Step 3: always go to the saved trip so the user can retry generation.
    // A failed generation leaves the trip with no itinerary, and the detail
    // page already offers the "Generate AI Itinerary" action.
    router.push(`/trips/${tripId}`)
  }, [form, router, isCreating, isGenerating, createdTripId, editId])

  if (loadingEdit) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-terracotta-200 border-t-terracotta-500 animate-spin" />
          <span className="text-sm text-ink-500">Loading trip…</span>
        </div>
      </div>
    )
  }

  const busy = isCreating || isGenerating
  const canSubmit = !busy && Boolean(form.title) && Boolean(form.destination)

  return (
    <div className="min-h-screen bg-canvas text-ink-900 flex flex-col">
      <Navbar />

      {/* Wide editorial top banner — padded clear of the sticky navbar */}
      <section
        className="relative w-full overflow-hidden"
        style={{
          backgroundImage: `linear-gradient(180deg, rgba(12,20,28,0.55) 0%, rgba(12,20,28,0.45) 55%, rgba(12,20,28,0.65) 100%), url("${HERO_IMAGE}")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-8 pb-10">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-white ring-1 ring-white/30 backdrop-blur-sm">
            <Sparkles size={12} /> AI-Powered Trip Planner
          </span>
          <h1 className="mt-3 font-serif text-3xl sm:text-4xl font-bold tracking-tight text-white drop-shadow-sm">
            {editId ? 'Edit Your Journey' : 'Plan Your Next Journey'}
          </h1>
          <p className="mt-2 max-w-2xl text-sm sm:text-base text-white/90">
            {editId
              ? 'Update your trip details and save to keep your changes.'
              : 'Tell us where you want to go — AI crafts a day-by-day itinerary within your budget.'}
          </p>
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-6 py-8">
        <div className="mb-6">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 text-ink-500 hover:text-terracotta-600 transition-colors"
          >
            <ArrowLeft size={18} />
            <span className="text-sm font-medium">Back to dashboard</span>
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_360px] lg:items-start">
          {/* ============================ LEFT: MAIN FORM ============================ */}
          <div className="bg-white border border-neutral-200 shadow-sm rounded-2xl p-6 sm:p-8">
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-ink-900">
                {editId ? 'Edit Your Trip' : 'Create New Trip'}
              </h2>
              <p className="mt-1 text-ink-500">
                {editId
                  ? 'Update your trip details. Save to keep your changes.'
                  : 'Plan your journey with AI-powered itinerary generation.'}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-6 rounded-xl border border-terracotta-200 bg-terracotta-50 px-4 py-3 text-sm text-terracotta-700"
              >
                {error}
              </div>
            )}

            <form id="trip-form" onSubmit={handleSubmit} className="space-y-6">
              {/* Row 1: Title + Destination */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="title" className="mb-1.5 block text-sm font-medium text-ink-700">
                    Trip Title
                  </label>
                  <input
                    id="title"
                    type="text"
                    placeholder="e.g., Paris Summer Getaway"
                    value={form.title}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                      setForm((prev) => ({ ...prev, title: e.target.value }))
                    }
                    required
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="destination" className="mb-1.5 block text-sm font-medium text-ink-700">
                    Destination
                  </label>
                  <input
                    id="destination"
                    type="text"
                    placeholder="e.g., Paris, France"
                    value={form.destination}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                      setForm((prev) => ({ ...prev, destination: e.target.value }))
                    }
                    required
                    className={inputCls}
                  />
                </div>
              </div>

              {/* Row 2: Start + End (with duration pill) */}
              <div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="start_date" className="mb-1.5 block text-sm font-medium text-ink-700">
                      Start Date
                    </label>
                    <input
                      id="start_date"
                      type="date"
                      min={editId ? undefined : today}
                      value={form.start_date}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                        setForm((prev) => ({ ...prev, start_date: e.target.value }))
                      }
                      required
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label htmlFor="end_date" className="mb-1.5 block text-sm font-medium text-ink-700">
                      End Date
                    </label>
                    <input
                      id="end_date"
                      type="date"
                      min={editId ? undefined : today}
                      value={form.end_date}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                        setForm((prev) => ({ ...prev, end_date: e.target.value }))
                      }
                      required
                      className={inputCls}
                    />
                  </div>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-terracotta-200 bg-terracotta-50 px-2.5 py-1 text-[11px] font-bold text-terracotta-700">
                    <Clock size={12} /> {durationLabel}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-forest-200 bg-forest-50 px-2.5 py-1 text-[11px] font-bold text-forest-700">
                    <CalendarDays size={12} /> {form.max_places_per_day} places/day
                  </span>
                </div>
              </div>

              {/* Row 3: Travelers + Total Budget & Currency */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="travelers" className="mb-1.5 block text-sm font-medium text-ink-700">
                    Travelers
                  </label>
                  <input
                    id="travelers"
                    type="text"
                    inputMode="numeric"
                    value={form.travelers}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                      const v = e.target.value.replace(/[^0-9]/g, '')
                      setForm((prev) => ({
                        ...prev,
                        travelers: v === '' ? '' : Math.max(1, Math.min(10, parseInt(v) || 1)),
                      }))
                    }}
                    placeholder="e.g., 2"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="budget_minor" className="mb-1.5 block text-sm font-medium text-ink-700">
                    Total Budget &amp; Currency
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="budget_minor"
                      type="text"
                      inputMode="numeric"
                      value={form.budget_minor}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                        const v = e.target.value.replace(/[^0-9]/g, '')
                        setForm((prev) => ({
                          ...prev,
                          budget_minor: v === '' ? '' : Math.max(0, parseInt(v) || 0),
                        }))
                      }}
                      placeholder="0"
                      className={`${inputCls} flex-1`}
                    />
                    <select
                      id="currency"
                      value={form.currency}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setForm((prev) => ({ ...prev, currency: e.target.value }))
                      }
                      className="w-24 rounded-xl border border-ink-200 bg-white px-2 py-2.5 text-sm font-semibold text-ink-900 focus:border-forest-500 focus:outline-none focus:ring-2 focus:ring-forest-500/20"
                    >
                      <option value="">CUR</option>
                      {CURRENCIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Row 4: Max Places Per Day + Group Safety Preference */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-ink-700" id="max-places-label">
                    Max Places Per Day
                  </label>
                  <div className="flex flex-wrap gap-2" role="group" aria-labelledby="max-places-label">
                    {MAX_PLACES_OPTIONS.map((count) => {
                      const active = form.max_places_per_day === count
                      return (
                        <button
                          key={count}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setForm((prev) => ({ ...prev, max_places_per_day: count }))}
                          className={`min-w-[46px] rounded-full border px-3.5 py-2 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-500 ${
                            active
                              ? 'border-terracotta-500 bg-gradient-to-r from-terracotta-500 to-terracotta-400 text-white shadow-card'
                              : 'border-ink-200 bg-white text-ink-600 hover:border-forest-500 hover:text-forest-600'
                          }`}
                        >
                          {count}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-ink-700" id="group-pref-label">
                    Group Safety Preference
                  </label>
                  <div className="flex flex-wrap gap-2" role="group" aria-labelledby="group-pref-label">
                    {GROUP_PREFS.map(({ id, label, Icon, active }) => {
                      const isActive = form.group_preference === id
                      return (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              group_preference: id,
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-500 ${
                            isActive
                              ? active
                              : 'border-ink-200 bg-white text-ink-600 hover:border-forest-400 hover:text-forest-600'
                          }`}
                        >
                          <Icon size={13} /> {label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* Travel Styles & Vibe Chips */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-ink-700">Travel Styles &amp; Vibe</label>
                <p className="mb-3 text-xs text-ink-400">Pick the vibe that shapes your itinerary (multi-select).</p>
                <div className="flex flex-wrap gap-2">
                  {TRIP_STYLES.map((style) => {
                    const isSelected = selectedStyles.includes(style.id)
                    return (
                      <button
                        key={style.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => handleStyleSelect(style.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500 ${
                          isSelected
                            ? 'border-terracotta-500 bg-terracotta-50 text-terracotta-700 shadow-sm'
                            : 'border-ink-200 bg-white text-ink-600 hover:border-terracotta-300 hover:bg-terracotta-50/40'
                        }`}
                      >
                        {isSelected ? (
                          <>
                            <CheckCircle2 size={13} />
                            <span className="h-1.5 w-1.5 rounded-full bg-terracotta-500" />
                          </>
                        ) : null}
                        {style.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Must-Include Locations */}
              <div>
                <label htmlFor="must_include" className="mb-1.5 block text-sm font-medium text-ink-700">
                  Must-Include Locations <span className="text-ink-400 font-normal">(optional)</span>
                </label>
                <div className="flex gap-2">
                  <input
                    id="must_include"
                    type="text"
                    placeholder="e.g., Eiffel Tower, Louvre Museum"
                    value={mustIncludeInput}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setMustIncludeInput(e.target.value)}
                    onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) =>
                      e.key === 'Enter' && handleAddMustInclude()
                    }
                    className={inputCls}
                  />
                  <Button
                    type="button"
                    onClick={handleAddMustInclude}
                    variant="outline"
                    size="sm"
                    disabled={
                      !mustIncludeInput.trim() ||
                      form.must_include_locations.includes(mustIncludeInput.trim())
                    }
                  >
                    Add
                  </Button>
                </div>
                {form.must_include_locations.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {form.must_include_locations.map((loc) => (
                      <div
                        key={loc}
                        className="flex items-center gap-2 rounded-full border border-ink-100 bg-ink-50 px-3 py-1.5 text-xs text-ink-700"
                      >
                        <span>{loc}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveMustInclude(loc)}
                          className="ml-1 text-ink-400 hover:text-terracotta-600"
                          aria-label={`Remove ${loc}`}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Action Footer Bar */}
              <div className="flex flex-col-reverse gap-3 border-t border-ink-100 pt-6 sm:flex-row sm:items-center sm:justify-between">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => router.push('/dashboard')}
                  disabled={busy}
                  className="w-full sm:w-auto"
                >
                  <ArrowLeft size={16} /> Cancel / Back
                </Button>
                <Button
                  type="submit"
                  form="trip-form"
                  disabled={!canSubmit}
                  variant={editId ? 'secondary' : 'terracotta'}
                  className="w-full sm:w-auto px-8"
                >
                  {isCreating ? (
                    <span className="flex items-center gap-2">
                      {editId ? 'Saving changes…' : 'Creating trip…'}
                      <Sparkles className="h-4 w-4 animate-spin" />
                    </span>
                  ) : isGenerating ? (
                    <span className="flex items-center gap-2">
                      AI is planning your day-by-day itinerary…
                      <Sparkles className="h-4 w-4 animate-spin" />
                    </span>
                  ) : editId ? (
                    <span className="flex items-center gap-2">
                      Save Changes <ChevronRight size={16} />
                    </span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <Sparkles size={16} /> Generate AI Itinerary <ChevronRight size={16} />
                    </span>
                  )}
                </Button>
              </div>
            </form>
          </div>

          {/* ==================== RIGHT: LIVE SUMMARY (sticky) ==================== */}
          <aside className="space-y-4 lg:sticky lg:top-24">
            <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
              {/* Live destination preview header */}
              <div className="relative h-28 bg-gradient-to-br from-terracotta-500 to-terracotta-400">
                {destinationPhoto && !summaryImgFailed && (
                  <img
                    src={destinationPhoto}
                    alt={form.destination || 'Destination preview'}
                    onError={() => setSummaryImgFailed(true)}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-black/30" />
                <div className="absolute bottom-3 left-4 right-4">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/80">
                    Live Trip Preview
                  </p>
                  <p className="flex items-center gap-1 truncate text-sm font-semibold text-white">
                    <MapPin size={14} className="shrink-0" />
                    <span className="truncate">{form.destination || 'Your destination'}</span>
                  </p>
                </div>
              </div>

              <div className="space-y-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs text-ink-500">
                    <Calendar size={13} className="text-ink-400" /> {dateRangeLabel}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-terracotta-200 bg-terracotta-50 px-2 py-0.5 text-[10px] font-bold text-terracotta-700">
                    {durationLabel}
                  </span>
                </div>

                <div className="rounded-xl border border-forest-100 bg-forest-50/60 px-3 py-2.5">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-forest-700">
                    <Wallet size={13} /> Per-Person Daily Budget
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-ink-900">
                    {perPersonPerDay > 0
                      ? `${currencySymbol}${Math.round(perPersonPerDay).toLocaleString('en-IN')}`
                      : '—'}
                    <span className="ml-1 text-xs font-medium text-ink-400">/ person / day</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full border border-ink-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-ink-700">
                    {form.group_preference === 'ladies_only' ? (
                      <ShieldCheck size={12} className="text-terracotta-500" />
                    ) : form.group_preference === 'gents_only' ? (
                      <UserCheck size={12} className="text-ink-700" />
                    ) : (
                      <Users size={12} className="text-forest-600" />
                    )}
                    {GROUP_PREFS.find((g) => g.id === form.group_preference)?.label}
                  </span>
                  {selectedStyles.slice(0, 4).map((sid) => (
                    <span
                      key={sid}
                      className="inline-flex items-center rounded-full border border-terracotta-200 bg-terracotta-50 px-2.5 py-1 text-[11px] font-medium text-terracotta-700"
                    >
                      {TRIP_STYLES.find((s) => s.id === sid)?.label ?? sid}
                    </span>
                  ))}
                  {selectedStyles.length === 0 && (
                    <span className="text-[11px] text-ink-400">No styles selected yet</span>
                  )}
                </div>
              </div>
            </div>

            {/* What the AI will build */}
            <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink-900">
                <Sparkles size={15} className="text-terracotta-500" /> What the AI builds
              </h3>
              <ul className="mt-3 space-y-2.5 text-xs text-ink-600">
                <li className="flex items-start gap-2">
                  <Route size={15} className="mt-0.5 shrink-0 text-forest-600" />
                  <span>
                    <span className="font-semibold text-ink-800">Day-by-day route optimization</span> — the
                    most efficient loop with minimal backtracking.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Sun size={15} className="mt-0.5 shrink-0 text-terracotta-500" />
                  <span>
                    <span className="font-semibold text-ink-800">Golden-hour &amp; crowd-beat timing</span> —
                    the best light and quietest hours at each spot.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CloudSun size={15} className="mt-0.5 shrink-0 text-forest-600" />
                  <span>
                    <span className="font-semibold text-ink-800">Live weather &amp; offline survival pack</span> —
                    forecasts plus maps and essentials that work without signal.
                  </span>
                </li>
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}