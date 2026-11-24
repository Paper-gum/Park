import React from 'react';
import { ArrowRight, ArrowUpRight, Compass, Info, MapPin, Navigation, TrainFront } from 'lucide-react';
import { formatClock, formatNumber } from '../domain/calendar';
import {
  CAPACITY,
  findParkingZone,
  GATES,
  kakaoMapSearchUrl,
  MAP_QUICK_DESTINATIONS,
  naverMapSearchUrl,
  PARKING_ZONES,
  SOURCES,
} from '../domain/constants';
import { classifyCongestion, remainingSpots, type ShortTermTrend } from '../domain/congestion';
import type { LiveParkingState } from '../hooks/useLiveParking';

const LANDMARKS = Object.freeze([
  { name: '몽촌토성', x: 31, y: 41, type: 'terrain' },
  { name: '몽촌해자', x: 20, y: 65, type: 'water' },
  { name: '88호수', x: 47, y: 25, type: 'water' },
  { name: '올림픽수영장', x: 58, y: 31, type: 'venue' },
  { name: 'KSPO DOME', x: 71, y: 27, type: 'venue' },
  { name: '올림픽홀', x: 82, y: 66, type: 'venue' },
  { name: '우리금융아트홀', x: 59, y: 64, type: 'secondary' },
  { name: '소마미술관', x: 33, y: 76, type: 'venue' },
  { name: '세계평화의문', x: 12, y: 58, type: 'secondary' },
]);

interface ParkingMapProps {
  readonly live: LiveParkingState;
  readonly shortTermTrend: ShortTermTrend | null;
  readonly selectedZoneId: string;
  readonly onSelectZone: (zoneId: string) => void;
  readonly onOpenPlanner: (venueName: string, hasEvent: boolean) => void;
}

export function ParkingMap({ live, shortTermTrend, selectedZoneId, onSelectZone, onOpenPlanner }: ParkingMapProps) {
  const activeZone = findParkingZone(selectedZoneId);
  const activeGate = GATES[activeZone.gateIndex];
  const available = live.reading ? remainingSpots(live.reading.cars, CAPACITY.liveThreeGates) : null;
  const badge = live.reading ? classifyCongestion(live.reading.cars, CAPACITY.liveThreeGates) : null;

  return (
    <div className="map-page">
      <section className="hero-live-card" aria-label="실시간 주차 현황 요약">
        <div className="hero-live-spot">
          <span className="hero-spot-label">지금 남은 자리 (동2·남2·북2문)</span>
          <div className="hero-spot-value">
            <strong>{available === null ? '—' : formatNumber(available)}</strong>
            {available !== null && <em>자리</em>}
            {badge && <span className={`congestion-badge ${badge.tone}`}>{badge.label}</span>}
          </div>
          <div className="hero-live-top">
            <span className={`status ${live.status}`}>
              <i />
              {live.status === 'live' ? '실시간 연동' : live.status === 'loading' ? '현황 확인 중' : '연결 지연'}
            </span>
            {live.reading && (
              <time dateTime={new Date(live.reading.checkedAt).toISOString()}>
                {formatClock(live.reading.checkedAt)} 기준{live.status === 'error' ? ' (마지막 확인)' : ''}
              </time>
            )}
          </div>
        </div>

        <div className="hero-live-right">
          <p className="hero-live-headline-text">{badge ? badge.headline : '실시간 주차 현황을 불러오고 있어요'}</p>
          {badge && (
            <div className="occupancy-bar large" aria-hidden="true">
              <i className={badge.tone} style={{ width: `${badge.ratio}%` }} />
            </div>
          )}
          <div className="hero-mini-meta">
            <span>현재 주차 {live.reading ? `${formatNumber(live.reading.cars)}대` : '—'}</span>
            <span>·</span>
            <a href={SOURCES.parkingCapacity} target="_blank" rel="noreferrer">
              총 {formatNumber(CAPACITY.liveThreeGates)}면 기준 ({badge ? `${badge.ratio}% 이용 중` : '확인 중'}) <ArrowUpRight size={12} aria-hidden="true" />
            </a>
          </div>
          {shortTermTrend && (
            <div className={`hero-trend-note ${shortTermTrend.direction}`}>
              <span>{shortTermTrend.summary}</span>
              <button
                type="button"
                className="hero-trend-link"
                onClick={() => onOpenPlanner(activeZone.plannerVenue, !activeZone.isGeneralVisit)}
              >
                예측 보기 <ArrowRight size={12} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </section>

      {badge && (badge.tone === 'busy' || badge.tone === 'full') && (
        <div className="transfer-alert-bar" role="region" aria-label="혼잡 시 공영주차장 환승 안내">
          <span className="transfer-alert-text">
            <TrainFront size={15} aria-hidden="true" />
            <span>
              공원 혼잡 시 대안: <strong>천호역(1,431면)·복정역·수서역</strong> 등 인근 환승 공영주차장
            </span>
          </span>
          <button
            type="button"
            className="transfer-alert-btn"
            onClick={() => onOpenPlanner(activeZone.plannerVenue, !activeZone.isGeneralVisit)}
          >
            혼잡 예측 · 환승 비교 보기 <ArrowRight size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      <section className="quick-dest-bar" aria-label="목적지 빠른 선택">
        <span className="quick-dest-label"><Compass size={15} aria-hidden="true" /> 어디로 가시나요?</span>
        <div className="quick-dest-chips">
          {MAP_QUICK_DESTINATIONS.map(dest => (
            <button
              key={dest.label}
              type="button"
              className="dest-chip"
              aria-pressed={activeZone.id === dest.zoneId}
              onClick={() => onSelectZone(dest.zoneId)}
            >
              {dest.label}
            </button>
          ))}
        </div>
      </section>

      <div className="map-layout">
        <section className="map-card" aria-label="올림픽공원 세부 주차 구역 지도">
          <div className="map-stage">
            <svg className="park-drawing" viewBox="0 0 900 650" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <pattern id="map-grid" width="32" height="32" patternUnits="userSpaceOnUse">
                  <path d="M32 0H0V32" fill="none" stroke="#e8eff5" />
                </pattern>
              </defs>
              <rect width="900" height="650" fill="#f3f7fa" />
              <rect width="900" height="650" fill="url(#map-grid)" />
              <path d="M96 399L139 348L183 221L280 148L359 113L471 35L530 52L548 114L630 122L691 109L782 163L842 251L850 365L811 489L728 548L608 598L548 613L365 609L226 585L126 513Z" fill="#e4f2e8" stroke="#9ac8aa" strokeWidth="2.5" />
              <path d="M100 409L173 447L257 494L363 550L493 557L582 532L657 470L720 400L793 354L852 338M477 43L496 106L532 157L596 186L664 232L666 296L641 371L587 440L574 524L570 606M222 585L270 527L348 491L442 485L511 428L536 347L606 287" className="map-road" />
              <path d="M156 357Q202 305 206 249T296 182Q380 145 422 205T411 337Q400 391 317 426T156 357Z" fill="#d4ead9" stroke="#85b996" strokeDasharray="5 5" />
              <path d="M205 339Q237 315 244 269T306 222Q361 198 377 248T360 328Q334 365 271 365T205 339ZM215 345Q260 409 318 384T384 335" className="map-trail" />
              <path d="M137 427Q128 397 152 398L193 405L225 439Q246 458 228 474Q210 479 184 452T137 427ZM396 125Q415 98 444 116T467 174Q467 195 441 196T413 165Q381 143 396 125Z" fill="#cae4ff" stroke="#7cb6f5" />
              <path d="M331 462L360 424L435 418L478 452L473 480L402 495Z" className="map-field" />
              <ellipse cx="638" cy="180" rx="58" ry="38" className="map-building" />
              <ellipse cx="638" cy="180" rx="44" ry="26" className="map-roof" />
              <rect x="487" y="171" width="76" height="53" rx="11" className="map-building" />
              <ellipse cx="612" cy="328" rx="45" ry="26" className="map-building" />
              <ellipse cx="549" cy="421" rx="43" ry="23" className="map-building" />
              <ellipse cx="527" cy="504" rx="52" ry="29" className="map-building" />
              <rect x="700" y="405" width="60" height="47" rx="10" className="map-building" />
              <rect x="751" y="297" width="57" height="42" rx="6" className="map-building" />
              <rect x="269" y="472" width="59" height="42" rx="5" className="map-building" />
              <rect x="336" y="512" width="32" height="26" rx="4" className="map-building" />
              {PARKING_ZONES.map(zone => {
                const gateTone = GATES[zone.gateIndex].tone;
                const selected = activeZone.id === zone.id;
                const width = zone.code.length >= 3 ? 52 : 44;
                return (
                  <g
                    key={zone.id}
                    className="lot-shape"
                    role="button"
                    tabIndex={0}
                    aria-label={`${zone.title} (${GATES[zone.gateIndex].name} 진입)`}
                    aria-pressed={selected}
                    data-selected={selected}
                    onClick={() => onSelectZone(zone.id)}
                    onKeyDown={event => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        onSelectZone(zone.id);
                      }
                    }}
                    style={{ color: gateTone }}
                    transform={`translate(${zone.x} ${zone.y})`}
                  >
                    {selected && (
                      <rect
                        className="lot-ring"
                        x={-width / 2 - 4}
                        y="-18"
                        width={width + 8}
                        height="36"
                        rx="10"
                      />
                    )}
                    <rect x={-width / 2} y="-14" width={width} height="28" rx="7" />
                    <text y="5" textAnchor="middle">{zone.code}</text>
                  </g>
                );
              })}
            </svg>
            <div className="map-north" aria-hidden="true"><span>N</span><svg viewBox="0 0 16 20" width="13" height="17"><path d="M8 1L15 19L8 14L1 19Z" fill="currentColor" /></svg></div>
            {LANDMARKS.map(({ name, x, y, type }) => (
              <span key={name} aria-hidden="true" className={`map-landmark ${type}`} style={{ left: `${x}%`, top: `${y}%` }}>
                {name}
              </span>
            ))}
            {GATES.map((gate, index) => (
              <button
                key={gate.name}
                type="button"
                className="map-pin"
                aria-pressed={activeZone.gateIndex === index}
                aria-label={`${gate.name} (${gate.areas})`}
                onClick={() => onSelectZone(gate.defaultZoneId)}
                style={{ '--zone': gate.tone, left: `${gate.x}%`, top: `${gate.y}%` } as React.CSSProperties}
              >
                <Navigation size={13} aria-hidden="true" />{gate.name}
              </button>
            ))}
          </div>
          <div className="map-footer">
            <span><Info size={14} aria-hidden="true" /> 11개 세부 주차 구역(P1A~P11·소마·그린존)을 클릭해 위치를 확인하세요.</span>
            <a href={SOURCES.map} target="_blank" rel="noreferrer">공식 공원 지도 <ArrowUpRight size={14} /></a>
          </div>
        </section>

        <aside className="zone-panel" aria-label="선택한 주차 구역 상세 정보">
          <div className="zone-detail" aria-live="polite" style={{ '--zone': activeGate.tone } as React.CSSProperties}>
            <div className="zone-badges">
              <span className="gate-pill">{activeGate.name} 진입</span>
              <span className={`api-pill ${activeGate.inLiveSum ? 'included' : 'excluded'}`}>
                {activeGate.inLiveSum ? '실시간 합계 포함 구역' : '실시간 집계 외 구역'}
              </span>
            </div>
            <h2><MapPin size={20} aria-hidden="true" />{activeZone.title}</h2>
            <p className="zone-type">{activeZone.type} · {activeZone.walkNote}</p>
            <dl>
              <div><dt>인근 시설</dt><dd>{activeZone.nearby}</dd></div>
              <div><dt>이용 팁</dt><dd>{activeZone.tip}</dd></div>
              <div><dt>만차 시 추천 대안</dt><dd>{activeZone.backup}</dd></div>
            </dl>
            <button
              type="button"
              className="primary zone-cta"
              onClick={() => onOpenPlanner(activeZone.plannerVenue, !activeZone.isGeneralVisit)}
            >
              {activeZone.isGeneralVisit ? '공원 일반 방문 혼잡도 예측 보기' : `${activeZone.plannerVenue} 혼잡도 예측 보기`} <ArrowRight size={15} aria-hidden="true" />
            </button>
            {(() => {
              const navQuery =
                activeZone.id === 'SOMA'
                  ? '소마미술관 주차장'
                  : activeZone.id === 'GREEN'
                    ? '올림픽공원 남4문 주차장'
                    : `올림픽공원 ${activeGate.name} 주차장`;
              return (
                <div className="map-nav-links" aria-label="지도 앱 길찾기">
                  <a href={naverMapSearchUrl(navQuery)} target="_blank" rel="noreferrer">
                    네이버지도 <ArrowUpRight size={13} aria-hidden="true" />
                  </a>
                  <a href={kakaoMapSearchUrl(navQuery)} target="_blank" rel="noreferrer">
                    카카오맵 <ArrowUpRight size={13} aria-hidden="true" />
                  </a>
                </div>
              );
            })()}
            <p className="api-limit-note">
              <Info size={13} aria-hidden="true" />
              <span>공식 실시간 API가 동2·남2·북2문 전체 합계(<code>parking_sum</code>)만 제공해 구역별 실시간 잔여 면수는 개별 표시되지 않습니다.</span>
            </p>
          </div>

          <div className="zone-list">
            <h3>출입문별 세부 주차 구역</h3>
            {GATES.map((gate, gateIdx) => {
              const zones = PARKING_ZONES.filter(z => z.gateIndex === gateIdx);
              return (
                <div key={gate.name} className="gate-group" style={{ '--zone': gate.tone } as React.CSSProperties}>
                  <div className="gate-group-head">
                    <i aria-hidden="true" />
                    <strong>{gate.name}</strong>
                    <span>{gate.inLiveSum ? '실시간 합계 포함' : '별도 구역'}</span>
                  </div>
                  <div className="gate-zone-pills">
                    {zones.map(zone => (
                      <button
                        key={zone.id}
                        type="button"
                        aria-pressed={activeZone.id === zone.id}
                        onClick={() => onSelectZone(zone.id)}
                      >
                        {zone.code}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <a className="zone-source" href={SOURCES.parking} target="_blank" rel="noreferrer">올림픽공원 공식 주차 안내 <ArrowUpRight size={14} /></a>
        </aside>
      </div>
    </div>
  );
}
