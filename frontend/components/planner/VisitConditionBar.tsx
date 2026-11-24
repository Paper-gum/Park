import { useState } from 'react';
import { ArrowUpRight, ChevronDown, ChevronUp, CloudSun, SlidersHorizontal } from 'lucide-react';
import { formatNumber, koreaDate, shortDate } from '../../domain/calendar';
import type { CongestionStatus } from '../../domain/congestion';
import { eventLink, SOURCES, VENUES } from '../../domain/constants';
import type { VenueInfo } from '../../domain/constants';
import type { EventScheduleDataset, OfficialEvent } from '../../services/apiClient';

const SHOWTIME_PRESETS = [
  ['14:00', '16:30', '14:00 낮'],
  ['17:00', '19:30', '17:00 오후'],
  ['19:00', '21:30', '19:00 저녁'],
] as const;

function shortenTitle(title: string) {
  const cleaned = title.replace(/^\[[^\]]+\]\s*/, '').replace(/^20\d\d(?:-2\d)?\s*/, '').trim();
  return cleaned.length > 16 ? `${cleaned.slice(0, 15)}…` : cleaned;
}

interface VisitConditionBarProps {
  readonly upcomingEvents: readonly OfficialEvent[];
  readonly eventBadges: ReadonlyMap<string, CongestionStatus>;
  readonly schedule: EventScheduleDataset | null;
  readonly scheduleError: boolean;
  readonly activeEvent: OfficialEvent | undefined;
  readonly sameDayEvents: readonly OfficialEvent[];
  readonly eventId: string | null;
  readonly onSelectEvent: (id: string) => void;
  readonly date: string;
  readonly today: string;
  readonly dateIsHoliday: boolean;
  readonly onChangeDate: (next: string) => void;
  readonly weatherMode: 'auto' | 'dry' | 'rain';
  readonly onChangeWeatherMode: (mode: 'auto' | 'dry' | 'rain') => void;
  readonly weatherText: string;
  readonly showAdvanced: boolean;
  readonly onToggleAdvanced: () => void;
  readonly manualVenue: string;
  readonly onChangeManualVenue: (venue: string) => void;
  readonly manualEvent: boolean;
  readonly onChangeManualEvent: (checked: boolean) => void;
  readonly hasEvent: boolean;
  readonly start: string;
  readonly onChangeStart: (time: string) => void;
  readonly end: string;
  readonly onChangeEnd: (time: string) => void;
  readonly validWindow: boolean;
  readonly audience: string;
  readonly onChangeAudience: (val: string) => void;
  readonly autoAudience: number | null;
  readonly effectiveAudience: number | null;
  readonly manualAudienceNum: number;
  readonly venue: VenueInfo | undefined;
  readonly onSelectShowtime: (start: string, end: string) => void;
}

export function VisitConditionBar(props: VisitConditionBarProps) {
  const {
    upcomingEvents, eventBadges, schedule, scheduleError, activeEvent, sameDayEvents, eventId, onSelectEvent,
    date, today, dateIsHoliday, onChangeDate, weatherMode, onChangeWeatherMode, weatherText,
    showAdvanced, onToggleAdvanced, manualVenue, onChangeManualVenue, manualEvent, onChangeManualEvent,
    hasEvent, start, onChangeStart, end, onChangeEnd, validWindow, audience, onChangeAudience,
    autoAudience, effectiveAudience, manualAudienceNum, venue, onSelectShowtime,
  } = props;

  const [expandedEvents, setExpandedEvents] = useState(false);
  const COLLAPSED_LIMIT = 5;
  const visibleEvents = (() => {
    if (expandedEvents || upcomingEvents.length <= COLLAPSED_LIMIT) return upcomingEvents;
    const base = upcomingEvents.slice(0, COLLAPSED_LIMIT);
    if (activeEvent && !base.some(item => item.id === activeEvent.id)) {
      return [...base.slice(0, COLLAPSED_LIMIT - 1), activeEvent];
    }
    return base;
  })();
  const hiddenCount = Math.max(0, upcomingEvents.length - visibleEvents.length);

  return (
    <section className="panel condition-bar" aria-label="방문 조건 간편 선택">
      <div className="condition-row-top">
        <div className="condition-events">
          <div className="condition-label-row">
            <span className="condition-label">1. 공연 선택</span>
            <span className="muted">
              {scheduleError ? '일정 조회 실패' : schedule ? `${koreaDate(Date.parse(schedule.fetchedAt))} 기준` : '조회 중'} ·{' '}
              <a href={activeEvent ? eventLink(activeEvent.id) : SOURCES.events} target="_blank" rel="noreferrer">
                {activeEvent ? '상세' : '공식 일정'} <ArrowUpRight size={13} aria-hidden="true" />
              </a>
            </span>
          </div>
          <div className="event-chips">
            {visibleEvents.map(event => {
              const chipBadge = eventBadges.get(event.id);
              return (
                <button
                  key={event.id}
                  type="button"
                  className="event-chip"
                  aria-pressed={eventId === event.id}
                  onClick={() => onSelectEvent(event.id)}
                >
                  <strong>{shortDate(event.startDate)}</strong>
                  <span>{shortenTitle(event.title)}</span>
                  {chipBadge && (
                    <span className={`chip-status ${chipBadge.tone}`}>
                      <i className="chip-dot" aria-hidden="true" />
                      {chipBadge.tone === 'full' ? '만차' : chipBadge.label}
                    </span>
                  )}
                </button>
              );
            })}
            {upcomingEvents.length > COLLAPSED_LIMIT && (
              <button
                type="button"
                className="event-chip event-more-chip"
                onClick={() => setExpandedEvents(prev => !prev)}
              >
                {expandedEvents ? '접기' : `+${hiddenCount}개 더보기`}
              </button>
            )}
            <button
              type="button"
              className="event-chip manual"
              aria-pressed={eventId === ''}
              onClick={() => onSelectEvent('')}
            >
              <strong>직접 입력</strong>
              <span>일반 방문·기타</span>
            </button>
          </div>
        </div>
      </div>

      <div className="condition-row-bottom">
        <label className="compact-field">
          <span>2. 방문 날짜 {dateIsHoliday && <em className="holiday-tag">공휴일 반영</em>}</span>
          <input
            type="date"
            value={date}
            min={activeEvent && activeEvent.startDate > today ? activeEvent.startDate : today}
            max={activeEvent?.endDate}
            onChange={e => { if (e.target.value && e.target.validity.valid) onChangeDate(e.target.value); }}
            required
          />
        </label>

        <div className="compact-field">
          <span>3. 날씨 조건</span>
          <div className="weather-segment" role="group" aria-label="날씨 조건 선택">
            <button type="button" aria-pressed={weatherMode === 'auto'} onClick={() => onChangeWeatherMode('auto')}>자동 예보</button>
            <button type="button" aria-pressed={weatherMode === 'dry'} onClick={() => onChangeWeatherMode('dry')}>맑음</button>
            <button type="button" aria-pressed={weatherMode === 'rain'} onClick={() => onChangeWeatherMode('rain')}>비</button>
          </div>
        </div>

        {hasEvent && (
          <div className="compact-field">
            <span>4. 공연 회차</span>
            <div className="showtime-presets" role="group" aria-label="공연 시작 시간 빠른 선택">
              {SHOWTIME_PRESETS.map(([presetStart, presetEnd, label]) => (
                <button
                  key={presetStart}
                  type="button"
                  aria-pressed={start === presetStart && end === presetEnd}
                  onClick={() => onSelectShowtime(presetStart, presetEnd)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="compact-summary-actions">
          <span className="weather-inline"><CloudSun size={15} aria-hidden="true" /> {weatherText}</span>
          <button
            type="button"
            className="secondary detail-toggle"
            aria-expanded={showAdvanced}
            onClick={onToggleAdvanced}
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
            <span>
              {hasEvent ? `계산 기준 ${start}~${end}` : '공연 없음'}
              {hasEvent && effectiveAudience ? ` · ${manualAudienceNum > 0 ? '' : '추정 '}${formatNumber(effectiveAudience)}명` : ''}
            </span>
            {showAdvanced ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {showAdvanced && (
        <div className="advanced-drawer">
          {!activeEvent && (
            <div className="advanced-group">
              <label>목적지
                <select value={manualVenue} onChange={e => onChangeManualVenue(e.target.value)}>
                  {VENUES.map(item => <option key={item.name}>{item.name}</option>)}
                </select>
              </label>
              <label className="check">
                <input type="checkbox" checked={manualEvent} onChange={e => onChangeManualEvent(e.target.checked)} />
                공연·행사 있음
              </label>
            </div>
          )}
          {hasEvent && (
            <div className="advanced-grid">
              <label>공연 시작 (직접 입력)
                <input type="time" value={start} onChange={e => onChangeStart(e.target.value)} required />
              </label>
              <label>공연 종료 (직접 입력)
                <input type="time" value={end} onChange={e => onChangeEnd(e.target.value)} required />
              </label>
              <label>예상 관람객 수 (비우면 자동 추정)
                <input
                  type="number"
                  min="1"
                  max="200000"
                  placeholder={autoAudience ? `자동 ${formatNumber(autoAudience)}명` : '숫자 입력'}
                  value={audience}
                  onChange={e => { if (e.target.validity.valid) onChangeAudience(e.target.value); }}
                />
              </label>
              {venue && (
                <div className="advanced-chip-wrap">
                  <button type="button" className="chip-button" onClick={() => onChangeAudience('')}>
                    자동 추정 사용 ({autoAudience ? `${formatNumber(autoAudience)}명` : `${formatNumber(venue.typicalAudience)}명`})
                  </button>
                </div>
              )}
            </div>
          )}
          {hasEvent && !validWindow && <p className="form-error">종료 시간은 시작 시간보다 늦어야 합니다.</p>}
        </div>
      )}

      {sameDayEvents.length > 0 && (
        <p className="event-notice">
          기간이 겹치는 {activeEvent ? '다른 ' : ''}공연 {sameDayEvents.length}건 · {sameDayEvents.map(event => `${event.venue}(${event.title})`).join(', ')}
          {manualAudienceNum <= 0 && autoAudience ? ` · 관람객 추정 ${formatNumber(autoAudience)}명` : ''}
        </p>
      )}
    </section>
  );
}
