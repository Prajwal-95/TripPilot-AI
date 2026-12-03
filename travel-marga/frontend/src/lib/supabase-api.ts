/* eslint-disable @typescript-eslint/no-explicit-any */
import { api } from './api-client'
import {
  createBrowserClient,
  signOut,
  getCurrentUser,
  updateProfile,
  type AuthUser,
} from './supabase'
import type {
  Trip,
  CreateTripRequest,
  TripPageResponse,
  Day,
  Activity,
  Message,
  Expense,
  Member,
  PackingItem,
  Booking,
  ItineraryResponse,
  Invite,
} from '@/types/api'

let supabase: any = null // eslint-disable-line @typescript-eslint/no-explicit-any

function getClient(): any { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!supabase) {
    supabase = createBrowserClient()
  }
  return supabase
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export async function supabaseSignUp(email: string, password: string, displayName: string) {
  const { data, error } = await getClient().auth.signUp({
    email,
    password,
    options: { data: { display_name: displayName } },
  })
  if (error) throw error
  return data
}

export async function supabaseSignIn(email: string, password: string) {
  const { data, error } = await getClient().auth.signInWithPassword({ email, password })
  if (error) throw error
  return data
}

export async function supabaseSignOut() {
  await signOut()
}

export async function supabaseGetCurrentUser(): Promise<AuthUser | null> {
  return getCurrentUser()
}

export async function supabaseUpdateProfile(updates: {
  display_name?: string
  avatar_url?: string | null
  bio?: string | null
  preferred_currency?: string
  timezone?: string
}) {
  return updateProfile(updates)
}

// ---------------------------------------------------------------------------
// Trips
// ---------------------------------------------------------------------------

export async function supabaseListTrips(): Promise<TripPageResponse> {
  const client = getClient()
  const {
    data: { user },
    error: userError,
  } = await client.auth.getUser()
  if (userError || !user) throw new Error('Not authenticated')

  // Get memberships + owned trips
  const [membersResp, ownedResp] = await Promise.all([
    client.from('trip_members').select('trip_id, role').eq('user_id', user.id),
    client.from('trips').select('id').eq('owner_id', user.id).is('deleted_at', null),
  ])

  const memberTripIds = (membersResp.data as any[] || []).map((m: any) => m.trip_id) // eslint-disable-line @typescript-eslint/no-explicit-any
  const ownedTripIds = (ownedResp.data as any[] || []).map((t: any) => t.id) // eslint-disable-line @typescript-eslint/no-explicit-any
  const allIds = [...new Set([...memberTripIds, ...ownedTripIds])]

  if (allIds.length === 0) {
    return { items: [], total: 0, page: 1, per_page: 50 }
  }

  const tripsResp = await client
    .from('trips')
    .select('*')
    .in('id', allIds)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })

  if (tripsResp.error) throw tripsResp.error
  const trips = tripsResp.data || []

  // Build member role map
  const roleMap: Record<string, string> = {}
  for (const m of (membersResp.data as any[] || [])) { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!roleMap[m.trip_id] || m.role === 'owner') {
      roleMap[m.trip_id] = m.role
    }
  }

  const items: Trip[] = []
  for (const t of (trips as any[])) {
    const memberCountResp = await client
      .from('trip_members')
      .select('id', { count: 'exact', head: true })
      .eq('trip_id', t.id)

    items.push({
      id: t.id,
      owner_id: t.owner_id,
      title: t.title,
      destination: t.destination,
      start_date: t.start_date,
      end_date: t.end_date,
      travelers: t.travelers,
      budget_minor: t.budget_minor,
      currency: t.currency,
      preferences: t.preferences as any,
      member_count: memberCountResp.count ?? 0,
      caller_role: t.owner_id === user.id ? 'owner' : (roleMap[t.id] as any),
      created_at: t.created_at,
      updated_at: t.updated_at,
    })
  }

  return { items, total: items.length, page: 1, per_page: 50 }
}

export async function supabaseGetTrip(tripId: string): Promise<Trip> {
  const client = getClient()
  const { data, error } = await client
    .from('trips')
    .select('*')
    .eq('id', tripId)
    .is('deleted_at', null)
    .single()
  if (error || !data) throw new Error(error?.message || 'Trip not found')
  const trip = data as any

  // Get caller role
  const {
    data: { user },
  } = await client.auth.getUser()
  let callerRole: 'owner' | 'editor' | 'viewer' = 'viewer'
  if (trip.owner_id === user?.id) {
    callerRole = 'owner'
  } else {
    // Non-critical: a missing/erroring membership must never crash the page.
    try {
      const memberResp = await client
        .from('trip_members')
        .select('role')
        .eq('trip_id', tripId)
        .eq('user_id', user?.id)
        .maybeSingle()
      if (!memberResp.error && memberResp.data) {
        callerRole = memberResp.data.role as any
      }
    } catch {
      callerRole = 'viewer'
    }
  }

  return {
    id: trip.id,
    owner_id: trip.owner_id,
    title: trip.title,
    destination: trip.destination,
    start_date: trip.start_date,
    end_date: trip.end_date,
    travelers: trip.travelers,
    budget_minor: trip.budget_minor,
    currency: trip.currency,
    preferences: trip.preferences as any,
    member_count: 0,
    caller_role: callerRole,
    created_at: trip.created_at,
    updated_at: trip.updated_at,
  }
}

export async function supabaseCreateTrip(data: CreateTripRequest): Promise<Trip> {
  // Trip creation must go through the backend: it bootstraps trip_members and
  // itinerary_versions with the service-role client. Browser-side inserts are
  // rejected by Supabase RLS (403 Forbidden) for ordinary users.
  return api.createTrip(data)
}

export async function supabaseUpdateTrip(tripId: string, data: Partial<CreateTripRequest>): Promise<Trip> {
  const client = getClient()
  const { data: trip, error } = await client
    .from('trips')
    .update(data)
    .eq('id', tripId)
    .select()
    .single()
  if (error || !trip) throw new Error(error?.message || 'Failed to update trip')

  return supabaseGetTrip(tripId)
}

export async function supabaseDeleteTrip(tripId: string): Promise<void> {
  const client = getClient()
  const { error } = await client
    .from('trips')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', tripId)
  if (error) throw error
}

// ---------------------------------------------------------------------------
// Itinerary
// ---------------------------------------------------------------------------

export async function supabaseGetItinerary(tripId: string): Promise<ItineraryResponse> {
  const client = getClient()

  // Get current version. Use maybeSingle() so a trip with no itinerary_versions
  // yet (newly created or legacy) returns null instead of a 400 PGRST116 error.
  const versionResp = await client
    .from('itinerary_versions')
    .select('*')
    .eq('trip_id', tripId)
    .eq('is_current', true)
    .order('version_number', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (versionResp.error || !versionResp.data) {
    return { current_version: null as any, versions: [] }
  }

  const version = versionResp.data

  // Get days. A sub-query error must not crash the page — fall back to empty days.
  const daysResp = await client
    .from('days')
    .select('*')
    .eq('itinerary_version_id', version.id)
    .order('day_index', { ascending: true })

  const days: Day[] = []
  for (const d of daysResp.data || []) {
    const actsResp = await client
      .from('activities')
      .select('*')
      .eq('day_id', d.id)
      .order('position', { ascending: true })

    days.push({
      id: d.id,
      itinerary_version_id: d.itinerary_version_id,
      date: d.date,
      day_index: d.day_index,
      theme: d.theme,
      version: d.version,
      activities: (actsResp.data || []).map((a: any) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
        id: a.id,
        day_id: a.day_id,
        position: a.position,
        name: a.name,
        category: a.category as any,
        start_time: a.start_time,
        duration_min: a.duration_min,
        estimated_cost_minor: a.estimated_cost_minor,
        location_name: a.location_name,
        lat: a.lat,
        lng: a.lng,
        location_unverified: a.location_unverified,
        notes: a.notes,
        version: a.version,
        created_at: a.created_at,
        updated_at: a.updated_at,
      })),
      created_at: d.created_at,
      updated_at: d.updated_at,
    })
  }

  return {
    current_version: {
      id: version.id,
      trip_id: version.trip_id,
      version_number: version.version_number,
      source: version.source,
      is_current: version.is_current,
      generation_meta: version.generation_meta as any,
      created_at: version.created_at,
      days,
    },
    versions: [
      {
        id: version.id,
        trip_id: version.trip_id,
        version_number: version.version_number,
        source: version.source,
        is_current: version.is_current,
        generation_meta: version.generation_meta as any,
        created_at: version.created_at,
        days,
      },
    ],
  }
}

// ---------------------------------------------------------------------------
// Activities
// ---------------------------------------------------------------------------

export async function supabaseAddActivity(
  tripId: string,
  dayId: string,
  activity: {
    name: string
    category: string
    start_time: string
    duration_min: number
    estimated_cost_minor: number
    location_name: string
    lat?: number | null
    lng?: number | null
    notes?: string
  },
): Promise<Activity> {
  const client = getClient()

  // Get max position
  const maxResp = await client
    .from('activities')
    .select('position')
    .eq('day_id', dayId)
    .order('position', { ascending: false })
    .limit(1)

  const maxPos = maxResp.data?.[0]?.position ?? 0

  const { data, error } = await client
    .from('activities')
    .insert({
      day_id: dayId,
      position: maxPos + 1000,
      name: activity.name,
      category: activity.category,
      start_time: activity.start_time,
      duration_min: activity.duration_min,
      estimated_cost_minor: activity.estimated_cost_minor,
      location_name: activity.location_name,
      lat: activity.lat ?? null,
      lng: activity.lng ?? null,
      location_unverified: false,
      notes: activity.notes ?? '',
      version: 1,
    })
    .select()
    .single()

  if (error || !data) throw new Error(error?.message || 'Failed to add activity')

  return {
    id: data.id,
    day_id: data.day_id,
    position: data.position,
    name: data.name,
    category: data.category as any,
    start_time: data.start_time,
    duration_min: data.duration_min,
    estimated_cost_minor: data.estimated_cost_minor,
    location_name: data.location_name,
    lat: data.lat,
    lng: data.lng,
    location_unverified: data.location_unverified,
    notes: data.notes,
    version: data.version,
    created_at: data.created_at,
    updated_at: data.updated_at,
  }
}

export async function supabaseDeleteActivity(tripId: string, activityId: string): Promise<void> {
  const client = getClient()
  const { error } = await client.from('activities').delete().eq('id', activityId)
  if (error) throw error
}

export async function supabaseUpdateActivity(
  tripId: string,
  activityId: string,
  data: Partial<Activity>,
): Promise<Activity> {
  const client = getClient()
  const { data: act, error } = await client
    .from('activities')
    .update(data)
    .eq('id', activityId)
    .select()
    .single()
  if (error || !act) throw new Error(error?.message || 'Failed to update activity')

  return {
    id: act.id,
    day_id: act.day_id,
    position: act.position,
    name: act.name,
    category: act.category as any,
    start_time: act.start_time,
    duration_min: act.duration_min,
    estimated_cost_minor: act.estimated_cost_minor,
    location_name: act.location_name,
    lat: act.lat,
    lng: act.lng,
    location_unverified: act.location_unverified,
    notes: act.notes,
    version: act.version,
    created_at: act.created_at,
    updated_at: act.updated_at,
  }
}

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------

export async function supabaseGetMembers(tripId: string): Promise<Member[]> {
  const client = getClient()
  // Query trip_members with a plain '*' select. Avoid the `profiles(*)` PostgREST
  // join (a common source of 400s when the embed/FK cannot be resolved) and fetch
  // profiles separately instead. Never throw — an error/empty set yields [].
  const { data, error } = await client
    .from('trip_members')
    .select('*')
    .eq('trip_id', tripId)
  if (error || !data) return []

  const members = data as any[] // eslint-disable-line @typescript-eslint/no-explicit-any
  if (members.length === 0) return []

  const userIds = [...new Set(members.map((m) => m.user_id).filter(Boolean))] as string[]
  const profileMap: Record<string, any> = {} // eslint-disable-line @typescript-eslint/no-explicit-any
  if (userIds.length > 0) {
    const { data: profiles, error: profileError } = await client
      .from('profiles')
      .select('*')
      .in('id', userIds)
    if (!profileError && profiles) {
      for (const p of profiles as any[]) profileMap[p.id] = p // eslint-disable-line @typescript-eslint/no-explicit-any
    }
  }

  return members.map((m) => {
    const p = profileMap[m.user_id]
    return {
      id: m.id,
      trip_id: m.trip_id,
      user_id: m.user_id,
      role: m.role as any,
      created_at: m.created_at,
      user: p
        ? {
            id: p.id,
            email: p.email,
            display_name: p.display_name,
            avatar_url: p.avatar_url,
          }
        : undefined,
    }
  })
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------

export async function supabaseGetExpenses(tripId: string): Promise<Expense[]> {
  const client = getClient()
  const { data, error } = await client
    .from('expenses')
    .select('*, expense_splits(*)')
    .eq('trip_id', tripId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
  if (error) throw error

  return (data || []).map((e: any) => ({
    id: e.id,
    trip_id: e.trip_id,
    paid_by_user_id: e.paid_by_user_id,
    description: e.description,
    amount_minor: e.amount_minor,
    currency: e.currency,
    category: e.category,
    spent_on: e.spent_on,
    version: e.version,
    created_at: e.created_at,
    updated_at: e.updated_at,
    splits: (e.expense_splits || []).map((s: any) => ({
      user_id: s.user_id,
      share_minor: s.share_minor,
    })),
  }))
}

export async function supabaseAddExpense(
  tripId: string,
  data: {
    description: string
    amount_minor: number
    currency?: string
    paid_by_user_id?: string
    category?: string
    spent_on: string
    splits?: Array<{ user_id: string; share_minor: number }>
  },
): Promise<Expense> {
  const client = getClient()
  const {
    data: { user },
  } = await client.auth.getUser()

  const { data: expense, error } = await client
    .from('expenses')
    .insert({
      trip_id: tripId,
      paid_by_user_id: data.paid_by_user_id || user?.id,
      description: data.description,
      amount_minor: data.amount_minor,
      currency: data.currency || 'USD',
      category: data.category || 'other',
      spent_on: data.spent_on,
      version: 1,
    })
    .select()
    .single()

  if (error || !expense) throw new Error(error?.message || 'Failed to add expense')

  // Insert splits
  if (data.splits && data.splits.length > 0) {
    await client.from('expense_splits').insert(
      data.splits.map((s) => ({
        expense_id: expense.id,
        user_id: s.user_id,
        share_minor: s.share_minor,
      }))
    )
  }

  return supabaseGetExpenses(tripId).then((es) => es.find((e) => e.id === expense.id)!)
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

export async function supabaseGetMessages(tripId: string): Promise<Message[]> {
  const client = getClient()
  const { data, error } = await client
    .from('messages')
    .select('*, profiles(*)')
    .eq('trip_id', tripId)
    .is('deleted_at', null)
    .order('created_at', { ascending: true })
  if (error) throw error

  return (data || []).map((m: any) => ({
    id: m.id,
    trip_id: m.trip_id,
    user_id: m.user_id,
    parent_id: m.parent_id,
    body: m.body,
    created_at: m.created_at,
    updated_at: m.updated_at,
    user: m.profiles
      ? {
          id: m.profiles.id,
          email: m.profiles.email,
          display_name: m.profiles.display_name,
          avatar_url: m.profiles.avatar_url,
        }
      : undefined,
  }))
}

export async function supabaseSendMessage(
  tripId: string,
  body: string,
  parentId?: string | null,
): Promise<Message> {
  const client = getClient()
  const {
    data: { user },
  } = await client.auth.getUser()

  const { data, error } = await client
    .from('messages')
    .insert({
      trip_id: tripId,
      user_id: user?.id,
      parent_id: parentId ?? null,
      body,
    })
    .select('*, profiles(*)')
    .single()
  if (error || !data) throw new Error(error?.message || 'Failed to send message')

  return {
    id: data.id,
    trip_id: data.trip_id,
    user_id: data.user_id,
    parent_id: data.parent_id,
    body: data.body,
    created_at: data.created_at,
    updated_at: data.updated_at,
    user: data.profiles
      ? {
          id: data.profiles.id,
          email: data.profiles.email,
          display_name: data.profiles.display_name,
          avatar_url: data.profiles.avatar_url,
        }
      : undefined,
  }
}

// ---------------------------------------------------------------------------
// Packing items
// ---------------------------------------------------------------------------

export async function supabaseGetPackingItems(tripId: string): Promise<PackingItem[]> {
  const client = getClient()
  const { data, error } = await client
    .from('packing_items')
    .select('*')
    .eq('trip_id', tripId)
    .order('category', { ascending: true })
  if (error) throw error

  return (data || []).map((p: any) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
    id: p.id,
    trip_id: p.trip_id,
    name: p.name,
    category: p.category,
    quantity: p.quantity,
    assigned_to: p.assigned_to,
    is_packed: p.is_packed,
    packed_by: p.packed_by,
    packed_at: p.packed_at,
    created_by: p.created_by,
    created_at: p.created_at,
    updated_at: p.updated_at,
  }))
}

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------

export async function supabaseGetBookings(tripId: string): Promise<{ items: Booking[]; count: number }> {
  const client = getClient()
  const { data, error, count } = await client
    .from('bookings')
    .select('*', { count: 'exact' })
    .eq('trip_id', tripId)
    .order('created_at', { ascending: false })
  if (error) throw error

  return {
    items: (data || []).map((b: any) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
      id: b.id,
      trip_id: b.trip_id,
      created_by: b.created_by,
      booking_type: b.booking_type as any,
      provider_name: b.provider_name,
      confirmation_code: b.confirmation_code,
      status: b.status,
      title: b.title,
      start_time: b.start_time,
      end_time: b.end_time,
      location_start: b.location_start,
      location_end: b.location_end,
      details: b.details,
      cost: b.cost,
      currency: b.currency,
      notes: b.notes,
      created_at: b.created_at,
      updated_at: b.updated_at,
    })),
    count: count ?? 0,
  }
}

export async function supabaseAddBooking(
  tripId: string,
  data: Partial<Omit<Booking, 'id' | 'trip_id' | 'created_at' | 'updated_at'>> & { trip_id: string },
): Promise<Booking> {
  const client = getClient()
  const {
    data: { user },
  } = await client.auth.getUser()

  const { data: booking, error } = await client
    .from('bookings')
    .insert({
      trip_id: data.trip_id,
      created_by: user?.id,
      booking_type: data.booking_type,
      provider_name: data.provider_name,
      confirmation_code: data.confirmation_code,
      status: data.status || 'confirmed',
      title: data.title,
      start_time: data.start_time,
      end_time: data.end_time ?? null,
      location_start: data.location_start ?? null,
      location_end: data.location_end ?? null,
      details: data.details ?? null,
      cost: data.cost ?? null,
      currency: data.currency || 'USD',
      notes: data.notes ?? null,
    })
    .select()
    .single()

  if (error || !booking) throw new Error(error?.message || 'Failed to add booking')

  return {
    id: booking.id,
    trip_id: booking.trip_id,
    created_by: booking.created_by,
    booking_type: booking.booking_type as any,
    provider_name: booking.provider_name,
    confirmation_code: booking.confirmation_code,
    status: booking.status,
    title: booking.title,
    start_time: booking.start_time,
    end_time: booking.end_time,
    location_start: booking.location_start,
    location_end: booking.location_end,
    details: booking.details,
    cost: booking.cost,
    currency: booking.currency,
    notes: booking.notes,
    created_at: booking.created_at,
    updated_at: booking.updated_at,
  }
}

// ---------------------------------------------------------------------------
// Invites
// ---------------------------------------------------------------------------

export async function supabaseCreateInvite(
  tripId: string,
  role: 'owner' | 'editor' | 'viewer',
): Promise<Invite> {
  const client = getClient()
  const {
    data: { user },
  } = await client.auth.getUser()

  const { data, error } = await client
    .from('invites')
    .insert({
      trip_id: tripId,
      role,
      created_by: user?.id,
    })
    .select()
    .single()
  if (error || !data) throw new Error(error?.message || 'Failed to create invite')

  return {
    id: data.id,
    trip_id: data.trip_id,
    role: data.role as any,
    expires_at: data.expires_at,
    max_uses: data.max_uses,
    current_uses: data.current_uses,
    is_active: data.is_active,
    revoked: data.revoked,
    expired: data.expired,
    maxed: data.maxed,
    created_by: data.created_by,
  }
}

// ---------------------------------------------------------------------------
// Trip options (static, no DB)
// ---------------------------------------------------------------------------

export async function supabaseFetchOptions() {
  return {
    currencies: [
      { code: 'USD', symbol: '$', label: 'US Dollar (USD)' },
      { code: 'INR', symbol: '₹', label: 'Indian Rupee (INR)' },
      { code: 'EUR', symbol: '€', label: 'Euro (EUR)' },
      { code: 'GBP', symbol: '£', label: 'British Pound (GBP)' },
      { code: 'CAD', symbol: 'C$', label: 'Canadian Dollar (CAD)' },
      { code: 'AUD', symbol: 'A$', label: 'Australian Dollar (AUD)' },
      { code: 'JPY', symbol: '¥', label: 'Japanese Yen (JPY)' },
      { code: 'SGD', symbol: 'S$', label: 'Singapore Dollar (SGD)' },
      { code: 'AED', symbol: 'Dhs', label: 'UAE Dirham (AED)' },
      { code: 'THB', symbol: '฿', label: 'Thai Baht (THB)' },
    ],
    budget_levels: ['low', 'moderate', 'high'],
    paces: ['relaxed', 'moderate', 'fast'],
    dietary: [
      'vegetarian', 'vegan', 'halal', 'kosher', 'gluten-free', 'nut-free',
      'dairy-free', 'pescatarian', 'paleo', 'keto',
    ],
    interests: [
      'sightseeing', 'food', 'culture', 'nature', 'adventure', 'relaxation',
      'shopping', 'nightlife', 'beaches', 'mountains', 'historical', 'art',
      'wildlife', 'architecture', 'museums', 'markets',
    ],
    activity_categories: ['sightseeing', 'food', 'transport', 'nature', 'culture', 'stay'],
    traveler_options: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  }
}

// ---------------------------------------------------------------------------
// Named export for convenience
// ---------------------------------------------------------------------------

export const supabaseApi = {
  supabaseSignUp,
  supabaseSignIn,
  supabaseSignOut,
  supabaseGetCurrentUser,
  supabaseUpdateProfile,
  supabaseListTrips,
  supabaseGetTrip,
  supabaseCreateTrip,
  supabaseUpdateTrip,
  supabaseDeleteTrip,
  supabaseGetItinerary,
  supabaseAddActivity,
  supabaseDeleteActivity,
  supabaseUpdateActivity,
  supabaseGetMembers,
  supabaseGetExpenses,
  supabaseAddExpense,
  supabaseGetMessages,
  supabaseSendMessage,
  supabaseGetPackingItems,
  supabaseGetBookings,
  supabaseAddBooking,
  supabaseCreateInvite,
  supabaseFetchOptions,
}
