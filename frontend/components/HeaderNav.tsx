import { CalendarClock, Map, SquareParking, Ticket } from 'lucide-react';
import { formatNumber } from '../domain/calendar';
import { CAPACITY } from '../domain/constants';
import { classifyCongestion, remainingSpots } from '../domain/congestion';
import type { LiveParkingState } from '../hooks/useLiveParking';

export type AppPage = 'map' | 'planner' | 'memo';

interface HeaderNavProps {
  readonly page: AppPage;
  readonly onChangePage: (page: AppPage) => void;
  readonly live: LiveParkingState;
}

const NAV_ITEMS: readonly { id: AppPage; label: string; Icon: typeof Map }[] = [
  { id: 'map', label: '주차 지도', Icon: Map },
  { id: 'planner', label: '혼잡도 예측', Icon: CalendarClock },
  { id: 'memo', label: '내 주차', Icon: Ticket },
];

export function HeaderNav({ page, onChangePage, live }: HeaderNavProps) {
  const liveAvailable = live.reading ? remainingSpots(live.reading.cars, CAPACITY.liveThreeGates) : null;
  const liveBadge = live.reading ? classifyCongestion(live.reading.cars, CAPACITY.liveThreeGates) : null;

  return (
    <header className="site-header">
      <div className="header-inner">
        <button type="button" className="brand" onClick={() => onChangePage('map')}>
          <span className="brand-mark" aria-hidden="true"><SquareParking size={20} /></span>
          <span>올팍 주차플랜</span>
        </button>

        {liveBadge && liveAvailable !== null && (
          <button
            type="button"
            className={`mobile-live-pill ${liveBadge.tone}`}
            onClick={() => onChangePage('map')}
          >
            <i aria-hidden="true" />
            <span>{liveBadge.label} · {formatNumber(liveAvailable)}자리</span>
          </button>
        )}

        <nav className="desktop-nav" aria-label="메인 메뉴">
          {NAV_ITEMS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={page === id ? 'page' : undefined}
              onClick={() => onChangePage(id)}
            >
              <Icon size={15} aria-hidden="true" /> {label}
            </button>
          ))}
        </nav>
      </div>
    </header>
  );
}

export function MobileBottomNav({
  page,
  onChangePage,
}: {
  readonly page: AppPage;
  readonly onChangePage: (page: AppPage) => void;
}) {
  return (
    <nav className="mobile-bottom-nav" aria-label="모바일 하단 메뉴">
      {NAV_ITEMS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          aria-current={page === id ? 'page' : undefined}
          onClick={() => onChangePage(id)}
        >
          <Icon size={20} aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
