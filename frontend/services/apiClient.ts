import { API_ENDPOINTS, dataFileUrl } from '../domain/constants';
import type { TransferParkingDataset } from '../domain/transferParking';
import type { HistoryRow } from './parkingModel';

export interface OfficialEvent {
  readonly id: string;
  readonly title: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly venue: string;
}

export interface HistoryDataset {
  readonly fetchedAt: string;
  readonly total: number;
  readonly rows: HistoryRow[];
}

export interface EventScheduleDataset {
  readonly fetchedAt: string;
  readonly events: OfficialEvent[];
}

export interface LiveParkingReading {
  readonly cars: number;
  readonly checkedAt: number;
}

export interface HourlyWeather {
  readonly temperature: number | null;
  readonly rain: number | null;
}

async function fetchJson<T>(url: string, signal?: AbortSignal, timeoutMs?: number): Promise<T> {
  const combinedSignal =
    signal && timeoutMs
      ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
      : timeoutMs
        ? AbortSignal.timeout(timeoutMs)
        : signal;
  const response = await fetch(url, { cache: 'no-store', signal: combinedSignal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json() as Promise<T>;
}

export const parkApi = Object.freeze({
  async fetchLiveParking(signal?: AbortSignal): Promise<LiveParkingReading> {
    let payload: unknown;
    try {
      // Prefer same-origin Vercel serverless proxy (20s Edge cache) to protect upstream quota
      payload = await fetchJson<unknown>('/api/live-parking', signal, 8_000);
    } catch (error) {
      if (signal?.aborted) throw error;
      // Fallback for local vite dev/preview where /api/* serverless routes are absent
      payload = await fetchJson<unknown>(API_ENDPOINTS.liveParking, signal, 8_000);
    }
    const raw = Array.isArray(payload) ? (payload[0] as { parking_sum?: unknown })?.parking_sum : undefined;
    const isValidRaw =
      typeof raw === 'number' || (typeof raw === 'string' && /^\d+$/.test(raw.trim()));
    const numeric = Number(raw);
    if (!isValidRaw || !Number.isSafeInteger(numeric) || numeric < 0) {
      throw new Error('Invalid live parking count');
    }
    return { cars: numeric, checkedAt: Date.now() };
  },

  async fetchWeatherForecast(signal?: AbortSignal): Promise<Map<string, HourlyWeather>> {
    const payload = await fetchJson<{
      hourly?: { time?: string[]; temperature_2m?: number[]; precipitation?: number[] };
    }>(API_ENDPOINTS.weatherForecast, signal, 8_000);
    const hourly = payload?.hourly;
    if (!Array.isArray(hourly?.time)) throw new Error('Invalid weather forecast');

    const map = new Map<string, HourlyWeather>();
    for (let i = 0; i < hourly.time.length; i++) {
      const time = hourly.time[i];
      const temp = hourly.temperature_2m?.[i];
      const rain = hourly.precipitation?.[i];
      if (Number.isFinite(temp) || Number.isFinite(rain)) {
        map.set(time, {
          temperature: Number.isFinite(temp) ? temp! : null,
          rain: Number.isFinite(rain) ? rain! : null,
        });
      }
    }
    return map;
  },

  async fetchHistoryDataset(signal?: AbortSignal): Promise<HistoryDataset> {
    const data = await fetchJson<HistoryDataset>(dataFileUrl('parking-history.json'), signal);
    if (!Array.isArray(data?.rows) || !data.rows.length) throw new Error('No history rows');
    return data;
  },

  async fetchEventSchedule(signal?: AbortSignal): Promise<EventScheduleDataset> {
    const data = await fetchJson<EventScheduleDataset>(dataFileUrl('events.json'), signal);
    if (!Array.isArray(data?.events)) throw new Error('No event rows');
    return data;
  },

  async fetchTransferParking(signal?: AbortSignal): Promise<TransferParkingDataset> {
    const data = await fetchJson<TransferParkingDataset>(dataFileUrl('transfer-parking.json'), signal);
    if (!Array.isArray(data?.lots) || !data.lots.length) throw new Error('No transfer parking rows');
    return data;
  },
});
