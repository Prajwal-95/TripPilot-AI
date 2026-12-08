import { createBrowserClient } from './supabase';
import type {
  Trip,
  TripPageResponse,
  Day,
  Activity,
  Message,
  Expense,
  SettlementResult,
  Booking,
  WeatherForecastResponse,
  CopilotReply,
  OptimizeResult,
  CreateTripRequest,
  GenerateItineraryRequest,
  ItineraryResponse,
  Member,
  Invite,
  PackingItem,
  PackingSummary,
  EmergencyDirectory,
  SafetyProfile,
  Quest,
  MarketplaceItinerary,
  TripTemplate,
  TripWrappedData,
  TripOptions,
  ActivityVoteSummary,
  CommunityMessage,
  CommunityMessageType,
  CommunityInvite,
  GroupPreference,
  GroupChatResponse,
  GroupChatMessage,
  TripApplication,
  TripApplicationStatus,
  TripExpenseSummary,
  TripExpense,
  TripExpenseCreate,
  TripSettlementCreate,
  GroupPoll,
  ActivityVoteTally,
  TripPackingList,
  TripPackingItem,
  PackingScope,
  PackingCategory,
  LiveStatusResponse,
  CabCard,
  SafetyStatus,
  TravelerProfile,
  LocationPingResponse,
  ReorganizeResponse,
  ApplyReorganizationResponse,
  LiveWeatherResponse,
  StoryGenerateResponse,
  StoryFormat,
  StoryTone,
  SafetyBriefingResponse,
  SafetyBriefingFocus,
  MeetupResponse,
  MeetupPinInput,
  LocalFoodGuideResponse,
  DietaryFilter,
  TimingAdvisorResponse,
  FriendCard,
  FriendListResponse,
  FriendRequestResponse,
  FollowCard,
  FollowMeResponse,
  FollowRequestResponse,
  DirectMessage,
  DirectMessageCreateRequest,
  DirectMessageListResponse,
  ProfilePrivacyResponse,
} from '@/types/api';

import {
  MOCK_TRIPS,
  MOCK_TRIP,
  MOCK_DAYS,
  MOCK_MEMBERS,
  MOCK_BOOKINGS,
  MOCK_MESSAGES,
  MOCK_PACKING_ITEMS,
  MOCK_PACKING_SUMMARY,
  MOCK_EMERGENCY_DIRECTORY,
  MOCK_SAFETY_PROFILE,
  MOCK_GROUP_CARDS,
  MOCK_QUESTS,
  MOCK_MARKETPLACE,
  MOCK_WRAPPED,
} from './mock-data';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
// Mocks are ONLY permitted outside of production.  In production this is
// forced false so demo data can never leak into a live environment.
const FORCE_MOCKS =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_USE_MOCKS === '1';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

class ApiClient {
  private offline = false;
  // We only need to wait for cookie-session hydration once per page load.
  // After that, getSupabaseToken() already reflects the live session.
  private authInitChecked = false;

  constructor() {}

  private async getSupabaseToken(forceRefresh = false): Promise<string | null> {
    try {
      const supabase = createBrowserClient()
      if (forceRefresh) {
        // Force a refresh so an expired 1-hour access token is renewed before
        // we retry a request that came back 401.
        const { data } = await supabase.auth.refreshSession()
        return data.session?.access_token ?? null
      }
      const {
        data: { session },
      } = await supabase.auth.getSession()
      return session?.access_token ?? null
    } catch {
      return null
    }
  }

  /**
   * Wait for the Supabase session to finish hydrating before sending a request.
   *
   * `getSession()` can return null while @supabase/ssr is still restoring the
   * session from cookies on page load, which made the first
   * `GET /trips/{id}/itinerary` fire without an Authorization header and fail
   * with 401. `onAuthStateChange` emits `INITIAL_SESSION` once hydration is
   * done, so we resolve on that event (or as soon as a token is available).
   */
  private async waitForAuthToken(timeoutMs = 5000): Promise<string | null> {
    const immediate = await this.getSupabaseToken()
    if (immediate) {
      this.authInitChecked = true
      return immediate
    }
    // Already waited once: do not add a delay to every later request.
    if (this.authInitChecked) return null

    try {
      const supabase = createBrowserClient()
      return await new Promise<string | null>((resolve) => {
        let settled = false
        let unsubscribe: (() => void) | undefined
        let timer: ReturnType<typeof setTimeout> | undefined

        const finish = (token: string | null) => {
          if (settled) return
          settled = true
          this.authInitChecked = true
          if (timer !== undefined) clearTimeout(timer)
          unsubscribe?.()
          resolve(token)
        }

        const { data } = supabase.auth.onAuthStateChange((event, session) => {
          const token = session?.access_token ?? null
          if (token) {
            finish(token)
          }
          // Do NOT finish(null) on INITIAL_SESSION here: INITIAL_SESSION means
          // the cookie session has been processed, so the one-time getSession()
          // re-check below will return the accurate null or token. Finishing
          // early on INITIAL_SESSION caused the first request to go out without
          // an Authorization header (401) before auth hydration was complete.
          // SIGNED_OUT still resolves null because it is a definitive state.
          if (event === 'SIGNED_OUT') {
            finish(null)
          }
        })
        unsubscribe = () => data.subscription.unsubscribe()

        // Re-check the session after subscribing. After INITIAL_SESSION fires
        // the cookie session is hydrated, so getSession() returns the accurate
        // token (or genuinely null if there is no session).
        void this.getSupabaseToken().then((token) => {
          if (!settled) finish(token)
        })
        // Never block the UI indefinitely if the auth event never arrives.
        timer = setTimeout(() => finish(null), timeoutMs)
      })
    } catch {
      return null
    }
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    // Wait for auth initialisation so the very first protected request (e.g.
    // GET /trips/{id}/itinerary) does not race the cookie session restore.
    let token = await this.waitForAuthToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const doFetch = () =>
      fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers,
        credentials: 'include',
      });

    let response: Response;
    try {
      response = await doFetch();
    } catch { // eslint-disable-line @typescript-eslint/no-explicit-any
      this.offline = true;
      throw new ApiError('Backend unreachable', 0);
    }

    // A successful fetch clears any previously latched offline state so a
    // transient network hiccup can never permanently block later requests.
    this.offline = false;

    // On a 401, the access token may simply be expired. Refresh the Supabase
    // session once and retry with the new token before giving up.
    if (response.status === 401) {
      // If the first request went out before auth was ready, the session may
      // now be available even though refreshSession() has nothing to refresh.
      const refreshed =
        (await this.getSupabaseToken(true)) ?? (await this.waitForAuthToken());
      if (refreshed && refreshed !== token) {
        headers['Authorization'] = `Bearer ${refreshed}`;
        try {
          response = await doFetch();
        } catch { // eslint-disable-line @typescript-eslint/no-explicit-any
          this.offline = true;
          throw new ApiError('Backend unreachable', 0);
        }
        this.offline = false;
      }
    }

    if (response.status === 401) {
      throw new ApiError('Session expired. Please sign in again.', 401);
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      // Backend errors may use FastAPI's {detail}, AppError's
      // {error: {message}} or a validation error array. Always give the UI a
      // readable string instead of an object that renders as "[object Object]".
      const detail = errorData?.detail ?? errorData?.error?.message ?? errorData?.message;
      let message = `Request failed with status ${response.status}`;
      if (typeof detail === 'string' && detail) {
        message = detail;
      } else if (Array.isArray(detail)) {
        message = detail
          .map((d) => (typeof d === 'string' ? d : d?.msg ?? d?.message ?? JSON.stringify(d)))
          .join('; ');
      } else if (detail && typeof detail === 'object') {
        message = detail.msg ?? detail.message ?? JSON.stringify(detail);
      }
      throw new ApiError(message, response.status);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  }

  private async withMock<T>(fn: () => Promise<T>, fallback?: () => T | Promise<T>): Promise<T> {
    if (FORCE_MOCKS) {
      if (fallback) return await fallback();
      throw new ApiError('mock-fallback', -1);
    }
    try {
      return await fn();
    } catch (err) {
      if (fallback) return await fallback();
      throw err;
    }
  }

  // ---- Trips ----
  async listTrips(): Promise<TripPageResponse> {
    return this.request<TripPageResponse>('/trips');
  }

  async fetchOptions(): Promise<TripOptions> {
    return this.request<TripOptions>('/trips/options');
  }

  async getTrip(tripId: string): Promise<Trip> {
    // Only fall back to mock data in offline dev mode. A live 404 (e.g. a
    // non-member viewing a community invite) MUST surface so the caller can
    // resolve the viewer as a "visitor" — swallowing it here previously made
    // every non-member look like an accepted member and hid "Apply to Join".
    if (FORCE_MOCKS) {
      return MOCK_TRIPS.find((t) => t.id === tripId) || MOCK_TRIP;
    }
    return this.request<Trip>(`/trips/${tripId}`);
  }

  async createTrip(data: CreateTripRequest): Promise<Trip> {
    // No mock fallback: a failed creation must surface to the UI instead of
    // returning a fake ``trip_<timestamp>`` id (which then 500s on
    // /generate-itinerary with an invalid uuid).
    return this.request<Trip>('/trips', { method: 'POST', body: JSON.stringify(data) });
  }

  async updateTrip(tripId: string, data: Partial<CreateTripRequest>): Promise<Trip> {
    // No mock fallback: update failures must surface to the UI.
    return this.request<Trip>(`/trips/${tripId}`, { method: 'PATCH', body: JSON.stringify(data) });
  }

  async deleteTrip(tripId: string): Promise<void> {
    return this.request<void>(`/trips/${tripId}`, { method: 'DELETE' });
  }

  // ---- AI Generation ----
  async triggerGeneration(tripId: string, prompt: string): Promise<{ id: string; status: string; result_version_id?: string }> {
    return this.withMock(
      () =>
        this.request<{ id: string; status: string; result_version_id?: string }>(`/trips/${tripId}/generate`, {
          method: 'POST',
          body: JSON.stringify({ prompt }),
        }),
      () => ({ id: `job_${Date.now()}`, status: 'completed', result_version_id: 'v1' })
    );
  }

  async generateItinerary(
    tripId: string,
    body: GenerateItineraryRequest
  ): Promise<{ version_id: string; version_number: number; source: string; is_current: boolean; trip_id: string }> {
    // No mock fallback: generation failures must surface to the UI instead of
    // silently returning a fake success with no days.
    return this.request<{ version_id: string; version_number: number; source: string; is_current: boolean; trip_id: string }>(`/trips/${tripId}/generate-itinerary`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  // ---- Activity Management (via Backend) ----
  async addActivityViaBackend(
    tripId: string,
    dayId: string,
    activity: {
      name: string;
      category: string;
      start_time: string;
      duration_min: number;
      estimated_cost_minor: number;
      location_name: string;
      lat?: number | null;
      lng?: number | null;
      notes?: string;
    }
  ): Promise<Activity> {
    return this.withMock(
      () =>
        this.request<Activity>(`/trips/${tripId}/days/${dayId}/activities`, {
          method: 'POST',
          body: JSON.stringify(activity),
        }),
      () => {
        const newAct: Activity = {
          id: `act_${Date.now()}`,
          day_id: dayId,
          position: 99,
          ...activity,
          score: 0,
          user_vote: 0,
        };
        const day = MOCK_DAYS.find((d) => d.id === dayId);
        if (day) day.activities.push(newAct);
        return newAct;
      }
    );
  }

  async deleteActivityViaBackend(tripId: string, activityId: string): Promise<void> {
    return this.withMock(
      () => this.request<void>(`/trips/${tripId}/activities/${activityId}`, { method: 'DELETE' }),
      () => {
        MOCK_DAYS.forEach((d) => {
          d.activities = d.activities.filter((a) => a.id !== activityId);
        });
      }
    );
  }

  async updateActivityViaBackend(
    tripId: string,
    activityId: string,
    data: Partial<Activity>
  ): Promise<Activity> {
    return this.withMock(
      () => this.request<Activity>(`/trips/${tripId}/activities/${activityId}`, { method: 'PATCH', body: JSON.stringify(data) }),
      () => {
        MOCK_DAYS.forEach((d) => {
          const act = d.activities.find((a) => a.id === activityId);
          if (act) Object.assign(act, data);
        });
        const act = MOCK_DAYS.flatMap((d) => d.activities).find((a) => a.id === activityId);
        return act!;
      }
    );
  }

  async optimizeDay(
    tripId: string,
    dayId: string,
    body: { instruction?: string }
  ): Promise<{ day_id: string; optimized: boolean; activities_count: number }> {
    return this.withMock(
      () =>
        this.request<{ day_id: string; optimized: boolean; activities_count: number }>(`/trips/${tripId}/days/${dayId}/optimize`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => ({ day_id: dayId, optimized: true, activities_count: 0 })
    );
  }

  async rerollItem(
    tripId: string,
    body: {
      destination: string;
      day_number: number;
      target_type: 'activity' | 'day';
      current_item: Record<string, any> | Record<string, any>[];
      existing_trip_places?: string[];
      user_feedback?: string;
      max_places_per_day?: number;
    }
  ): Promise<{ activity?: Activity; activities?: Activity[] }> {
    return this.withMock(
      () => this.request<{ activity?: Activity; activities?: Activity[] }>(`/trips/${tripId}/reroll`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
      () => {
        // Mock fallback for development
        if (body.target_type === 'activity') {
          return {
            activity: {
              id: `act_${Date.now()}`,
              day_id: '',
              position: 0,
              name: 'New Activity (Mock)',
              category: 'sightseeing',
              start_time: '10:00',
              duration_min: 60,
              estimated_cost_minor: 0,
              location_name: '',
              notes: '',
              score: 0,
              user_vote: 0,
            } as Activity,
          };
        } else {
          return {
            activities: [
              {
                id: `act_${Date.now()}_1`,
                day_id: '',
                position: 0,
                name: 'Mock Activity 1',
                category: 'sightseeing',
                start_time: '09:00',
                duration_min: 90,
                estimated_cost_minor: 0,
                location_name: '',
                notes: '',
                score: 0,
                user_vote: 0,
              } as Activity,
              {
                id: `act_${Date.now()}_2`,
                day_id: '',
                position: 1000,
                name: 'Mock Activity 2',
                category: 'food',
                start_time: '12:00',
                duration_min: 60,
                estimated_cost_minor: 0,
                location_name: '',
                notes: '',
                score: 0,
                user_vote: 0,
              } as Activity,
            ],
          };
        }
      }
    );
  }

  async moveActivity(
    tripId: string,
    activityId: string,
    targetDayId: string
  ): Promise<void> {
    return this.withMock(
      () => this.request<void>(`/itinerary/activities/${activityId}/move`, {
        method: 'POST',
        body: JSON.stringify({ target_day_id: targetDayId }),
      }),
      () => {
        // Mock: move activity to target day
        MOCK_DAYS.forEach((d) => {
          const actIndex = d.activities.findIndex((a) => a.id === activityId);
          if (actIndex !== -1) {
            const [act] = d.activities.splice(actIndex, 1);
            const targetDay = MOCK_DAYS.find((td) => td.id === targetDayId);
            if (targetDay) {
              act.day_id = targetDayId;
              act.position = targetDay.activities.length * 1000;
              targetDay.activities.push(act);
            }
          }
        });
      }
    );
  }

  async reorderActivities(
    tripId: string,
    dayId: string,
    activityIds: string[]
  ): Promise<void> {
    return this.withMock(
      () => this.request<void>(`/itinerary/days/${dayId}/reorder`, {
        method: 'POST',
        body: JSON.stringify({ activity_ids: activityIds }),
      }),
      () => {
        // Mock: update positions
        const day = MOCK_DAYS.find((d) => d.id === dayId);
        if (day) {
          activityIds.forEach((id, index) => {
            const act = day.activities.find((a) => a.id === id);
            if (act) act.position = index * 1000;
          });
        }
      }
    );
  }

  // ---- Itinerary ----
  async getItinerary(tripId: string): Promise<ItineraryResponse> {
    // No mock fallback: a backend error must surface to the UI instead of
    // silently returning hardcoded Mumbai demo data. A successful response
    // may still be empty (trip exists, itinerary not generated yet), so
    // normalise missing arrays here as well.
    const res = await this.request<ItineraryResponse | null>(`/trips/${tripId}/itinerary`);
    const withDays = (v: ItineraryResponse['versions'][number]) => ({
      ...v,
      days: Array.isArray(v?.days) ? v.days : [],
    });
    const current = res?.current_version ? withDays(res.current_version) : null;
    return {
      current_version: current,
      versions: Array.isArray(res?.versions) ? res.versions.map(withDays) : [],
    };
  }

  async getDays(tripId: string): Promise<Day[]> {
    const res = await this.request<ItineraryResponse>(`/trips/${tripId}/itinerary`);
    const days = res?.current_version?.days;
    return Array.isArray(days) ? days : [];
  }

  async addActivity(
    tripId: string,
    dayId: string,
    activity: {
      name: string;
      category: string;
      start_time: string;
      duration_min: number;
      estimated_cost_minor: number;
      location_name: string;
      lat?: number | null;
      lng?: number | null;
      notes?: string;
    }
  ): Promise<Activity> {
    return this.withMock(
      () =>
        this.request<Activity>(`/trips/${tripId}/itinerary/days/${dayId}/activities`, {
          method: 'POST',
          body: JSON.stringify(activity),
        }),
      () => {
        const newAct: Activity = {
          id: `act_${Date.now()}`,
          day_id: dayId,
          position: 99,
          ...activity,
          score: 0,
          user_vote: 0,
        };
        const day = MOCK_DAYS.find((d) => d.id === dayId);
        if (day) day.activities.push(newAct);
        return newAct;
      }
    );
  }

  async deleteActivity(tripId: string, activityId: string): Promise<void> {
    return this.withMock(
      () => this.request<void>(`/trips/${tripId}/itinerary/activities/${activityId}`, { method: 'DELETE' }),
      () => {
        MOCK_DAYS.forEach((d) => {
          d.activities = d.activities.filter((a) => a.id !== activityId);
        });
      }
    );
  }

// ---- Votes ----
  async voteActivity(tripId: string, activityId: string, value: 1 | -1): Promise<void> {
    return this.withMock(
      () => this.request<void>(`/trips/${tripId}/activities/${activityId}/votes`, { method: 'PUT', body: JSON.stringify({ vote: value }) }),
      () => {
        MOCK_DAYS.forEach((d) => {
          const act = d.activities.find((a) => a.id === activityId);
          if (act) { act.user_vote = value; act.score = (act.score || 0) + value; }
        });
      }
    );
  }

  async removeVote(tripId: string, activityId: string): Promise<void> {
    return this.withMock(() => this.request<void>(`/trips/${tripId}/activities/${activityId}/votes`, { method: 'DELETE' }),
      () => { MOCK_DAYS.forEach((d) => { const act = d.activities.find((a) => a.id === activityId); if (act) act.user_vote = 0; }); });
  }

  async getVoteSummaries(tripId: string): Promise<ActivityVoteSummary[]> {
    return this.withMock(
      () => this.request<ActivityVoteSummary[]>(`/trips/${tripId}/votes/summary`),
      () => MOCK_DAYS.flatMap((d) => d.activities.map((a) => ({ activity_id: a.id, upvotes: (a.score || 0) > 0 ? a.score || 0 : 0, downvotes: (a.score || 0) < 0 ? Math.abs(a.score || 0) : 0, net_score: a.score || 0, current_user_vote: a.user_vote ?? null })))
    );
  }

  // ---- Route Optimization ----
  async optimizeRoute(tripId: string, dayId: string, apply: boolean): Promise<OptimizeResult> {
    return this.withMock(
      () => this.request<OptimizeResult>(`/trips/${tripId}/optimize`, { method: 'POST', body: JSON.stringify({ day_id: dayId, apply }) }),
      () => { const day = MOCK_DAYS.find((d) => d.id === dayId); const order = day ? day.activities.map((a) => a.id).reverse() : []; return { day_id: dayId, optimized_order: order, total_distance_m: 4200, applied: apply }; }
    );
  }
// ---- Members ----
  async getMembers(tripId: string): Promise<Member[]> {
    return this.withMock(() => this.request<Member[]>(`/trips/${tripId}/members`), () => MOCK_MEMBERS);
  }

  async createInvite(tripId: string, role: 'owner' | 'editor' | 'viewer'): Promise<Invite> {
    return this.withMock(
      () => this.request<Invite>(`/trips/${tripId}/invites`, { method: 'POST', body: JSON.stringify({ role }) }),
      () => ({ id: `inv_${Date.now()}`, trip_id: tripId, role, current_uses: 0, is_active: true, revoked: false, expired: false, maxed: false, created_by: '' })
    );
  }

  // ---- Messages ----
  async getMessages(tripId: string): Promise<Message[]> {
    return this.withMock(() => this.request<Message[]>(`/trips/${tripId}/messages`), () => MOCK_MESSAGES);
  }

  async sendMessage(tripId: string, body: string, parentId?: string | null): Promise<Message> {
    return this.withMock(
      () => this.request<Message>(`/trips/${tripId}/messages`, { method: 'POST', body: JSON.stringify({ body, parent_id: parentId ?? null }) }),
      () => {
        const newMsg: Message = { id: `msg_${Date.now()}`, trip_id: tripId, user_id: '', body, parent_id: parentId ?? null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), user: { display_name: 'User' } };
        MOCK_MESSAGES.push(newMsg);
        return newMsg;
      }
    );
  }
// ---- Expenses & Settlements ----
  async getExpenses(tripId: string): Promise<Expense[]> {
    return this.request<Expense[]>(`/trips/${tripId}/expenses`);
  }

  async addExpense(tripId: string, data: { description: string; amount_minor: number; currency?: string; paid_by_user_id?: string; category?: string; spent_on: string; splits?: Array<{ user_id: string; share_minor: number }> }): Promise<Expense> {
    return this.request<Expense>(`/trips/${tripId}/expenses`, { method: 'POST', body: JSON.stringify(data) });
  }

  async getSettlement(tripId: string): Promise<SettlementResult> {
    return this.request<SettlementResult>(`/trips/${tripId}/settlement`);
  }

  async getSettlementWithUpi(tripId: string): Promise<SettlementResult> {
    return this.request<SettlementResult>(`/trips/${tripId}/settlement/upi-uri`);
  }

  // ---- Splitwise-style expense splitter (new /split subsystem) ----
  async getTripExpenseSummary(tripId: string): Promise<TripExpenseSummary> {
    return this.request<TripExpenseSummary>(`/trips/${tripId}/split`);
  }

  async addTripExpense(tripId: string, data: TripExpenseCreate): Promise<TripExpense> {
    return this.request<TripExpense>(`/trips/${tripId}/split`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async recordTripSettlement(tripId: string, data: TripSettlementCreate): Promise<TripExpense> {
    return this.request<TripExpense>(`/trips/${tripId}/split/settle`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async deleteTripExpense(tripId: string, expenseId: string): Promise<void> {
    return this.request<void>(`/trips/${tripId}/split/${expenseId}`, { method: 'DELETE' });
  }

  // ---- Group Polls & Activity Voting (new /group-polls subsystem) ----
  async getGroupPolls(tripId: string): Promise<GroupPoll[]> {
    return this.request<GroupPoll[]>(`/trips/${tripId}/group-polls`);
  }

  async createGroupPoll(
    tripId: string,
    data: { question: string; options: string[]; allow_multiple?: boolean }
  ): Promise<GroupPoll> {
    return this.request<GroupPoll>(`/trips/${tripId}/group-polls`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async voteGroupPoll(tripId: string, pollId: string, optionId: string): Promise<GroupPoll> {
    return this.request<GroupPoll>(`/trips/${tripId}/group-polls/${pollId}/vote`, {
      method: 'POST',
      body: JSON.stringify({ option_id: optionId }),
    });
  }

  async closeGroupPoll(tripId: string, pollId: string): Promise<GroupPoll> {
    return this.request<GroupPoll>(`/trips/${tripId}/group-polls/${pollId}/close`, {
      method: 'PATCH',
    });
  }

  async getActivityVotes(tripId: string): Promise<ActivityVoteTally[]> {
    return this.request<ActivityVoteTally[]>(`/trips/${tripId}/activity-votes`);
  }

  async setActivityVote(tripId: string, activityId: string, vote: number): Promise<ActivityVoteTally> {
    return this.request<ActivityVoteTally>(`/trips/${tripId}/activities/${activityId}/vote`, {
      method: 'POST',
      body: JSON.stringify({ vote }),
    });
  }

  // ---- Activity reactions & star ratings (/activities/{id}/...) ----
  async toggleActivityReaction(
    activityId: string,
    reaction: string
  ): Promise<{ toggled: string; reaction: string }> {
    return this.request<{ toggled: string; reaction: string }>(
      `/activities/${activityId}/reactions`,
      { method: 'POST', body: JSON.stringify({ reaction }) }
    );
  }

  async rateActivity(
    activityId: string,
    rating: number,
    reviewNote?: string
  ): Promise<{ id: string; activity_id: string; rating: number; review_note: string | null }> {
    return this.request(`/activities/${activityId}/ratings`, {
      method: 'POST',
      body: JSON.stringify({ rating, review_note: reviewNote ?? null }),
    });
  }

  // ---- AI Smart Packing List & Shared Group Checklist (/packing) ----
  async getTripPackingList(tripId: string): Promise<TripPackingList> {
    return this.request<TripPackingList>(`/trips/${tripId}/packing`);
  }

  async generateTripPackingList(tripId: string): Promise<TripPackingList> {
    return this.request<TripPackingList>(`/trips/${tripId}/packing/generate`, {
      method: 'POST',
    });
  }

  async addTripPackingItem(
    tripId: string,
    data: { item_name: string; category: PackingCategory; quantity?: number; scope: PackingScope }
  ): Promise<TripPackingItem> {
    return this.request<TripPackingItem>(`/trips/${tripId}/packing`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateTripPackingItem(
    tripId: string,
    itemId: string,
    data: { is_packed?: boolean; quantity?: number; claim?: boolean }
  ): Promise<TripPackingItem> {
    return this.request<TripPackingItem>(`/trips/${tripId}/packing/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async deleteTripPackingItem(tripId: string, itemId: string): Promise<void> {
    return this.request<void>(`/trips/${tripId}/packing/${itemId}`, { method: 'DELETE' });
  }

  // ---- Live Trip Mode & one-tap safety check-ins (/live) ----
  async getLiveStatus(tripId: string): Promise<LiveStatusResponse> {
    return this.request<LiveStatusResponse>(`/trips/${tripId}/live`);
  }

  async postSafetyCheckin(
    tripId: string,
    data: { status: SafetyStatus; place_name?: string | null; note?: string | null }
  ): Promise<LiveStatusResponse> {
    return this.request<LiveStatusResponse>(`/trips/${tripId}/live/checkin`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getCabCard(
    tripId: string,
    data: { place_name: string; address?: string; destination?: string }
  ): Promise<CabCard> {
    return this.request<CabCard>(`/trips/${tripId}/live/cab-card`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // ---- Adaptive GPS: delay detection + priority-aware re-organization ----
  async postLocationPing(
    tripId: string,
    data: {
      lat: number;
      lng: number;
      current_time_iso: string;
      day_number: number;
      accuracy_m?: number | null;
    }
  ): Promise<LocationPingResponse> {
    return this.request<LocationPingResponse>(`/trips/${tripId}/live/location-ping`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async reorganizeDay(
    tripId: string,
    data: {
      lat: number;
      lng: number;
      current_time_iso: string;
      day_number: number;
      visited_activity_ids: string[];
      delay_minutes: number;
    }
  ): Promise<ReorganizeResponse> {
    return this.request<ReorganizeResponse>(`/trips/${tripId}/live/reorganize`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async applyReorganization(
    tripId: string,
    data: {
      day_number: number;
      updated_today_activities: Record<string, any>[];
      moved_to_tomorrow: Record<string, any>[];
    }
  ): Promise<ApplyReorganizationResponse> {
    return this.request<ApplyReorganizationResponse>(`/trips/${tripId}/live/apply-reorganization`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // ---- Live destination weather (Open-Meteo, members only) ----
  async getLiveWeather(tripId: string): Promise<LiveWeatherResponse> {
    return this.request<LiveWeatherResponse>(`/trips/${tripId}/live-weather`);
  }

  // ---- Offline Zero-Signal Survival Pack (.html export, members only) ----
  /**
   * Fetch the self-contained offline survival pack and trigger a clean browser
   * download. Returns the downloaded filename (for a confirmation toast).
   *
   * The endpoint returns ``text/html`` as an attachment; we bypass the JSON
   * ``request`` helper and read the raw blob so the file downloads intact.
   */
  async downloadSurvivalPack(tripId: string, slugSource?: string): Promise<string> {
    const headers: Record<string, string> = {};
    const token = await this.waitForAuthToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const response = await fetch(
      `${API_BASE_URL}/trips/${tripId}/survival-pack`,
      { headers, credentials: 'include' },
    );

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      const detail = errorData?.detail ?? `Request failed with status ${response.status}`;
      throw new ApiError(typeof detail === 'string' ? detail : 'Failed to export survival pack', response.status);
    }

    // Prefer the server-provided filename, but fall back to a client-side slug
    // (cross-origin Content-Disposition is not always exposed to JS).
    const disposition = response.headers.get('content-disposition') || '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const slug = (slugSource || tripId)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'trip';
    const filename = match?.[1] || `${slug}-offline-survival-pack.html`;

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    return filename;
  }

  // ---- AI Trip Story & Social Caption Generator (members only) ----
  async generateTripStory(
    tripId: string,
    data: { format: StoryFormat; tone: StoryTone; include_drive_link: boolean }
  ): Promise<StoryGenerateResponse> {
    return this.request<StoryGenerateResponse>(`/trips/${tripId}/story/generate`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // ---- AI Local Scam, Etiquette & Safety Briefing (members only) ----
  async generateSafetyBriefing(
    tripId: string,
    focus?: SafetyBriefingFocus | null
  ): Promise<SafetyBriefingResponse> {
    return this.request<SafetyBriefingResponse>(`/trips/${tripId}/safety-briefing/generate`, {
      method: 'POST',
      body: JSON.stringify({ focus: focus ?? null }),
    });
  }

  // ---- Meetup Point & Live Countdown pin ----
  async getMeetup(tripId: string): Promise<MeetupResponse> {
    return this.request<MeetupResponse>(`/trips/${tripId}/meetup`);
  }

  async putMeetup(tripId: string, data: MeetupPinInput): Promise<MeetupResponse> {
    return this.request<MeetupResponse>(`/trips/${tripId}/meetup`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteMeetup(tripId: string): Promise<MeetupResponse> {
    return this.request<MeetupResponse>(`/trips/${tripId}/meetup`, {
      method: 'DELETE',
    });
  }

  // ---- AI Local Food & Must-Try Dishes Guide (members only) ----
  async generateLocalFood(
    tripId: string,
    data: { day_number?: number | null; dietary?: DietaryFilter }
  ): Promise<LocalFoodGuideResponse> {
    return this.request<LocalFoodGuideResponse>(`/trips/${tripId}/local-food/generate`, {
      method: 'POST',
      body: JSON.stringify({
        day_number: data.day_number ?? null,
        dietary: data.dietary ?? 'all',
      }),
    });
  }

  // ---- AI "Golden Hour & Crowd-Beat" Smart Timing Advisor (members only) ----
  async analyzeTimingAdvisor(tripId: string, dayNumber: number): Promise<TimingAdvisorResponse> {
    return this.request<TimingAdvisorResponse>(`/trips/${tripId}/timing-advisor/analyze`, {
      method: 'POST',
      body: JSON.stringify({ day_number: dayNumber }),
    });
  }

  // ---- Shared Google Drive album + verified traveler profiles ----
  async updateDriveAlbum(
    tripId: string,
    data: { shared_drive_url?: string | null; shared_drive_label?: string | null }
  ): Promise<Trip> {
    return this.request<Trip>(`/trips/${tripId}/drive-album`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async getMyTravelerProfile(): Promise<TravelerProfile> {
    return this.request<TravelerProfile>(`/profiles/me`);
  }

  async updateMyTravelerProfile(data: {
    display_name?: string;
    avatar_url?: string | null;
    bio?: string | null;
    home_city?: string | null;
    gender?: string | null;
    travel_styles?: string[];
    languages?: string[];
    emergency_contact_name?: string | null;
    emergency_contact_phone?: string | null;
  }): Promise<TravelerProfile> {
    return this.request<TravelerProfile>(`/profiles/me`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async verifyTravelerPhone(): Promise<TravelerProfile> {
    return this.request<TravelerProfile>(`/profiles/me/verify-phone`, { method: 'POST' });
  }

  async getTravelerProfile(userId: string): Promise<TravelerProfile> {
    return this.request<TravelerProfile>(`/profiles/${userId}`);
  }

  // ---- Bookings ----
  async getBookings(tripId: string): Promise<{ items: Booking[]; count: number }> {
    return this.withMock(
      () => this.request<{ items: Booking[]; count: number }>(`/trips/${tripId}/bookings`),
      () => ({ items: MOCK_BOOKINGS, count: MOCK_BOOKINGS.length }),
    );
  }

  async addBooking(tripId: string, data: Partial<Omit<Booking, 'id' | 'trip_id' | 'created_at' | 'updated_at'>> & { trip_id: string }): Promise<Booking> {
    return this.withMock(
      () => this.request<Booking>(`/trips/${tripId}/bookings`, { method: 'POST', body: JSON.stringify(data) }),
      () => { const newBooking: Booking = { id: `b_${Date.now()}`, created_by: '', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...data } as Booking; MOCK_BOOKINGS.unshift(newBooking); return newBooking; }
    );
  }

  // ---- Weather ----
  async getWeather(tripId: string): Promise<WeatherForecastResponse> {
    return this.request<WeatherForecastResponse>(`/trips/${tripId}/weather/forecast`);
  }

  async swapWeatherDays(tripId: string, fromDayId: string, toDayId: string): Promise<void> {
    return this.request<void>(`/trips/${tripId}/weather/swap`, {
      method: 'POST',
      body: JSON.stringify({ from_day_id: fromDayId, to_day_id: toDayId }),
    });
  }

  // ---- Copilot Assistant ----
  async askCopilot(tripId: string, prompt: string): Promise<CopilotReply> {
    const result = await this.request<{ summary: string; suggested_actions: Array<Record<string, any>>; context?: Record<string, any>; error?: string }>(`/trips/${tripId}/copilot/chat`, { method: 'POST', body: JSON.stringify({ user_question: prompt }) }); // eslint-disable-line @typescript-eslint/no-explicit-any
    return { summary: result?.summary ?? '', suggested_actions: (result?.suggested_actions ?? []).map((a) => ({ label: a.label ?? a.action ?? 'Action', action: a.action, action_type: (a.action_type ?? a.type ?? 'check_weather') as CopilotReply['suggested_actions'][0]['action_type'], payload: a })), context: result?.context, error: result?.error };
  }
// ---- Packing ----
  async getPackingItems(tripId: string): Promise<PackingItem[]> {
    return this.withMock(() => this.request<PackingItem[]>(`/trips/${tripId}/packing/items`), () => MOCK_PACKING_ITEMS);
  }

  async updatePackingItem(tripId: string, itemId: string, data: Partial<Omit<PackingItem, 'id' | 'trip_id' | 'created_at' | 'updated_at'>>): Promise<PackingItem> {
    return this.withMock(
      () => this.request<PackingItem>(`/trips/${tripId}/packing/items/${itemId}`, { method: 'PATCH', body: JSON.stringify(data) }),
      () => { const item = MOCK_PACKING_ITEMS.find((i) => i.id === itemId); if (item) Object.assign(item, data); return item!; }
    );
  }

  async getPackingSummary(tripId: string): Promise<PackingSummary> {
    return this.withMock(() => this.request<PackingSummary>(`/trips/${tripId}/packing/summary`), () => MOCK_PACKING_SUMMARY);
  }

  // ---- Emergency Directory ----
  async getEmergencyDirectory(tripId: string, countryCode: string): Promise<EmergencyDirectory> {
    return this.withMock(
      () => this.request<EmergencyDirectory>(`/trips/${tripId}/emergency`),
      () => ({ ...MOCK_EMERGENCY_DIRECTORY, country_code: countryCode }),
    );
  }

  // ---- Safety Profiles ----
  async getGroupSafetyProfiles(tripId: string): Promise<SafetyProfile[]> {
    return this.withMock(() => this.request<SafetyProfile[]>(`/trips/${tripId}/safety/profiles`), () => MOCK_GROUP_CARDS);
  }

  async getSafetyProfile(userId: string): Promise<SafetyProfile> {
    return this.withMock(() => this.request<SafetyProfile>(`/users/${userId}/safety`), () => MOCK_SAFETY_PROFILE);
  }

  // ---- Quests ----
  async getQuests(tripId: string): Promise<Quest[]> {
    return this.withMock(() => this.request<Quest[]>(`/trips/${tripId}/quests`), () => MOCK_QUESTS);
  }

  async completeQuest(tripId: string, questId: string, userId: string): Promise<Quest> {
    return this.withMock(
      () => this.request<Quest>(`/trips/${tripId}/quests/${questId}/complete`, { method: 'POST', body: JSON.stringify({ user_id: userId }) }),
      () => { const quest = MOCK_QUESTS.find((q) => q.id === questId); if (quest) { quest.completed_by = userId; quest.completed_at = new Date().toISOString(); } return quest!; }
    );
  }

  // ---- Marketplace ----
  async searchMarketplace(query: string, limit = 10): Promise<MarketplaceItinerary[]> {
    return this.withMock(() => this.request<MarketplaceItinerary[]>(`/marketplace/search?q=${encodeURIComponent(query)}&limit=${limit}`), () => MOCK_MARKETPLACE.slice(0, limit));
  }

  async forkMarketplaceItinerary(marketplaceId: string, customTitle?: string): Promise<{ trip_id: string; fork_name: string }> {
    return this.withMock(() => this.request<{ trip_id: string; fork_name: string }>(`/marketplace/${marketplaceId}/fork`, { method: 'POST', body: JSON.stringify({ custom_title: customTitle }) }), () => ({ trip_id: `trip_${Date.now()}`, fork_name: customTitle || 'Fork' }));
  }

  // ---- Templates ----
  async listTemplates(destination?: string, tag?: string): Promise<TripTemplate[]> {
    const params = new URLSearchParams();
    if (destination) params.set('destination', destination);
    if (tag) params.set('tag', tag);
    return this.request<TripTemplate[]>(`/templates?${params.toString()}`);
  }

  async forkTemplate(templateId: string): Promise<{ id: string; title: string; destination: string }> {
    return this.request<{ id: string; title: string; destination: string }>(`/templates/${templateId}/fork`, { method: 'POST' });
  }

  // ---- Trip Wrapped ----
  async getTripWrapped(tripId: string): Promise<TripWrappedData> {
    return this.withMock(() => this.request<TripWrappedData>(`/trips/${tripId}/wrapped`), () => MOCK_WRAPPED);
  }

  // ---- Community Chat ----
  async getCommunityMessages(limit = 100): Promise<CommunityMessage[]> {
    return this.request<CommunityMessage[]>(`/community/messages?limit=${limit}`);
  }

  async postCommunityMessage(body: {
    content: string;
    message_type: CommunityMessageType;
    trip_id?: string | null;
    group_preference?: GroupPreference;
  }): Promise<CommunityMessage> {
    return this.request<CommunityMessage>('/community/messages', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  /** Real user-published community trip invites (newest first). */
  async getCommunityInvites(limit = 100): Promise<CommunityInvite[]> {
    return this.request<CommunityInvite[]>(`/community/invites?limit=${limit}`);
  }

  // ---- Private Trip Group Chat (members only) ----
  async getTripGroupChat(tripId: string): Promise<GroupChatResponse> {
    return this.request<GroupChatResponse>(`/trips/${tripId}/chat`);
  }

  async postTripGroupChatMessage(tripId: string, content: string): Promise<GroupChatMessage> {
    return this.request<GroupChatMessage>(`/trips/${tripId}/chat`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    });
  }

  // ---- Friends & privacy-first direct messaging ----

  async sendFriendRequest(targetUserId: string): Promise<FriendRequestResponse> {
    return this.request<FriendRequestResponse>(`/friends/request/${targetUserId}`, {
      method: 'POST',
    });
  }

  async respondToFriendRequest(friendshipId: string, status: 'accepted' | 'declined'): Promise<FriendRequestResponse> {
    return this.request<FriendRequestResponse>(`/friends/respond/${friendshipId}`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
  }

  async getFriends(): Promise<FriendListResponse> {
    return this.request<FriendListResponse>('/friends');
  }

  async getDirectMessages(friendId: string): Promise<DirectMessageListResponse> {
    return this.request<DirectMessageListResponse>(`/friends/${friendId}/messages`);
  }

  async postDirectMessage(friendId: string, body: string): Promise<DirectMessage> {
    return this.request<DirectMessage>(`/friends/${friendId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    });
  }

  async getPublicTravelerProfile(userId: string): Promise<ProfilePrivacyResponse> {
    return this.request<ProfilePrivacyResponse>(`/profiles/${userId}`);
  }

  // ---- Private follow requests (Instagram-style) ----

  async sendFollowRequest(targetUserId: string): Promise<FollowRequestResponse> {
    return this.request<FollowRequestResponse>(`/follows/request/${targetUserId}`, {
      method: "POST",
    });
  }

  async respondToFollowRequest(
    followId: string,
    status: "accepted" | "declined"
  ): Promise<FollowRequestResponse> {
    return this.request<FollowRequestResponse>(`/follows/respond/${followId}`, {
      method: "POST",
      body: JSON.stringify({ status }),
    });
  }

  async unfollowUser(targetUserId: string): Promise<void> {
    return this.request<void>(`/follows/${targetUserId}`, { method: "DELETE" });
  }

  async getMyFollows(): Promise<FollowMeResponse> {
    return this.request<FollowMeResponse>("/follows/me");
  }

  // ---- Trip Applications ----
  async applyToTrip(tripId: string, introMessage: string): Promise<TripApplication> {
    return this.request<TripApplication>(`/trips/${tripId}/apply`, {
      method: 'POST',
      body: JSON.stringify({ intro_message: introMessage }),
    });
  }

  async getTripApplications(tripId: string): Promise<TripApplication[]> {
    return this.request<TripApplication[]>(`/trips/${tripId}/applications`);
  }

  async actOnTripApplication(tripId: string, applicationId: string, status: TripApplicationStatus): Promise<TripApplication> {
    return this.request<TripApplication>(`/trips/${tripId}/applications/${applicationId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }
}

export const api = new ApiClient();
