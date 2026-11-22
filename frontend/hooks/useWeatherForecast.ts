import { useEffect, useState } from 'react';
import { parkApi } from '../services/apiClient';
import type { HourlyWeather } from '../services/apiClient';

export interface WeatherForecastState {
  readonly weather: ReadonlyMap<string, HourlyWeather> | null;
  readonly status: 'loading' | 'ready' | 'error';
}

export function useWeatherForecast(): WeatherForecastState {
  const [weather, setWeather] = useState<Map<string, HourlyWeather> | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const lifecycle = new AbortController();
    parkApi
      .fetchWeatherForecast(lifecycle.signal)
      .then(data => {
        if (lifecycle.signal.aborted) return;
        setWeather(data);
        setStatus('ready');
      })
      .catch(() => {
        if (!lifecycle.signal.aborted) setStatus('error');
      });
    return () => lifecycle.abort();
  }, []);

  return { weather, status };
}
