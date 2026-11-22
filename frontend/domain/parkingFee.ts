import { koreaDate } from './calendar.ts';

export type VehicleType = 'small' | 'large';

export interface FeePolicy {
  readonly label: string;
  readonly unitFee: number;
  readonly dailyMax: number;
  readonly freeMinutes: number;
  readonly unitMinutes: number;
  readonly description: string;
}

export interface FeeInput {
  entryTs: number;
  exitTs: number;
  vehicle: VehicleType;
  halfDiscount: boolean;
}

export interface FeeBreakdown {
  readonly fee: number;
  readonly rawFee: number;
  readonly durationMs: number;
  readonly isFreeGrace: boolean;
}

export const FEE_POLICIES: Readonly<Record<VehicleType, FeePolicy>> = Object.freeze({
  small: Object.freeze({
    label: '소형차',
    unitFee: 600,
    dailyMax: 20_000,
    freeMinutes: 10,
    unitMinutes: 10,
    description: '10분당 600원 · 일 최대 20,000원',
  }),
  large: Object.freeze({
    label: '대형차',
    unitFee: 1_200,
    dailyMax: 24_000,
    freeMinutes: 10,
    unitMinutes: 10,
    description: '24인승·2.5톤 이상 · 10분당 1,200원 · 일 최대 24,000원',
  }),
});

export function calculateParkingFee({ entryTs, exitTs, vehicle, halfDiscount }: FeeInput): FeeBreakdown {
  if (!Number.isFinite(entryTs) || !Number.isFinite(exitTs) || exitTs <= entryTs) {
    return { fee: 0, rawFee: 0, durationMs: 0, isFreeGrace: true };
  }
  const policy = FEE_POLICIES[vehicle];
  const durationMs = exitTs - entryTs;
  const freeMs = policy.freeMinutes * 60_000;
  const unitMs = policy.unitMinutes * 60_000;

  if (durationMs <= freeMs) {
    return { fee: 0, rawFee: 0, durationMs, isFreeGrace: true };
  }

  const firstDate = Date.parse(`${koreaDate(entryTs)}T00:00:00+09:00`);
  const lastDate = Date.parse(`${koreaDate(exitTs)}T00:00:00+09:00`);
  const chargeStart = entryTs + freeMs;

  let rawFee = 0;
  if (firstDate === lastDate) {
    rawFee = Math.min(policy.dailyMax, Math.ceil((exitTs - chargeStart) / unitMs) * policy.unitFee);
  } else {
    const firstDayMs = Math.max(0, firstDate + 86_400_000 - chargeStart);
    const middleDays = Math.max(0, Math.round((lastDate - firstDate) / 86_400_000) - 1);
    const lastDayMs = Math.max(0, exitTs - Math.max(lastDate, chargeStart));
    rawFee =
      Math.min(policy.dailyMax, Math.ceil(firstDayMs / unitMs) * policy.unitFee) +
      middleDays * policy.dailyMax +
      Math.min(policy.dailyMax, Math.ceil(lastDayMs / unitMs) * policy.unitFee);
  }

  const fee = halfDiscount ? Math.round(rawFee * 0.5) : rawFee;
  return { fee, rawFee, durationMs, isFreeGrace: false };
}
