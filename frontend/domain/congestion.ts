import { CAPACITY, matchVenue, type VenueInfo } from './constants.ts';
import { enumerateDates, formatNumber, isKoreaHoliday, parseKoreaDateTime } from './calendar.ts';
import { calculateParkingFee, type VehicleType } from './parkingFee.ts';

export type CongestionTone = 'smooth' | 'normal' | 'busy' | 'full';

export interface CongestionStatus {
  readonly label: string;
  readonly headline: string;
  readonly tone: CongestionTone;
  readonly ratio: number;
}

export interface HourlyChartPoint {
  readonly hour: number;
  readonly time: string;
  readonly cars: number | null;
  readonly available: number | null;
  readonly range: [number, number] | null;
  readonly availableRange: [number, number] | null;
  readonly samples: number | null;
  readonly baseline: number | null;
  readonly baseAvailable: number | null;
}

export interface ArrivalOption {
  readonly offset: number;
  readonly time: string;
  readonly cars: number;
  readonly available: number;
}

export interface DepartureOption {
  readonly offset: number;
  readonly label: string;
  readonly time: string;
  readonly cars: number;
  readonly available: number;
}

export function remainingSpots(cars: number, capacity: number = CAPACITY.parkTotal): number {
  return Math.max(0, capacity - cars);
}

export function formatRemainingSpots(cars: number, capacity: number = CAPACITY.parkTotal): string {
  const left = remainingSpots(cars, capacity);
  return left === 0 ? '만차 예상' : `약 ${formatNumber(left)}자리`;
}

export function classifyCongestion(cars: number, capacity: number = CAPACITY.liveThreeGates): CongestionStatus {
  const ratio = Math.min(100, Math.floor((cars * 100) / capacity));
  if (ratio >= 92) return { label: '만차 임박', headline: '지금 주요 출입문이 거의 만차예요', tone: 'full', ratio };
  if (ratio >= 80) return { label: '혼잡', headline: '지금 주차장이 꽤 붐비고 있어요', tone: 'busy', ratio };
  if (ratio >= 60) return { label: '보통', headline: '지금 무난하게 주차할 수 있어요', tone: 'normal', ratio };
  return { label: '여유', headline: '지금 주차 공간이 넉넉해요', tone: 'smooth', ratio };
}

export function computeImprovementPct(mae: number | null, baselineMae: number | null): number | null {
  if (mae === null || baselineMae === null || baselineMae <= 0) return null;
  return ((baselineMae - mae) / baselineMae) * 100;
}

export function buildArrivalPlan(
  chart: readonly HourlyChartPoint[],
  date: string,
  arrivalHour: number,
  nowMs = Date.now(),
): { options: ArrivalOption[]; best: ArrivalOption | null } {
  const options: ArrivalOption[] = [];
  for (const offset of [3, 2, 1]) {
    const h = arrivalHour - offset;
    const point = chart.find(item => item.hour === h && item.cars !== null && item.available !== null);
    if (!point || h < 6) continue;
    options.push({ offset, time: point.time, cars: point.cars!, available: point.available! });
  }
  const future = options.filter(item => Date.parse(`${date}T${item.time}:00+09:00`) >= nowMs);
  const pool = future.length ? future : options;
  const best = pool.reduce<ArrivalOption | null>((min, item) => (!min || item.cars < min.cars ? item : min), null);
  return { options, best };
}

export function buildDeparturePlan(
  chart: readonly HourlyChartPoint[],
  endHour: number,
): { options: DepartureOption[]; best: DepartureOption | null } {
  const options: DepartureOption[] = [];
  for (const offset of [0, 1, 2]) {
    const h = endHour + offset;
    const point = chart.find(item => item.hour === h && item.cars !== null && item.available !== null);
    if (!point || h > 23) continue;
    options.push({
      offset,
      label: offset === 0 ? '종료 직후' : `+${offset}시간`,
      time: point.time,
      cars: point.cars!,
      available: point.available!,
    });
  }
  if (options.length < 2) return { options, best: options[0] ?? null };
  const immediate = options[0];
  const laterBest = options.slice(1).sort((a, b) => a.cars - b.cars)[0];
  return { options, best: laterBest.cars < immediate.cars ? laterBest : immediate };
}

export function findPeakPoint(
  chart: readonly HourlyChartPoint[],
  windowRange?: { startHour: number; endHour: number },
): HourlyChartPoint | null {
  const pool = windowRange
    ? chart.filter(item => item.cars !== null && item.hour >= windowRange.startHour && item.hour <= windowRange.endHour)
    : chart.filter(item => item.cars !== null);
  const candidates = pool.length ? pool : chart.filter(item => item.cars !== null);
  return candidates.reduce<HourlyChartPoint | null>(
    (best, item) => (!best || item.cars! > best.cars! ? item : best),
    null,
  );
}

export interface FastestSurgeWindow {
  readonly fromHour: number;
  readonly toHour: number;
  readonly fromTime: string;
  readonly toTime: string;
  readonly fromCars: number;
  readonly toCars: number;
  readonly deltaCars: number;
}

export function findFastestSurgeWindow(chart: readonly HourlyChartPoint[]): FastestSurgeWindow | null {
  let best: FastestSurgeWindow | null = null;
  for (let i = 1; i < chart.length; i++) {
    const prev = chart[i - 1];
    const curr = chart[i];
    if (curr.hour < 7 || curr.hour > 22) continue;
    if (prev.cars === null || curr.cars === null) continue;
    const deltaCars = curr.cars - prev.cars;
    if (deltaCars <= 0) continue;
    if (!best || deltaCars > best.deltaCars) {
      best = {
        fromHour: prev.hour,
        toHour: curr.hour,
        fromTime: prev.time,
        toTime: curr.time,
        fromCars: prev.cars,
        toCars: curr.cars,
        deltaCars,
      };
    }
  }
  return best;
}

export interface DepartureFeeImpact {
  readonly entryTime: string;
  readonly immediateTime: string;
  readonly delayedTime: string;
  readonly immediateFee: number;
  readonly delayedFee: number;
  readonly extraFee: number;
  readonly alreadyCapped: boolean;
  readonly extraSpots: number;
}

export function evaluateDelayedDepartureFee({
  date,
  entryTime,
  immediateOption,
  delayedOption,
  vehicle = 'small',
  halfDiscount = false,
}: {
  readonly date: string;
  readonly entryTime: string;
  readonly immediateOption: DepartureOption;
  readonly delayedOption: DepartureOption;
  readonly vehicle?: VehicleType;
  readonly halfDiscount?: boolean;
}): DepartureFeeImpact | null {
  if (delayedOption.offset <= immediateOption.offset) return null;
  const entryTs = parseKoreaDateTime(`${date}T${entryTime}`);
  const immExitTs = parseKoreaDateTime(`${date}T${immediateOption.time}`);
  const delExitTs = parseKoreaDateTime(`${date}T${delayedOption.time}`);
  if (!Number.isFinite(entryTs) || !Number.isFinite(immExitTs) || !Number.isFinite(delExitTs)) {
    return null;
  }
  if (immExitTs <= entryTs || delExitTs <= immExitTs) return null;

  const immediate = calculateParkingFee({ entryTs, exitTs: immExitTs, vehicle, halfDiscount });
  const delayed = calculateParkingFee({ entryTs, exitTs: delExitTs, vehicle, halfDiscount });
  const extraFee = Math.max(0, delayed.fee - immediate.fee);
  const alreadyCapped = extraFee === 0 && immediate.fee > 0;
  const extraSpots = Math.max(0, delayedOption.available - immediateOption.available);

  return {
    entryTime,
    immediateTime: immediateOption.time,
    delayedTime: delayedOption.time,
    immediateFee: immediate.fee,
    delayedFee: delayed.fee,
    extraFee,
    alreadyCapped,
    extraSpots,
  };
}

export interface LiveForecastReference {
  readonly liveCars: number;
  readonly liveCapacity: number;
  readonly liveStatus: CongestionStatus;
  readonly predictedParkCars: number;
  readonly parkCapacity: number;
  readonly predictedStatus: CongestionStatus;
  readonly scopeNotice: string;
}

export function buildLiveForecastReference(
  liveCars: number,
  predictedParkCars: number,
): LiveForecastReference {
  const safeLiveCars = Math.max(0, Math.round(liveCars));
  const safePredicted = Math.max(0, Math.round(predictedParkCars));
  return {
    liveCars: safeLiveCars,
    liveCapacity: CAPACITY.liveThreeGates,
    liveStatus: classifyCongestion(safeLiveCars, CAPACITY.liveThreeGates),
    predictedParkCars: safePredicted,
    parkCapacity: CAPACITY.parkTotal,
    predictedStatus: classifyCongestion(safePredicted, CAPACITY.parkTotal),
    scopeNotice: '집계 범위가 달라(3개문 2,200면 vs 전체 2,800면) 단순 차감 없이 병행 참고',
  };
}

export interface ShortTermTrend {
  readonly direction: 'filling' | 'steady' | 'clearing';
  readonly targetHour: number;
  readonly targetTime: string;
  readonly targetAvailable: number;
  readonly deltaSpots: number;
  readonly summary: string;
}

export function summarizeShortTermTrend(
  chart: readonly HourlyChartPoint[],
  currentHour: number,
): ShortTermTrend | null {
  if (!Number.isInteger(currentHour) || currentHour < 0 || currentHour >= 23) return null;
  const currentPoint = chart.find(p => p.hour === currentHour && p.available !== null);
  const targetHour = Math.min(23, currentHour + 2);
  const targetPoint =
    chart.find(p => p.hour === targetHour && p.available !== null) ??
    chart.find(p => p.hour === currentHour + 1 && p.available !== null);
  if (!currentPoint || !targetPoint || currentPoint.available === null || targetPoint.available === null) {
    return null;
  }

  const deltaSpots = targetPoint.available - currentPoint.available;
  const hoursAhead = targetPoint.hour - currentHour;
  const direction: ShortTermTrend['direction'] =
    deltaSpots <= -120 ? 'filling' : deltaSpots >= 120 ? 'clearing' : 'steady';

  const changeText =
    direction === 'filling'
      ? `${formatNumber(Math.abs(deltaSpots))}자리 더 차는 추세`
      : direction === 'clearing'
        ? `${formatNumber(deltaSpots)}자리 여유 증가 예상`
        : '비슷한 혼잡도 유지 예상';

  return {
    direction,
    targetHour: targetPoint.hour,
    targetTime: targetPoint.time,
    targetAvailable: targetPoint.available,
    deltaSpots,
    summary: `${hoursAhead}시간 뒤(${targetPoint.time}) 공원 전체 기준 약 ${formatNumber(targetPoint.available)}자리 남음 · ${changeText}`,
  };
}

export interface EventSummaryLike {
  readonly id: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly venue: string;
}

export type HourlyPredictorFn = (
  hour: number,
  conditions: {
    readonly date: string;
    readonly phase: 'before' | 'during';
    readonly audience: number | null;
    readonly temperature: number | null;
    readonly rain: number | null;
    readonly holiday: boolean;
  },
) => { readonly cars: number } | null;

export interface EventPeakBadgeResult {
  readonly badge: CongestionStatus;
  readonly peakDate: string;
  readonly peakCars: number;
}

export function computeEventPeakBadge(
  predictHour: HourlyPredictorFn,
  event: EventSummaryLike,
  allEvents: readonly EventSummaryLike[],
  today: string,
): EventPeakBadgeResult | null {
  const scanStart = event.startDate >= today ? event.startDate : today;
  const dates = enumerateDates(scanStart, event.endDate, 7);
  const scanDates = dates.length ? dates : [scanStart];
  const primaryVenue = matchVenue(event.venue);

  let maxCars = -1;
  let peakDate = scanDates[0];

  for (const date of scanDates) {
    const venues = new Set<VenueInfo>();
    if (primaryVenue) venues.add(primaryVenue);
    for (const other of allEvents) {
      if (other.id !== event.id && date >= other.startDate && date <= other.endDate) {
        const otherVenue = matchVenue(other.venue);
        if (otherVenue) venues.add(otherVenue);
      }
    }
    const combined = [...venues].reduce((sum, item) => sum + item.typicalAudience, 0);
    const previewAudience = combined > 0 ? combined : null;
    const holiday = isKoreaHoliday(date);

    for (const hour of [14, 17, 18, 19, 20]) {
      const pred = predictHour(hour, {
        date,
        phase: hour === 14 || hour >= 19 ? 'during' : 'before',
        audience: previewAudience,
        temperature: null,
        rain: null,
        holiday,
      });
      if (pred && pred.cars > maxCars) {
        maxCars = pred.cars;
        peakDate = date;
      }
    }
  }

  if (maxCars < 0) return null;
  return {
    badge: classifyCongestion(maxCars, CAPACITY.parkTotal),
    peakDate,
    peakCars: maxCars,
  };
}
