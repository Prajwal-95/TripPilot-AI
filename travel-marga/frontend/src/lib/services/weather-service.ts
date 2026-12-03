/**
 * Weather service adapter for Travel Marga.
 *
 * Resilience pattern:
 *   - If NEXT_PUBLIC_WEATHER_API_KEY is present -> calls the live WeatherAPI service.
 *   - If the key is missing/empty, or the live call fails -> falls back to mock data
 *     from src/lib/mock-data.ts without throwing or breaking the UI.
 */
import type { MicroWeatherHour } from '@/types/trip-extensions';
import { MOCK_MICRO_WEATHER } from '@/lib/mock-data';

const WEATHERAPI_BASE = 'https://api.weatherapi.com/v1/forecast.json';

/**
 * Fetch hourly micro-weather for a destination and date.
 * Falls back to MOCK_MICRO_WEATHER[date] when no API key is configured or the live
 * request fails.
 */
export async function fetchLiveMicroWeather(
  destination: string,
  date: string,
): Promise<MicroWeatherHour[]> {
  const apiKey = process.env.NEXT_PUBLIC_WEATHER_API_KEY;
  const provider = process.env.NEXT_PUBLIC_WEATHER_API_PROVIDER ?? 'weatherapi';

  if (!apiKey) {
    return MOCK_MICRO_WEATHER[date] ?? [];
  }

  try {
    if (provider === 'weatherapi') {
      const res = await fetch(
        `${WEATHERAPI_BASE}?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(destination)}&days=1&aqi=no&alerts=no`,
      );
      if (!res.ok) throw new Error(`WeatherAPI request failed: ${res.status}`);
      const data = await res.json();
      return data.forecast.forecastday[0].hour.map((h: any) => ({
        hour: h.time.split(' ')[1],
        tempC: Math.round(h.temp_c),
        condition: h.condition.text,
        icon: h.condition.icon,
        rainChancePercent: h.chance_of_rain ?? 0,
        uvIndex: h.uv ?? 0,
        isGoldenHour: h.time.includes('06:00') || h.time.includes('18:00'),
      }));
    }

    // OpenWeatherMap fallback (not fully wired; falls through to mock)
    return MOCK_MICRO_WEATHER[date] ?? [];
  } catch (error) {
    console.warn('Live weather failed, using offline fallback:', error);
    return MOCK_MICRO_WEATHER[date] ?? [];
  }
}
