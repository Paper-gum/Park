import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HeaderNav, MobileBottomNav } from './components/HeaderNav';
import type { AppPage } from './components/HeaderNav';
import { ParkingMap } from './components/ParkingMap';
import { ParkingMemo } from './components/ParkingMemo';
import { PwaBanners } from './components/PwaBanners';
import { QuickDecisionCard } from './components/QuickDecisionCard';
import type { PlannerPrefill, UrlPlanParams } from './components/CongestionPlanner';
import { koreaDate, koreaHour } from './domain/calendar';
import { matchVenue, SOURCES, type VenueInfo } from './domain/constants';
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
    tab === 'memo'
      ? 'memo'
      : tab === 'map'
        ? 'map'
        : tab === 'planner' || hasPlanParams
          ? 'planner'
          : 'map';

  return {
    initialPage,
    urlPlan: initialPage === 'planner' && hasPlanParams ? { eventId, date, start, end, weatherMode, venue, hasEvent } : null,
  };
}

function parsePageFromLocation(): AppPage {
  if (typeof window === 'undefined') return 'map';
  const params = new URLSearchParams(window.location.search);
  const tab = params.get('tab');
  if (tab === 'memo') return 'memo';
  if (tab === 'map') return 'map';
  if (tab === 'planner') return 'planner';
  const hasPlanParams = Boolean(
    params.get('event') ||
      params.get('date') ||
      params.get('start') ||
      params.get('end') ||
      params.get('weather') ||
      params.get('venue') ||
      params.get('hasEvent'),
  );
  return hasPlanParams ? 'planner' : 'map';
}

function buildUrlForPage(nextPage: AppPage): string {
  const pathname = window.location.pathname;
  return nextPage === 'map' ? pathname : `${pathname}?tab=${nextPage}`;
}

export default function App() {
  const [{ initialPage, urlPlan }] = useState(parseInitialUrlState);
  const [page, setPage] = useState<AppPage>(initialPage);
  const pageRef = useRef<AppPage>(initialPage);
  pageRef.current = page;
  const [selectedZoneId, setSelectedZoneId] = useState('P5');
  const [plannerPrefill, setPlannerPrefill] = useState<PlannerPrefill | null>(null);
  const [memoPrefill, setMemoPrefill] = useState<MemoPrefill | null>(null);

  const live = useLiveParking();
  const forecastWeather = useWeatherForecast();
  const datasets = useParkDatasets();
  const pwa = usePwaInstall();

  const navigateToPage = useCallback((nextPage: AppPage) => {
    const prevPage = pageRef.current;
    if (prevPage === nextPage) {
      window.scrollTo(0, 0);
      return;
    }
    if (typeof window !== 'undefined') {
      window.history.pushState(
        { page: nextPage, prevPage },
        '',
        buildUrlForPage(nextPage),
      );
    }
    pageRef.current = nextPage;
    setPage(nextPage);
  }, []);

  const goHome = useCallback(() => {
    if (typeof window !== 'undefined' && window.history.state?.prevPage === 'map') {
      window.history.back();
      return;
    }
    navigateToPage('map');
  }, [navigateToPage]);

  // Seed browser history on mount and sync with hardware/browser Back & Forward buttons
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const currentState = window.history.state as { page?: AppPage; seededFromDeepLink?: boolean } | null;

    if (initialPage !== 'map' && !currentState?.seededFromDeepLink) {
      const fullCurrentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      window.history.replaceState({ page: 'map' }, '', window.location.pathname);
      window.history.pushState(
        { page: initialPage, prevPage: 'map', seededFromDeepLink: true },
        '',
        fullCurrentUrl,
      );
    } else if (!currentState?.page) {
      window.history.replaceState(
        { ...currentState, page: initialPage },
        '',
        `${window.location.pathname}${window.location.search}${window.location.hash}`,
      );
    }

    function handlePopState(event: PopStateEvent) {
      const statePage = (event.state as { page?: unknown } | null)?.page;
      const resolvedPage: AppPage =
        statePage === 'map' || statePage === 'planner' || statePage === 'memo'
          ? statePage
          : parsePageFromLocation();
      setPage(resolvedPage);
    }

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [initialPage]);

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
    navigateToPage('planner');
  }

  function openPlannerDetail(params: { venueName: string; hasEvent: boolean; eventId?: string; date?: string }) {
    setPlannerPrefill({ ...params, token: Date.now() });
    navigateToPage('planner');
  }

  function openMapForZone(zoneId: string) {
    setSelectedZoneId(zoneId);
    goHome();
  }

  function openMemoWithPlan(plan: Omit<MemoPrefill, 'token'>) {
    setMemoPrefill({ ...plan, token: Date.now() });
    navigateToPage('memo');
  }

  return (
    <ErrorBoundary>
      <div className="site-shell">
        <HeaderNav
          page={page}
          onChangePage={next => (next === 'map' ? goHome() : navigateToPage(next))}
          live={live}
          pwa={pwa}
        />
        <PwaBanners pwa={pwa} />

        <main className="content">
          {page === 'map' ? (
            <>
              <div className="page-heading">
                <div>
                  <h1>올림픽공원 주차 길잡이 &amp; 구역 지도</h1>
                  <p className="page-sub">공연 전 도착 시간을 바꾸거나 환승을 고르면 혼잡과 주차비 차이가 바로 보입니다.</p>
                </div>
              </div>
              <QuickDecisionCard
                live={live}
                shortTermTrend={shortTermTrend}
                datasets={datasets}
                forecastWeather={forecastWeather}
                selectedZoneId={selectedZoneId}
                onSelectZone={setSelectedZoneId}
                onOpenPlannerDetail={openPlannerDetail}
                onOpenFeeCalculator={() => navigateToPage('memo')}
              />
              <ParkingMap
                selectedZoneId={selectedZoneId}
                onSelectZone={setSelectedZoneId}
                onOpenPlanner={openPlannerForVenue}
              />
            </>
          ) : page === 'memo' ? (
            <ParkingMemo prefill={memoPrefill} onBackHome={goHome} />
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
                onBackHome={goHome}
              />
            </Suspense>
          )}
        </main>

        <footer className="site-footer" aria-label="프로젝트 및 데이터 출처 안내">
          <div className="footer-inner">
            <div className="footer-about">
              <strong>올팍 주차플랜 · 2026 한국체육산업개발(주) 공공데이터 활용 경진대회 출품작</strong>
              <p>
                공연 보러 갈 때마다 북2문·남2문 주차장을 돌며 겪은 불편함에서 출발해, 공공데이터포털 개방 데이터(7,803건)와 실시간 주차 현황을 직접 정제·연결해 만든 비공식 주차 안내 웹앱입니다.
              </p>
            </div>
            <div className="footer-links">
              <a href={SOURCES.competition} target="_blank" rel="noreferrer">공모전 공고</a>
              <a href={SOURCES.history} target="_blank" rel="noreferrer">공공데이터포털 원천 데이터</a>
              <a href={SOURCES.parking} target="_blank" rel="noreferrer">공식 주차·요금 안내</a>
              <a href="https://github.com/Paper-gum/Park" target="_blank" rel="noreferrer">GitHub 저장소</a>
            </div>
          </div>
        </footer>

        <MobileBottomNav
          page={page}
          onChangePage={next => (next === 'map' ? goHome() : navigateToPage(next))}
        />
      </div>
    </ErrorBoundary>
  );
}
