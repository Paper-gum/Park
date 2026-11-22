import { CAPACITY } from './constants.ts';
import { formatNumber, parseKoreaDateTime } from './calendar.ts';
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
