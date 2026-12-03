export type ActivityCategory = 'sightseeing' | 'food' | 'transport' | 'nature' | 'culture' | 'stay' | string;

export interface CategoryStyle {
  label: string;
  emoji: string;
  badgeClass: string;
  hex: string;
  softHex: string;
}

export const CATEGORY_STYLES: Record<string, CategoryStyle> = {
  sightseeing: {
    label: 'Sightseeing',
    emoji: '📸',
    badgeClass: 'bg-forest-50 text-forest-700 border-forest-100',
    hex: '#0F766E',
    softHex: '#E7F4F1',
  },
  food: {
    label: 'Food',
    emoji: '🍽',
    badgeClass: 'bg-terracotta-50 text-terracotta-700 border-terracotta-200',
    hex: '#C85A32',
    softHex: '#FCF0EA',
  },
  transport: {
    label: 'Transport',
    emoji: '🚌',
    badgeClass: 'bg-sand-100 text-ink-700 border-sand-200',
    hex: '#857B70',
    softHex: '#F4EFE7',
  },
  nature: {
    label: 'Nature',
    emoji: '🌿',
    badgeClass: 'bg-forest-50 text-forest-700 border-forest-100',
    hex: '#14B8A6',
    softHex: '#E7F4F1',
  },
  culture: {
    label: 'Culture',
    emoji: '🏛',
    badgeClass: 'bg-terracotta-50 text-terracotta-700 border-terracotta-100',
    hex: '#E06D44',
    softHex: '#FCF0EA',
  },
  stay: {
    label: 'Stay',
    emoji: '🏨',
    badgeClass: 'bg-sand-100 text-ink-700 border-sand-200',
    hex: '#6B6258',
    softHex: '#F4EFE7',
  },
};

export function getCategoryStyle(category: string): CategoryStyle {
  return CATEGORY_STYLES[category] ?? {
    label: category.charAt(0).toUpperCase() + category.slice(1),
    emoji: '📍',
    badgeClass: 'bg-sand-100 text-ink-700 border-sand-200',
    hex: '#857B70',
    softHex: '#F4EFE7',
  };
}

export function formatTime12h(isoOrHhmm: string): string {
  let hhmm = isoOrHhmm;
  if (isoOrHhmm.length > 5) {
    const d = new Date(isoOrHhmm);
    if (!isNaN(d.getTime())) {
      hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
  }
  const [hStr, mStr] = hhmm.split(':');
  const h = parseInt(hStr ?? '0', 10);
  const m = parseInt(mStr ?? '0', 10);
  if (isNaN(h) || h < 0 || h > 23) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatDuration(min: number): string {
  if (!min || min <= 0) return '';
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatINR(minor: number, currency = 'INR'): string {
  const major = minor / 100;
  if (currency !== 'INR') return `${currency} ${major.toLocaleString()}`;
  return `₹${major.toLocaleString('en-IN', { maximumFractionDigits: major % 1 === 0 ? 0 : 2 })}`;
}

export function formatShortDate(iso: string): string {
  const d = new Date(`${iso.length <= 10 ? `${iso}T00:00:00` : iso}`);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatDayDate(iso: string): string {
  const d = new Date(`${iso.length <= 10 ? `${iso}T00:00:00` : iso}`);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}