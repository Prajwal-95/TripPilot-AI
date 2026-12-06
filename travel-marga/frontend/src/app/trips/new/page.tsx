'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { api, ApiError } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Navbar } from '@/components/layout/navbar'
import { HERO_IMAGE } from '@/lib/explore-data'
import {
  Calendar,
  CalendarDays,
  CreditCard,
  Users,
  Sparkles,
  MapPin,
  ChevronRight,
  X,
  ArrowLeft,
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
  })

  const [selectedStyles, setSelectedStyles] = useState<string[]>([])
  const [isCreating, setIsCreating] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mustIncludeInput, setMustIncludeInput] = useState('')
  const [createdTripId, setCreatedTripId] = useState<string | null>(null)
  const [editId, setEditId] = useState<string | null>(null)
  const [loadingEdit, setLoadingEdit] = useState(false)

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
    let generationError: string | null = null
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
      generationError = `Your trip was created, but AI itinerary generation failed: ${message} You can retry generation on the trip page.`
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

  const perDayBudget =
    typeof form.budget_minor === 'number' && form.budget_minor > 0 && numDays > 0
      ? form.budget_minor / numDays
      : 0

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

  return (
    <div className="min-h-screen bg-white text-ink-900 flex flex-col">
      <Navbar />

      {/* Compact editorial top banner */}
      <section
        className="relative w-full overflow-hidden"
        style={{
          backgroundImage: `linear-gradient(180deg, rgba(12,20,28,0.55) 0%, rgba(12,20,28,0.45) 55%, rgba(12,20,28,0.65) 100%), url("${HERO_IMAGE}")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div className="mx-auto w-full max-w-2xl px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
          <h1 className="font-serif text-3xl sm:text-4xl font-bold tracking-tight text-white drop-shadow-sm">
            {editId ? 'Edit Your Journey' : 'Plan Your Next Journey'}
          </h1>
          <p className="mt-2 max-w-xl text-sm sm:text-base text-white/90">
            {editId
              ? 'Update your trip details and save to keep your changes.'
              : 'Tell us where you want to go — AI crafts a day-by-day itinerary within your budget.'}
          </p>
        </div>
      </section>

      <div className="max-w-2xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1">
        <div className="flex items-center justify-between mb-6">
          <Link href="/dashboard" className="flex items-center gap-2 text-ink-500 hover:text-terracotta-600 transition-colors">
            <ArrowLeft size={18} />
            <span className="text-sm font-medium">Back to dashboard</span>
          </Link>
        </div>

        <Card className="p-0">
          <div className="p-6">
            <h2 className="text-2xl font-bold text-ink-900 mb-1">
              {editId ? 'Edit Your Trip' : 'Create New Trip'}
            </h2>
            <p className="text-ink-500 mt-1 mb-6">
              {editId
                ? 'Update your trip details. Save to keep your changes.'
                : 'Plan your journey with AI-powered itinerary generation'}
            </p>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-terracotta-200 bg-terracotta-50 px-4 py-3 text-sm text-terracotta-700 mb-6"
              >
                {error}
              </div>
            )}

            <form id="trip-form" onSubmit={handleSubmit} className="grid grid-cols-1 gap-6">
              {/* Title */}
              <div>
                <label htmlFor="title" className="block text-sm font-medium text-ink-700 mb-1.5">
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
                  className="w-full rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-forest-500 focus:outline-none"
                />
              </div>

              {/* Destination */}
              <div>
                <label htmlFor="destination" className="block text-sm font-medium text-ink-700 mb-1.5">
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
                  className="w-full rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-forest-500 focus:outline-none"
                />
              </div>

              {/* Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="start_date" className="block text-sm font-medium text-ink-700 mb-1.5">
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
                    className="w-full rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-forest-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="end_date" className="block text-sm font-medium text-ink-700 mb-1.5">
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
                    className="w-full rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-forest-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Travelers & Budget */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="travelers" className="block text-sm font-medium text-ink-700 mb-1.5">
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
                    className="w-full rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-forest-500 focus:outline-none"
                  />
                  <p className="text-[11px] text-ink-400 mt-1">
                    {numDays} day{numDays === 1 ? '' : 's'}
                  </p>
                </div>
                <div>
                  <label htmlFor="budget_minor" className="block text-sm font-medium text-ink-700 mb-1.5">
                    Total Budget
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
                      className="flex-1 rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-forest-500 focus:outline-none"
                    />
                    <input
                      id="currency"
                      type="text"
                      list="currency-options"
                      value={form.currency}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                        setForm((prev) => ({ ...prev, currency: e.target.value.toUpperCase() }))
                      }
                      placeholder="USD"
                      maxLength={3}
                      className="w-24 rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-forest-500 focus:outline-none"
                    />
                    <datalist id="currency-options">
                      {CURRENCIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </datalist>
                  </div>
                  {typeof form.budget_minor === 'number' && form.budget_minor > 0 && (
                    <p className="text-[11px] text-ink-400 mt-1">
                      ~{Math.round(perDayBudget)} {form.currency || 'USD'} per day
                    </p>
                  )}
                </div>
              </div>

              {/* Max Places Per Day */}
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-1.5" id="max-places-label">
                  Max Places Per Day
                </label>
                <p className="text-xs text-ink-400 mb-3">
                  Controls how packed each day feels. You can change this later.
                </p>
                <div className="inline-flex flex-wrap gap-2" role="group" aria-labelledby="max-places-label">
                  {MAX_PLACES_OPTIONS.map((count) => {
                    const active = form.max_places_per_day === count
                    return (
                      <button
                        key={count}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setForm((prev) => ({ ...prev, max_places_per_day: count }))}
                        className={`min-w-[52px] rounded-full border px-4 py-2 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-500 ${
                          active
                            ? 'border-terracotta-500 bg-gradient-to-r from-terracotta-500 to-terracotta-400 text-white shadow-card'
                            : 'border-ink-200 bg-[var(--surface-solid)] text-ink-600 hover:border-forest-500 hover:text-forest-600'
                        }`}
                      >
                        {count}
                      </button>
                    )
                  })}
                  <span className="self-center text-xs text-ink-500 ml-1">places/day</span>
                </div>
              </div>

              {/* Trip Style */}
              <div>
                <label htmlFor="trip_style" className="block text-sm font-medium text-ink-700 mb-1.5">
                  Trip Style
                </label>
                <p className="text-xs text-ink-400 mb-3">
                  Choose the vibe that shapes your itinerary
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {TRIP_STYLES.map((style) => {
                    const isSelected = selectedStyles.includes(style.id)
                    return (
                      <button
                        key={style.id}
                        type="button"
                        onClick={() => handleStyleSelect(style.id)}
                        className={`flex flex-col items-center gap-1 px-3 py-3 rounded-xl border transition-all ${
                          isSelected
                            ? 'border-terracotta-500 bg-terracotta-50 text-terracotta-700'
                            : 'border-ink-100 bg-white text-ink-600 hover:border-terracotta-300 hover:bg-sand-100'
                        }`}
                      >
                        <div
                          className={`w-8 h-8 flex items-center justify-center rounded-full ${
                            isSelected
                              ? 'bg-terracotta-500 text-white'
                              : 'bg-sand-100 text-ink-400'
                          }`}
                        >
                          {style.id === 'comfortable' && <CalendarDays size={14} />}
                          {style.id === 'adventurous' && <MapPin size={14} />}
                          {style.id === 'shopping' && <CreditCard size={14} />}
                          {style.id === 'cultural' && <Users size={14} />}
                          {style.id === 'luxury' && <Sparkles size={14} />}
                          {style.id === 'family' && <Calendar size={14} />}
                          {style.id === 'budget-backpacker' && <CreditCard size={14} />}
                        </div>
                        <span className="text-xs font-medium">{style.label}</span>
                        <span className="text-[10px] text-ink-400">{style.description}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Must-Include Locations */}
              <div>
                <label htmlFor="must_include" className="block text-sm font-medium text-ink-700 mb-1.5">
                  Must-Include Locations (optional)
                </label>
                <p className="text-xs text-ink-400 mb-3">
                  Specific places you want included from the start
                </p>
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
                    className="flex-1 rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-forest-500 focus:outline-none"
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
                  <div className="flex flex-wrap gap-2 mt-3">
                    {form.must_include_locations.map((loc) => (
                      <div
                        key={loc}
                        className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-ink-100 bg-ink-50 text-ink-700 text-xs"
                      >
                        <span>{loc}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveMustInclude(loc)}
                          className="ml-1 text-ink-400 hover:text-terracotta-600"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </form>

            <div className="pt-6 flex items-center justify-between border-t border-ink-100">
              <p className="text-sm text-ink-500">
                {numDays} day{numDays === 1 ? '' : 's'} • {form.travelers === '' ? '—' : form.travelers} traveler
                {form.travelers === 1 ? '' : 's'} • {form.max_places_per_day} places/day • {form.currency || '—'}
              </p>
              <Button
                type="submit"
                form="trip-form"
                disabled={isCreating || isGenerating || !form.title || !form.destination}
                variant="secondary"
                className="w-auto px-8"
              >
                {isCreating ? (
                  <span className="flex items-center gap-2">
                    {editId ? 'Saving changes…' : 'Creating trip…'}
                    <Sparkles className="w-4 h-4 animate-spin" />
                  </span>
                ) : isGenerating ? (
                  <span className="flex items-center gap-2">
                    AI is planning your day-by-day itinerary within your budget…
                    <Sparkles className="w-4 h-4 animate-spin" />
                  </span>
                ) : editId ? (
                  <span className="flex items-center gap-2">
                    Save Changes <ChevronRight size={16} />
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    Create Trip &amp; Generate AI Itinerary <ChevronRight size={16} />
                  </span>
                )}
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}
