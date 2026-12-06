// Curated signature packages + live community open invites shown on the
// post-login "Explore & Upcoming Trips" dashboard grid.
//
// Each card renders with a high-res destination photo header, an orange date
// pill, a crisp white status badge and a curved wave along the bottom edge.
// Curated cards deep-link into `/trips/new` pre-filled with destination / days
// / budget; community cards route into the Community Hub join flow.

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
  /** Top-right white status badge text. */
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
}

const img = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=900&q=80`;

export const HERO_IMAGE = img('photo-1507525428034-b723cf961d3e');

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
    status: 'CHECK AVAILABILITY',
    dateLabel: '12 DEC – 16 DEC',
    categories: ['Beaches & Coast'],
    styles: ['Beach', 'Comfortable'],
    image: img('photo-1512343879784-a960bf40e7f2'),
    gradient: 'from-sky-400 via-cyan-500 to-teal-500',
  },
  {
    id: 'gokarna',
    kind: 'curated',
    title: 'Gokarna Beach & Temple Trail',
    destination: 'Gokarna, India',
    days: 4,
    budget: 9800,
    currency: 'INR',
    status: '3 SPOTS LEFT',
    dateLabel: '18 DEC – 21 DEC',
    categories: ['Beaches & Coast', 'Weekend Getaways'],
    styles: ['Beach', 'Spiritual'],
    image: img('photo-1533587851505-d119e13fa0d0'),
    gradient: 'from-amber-400 via-orange-500 to-rose-500',
  },
  {
    id: 'coorg',
    kind: 'curated',
    title: 'Coorg Coffee & Mist Retreat',
    destination: 'Coorg, India',
    days: 3,
    budget: 7500,
    currency: 'INR',
    status: 'INSTANT CLONE',
    dateLabel: '22 DEC – 24 DEC',
    categories: ['Weekend Getaways', 'Mountains & Treks'],
    styles: ['Nature', 'Coffee'],
    image: img('photo-1441974231531-c6227db76b6e'),
    gradient: 'from-emerald-400 via-green-500 to-teal-600',
  },
  {
    id: 'ladakh',
    kind: 'curated',
    title: 'Ladakh High-Pass Expedition',
    destination: 'Leh, Ladakh',
    days: 7,
    budget: 28000,
    currency: 'INR',
    status: 'CHECK AVAILABILITY',
    dateLabel: '02 JAN – 08 JAN',
    categories: ['Mountains & Treks'],
    styles: ['Adventure', 'Trek'],
    image: img('photo-1519681393784-d120267933ba'),
    gradient: 'from-indigo-500 via-blue-500 to-sky-500',
  },
  {
    id: 'hampi',
    kind: 'curated',
    title: 'Hampi Heritage & Boulders',
    destination: 'Hampi, India',
    days: 3,
    budget: 8200,
    currency: 'INR',
    status: 'INSTANT CLONE',
    dateLabel: '09 JAN – 11 JAN',
    categories: ['Weekend Getaways'],
    styles: ['Heritage', 'Culture'],
    image: img('photo-1596422846543-75c6fc197f07'),
    gradient: 'from-amber-400 via-orange-500 to-rose-500',
  },
  {
    id: 'manali',
    kind: 'curated',
    title: 'Manali & Kasol Himalayan Trail',
    destination: 'Manali, India',
    days: 6,
    budget: 16500,
    currency: 'INR',
    status: 'LADIES ONLY',
    dateLabel: '14 JAN – 19 JAN',
    categories: ['Mountains & Treks', 'Ladies Only'],
    styles: ['Trek', 'Backpacker'],
    image: img('photo-1501785888041-af3ef285b470'),
    gradient: 'from-emerald-400 via-green-500 to-teal-600',
  },
];

export const COMMUNITY_TRIPS: ExploreTripCardData[] = [
  {
    id: 'c_annapurna',
    kind: 'community',
    title: 'Annapurna Base Camp Trek',
    destination: 'Pokhara, Nepal',
    days: 11,
    budget: 48000,
    currency: 'INR',
    status: '3 SPOTS LEFT',
    dateLabel: '12 OCT – 22 OCT',
    categories: ['Mountains & Treks'],
    styles: ['Trek', 'Adventure'],
    image: img('photo-1530789253388-582c481c54b0'),
    gradient: 'from-sky-400 via-cyan-500 to-teal-500',
    host: 'Riya Patel',
  },
  {
    id: 'c_lisbon',
    kind: 'community',
    title: 'Lisbon Digital Nomad Coliving',
    destination: 'Lisbon, Portugal',
    days: 10,
    budget: 65000,
    currency: 'INR',
    status: '2 SPOTS LEFT',
    dateLabel: '05 JAN – 15 JAN',
    categories: ['Weekend Getaways'],
    styles: ['Workation', 'Culture'],
    image: img('photo-1476514525535-07fb3b4ae5f1'),
    gradient: 'from-amber-400 via-orange-500 to-rose-500',
    host: 'Marcus Dubois',
  },
  {
    id: 'c_goa_ladies',
    kind: 'community',
    title: 'South Goa Ladies Beach Retreat',
    destination: 'South Goa, India',
    days: 4,
    budget: 11000,
    currency: 'INR',
    status: 'LADIES ONLY',
    dateLabel: '20 FEB – 24 FEB',
    categories: ['Beaches & Coast', 'Ladies Only'],
    styles: ['Beach', 'Wellness'],
    image: img('photo-1552733407-5d5c46c3bb3b'),
    gradient: 'from-rose-400 via-pink-500 to-purple-500',
    host: 'Sora Tanaka',
  },
];

export const EXPLORE_CARDS: ExploreTripCardData[] = [...CURATED_TRIPS, ...COMMUNITY_TRIPS];

/** Build the `/trips/new` deep link that pre-fills a curated package. */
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