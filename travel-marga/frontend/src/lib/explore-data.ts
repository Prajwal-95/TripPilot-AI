// Curated demo templates + live community open invites shown on the
// post-login "Explore & Upcoming Trips" dashboard grid.
//
// - CURATED_TRIPS are built-in *demo templates*: fully usable starter cards a
//   real user can clone into their own editable trip via "Clone & Customize".
// - Real user-published trips come from GET /api/v1/community/invites and are
//   mapped with `communityInviteToCard` (rendered first, with a LIVE badge).

import type { CommunityInvite } from '@/types/api';

export type ExploreCardKind = 'curated' | 'community';

export interface ExploreTripCardData {
  id: string;
  kind: ExploreCardKind;
  title: string;
  destination: string;
  days: number;
  /** Major-unit budget (e.g. 12500 => ₹12,500). */
  budget: number;
  currency: string;
  /** Top-right badge text (DEMO TEMPLATE / LIVE COMMUNITY TRIP / etc.). */
  status: string;
  /** Top-left orange date pill text. */
  dateLabel: string;
  /** Hero category filter pills this card belongs to. */
  categories: string[];
  /** Travel-style tags rendered in the card body. */
  styles: string[];
  /** Destination photo URL (layered over a gradient fallback). */
  image: string;
  /** Gradient fallback (Tailwind classes) if the photo fails to load. */
  gradient: string;
  /** Community-only: host display name. */
  host?: string;
  /** Real user-published trip (rendered with a forest-green LIVE badge). */
  live?: boolean;
  /** Concise helper note (demo templates only). */
  note?: string;
}

const img = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=900&q=80`;

export const HERO_IMAGE = img('photo-1507525428034-b723cf961d3e');

export const DEMO_TEMPLATE_NOTE =
  'Sample trip template — click Clone & Customize to edit dates, budget & spots for your own trip.';

export const CATEGORY_PILLS = [
  'All Trips',
  'Weekend Getaways',
  'Ladies Only',
  'Mountains & Treks',
  'Beaches & Coast',
] as const;

export const CURATED_TRIPS: ExploreTripCardData[] = [
  {
    id: 'goa',
    kind: 'curated',
    title: 'Goa Coastal Escape',
    destination: 'Goa, India',
    days: 5,
    budget: 12500,
    currency: 'INR',
    status: 'DEMO TEMPLATE',
    dateLabel: '12 DEC – 16 DEC',
    categories: ['Beaches & Coast'],
    styles: ['Beach', 'Comfortable'],
    image: img('photo-1512343879784-a960bf40e7f2'),
    gradient: 'from-sky-400 via-cyan-500 to-teal-500',
    note: DEMO_TEMPLATE_NOTE,
  },
  {
    id: 'gokarna',
    kind: 'curated',
    title: 'Gokarna Beach & Temple Trail',
    destination: 'Gokarna, India',
    days: 4,
    budget: 9800,
    currency: 'INR',
    status: 'DEMO TEMPLATE',
    dateLabel: '18 DEC – 21 DEC',
    categories: ['Beaches & Coast', 'Weekend Getaways'],
    styles: ['Beach', 'Spiritual'],
    image: img('photo-1533587851505-d119e13fa0d0'),
    gradient: 'from-amber-400 via-orange-500 to-rose-500',
    note: DEMO_TEMPLATE_NOTE,
  },
  {
    id: 'coorg',
    kind: 'curated',
    title: 'Coorg Coffee & Mist Retreat',
    destination: 'Coorg, India',
    days: 3,
    budget: 7500,
    currency: 'INR',
    status: 'DEMO TEMPLATE',
    dateLabel: '22 DEC – 24 DEC',
    categories: ['Weekend Getaways', 'Mountains & Treks'],
    styles: ['Nature', 'Coffee'],
    image: img('photo-1441974231531-c6227db76b6e'),
    gradient: 'from-emerald-400 via-green-500 to-teal-600',
    note: DEMO_TEMPLATE_NOTE,
  },
  {
    id: 'ladakh',
    kind: 'curated',
    title: 'Ladakh High-Pass Expedition',
    destination: 'Leh, Ladakh',
    days: 7,
    budget: 28000,
    currency: 'INR',
    status: 'DEMO TEMPLATE',
    dateLabel: '02 JAN – 08 JAN',
    categories: ['Mountains & Treks'],
    styles: ['Adventure', 'Trek'],
    image: img('photo-1519681393784-d120267933ba'),
    gradient: 'from-indigo-500 via-blue-500 to-sky-500',
    note: DEMO_TEMPLATE_NOTE,
  },
  {
    id: 'hampi',
    kind: 'curated',
    title: 'Hampi Heritage & Boulders',
    destination: 'Hampi, India',
    days: 3,
    budget: 8200,
    currency: 'INR',
    status: 'DEMO TEMPLATE',
    dateLabel: '09 JAN – 11 JAN',
    categories: ['Weekend Getaways'],
    styles: ['Heritage', 'Culture'],
    image: img('photo-1596422846543-75c6fc197f07'),
    gradient: 'from-amber-400 via-orange-500 to-rose-500',
    note: DEMO_TEMPLATE_NOTE,
  },
  {
    id: 'manali',
    kind: 'curated',
    title: 'Manali & Kasol Himalayan Trail',
    destination: 'Manali, India',
    days: 6,
    budget: 16500,
    currency: 'INR',
    status: 'DEMO TEMPLATE',
    dateLabel: '14 JAN – 19 JAN',
    categories: ['Mountains & Treks', 'Ladies Only'],
    styles: ['Trek', 'Backpacker'],
    image: img('photo-1501785888041-af3ef285b470'),
    gradient: 'from-emerald-400 via-green-500 to-teal-600',
    note: DEMO_TEMPLATE_NOTE,
  },
];

/** Built-in demo templates only; live invites are merged in at runtime. */
export const EXPLORE_CARDS: ExploreTripCardData[] = [...CURATED_TRIPS];

const LIVE_GRADIENTS = [
  'from-emerald-400 via-green-500 to-teal-600',
  'from-sky-400 via-cyan-500 to-teal-500',
  'from-indigo-500 via-blue-500 to-sky-500',
  'from-amber-400 via-orange-500 to-rose-500',
  'from-rose-400 via-pink-500 to-purple-500',
];

const LIVE_IMAGES = [
  img('photo-1530789253388-582c481c54b0'),
  img('photo-1476514525535-07fb3b4ae5f1'),
  img('photo-1506929562872-bb421503ef21'),
  img('photo-1488646953014-85cb44e25828'),
];

function hashSeed(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return h;
}

function daysBetween(start: string, end: string): number {
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 1;
  return Math.round((e - s) / 86_400_000) + 1;
}

function datePill(start: string, end: string): string {
  const fmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
  const s = new Date(start);
  const e = new Date(end);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 'DATES TBA';
  return `${fmt.format(s)} – ${fmt.format(e)}`.toUpperCase();
}

const GROUP_PREF_CATEGORIES: Record<string, string> = {
  ladies_only: 'Ladies Only',
  gents_only: 'Weekend Getaways',
  both: 'Weekend Getaways',
};

/** Map a real user-published invite into an Explore card (LIVE badge). */
export function communityInviteToCard(invite: CommunityInvite): ExploreTripCardData {
  const seed = hashSeed(invite.trip_id || invite.id || invite.title);
  return {
    id: `live_${invite.trip_id || invite.id}`,
    kind: 'community',
    title: invite.title || 'Community Trip',
    destination: invite.destination || 'Destination TBA',
    days: daysBetween(invite.start_date, invite.end_date),
    budget: Math.round((invite.budget_minor || 0) / 100),
    currency: invite.currency || 'INR',
    status: 'LIVE COMMUNITY TRIP',
    dateLabel: datePill(invite.start_date, invite.end_date),
    categories: [GROUP_PREF_CATEGORIES[invite.group_preference] || 'Weekend Getaways'],
    styles: invite.group_preference === 'ladies_only' ? ['Ladies Only'] : ['Community'],
    image: LIVE_IMAGES[seed % LIVE_IMAGES.length],
    gradient: LIVE_GRADIENTS[seed % LIVE_GRADIENTS.length],
    host: invite.owner_name || 'Community Host',
    live: true,
  };
}

/** Build the `/trips/new` deep link that pre-fills a curated demo package. */
export function cloneTripHref(card: ExploreTripCardData): string {
  const params = new URLSearchParams({
    title: card.title,
    destination: card.destination,
    days: String(card.days),
    budget: String(card.budget),
    currency: card.currency,
    style: card.styles.join(','),
  });
  return `/trips/new?${params.toString()}`;
}