import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarPlus, Check, Share2, Ticket } from 'lucide-react';
import { buildCalendarIcs, formatClock, formatNumber, hourLabel, isKoreaHoliday, koreaDate, koreaHour, parseTimeToMinutes } from '../domain/calendar';
import { CAPACITY, matchVenue, SOURCES, VENUES } from '../domain/constants';
import {
  buildArrivalPlan,
  buildDeparturePlan,
  buildLiveForecastReference,
  classifyCongestion,
  computeEventPeakBadge,
  type CongestionStatus,
  evaluateDelayedDepartureFee,
  findPeakPoint,
  formatRemainingSpots,
} from '../domain/congestion';
import { FEE_POLICIES } from '../domain/parkingFee';
import { DYNAMIC_DUO_FIELD_VALIDATION, type FieldValidationSnapshot } from '../domain/fieldValidation';
import type { LiveParkingState } from '../hooks/useLiveParking';
import type { ParkDatasetsState } from '../hooks/useParkDatasets';
import { ZONE_PICKER_OPTIONS, type MemoPrefill } from '../hooks/useParkingMemo';
import type { WeatherForecastState } from '../hooks/useWeatherForecast';
import { parkingMemoStore } from '../services/storage';
import { VisitConditionBar } from './planner/VisitConditionBar';
import { ForecastChartPanel } from './planner/ForecastChartPanel';
import { TransferParkingPanel } from './planner/TransferParkingPanel';
import { ModelValidationPanel } from './planner/ModelValidationPanel';

export interface PlannerPrefill {
  readonly venueName: string;
  readonly hasEvent: boolean;
  readonly eventId?: string;
  readonly date?: string;
  readonly token: number;
}

export interface UrlPlanParams {
  readonly eventId?: string;
  readonly date?: string;
  readonly start?: string;
  readonly end?: string;
  readonly weatherMode?: 'auto' | 'dry' | 'rain';
  readonly venue?: string;
  readonly hasEvent?: boolean;
}

interface CongestionPlannerProps {
  readonly datasets: ParkDatasetsState;
  readonly forecastWeather: WeatherForecastState;
  readonly live: LiveParkingState;
  readonly prefill: PlannerPrefill | null;
  readonly initialUrlPlan?: UrlPlanParams | null;
  readonly onOpenMapZone: (zoneId: string) => void;
  readonly onOpenMemoWithPlan: (plan: Omit<MemoPrefill, 'token'>) => void;
  readonly onBackHome?: () => void;
}

export default function CongestionPlanner({
  datasets,
  forecastWeather,
  live,
  prefill,
  initialUrlPlan = null,
  onOpenMapZone,
  onOpenMemoWithPlan,
  onBackHome,
}: CongestionPlannerProps) {
  const { history, historyError, schedule, scheduleError, transferParking, upcomingEvents, model } = datasets;
  const today = koreaDate();

  const [date, setDate] = useState(today);
  const [eventId, setEventId] = useState<string | null>(null);
  const [manualVenue, setManualVenue] = useState(VENUES[0].name);
  const [manualEvent, setManualEvent] = useState(true);
  const [audience, setAudience] = useState('');
  const [start, setStart] = useState('19:00');
  const [end, setEnd] = useState('21:30');
  const [weatherMode, setWeatherMode] = useState<'auto' | 'dry' | 'rain'>('auto');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [urlPlanApplied, setUrlPlanApplied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [fieldValidation, setFieldValidation] = useState<FieldValidationSnapshot>(DYNAMIC_DUO_FIELD_VALIDATION);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${import.meta.env.BASE_URL}data/field-validation.json`, { signal: controller.signal })
      .then(res => (res.ok ? res.json() : null))
      .then((payload: Partial<FieldValidationSnapshot> | null) => {
        if (payload && Array.isArray(payload.rows) && payload.rows.length > 0 && typeof payload.exitSummary === 'string') {
          setFieldValidation(payload as FieldValidationSnapshot);
        }
      })
      .catch(() => {
        // Keep static fallback snapshot when offline or file unavailable
      });
    return () => controller.abort();
  }, []);

  // Apply URL deep-link parameters once when schedule is ready (or immediately if no eventId)
  useEffect(() => {
    if (!initialUrlPlan || urlPlanApplied) return;
    if (initialUrlPlan.eventId && !schedule && !scheduleError) return;

    if (initialUrlPlan.weatherMode) setWeatherMode(initialUrlPlan.weatherMode);
    if (initialUrlPlan.start) setStart(initialUrlPlan.start);
    if (initialUrlPlan.end) setEnd(initialUrlPlan.end);

    if (initialUrlPlan.eventId) {
      const matchedEvent = upcomingEvents.find(event => event.id === initialUrlPlan.eventId);
      if (matchedEvent) {
        setEventId(matchedEvent.id);
        setDate(initialUrlPlan.date ?? (matchedEvent.startDate >= today ? matchedEvent.startDate : today));
        setUrlPlanApplied(true);
        return;
      }
    }

    setEventId('');
    if (initialUrlPlan.venue) setManualVenue(initialUrlPlan.venue);
    if (initialUrlPlan.hasEvent !== undefined) setManualEvent(initialUrlPlan.hasEvent);
    if (initialUrlPlan.date) setDate(initialUrlPlan.date);
    setUrlPlanApplied(true);
  }, [initialUrlPlan, urlPlanApplied, schedule, scheduleError, upcomingEvents, today]);

  // Initial default selection: next upcoming KSPO DOME concert, or ongoing event during evaluation dates
  useEffect(() => {
    if (prefill || initialUrlPlan || eventId !== null || !upcomingEvents.length) return;
    const nextDate = upcomingEvents.find(event => event.startDate > today)?.startDate;
    const candidates = nextDate
      ? upcomingEvents.filter(event => event.startDate === nextDate)
      : upcomingEvents;
    const next = candidates.find(event => event.venue.includes('KSPO DOME')) || candidates[0];
    if (next) {
      setEventId(next.id);
      setDate(next.startDate >= today ? next.startDate : today);
    }
  }, [prefill, initialUrlPlan, eventId, today, upcomingEvents]);

  // Apply external navigation prefill from Map / QuickGuide -> Planner
  useEffect(() => {
    if (!prefill) return;
    setAudience('');
    if (!prefill.hasEvent) {
      setEventId('');
      setManualVenue(prefill.venueName);
      setManualEvent(false);
      if (prefill.date) setDate(prefill.date);
      setShowAdvanced(false);
      return;
    }
    if (prefill.eventId) {
      const exact = upcomingEvents.find(event => event.id === prefill.eventId);
      if (exact) {
        setEventId(exact.id);
        setDate(prefill.date ?? (exact.startDate >= today ? exact.startDate : today));
        setShowAdvanced(false);
        return;
      }
    }
    const match = upcomingEvents.find(event => event.venue.includes(prefill.venueName));
    if (match) {
      setEventId(match.id);
      setDate(prefill.date ?? (match.startDate >= today ? match.startDate : today));
      setShowAdvanced(false);
    } else {
      setEventId('');
      setManualVenue(prefill.venueName);
      setManualEvent(true);
      if (prefill.date) setDate(prefill.date);
      setShowAdvanced(true);
    }
  }, [prefill, today, upcomingEvents]);

  const activeEvent = upcomingEvents.find(event => event.id === eventId);
  const sameDayEvents = upcomingEvents.filter(
    event => event.id !== eventId && date >= event.startDate && date <= event.endDate,
  );
  const venue = matchVenue(activeEvent?.venue ?? manualVenue);
  const hasEvent = Boolean(activeEvent) || manualEvent;
  const dateIsHoliday = isKoreaHoliday(date);

  const startMinute = parseTimeToMinutes(start);
  const endMinute = parseTimeToMinutes(end);
  const validWindow = Number.isFinite(startMinute) && Number.isFinite(endMinute) && startMinute < endMinute;
  const arrivalHour = Math.floor(startMinute / 60);
  const endHour = Math.ceil(endMinute / 60);

  const autoAudience = useMemo(() => {
    if (!hasEvent) return null;
    const venues = new Set(venue ? [venue] : []);
    for (const event of sameDayEvents) {
      const otherVenue = matchVenue(event.venue);
      if (otherVenue) venues.add(otherVenue);
    }
    const combined = [...venues].reduce((sum, item) => sum + item.typicalAudience, 0);
    return combined > 0 ? combined : null;
  }, [hasEvent, venue, sameDayEvents]);

  const manualAudienceNum = Number(audience);
  const effectiveAudience = manualAudienceNum > 0 ? manualAudienceNum : autoAudience;

  const eventWeather = forecastWeather.weather?.get(`${date}T${hourLabel(arrivalHour)}`);
  const dayHasWeather = forecastWeather.weather?.has(`${date}T00:00`);
  const weatherText = weatherMode !== 'auto'
    ? (weatherMode === 'rain' ? '비 오는 날 가정' : '맑은 날 가정')
    : eventWeather
      ? `${eventWeather.temperature === null ? '' : `${eventWeather.temperature}°C · `}${eventWeather.rain === null ? '강수 예보 없음' : `강수 ${eventWeather.rain} mm`}`
      : dayHasWeather
        ? '기상 예보 자동 반영'
        : forecastWeather.status === 'loading'
          ? '예보 확인 중'
          : '예보 범위 외(날씨 제외)';

  const chart = useMemo(() => {
    if (!model) return [];
    return model.predictDay({
      date,
      hasEvent,
      startMinute,
      endMinute,
      audience: effectiveAudience,
      weatherMode,
      weatherByKey: forecastWeather.weather,
    });
  }, [model, date, hasEvent, startMinute, endMinute, effectiveAudience, weatherMode, forecastWeather.weather]);

  const arrivalPlan = useMemo(
    () => (hasEvent && validWindow ? buildArrivalPlan(chart, date, arrivalHour) : { options: [], best: null }),
    [hasEvent, validWindow, chart, date, arrivalHour],
  );
  const departurePlan = useMemo(
    () => (hasEvent && validWindow ? buildDeparturePlan(chart, endHour) : { options: [], best: null }),
    [hasEvent, validWindow, chart, endHour],
  );

  const dayPeak = useMemo(() => findPeakPoint(chart), [chart]);
  const visitPeak = useMemo(
    () =>
      hasEvent && validWindow
        ? findPeakPoint(chart, { startHour: Math.max(0, arrivalHour - 3), endHour: Math.min(23, endHour + 2) })
        : dayPeak,
    [hasEvent, validWindow, chart, arrivalHour, endHour, dayPeak],
  );

  const focusPoint = useMemo(() => {
    if (hasEvent && arrivalPlan.best) {
      return {
        label: `추천 도착 시각 (${arrivalPlan.best.time}) 예상 남은 자리`,
        cars: arrivalPlan.best.cars,
        available: arrivalPlan.best.available,
      };
    }
    if (visitPeak && visitPeak.cars !== null && visitPeak.available !== null) {
      return {
        label: `가장 붐비는 시각 (${visitPeak.time}) 예상 남은 자리`,
        cars: visitPeak.cars,
        available: visitPeak.available,
      };
    }
    return null;
  }, [hasEvent, arrivalPlan.best, visitPeak]);

  const focusBadge = focusPoint ? classifyCongestion(focusPoint.cars, CAPACITY.parkTotal) : null;
  const peakBadge = visitPeak && visitPeak.cars !== null ? classifyCongestion(visitPeak.cars, CAPACITY.parkTotal) : null;

  const eventBadges = useMemo(() => {
    const badges = new Map<string, CongestionStatus>();
    if (!model) return badges;
    for (const event of upcomingEvents) {
      const peak = computeEventPeakBadge(
        (hour, cond) => model.predictHour(hour, cond),
        event,
        upcomingEvents,
        today,
      );
      if (peak) {
        badges.set(event.id, peak.badge);
      }
    }
    return badges;
  }, [model, upcomingEvents, today]);

  const savedFeeProfile = useMemo(() => parkingMemoStore.read(), []);
  const activeVehicle = savedFeeProfile?.vehicle ?? 'small';
  const activeDiscount = savedFeeProfile?.discount ?? false;

  const departureFeeImpact = useMemo(() => {
    if (
      !hasEvent ||
      !arrivalPlan.best ||
      departurePlan.options.length < 2 ||
      !departurePlan.best ||
      departurePlan.best.offset <= 0
    ) {
      return null;
    }
    return evaluateDelayedDepartureFee({
      date,
      entryTime: arrivalPlan.best.time,
      immediateOption: departurePlan.options[0],
      delayedOption: departurePlan.best,
      vehicle: activeVehicle,
      halfDiscount: activeDiscount,
    });
  }, [hasEvent, arrivalPlan.best, departurePlan.options, departurePlan.best, date, activeVehicle, activeDiscount]);

  const currentHour = koreaHour();
  const todayChartPoint = date === today ? chart.find(item => item.hour === currentHour) : undefined;
  const liveReference =
    date === today && live.reading && todayChartPoint && todayChartPoint.cars !== null
      ? buildLiveForecastReference(live.reading.cars, todayChartPoint.cars)
      : null;

  function handleSelectEvent(id: string) {
    setEventId(id);
    setAudience('');
    if (id === '') {
      setShowAdvanced(true);
    } else {
      const next = upcomingEvents.find(event => event.id === id);
      if (next) setDate(next.startDate >= today ? next.startDate : today);
    }
  }

  function handleSelectShowtime(nextStart: string, nextEnd: string) {
    setStart(nextStart);
    setEnd(nextEnd);
  }

  function handleCopyShareLink() {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams();
    params.set('tab', 'planner');
    params.set('date', date);
    params.set('weather', weatherMode);
    if (activeEvent) {
      params.set('event', activeEvent.id);
    } else {
      params.set('venue', manualVenue);
      params.set('hasEvent', hasEvent ? '1' : '0');
    }
    if (hasEvent) {
      params.set('start', start);
      params.set('end', end);
    }
    const shareUrl = `${window.location.origin}${window.location.pathname}?${params.toString()}`;
    navigator.clipboard
      ?.writeText(shareUrl)
      .then(() => {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2500);
      })
      .catch(() => {
        window.history.replaceState({ ...window.history.state, page: 'planner' }, '', `?${params.toString()}`);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2500);
      });
  }

  function handleDownloadCalendar() {
    const startTime = hasEvent && arrivalPlan.best ? arrivalPlan.best.time : hasEvent ? start : '13:00';
    const endTime = hasEvent && departurePlan.best ? departurePlan.best.time : hasEvent ? end : '16:00';
    const title = activeEvent
      ? `[올팍 주차] ${activeEvent.title}`
      : hasEvent
        ? `[올팍 주차] ${manualVenue} 방문`
        : '[올팍 주차] 올림픽공원 방문';
    const location = venue ? `올림픽공원 ${venue.name} (${venue.gate} · ${venue.area})` : '올림픽공원 주차장';
    const description = focusPoint
      ? `추천 진입: ${location}\n예상 남은 자리: ${formatRemainingSpots(focusPoint.cars)} (${weatherText})`
      : `추천 진입: ${location}`;
    const ics = buildCalendarIcs({ title, location, description, date, startTime, endTime });
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `olpark-parking-${date}.ics`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }

  function handleSendToMemo() {
    const entryTime = hasEvent && arrivalPlan.best ? arrivalPlan.best.time : hasEvent ? start : '13:00';
    const exitTime = hasEvent && departurePlan.best ? departurePlan.best.time : hasEvent ? end : '16:00';
    const zoneOpt = ZONE_PICKER_OPTIONS.find(opt => opt.id === venue?.zoneId) ?? ZONE_PICKER_OPTIONS[1];
    onOpenMemoWithPlan({
      lotName: zoneOpt.label,
      entry: `${date}T${entryTime}`,
      exit: `${date}T${exitTime}`,
      notes: activeEvent ? `${activeEvent.title} (${venue?.gate ?? ''})` : `${manualVenue} 방문`,
    });
  }

  return (
    <div className="planner-page">
      <div className="page-heading">
        <div>
          {onBackHome && (
            <button type="button" className="back-home-btn" onClick={onBackHome}>
              <ArrowLeft size={14} aria-hidden="true" /> 길잡이 · 지도로 돌아가기
            </button>
          )}
          <h1>방문 혼잡도 예측</h1>
          <p className="page-sub">공연과 날씨만 고르면 예상 남은 자리와 추천 도착·출차 시간을 바로 보여드려요.</p>
        </div>
        <div className="planner-share-actions">
          <button type="button" className="secondary share-action-btn" onClick={handleCopyShareLink}>
            {copiedLink ? <Check size={14} aria-hidden="true" /> : <Share2 size={14} aria-hidden="true" />}
            <span>{copiedLink ? '링크를 복사했어요' : '일정 공유'}</span>
          </button>
          <button type="button" className="secondary share-action-btn" onClick={handleDownloadCalendar}>
            <CalendarPlus size={14} aria-hidden="true" />
            <span>캘린더 저장</span>
          </button>
        </div>
      </div>

      <VisitConditionBar
        upcomingEvents={upcomingEvents}
        eventBadges={eventBadges}
        schedule={schedule}
        scheduleError={scheduleError}
        activeEvent={activeEvent}
        sameDayEvents={sameDayEvents}
        eventId={eventId}
        onSelectEvent={handleSelectEvent}
        date={date}
        today={today}
        dateIsHoliday={dateIsHoliday}
        onChangeDate={setDate}
        weatherMode={weatherMode}
        onChangeWeatherMode={setWeatherMode}
        weatherText={weatherText}
        showAdvanced={showAdvanced}
        onToggleAdvanced={() => setShowAdvanced(prev => !prev)}
        manualVenue={manualVenue}
        onChangeManualVenue={setManualVenue}
        manualEvent={manualEvent}
        onChangeManualEvent={setManualEvent}
        hasEvent={hasEvent}
        start={start}
        onChangeStart={setStart}
        end={end}
        onChangeEnd={setEnd}
        validWindow={validWindow}
        audience={audience}
        onChangeAudience={setAudience}
        autoAudience={autoAudience}
        effectiveAudience={effectiveAudience}
        manualAudienceNum={manualAudienceNum}
        venue={venue}
        onSelectShowtime={handleSelectShowtime}
      />

      {liveReference && live.reading && (
        <div className="live-calibration-bar" role="region" aria-label="실시간 3개문과 공원 전체 예측 병행 참고">
          <span className="live-calibration-dot" aria-hidden="true" />
          <span>
            <strong>실시간 3개문 (2,200면):</strong>{' '}
            {formatNumber(liveReference.liveCars)}대 ({liveReference.liveStatus.label} · {formatClock(live.reading.checkedAt)} 조회)
            {' · '}
            <strong>공원 전체 예측 ({hourLabel(currentHour)} · 2,800면):</strong>{' '}
            약 {formatNumber(liveReference.predictedParkCars)}대 ({liveReference.predictedStatus.label})
            {visitPeak ? ` · 최대 혼잡 ${visitPeak.time}` : ''}
            {' '}({liveReference.scopeNotice})
          </span>
        </div>
      )}

      {focusPoint && focusBadge && visitPeak && peakBadge && (
        <section className="hero-live-card forecast-hero" aria-label="예상 남은 자리 요약">
          <div className="hero-live-spot">
            <span className="hero-spot-label">{focusPoint.label}</span>
            <div className="hero-spot-value">
              <strong>{focusPoint.available === 0 ? '만차 예상' : formatNumber(focusPoint.available)}</strong>
              {focusPoint.available > 0 && <em>자리</em>}
              <span className={`congestion-badge ${focusBadge.tone}`}>{focusBadge.label}</span>
            </div>
            <div className="occupancy-bar large" aria-hidden="true">
              <i className={focusBadge.tone} style={{ width: `${focusBadge.ratio}%` }} />
            </div>
            <span className="hero-mini-meta">
              예상 주차 {formatNumber(focusPoint.cars)}대 / 전체 공원 기준 {formatNumber(CAPACITY.parkTotal)}면 ({focusBadge.ratio}% 점유)
            </span>
          </div>

          <div className="forecast-hero-sub">
            <div className="sub-spot-box">
              <span>{hasEvent ? '방문 시간대 최대 혼잡' : '하루 중 최대 혼잡'} ({visitPeak.time})</span>
              <strong className={peakBadge.tone}>
                {visitPeak.available === 0 ? '만차 예상' : `약 ${formatNumber(visitPeak.available!)}자리 남음`}
              </strong>
              <small>예상 주차 {formatNumber(visitPeak.cars!)}대 · {peakBadge.label}</small>
            </div>
            {venue && (
              <div className="sub-spot-box">
                <span>추천 출입문 · 구역</span>
                <strong>{venue.gate} · {venue.area}</strong>
                <small>도보 {venue.walk}</small>
              </div>
            )}
          </div>
        </section>
      )}

      <ForecastChartPanel
        chart={chart}
        hasData={Boolean(dayPeak)}
        historyLoaded={Boolean(history)}
        historyError={historyError}
        date={date}
        dateIsHoliday={dateIsHoliday}
        hasEvent={hasEvent}
        validWindow={validWindow}
        arrivalHour={arrivalHour}
        endHour={endHour}
        currentHour={date === today ? currentHour : null}
      />

      <section className="plan-grid" aria-label="도착, 진입 경로 및 출차 비교">
        <article className="plan-card">
          <h3>언제 도착하면 좋을까?</h3>
          <strong>{arrivalPlan.best ? `${arrivalPlan.best.time} 전후 · ${formatRemainingSpots(arrivalPlan.best.cars)}` : '—'}</strong>
          {arrivalPlan.options.length > 0 ? (
            <ul className="compare-list">
              {arrivalPlan.options.map(item => (
                <li key={item.time} data-best={arrivalPlan.best?.time === item.time}>
                  <span>{item.time} ({item.offset}시간 전)</span>
                  <strong>{formatRemainingSpots(item.cars)} 남음</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p>공연 시작 시각을 입력하면 1~3시간 전 남은 자리를 비교해 드립니다.</p>
          )}
        </article>

        <article className="plan-card">
          <h3>어느 문으로 들어갈까?</h3>
          <strong>{venue ? `${venue.gate} · ${venue.area}` : '—'}</strong>
          {venue && (
            <>
              <p>공연장까지 도보 {venue.walk} · 혼잡 시 {venue.alternate}</p>
              <button type="button" className="link-button" onClick={() => onOpenMapZone(venue.zoneId)}>
                지도에서 {venue.area} 위치 보기 <ArrowRight size={14} aria-hidden="true" />
              </button>
            </>
          )}
        </article>

        <article className="plan-card">
          <h3>출차 시간대별 주차 여유</h3>
          <strong>{departurePlan.best ? `${departurePlan.best.time} (${departurePlan.best.label})` : '—'}</strong>
          {departurePlan.options.length > 0 ? (
            <ul className="compare-list">
              {departurePlan.options.map((item, idx) => {
                const moreSpots = idx === 0 ? 0 : item.available - departurePlan.options[0].available;
                return (
                  <li key={item.time} data-best={departurePlan.best?.time === item.time}>
                    <span>{item.time} ({item.label})</span>
                    <strong>{formatRemainingSpots(item.cars)}{moreSpots > 0 ? ` (+${formatNumber(moreSpots)})` : ''}</strong>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>비교 가능한 시간대 없음</p>
          )}
          {departureFeeImpact && (
            <p className="fee-impact-note" data-free={departureFeeImpact.alreadyCapped}>
              {(() => {
                const vehicleLabel = `${FEE_POLICIES[activeVehicle].label}${activeDiscount ? ' · 50% 감면' : ''}`;
                return departureFeeImpact.alreadyCapped
                  ? `${vehicleLabel} ${departureFeeImpact.entryTime} 입차 시 종료 직후(${departureFeeImpact.immediateTime})에 이미 일 최대요금(${formatNumber(departureFeeImpact.immediateFee)}원)을 채워요 → 근처에서 쉬다 ${departureFeeImpact.delayedTime}에 나가도 추가 주차비 0원!`
                  : `${vehicleLabel} ${departureFeeImpact.entryTime} 입차 → ${departureFeeImpact.delayedTime} 출차 시 주차비 +${formatNumber(departureFeeImpact.extraFee)}원 추가 (예상 총 ${formatNumber(departureFeeImpact.delayedFee)}원)`;
              })()}
            </p>
          )}
          <button type="button" className="link-button" onClick={handleSendToMemo}>
            <Ticket size={14} aria-hidden="true" /> 이 일정으로 요금 계산하기 <ArrowRight size={14} aria-hidden="true" />
          </button>
          <p>공원 전체 잔여 추정 · 출차 대기시간 미제공</p>
          <p><a href={SOURCES.parkHours} target="_blank" rel="noreferrer">정규 출차</a> · 동2문 24시간 · 북2·남2문 22:30까지</p>
        </article>
      </section>

      <TransferParkingPanel
        dataset={transferParking}
        date={date}
        dateIsHoliday={dateIsHoliday}
        targetHour={hasEvent && arrivalPlan.best ? Number(arrivalPlan.best.time.slice(0, 2)) : (visitPeak?.hour ?? 15)}
        defaultStayHours={hasEvent && validWindow ? Math.max(3, Math.min(6, Math.round((endMinute - startMinute + 90) / 60))) : 4}
        peakRatio={peakBadge?.ratio ?? 0}
        venueName={venue?.name ?? manualVenue}
        hasEvent={hasEvent}
      />

      <section className="panel field-validation-panel" aria-label="2026-11-28 다이나믹 듀오 콘서트 현장 실측 비교">
        <div className="field-validation-head">
          <div>
            <h2>현장 실측 vs 예측 비교 · {fieldValidation.date}</h2>
            <p className="muted">{fieldValidation.eventTitle}</p>
          </div>
          <span className="qg-model-tag">{fieldValidation.sampleWindow}</span>
        </div>

        <div className="field-table-wrap">
          <table className="field-validation-table">
            <thead>
              <tr>
                <th>시간대</th>
                <th>3개문 실측 평균 (2,200면)</th>
                <th>실측 점유율</th>
                <th>전체 예측 (2,800면)</th>
                <th>예측 점유율</th>
                <th>표본</th>
              </tr>
            </thead>
            <tbody>
              {fieldValidation.rows.map(row => (
                <tr key={row.hourLabel}>
                  <td>
                    {row.hourLabel}
                    <span className="field-phase-tag" data-phase={row.phase}>{row.phase}</span>
                  </td>
                  <td>{formatNumber(row.liveAvgCars)}대</td>
                  <td>{row.liveAvgCars > CAPACITY.liveThreeGates ? '기준 면수 초과' : `${row.liveRatioPct}%`}</td>
                  <td>{formatNumber(row.predictedParkCars)}대</td>
                  <td>{row.predictedRatioPct}%</td>
                  <td>{row.samples}건</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <ul className="field-takeaways">
          <li><strong>시간대 흐름:</strong> {fieldValidation.trendSummary}</li>
          <li><strong>혼잡 수준:</strong> {fieldValidation.levelSummary}</li>
          <li><strong>출차 구간 (20~23시):</strong> {fieldValidation.exitSummary}</li>
        </ul>
      </section>

      <ModelValidationPanel model={model} />
    </div>
  );
}
