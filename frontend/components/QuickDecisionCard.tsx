import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, Clock, Compass, MapPin, TrainFront, Users } from 'lucide-react';
import { formatClock, formatNumber, koreaDate, koreaHour, shortDate } from '../domain/calendar';
import {
  CAPACITY,
  kakaoMapSearchUrl,
  MAP_QUICK_DESTINATIONS,
  matchVenue,
  naverMapSearchUrl,
  PARKING_ZONES,
  SOURCES,
  type VenueInfo,
} from '../domain/constants';
import type { ShortTermTrend } from '../domain/congestion';
import { buildQuickDecision, type QuickWhenMode } from '../domain/quickGuide';
import { SUBWAY_ROUND_TRIP_FARE, TRANSFER_CORRIDORS, type TransferCorridor } from '../domain/transferParking';
import type { LiveParkingState } from '../hooks/useLiveParking';
import type { ParkDatasetsState } from '../hooks/useParkDatasets';
import type { WeatherForecastState } from '../hooks/useWeatherForecast';

const PASSENGER_OPTIONS = [1, 2, 3, 4] as const;

function parseInitialQuickParams(): {
  mode: QuickWhenMode;
  corridor: TransferCorridor;
  passengers: number;
  zoneId?: string;
  eventId?: string;
  date?: string;
} {
  if (typeof window === 'undefined') {
    return { mode: 'upcoming', corridor: 'all', passengers: 1 };
  }
  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get('mode');
  const mode: QuickWhenMode = modeParam === 'now' ? 'now' : 'upcoming';
  const corridorParam = params.get('corridor');
  const corridor: TransferCorridor =
    corridorParam === 'east' || corridorParam === 'south' || corridorParam === 'gangnam' || corridorParam === 'west'
      ? corridorParam
      : 'all';
  const passengersRaw = Number(params.get('passengers'));
  const passengers =
    Number.isInteger(passengersRaw) && passengersRaw >= 1 && passengersRaw <= 4 ? passengersRaw : 1;
  const zoneParam = params.get('zone');
  const zoneId = zoneParam && PARKING_ZONES.some(z => z.id === zoneParam) ? zoneParam : undefined;
  const eventId = params.get('event') ?? undefined;
  const dateParam = params.get('date');
  const date = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : undefined;
  return { mode, corridor, passengers, zoneId, eventId, date };
}

interface QuickDecisionCardProps {
  readonly live: LiveParkingState;
  readonly shortTermTrend: ShortTermTrend | null;
  readonly datasets: ParkDatasetsState;
  readonly forecastWeather: WeatherForecastState;
  readonly selectedZoneId: string;
  readonly onSelectZone: (zoneId: string) => void;
  readonly onOpenPlannerDetail: (params: {
    venueName: string;
    hasEvent: boolean;
    eventId?: string;
    date?: string;
  }) => void;
  readonly onOpenFeeCalculator: () => void;
}

function cleanEventTitle(title: string): string {
  const trimmed = title.replace(/^\[[^\]]+\]\s*/, '').replace(/^20\d\d(?:-2\d)?\s*/, '').trim();
  return trimmed.length > 26 ? `${trimmed.slice(0, 25)}…` : trimmed;
}

export function QuickDecisionCard({
  live,
  shortTermTrend,
  datasets,
  forecastWeather,
  selectedZoneId,
  onSelectZone,
  onOpenPlannerDetail,
  onOpenFeeCalculator,
}: QuickDecisionCardProps) {
  const today = koreaDate();
  const [initialParams] = useState(parseInitialQuickParams);
  const [mode, setMode] = useState<QuickWhenMode>(initialParams.mode);
  const [corridor, setCorridor] = useState<TransferCorridor>(initialParams.corridor);
  const [passengers, setPassengers] = useState<number>(initialParams.passengers);
  const [selectedEventId, setSelectedEventId] = useState<string>(initialParams.eventId ?? '__auto__');
  const [customDate, setCustomDate] = useState<string>(initialParams.date ?? today);

  useEffect(() => {
    if (initialParams.zoneId) {
      onSelectZone(initialParams.zoneId);
    }
  }, [initialParams.zoneId, onSelectZone]);

  const activeZone = PARKING_ZONES.find(z => z.id === selectedZoneId) ?? PARKING_ZONES[1];

  // Resolve active upcoming event when in 'upcoming' mode
  const resolvedUpcoming = useMemo(() => {
    const events = datasets.upcomingEvents;
    if (selectedEventId === '__none__' || activeZone.isGeneralVisit) {
      return { event: undefined, date: customDate >= today ? customDate : today, hasEvent: false };
    }
    if (selectedEventId !== '__auto__') {
      const explicit = events.find(item => item.id === selectedEventId);
      if (explicit) {
        const defaultDate = explicit.startDate >= today ? explicit.startDate : today;
        const clampedDate =
          customDate >= explicit.startDate && customDate <= explicit.endDate ? customDate : defaultDate;
        return { event: explicit, date: clampedDate, hasEvent: true };
      }
    }
    const matchingVenueEvent =
      (initialParams.date
        ? events.find(
            item =>
              customDate >= item.startDate &&
              customDate <= item.endDate &&
              item.venue.includes(activeZone.plannerVenue),
          )
        : undefined) ??
      events.find(item => item.startDate >= today && item.venue.includes(activeZone.plannerVenue)) ??
      events.find(item => item.venue.includes(activeZone.plannerVenue)) ??
      events[0];
    if (matchingVenueEvent) {
      const nextDate =
        customDate >= matchingVenueEvent.startDate && customDate <= matchingVenueEvent.endDate
          ? customDate
          : matchingVenueEvent.startDate >= today
            ? matchingVenueEvent.startDate
            : today;
      return { event: matchingVenueEvent, date: nextDate, hasEvent: true };
    }
    return { event: undefined, date: customDate >= today ? customDate : today, hasEvent: !activeZone.isGeneralVisit };
  }, [datasets.upcomingEvents, selectedEventId, activeZone, customDate, today, initialParams.date]);

  const upcomingChart = useMemo(() => {
    if (mode !== 'upcoming' || !datasets.model) return [];
    const targetDate = resolvedUpcoming.date;
    const venues = new Set<VenueInfo>();
    if (resolvedUpcoming.hasEvent) {
      const primary = matchVenue(resolvedUpcoming.event?.venue ?? activeZone.plannerVenue);
      if (primary) venues.add(primary);
      for (const other of datasets.upcomingEvents) {
        if (targetDate >= other.startDate && targetDate <= other.endDate) {
          const matched = matchVenue(other.venue);
          if (matched) venues.add(matched);
        }
      }
    }
    const audience = [...venues].reduce((sum, item) => sum + item.typicalAudience, 0);
    return datasets.model.predictDay({
      date: targetDate,
      hasEvent: resolvedUpcoming.hasEvent,
      startMinute: 19 * 60,
      endMinute: 21 * 60 + 30,
      audience: audience > 0 ? audience : null,
      weatherMode: 'auto',
      weatherByKey: forecastWeather.weather,
    });
  }, [mode, datasets.model, datasets.upcomingEvents, resolvedUpcoming, activeZone.plannerVenue, forecastWeather.weather]);

  const hasTodayEvent = useMemo(
    () => datasets.upcomingEvents.some(ev => today >= ev.startDate && today <= ev.endDate),
    [datasets.upcomingEvents, today],
  );

  const decision = useMemo(
    () =>
      buildQuickDecision({
        mode,
        zoneId: selectedZoneId,
        corridor,
        stayHours: 4,
        passengers,
        includeSubwayFare: true,
        liveCars: live.reading?.cars ?? null,
        liveStatus: live.status,
        shortTermTrend,
        currentHour: koreaHour(),
        today,
        hasTodayEvent,
        visitDate: resolvedUpcoming.date,
        hasEvent: resolvedUpcoming.hasEvent,
        startHour: 19,
        endHour: 22,
        chart: upcomingChart,
        transferDataset: datasets.transferParking,
      }),
    [mode, selectedZoneId, corridor, passengers, live.reading, live.status, shortTermTrend, today, hasTodayEvent, resolvedUpcoming, upcomingChart, datasets.transferParking],
  );

  function handlePickDestination(zoneId: string) {
    onSelectZone(zoneId);
    if (selectedEventId !== '__none__') {
      setSelectedEventId('__auto__');
    }
  }

  function handlePickEvent(nextId: string) {
    setSelectedEventId(nextId);
    if (nextId !== '__none__' && nextId !== '__auto__') {
      const chosen = datasets.upcomingEvents.find(item => item.id === nextId);
      if (chosen) {
        setCustomDate(chosen.startDate >= today ? chosen.startDate : today);
        const venue = matchVenue(chosen.venue);
        if (venue) onSelectZone(venue.zoneId);
      }
    }
  }

  return (
    <section className="quick-guide-card" aria-label="내 조건 맞춤 주차 길잡이">
      <div className="qg-header">
        <div>
          <span className="qg-eyebrow"><Compass size={14} aria-hidden="true" /> 맞춤 길잡이</span>
          <h2>어디로·언제 가시나요? 조건에 맞춰 결론만 바로 정리했어요</h2>
        </div>
        <div className="qg-live-meta">
          <span className={`status ${live.status}`}>
            <i />
            {live.reading
              ? `실시간 3개문 ${formatNumber(live.reading.cars)}/${formatNumber(CAPACITY.liveThreeGates)}대 · ${formatClock(live.reading.checkedAt)} 조회`
              : live.status === 'loading'
                ? '실시간 3개문 확인 중'
                : '실시간 3개문 연결 지연'}
          </span>
          {mode === 'upcoming' && <span className="qg-model-tag">예측 2,800면 기준</span>}
        </div>
      </div>

      {/* 1~4 Inputs inside one clean box */}
      <div className="qg-controls">
        <div className="qg-control-row qg-row-split">
          <div className="qg-field">
            <span className="qg-label">1. 출발 시점</span>
            <div className="qg-mode-switch" role="group" aria-label="출발 시점 선택">
              <button type="button" aria-pressed={mode === 'upcoming'} onClick={() => setMode('upcoming')}>
                공연 도착·환승 비교
              </button>
              <button type="button" aria-pressed={mode === 'now'} onClick={() => setMode('now')}>
                지금 바로 출발
              </button>
            </div>
          </div>

          <div className="qg-field">
            <span className="qg-label">2. 출발 방면 (환승 추천용)</span>
            <div className="qg-corridor-pills" role="group" aria-label="출발 방면 선택">
              {TRANSFER_CORRIDORS.map(item => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={corridor === item.id}
                  onClick={() => setCorridor(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="qg-field">
            <span className="qg-label">동승 인원 (지하철 왕복 비교)</span>
            <div className="qg-passenger-pills" role="group" aria-label="동승 인원 선택">
              {PASSENGER_OPTIONS.map(count => (
                <button
                  key={count}
                  type="button"
                  aria-pressed={passengers === count}
                  onClick={() => setPassengers(count)}
                >
                  {count}명
                </button>
              ))}
            </div>
          </div>
        </div>

        {mode === 'upcoming' && (
          <div className="qg-upcoming-bar">
            <label className="qg-inline-select">
              <span>방문 공연·일정</span>
              <select value={resolvedUpcoming.event?.id ?? (selectedEventId === '__none__' ? '__none__' : '__auto__')} onChange={e => handlePickEvent(e.target.value)}>
                {datasets.upcomingEvents.map(ev => (
                  <option key={ev.id} value={ev.id}>
                    [{shortDate(ev.startDate)}] {cleanEventTitle(ev.title)} ({ev.venue})
                  </option>
                ))}
                <option value="__none__">공연 없음 · 일반 공원 방문</option>
              </select>
            </label>
            <label className="qg-inline-date">
              <span>날짜</span>
              <input
                type="date"
                value={resolvedUpcoming.date}
                min={today}
                onChange={e => {
                  if (e.target.value) setCustomDate(e.target.value);
                }}
              />
            </label>
          </div>
        )}

        <div className="qg-field">
          <span className="qg-label">3. 목적지 선택 (아래 지도와 자동 연동)</span>
          <div className="quick-dest-chips">
            {MAP_QUICK_DESTINATIONS.map(dest => (
              <button
                key={dest.label}
                type="button"
                className="dest-chip"
                aria-pressed={activeZone.id === dest.zoneId}
                onClick={() => handlePickDestination(dest.zoneId)}
              >
                {dest.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Unified Conclusion Result */}
      <div className="qg-result" data-crowded={decision.isCrowded} data-separate={decision.isSeparateLiveZone}>
        <div className="qg-verdict-bar">
          <div className="qg-spot-metric">
            <span className="qg-spot-caption">{decision.spotContextLabel}</span>
            <div className="qg-spot-num-row">
              {decision.isSeparateLiveZone ? (
                <>
                  <strong className="qg-separate-value">별도 운영</strong>
                  <span className="congestion-badge separate">3개문 합계 미포함</span>
                </>
              ) : (
                <>
                  <strong>
                    {decision.availableSpots === null
                      ? '—'
                      : decision.availableSpots === 0
                        ? '만차 예상'
                        : formatNumber(decision.availableSpots)}
                  </strong>
                  {decision.availableSpots !== null && decision.availableSpots > 0 && <em>자리</em>}
                  {decision.statusBadge && (
                    <span className={`congestion-badge ${decision.statusBadge.tone}`}>{decision.statusBadge.label}</span>
                  )}
                </>
              )}
            </div>
            <a href={SOURCES.parkingCapacity} target="_blank" rel="noreferrer" className="qg-cap-link">
              {decision.capacityNote} <ArrowUpRight size={11} aria-hidden="true" />
            </a>
          </div>

          <div className="qg-verdict-copy">
            <h3>{decision.verdictHeadline}</h3>
            <p>{decision.verdictSub}</p>
          </div>
        </div>

        <div className="qg-action-grid">
          {decision.choiceComparison ? (
            <>
              {/* Choice 1: 1 hour before showtime */}
              <article className="qg-action-box">
                <div className="qg-box-head">
                  <span className="qg-step-badge"><Clock size={13} aria-hidden="true" /> 공연 1시간 전 도착</span>
                  <span className={`congestion-badge ${decision.choiceComparison.oneHourBefore.badge.tone}`}>
                    {decision.choiceComparison.oneHourBefore.badge.label}
                  </span>
                </div>
                <strong className="qg-box-title">
                  {decision.choiceComparison.oneHourBefore.time} 입차 · 예상 주차비 {formatNumber(decision.choiceComparison.oneHourBefore.parkingFee)}원
                </strong>
                <p className="qg-box-sub">
                  전체 2,800면 중 약 {formatNumber(decision.choiceComparison.oneHourBefore.available)}자리 여유 ({decision.choiceComparison.oneHourBefore.stayHours}시간 기준) · {decision.parkRoute.primaryTitle} ({decision.parkRoute.walkNote.split(' · ')[0]})
                </p>
                <p className={`qg-backup-box ${decision.parkRoute.highlightBackup ? 'urgent' : ''}`}>
                  <strong>{decision.parkRoute.highlightBackup ? '혼잡 시 우회:' : '만차 대안:'}</strong>{' '}
                  {decision.parkRoute.backupNote}
                </p>
                <div className="qg-mini-links">
                  <a href={naverMapSearchUrl(decision.parkRoute.navQuery)} target="_blank" rel="noreferrer">
                    네이버지도 <ArrowUpRight size={12} aria-hidden="true" />
                  </a>
                  <a href={kakaoMapSearchUrl(decision.parkRoute.navQuery)} target="_blank" rel="noreferrer">
                    카카오맵 <ArrowUpRight size={12} aria-hidden="true" />
                  </a>
                </div>
              </article>

              {/* Choice 2: 3 hours before showtime */}
              <article className="qg-action-box">
                <div className="qg-box-head">
                  <span className="qg-step-badge"><MapPin size={13} aria-hidden="true" /> 공연 3시간 전 도착</span>
                  <span className={`congestion-badge ${decision.choiceComparison.threeHoursBefore.badge.tone}`}>
                    {decision.choiceComparison.threeHoursBefore.badge.label}
                  </span>
                </div>
                <strong className="qg-box-title">
                  {decision.choiceComparison.threeHoursBefore.time} 입차 · 1시간 전보다{' '}
                  {decision.choiceComparison.threeHoursBefore.fewerCarsVsOneHour > 0
                    ? `약 ${formatNumber(decision.choiceComparison.threeHoursBefore.fewerCarsVsOneHour)}대 덜 붐빔`
                    : '혼잡도 유사'}
                </strong>
                <p className="qg-box-sub">
                  약 {formatNumber(decision.choiceComparison.threeHoursBefore.available)}자리 여유 · {decision.choiceComparison.threeHoursBefore.stayHours}시간 주차비{' '}
                  {formatNumber(decision.choiceComparison.threeHoursBefore.parkingFee)}원
                  {decision.choiceComparison.threeHoursBefore.extraFeeVsOneHour > 0
                    ? ` (1시간 전보다 +${formatNumber(decision.choiceComparison.threeHoursBefore.extraFeeVsOneHour)}원)`
                    : ' (추가 요금 없음)'}
                </p>
                {decision.choiceComparison.threeHoursBefore.alreadyCappedAtExit && (
                  <p className="qg-free-tip">
                    당일 최대요금(20,000원) 도달 → 공연 후 1시간 쉬다 출차해도 추가 주차비 0원
                  </p>
                )}
                <div className="qg-cta-stack">
                  <button
                    type="button"
                    className="qg-detail-btn primary-line"
                    onClick={() =>
                      onOpenPlannerDetail({
                        venueName: activeZone.plannerVenue,
                        hasEvent: resolvedUpcoming.hasEvent,
                        eventId: resolvedUpcoming.event?.id,
                        date: resolvedUpcoming.date,
                      })
                    }
                  >
                    시간대별 그래프 · 출차 비교 보기 <ArrowRight size={13} aria-hidden="true" />
                  </button>
                </div>
              </article>

              {/* Choice 3: Transfer parking */}
              <article
                className="qg-action-box"
                data-highlight={decision.isCrowded || (decision.choiceComparison.transfer?.totalSavingsVsPark ?? 0) > 0}
              >
                <div className="qg-box-head">
                  <span className="qg-step-badge"><TrainFront size={13} aria-hidden="true" /> 내 방면에서 환승 ({passengers}명)</span>
                  {decision.topTransfer && (
                    <span className="qg-corridor-tag">
                      {corridor !== 'all' && decision.topTransfer.corridorMatch ? '내 방면 맞춤' : '1순위 대안'}
                    </span>
                  )}
                </div>
                {decision.choiceComparison.transfer ? (
                  <>
                    <strong className="qg-box-title">
                      {decision.choiceComparison.transfer.lotName} ({formatNumber(decision.choiceComparison.transfer.capacity)}면)
                    </strong>
                    <p className="qg-box-sub">
                      {decision.choiceComparison.transfer.routeLabel} · {decision.choiceComparison.transfer.discountCondition}
                    </p>
                    <p className={`qg-fee-highlight ${decision.choiceComparison.transfer.totalSavingsVsPark < 0 ? 'park-cheaper' : ''}`}>
                      4시간 {passengers}인 총 <strong>{formatNumber(decision.choiceComparison.transfer.totalCost)}원</strong>
                      {decision.choiceComparison.transfer.totalSavingsVsPark > 0
                        ? ` (공원 13,800원보다 ${formatNumber(decision.choiceComparison.transfer.totalSavingsVsPark)}원 절약)`
                        : decision.choiceComparison.transfer.totalSavingsVsPark < 0
                          ? ` (공원 주차가 ${formatNumber(Math.abs(decision.choiceComparison.transfer.totalSavingsVsPark))}원 저렴)`
                          : ' (공원 소형 13,800원과 동일)'}
                    </p>
                    <p className="qg-box-sub">
                      주차 {formatNumber(decision.choiceComparison.transfer.parkingFee)}원 + 지하철 왕복 {passengers}인 {formatNumber(decision.choiceComparison.transfer.subwayFare)}원 (1인 {formatNumber(SUBWAY_ROUND_TRIP_FARE)}원 기준)
                    </p>
                    <div className="qg-mini-links">
                      <a href={naverMapSearchUrl(decision.choiceComparison.transfer.lotName)} target="_blank" rel="noreferrer">
                        네이버지도 <ArrowUpRight size={12} aria-hidden="true" />
                      </a>
                      <a href={kakaoMapSearchUrl(decision.choiceComparison.transfer.lotName)} target="_blank" rel="noreferrer">
                        카카오맵 <ArrowUpRight size={12} aria-hidden="true" />
                      </a>
                      <button type="button" className="qg-inline-memo-btn" onClick={onOpenFeeCalculator}>
                        내 주차 요금 계산 <ArrowRight size={12} aria-hidden="true" />
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="qg-box-sub">주변 공영주차장 데이터를 불러오는 중이에요.</p>
                )}
              </article>
            </>
          ) : (
            <>
              {/* Card 1: Inside Park */}
              <article className="qg-action-box">
                <div className="qg-box-head">
                  <span className="qg-step-badge"><MapPin size={13} aria-hidden="true" /> 공원 안 주차</span>
                  <span className="qg-gate-tag" style={{ color: decision.gate.tone }}>{decision.gate.name}</span>
                </div>
                <strong className="qg-box-title">{decision.parkRoute.primaryTitle}</strong>
                <p className="qg-box-sub">{decision.parkRoute.walkNote}</p>
                <p className={`qg-backup-box ${decision.parkRoute.highlightBackup ? 'urgent' : ''}`}>
                  <strong>{decision.parkRoute.highlightBackup ? '혼잡 시 우회:' : '만차 대안:'}</strong>{' '}
                  {decision.parkRoute.backupNote}
                </p>
                <div className="qg-mini-links">
                  <a href={naverMapSearchUrl(decision.parkRoute.navQuery)} target="_blank" rel="noreferrer">
                    네이버지도 <ArrowUpRight size={12} aria-hidden="true" />
                  </a>
                  <a href={kakaoMapSearchUrl(decision.parkRoute.navQuery)} target="_blank" rel="noreferrer">
                    카카오맵 <ArrowUpRight size={12} aria-hidden="true" />
                  </a>
                </div>
              </article>

              {/* Card 2: Subway Transfer Lot */}
              <article className="qg-action-box" data-highlight={decision.isCrowded}>
                <div className="qg-box-head">
                  <span className="qg-step-badge"><TrainFront size={13} aria-hidden="true" /> 주차장 돌기 싫다면 ({passengers}명 환승)</span>
                  {decision.topTransfer && (
                    <span className="qg-corridor-tag">
                      {corridor !== 'all' && decision.topTransfer.corridorMatch ? '내 방면 맞춤' : '1순위 대안'}
                    </span>
                  )}
                </div>
                {decision.topTransfer ? (
                  <>
                    <strong className="qg-box-title">
                      {decision.topTransfer.lot.name} ({formatNumber(decision.topTransfer.lot.capacity)}면)
                    </strong>
                    <p className="qg-box-sub">
                      {decision.topTransfer.route.station} {decision.topTransfer.route.stops}정거장 ({decision.topTransfer.route.rideMinutes}분) ·{' '}
                      {decision.topTransfer.flow.label}
                    </p>
                    <p className={`qg-fee-highlight ${decision.topTransfer.totalSavingsVsPark < 0 ? 'park-cheaper' : ''}`}>
                      4시간 {passengers}인 총 <strong>{formatNumber(decision.topTransfer.totalCost)}원</strong>
                      {decision.topTransfer.totalSavingsVsPark > 0
                        ? ` (공원보다 ${formatNumber(decision.topTransfer.totalSavingsVsPark)}원 절약)`
                        : decision.topTransfer.totalSavingsVsPark < 0
                          ? ` (공원 주차가 ${formatNumber(Math.abs(decision.topTransfer.totalSavingsVsPark))}원 저렴)`
                          : ' (공원 소형과 동일)'}
                    </p>
                    <div className="qg-mini-links">
                      <a href={naverMapSearchUrl(decision.topTransfer.lot.name)} target="_blank" rel="noreferrer">
                        네이버지도 <ArrowUpRight size={12} aria-hidden="true" />
                      </a>
                      <a href={kakaoMapSearchUrl(decision.topTransfer.lot.name)} target="_blank" rel="noreferrer">
                        카카오맵 <ArrowUpRight size={12} aria-hidden="true" />
                      </a>
                    </div>
                  </>
                ) : (
                  <p className="qg-box-sub">주변 공영주차장 데이터를 불러오는 중이에요.</p>
                )}
              </article>

              {/* Card 3: Fee & Next Step */}
              <article className="qg-action-box">
                <div className="qg-box-head">
                  <span className="qg-step-badge"><Users size={13} aria-hidden="true" /> 예상 주차비 · 상세 보기</span>
                </div>
                <strong className="qg-box-title">
                  공원 소형 {decision.feeSummary.stayHours}시간 {formatNumber(decision.feeSummary.smallRegularFee)}원
                </strong>
                <p className="qg-box-sub">
                  첫 10분 무료·10분당 600원 기준 · 50% 감면 시 {formatNumber(decision.feeSummary.smallDiscountFee)}원 (당일 최대 20,000원)
                </p>
                {decision.feeSummary.delayedExitFreeTip && (
                  <p className="qg-free-tip">{decision.feeSummary.delayedExitFreeTip}</p>
                )}
                <div className="qg-cta-stack">
                  <button
                    type="button"
                    className="qg-detail-btn primary-line"
                    onClick={() =>
                      onOpenPlannerDetail({
                        venueName: activeZone.plannerVenue,
                        hasEvent: mode === 'upcoming' ? resolvedUpcoming.hasEvent : !activeZone.isGeneralVisit,
                        eventId: mode === 'upcoming' ? resolvedUpcoming.event?.id : undefined,
                        date: mode === 'upcoming' ? resolvedUpcoming.date : undefined,
                      })
                    }
                  >
                    시간대별 그래프 · 출차 비교 보기 <ArrowRight size={13} aria-hidden="true" />
                  </button>
                  <button type="button" className="qg-detail-btn" onClick={onOpenFeeCalculator}>
                    내 주차 메모 · 요금 계산기 <ArrowRight size={13} aria-hidden="true" />
                  </button>
                </div>
              </article>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
