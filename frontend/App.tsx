import { lazy, Suspense, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HeaderNav, MobileBottomNav } from './components/HeaderNav';
import type { AppPage } from './components/HeaderNav';
import { ParkingMap } from './components/ParkingMap';
import { ParkingMemo } from './components/ParkingMemo';
import type { PlannerPrefill } from './components/CongestionPlanner';
import { useLiveParking } from './hooks/useLiveParking';
import { useParkDatasets } from './hooks/useParkDatasets';
import { useWeatherForecast } from './hooks/useWeatherForecast';

// Lazy-load the Recharts-powered planner so initial Map view loads fast on mobile
const CongestionPlanner = lazy(() => import('./components/CongestionPlanner'));

export default function App() {
  const [page, setPage] = useState<AppPage>('map');
  const [selectedZoneId, setSelectedZoneId] = useState('P5');
  const [plannerPrefill, setPlannerPrefill] = useState<PlannerPrefill | null>(null);

  const live = useLiveParking();
  const forecastWeather = useWeatherForecast();
  const datasets = useParkDatasets();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);

  function openPlannerForVenue(venueName: string) {
    setPlannerPrefill({ venueName, token: Date.now() });
    setPage('planner');
  }

  function openMapForZone(zoneId: string) {
    setSelectedZoneId(zoneId);
    setPage('map');
  }

  return (
    <ErrorBoundary>
      <div className="site-shell">
        <HeaderNav page={page} onChangePage={setPage} live={live} />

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
                selectedZoneId={selectedZoneId}
                onSelectZone={setSelectedZoneId}
                onOpenPlanner={openPlannerForVenue}
              />
            </>
          ) : page === 'memo' ? (
            <ParkingMemo />
          ) : (
            <Suspense fallback={<div className="panel empty-chart">혼잡도 예측 화면을 불러오는 중...</div>}>
              <CongestionPlanner
                datasets={datasets}
                forecastWeather={forecastWeather}
                prefill={plannerPrefill}
                onOpenMapZone={openMapForZone}
              />
            </Suspense>
          )}
        </main>

        <MobileBottomNav page={page} onChangePage={setPage} />
      </div>
    </ErrorBoundary>
  );
}
