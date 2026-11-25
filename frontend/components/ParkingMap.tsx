import React from 'react';
import { ArrowRight, ArrowUpRight, Info, MapPin, Navigation } from 'lucide-react';
import {
  findParkingZone,
  GATES,
  kakaoMapSearchUrl,
  naverMapSearchUrl,
  PARKING_ZONES,
  SOURCES,
} from '../domain/constants';

const SUBWAY_BADGES = Object.freeze([
  { label: '8 몽촌토성역', x: 74, y: 472, tone: '#e11d48' },
  { label: '9 한성백제역', x: 205, y: 618, tone: '#a16207' },
  { label: '5·9 올림픽공원역', x: 806, y: 158, tone: '#7c3aed' },
]);

const LANDMARKS = Object.freeze([
  { name: '몽촌토성', x: 32.5, y: 45.8, type: 'terrain' },
  { name: '몽촌해자', x: 20.8, y: 68.5, type: 'water' },
  { name: '88호수', x: 48.2, y: 24.8, type: 'water' },
  { name: '올림픽수영장', x: 58.3, y: 30.4, type: 'venue' },
  { name: 'KSPO DOME', x: 70.9, y: 27.7, type: 'venue' },
  { name: '올림픽홀', x: 81.1, y: 65.8, type: 'venue' },
  { name: '우리금융아트홀', x: 61.0, y: 64.5, type: 'secondary' },
  { name: '소마미술관', x: 33.2, y: 75.8, type: 'venue' },
  { name: '세계평화의문', x: 12.0, y: 58.0, type: 'secondary' },
]);

interface ParkingMapProps {
  readonly selectedZoneId: string;
  readonly onSelectZone: (zoneId: string) => void;
  readonly onOpenPlanner: (venueName: string, hasEvent: boolean) => void;
}

export function ParkingMap({ selectedZoneId, onSelectZone, onOpenPlanner }: ParkingMapProps) {
  const activeZone = findParkingZone(selectedZoneId);
  const activeGate = GATES[activeZone.gateIndex];

  return (
    <div className="map-page">
      <div className="map-sub-heading">
        <h2>올림픽공원 11개 세부 주차구역 지도</h2>
        <span className="muted">위 길잡이에서 고른 목적지가 자동 표시되며, 지도에서 다른 구역을 눌러도 위 결론이 바로 바뀝니다.</span>
      </div>

      <div className="map-layout">
        <section className="map-card" aria-label="올림픽공원 세부 주차 구역 지도">
          <div className="map-stage">
            <svg className="park-drawing" viewBox="0 0 900 650" preserveAspectRatio="none" aria-hidden="true">
              {/* 네이버지도풍 주변 도시 블록 배경 */}
              <rect width="900" height="650" fill="#eef1f4" />
              {/* 주변 건물 블록 실루엣 (공원 외곽) */}
              <g fill="#e3e7ec">
                <rect x="24" y="60" width="76" height="52" rx="4" />
                <rect x="34" y="132" width="64" height="74" rx="4" />
                <rect x="18" y="232" width="62" height="90" rx="4" />
                <rect x="16" y="458" width="54" height="64" rx="4" />
                <rect x="34" y="544" width="84" height="58" rx="4" />
                <rect x="276" y="618" width="94" height="26" rx="4" />
                <rect x="424" y="620" width="108" height="24" rx="4" />
                <rect x="760" y="24" width="110" height="56" rx="4" />
                <rect x="814" y="96" width="68" height="64" rx="4" />
                <rect x="822" y="534" width="62" height="84" rx="4" />
              </g>
              {/* 공원 녹지 경계 (Naver Map Sage Green) */}
              <path d="M96 399L139 348L183 221L280 148L359 113L471 35L530 52L548 114L630 122L691 109L782 163L842 251L850 365L811 489L728 548L608 598L548 613L365 609L226 585L126 513Z" fill="#dcf0dd" stroke="#bad8bc" strokeWidth="2" />
              {/* 외곽 간선도로 (올림픽로 · 위례성대로 · 양재대로) */}
              <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path d="M0 385L94 404L126 518L226 592L365 616L550 618L732 554L900 492M94 404L140 342L184 218L282 142L470 28L710 28L856 244L864 368L822 504" stroke="#d5dce4" strokeWidth="14" />
                <path d="M0 385L94 404L126 518L226 592L365 616L550 618L732 554L900 492M94 404L140 342L184 218L282 142L470 28L710 28L856 244L864 368L822 504" stroke="#ffffff" strokeWidth="10.5" />
              </g>
              {/* 공원 내부 도로망 */}
              <path d="M100 409L173 447L257 494L363 550L493 557L582 532L657 470L720 400L793 354L852 338M477 43L496 106L532 157L596 186L664 232L666 296L641 371L587 440L574 524L570 606M222 585L270 527L348 491L442 485L511 428L536 347L606 287" fill="none" stroke="#d5dce4" strokeWidth="8.5" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M100 409L173 447L257 494L363 550L493 557L582 532L657 470L720 400L793 354L852 338M477 43L496 106L532 157L596 186L664 232L666 296L641 371L587 440L574 524L570 606M222 585L270 527L348 491L442 485L511 428L536 347L606 287" className="map-road" />
              {/* 몽촌토성 지형 등고선 */}
              <path d="M156 357Q202 305 206 249T296 182Q380 145 422 205T411 337Q400 391 317 426T156 357Z" fill="#cfe8d1" stroke="#b3d6b6" strokeWidth="1.2" />
              <path d="M196 336Q229 304 236 260T302 208Q366 182 388 238T372 325Q347 368 276 376T196 336Z" fill="#c3e1c6" stroke="#a6cca9" strokeWidth="1" />
              <path d="M205 339Q237 315 244 269T306 222Q361 198 377 248T360 328Q334 365 271 365T205 339ZM215 345Q260 409 318 384T384 335" className="map-trail" />
              {/* 몽촌해자 & 88호수 */}
              <path d="M137 427Q128 397 152 398L193 405L225 439Q246 458 228 474Q210 479 184 452T137 427ZM396 125Q415 98 444 116T467 174Q467 195 441 196T413 165Q381 143 396 125Z" fill="#bae0ff" stroke="#89c4f8" strokeWidth="1.5" />
              {/* 88잔디마당 */}
              <path d="M331 462L360 424L435 418L478 452L473 480L402 495Z" className="map-field" />
              {/* 건물 풋프린트 (네이버지도풍 각진 건축 도형 + 그림자) */}
              {/* KSPO DOME */}
              <circle cx="640" cy="183" r="46" fill="#cfd8e3" opacity="0.5" />
              <path d="M582 180L594 152L622 140L654 140L682 152L694 180L682 208L654 220L622 220L594 208Z" className="map-building" />
              <circle cx="638" cy="180" r="30" className="map-roof" />
              <line x1="608" y1="180" x2="668" y2="180" stroke="#cbd5e1" strokeWidth="1" />
              <line x1="638" y1="150" x2="638" y2="210" stroke="#cbd5e1" strokeWidth="1" />
              {/* 올림픽수영장 */}
              <rect x="490" y="174" width="76" height="53" rx="4" fill="#cfd8e3" opacity="0.5" />
              <rect x="487" y="171" width="76" height="53" rx="4" className="map-building" />
              <rect x="496" y="180" width="58" height="34" rx="2" fill="#e6f4fe" stroke="#bae0fd" strokeWidth="1" />
              {/* 티켓링크 라이브 아레나 (팔각 경기장) */}
              <polygon points="572,312 590,298 634,298 652,312 652,344 634,356 590,356 572,344" fill="#cfd8e3" opacity="0.5" transform="translate(2 3)" />
              <polygon points="572,312 590,298 634,298 652,312 652,344 634,356 590,356 572,344" className="map-building" />
              <polygon points="586,317 598,308 626,308 638,317 638,339 626,347 598,347 586,339" className="map-roof" />
              {/* 우리금융아트홀 (계단식 문화회관) */}
              <path d="M510 403H588V443H510Z" fill="#cfd8e3" opacity="0.5" transform="translate(2 3)" />
              <path d="M510 403H588V436H572V443H526V436H510Z" className="map-building" />
              <rect x="524" y="410" width="50" height="20" rx="2" className="map-roof" />
              {/* 한얼광장 · 야외무대 */}
              <polygon points="482,494 504,478 552,478 574,494 562,528 494,528" fill="#e8edf2" stroke="#cbd5e1" strokeWidth="1.2" />
              {/* 올림픽홀 */}
              <path d="M702 408H762V454H702Z" fill="#cfd8e3" opacity="0.5" />
              <path d="M700 405H760V444H742V452H700Z" className="map-building" />
              {/* 테니스경기장 */}
              <rect x="753" y="300" width="57" height="42" rx="3" fill="#cfd8e3" opacity="0.5" />
              <rect x="751" y="297" width="57" height="42" rx="3" className="map-building" />
              <rect x="759" y="304" width="41" height="28" rx="1.5" fill="#e4f5e9" stroke="#9fd7ae" strokeWidth="1" />
              <line x1="779.5" y1="304" x2="779.5" y2="332" stroke="#9fd7ae" strokeWidth="1" />
              {/* 소마미술관 */}
              <rect x="271" y="475" width="59" height="42" rx="3" fill="#cfd8e3" opacity="0.5" />
              <rect x="269" y="472" width="59" height="42" rx="3" className="map-building" />
              <rect x="336" y="512" width="32" height="26" rx="3" className="map-building" />
              {/* 외곽 도로명 & 지하철역 배지 */}
              <text x="208" y="185" fontSize="10" fontWeight="700" fill="#64748b" transform="rotate(-38 208 185)">올림픽로</text>
              <text x="415" y="621" fontSize="10" fontWeight="700" fill="#64748b">위례성대로</text>
              <text x="868" y="305" fontSize="10" fontWeight="700" fill="#64748b" transform="rotate(90 868 305)">양재대로</text>
              {SUBWAY_BADGES.map(st => {
                const w = st.label.length * 7.2 + 16;
                return (
                  <g key={st.label} transform={`translate(${st.x} ${st.y})`}>
                    <rect x={-w / 2} y="-10" width={w} height="20" rx="10" fill="#ffffff" stroke={st.tone} strokeWidth="1.5" />
                    <text y="3.5" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#1e293b">{st.label}</text>
                  </g>
                );
              })}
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
