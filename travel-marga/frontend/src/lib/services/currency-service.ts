/**
 * Currency / FX service adapter for Travel Marga.
 *
 * Resilience pattern:
 *   - If NEXT_PUBLIC_EXCHANGE_RATE_API_KEY is present -> calls live ExchangeRate-API.
 *   - If the key is missing/empty, or the live call fails -> falls back to hardcoded
 *     static rates without throwing or breaking the UI.
 */

const FALLBACK_RATES: Record<string, number> = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  INR: 86.5,
  JPY: 154.2,
  THB: 34.8,
  AUD: 1.55,
  CAD: 1.41,
  SGD: 1.35,
  AED: 3.67,
};

const EXCHANGERATE_BASE = 'https://v6.exchangerate-api.com/v6';

let ratesCache: Record<string, number> | null = null;
let cacheTs = 0;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

async function fetchRatesLive(baseCurrency: string): Promise<Record<string, number>> {
  const apiKey = process.env.NEXT_PUBLIC_EXCHANGE_RATE_API_KEY;
  if (!apiKey) return FALLBACK_RATES;

  const now = Date.now();
  if (ratesCache && now - cacheTs < CACHE_TTL_MS) {
    return ratesCache;
  }

  const res = await fetch(
    `${EXCHANGERATE_BASE}/${encodeURIComponent(apiKey)}/latest/${encodeURIComponent(baseCurrency)}`,
  );
  if (!res.ok) throw new Error(`FX request failed: ${res.status}`);
  const data = await res.json();
  const rates = data.conversion_rates ?? FALLBACK_RATES;
  ratesCache = rates;
  cacheTs = now;
  return rates;
}

/**
 * Get exchange rates for a base currency. Falls back to static rates when no key.
 */
export async function getExchangeRates(baseCurrency: string = 'USD'): Promise<Record<string, number>> {
  const apiKey = process.env.NEXT_PUBLIC_EXCHANGE_RATE_API_KEY;
  if (!apiKey) {
    return FALLBACK_RATES;
  }

  try {
    return await fetchRatesLive(baseCurrency);
  } catch (error) {
    console.warn('FX API failed, using fallback rates:', error);
    return FALLBACK_RATES;
  }
}

/**
 * Convert an amount from one currency to another.
 * Falls back to static rates when no API key is configured.
 */
export async function convertCurrency(
  amount: number,
  from: string,
  to: string,
): Promise<number> {
  const rates = await getExchangeRates('USD');
  const fromRate = rates[from] ?? 1;
  const toRate = rates[to] ?? 1;
  return Number(((amount / fromRate) * toRate).toFixed(2));
}
