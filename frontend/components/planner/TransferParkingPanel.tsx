import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Info, TrainFront } from 'lucide-react';
import { formatNumber, hourLabel, isWeekendDay } from '../../domain/calendar';
import { kakaoMapSearchUrl, naverMapSearchUrl, SOURCES } from '../../domain/constants';
import {
  recommendTransferLots,
  shouldHighlightTransfer,
  SUBWAY_ROUND_TRIP_FARE,
  TRANSFER_CORRIDORS,
  type TransferCorridor,
  type TransferParkingDataset,
} from '../../domain/transferParking';

const MONGCHON_VENUES = new Set(['K-아트홀', '우리금융아트홀', '소마미술관', '평화의 광장']);
const STAY_HOUR_OPTIONS = [3, 4, 5, 6] as const;
const PASSENGER_OPTIONS = [1, 2, 3, 4] as const;

function clampStayOption(hours: number): (typeof STAY_HOUR_OPTIONS)[number] {
  if (hours <= 3) return 3;
  if (hours === 4) return 4;
  if (hours === 5) return 5;
  return 6;
}

function formatSignedRate(value: number): string {
  const rounded = Math.round(value);
  if (rounded > 0) return `+${rounded}`;
  return String(rounded);
}

interface TransferParkingPanelProps {
  readonly dataset: TransferParkingDataset | null;
  readonly date: string;
  readonly dateIsHoliday: boolean;
  readonly targetHour: number;
  readonly defaultStayHours: number;
  readonly peakRatio: number;
  readonly venueName: string;
  readonly hasEvent: boolean;
}

export function TransferParkingPanel({
  dataset,
  date,
  dateIsHoliday,
  targetHour,
  defaultStayHours,
  peakRatio,
  venueName,
  hasEvent,
}: TransferParkingPanelProps) {
  const [stayHours, setStayHours] = useState<(typeof STAY_HOUR_OPTIONS)[number]>(() => clampStayOption(defaultStayHours));
  const [applyTransitDiscount, setApplyTransitDiscount] = useState(true);
  const [corridor, setCorridor] = useState<TransferCorridor>('all');
  const [includeSubwayFare, setIncludeSubwayFare] = useState(true);
  const [passengers, setPassengers] = useState<number>(1);

  useEffect(() => {
    setStayHours(clampStayOption(defaultStayHours));
  }, [defaultStayHours]);

  const isWeekendOrHoliday = dateIsHoliday || isWeekendDay(date);
  const preferMongchon = MONGCHON_VENUES.has(venueName);
  const urgent = shouldHighlightTransfer(peakRatio);

  const recommendations = useMemo(() => {
    if (!dataset) return [];
    return recommendTransferLots({
      dataset,
      isWeekendOrHoliday,
      targetHour,
      visitMinutes: stayHours * 60,
      applyTransitDiscount,
      preferMongchon,
      corridor,
      includeSubwayFare,
      passengers,
    });
  }, [dataset, isWeekendOrHoliday, targetHour, stayHours, applyTransitDiscount, preferMongchon, corridor, includeSubwayFare, passengers]);

  if (!dataset || !recommendations.length) return null;

  const hour = Math.min(23, Math.max(0, Math.floor(targetHour)));
  const dayTypeLabel = isWeekendOrHoliday ? '주말·공휴일' : '평일';
  const cheonhoOverflow = dataset.lots.find(item => item.id === 'cheonho')?.parkOverflowPeak;
  const bokjeongOverflow = dataset.lots.find(item => item.id === 'bokjeong')?.parkOverflowPeak;

  return (
    <section
      className="panel transfer-panel"
      data-urgent={urgent}
      aria-label="인근 공영주차장 환승 추천"
    >
      <div className="transfer-head">
        <div className="transfer-title-group">
          <div className="transfer-badges">
            <span className="fusion-pill">주변 공영주차장 + 지하철 환승 (서울시설공단 데이터)</span>
            {urgent && <span className="urgent-pill">혼잡도 {peakRatio}%↑ 대안 권장</span>}
          </div>
          <h2>
            <TrainFront size={19} aria-hidden="true" />
            {urgent
              ? '공원 주차장이 꽉 찰 시간대예요 · 지하철 1~3정거장 환승 주차 추천'
              : hasEvent
                ? '공연 날 주차장 돌기 싫다면 · 주변 공영주차장 환승 비교'
                : '올림픽공원 주변 서울시설공단 공영주차장 환승 비교'}
          </h2>
          <p className="transfer-sub">
            {dayTypeLabel} {hourLabel(hour)} 입차 기준 · 서울시설공단 시간대별 실측 입·출차 흐름과 50% 대중교통 환승 할인을 함께 비교했어요.
          </p>
        </div>

        <div className="transfer-controls">
          <div className="transfer-stay-group" role="group" aria-label="예상 주차 시간">
            {STAY_HOUR_OPTIONS.map(hours => (
              <button
                key={hours}
                type="button"
                className="transfer-stay-pill"
                aria-pressed={stayHours === hours}
                onClick={() => setStayHours(hours)}
              >
                {hours}시간
              </button>
            ))}
          </div>
          <div className="transfer-stay-group" role="group" aria-label="동승 인원">
            {PASSENGER_OPTIONS.map(count => (
              <button
                key={count}
                type="button"
                className="transfer-stay-pill"
                aria-pressed={passengers === count}
                onClick={() => setPassengers(count)}
              >
                {count}명
              </button>
            ))}
          </div>
          <label className="check transfer-discount-check">
            <input
              type="checkbox"
              checked={applyTransitDiscount}
              onChange={event => setApplyTransitDiscount(event.target.checked)}
            />
            <span>대중교통 환승 50% 할인 적용</span>
          </label>
          <label className="check transfer-discount-check">
            <input
              type="checkbox"
              checked={includeSubwayFare}
              onChange={event => setIncludeSubwayFare(event.target.checked)}
            />
            <span>지하철 왕복 운임 {passengers}인 포함 (+{formatNumber(SUBWAY_ROUND_TRIP_FARE * passengers)}원)</span>
          </label>
        </div>
      </div>

      <div className="corridor-chips" role="group" aria-label="진입 방면 필터">
        <span className="corridor-label">내 진입 방면</span>
        {TRANSFER_CORRIDORS.map(item => (
          <button
            key={item.id}
            type="button"
            className="corridor-chip"
            aria-pressed={corridor === item.id}
            onClick={() => setCorridor(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="transfer-grid">
        {recommendations.map((item, index) => {
          const isBest = index === 0;
          const displayCost = includeSubwayFare ? item.totalCost : item.fee.finalFee;
          const displaySavings = includeSubwayFare ? item.totalSavingsVsPark : item.savingsVsPark;
          return (
            <article key={item.lot.id} className="transfer-card" data-best={isBest}>
              <div className="transfer-card-top">
                <div>
                  <div className="transfer-name-row">
                    <h3>{item.lot.name}</h3>
                    {item.corridorMatch && <span className="corridor-match-pill">진입 방면 추천</span>}
                    {isBest && <span className="best-pick-pill">가장 추천</span>}
                  </div>
                  <p className="transfer-meta-line">
                    {formatNumber(item.lot.capacity)}면 · {item.meta.grade} · {item.meta.corridor}
                  </p>
                </div>
                <span className={`flow-pill ${item.flow.tone}`}>{item.flow.label}</span>
              </div>

              <div className="transfer-stats">
                <div className="transfer-stat-row">
                  <span>{dayTypeLabel} {hourLabel(hour)} 평균 입·출차</span>
                  <strong>
                    입차 {Math.round(item.avgIn)}대 · 출차 {Math.round(item.avgOut)}대 (순 {formatSignedRate(item.flow.net)}대/h)
                  </strong>
                </div>
                <div className="transfer-stat-row">
                  <span>지하철 이동</span>
                  <strong>
                    {item.route.station} {item.route.stops}정거장 · 약 {item.route.rideMinutes}분
                  </strong>
                </div>
              </div>

              <div className="transfer-fee-box">
                <div>
                  <span className="transfer-fee-label">
                    {stayHours}시간 예상 {includeSubwayFare ? `${passengers}인 총비용` : '주차 요금'}
                    {item.fee.discountApplied
                      ? ' (환승 50% 적용)'
                      : !item.meta.transitDiscountEligible
                        ? ' (1급지 환승할인 제외 가능)'
                        : ''}
                    {includeSubwayFare ? ` · 지하철 왕복 ${passengers}인 ${formatNumber(item.subwayFare)}원 포함` : ''}
                  </span>
                  <div className="transfer-fee-values">
                    <strong>{formatNumber(displayCost)}원</strong>
                    {item.fee.discountApplied && item.fee.regularFee > item.fee.finalFee && (
                      <span className="transfer-fee-strike">{formatNumber(item.fee.regularFee + item.subwayFare)}원</span>
                    )}
                  </div>
                </div>
                <span className={`transfer-diff-pill ${displaySavings > 0 ? 'save' : 'compare'}`}>
                  {displaySavings > 0
                    ? `공원 소형 대비 -${formatNumber(displaySavings)}원`
                    : displaySavings === 0
                      ? '공원 소형과 동일'
                      : `공원 대비 +${formatNumber(Math.abs(displaySavings))}원`}
                </span>
              </div>

              <div className="transfer-nav-links" aria-label={`${item.lot.name} 지도 앱 길찾기`}>
                <a href={naverMapSearchUrl(item.lot.name)} target="_blank" rel="noreferrer">
                  네이버지도 <ArrowUpRight size={13} aria-hidden="true" />
                </a>
                <a href={kakaoMapSearchUrl(item.lot.name)} target="_blank" rel="noreferrer">
                  카카오맵 <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              </div>
            </article>
          );
        })}
      </div>

      <div className="transfer-footer">
        <p className="transfer-scope-note">
          <Info size={14} aria-hidden="true" />
          <span>
            <strong>실측 교차 분석 ({dataset.period.start} ~ {dataset.period.end}, {dataset.period.days}일):</strong>{' '}
            {cheonhoOverflow && bokjeongOverflow
              ? `2025년 올림픽공원 만차 공연일 중 교차 분석한 ${dataset.overlapSummary.overflowDays}일(${dataset.overlapSummary.window})에는 천호역 순 ${formatSignedRate(cheonhoOverflow.net)}대/h, 복정역 순 ${formatSignedRate(bokjeongOverflow.net)}대/h로 출차가 입차보다 많았습니다. `
              : ''}
            본 데이터는 시간대별 차량 흐름 통계이며 실제 빈자리·진입 대기시간은 별도 관측이 필요합니다. 환승 할인은 대중교통 하차 후 30분 이내 동일 교통카드 정산 시 적용됩니다(지하철 운임 별도).
          </span>
        </p>
        <a href={SOURCES.seoulParking} target="_blank" rel="noreferrer">
          서울시설공단 공영주차장 안내 <ArrowUpRight size={13} aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}
