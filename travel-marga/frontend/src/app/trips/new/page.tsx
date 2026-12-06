'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { api, ApiError } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { Navbar } from '@/components/layout/navbar'
import { HERO_IMAGE } from '@/lib/explore-data'
import { useDestinationImage } from '@/lib/destination-images'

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
  { id: 'both', label: 'Both', active: 'border-emerald-600 bg-emerald-600 text-white' },
  { id: 'ladies_only', label: 'Ladies Only', active: 'border-pink-500 bg-pink-500 text-white' },
  { id: 'gents_only', label: 'Gents Only', active: 'border-sky-600 bg-sky-600 text-white' },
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
  'w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm font-medium text-neutral-950 placeholder:text-neutral-400 focus:border-[#FF8832] focus:outline-none focus:ring-2 focus:ring-[#FF8832]/30'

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
    currency: 'INR',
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
          currency: t.currency ?? 'INR',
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
    const currency = form.currency.trim() || 'INR'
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
          <div className="w-8 h-8 rounded-full border-2 border-neutral-200 border-t-[#FF8832] animate-spin" />
          <span className="text-sm font-semibold text-neutral-700">Loading trip…</span>
        </div>
      </div>
    )
  }

  const busy = isCreating || isGenerating
  const canSubmit = !busy && Boolean(form.title) && Boolean(form.destination)

  return (
    <div className="min-h-screen bg-canvas text-neutral-950 flex flex-col">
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
        <div className="mx-auto w-full max-w-7xl px-6 lg:px-10 pt-8 pb-10">
          <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white ring-1 ring-white/30 backdrop-blur-sm">
            AI-Powered Trip Planner
          </span>
          <h1 className="mt-3 font-serif text-3xl sm:text-4xl font-bold tracking-tight text-white drop-shadow-sm">
            {editId ? 'Edit Your Journey' : 'Plan Your Next Journey'}
          </h1>
          <p className="mt-2 max-w-2xl text-sm sm:text-base font-medium text-white/90">
            {editId
              ? 'Update your trip details and save to keep your changes.'
              : 'Tell us where you want to go — AI crafts a day-by-day itinerary within your budget.'}
          </p>
        </div>
      </section>

      <div className="mx-auto w-full max-w-7xl flex-1 px-6 lg:px-10 py-8">
        <div className="mb-6">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 text-neutral-700 hover:text-[#E8741F] transition-colors"
          >
            <span className="text-sm font-bold">Back to dashboard</span>
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_400px] lg:items-start">
          {/* ============================ LEFT: MAIN FORM ============================ */}
          <div className="overflow-hidden rounded-2xl border border-neutral-300 bg-white shadow-sm">
            {/* Bold top color accent bar */}
            <div className="h-1.5 w-full bg-gradient-to-r from-[#FF8832] to-[#059669]" />
            <div className="p-6 sm:p-8">
              <div className="mb-6">
                <h2 className="text-2xl font-bold text-neutral-950">
                  {editId ? 'Edit Your Trip' : 'Create New Trip'}
                </h2>
                <p className="mt-1 text-sm font-medium text-neutral-700">
                  {editId
                    ? 'Update your trip details. Save to keep your changes.'
                    : 'Plan your journey with AI-powered itinerary generation.'}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-6 rounded-xl border border-[#FF8832]/30 bg-[#FFF4EA] px-4 py-3 text-sm font-semibold text-[#C25E12]"
                >
                  {error}
                </div>
              )}

              <form id="trip-form" onSubmit={handleSubmit} className="space-y-6">
                {/* Row 1: Title + Destination */}
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div>
                    <label htmlFor="title" className="mb-1.5 block text-sm font-bold text-neutral-950">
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
                    <label htmlFor="destination" className="mb-1.5 block text-sm font-bold text-neutral-950">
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

                {/* Row 2: Start + End (with bold colored duration & places pills) */}
                <div>
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    <div>
                      <label htmlFor="start_date" className="mb-1.5 block text-sm font-bold text-neutral-950">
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
                      <label htmlFor="end_date" className="mb-1.5 block text-sm font-bold text-neutral-950">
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
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-full bg-[#FF8832] px-3 py-1 text-[11px] font-bold text-white">
                      {durationLabel}
                    </span>
                    <span className="inline-flex items-center rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white">
                      {form.max_places_per_day} places/day
                    </span>
                  </div>
                </div>

                {/* Row 3: Travelers + Total Budget & Currency */}
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div>
                    <label htmlFor="travelers" className="mb-1.5 block text-sm font-bold text-neutral-950">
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
                    <label htmlFor="budget_minor" className="mb-1.5 block text-sm font-bold text-neutral-950">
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
                        className="w-24 rounded-xl border border-neutral-300 bg-white px-2 py-2.5 text-sm font-bold text-neutral-950 focus:border-[#FF8832] focus:outline-none focus:ring-2 focus:ring-[#FF8832]/30"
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
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-bold text-neutral-950" id="max-places-label">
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
                            className={`min-w-[46px] rounded-full border px-3.5 py-2 text-sm font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8832] ${
                              active
                                ? 'border-[#FF8832] bg-[#FF8832] text-white shadow-sm'
                                : 'border-neutral-300 bg-white text-neutral-700 hover:border-[#FF8832] hover:text-[#E8741F]'
                            }`}
                          >
                            {count}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-bold text-neutral-950" id="group-pref-label">
                      Group Safety Preference
                    </label>
                    <div className="flex flex-wrap gap-2" role="group" aria-labelledby="group-pref-label">
                      {GROUP_PREFS.map(({ id, label, active }) => {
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
                            className={`inline-flex items-center rounded-full border px-3.5 py-2 text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8832] ${
                              isActive
                                ? active
                                : 'border-neutral-300 bg-white text-neutral-700 hover:border-[#FF8832] hover:text-[#E8741F]'
                            }`}
                          >
                            {label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>

                {/* Row 5 (side-by-side): Travel Styles & Vibe + Must-Include Locations */}
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-bold text-neutral-950">Travel Styles &amp; Vibe</label>
                    <p className="mb-3 text-xs font-medium text-neutral-700">Pick the vibe that shapes your itinerary (multi-select).</p>
                    <div className="flex flex-wrap gap-2">
                      {TRIP_STYLES.map((style) => {
                        const isSelected = selectedStyles.includes(style.id)
                        return (
                          <button
                            key={style.id}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => handleStyleSelect(style.id)}
                            className={`inline-flex items-center rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8832] ${
                              isSelected
                                ? 'border-[#FF8832] bg-[#FF8832] text-white shadow-sm'
                                : 'border-neutral-300 bg-white text-neutral-700 hover:border-[#FF8832] hover:bg-[#FFF4EA]'
                            }`}
                          >
                            {style.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="must_include" className="mb-1.5 block text-sm font-bold text-neutral-950">
                      Must-Include Locations / Trip Notes <span className="font-medium text-neutral-700">(optional)</span>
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
                            className="flex items-center gap-2 rounded-full border border-neutral-300 bg-neutral-50 px-3 py-1.5 text-xs font-semibold text-neutral-700"
                          >
                            <span>{loc}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveMustInclude(loc)}
                              className="ml-1 text-neutral-500 hover:text-[#E8741F]"
                              aria-label={`Remove ${loc}`}
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Footer Bar */}
                <div className="flex flex-col-reverse gap-3 border-t border-neutral-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => router.push('/dashboard')}
                    disabled={busy}
                    className="w-full sm:w-auto"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    form="trip-form"
                    disabled={!canSubmit}
                    variant={editId ? 'secondary' : 'terracotta'}
                    className="w-full sm:w-auto px-8 font-bold"
                  >
                    {isCreating
                      ? editId
                        ? 'Saving changes…'
                        : 'Creating trip…'
                      : isGenerating
                        ? 'AI is planning your day-by-day itinerary…'
                        : editId
                          ? 'Save Changes'
                          : 'Generate AI Itinerary'}
                  </Button>
                </div>
              </form>
            </div>
          </div>

          {/* ==================== RIGHT: LIVE SUMMARY (sticky) ==================== */}
          <aside className="space-y-4 lg:sticky lg:top-24">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              {/* Rich dark-slate summary header */}
              <div className="relative bg-slate-900 px-5 py-5 text-white">
                {destinationPhoto && !summaryImgFailed && (
                  <img
                    src={destinationPhoto}
                    alt={form.destination || 'Destination preview'}
                    onError={() => setSummaryImgFailed(true)}
                    className="absolute inset-0 h-full w-full object-cover opacity-40"
                  />
                )}
                <div className="absolute inset-0 bg-slate-900/55" />
                <div className="relative">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-white/70">
                    Live Trip Preview
                  </p>
                  <p className="mt-1 truncate text-lg font-bold text-white">
                    {form.destination || 'Your destination'}
                  </p>
                </div>
              </div>

              <div className="space-y-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-neutral-700">{dateRangeLabel}</span>
                  <span className="inline-flex items-center rounded-full bg-[#FFF4EA] px-2.5 py-0.5 text-[10px] font-bold text-[#C25E12]">
                    {durationLabel}
                  </span>
                </div>

                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                    Per-Person Daily Budget
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-neutral-950">
                    {perPersonPerDay > 0
                      ? `${currencySymbol}${Math.round(perPersonPerDay).toLocaleString('en-IN')}`
                      : '—'}
                    <span className="ml-1 text-xs font-medium text-neutral-700">/ person / day</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center rounded-full border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-bold text-neutral-700">
                    {GROUP_PREFS.find((g) => g.id === form.group_preference)?.label}
                  </span>
                  {selectedStyles.slice(0, 4).map((sid) => (
                    <span
                      key={sid}
                      className="inline-flex items-center rounded-full border border-[#FF8832]/30 bg-[#FFF4EA] px-2.5 py-1 text-[11px] font-bold text-[#C25E12]"
                    >
                      {TRIP_STYLES.find((s) => s.id === sid)?.label ?? sid}
                    </span>
                  ))}
                  {selectedStyles.length === 0 && (
                    <span className="text-[11px] font-medium text-neutral-700">No styles selected yet</span>
                  )}
                </div>
              </div>
            </div>

            {/* What the AI will build */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-sm font-bold text-neutral-950">What the AI builds</h3>
              <ul className="mt-3 space-y-2.5 text-xs font-medium text-neutral-700">
                <li className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FF8832]" />
                  <span>
                    <span className="font-bold text-neutral-950">Day-by-day route optimization</span> — the
                    most efficient loop with minimal backtracking.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
                  <span>
                    <span className="font-bold text-neutral-950">Golden-hour &amp; crowd-beat timing</span> —
                    the best light and quietest hours at each spot.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-600" />
                  <span>
                    <span className="font-bold text-neutral-950">Live weather &amp; offline survival pack</span> —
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