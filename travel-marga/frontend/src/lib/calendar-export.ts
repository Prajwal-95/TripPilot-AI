/**
 * Offline .ics Calendar Export for TripPilot AI.
 *
 * Pure TypeScript, zero heavy dependencies. Generates a valid RFC 5545
 * VCALENDAR file from a Trip + its current Day/Activity state so travelers
 * can import their full itinerary into Google Calendar / Apple Calendar.
 */

import type { Trip, Day } from '@/types/api'

const PRODID = '-//TripPilot AI//Itinerary//EN'
const CAL_NAME = 'TripPilot AI Itinerary'

/** Escape text for ICS (RFC 5545) text property values. */
function icsEscape(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '')
}

/** Fold long ICS lines to 75 octets per RFC 5545 line folding rules. */
function foldLine(line: string): string {
  const result: string[] = []
  let remaining = line
  while (remaining.length > 75) {
    result.push(remaining.slice(0, 75))
    remaining = ' ' + remaining.slice(75)
  }
  result.push(remaining)
  return result.join('\r\n')
}

/** Format a Date as YYYYMMDD (floating date, no timezone). */
function formatIcsDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
}

/** Format a Date as YYYYMMDDTHHMMSS (floating local time). */
function formatIcsDateTime(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`
}

/** Slug a destination string into a safe filename segment. */
function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'trip'
}

/** Default durations (minutes) by category when none is specified. */
const DEFAULT_DURATION_MIN = 120

/** Map free-text time-of-day hints to sensible default local start hours. */
function parseStartHour(startTime: string | undefined | null): number {
  const raw = (startTime || '').trim().toLowerCase()
  if (!raw) return 9

  // Exact HH:MM or HH:MM:SS
  const timeMatch = raw.match(/^(\d{1,2}):(\d{2})/)
  if (timeMatch) {
    const h = parseInt(timeMatch[1], 10)
    if (Number.isFinite(h) && h >= 0 && h <= 23) return h
  }

  if (raw.includes('morning')) return 9
  if (raw.includes('afternoon') || raw.includes('midday')) return 13
  if (raw.includes('evening')) return 18
  if (raw.includes('night')) return 20
  return 9
}

/** Build a Google Maps link for an activity, falling back to a name search. */
function activityMapsUrl(activity: { lat?: number | null; lng?: number | null; location_name?: string }): string {
  if (
    typeof activity.lat === 'number' &&
    Number.isFinite(activity.lat) &&
    typeof activity.lng === 'number' &&
    Number.isFinite(activity.lng)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${activity.lat},${activity.lng}`
  }
  const query = encodeURIComponent(activity.location_name || '')
  return `https://www.google.com/maps/search/?api=1&query=${query}`
}

/**
 * Download the trip's full itinerary as an .ics calendar file.
 *
 * Reflects live state (reordered stops, moved days, deleted items, custom
 * notes) because it reads directly from the passed `trip` object.
 */
export function downloadTripIcs(trip: Trip & { days?: Day[] }): void {
  // Fall back to tomorrow if start_date is missing.
  const start = trip.start_date ? new Date(`${trip.start_date}T00:00:00`) : new Date()
  if (Number.isNaN(start.getTime())) {
    start.setDate(new Date().getDate() + 1)
  }

  const days = trip.days ?? []
  const events: string[] = []

  for (const day of days) {
    const dayIndex = typeof day.day_index === 'number' ? day.day_index : 1
    const dayDate = new Date(start.getTime())
    dayDate.setDate(start.getDate() + (dayIndex - 1))

    const activities = Array.isArray(day.activities)
      ? [...day.activities].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      : []

    for (const activity of activities) {
      const startHour = parseStartHour(activity.start_time)
      const durationMin = activity.duration_min && activity.duration_min > 0 ? activity.duration_min : DEFAULT_DURATION_MIN

      const dtstart = new Date(dayDate.getTime())
      dtstart.setHours(startHour, 0, 0, 0)

      const dtend = new Date(dtstart.getTime() + durationMin * 60 * 1000)

      const uid = `${trip.id}-day${dayIndex}-${activity.id}@trippilot.ai`
      const summary = `[Day ${dayIndex}] ${activity.name || 'Untitled Activity'}`
      const location = icsEscape(`${activity.location_name || activity.name || ''}, ${trip.destination}`)
      const notesBlock = activity.notes ? `\n\nNotes: ${icsEscape(activity.notes)}` : ''
      const mapsLink = activityMapsUrl(activity)
      const description = `${icsEscape(activity.location_name || activity.name || '')}${notesBlock}\n\nMap: ${mapsLink}`.trim()

      const vevent = [
        'BEGIN:VEVENT',
        `UID:${uid}`,
        `DTSTAMP:${formatIcsDateTime(new Date())}`,
        `DTSTART:${formatIcsDateTime(dtstart)}`,
        `DTEND:${formatIcsDateTime(dtend)}`,
        `SUMMARY:${icsEscape(summary)}`,
        `LOCATION:${location}`,
        `DESCRIPTION:${icsEscape(description)}`,
        'END:VEVENT',
      ].map(foldLine).join('\r\n')

      events.push(vevent)
    }
  }

  const ics = [
    'BEGIN:VCALENDAR',
    'PRODID:' + PRODID,
    'VERSION:2.0',
    'CALSCALE:GREGORIAN',
    `METHOD:PUBLISH`,
    `X-WR-CALNAME:${icsEscape(CAL_NAME)}`,
    `X-WR-TIMEZONE:UTC`,
    ...events,
    'END:VCALENDAR',
  ].map(foldLine).join('\r\n') + '\r\n'

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${slugify(trip.destination)}-itinerary.ics`
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}
