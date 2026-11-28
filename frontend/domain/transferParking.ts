export type TransferLotId = 'cheonho' | 'bokjeong' | 'suseo' | 'jamsil';
export type TransferCorridor = 'all' | 'east' | 'south' | 'gangnam' | 'west';

export const SUBWAY_ROUND_TRIP_FARE = 3_100;

export const TRANSFER_CORRIDORS: readonly { readonly id: TransferCorridor; readonly label: string }[] = Object.freeze([
  { id: 'all', label: '전체 방면' },
  { id: 'east', label: '강동·하남' },
  { id: 'south', label: '성남·분당' },
  { id: 'gangnam', label: '강남·경부' },
  { id: 'west', label: '잠실·서부' },
]);

export interface TransitRouteInfo {
  readonly station: string;
  readonly stops: number;
  readonly rideMinutes: number;
}

export interface TransferLotMetadata {
  readonly id: TransferLotId;
  readonly name: string;
  readonly grade: string;
  readonly feePer5Min: number;
  readonly dailyCap: number;
  readonly transitDiscountEligible: boolean;
  readonly lines: readonly string[];
  readonly toOlympicPark: TransitRouteInfo;
  readonly toMongchon: TransitRouteInfo;
  readonly corridor: string;
  readonly corridorKey: Exclude<TransferCorridor, 'all'>;
}

export interface TransferLotRecord {
  readonly id: TransferLotId;
  readonly name: string;
  readonly capacity: number;
  readonly totalHours: number;
  readonly weekday: readonly (readonly [number, number])[];
  readonly weekend: readonly (readonly [number, number])[];
  readonly parkOverflowPeak: {
    readonly avgIn: number;
    readonly avgOut: number;
    readonly net: number;
  };
}

export interface TransferParkingDataset {
  readonly generatedAt: string;
  readonly source: string;
  readonly period: {
    readonly start: string;
    readonly end: string;
    readonly days: number;
  };
  readonly overlapSummary: {
    readonly busyDays: number;
    readonly overflowDays: number;
    readonly window: string;
  };
  readonly lots: readonly TransferLotRecord[];
}

export type TransferFlowTone = 'smooth' | 'normal' | 'busy';

export interface TransferFlowStatus {
  readonly label: string;
  readonly tone: TransferFlowTone;
  readonly net: number;
}

export interface TransferFeeInput {
  readonly minutes: number;
  readonly feePer5Min: number;
  readonly dailyCap: number;
  readonly applyTransitDiscount: boolean;
  readonly transitDiscountEligible: boolean;
}

export interface TransferFeeEstimate {
  readonly regularFee: number;
  readonly finalFee: number;
  readonly discountApplied: boolean;
}

export interface TransferLotRecommendation {
  readonly lot: TransferLotRecord;
  readonly meta: TransferLotMetadata;
  readonly avgIn: number;
  readonly avgOut: number;
  readonly flow: TransferFlowStatus;
  readonly route: TransitRouteInfo;
  readonly fee: TransferFeeEstimate;
  readonly parkReferenceFee: number;
  readonly savingsVsPark: number;
  readonly corridorMatch: boolean;
  readonly subwayFare: number;
  readonly passengers: number;
  readonly totalCost: number;
  readonly totalSavingsVsPark: number;
  readonly score: number;
}

// Official Seoul Facilities Corp (sisul.or.kr) public parking grades & base 5-minute rates
export const TRANSFER_LOT_CATALOG: Readonly<Record<TransferLotId, TransferLotMetadata>> = Object.freeze({
  cheonho: Object.freeze({
    id: 'cheonho',
    name: '천호역 공영주차장',
    grade: '3급지',
    feePer5Min: 360,
    dailyCap: 25_900,
    transitDiscountEligible: true,
    lines: Object.freeze(['5호선', '8호선']),
    toOlympicPark: Object.freeze({ station: '올림픽공원역 (5호선)', stops: 3, rideMinutes: 6 }),
    toMongchon: Object.freeze({ station: '몽촌토성역 (8호선)', stops: 2, rideMinutes: 4 }),
    corridor: '강동·하남·구리·동부권 진입',
    corridorKey: 'east',
  }),
  bokjeong: Object.freeze({
    id: 'bokjeong',
    name: '복정역 환승주차장',
    grade: '4급지',
    feePer5Min: 280,
    dailyCap: 20_100,
    transitDiscountEligible: true,
    lines: Object.freeze(['8호선', '수인분당선']),
    toOlympicPark: Object.freeze({ station: '몽촌토성역 (8호선 직통)', stops: 7, rideMinutes: 13 }),
    toMongchon: Object.freeze({ station: '몽촌토성역 (8호선 직통)', stops: 7, rideMinutes: 13 }),
    corridor: '성남·분당·위례·남부권 진입',
    corridorKey: 'south',
  }),
  suseo: Object.freeze({
    id: 'suseo',
    name: '수서역 공영주차장',
    grade: '2급지',
    feePer5Min: 320,
    dailyCap: 23_000,
    transitDiscountEligible: true,
    lines: Object.freeze(['3호선', '수인분당선', 'GTX-A']),
    toOlympicPark: Object.freeze({ station: '올림픽공원역 (3→5호선 오금 환승)', stops: 4, rideMinutes: 15 }),
    toMongchon: Object.freeze({ station: '몽촌토성역 (3→8호선 가락시장 환승)', stops: 5, rideMinutes: 15 }),
    corridor: '강남·용인·경부·지방권 진입',
    corridorKey: 'gangnam',
  }),
  jamsil: Object.freeze({
    id: 'jamsil',
    name: '잠실역 공영주차장',
    grade: '1급지',
    feePer5Min: 440,
    dailyCap: 31_600,
    transitDiscountEligible: false,
    lines: Object.freeze(['2호선', '8호선']),
    toOlympicPark: Object.freeze({ station: '몽촌토성역 (8호선 직통)', stops: 1, rideMinutes: 2 }),
    toMongchon: Object.freeze({ station: '몽촌토성역 (8호선 직통)', stops: 1, rideMinutes: 2 }),
    corridor: '잠실·송파·서부권 진입',
    corridorKey: 'west',
  }),
});

export function calculateTransferLotFee({
  minutes,
  feePer5Min,
  dailyCap,
  applyTransitDiscount,
  transitDiscountEligible,
}: TransferFeeInput): TransferFeeEstimate {
  const safeMinutes = Math.max(0, Math.round(minutes));
  if (safeMinutes === 0) {
    return { regularFee: 0, finalFee: 0, discountApplied: false };
  }

  const fullDays = Math.floor(safeMinutes / 1440);
  const remMinutes = safeMinutes % 1440;
  const remUnits = Math.ceil(remMinutes / 5);
  const rawRem = remUnits * feePer5Min;
  const regularFee = fullDays * dailyCap + Math.min(rawRem, dailyCap);

  if (applyTransitDiscount && transitDiscountEligible) {
    const discountedRem = Math.min(Math.round(rawRem * 0.5), dailyCap);
    const discountedFee = fullDays * dailyCap + discountedRem;
    return { regularFee, finalFee: discountedFee, discountApplied: true };
  }

  return { regularFee, finalFee: regularFee, discountApplied: false };
}

export function classifyTransferFlow(avgIn: number, avgOut: number, capacity: number): TransferFlowStatus {
  const net = Number((avgIn - avgOut).toFixed(1));
  const inflowPct = capacity > 0 ? (avgIn / capacity) * 100 : 0;
  if (net <= -5) {
    return { label: '출차 > 입차 (순유출)', tone: 'smooth', net };
  }
  if (net <= 10 && inflowPct < 15) {
    return { label: '입·출차 균형', tone: 'normal', net };
  }
  return { label: '입차 집중 · 회전 주의', tone: 'busy', net };
}

export function shouldHighlightTransfer(occupancyRatio: number): boolean {
  return occupancyRatio >= 80;
}

export function estimateOlympicParkSmallFee(minutes: number): number {
  const safeMinutes = Math.max(0, Math.round(minutes));
  if (safeMinutes <= 10) return 0;

  const billableMinutes = safeMinutes - 10;
  const fullDays = Math.floor(billableMinutes / 1440);
  const remMinutes = billableMinutes % 1440;
  const dailyMax = 20_000;
  return fullDays * dailyMax + Math.min(Math.ceil(remMinutes / 10) * 600, dailyMax);
}

export function recommendTransferLots({
  dataset,
  isWeekendOrHoliday,
  targetHour,
  visitMinutes,
  applyTransitDiscount,
  preferMongchon,
  corridor = 'all',
  includeSubwayFare = false,
  passengers = 1,
}: {
  readonly dataset: TransferParkingDataset;
  readonly isWeekendOrHoliday: boolean;
  readonly targetHour: number;
  readonly visitMinutes: number;
  readonly applyTransitDiscount: boolean;
  readonly preferMongchon: boolean;
  readonly corridor?: TransferCorridor;
  readonly includeSubwayFare?: boolean;
  readonly passengers?: number;
}): TransferLotRecommendation[] {
  const hour = Math.min(23, Math.max(0, Math.floor(targetHour)));
  const safePassengers = Math.max(1, Math.min(4, Math.round(passengers)));
  const parkReferenceFee = estimateOlympicParkSmallFee(visitMinutes);
  const subwayFare = includeSubwayFare ? SUBWAY_ROUND_TRIP_FARE * safePassengers : 0;

  const items: TransferLotRecommendation[] = [];
  for (const lot of dataset.lots) {
    const meta = TRANSFER_LOT_CATALOG[lot.id];
    if (!meta) continue;
    const profile = isWeekendOrHoliday ? lot.weekend : lot.weekday;
    const pair = profile[hour] ?? [0, 0];
    const [avgIn, avgOut] = pair;
    const flow = classifyTransferFlow(avgIn, avgOut, lot.capacity);
    const route = preferMongchon ? meta.toMongchon : meta.toOlympicPark;
    const fee = calculateTransferLotFee({
      minutes: visitMinutes,
      feePer5Min: meta.feePer5Min,
      dailyCap: meta.dailyCap,
      applyTransitDiscount,
      transitDiscountEligible: meta.transitDiscountEligible,
    });
    const savingsVsPark = parkReferenceFee - fee.finalFee;
    const totalCost = fee.finalFee + subwayFare;
    const totalSavingsVsPark = parkReferenceFee - totalCost;
    const corridorMatch = corridor !== 'all' && meta.corridorKey === corridor;

    const toneBonus = flow.tone === 'smooth' ? 25 : flow.tone === 'normal' ? 10 : -15;
    const netHeadroom = Math.max(-60, Math.min(100, -flow.net)) * 2;
    const capacityScore = Math.log1p(lot.capacity) * 18;
    const transitScore = Math.max(0, 20 - route.rideMinutes) * 3.5;
    const feePenalty = fee.finalFee / 400;
    const score = Number((toneBonus + netHeadroom + capacityScore + transitScore - feePenalty).toFixed(2));

    items.push({
      lot,
      meta,
      avgIn,
      avgOut,
      flow,
      route,
      fee,
      parkReferenceFee,
      savingsVsPark,
      corridorMatch,
      subwayFare,
      passengers: safePassengers,
      totalCost,
      totalSavingsVsPark,
      score,
    });
  }

  return items.sort((a, b) => Number(b.corridorMatch) - Number(a.corridorMatch) || b.score - a.score);
}
