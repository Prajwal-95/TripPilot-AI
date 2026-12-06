'use client';

/**
 * Destination-specific real photography.
 *
 * Every trip card should show an actual photograph of *that trip's exact
 * destination* (not a generic travel stock image). Resolution order:
 *
 *   1. A curated map of exact Wikipedia page titles for popular Indian & global
 *      destinations (Belagavi, Gokarna, Hampi, Coorg, Ladakh, Jaipur, ...).
 *   2. Wikipedia's free public REST summary API for the destination name — this
 *      returns the page's real lead photograph (a Wikimedia Commons image).
 *   3. Wikipedia's search API (pageimages) as a fallback for custom places.
 *   4. ``null`` → the caller falls back to a themed gradient.
 *
 * Resolved URLs are cached in ``localStorage`` (``tm_dest_img_<key>``) so the
 * photo appears instantly on subsequent visits and navigation.
 */

import { useEffect, useState } from 'react';

// Curated exact Wikipedia page titles → guarantees a destination-specific photo.
const CURATED_TITLES: Record<string, string> = {
  // India
  belagavi: 'Belgaum',
  belgaum: 'Belgaum',
  gokak: 'Gokak Falls',
  gokarna: 'Gokarna',
  goa: 'Goa',
  coorg: 'Coorg',
  kodagu: 'Coorg',
  madikeri: 'Madikeri',
  hampi: 'Hampi',
  bengaluru: 'Bengaluru',
  bangalore: 'Bengaluru',
  mysuru: 'Mysore',
  mysore: 'Mysore',
  chikmagalur: 'Chikmagalur',
  mangaluru: 'Mangalore',
  mangalore: 'Mangalore',
  hubli: 'Hubli',
  davangere: 'Davanagere',
  shimoga: 'Shivamogga',
  sagar: 'Sagara, Karnataka',
  yercaud: 'Yercaud',
  ooty: 'Udhagamandalam',
  udaipur: 'Udaipur',
  jaipur: 'Jaipur',
  jaisalmer: 'Jaisalmer',
  jodhpur: 'Jodhpur',
  pushkar: 'Pushkar',
  varanasi: 'Varanasi',
  agra: 'Agra',
  delhi: 'Delhi',
  'new delhi': 'New Delhi',
  mumbai: 'Mumbai',
  kolkata: 'Kolkata',
  chennai: 'Chennai',
  hyderabad: 'Hyderabad',
  pune: 'Pune',
  nagpur: 'Nagpur',
  surat: 'Surat',
  ahmedabad: 'Ahmedabad',
  leh: 'Leh',
  ladakh: 'Ladakh',
  manali: 'Manali',
  shimla: 'Shimla',
  dharamshala: 'Dharamshala',
  'dharamsala': 'Dharamshala',
  amritsar: 'Amritsar',
  rishikesh: 'Rishikesh',
  haridwar: 'Haridwar',
  nainital: 'Nainital',
  darjeeling: 'Darjeeling',
  gangtok: 'Gangtok',
  kerala: 'Kerala',
  munnar: 'Munnar',
  alleppey: 'Alappuzha',
  'alappuzha': 'Alappuzha',
  kochi: 'Kochi',
  cochin: 'Kochi',
  thekkady: 'Thekkady',
  wayanad: 'Wayanad',
  'andaman': 'Andaman Islands',
  'andaman and nicobar': 'Andaman Islands',
  'port blair': 'Port Blair',
  srinagar: 'Srinagar',
  'gulmarg': 'Gulmarg',
  'pahalgam': 'Pahalgam',
  'tadoba': 'Tadoba Andhari Tiger Reserve',
  'bandipur': 'Bandipur National Park',
  'nagarhole': 'Nagarhole National Park',
  'dandeli': 'Dandeli',
  'murudeshwar': 'Murudeshwar',
  'malpe': 'Malpe',
  'udupi': 'Udupi',
  'karwar': 'Karwar',
  'jog falls': 'Jog Falls',
  'jog': 'Jog Falls',
  'badami': 'Badami',
  'pattadakal': 'Pattadakal',
  'aihole': 'Aihole',
  'bijapur': 'Vijayapura',
  'vijayapura': 'Vijayapura',
  'bagalkot': 'Bagalkot',

  // Global
  bali: 'Bali',
  dubai: 'Dubai',
  singapore: 'Singapore',
  bangkok: 'Bangkok',
  'hong kong': 'Hong Kong',
  tokyo: 'Tokyo',
  kyoto: 'Kyoto',
  osaka: 'Osaka',
  seoul: 'Seoul',
  london: 'London',
  paris: 'Paris',
  rome: 'Rome',
  barcelona: 'Barcelona',
  madrid: 'Madrid',
  lisbon: 'Lisbon',
  amsterdam: 'Amsterdam',
  berlin: 'Berlin',
  prague: 'Prague',
  vienna: 'Vienna',
  zurich: 'Zurich',
  'new york': 'New York City',
  'new york city': 'New York City',
  'san francisco': 'San Francisco',
  'los angeles': 'Los Angeles',
  'las vegas': 'Las Vegas',
  chicago: 'Chicago',
  'washington dc': 'Washington, D.C.',
  toronto: 'Toronto',
  vancouver: 'Vancouver',
  sydney: 'Sydney',
  melbourne: 'Melbourne',
  auckland: 'Auckland',
  'cape town': 'Cape Town',
  cairo: 'Cairo',
  istanbul: 'Istanbul',
  santorini: 'Santorini',
  athens: 'Athens',
  florence: 'Florence',
  venice: 'Venice',
  milan: 'Milan',
  kathmandu: 'Kathmandu',
  'colombo': 'Colombo',
  'male': 'Malé',
  'maldives': 'Maldives',
  'phuket': 'Phuket',
  'krabi': 'Krabi',
  'chiang mai': 'Chiang Mai',
  'hanoi': 'Hanoi',
  'ho chi minh': 'Ho Chi Minh City',
  'saigon': 'Ho Chi Minh City',
  'kuala lumpur': 'Kuala Lumpur',
  'jakarta': 'Jakarta',
};

const CACHE_PREFIX = 'tm_dest_img_';
const SUMMARY_ENDPOINT = 'https://en.wikipedia.org/api/rest_v1/page/summary/';
const SEARCH_ENDPOINT = 'https://en.wikipedia.org/w/api.php';

/** Strip punctuation, keep letters/numbers/spaces; collapse whitespace. */
function cleanDestination(destination: string): string {
  return (destination || '')
    .split(',')[0] // "Belagavi, Karnataka" -> "Belagavi"
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function keyFor(destination: string): string {
  return cleanDestination(destination).toLowerCase();
}

/** Bump tiny thumbnails to ~800px and drop tracking query params. */
function upgradeThumb(src: string): string {
  if (src.startsWith('data:')) return src; // already a self-contained image
  let s = src.split('?')[0];
  s = s.replace(/\/\d+px-/, '/800px-');
  return s;
}

function readCache(key: string): string | null {
  if (!key || typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(CACHE_PREFIX + key);
  } catch {
    return null;
  }
}

function writeCache(key: string, url: string): void {
  if (!key || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CACHE_PREFIX + key, url);
  } catch {
    /* storage full / unavailable — non-fatal */
  }
}

async function fetchSummaryImage(title: string): Promise<string | null> {
  try {
    const res = await fetch(SUMMARY_ENDPOINT + encodeURIComponent(title), {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      thumbnail?: { source?: string };
      originalimage?: { source?: string };
    };
    const src = data.thumbnail?.source || data.originalimage?.source;
    return src ? upgradeThumb(src) : null;
  } catch {
    return null;
  }
}

async function searchImage(query: string): Promise<string | null> {
  try {
    const params = new URLSearchParams({
      action: 'query',
      generator: 'search',
      gsrsearch: `${query} tourism`,
      gsrlimit: '1',
      prop: 'pageimages',
      piprop: 'thumbnail',
      pithumbsize: '800',
      format: 'json',
      origin: '*',
    });
    const res = await fetch(`${SEARCH_ENDPOINT}?${params.toString()}`);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      query?: { pages?: Record<string, { thumbnail?: { source?: string } }> };
    };
    const pages = data.query?.pages || {};
    const first = Object.values(pages)[0];
    const src = first?.thumbnail?.source;
    return src ? upgradeThumb(src) : null;
  } catch {
    return null;
  }
}

/**
 * Resolve a real, destination-specific photo URL for ``destination``.
 * Returns ``null`` when no real place photo can be found (caller uses a gradient).
 */
export async function resolveDestinationImage(destination: string): Promise<string | null> {
  const key = keyFor(destination);
  if (!key) return null;

  const cached = readCache(key);
  if (cached) return cached;

  const clean = cleanDestination(destination);
  const title = CURATED_TITLES[key] || clean;

  let url = await fetchSummaryImage(title);
  if (!url) url = await searchImage(clean);
  if (url) writeCache(key, url);
  return url;
}

/**
 * React hook: resolve + cache the destination photo. Returns a real image URL,
 * or ``null`` while loading / when nothing is found.
 */
export function useDestinationImage(destination: string): string | null {
  const key = keyFor(destination);
  const [src, setSrc] = useState<string | null>(() => readCache(key));

  useEffect(() => {
    let active = true;
    const cached = readCache(key);
    if (cached) {
      setSrc(cached);
      return () => {
        active = false;
      };
    }
    setSrc(null);
    resolveDestinationImage(destination).then((url) => {
      if (active) setSrc(url);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination, key]);

  return src;
}