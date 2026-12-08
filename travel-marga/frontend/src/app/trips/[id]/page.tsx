'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { api, ApiError } from '@/lib/api-client'
import { createBrowserClient } from '@/lib/supabase'
import type { Trip, Day, Activity, ActivityPriority, GroupPreference, LiveWeatherResponse } from '@/types/api'
import { RoleGate } from '@/components/workspace/role-gate'
import { useAuth } from '@/context/auth-context'
import { HostReviewPanel } from '@/components/community/HostReviewPanel'
import { TripGroupChat } from '@/components/workspace/TripGroupChat'
import { TripExpenseSplitter } from '@/components/workspace/TripExpenseSplitter'
import { TripPackingList } from '@/components/workspace/TripPackingList'
import { LiveTripMode } from '@/components/workspace/LiveTripMode'
import { TripWeatherCard } from '@/components/workspace/TripWeatherCard'
import { HeroMeetupCard } from '@/components/workspace/HeroMeetupCard'
import { TripStoryGenerator } from '@/components/workspace/TripStoryGenerator'
import { TripSafetyBriefing } from '@/components/workspace/TripSafetyBriefing'
import { TripLocalFoodDrawer } from '@/components/workspace/TripLocalFoodDrawer'
import { TripTimingAdvisorDrawer } from '@/components/workspace/TripTimingAdvisorDrawer'
import { MeetupPinBanner } from '@/components/workspace/MeetupPinBanner'
import { SharedDriveCard } from '@/components/workspace/SharedDriveCard'
import {
  MapPin,
  Calendar,
  Sparkles,
  Plus,
  Wand2,
  Loader2,
  Route,
  RefreshCw,
  Printer,
  CalendarPlus,
  CheckCircle,
  AlertCircle,
  ShieldAlert,
  Sun,
  WifiOff,
  X,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react'
import { InteractiveMap } from '@/components/workspace/interactive-map'
import { googleMapsUrl, hasCoordinates } from '@/lib/maps'
import { buildFullDayRouteUrl } from '@/lib/transit-utils'
import { downloadTripIcs } from '@/lib/calendar-export'
import { ActivityCard } from '@/components/workspace/activity-card'
import { TransitConnector } from '@/components/workspace/transit-connector'
import {
  DndContext,
  DragCancelEvent,
  DragEndEvent,
  DragStartEvent,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  closestCenter,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable'
import { useDroppable } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'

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

/**
 * True when ``id`` looks like a real UUID (the format every persisted trip id
 * uses). Legacy mock ids such as ``trip_1796484434534`` return ``false`` so the
 * page can short-circuit to a clean "Trip not found" without a network call.
 */
function isUuidLike(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    (id || '').trim(),
  )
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

/** ISO datetime of Day 1's first activity (date + start_time), for the meetup "before Day 1" note. */
function firstActivityStartISO(days: Day[]): string | null {
  if (!Array.isArray(days) || days.length === 0) return null
  const first = days.slice().sort((a, b) => a.day_index - b.day_index)[0]
  const acts = (Array.isArray(first?.activities) ? first.activities : [])
    .slice()
    .sort((a, b) => a.position - b.position)
  const a = acts[0]
  if (!a || !first?.date) return null
  const t = (a.start_time || '00:00').slice(0, 5)
  const dt = new Date(`${first.date}T${t}:00`)
  return Number.isNaN(dt.getTime()) ? null : dt.toISOString()
}

// --- Slide-over panel for self-contained workspace tools ---
function ToolPanel({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="absolute inset-0 bg-ink-900/30 backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        className="relative h-full w-full max-w-lg bg-white shadow-2xl flex flex-col animate-fade-in"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="px-4 py-3 border-b border-ink-100 flex items-center justify-between shrink-0">
          <h2 className="font-semibold text-ink-900">{title}</h2>
          <button
            onClick={onClose}
            className="text-ink-400 hover:text-ink-700 p-1 rounded"
            aria-label="Close panel"
          >
            <X size={20} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}

// --- Compact SaaS sidebar nav row (icon-free, no heavy borders) ---
function SidebarNavRow({
  label,
  onClick,
  right,
  disabled,
}: {
  label: string;
  onClick: () => void;
  right?: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center gap-2.5 rounded-lg border-l-2 border-transparent px-3 py-2.5 text-left text-sm font-semibold text-neutral-800 transition-colors hover:border-orange-500 hover:bg-orange-50 hover:text-orange-700 disabled:cursor-not-allowed disabled:opacity-60"
    >
      <span className="min-w-0 flex-1">{label}</span>
      {right}
    </button>
  );
}

// --- Icon-free collapsible accordion class for the sidebar ---
function AccordionSection({
  id,
  title,
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  open: boolean;
  onToggle: (id: string) => void;
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => onToggle(id)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3 py-3 text-left transition-colors hover:bg-orange-50"
      >
        <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-950">
          {title}
        </span>
        <span
          className={`text-neutral-400 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        >
          ▾
        </span>
      </button>
      {open && <div className="space-y-2 px-1.5 pb-2.5">{children}</div>}
    </div>
  );
}

// --- Sortable Day Container ---
interface DayContainerProps {
  day: Day
  activities: Activity[]
  trip: Trip
  onActivitySelect?: (activityId: string) => void
  onVote: (activityId: string, value: 1 | -1) => void
  onDelete: (activityId: string) => void
  onReroll: (activity: Activity, userFeedback?: string) => void
  onMoveToDay: (activityId: string, targetDayId: string) => void
  onUpdateNotes: (activityId: string, notes: string) => void
  onUpdatePriority: (activityId: string, priority: ActivityPriority) => void
  onAddActivity: (dayId: string) => void
  onOptimizeDay: (dayId: string) => void
  onRerollDay: (day: Day, userFeedback?: string) => void
  onOpenFood?: (dayNumber: number) => void
  onOpenTiming?: (dayNumber: number) => void
  availableDays: { id: string; label: string }[]
  userRole?: string
  isRerollingDay?: boolean
  isRerollingActivityId?: string
  isSaving?: boolean
  isDragging?: boolean
  voteMap?: Record<string, { upvotes: number; downvotes: number; user_vote: number }>
  rainAlert?: { rain_alert: boolean; precip: number }
}

function DayContainer({
  day,
  activities,
  trip,
  onActivitySelect,
  onVote,
  onDelete,
  onReroll,
  onMoveToDay,
  onUpdateNotes,
  onUpdatePriority,
  onAddActivity,
  onOptimizeDay,
  onRerollDay,
  onOpenFood,
  onOpenTiming,
  availableDays,
  userRole = 'owner',
  isRerollingDay,
  isRerollingActivityId,
  isSaving,
  isDragging = false,
  voteMap,
  rainAlert,
}: DayContainerProps) {
  const orderedActivities = activities.slice().sort((a, b) => a.position - b.position)
  const dayContainerId = `day-${day.id}`
  const dayRouteUrl = buildFullDayRouteUrl(orderedActivities, trip.destination)
  // Daily Budget Limit: total trip budget split evenly across all trip days,
  // falling back to this day's activity cost when no total budget is set.
  const dayCount = availableDays.length || 1
  const dailyBudgetMinor =
    trip.budget_minor && trip.budget_minor > 0
      ? Math.round(trip.budget_minor / dayCount)
      : orderedActivities.reduce((sum, a) => sum + (a.estimated_cost_minor || 0), 0)
  const [showDayRerollFeedback, setShowDayRerollFeedback] = useState(false)
  const [dayRerollFeedback, setDayRerollFeedback] = useState('')
  const dayRerollPopoverRef = useRef<HTMLDivElement>(null)

  const QUICK_FEEDBACK_OPTIONS = [
    { label: 'Cheaper', value: 'cheaper alternatives' },
    { label: 'Indoor', value: 'indoor activities' },
    { label: 'Less crowded', value: 'less crowded options' },
    { label: 'Closer', value: 'closer together' },
  ] as const

  const handleDayRerollQuickFeedback = (feedback: string) => {
    setDayRerollFeedback(feedback)
    onRerollDay(day, feedback)
    setShowDayRerollFeedback(false)
    setDayRerollFeedback('')
  }

  const handleDayRerollCustomFeedback = (e: React.FormEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const feedback = dayRerollFeedback.trim()
    if (feedback) {
      onRerollDay(day, feedback)
      setShowDayRerollFeedback(false)
      setDayRerollFeedback('')
    }
  }

  // Close popover when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dayRerollPopoverRef.current && !dayRerollPopoverRef.current.contains(event.target as Node)) {
        setShowDayRerollFeedback(false)
        setDayRerollFeedback('')
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const { setNodeRef, isOver } = useDroppable({ id: dayContainerId, data: { type: 'day', dayId: day.id } })

  return (
    <section
      ref={setNodeRef}
      key={day.id}
      className={`overflow-hidden rounded-2xl border border-neutral-300 bg-white shadow-sm day-section-print ${isOver ? 'ring-2 ring-orange-500 bg-orange-50/40' : ''}`}
      id={dayContainerId}
    >
      <div className="flex flex-col gap-2 border-b border-neutral-200 bg-neutral-50/70 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="whitespace-nowrap text-lg font-bold text-neutral-950">Day {day.day_index}</h2>
            <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-neutral-700">
              <Calendar size={12} className="shrink-0 text-neutral-400" /> {formatDayDate(day.date)}
            </span>
            {rainAlert?.rain_alert ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-300">
                ☔ Rain Expected ({rainAlert.precip}%)
              </span>
            ) : null}
          </div>
          {day.theme ? <p className="text-sm font-medium text-neutral-800 mt-0.5">{day.theme}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 sm:justify-end">
          <span className="whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-50 text-emerald-700 text-xs font-bold">
            <Wallet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            Day Budget Limit: {formatCost(dailyBudgetMinor, trip.currency)}
          </span>
          <RoleGate role={userRole} required={['owner', 'editor']}>
            <button
              type="button"
              onClick={() => onOptimizeDay(day.id)}
              disabled={isRerollingDay}
              className="flex-shrink-0 whitespace-nowrap px-3 py-1.5 rounded-lg border border-neutral-300 bg-white hover:border-orange-500 hover:bg-orange-50 text-neutral-950 font-semibold text-xs transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isRerollingDay ? (
                <span className="flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Re-rolling…
                </span>
              ) : (
                <span className="flex items-center gap-1.5">
                  <Wand2 className="w-3.5 h-3.5" /> AI Optimize
                </span>
              )}
            </button>
          </RoleGate>
          <div className="relative" ref={dayRerollPopoverRef}>
            <RoleGate role={userRole} required={['owner', 'editor']}>
              <button
                type="button"
                onClick={() => setShowDayRerollFeedback(!showDayRerollFeedback)}
                disabled={isRerollingDay}
                className="flex-shrink-0 whitespace-nowrap px-3 py-1.5 rounded-lg border border-neutral-300 bg-white hover:border-orange-500 hover:bg-orange-50 text-neutral-950 font-semibold text-xs transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                aria-expanded={showDayRerollFeedback}
                aria-haspopup="dialog"
              >
              {isRerollingDay ? (
                <span className="flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Re-rolling…
                </span>
              ) : (
                <span className="flex items-center gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5" /> Re-Roll Day
                </span>
              )}
            </button>
          </RoleGate>

            {showDayRerollFeedback && (
              <div className="absolute right-0 top-full mt-1.5 z-30 w-64 bg-white border border-neutral-300 rounded-lg shadow-lg overflow-hidden animate-fade-in">
                <div className="p-3 border-b border-neutral-200">
                  <p className="text-xs font-bold text-neutral-950 mb-2">Quick options</p>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_FEEDBACK_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleDayRerollQuickFeedback(opt.value)}
                        className="px-2.5 py-1.5 text-xs font-semibold text-neutral-800 bg-neutral-50 border border-neutral-300 rounded-full hover:bg-orange-50 hover:border-orange-500/60 hover:text-orange-700 transition-colors"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="p-3 border-b border-neutral-200">
                  <p className="text-xs font-bold text-neutral-950 mb-2">Or type your own</p>
                  <form onSubmit={handleDayRerollCustomFeedback}>
                    <input
                      type="text"
                      value={dayRerollFeedback}
                      onChange={(e) => setDayRerollFeedback(e.target.value.slice(0, 200))}
                      placeholder="e.g., all vegetarian, near metro, under $50/day..."
                      maxLength={200}
                      className="w-full px-3 py-2 text-sm text-neutral-950 bg-white border border-neutral-300 rounded focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent placeholder:text-neutral-400"
                      aria-label="Custom re-roll feedback for day"
                      autoFocus
                    />
                    <div className="flex items-center justify-between mt-2">
                      <span className="text-xs text-neutral-500">{dayRerollFeedback.length}/200</span>
                      <button
                        type="submit"
                        disabled={!dayRerollFeedback.trim() || isRerollingDay}
                        className="px-3 py-1.5 text-xs font-bold text-white bg-orange-500 rounded hover:bg-orange-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      >
                        Re-roll now
                      </button>
                    </div>
                  </form>
                </div>
                <div className="px-3 py-2 text-right">
                  <button
                    type="button"
                    onClick={() => { setShowDayRerollFeedback(false); setDayRerollFeedback(''); }}
                    className="text-xs font-semibold text-orange-600 hover:text-orange-700"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
          {dayRouteUrl && (
            <a
              href={dayRouteUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Open full day route in Google Maps"
              className="inline-flex items-center gap-1.5 whitespace-nowrap px-3 py-1.5 rounded-lg border border-neutral-300 bg-white hover:border-orange-500 hover:bg-orange-50 text-neutral-950 font-semibold text-xs transition-all"
            >
              <Route size={14} className="shrink-0" aria-hidden="true" />
              View Full Day Route
            </a>
          )}
          {onOpenFood && (
            <button
              type="button"
              onClick={() => onOpenFood(day.day_index)}
              title={`Local food near Day ${day.day_index} route`}
              className="inline-flex items-center gap-1.5 whitespace-nowrap px-3 py-1.5 rounded-lg border border-neutral-300 bg-white hover:border-orange-500 hover:bg-orange-50 text-neutral-950 font-semibold text-xs transition-all"
            >
              <UtensilsCrossed size={14} className="shrink-0" aria-hidden="true" />
              Food Nearby
            </button>
          )}
          {onOpenTiming && (
            <button
              type="button"
              onClick={() => onOpenTiming(day.day_index)}
              title={`Best timing for Day ${day.day_index} stops`}
              className="inline-flex items-center gap-1.5 whitespace-nowrap px-3 py-1.5 rounded-lg border border-neutral-300 bg-white hover:border-orange-500 hover:bg-orange-50 text-neutral-950 font-semibold text-xs transition-all"
            >
              <Sun size={14} className="shrink-0" aria-hidden="true" />
              Best Timing
            </button>
          )}
        </div>
      </div>

      <SortableContext
        items={orderedActivities.map(a => a.id)}
        strategy={verticalListSortingStrategy}
      >
        <ol className="divide-y divide-neutral-200 min-h-[100px]">
          {orderedActivities.map((act, index) => (
            <SortableActivityItem
              key={act.id}
              activity={act}
              index={index}
              isLast={index === orderedActivities.length - 1}
              nextActivity={orderedActivities[index + 1] ?? null}
              trip={trip}
              onSelect={onActivitySelect}
              onVote={onVote}
              onDelete={onDelete}
              onReroll={onReroll}
              onMoveToDay={onMoveToDay}
              onUpdateNotes={onUpdateNotes}
              onUpdatePriority={onUpdatePriority}
              availableDays={availableDays}
              userRole={userRole}
              isRerolling={isRerollingActivityId === act.id}
              isDragging={isDragging}
              tally={voteMap?.[act.id]}
            />
          ))}
          {orderedActivities.length === 0 && (
            <li className="px-5 py-8 text-center text-neutral-400 no-print">
              <p className="text-sm font-semibold">No activities yet</p>
              <p className="text-xs mt-1">Drag activities here or click + Add Location</p>
            </li>
          )}
        </ol>
      </SortableContext>

      <div className="px-5 py-3 border-t border-neutral-200 bg-neutral-50/70">
        <RoleGate role={userRole} required={['owner', 'editor']}>
          <button
            onClick={() => onAddActivity(day.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 bg-white hover:border-orange-500 hover:bg-orange-50 text-neutral-950 font-semibold text-xs transition-all"
          >
            <Plus size={16} /> + Add Location
          </button>
        </RoleGate>
      </div>
    </section>
  )
}

// --- Sortable Activity Item ---
interface SortableActivityItemProps {
  activity: Activity
  index: number
  trip: Trip
  onSelect?: (activityId: string) => void
  onVote: (activityId: string, value: 1 | -1) => void
  onDelete: (activityId: string) => void
  onReroll: (activity: Activity) => void
  onMoveToDay: (activityId: string, targetDayId: string) => void
  onUpdateNotes: (activityId: string, notes: string) => void
  onUpdatePriority: (activityId: string, priority: ActivityPriority) => void
  availableDays: { id: string; label: string }[]
  userRole?: string
  isRerolling?: boolean
  isDragging?: boolean
  isLast?: boolean
  nextActivity?: Activity | null
  tally?: { upvotes: number; downvotes: number; user_vote: number }
}

function SortableActivityItem({
  activity,
  index,
  trip,
  onSelect,
  onVote,
  onDelete,
  onReroll,
  onMoveToDay,
  onUpdateNotes,
  onUpdatePriority,
  availableDays,
  userRole,
  isRerolling,
  isDragging = false,
  isLast = false,
  nextActivity = null,
  tally,
}: SortableActivityItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging: itemIsDragging } = useSortable({ id: activity.id })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: itemIsDragging ? 0.5 : 1,
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      className="transition-shadows"
      {...attributes}
      {...listeners}
    >
      <ActivityCard
        activity={activity}
        position={index + 1}
        onSelect={onSelect}
        onVote={onVote}
        onDelete={onDelete}
        onReroll={onReroll}
        onMoveToDay={onMoveToDay}
        onUpdateNotes={onUpdateNotes}
        onUpdatePriority={onUpdatePriority}
        availableDays={availableDays}
        userRole={userRole}
        isRerolling={isRerolling}
        isDragging={itemIsDragging}
        tally={tally}
      />
      {!isLast && nextActivity && (
        <TransitConnector
          from={activity}
          to={nextActivity}
          isDragging={isDragging}
        />
      )}
    </li>
  )
}

// --- Drag Overlay ---
function ActivityDragOverlay({ activity }: { activity: Activity | null }) {
  if (!activity) return null

  const cat = (() => {
    const styles: Record<string, { hex: string; emoji: string; label: string; badgeClass: string }> = {
      sightseeing: { hex: '#3B82F6', emoji: '🏛️', label: 'Sightseeing', badgeClass: 'bg-[#FFF4EA] text-[#C25E12] border-[#FFC99A]' },
      food: { hex: '#F59E0B', emoji: '🍽️', label: 'Food', badgeClass: 'bg-amber-100 text-amber-700 border-amber-200' },
      transport: { hex: '#8B5CF6', emoji: '🚌', label: 'Transport', badgeClass: 'bg-[#EAF6EE] text-[#0E5529] border-[#9FD3AF]' },
      nature: { hex: '#10B981', emoji: '🌲', label: 'Nature', badgeClass: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
      culture: { hex: '#EC4899', emoji: '🎭', label: 'Culture', badgeClass: 'bg-[#FFF4EA] text-[#C25E12] border-[#FFC99A]' },
      stay: { hex: '#6366F1', emoji: '🏨', label: 'Stay', badgeClass: 'bg-[#EAF6EE] text-[#0E5529] border-[#9FD3AF]' },
      relaxation: { hex: '#06B6D4', emoji: '🧘', label: 'Relaxation', badgeClass: 'bg-[#FFF4EA] text-[#C25E12] border-[#FFC99A]' },
      adventure: { hex: '#EF4444', emoji: '🏔️', label: 'Adventure', badgeClass: 'bg-[#EAF6EE] text-[#0E5529] border-[#9FD3AF]' },
      shopping: { hex: '#F97316', emoji: '🛍️', label: 'Shopping', badgeClass: 'bg-orange-100 text-orange-700 border-orange-200' },
    }
    return styles[activity.category] || styles.sightseeing
  })()

  return (
    <DragOverlay>
      <div
        className="w-80 bg-white border-2 border-orange-500 rounded-xl shadow-xl p-3"
        style={{ pointerEvents: 'none', zIndex: 9999 }}
      >
        <div className="flex items-center gap-2">
          <span className="text-neutral-400">⋮⋮</span>
          <div className="flex-1 min-w-0">
            <h4 className="font-bold text-neutral-950 truncate">{activity.name}</h4>
            <div className="flex items-center gap-1.5 text-xs text-neutral-700 mt-1">
              <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 border ${cat.badgeClass}`}>
                <span>{cat.emoji}</span> {cat.label}
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin size={10} className="text-orange-600" /> {activity.location_name?.slice(0, 30)}...
              </span>
            </div>
          </div>
        </div>
      </div>
    </DragOverlay>
  )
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
  
  // Drag & Drop state
  const [activeActivity, setActiveActivity] = useState<Activity | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  
  // Re-roll state
  const [rerollingActivityId, setRerollingActivityId] = useState<string | null>(null)
  const [rerollingDayId, setRerollingDayId] = useState<string | null>(null)
  
  // Auto-save state
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const pendingChangesRef = useRef(false)
  const [exportToast, setExportToast] = useState<{ message: string; type: 'ics' | 'pdf' | 'offline' } | null>(null)
  const [survivalLoading, setSurvivalLoading] = useState(false)

  // Auth + community invite state
  const { user } = useAuth()
  const [postingInvite, setPostingInvite] = useState(false)
  const [invitePosted, setInvitePosted] = useState(false)
  const [groupPreference, setGroupPreference] = useState<GroupPreference>('both')

  // Live Trip Mode drawer open state.
  const [liveModeOpen, setLiveModeOpen] = useState(false)

  // AI Trip Story & Captions drawer open state.
  const [storyOpen, setStoryOpen] = useState(false)

  // AI Local Scam, Etiquette & Safety Briefing drawer open state.
  const [safetyBriefingOpen, setSafetyBriefingOpen] = useState(false)

  // AI Local Food & Must-Try Dishes drawer open state (null day = entire trip).
  const [localFoodOpen, setLocalFoodOpen] = useState(false)
  const [localFoodDay, setLocalFoodDay] = useState<number | null>(null)

  // AI "Golden Hour & Crowd-Beat" Smart Timing Advisor drawer open state.
  const [timingAdvisorOpen, setTimingAdvisorOpen] = useState(false)
  const [timingAdvisorDay, setTimingAdvisorDay] = useState<number | null>(null)

  // --- Trip Workspace Sidebar panel state (self-contained tools) ---
  const [groupChatOpen, setGroupChatOpen] = useState(false)
  const [expenseOpen, setExpenseOpen] = useState(false)
  const [driveOpen, setDriveOpen] = useState(false)
  const [packingOpen, setPackingOpen] = useState(false)
  const [meetupOpen, setMeetupOpen] = useState(false)
  // Live Weather Forecast slide-over (moved out of the hero into the sidebar).
  const [weatherOpen, setWeatherOpen] = useState(false)
  // Trip Applications slide-over + live pending count (sidebar badge).
  const [applicationsOpen, setApplicationsOpen] = useState(false)
  const [pendingAppCount, setPendingAppCount] = useState(0)
  // Mobile sidebar drawer.
  const [sidebarOpen, setSidebarOpen] = useState(false)
  // Icon-free accordion: which of the 4 tool classes is expanded.
  // Class 1 (AI & Live Guides) is expanded by default.
  const [openAccordion, setOpenAccordion] = useState<string | null>('ai')

  // Live destination weather (Open-Meteo, members only).
  const [liveWeather, setLiveWeather] = useState<LiveWeatherResponse | null>(null)
  const [weatherLoading, setWeatherLoading] = useState(false)

  // Map day_index -> rain alert info for per-day header pills.
  const weatherByDayIndex = useMemo(() => {
    const map: Record<number, { rain_alert: boolean; precip: number }> = {}
    for (const d of liveWeather?.days ?? []) {
      map[d.day_index] = { rain_alert: d.rain_alert, precip: d.precipitation_probability_max ?? 0 }
    }
    return map
  }, [liveWeather])

  // Activity vote tallies (live) — keyed by activity id.
  const [voteMap, setVoteMap] = useState<Record<string, { upvotes: number; downvotes: number; user_vote: number }>>({})
  const supabase = useMemo(() => createBrowserClient(), [])

  // Mutation version for race condition protection
  const mutationVersionRef = useRef(0)

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  const loadItinerary = useCallback(async () => {
    if (!isUuidLike(tripId)) return
    setLoadError(null)
    try {
      const it = await api.getItinerary(tripId)
      const loadedDays = it?.current_version?.days
      setDays(Array.isArray(loadedDays) ? loadedDays : [])
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load itinerary')
      setDays([])
    }
  }, [tripId])

  const loadVotes = useCallback(async () => {
    if (!isUuidLike(tripId)) return
    try {
      const rows = await api.getActivityVotes(tripId)
      const map: Record<string, { upvotes: number; downvotes: number; user_vote: number }> = {}
      for (const r of rows) map[r.activity_id] = { upvotes: r.upvotes, downvotes: r.downvotes, user_vote: r.user_vote }
      setVoteMap(map)
    } catch {
      /* non-critical */
    }
  }, [tripId])

  // Live activity-vote updates via Supabase Realtime.
  useEffect(() => {
    if (!isUuidLike(tripId)) return
    loadVotes()
    const channel = supabase
      .channel(`activity-votes-${tripId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'activity_votes', filter: `trip_id=eq.${tripId}` }, () => {
        loadVotes()
      })
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [tripId, supabase, loadVotes])

  // Live pending trip-application count for the sidebar badge (owner only).
  const ownerId = trip?.owner_id
  useEffect(() => {
    if (!isUuidLike(tripId)) return
    if (!ownerId || !user || ownerId !== user.id) {
      setPendingAppCount(0)
      return
    }
    let active = true
    api
      .getTripApplications(tripId)
      .then((apps) => {
        if (!active) return
        const list = Array.isArray(apps) ? apps : []
        setPendingAppCount(list.filter((a) => a.status === 'pending').length)
      })
      .catch(() => {
        if (active) setPendingAppCount(0)
      })
    return () => {
      active = false
    }
  }, [tripId, ownerId, user])

  const loadAll = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    // Short-circuit legacy mock ids (e.g. ``trip_1796484434534`` left over from
    // offline/demo mode). They are not real UUIDs and can never resolve to a
    // trip, so skip the network call and show a clean not-found state.
    if (!isUuidLike(tripId)) {
      setTrip(null)
      setLoadError('Trip not found')
      setLoading(false)
      return
    }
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

  // Fetch live destination weather for members (Open-Meteo, zero API key).
  useEffect(() => {
    if (!trip || !user) return
    if (!['owner', 'host', 'editor', 'member'].includes(trip.caller_role ?? '')) return
    let cancelled = false
    setWeatherLoading(true)
    api
      .getLiveWeather(trip.id)
      .then((w) => {
        if (!cancelled) setLiveWeather(w)
      })
      .catch(() => {
        /* non-critical: weather card simply stays hidden */
      })
      .finally(() => {
        if (!cancelled) setWeatherLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [trip, user])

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
      // Ignore malformed/unavailable storage
    }
  }, [tripId])

  // Auto-save function - persists intra-day reordering
  const saveItinerary = useCallback(async () => {
    if (!trip || !pendingChangesRef.current) return
    
    setSaveStatus('saving')
    try {
      // Persist day activity order for each day (intra-day reordering from drag-drop)
      for (const day of days) {
        const orderedActivities = (Array.isArray(day.activities) ? day.activities : [])
          .slice()
          .sort((a, b) => a.position - b.position)
        const activityIds = orderedActivities.map(a => a.id)
        
        if (activityIds.length > 1) {
          try {
            await api.reorderActivities(tripId, day.id, activityIds)
          } catch (err) {
            console.warn('Failed to reorder activities for day', day.id, err)
          }
        }
      }
      setSaveStatus('saved')
      setTimeout(() => setSaveStatus('idle'), 2000)
    } catch (err) {
      console.error('Auto-save failed:', err)
      setSaveStatus('error')
      setTimeout(() => setSaveStatus('idle'), 3000)
    }
    pendingChangesRef.current = false
  }, [trip, tripId, days])

  // Debounced auto-save trigger
  const triggerAutoSave = useCallback(() => {
    pendingChangesRef.current = true
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current)
    saveTimeoutRef.current = setTimeout(saveItinerary, 1000)
  }, [saveItinerary])

  // Cancel any pending auto-save when a mutation starts
  const cancelPendingAutoSave = useCallback(() => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current)
      saveTimeoutRef.current = null
    }
    pendingChangesRef.current = false
    setSaveStatus('idle')
  }, [])

  const handleDragStart = useCallback((event: DragStartEvent) => {
    const activity = event.active.data.current?.activity as Activity | undefined
    if (activity) {
      setActiveActivity(activity)
      setIsDragging(true)
    }
  }, [])

  const handleMoveToDay = useCallback(
    async (activityId: string, targetDayId: string) => {
      cancelPendingAutoSave()
      // Snapshot for rollback
      const previousDays = JSON.parse(JSON.stringify(days))
      const currentVersion = ++mutationVersionRef.current

      setActionError(null)
      try {
        // Call the correct move activity endpoint: POST /itinerary/activities/{id}/move
        await api.moveActivity(tripId, activityId, targetDayId)
        await loadItinerary()
        
        // Check if a newer mutation has occurred
        if (mutationVersionRef.current !== currentVersion) return
        
        triggerAutoSave()
      } catch (err) {
        // Rollback on failure
        setDays(previousDays)
        console.error('Move to day failed:', err)
        setActionError(err instanceof Error ? err.message : 'Failed to move activity')
      }
    },
    [days, tripId, loadItinerary, triggerAutoSave, cancelPendingAutoSave]
  )

  const handleDragEnd = useCallback(async (event: DragEndEvent) => {
    const { active, over } = event
    const activity = active.data.current?.activity as Activity | undefined
    
    setIsDragging(false)
    setActiveActivity(null)

    if (!activity || !over) return

    const targetId = over.id as string
    const sourceDayId = activity.day_id

    // Determine target day ID from drop target
    let targetDayId: string | null = null

    if (targetId.startsWith('day-')) {
      // Dropped on day container
      targetDayId = targetId.replace('day-', '')
    } else {
      // Dropped on an activity card - find its day
      const targetActivity = days.flatMap(d => d.activities).find(a => a.id === targetId)
      if (targetActivity) {
        targetDayId = targetActivity.day_id
      }
    }

    // If dropped on a different day
    if (targetDayId && targetDayId !== sourceDayId) {
      // Trigger move activity API via handleMoveToDay
      try {
        await handleMoveToDay(activity.id, targetDayId)
      } catch (err) {
        console.error('Move failed:', err)
      }
    }
    // If reordered within same day, the sortable handles it internally
    // Persistence happens via debounced saveItinerary -> reorderActivities
  }, [days, handleMoveToDay])

  const handleDragCancel = useCallback((_event: DragCancelEvent) => {
    setIsDragging(false)
    setActiveActivity(null)
  }, [])

  const handleGenerate = useCallback(async () => {
    setIsGenerating(true)
    setGenerateError(null)
    try {
      await api.generateItinerary(tripId, { max_places_per_day: maxPlacesPerDay })
      await loadItinerary()
    } catch (err) {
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

  const handleAddLocation = useCallback(
    async (dayId: string) => {
      setAddingToDay(dayId)
      setActionError(null)
      try {
        await api.addActivityViaBackend(tripId, dayId, {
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
        await api.deleteActivityViaBackend(tripId, activityId)
        await loadItinerary()
        triggerAutoSave()
      } catch (err) {
        console.error('Delete activity failed:', err)
        setActionError(err instanceof Error ? err.message : 'Failed to delete activity')
      }
    },
    [tripId, loadItinerary, triggerAutoSave]
  )

  const handleOptimizeDay = useCallback(
    async (dayId: string) => {
      setOptimizingDay(dayId)
      setActionError(null)
      try {
        await api.optimizeDay(tripId, dayId, { instruction: 'Rebalance this day schedule' })
        await loadItinerary()
        triggerAutoSave()
      } catch (err) {
        console.error('Optimize day failed:', err)
        setActionError(err instanceof Error ? err.message : 'Failed to optimize day')
      } finally {
        setOptimizingDay(null)
      }
    },
    [tripId, loadItinerary, triggerAutoSave]
  )

  const handleRerollActivity = useCallback(
    async (activity: Activity, userFeedback?: string) => {
      const day = days.find(d => d.activities.some(a => a.id === activity.id))
      if (!day) return

      cancelPendingAutoSave()
      // Snapshot for rollback
      const previousDays = JSON.parse(JSON.stringify(days))
      const currentVersion = ++mutationVersionRef.current

      setRerollingActivityId(activity.id)
      setActionError(null)
      try {
        // Collect all existing places across the trip
        const existingPlaces = days.flatMap(d => 
          d.activities.map(a => a.name).filter(n => n !== activity.name)
        )

        const result = await api.rerollItem(tripId, {
          destination: trip?.destination || '',
          day_number: day.day_index,
          target_type: 'activity',
          current_item: activity,
          existing_trip_places: existingPlaces,
          max_places_per_day: maxPlacesPerDay,
          user_feedback: userFeedback,
        })

        // Check if a newer mutation has occurred
        if (mutationVersionRef.current !== currentVersion) return

        if (result.activity) {
          // Update the activity locally
          setDays(prev => prev.map(d => ({
            ...d,
            activities: d.activities.map(a => 
              a.id === activity.id ? { ...a, ...result.activity! } : a
            )
          })))
          triggerAutoSave()
        }
      } catch (err) {
        // Rollback on failure
        setDays(previousDays)
        console.error('Re-roll activity failed:', err)
        setActionError(err instanceof Error ? err.message : 'Failed to re-roll activity')
      } finally {
        setRerollingActivityId(null)
      }
    },
    [days, trip, tripId, maxPlacesPerDay, triggerAutoSave, cancelPendingAutoSave]
  )

  const handleRerollDay = useCallback(
    async (day: Day, userFeedback?: string) => {
      cancelPendingAutoSave()
      // Snapshot for rollback
      const previousDays = JSON.parse(JSON.stringify(days))
      const currentVersion = ++mutationVersionRef.current

      setRerollingDayId(day.id)
      setActionError(null)
      try {
        const existingPlaces = days
          .filter(d => d.id !== day.id)
          .flatMap(d => (Array.isArray(d.activities) ? d.activities : []).map(a => a.name))

        const result = await api.rerollItem(tripId, {
          destination: trip?.destination || '',
          day_number: day.day_index,
          target_type: 'day',
          current_item: day.activities,
          existing_trip_places: existingPlaces,
          max_places_per_day: maxPlacesPerDay,
          user_feedback: userFeedback,
        })

        // Check if a newer mutation has occurred
        if (mutationVersionRef.current !== currentVersion) return

        if (result.activities) {
          setDays(prev => prev.map(d => 
            d.id === day.id ? { ...d, activities: result.activities! } : d
          ))
          triggerAutoSave()
        }
      } catch (err) {
        // Rollback on failure
        setDays(previousDays)
        console.error('Re-roll day failed:', err)
        setActionError(err instanceof Error ? err.message : 'Failed to re-roll day')
      } finally {
        setRerollingDayId(null)
      }
    },
    [days, trip, tripId, maxPlacesPerDay, triggerAutoSave, cancelPendingAutoSave]
  )

  const handleUpdateNotes = useCallback(
    async (activityId: string, notes: string) => {
      cancelPendingAutoSave()
      // Snapshot for rollback
      const previousDays = JSON.parse(JSON.stringify(days))
      const currentVersion = ++mutationVersionRef.current

      setActionError(null)
      try {
        await api.updateActivityViaBackend(tripId, activityId, { notes })
        
        // Check if a newer mutation has occurred
        if (mutationVersionRef.current !== currentVersion) return
        
        triggerAutoSave()
      } catch (err) {
        // Rollback on failure
        setDays(previousDays)
        console.error('Update notes failed:', err)
        setActionError(err instanceof Error ? err.message : 'Failed to update notes')
      }
    },
    [days, tripId, triggerAutoSave, cancelPendingAutoSave]
  )

  const handleUpdatePriority = useCallback(
    async (activityId: string, priority: ActivityPriority) => {
      cancelPendingAutoSave()
      const previousDays = JSON.parse(JSON.stringify(days))
      const currentVersion = ++mutationVersionRef.current

      // Optimistic local update.
      setDays((prev) =>
        prev.map((d) => ({
          ...d,
          activities: d.activities.map((a) => (a.id === activityId ? { ...a, priority } : a)),
        }))
      )
      setActionError(null)
      try {
        await api.updateActivityViaBackend(tripId, activityId, { priority })
        if (mutationVersionRef.current !== currentVersion) return
        triggerAutoSave()
      } catch (err) {
        setDays(previousDays)
        console.error('Update priority failed:', err)
        setActionError(err instanceof Error ? err.message : 'Failed to update priority')
      }
    },
    [days, tripId, triggerAutoSave, cancelPendingAutoSave]
  )

  const handlePostInvite = useCallback(async () => {
    if (!trip) return
    setPostingInvite(true)
    try {
      await api.postCommunityMessage({
        content: '',
        message_type: 'trip_invite',
        trip_id: trip.id,
        group_preference: groupPreference,
      })
      setInvitePosted(true)
      setTimeout(() => setInvitePosted(false), 3000)
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to post trip invite to community chat.')
    } finally {
      setPostingInvite(false)
    }
  }, [trip, groupPreference])

  const handleDownloadSurvivalPack = useCallback(async () => {
    if (!trip) return
    setSurvivalLoading(true)
    try {
      await api.downloadSurvivalPack(trip.id, trip.title)
      setExportToast({
        message: 'Offline Survival Pack saved! Opens in Airplane Mode with zero internet.',
        type: 'offline',
      })
    } catch (err) {
      setExportToast({
        message: err instanceof Error ? err.message : 'Failed to export Offline Survival Pack',
        type: 'offline',
      })
    } finally {
      setTimeout(() => setExportToast(null), 3500)
      setSurvivalLoading(false)
    }
  }, [trip])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-neutral-200 border-t-orange-500 animate-spin" />
          <span className="text-sm font-semibold text-neutral-700">Loading trip…</span>
        </div>
      </div>
    )
  }

  if (!trip) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="flex flex-col items-center gap-3">
          <p className="text-sm font-semibold text-neutral-700">{loadError || 'Trip not found'}</p>
          <Link href="/dashboard" className="px-3 py-1.5 rounded-lg border border-neutral-300 bg-white hover:border-orange-500 hover:bg-orange-50 text-neutral-950 font-semibold text-xs transition-all">
            Back to Dashboard
          </Link>
        </div>
      </div>
    )
  }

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
    <div className="flex w-full items-center gap-1 rounded-lg border border-neutral-300 bg-neutral-50 p-1">
      <span className="pl-1 pr-0.5 text-[10px] font-bold uppercase tracking-wide text-neutral-500">
        Places
      </span>
      <div className="flex flex-1 items-center gap-0.5" role="group" aria-label="Max places per day">
        {MAX_PLACES_OPTIONS.map((count) => {
          const active = maxPlacesPerDay === count
          return (
            <button
              key={count}
              type="button"
              aria-pressed={active}
              onClick={() => setMaxPlacesPerDay(count)}
              className={`h-6 flex-1 rounded-md text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
                active
                  ? 'bg-orange-500 text-white shadow-sm'
                  : 'text-neutral-700 hover:bg-white hover:text-orange-700'
              }`}
            >
              {count}
            </button>
          )
        })}
      </div>
    </div>
  )

  const groupPrefSelector = (
    <div
      role="radiogroup"
      aria-label="Safety group"
      className="flex w-full items-center gap-1 rounded-lg border border-neutral-300 bg-neutral-50 p-1"
    >
      {(
        [
          { v: 'ladies_only', label: 'Ladies' },
          { v: 'gents_only', label: 'Gents' },
          { v: 'both', label: 'Both' },
        ] as { v: GroupPreference; label: string }[]
      ).map((o) => {
        const active = groupPreference === o.v
        return (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={postingInvite}
            onClick={() => setGroupPreference(o.v)}
            className={`flex-1 rounded-md px-2 py-1 text-xs font-semibold transition-colors ${
              active
                ? 'border border-orange-500/60 bg-orange-50 text-orange-700'
                : 'text-neutral-700 hover:bg-white hover:text-neutral-950'
            } ${postingInvite ? 'cursor-not-allowed opacity-60' : ''}`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )

  const availableDays = dayList.map(d => ({ id: d.id, label: `Day ${d.day_index}${d.theme ? ` – ${d.theme}` : ''}` }))

  const memberRole = trip?.caller_role ?? ''
  const isMember = ['owner', 'host', 'editor', 'member'].includes(memberRole)
  const isOwner = !!trip && !!user && trip.owner_id === user.id
  const canEditTrip = ['owner', 'host', 'editor'].includes(memberRole)

  return (
    <div className="min-h-screen bg-white">
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className="w-full px-6 py-6 lg:px-10">
          {/* Mobile: Trip Tools drawer toggle */}
          <div className="mb-4 md:hidden">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="w-full justify-center inline-flex items-center px-3 py-2 rounded-lg border border-neutral-300 bg-white hover:border-orange-500 hover:bg-orange-50 text-neutral-950 font-semibold text-sm transition-all"
            >
              Trip Tools
            </button>
          </div>

          <div className="md:grid md:grid-cols-[275px_1fr] md:gap-6 md:items-start">
            {/* Mobile sidebar backdrop */}
            {sidebarOpen && (
              <div
                className="fixed inset-0 z-40 bg-neutral-900/40 backdrop-blur-sm md:hidden"
                onClick={() => setSidebarOpen(false)}
                aria-hidden="true"
              />
            )}

            {/* ===== Trip Workspace Sidebar (icon-free 4-class accordion) ===== */}
            <aside
              className={`z-50 flex-col gap-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-3 shadow-sm md:sticky md:top-16 md:h-[calc(100vh-4rem)] md:w-[275px] md:overflow-y-auto ${
                sidebarOpen
                  ? 'fixed inset-y-0 left-0 flex w-[285px] overflow-y-auto'
                  : 'hidden md:flex'
              }`}
              aria-label="Trip workspace tools"
            >
              <Link
                href="/dashboard"
                className="flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold text-neutral-950 transition-colors hover:border-orange-500 hover:bg-orange-50"
              >
                ← Back to Dashboard
              </Link>

              <div className="flex items-center justify-between px-1 md:hidden">
                <span className="font-bold text-neutral-950">Trip Tools</span>
                <button
                  onClick={() => setSidebarOpen(false)}
                  className="rounded p-1 text-neutral-400 hover:text-neutral-700"
                  aria-label="Close trip tools"
                >
                  ✕
                </button>
              </div>

              {/* --- Class 1: AI & Live Guides (expanded by default) --- */}
              {isMember && (
                <AccordionSection
                  id="ai"
                  title="AI & Live Guides"
                  open={openAccordion === 'ai'}
                  onToggle={(id) => setOpenAccordion((cur) => (cur === id ? null : id))}
                >
                  <SidebarNavRow
                    label="Live Trip Mode"
                    onClick={() => { setLiveModeOpen(true); setSidebarOpen(false); }}
                  />
                  {(dayList ?? []).length > 0 && (
                    <SidebarNavRow
                      label="Crowd-Beat & Golden Hour"
                      onClick={() => { setTimingAdvisorDay(dayList[0]?.day_index ?? 1); setTimingAdvisorOpen(true); setSidebarOpen(false); }}
                    />
                  )}
                  <SidebarNavRow
                    label="Local Food & Cafes"
                    onClick={() => { setLocalFoodDay(null); setLocalFoodOpen(true); setSidebarOpen(false); }}
                  />
                  <SidebarNavRow
                    label="Safety & Scam Guide"
                    onClick={() => { setSafetyBriefingOpen(true); setSidebarOpen(false); }}
                  />
                  <SidebarNavRow
                    label="Trip Story & Captions"
                    onClick={() => { setStoryOpen(true); setSidebarOpen(false); }}
                  />
                  <SidebarNavRow
                    label="Live Weather Forecast"
                    onClick={() => { setWeatherOpen(true); setSidebarOpen(false); }}
                  />
                </AccordionSection>
              )}

              {/* --- Class 2: Group & Community --- */}
              {isMember && (
                <AccordionSection
                  id="group"
                  title="Group & Community"
                  open={openAccordion === 'group'}
                  onToggle={(id) => setOpenAccordion((cur) => (cur === id ? null : id))}
                >
                  <SidebarNavRow
                    label="Private Group Chat"
                    onClick={() => { setGroupChatOpen(true); setSidebarOpen(false); }}
                  />
                  {isOwner && (
                    <SidebarNavRow
                      label="Trip Applications"
                      onClick={() => { setApplicationsOpen(true); setSidebarOpen(false); }}
                      right={pendingAppCount > 0 ? (
                        <span className="ml-auto inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-orange-500 px-1 text-[10px] font-bold text-white">
                          {pendingAppCount > 99 ? '99+' : pendingAppCount}
                        </span>
                      ) : undefined}
                    />
                  )}
                  <SidebarNavRow
                    label="Meetup Point Pin"
                    onClick={() => { setMeetupOpen(true); setSidebarOpen(false); }}
                  />
                  {isOwner && (
                    <SidebarNavRow
                      label={postingInvite ? 'Posting…' : invitePosted ? 'Posted!' : 'Post Community Invite'}
                      disabled={postingInvite || invitePosted}
                      onClick={handlePostInvite}
                    />
                  )}
                  {isOwner && !invitePosted && (
                    <div className="px-1 py-1">{groupPrefSelector}</div>
                  )}
                </AccordionSection>
              )}

              {/* --- Class 3: Packing & Budget --- */}
              {isMember && (
                <AccordionSection
                  id="packing"
                  title="Packing & Budget"
                  open={openAccordion === 'packing'}
                  onToggle={(id) => setOpenAccordion((cur) => (cur === id ? null : id))}
                >
                  <SidebarNavRow
                    label="Packing & Checklist"
                    onClick={() => { setPackingOpen(true); setSidebarOpen(false); }}
                  />
                  <SidebarNavRow
                    label="Expense Splitter"
                    onClick={() => { setExpenseOpen(true); setSidebarOpen(false); }}
                  />
                  <SidebarNavRow
                    label="Shared Drive Album"
                    onClick={() => { setDriveOpen(true); setSidebarOpen(false); }}
                  />
                </AccordionSection>
              )}

              {/* --- Class 4: Trip Settings & Exports --- */}
              <AccordionSection
                id="settings"
                title="Trip Settings & Exports"
                open={openAccordion === 'settings'}
                onToggle={(id) => setOpenAccordion((cur) => (cur === id ? null : id))}
              >
                {(dayList ?? []).length > 0 && (
                  <>
                    <div className="px-1 py-1">{paceSelector}</div>
                    <RoleGate role={trip.caller_role ?? 'owner'} required={['owner', 'editor']}>
                      <SidebarNavRow
                        label={isGenerating ? 'Regenerating…' : 'Regenerate AI Plan'}
                        disabled={isGenerating}
                        onClick={handleGenerate}
                      />
                    </RoleGate>
                  </>
                )}
                {(dayList ?? []).length > 0 && (
                  <>
                    <SidebarNavRow
                      label="Export Calendar (.ics)"
                      disabled={!trip || dayList.length === 0}
                      onClick={() => {
                        if (!trip) return
                        downloadTripIcs({ ...trip, days: dayList })
                        setExportToast({ message: 'Calendar (.ics) exported', type: 'ics' })
                        setTimeout(() => setExportToast(null), 3000)
                      }}
                    />
                    <SidebarNavRow
                      label="Save PDF"
                      disabled={dayList.length === 0}
                      onClick={() => {
                        window.print()
                        setExportToast({ message: 'Print / Save PDF', type: 'pdf' })
                        setTimeout(() => setExportToast(null), 3000)
                      }}
                    />
                    {isMember && (
                      <SidebarNavRow
                        label={survivalLoading ? 'Packing…' : 'Offline Survival Pack'}
                        disabled={survivalLoading}
                        onClick={handleDownloadSurvivalPack}
                      />
                    )}
                  </>
                )}
              </AccordionSection>
            </aside>

            {/* ===== Main content: essential info + itinerary only ===== */}
            <main className="mt-6 w-full min-w-0 px-6 py-6 md:mt-0 lg:px-10">
              <header className="mb-6">
                <div className="rounded-2xl border border-neutral-300 bg-white p-5 sm:p-6 shadow-sm">
                  <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.2fr_1fr] xl:items-start">
                    {/* Left: Trip Details (icon-free) */}
                    <div className="min-w-0">
                      <h1 className="text-3xl sm:text-4xl font-bold text-neutral-950 leading-tight">
                        {trip.title}
                      </h1>
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 border border-orange-500/40 text-orange-700 font-semibold">
                          {trip.destination}
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-neutral-100 border border-neutral-300 text-neutral-900 font-semibold">
                          {formatDateRange(trip.start_date, trip.end_date)}
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-neutral-100 border border-neutral-300 text-neutral-900 font-semibold">
                          {trip.travelers} traveler{trip.travelers === 1 ? '' : 's'}
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-500/40 text-emerald-700 font-semibold">
                          {formatCost(trip.budget_minor, trip.currency)}
                        </span>
                        {styleLabel ? (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-neutral-100 border border-neutral-300 text-neutral-800 text-xs font-semibold">
                            {styleLabel} trip style
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {/* Right: Pre-Trip Meetup Point & Time (icon-free) */}
                    {trip && user && isMember && (
                      <div className="min-w-0">
                        <HeroMeetupCard
                          tripId={trip.id}
                          destination={trip.destination}
                          canEdit={canEditTrip}
                          day1StartISO={firstActivityStartISO(dayList)}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </header>

          {/* Live Trip Mode — one-tap safety check-ins & cab card (members only) */}
          {trip && user && ['owner', 'host', 'editor', 'member'].includes(trip.caller_role ?? '') && (
            <LiveTripMode
              tripId={trip.id}
              destination={trip.destination}
              startDate={trip.start_date}
              endDate={trip.end_date}
              days={dayList}
              currentUserId={user.id}
              canEdit={['owner', 'host', 'editor'].includes(trip.caller_role ?? '')}
              open={liveModeOpen}
              onClose={() => setLiveModeOpen(false)}
              onItineraryChanged={loadItinerary}
              onOpenSafetyBriefing={() => setSafetyBriefingOpen(true)}
            />
          )}

          {/* AI Trip Story & Social Caption Generator (members only) */}
          {trip && user && ['owner', 'host', 'editor', 'member'].includes(trip.caller_role ?? '') && (
            <TripStoryGenerator
              tripId={trip.id}
              hasDriveLink={Boolean(trip.shared_drive_url)}
              open={storyOpen}
              onClose={() => setStoryOpen(false)}
            />
          )}

          {/* AI Local Scam, Etiquette & Safety Briefing (members only) */}
          {trip && user && ['owner', 'host', 'editor', 'member'].includes(trip.caller_role ?? '') && (
            <TripSafetyBriefing
              tripId={trip.id}
              open={safetyBriefingOpen}
              onClose={() => setSafetyBriefingOpen(false)}
            />
          )}

          {/* AI Local Food & Must-Try Dishes Guide (members only) */}
          {trip && user && ['owner', 'host', 'editor', 'member'].includes(trip.caller_role ?? '') && (
            <TripLocalFoodDrawer
              tripId={trip.id}
              destination={trip.destination}
              days={dayList.map((d) => ({ id: d.id, day_index: d.day_index }))}
              canEdit={['owner', 'host', 'editor'].includes(trip.caller_role ?? '')}
              initialDayNumber={localFoodDay}
              open={localFoodOpen}
              onClose={() => setLocalFoodOpen(false)}
              onAddedToDay={loadItinerary}
            />
          )}

          {/* AI "Golden Hour & Crowd-Beat" Smart Timing Advisor (members only) */}
          {trip && user && ['owner', 'host', 'editor', 'member'].includes(trip.caller_role ?? '') && (dayList ?? []).length > 0 && (
            <TripTimingAdvisorDrawer
              tripId={trip.id}
              destination={trip.destination}
              days={dayList.map((d) => ({ id: d.id, day_index: d.day_index }))}
              canEdit={['owner', 'host', 'editor'].includes(trip.caller_role ?? '')}
              initialDayNumber={timingAdvisorDay}
              open={timingAdvisorOpen}
              onClose={() => setTimingAdvisorOpen(false)}
              onApplied={loadItinerary}
            />
          )}

          {/* Save Status Indicator */}
          {saveStatus !== 'idle' && (
            <div className="mb-4 flex items-center justify-center gap-2 text-sm font-semibold">
              {saveStatus === 'saving' && (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
                  <span className="text-orange-700">Saving…</span>
                </>
              )}
              {saveStatus === 'saved' && (
                <>
                  <CheckCircle className="w-4 h-4 text-emerald-600" />
                  <span className="text-emerald-700">Saved</span>
                </>
              )}
              {saveStatus === 'error' && (
                <>
                  <AlertCircle className="w-4 h-4 text-orange-500" />
                  <span className="text-orange-700">Save failed</span>
                </>
              )}
            </div>
          )}

          {exportToast && (
            <div className="mb-4 flex items-center justify-center gap-2 text-sm font-semibold">
              {exportToast.type === 'ics' ? (
                <>
                  <CalendarPlus className="w-4 h-4 text-emerald-600" />
                  <span className="text-emerald-700">{exportToast.message}</span>
                </>
              ) : exportToast.type === 'offline' ? (
                <>
                  <WifiOff className="w-4 h-4 text-orange-500" />
                  <span className="text-orange-700">{exportToast.message}</span>
                </>
              ) : (
                <>
                  <Printer className="w-4 h-4 text-orange-500" />
                  <span className="text-orange-700">{exportToast.message}</span>
                </>
              )}
            </div>
          )}

          {generationWarning ? (
            <div role="alert" className="mb-6 flex items-start gap-2 rounded-lg border border-orange-300 bg-orange-50 px-4 py-3 text-sm font-semibold text-orange-800">
              <span className="flex-1">{generationWarning}</span>
              <button type="button" onClick={() => setGenerationWarning(null)} className="text-orange-600 hover:text-orange-800 font-bold" aria-label="Dismiss">×</button>
            </div>
          ) : null}

          {loadError ? (
            <div role="alert" className="mb-6 flex items-start gap-2 rounded-lg border border-orange-300 bg-orange-50 px-4 py-3 text-sm font-semibold text-orange-800">
              <span className="font-bold">Could not load itinerary:</span>
              <span className="flex-1">{loadError}</span>
            </div>
          ) : null}

          {actionError ? (
            <div role="alert" className="mb-6 flex items-start gap-2 rounded-lg border border-orange-300 bg-orange-50 px-4 py-3 text-sm font-semibold text-orange-800">
              <span className="font-bold">Action failed:</span>
              <span className="flex-1">{actionError}</span>
            </div>
          ) : null}

          {generateError ? (
            <div role="alert" className="mb-6 flex items-start gap-2 rounded-lg border border-orange-300 bg-orange-50 px-4 py-3 text-sm font-semibold text-orange-800">
              <span className="font-bold">Generation failed:</span>
              <span className="flex-1">{generateError}</span>
              <button type="button" onClick={() => setGenerateError(null)} className="text-orange-500 hover:text-orange-700 font-bold" aria-label="Dismiss">×</button>
            </div>
          ) : null}

          {isGenerating && (dayList ?? []).length === 0 ? (
            <div className="mb-6 flex items-center gap-2 rounded-lg border border-neutral-300 bg-neutral-50 px-4 py-3 text-sm font-semibold text-neutral-900">
              <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
              Generating your day-by-day itinerary with AI…
            </div>
          ) : null}

          {(dayList ?? []).length === 0 ? (
            <div className="rounded-2xl border border-neutral-300 bg-white p-10 text-center shadow-sm no-print">
              <div className="mx-auto w-14 h-14 rounded-full bg-orange-50 border border-orange-500/40 flex items-center justify-center mb-4">
                <Sparkles size={26} className="text-orange-600" />
              </div>
              <h2 className="text-xl font-bold text-neutral-950 mb-2">No itinerary yet</h2>
              <p className="text-neutral-700 text-sm mb-6 max-w-md mx-auto">
                Generate a complete day-by-day plan with AI, tailored to your destination, budget, and travel style.
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                {paceSelector}
                <button onClick={handleGenerate} disabled={isGenerating} className="inline-flex items-center gap-2 rounded-lg bg-[#FF8832] hover:bg-[#E8741F] disabled:opacity-60 px-4 py-2.5 text-sm font-bold text-white transition-colors">
                  {isGenerating ? (
                    <span className="flex items-center gap-2">Generating… <Sparkles className="w-4 h-4 animate-spin" /></span>
                  ) : (
                    <span className="flex items-center gap-2"><Sparkles className="w-4 h-4" /> Generate AI Itinerary Now</span>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-8">
              {dayList.map((day) => {
                const activities = Array.isArray(day?.activities) ? day.activities : []
                const dayCost = activities.reduce((sum, a) => sum + (a.estimated_cost_minor || 0), 0)
                const orderedActivities = activities.slice().sort((a, b) => a.position - b.position)
                const verifiedActivities = orderedActivities.filter((a) => hasCoordinates(a) && !a.location_unverified)
                const mappedActivities = verifiedActivities.length ? verifiedActivities : orderedActivities.filter((a) => hasCoordinates(a))

                return (
                  <DayContainer
                    key={day.id}
                    day={day}
                    activities={activities}
                    trip={trip}
                    onActivitySelect={() => {}}
                    onVote={async (activityId, value) => {
                      try {
                        const current = voteMap[activityId]?.user_vote ?? 0
                        const next = current === value ? 0 : value
                        await api.setActivityVote(tripId, activityId, next)
                        await loadVotes()
                      } catch (err) {
                        console.error('Vote failed:', err)
                      }
                    }}
                    onDelete={handleDelete}
                    onReroll={handleRerollActivity}
                    onMoveToDay={handleMoveToDay}
                    onUpdateNotes={handleUpdateNotes}
                    onUpdatePriority={handleUpdatePriority}
                    onAddActivity={handleAddLocation}
                    onOptimizeDay={handleOptimizeDay}
                    onRerollDay={handleRerollDay}
                    onOpenFood={(n) => { setLocalFoodDay(n); setLocalFoodOpen(true); }}
                    onOpenTiming={(n) => { setTimingAdvisorDay(n); setTimingAdvisorOpen(true); }}
                    availableDays={availableDays}
                    userRole={trip.caller_role ?? 'owner'}
                    isRerollingDay={rerollingDayId === day.id}
                    isRerollingActivityId={rerollingActivityId || undefined}
                    isSaving={saveStatus === 'saving'}
                    isDragging={isDragging}
                    voteMap={voteMap}
                    rainAlert={weatherByDayIndex[day.day_index]}
                  />
                )
              })}
            </div>
          )}
            </main>
          </div>

          {/* Controlled self-contained tools (opened from the sidebar) */}
          {trip && user && ['owner', 'host', 'editor', 'member'].includes(trip.caller_role ?? '') && (
            <TripGroupChat
              tripId={trip.id}
              isMember
              isOwner={(trip.caller_role ?? '') === 'owner'}
              destination={trip.destination}
              open={groupChatOpen}
              onClose={() => setGroupChatOpen(false)}
            />
          )}
          {trip && user && isMember && (
            <>
              <ToolPanel open={expenseOpen} onClose={() => setExpenseOpen(false)} title="Expense Splitter">
                <TripExpenseSplitter tripId={trip.id} currency={trip.currency} currentUserId={user.id} />
              </ToolPanel>
              <ToolPanel open={driveOpen} onClose={() => setDriveOpen(false)} title="Shared Drive Album">
                <SharedDriveCard
                  trip={trip}
                  currentUserId={user.id}
                  canEdit={['owner', 'host', 'editor'].includes(trip.caller_role ?? '')}
                  onUpdated={(updated) => setTrip(updated)}
                />
              </ToolPanel>
              <ToolPanel open={packingOpen} onClose={() => setPackingOpen(false)} title="Packing &amp; Group Checklist">
                <TripPackingList tripId={trip.id} currentUserId={user.id} />
              </ToolPanel>
              {trip.owner_id === user.id && (
                <ToolPanel open={applicationsOpen} onClose={() => setApplicationsOpen(false)} title="Trip Applications">
                  <HostReviewPanel tripId={trip.id} />
                </ToolPanel>
              )}
              <ToolPanel open={meetupOpen} onClose={() => setMeetupOpen(false)} title="Meetup Point">
                <MeetupPinBanner
                  tripId={trip.id}
                  destination={trip.destination}
                  canEdit={canEditTrip}
                  currentUserId={user.id}
                  stops={(dayList[0]?.activities ?? [])
                    .slice()
                    .sort((a, b) => a.position - b.position)
                    .map((a) => ({ name: a.name, lat: a.lat, lng: a.lng }))}
                />
              </ToolPanel>
              <ToolPanel open={weatherOpen} onClose={() => setWeatherOpen(false)} title="Live Weather Forecast">
                <TripWeatherCard weather={liveWeather} loading={weatherLoading} />
              </ToolPanel>
            </>
          )}
        </div>

        <ActivityDragOverlay activity={activeActivity} />
      </DndContext>
    </div>
  )
}