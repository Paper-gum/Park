import { useEffect, useState } from 'react';
import { parkApi } from '../services/apiClient';
import type { LiveParkingReading } from '../services/apiClient';

export interface LiveParkingState {
  readonly reading: LiveParkingReading | null;
  readonly status: 'loading' | 'live' | 'error';
}

const POLL_INTERVAL_MS = 20_000;

export function useLiveParking(): LiveParkingState {
  const [reading, setReading] = useState<LiveParkingReading | null>(null);
  const [status, setStatus] = useState<'loading' | 'live' | 'error'>('loading');

  useEffect(() => {
    const lifecycle = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function refresh() {
      try {
        const next = await parkApi.fetchLiveParking(lifecycle.signal);
        if (lifecycle.signal.aborted) return;
        setReading(next);
        setStatus('live');
      } catch {
        if (!lifecycle.signal.aborted) setStatus('error');
      } finally {
        if (!lifecycle.signal.aborted) timer = setTimeout(refresh, POLL_INTERVAL_MS);
      }
    }

    refresh();
    return () => {
      lifecycle.abort();
      clearTimeout(timer);
    };
  }, []);

  return { reading, status };
}
