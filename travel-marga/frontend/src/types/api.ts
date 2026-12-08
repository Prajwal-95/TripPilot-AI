export type MemberRole = 'owner' | 'editor' | 'viewer';

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface User {
  id: string;
  email: string;
  display_name: string;
  avatar_url?: string | null;
  bio?: string | null;
  preferred_currency?: string;
  timezone?: string;
  trip_count?: number;
  upi_id?: string;
}

export interface AuthTokens {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
}

export interface RegisterResponse {
  user: User;
  tokens: AuthTokens;
}

export interface TripPreferences {
  dietary: string[];
  budget_level: 'low' | 'moderate' | 'high';
  pace: 'relaxed' | 'moderate' | 'fast';
  interests: string[];
  avoid: string[];
  trip_style?: string[] | string;
  must_include_locations?: string[];
  /** AI pacing cap. The backend clamps this to 1-8. */
  max_places_per_day?: number;
}

export interface CreateTripRequest {
  title: string;
  destination: string;
  start_date: string;
  end_date: string;
  travelers: number;
  budget_minor: number;
  currency: string;
  preferences?: Partial<TripPreferences>;
  /** Mirrored into preferences so older clients can still read it. */
  max_places_per_day?: number;
}

export interface GenerateItineraryRequest {
  destination?: string;
  start_date?: string;
  end_date?: string;
  travelers?: number;
  budget_minor?: number;
  currency?: string;
  trip_style?: string[] | string;
  preferences?: Partial<TripPreferences>;
  max_places_per_day?: number;
  [key: string]: unknown;
}

export interface Trip {
  id: string;
  owner_id: string;
  title: string;
  destination: string;
  start_date: string;
  end_date: string;
  travelers: number;
  budget_minor: number;
  currency: string;
  preferences?: TripPreferences | Record<string, any>;
  member_count?: number;
  caller_role?: MemberRole;
  shared_drive_url?: string | null;
  shared_drive_label?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TripPageResponse {
  items: Trip[];
  total: number;
  page: number;
  per_page: number;
}

export type ActivityPriority = 'must_see' | 'flexible' | 'optional';

export interface Activity {
  id: string;
  day_id: string;
  position: number;
  name: string;
  category: 'sightseeing' | 'food' | 'transport' | 'nature' | 'culture' | 'stay' | string;
  start_time: string;
  duration_min: number;
  estimated_cost_minor: number;
  location_name: string;
  lat?: number | null;
  lng?: number | null;
  location_unverified?: boolean;
  notes?: string;
  priority?: ActivityPriority;
  version?: number;
  created_at?: string;
  updated_at?: string;
  score?: number;
  user_vote?: 1 | -1 | 0 | null;
}

export interface Day {
  id: string;
  itinerary_version_id?: string;
  date: string;
  day_index: number;
  theme?: string;
  version?: number;
  created_at?: string;
  updated_at?: string;
  activities: Activity[];
}

export interface ItineraryVersion {
  id: string;
  trip_id: string;
  version_number: number;
  source: string;
  is_current: boolean;
  generation_meta?: Record<string, any>;
  created_at: string;
  days: Day[];
}

export interface ItineraryResponse {
  current_version: ItineraryVersion | null;
  versions: ItineraryVersion[];
}

export interface ActivityVoteSummary {
  activity_id: string;
  upvotes: number;
  downvotes: number;
  net_score: number;
  current_user_vote: number | null;
}

export interface Message {
  id: string;
  trip_id: string;
  user_id: string;
  parent_id?: string | null;
  body: string;
  created_at: string;
  updated_at: string;
  user?: Partial<User> | null;
  reply_count?: number;
}

export interface ExpenseSplit {
  user_id: string;
  share_minor: number;
}

export interface Expense {
  id: string;
  trip_id: string;
  paid_by_user_id: string;
  description: string;
  amount_minor: number;
  currency: string;
  category: string;
  spent_on: string;
  version?: number;
  created_at: string;
  updated_at: string;
  splits: ExpenseSplit[];
}

export interface SettlementTransfer {
  from_user_id: string;
  to_user_id: string;
  amount_minor: number;
  creditor_upi_id?: string | null;
  creditor_name?: string;
  upi_uri?: string | null;
}

export interface SettlementResult {
  trip_id: string;
  net_balances: Record<string, number>;
  transfers: SettlementTransfer[];
  settled_at?: string;
}

// --- Splitwise-style group expense splitter (new /trips/{id}/split) ---
export type TripExpenseCategory = 'stay' | 'food' | 'transport' | 'activities' | 'other';
export type TripExpenseSplitType = 'equal' | 'custom';

export interface TripExpenseSplit {
  user_id: string;
  user_name: string;
  share_amount: number;
}

export interface TripExpense {
  id: string;
  trip_id: string;
  paid_by_id: string;
  paid_by_name: string;
  title: string;
  category: TripExpenseCategory | string;
  amount: number;
  currency: string;
  split_type: TripExpenseSplitType | string;
  is_settlement: boolean;
  notes?: string | null;
  created_at: string;
  splits: TripExpenseSplit[];
}

export interface MemberBalance {
  user_id: string;
  user_name: string;
  paid: number;
  owed: number;
  net: number;
}

export interface SettlementSuggestion {
  from_user_id: string;
  from_name: string;
  to_user_id: string;
  to_name: string;
  amount: number;
  currency: string;
}

export interface TripExpenseSummary {
  trip_id: string;
  currency: string;
  total_spend: number;
  category_breakdown: Record<string, number>;
  member_balances: MemberBalance[];
  settlements: SettlementSuggestion[];
  expenses: TripExpense[];
}

export interface TripExpenseCreate {
  title: string;
  amount: number;
  currency?: string;
  category?: TripExpenseCategory | string;
  paid_by_id?: string;
  split_type?: TripExpenseSplitType | string;
  participant_ids?: string[];
  splits?: Array<{ user_id: string; share_amount: number }>;
  notes?: string | null;
}

export interface TripSettlementCreate {
  from_user_id: string;
  to_user_id: string;
  amount: number;
  currency?: string;
  notes?: string | null;
}

// --- Group Polls & Activity Voting (new /trips/{id}/group-polls) ---
export interface GroupPollOption {
  id: string;
  option_text: string;
  position: number;
  vote_count: number;
  percentage: number;
  voter_names: string[];
  voted_by_me: boolean;
}

export interface GroupPoll {
  id: string;
  trip_id: string;
  created_by_id: string;
  created_by_name: string;
  question: string;
  allow_multiple: boolean;
  is_closed: boolean;
  created_at: string;
  total_votes: number;
  current_user_option_ids: string[];
  options: GroupPollOption[];
}

export interface ActivityVoteTally {
  activity_id: string;
  upvotes: number;
  downvotes: number;
  score: number;
  user_vote: number;
}

// --- AI Smart Packing List & Shared Group Checklist (/trips/{id}/packing) ---
export type PackingScope = 'personal' | 'group';
export type PackingCategory =
  | 'clothing'
  | 'electronics'
  | 'documents'
  | 'toiletries'
  | 'health'
  | 'group_gear'
  | 'essentials';

export interface TripPackingItem {
  id: string;
  trip_id: string;
  scope: PackingScope;
  owner_user_id: string | null;
  category: PackingCategory;
  item_name: string;
  quantity: number;
  is_packed: boolean;
  claimed_by_id: string | null;
  claimed_by_name: string | null;
  created_at: string;
}

export interface TripPackingList {
  personal_items: TripPackingItem[];
  group_items: TripPackingItem[];
}

// --- Live Trip Mode & one-tap safety check-ins (/trips/{id}/live) ---
export type SafetyStatus = 'reached_safely' | 'heading_next' | 'need_help';

export interface SafetyCheckin {
  id: string;
  user_id: string;
  user_name: string;
  status: SafetyStatus;
  place_name: string | null;
  note: string | null;
  created_at: string;
}

export interface EmergencyInfo {
  police: string[];
  ambulance: string[];
  women_helpline: string[];
  tourist_helpline: string[];
  safety_tip: string;
}

export interface LiveStatusResponse {
  latest_member_statuses: SafetyCheckin[];
  recent_checkins: SafetyCheckin[];
  emergency_info: EmergencyInfo;
}

export interface CabCard {
  english: string;
  local: string;
  phonetic: string;
  language: string;
}

export interface LocationPingResponse {
  is_delayed: boolean;
  delay_minutes: number;
  next_stop_id: string | null;
  reason: string;
}

export interface ReorganizedActivity extends Activity {
  priority: ActivityPriority;
}

export interface ReorganizeResponse {
  summary_reason: string;
  updated_today_activities: ReorganizedActivity[];
  moved_to_tomorrow: ReorganizedActivity[];
  dropped_activities: ReorganizedActivity[];
}

export interface ApplyReorganizationResponse {
  day_number: number;
  updated_count: number;
  moved_count: number;
  applied: boolean;
}

export interface LiveWeatherCurrent {
  temperature_2m: number | null;
  apparent_temperature: number | null;
  relative_humidity_2m: number | null;
  weather_code: number | null;
  condition: string;
  icon: string;
  wind_speed_10m: number | null;
  rain_alert: boolean;
}

export interface LiveWeatherDay {
  date: string;
  day_index: number;
  day_label: string;
  weather_code: number | null;
  condition: string;
  icon: string;
  temp_max: number | null;
  temp_min: number | null;
  precipitation_probability_max: number | null;
  rain_alert: boolean;
  sunrise: string | null;
  sunset: string | null;
}

export interface LiveWeatherResponse {
  destination: string;
  resolved_location: {
    name: string;
    country: string;
    latitude: number;
    longitude: number;
  } | null;
  forecast_mode: 'live' | 'seasonal_preview';
  message: string;
  current: LiveWeatherCurrent | null;
  days: LiveWeatherDay[];
  source: string;
}

export type StoryFormat = 'instagram' | 'whatsapp' | 'blog';
export type StoryTone = 'adventurous' | 'funny' | 'aesthetic' | 'heartfelt';

export interface StoryGenerateResponse {
  title: string;
  content: string;
  hashtags: string[];
  format: StoryFormat;
  tone: StoryTone;
  word_count: number;
}

export type SafetyBriefingFocus = 'general' | 'ladies_only' | 'solo' | 'nightlife';

export interface SafetyScam {
  title: string;
  how_it_works: string;
  how_to_avoid: string;
}

export interface SafetyTip {
  title: string;
  detail: string;
}

export interface SafetyBriefingResponse {
  destination: string;
  focus: SafetyBriefingFocus;
  group_preference: GroupPreference;
  ladies_only_tailored: boolean;
  generated_at: string;
  source: 'llm' | 'fallback';
  common_scams: SafetyScam[];
  cultural_etiquette: SafetyTip[];
  transport_and_women_safety: SafetyTip[];
  money_and_tipping: SafetyTip[];
}

export interface MeetupPin {
  trip_id: string;
  place_name: string;
  landmark_note: string | null;
  lat: number | null;
  lng: number | null;
  meet_at: string;
  pinned_by_id: string;
  pinned_by_name: string;
  is_active: boolean;
  updated_at: string;
}

export interface MeetupResponse {
  active: boolean;
  meetup: MeetupPin | null;
}

export interface MeetupPinInput {
  place_name: string;
  landmark_note?: string | null;
  lat?: number | null;
  lng?: number | null;
  meet_at_iso?: string | null;
  minutes_from_now?: number | null;
}

export type DietaryFilter = 'all' | 'veg' | 'non_veg' | 'street_food';
export type DishDietaryTag = 'veg' | 'non_veg' | 'eggetarian';
export type SpiceLevel = 'Mild' | 'Medium' | 'Spicy';
export type MealTime = 'Breakfast' | 'Lunch' | 'Snack' | 'Dinner';
export type PriceTier = 'Budget' | 'Mid-Range' | 'Fine Dining';

export interface MustTryDish {
  name: string;
  description: string;
  dietary_tag: DishDietaryTag;
  spice_level: SpiceLevel;
  best_time: MealTime;
  estimated_price: string;
}

export interface RecommendedSpot {
  spot_name: string;
  specialty_dish: string;
  neighborhood: string;
  price_tier: PriceTier;
  dietary_tag: DishDietaryTag;
  why_go: string;
}

export interface LocalFoodGuideResponse {
  destination: string;
  day_number: number | null;
  dietary: DietaryFilter;
  generated_at: string;
  source: 'llm' | 'fallback';
  must_try_dishes: MustTryDish[];
  recommended_spots: RecommendedSpot[];
}

export type CrowdLevel = 'low' | 'moderate' | 'peak';
export type HeatRisk = 'low' | 'moderate' | 'high';

export interface StopTimingInsight {
  activity_id: string;
  title: string;
  current_slot: string;
  recommended_slot: string;
  crowd_level: CrowdLevel;
  heat_risk: HeatRisk;
  is_golden_hour_pick: boolean;
  tip: string;
}

export interface OptimizedActivity {
  id: string;
  title: string;
  category: string;
  start_time: string;
  end_time: string;
  priority?: string;
  lat?: number | null;
  lng?: number | null;
  notes?: string;
  position?: number;
}

export interface TimingAdvisorResponse {
  destination: string;
  day_number: number;
  date: string | null;
  generated_at: string;
  source: 'llm' | 'fallback';
  golden_hour_window: string;
  morning_golden_hour_window: string;
  headline_insight: string;
  stop_insights: StopTimingInsight[];
  optimized_activities: OptimizedActivity[];
}

export interface Booking {
  id: string;
  trip_id: string;
  created_by: string;
  booking_type: 'flight' | 'train' | 'lodging' | 'rental_cab';
  provider_name: string;
  confirmation_code: string;
  status: string;
  title: string;
  start_time: string;
  end_time?: string | null;
  location_start?: string | null;
  location_end?: string | null;
  details?: Record<string, any> | null;
  cost?: number | null;
  currency: string;
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface WeatherDay {
  date: string;
  temp_max?: number | null;
  temp_min?: number | null;
  precipitation_probability?: number | null;
  condition?: string | null;
  is_outdoor_friendly?: boolean | null;
  // --- Open-Meteo extensions ---
  latitude?: number | null;
  longitude?: number | null;
  wind_speed?: number | null;
  precipitation_sum?: number | null;
  is_available?: boolean;
  source?: string | null;
}

export interface WeatherHourly {
  time: string;
  temperature?: number | null;
  precipitation_probability?: number | null;
  wind_speed?: number | null;
  condition?: string | null;
}

export interface WeatherConflict {
  activity_id: string;
  activity_title: string;
  day_id: string;
  date?: string | null;
  condition?: string | null;
  precipitation_probability?: number | null;
  suggested_action: string;
}

export interface WeatherForecastResponse {
  trip_id: string;
  forecasts: WeatherDay[];
  conflicts: WeatherConflict[];
  total_conflicts: number;
  // --- Open-Meteo extensions ---
  latitude?: number | null;
  longitude?: number | null;
  hourly?: Record<string, WeatherHourly[]>;
  source?: string | null;
}

export interface CopilotReply {
  summary: string;
  suggested_actions: Array<{
    label?: string;
    action?: string;
    action_type?: 'swap_days' | 'optimize_route' | 'add_activity' | 'check_weather';
    payload?: Record<string, any>;
  }>;
  context?: Record<string, any>;
  error?: string;
}

export interface OptimizeResult {
  day_id: string;
  optimized_order: string[];
  total_distance_m: number;
  applied: boolean;
}

export interface Member {
  id: string;
  trip_id: string;
  user_id: string;
  role: MemberRole;
  created_at: string;
  user?: User;
}

export interface Invite {
  id: string;
  trip_id: string;
  role: MemberRole;
  expires_at?: string | null;
  max_uses?: number | null;
  current_uses: number;
  is_active: boolean;
  revoked: boolean;
  expired: boolean;
  maxed: boolean;
  created_by: string;
}

export interface PackingItem {
  id: string;
  trip_id: string;
  name: string;
  category: string;
  quantity: number;
  assigned_to?: string | null;
  is_packed: boolean;
  packed_by?: string | null;
  packed_at?: string | null;
  created_by: string;
  created_at?: string;
  updated_at?: string;
}

export interface PackingSummary {
  trip_id: string;
  total_items: number;
  packed_items: number;
  completion_pct: number;
  by_category: Record<string, Record<string, number>>;
}

export interface EmergencyDirectory {
  id: string;
  trip_id: string;
  country_code: string;
  police_number: string;
  ambulance_number: string;
  fire_number: string;
  general_emergency?: string | null;
  nearest_hospital_name?: string | null;
  nearest_hospital_address?: string | null;
  nearest_hospital_phone?: string | null;
  embassy_info?: Array<Record<string, any>> | null;
  notes?: string | null;
}

export interface SafetyProfile {
  id: string;
  trip_id: string;
  user_id: string;
  display_name?: string;
  blood_type?: string | null;
  allergies?: string | null;
  medications?: string | null;
  medical_conditions?: string | null;
  emergency_contact_name: string;
  emergency_contact_relationship: string;
  emergency_contact_phone: string;
  insurance_provider?: string | null;
  insurance_policy_number?: string | null;
  insurance_contact_phone?: string | null;
  is_shared_with_group: boolean;
}

export interface Quest {
  id: string;
  trip_id: string;
  title: string;
  description: string;
  points: number;
  completed_by?: string | null;
  completed_at?: string | null;
  verification_photo_id?: string | null;
}

export interface MarketplaceItinerary {
  id: string;
  title: string;
  destination: string;
  owner_id: string;
  fork_count: number;
  tags?: string[];
  start_date?: string | null;
  end_date?: string | null;
}

export interface TripWrappedData {
  trip_id: string;
  title: string;
  destination: string;
  total_days: number;
  total_activities: number;
  total_spent_minor: number;
  currency: string;
  top_category: string;
  memorable_moments: string[];
  traveler_vibe: string;
  travelogue_summary: string;
}

export interface CurrencyOption {
  code: string;
  symbol: string;
  label: string;
}

export interface TripTemplate {
  id: string;
  title: string;
  description: string;
  destination: string;
  duration_days: number;
  season: string;
  tags: string[];
  estimated_cost_inr: number;
  estimated_cost_usd: number;
  source_trip_id: string | null;
  creator_id: string;
  fork_count: number;
  is_featured: boolean;
  created_at: string;
}

export interface TripOptions {
  currencies: CurrencyOption[];
  budget_levels: string[];
  paces: string[];
  dietary: string[];
  interests: string[];
  activity_categories: string[];
  traveler_options: number[];
}

export type CommunityMessageType = "text" | "trip_invite";
export type TripApplicationStatus = "pending" | "accepted" | "declined";
export type GroupPreference = "ladies_only" | "gents_only" | "both";

export interface CommunityMessage {
  id: string;
  sender_id: string;
  sender_name: string;
  sender_avatar: string | null;
  message_type: CommunityMessageType;
  content: string;
  trip_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface TripApplication {
  id: string;
  trip_id: string;
  applicant_id: string;
  applicant_name: string;
  applicant_email: string;
  intro_message: string;
  status: TripApplicationStatus;
  created_at: string;
  updated_at: string;
  applicant_profile?: ApplicantProfileSummary | null;
}

export interface ApplicantProfileSummary {
  home_city?: string | null;
  bio?: string | null;
  travel_styles?: string[];
  languages?: string[];
  trust_badges?: TrustBadges;
  completed_trips_count?: number;
}

export interface TrustBadges {
  email_verified: boolean;
  phone_verified: boolean;
  id_verified: boolean;
}

export interface TravelerProfile {
  user_id: string;
  display_name: string;
  avatar_url?: string | null;
  bio?: string | null;
  home_city?: string | null;
  gender?: string | null;
  travel_styles: string[];
  languages: string[];
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  trust_badges: TrustBadges;
  completed_trips_count: number;
  hosted_trips_count: number;
}

export interface CommunityTripInvite {
  trip_id: string;
  title: string;
  destination: string;
  start_date: string;
  end_date: string;
  travelers: number;
  budget_minor: number;
  currency: string;
  owner_id: string;
  owner_name?: string;
  group_preference?: GroupPreference;
  custom_message?: string;
}

/** A real user-published community trip invite (from GET /community/invites). */
export interface CommunityInvite {
  id: string;
  trip_id: string;
  owner_id: string;
  owner_name: string;
  title: string;
  destination: string;
  start_date: string;
  end_date: string;
  travelers: number;
  budget_minor: number;
  currency: string;
  group_preference: string;
  custom_message: string;
  created_at: string;
}

export interface GroupChatMessage {
  id: string;
  trip_id: string;
  sender_id: string;
  sender_name: string;
  sender_avatar: string | null;
  content: string;
  created_at: string;
}

export interface GroupChatMember {
  user_id: string;
  role: string;
  display_name: string;
  avatar_url: string | null;
}

export interface CommunityMessage {
  id: string;
  sender_id: string;
  sender_name: string;
  sender_avatar: string | null;
  sender_avatar_url: string | null;
  message_type: CommunityMessageType;
  content: string;
  trip_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface GroupChatResponse {
  trip_id: string;
  member_count: number;
  members: GroupChatMember[];
  messages: GroupChatMessage[];
}

/** ---------- Follows & privacy-first direct messaging ---------- */

export type FollowStatus = "pending" | "accepted" | "declined";

export interface FollowCard {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  home_city: string | null;
  follow_id: string | null;
  status: FollowStatus | null;
}

export interface FollowMeResponse {
  followers_count: number;
  following_count: number;
  followers: FollowCard[];
  following: FollowCard[];
  pending_requests: FollowCard[];
}

export interface FollowRequestResponse {
  id: string;
  follower_id: string;
  following_id: string;
  status: FollowStatus;
  created_at: string;
  updated_at: string;
}

export type FriendshipStatus = "pending" | "accepted" | "declined";

export interface FriendCard {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  home_city: string | null;
  travel_styles: string[];
  languages: string[];
  friendship_id: string | null;
  status: FriendshipStatus | null;
}

export interface FriendListResponse {
  friends: FriendCard[];
  incoming_requests: FriendCard[];
  outgoing_requests: FriendCard[];
}

export interface FriendRequestResponse {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: FriendshipStatus;
  created_at: string;
  updated_at: string;
}

export interface DirectMessage {
  id: string;
  sender_id: string;
  recipient_id: string;
  sender_name: string;
  sender_avatar_url: string | null;
  body: string;
  created_at: string;
}

export interface DirectMessageCreateRequest {
  body: string;
}

export interface DirectMessageListResponse {
  messages: DirectMessage[];
}

/** Safe public profile card (never email/phone). Returned by GET /profiles/:id */
export interface ProfilePrivacyResponse {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  is_friend: boolean;
  friendship_status: FriendshipStatus | null;
  friendship_id: string | null;
  profile_locked: boolean;
  bio?: string | null;
  home_city?: string | null;
  gender?: string | null;
  travel_styles?: string[];
  languages?: string[];
  trust_badges?: { email_verified: boolean; phone_verified: boolean; id_verified: boolean };
  completed_trips_count?: number;
  hosted_trips_count?: number;
}
