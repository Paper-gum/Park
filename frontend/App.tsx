import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HeaderNav, MobileBottomNav } from './components/HeaderNav';
import type { AppPage } from './components/HeaderNav';
import { ParkingMap } from './components/ParkingMap';
import { ParkingMemo } from './components/ParkingMemo';
import { PwaBanners } from './components/PwaBanners';
import type { PlannerPrefill, UrlPlanParams } from './components/CongestionPlanner';
import { koreaDate, koreaHour } from './domain/calendar';
import { matchVenue, type VenueInfo } from './domain/constants';
import { summarizeShortTermTrend } from './domain/congestion';
import { useLiveParking } from './hooks/useLiveParking';
import { useParkDatasets } from './hooks/useParkDatasets';
import type { MemoPrefill } from './hooks/useParkingMemo';
import { usePwaInstall } from './hooks/usePwaInstall';
import { useWeatherForecast } from './hooks/useWeatherForecast';

// Lazy-load the Recharts-powered planner so initial Map view loads fast on mobile
const CongestionPlanner = lazy(() => import('./components/CongestionPlanner'));

function parseInitialUrlState(): { initialPage: AppPage; urlPlan: UrlPlanParams | null } {
  if (typeof window === 'undefined') return { initialPage: 'map', urlPlan: null };
  const params = new URLSearchParams(window.location.search);
  const tab = params.get('tab');
  const eventId = params.get('event') ?? undefined;
  const dateParam = params.get('date') ?? undefined;
  const date = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : undefined;
  const startParam = params.get('start') ?? undefined;
  const start = startParam && /^\d{2}:\d{2}$/.test(startParam) ? startParam : undefined;
  const endParam = params.get('end') ?? undefined;
  const end = endParam && /^\d{2}:\d{2}$/.test(endParam) ? endParam : undefined;
  const weatherParam = params.get('weather');
  const weatherMode =
    weatherParam === 'auto' || weatherParam === 'dry' || weatherParam === 'rain' ? weatherParam : undefined;
  const venue = params.get('venue') ?? undefined;
  const hasEventParam = params.get('hasEvent');
  const hasEvent = hasEventParam === '0' || hasEventParam === 'false' ? false : hasEventParam === '1' ? true : undefined;

  const hasPlanParams = Boolean(eventId || date || start || end || weatherMode || venue || hasEvent !== undefined);
  const initialPage: AppPage =
    tab === 'memo' ? 'memo' : tab === 'planner' || hasPlanParams ? 'planner' : 'map';

  return {
    initialPage,
    urlPlan: hasPlanParams ? { eventId, date, start, end, weatherMode, venue, hasEvent } : null,
  };
}

export default function App() {
  const [{ initialPage, urlPlan }] = useState(parseInitialUrlState);
  const [page, setPage] = useState<AppPage>(initialPage);
  const [selectedZoneId, setSelectedZoneId] = useState('P5');
  const [plannerPrefill, setPlannerPrefill] = useState<PlannerPrefill | null>(null);
  const [memoPrefill, setMemoPrefill] = useState<MemoPrefill | null>(null);

  const live = useLiveParking();
  const forecastWeather = useWeatherForecast();
  const datasets = useParkDatasets();
  const pwa = usePwaInstall();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);

  const shortTermTrend = useMemo(() => {
    if (!datasets.model) return null;
    const today = koreaDate();
    const todayEvents = datasets.upcomingEvents.filter(event => today >= event.startDate && today <= event.endDate);
    const venues = new Set<VenueInfo>();
    for (const event of todayEvents) {
      const matched = matchVenue(event.venue);
      if (matched) venues.add(matched);
    }
    const audience = [...venues].reduce((sum, item) => sum + item.typicalAudience, 0);
    const chart = datasets.model.predictDay({
      date: today,
      hasEvent: todayEvents.length > 0,
      startMinute: 19 * 60,
      endMinute: 21 * 60 + 30,
      audience: audience > 0 ? audience : null,
      weatherMode: 'auto',
      weatherByKey: forecastWeather.weather,
    });
    return summarizeShortTermTrend(chart, koreaHour());
  }, [datasets.model, datasets.upcomingEvents, forecastWeather.weather]);

  function openPlannerForVenue(venueName: string, hasEvent = true) {
    setPlannerPrefill({ venueName, hasEvent, token: Date.now() });
    setPage('planner');
  }

  function openMapForZone(zoneId: string) {
    setSelectedZoneId(zoneId);
    setPage('map');
  }

  function openMemoWithPlan(plan: Omit<MemoPrefill, 'token'>) {
    setMemoPrefill({ ...plan, token: Date.now() });
    setPage('memo');
  }

  return (
    <ErrorBoundary>
      <div className="site-shell">
        <HeaderNav page={page} onChangePage={setPage} live={live} pwa={pwa} />
        <PwaBanners pwa={pwa} />

        <main className="content">
          {page === 'map' ? (
            <>
              <div className="page-heading">
                <div>
                  <h1>올림픽공원 주차 지도</h1>
                  <p className="page-sub">목적지를 고르거나 P1A~P11·소마·그린존 구역을 눌러 가까운 출입문과 분산 경로를 확인하세요.</p>
                </div>
              </div>
              <ParkingMap
                live={live}
                shortTermTrend={shortTermTrend}
                selectedZoneId={selectedZoneId}
                onSelectZone={setSelectedZoneId}
                onOpenPlanner={openPlannerForVenue}
              />
            </>
          ) : page === 'memo' ? (
            <ParkingMemo prefill={memoPrefill} />
          ) : (
            <Suspense fallback={<div className="panel empty-chart">혼잡도 예측 화면을 불러오는 중...</div>}>
              <CongestionPlanner
                datasets={datasets}
                forecastWeather={forecastWeather}
                live={live}
                prefill={plannerPrefill}
                initialUrlPlan={urlPlan}
                onOpenMapZone={openMapForZone}
                onOpenMemoWithPlan={openMemoWithPlan}
              />
            </Suspense>
          )}
        </main>

        <MobileBottomNav page={page} onChangePage={setPage} />
      </div>
    </ErrorBoundary>
  );
}
