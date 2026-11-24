import { dayOfWeek, hourLabel, isKoreaHoliday, isMonthEnd, isWeekendDay, seasonDayOfYear } from '../domain/calendar.ts';
import { CAPACITY } from '../domain/constants.ts';
import { remainingSpots } from '../domain/congestion.ts';
import type { HourlyChartPoint } from '../domain/congestion.ts';

export type HistoryRow = [
  date: string,
  hour: number,
  cars: number,
  event: 0 | 1,
  audience: number | null,
  temperature: number | null,
  rain: number | null,
  holiday: 0 | 1,
];

export type EventPhase = 'none' | 'before' | 'during' | 'after';

export interface PredictionConditions {
  readonly date: string;
  readonly phase: EventPhase;
  readonly audience: number | null;
  readonly temperature: number | null;
  readonly rain: number | null;
  readonly holiday?: boolean;
}

export interface HourPrediction {
  readonly hour: number;
  readonly cars: number;
  readonly lower: number;
  readonly upper: number;
  readonly samples: number;
  readonly fallback: boolean;
}

export interface DataQualityReport {
  readonly rawRows: number;
  readonly cleanRows: number;
  readonly excludedRows: number;
  readonly rawDays: number;
  readonly cleanDays: number;
  readonly excludedDays: number;
  readonly breakdown: {
    readonly incomplete: number;
    readonly outageRegime: number;
    readonly boundary: number;
  };
}

export type DailyQualityStatus = 'clean' | 'incomplete' | 'outage' | 'boundary';

export interface DailyQualityPoint {
  readonly date: string;
  readonly status: DailyQualityStatus;
  readonly maxCars: number;
  readonly hasEvent: boolean;
  readonly overflow: boolean;
}

export interface MonthlyQualitySummary {
  readonly month: string;
  readonly label: string;
  readonly cleanDays: number;
  readonly incompleteDays: number;
  readonly outageDays: number;
  readonly boundaryDays: number;
  readonly totalDays: number;
}

export interface QualityTimelineReport {
  readonly days: readonly DailyQualityPoint[];
  readonly months: readonly MonthlyQualitySummary[];
  readonly concertDays: number;
  readonly concertOverflowDays: number;
  readonly nonConcertDays: number;
  readonly nonConcertOverflowDays: number;
}

export interface ValidationReport {
  readonly quality: DataQualityReport;
  readonly holdout: {
    readonly cutoff: string;
    readonly evaluated: number;
    readonly eventHours: number;
    readonly mae: number | null;
    readonly baselineMae: number | null;
    readonly eventMae: number | null;
    readonly eventBaselineMae: number | null;
  };
  readonly cv5: {
    readonly evaluated: number;
    readonly eventHours: number;
    readonly mae: number | null;
    readonly baselineMae: number | null;
    readonly rawMae: number | null;
    readonly eventMae: number | null;
    readonly eventBaselineMae: number | null;
    readonly eventRawMae: number | null;
  };
  readonly rawHoldout: {
    readonly cutoff: string;
    readonly mae: number | null;
    readonly baselineMae: number | null;
  };
}

export interface DayForecastScenario {
  readonly date: string;
  readonly hasEvent: boolean;
  readonly startMinute: number;
  readonly endMinute: number;
  readonly audience: number | null;
  readonly weatherMode: 'auto' | 'dry' | 'rain';
  readonly weatherByKey: ReadonlyMap<string, { temperature: number | null; rain: number | null }> | null;
}

interface DescribedEntry {
  readonly row: HistoryRow;
  readonly phase: EventPhase;
  readonly audience: number | null;
  readonly dow: number;
  readonly weekend: boolean;
  readonly holiday: boolean;
  readonly season: number;
}

type HistoryIndex = DescribedEntry[][];

const NEIGHBORS = 32;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function weightedQuantile(sorted: { cars: number; weight: number }[], totalWeight: number, fraction: number): number {
  let cumulative = 0;
  for (const item of sorted) {
    cumulative += item.weight;
    if (cumulative >= totalWeight * fraction) return item.cars;
  }
  return sorted[sorted.length - 1].cars;
}

function classifyHistory(rows: readonly HistoryRow[]): {
  rows: HistoryRow[];
  report: DataQualityReport;
  days: DailyQualityPoint[];
} {
  const byDay = new Map<string, HistoryRow[]>();
  for (const row of rows) {
    const list = byDay.get(row[0]);
    if (list) list.push(row);
    else byDay.set(row[0], [row]);
  }
  const dates = [...byDay.keys()].sort();
  const dayMeta = new Map(
    dates.map(date => {
      const list = byDay.get(date)!;
      let max = 0;
      let hasEvent = false;
      for (const r of list) {
        if (r[2] > max) max = r[2];
        if (r[3] === 1) hasEvent = true;
      }
      return [date, { n: list.length, max, hasEvent }];
    }),
  );

  const excluded = new Set<string>();
  const days: DailyQualityPoint[] = [];
  let incomplete = 0;
  let outageRegime = 0;
  let boundary = 0;

  for (let i = 0; i < dates.length; i++) {
    const date = dates[i];
    const meta = dayMeta.get(date)!;
    let status: DailyQualityStatus = 'clean';
    if (meta.n < 22) {
      excluded.add(date);
      incomplete++;
      status = 'incomplete';
    } else {
      const windowMaxes: number[] = [];
      for (let j = Math.max(0, i - 5); j <= Math.min(dates.length - 1, i + 5); j++) {
        windowMaxes.push(dayMeta.get(dates[j])!.max);
      }
      const nextIncomplete = i + 1 < dates.length && dayMeta.get(dates[i + 1])!.n < 22;
      if (meta.max < 950 && median(windowMaxes) < 900) {
        excluded.add(date);
        outageRegime++;
        status = 'outage';
      } else if ((meta.max < 600 && isMonthEnd(date)) || (meta.max < 1000 && nextIncomplete)) {
        excluded.add(date);
        boundary++;
        status = 'boundary';
      }
    }
    days.push({
      date,
      status,
      maxCars: meta.max,
      hasEvent: meta.hasEvent,
      overflow: meta.max > CAPACITY.parkTotal,
    });
  }

  const clean = rows.filter(row => !excluded.has(row[0]));
  return {
    rows: clean,
    days,
    report: Object.freeze({
      rawRows: rows.length,
      cleanRows: clean.length,
      excludedRows: rows.length - clean.length,
      rawDays: dates.length,
      cleanDays: dates.length - excluded.size,
      excludedDays: excluded.size,
      breakdown: Object.freeze({ incomplete, outageRegime, boundary }),
    }),
  };
}

/**
 * Filters incomplete days and unusual count patterns without hardcoded dates:
 * 1) Incomplete logging days (< 22 recorded hours)
 * 2) Sustained low counts (11-day rolling median max < 900 and day max < 950)
 * 3) Low counts at month end (max < 600) or before an incomplete day (max < 1000)
 */
export function cleanHistory(rows: readonly HistoryRow[]): { rows: HistoryRow[]; report: DataQualityReport } {
  const { rows: clean, report } = classifyHistory(rows);
  return { rows: clean, report };
}

function describeRows(rows: readonly HistoryRow[]): DescribedEntry[] {
  const eventHours = new Map<string, Map<number, number | null>>();
  for (const [date, hour, , event, audience] of rows) {
    if (!event) continue;
    let map = eventHours.get(date);
    if (!map) {
      map = new Map();
      eventHours.set(date, map);
    }
    map.set(hour, audience);
  }
  return rows.map(row => {
    const [date, hour] = row;
    const events = eventHours.get(date);
    let phase: EventPhase = 'none';
    let audience: number | null = null;
    if (events?.has(hour)) {
      phase = 'during';
      audience = events.get(hour) ?? null;
    } else if (events) {
      for (const offset of [1, -1, 2, -2]) {
        if (!events.has(hour + offset)) continue;
        phase = offset > 0 ? 'before' : 'after';
        audience = events.get(hour + offset) ?? null;
        break;
      }
    }
    return {
      row,
      phase,
      audience,
      dow: dayOfWeek(date),
      weekend: isWeekendDay(date) || row[7] === 1,
      holiday: row[7] === 1,
      season: seasonDayOfYear(date),
    };
  });
}

function buildIndex(rows: readonly HistoryRow[]): HistoryIndex {
  const indexed: HistoryIndex = Array.from({ length: 24 }, () => []);
  for (const entry of describeRows(rows)) indexed[entry.row[1]].push(entry);
  return indexed;
}

function predictFromIndex(index: HistoryIndex, hour: number, conditions: PredictionConditions): HourPrediction | null {
  const targetDow = dayOfWeek(conditions.date);
  const targetHoliday = conditions.holiday === true;
  const targetWeekend = isWeekendDay(conditions.date) || targetHoliday;
  const targetSeason = seasonDayOfYear(conditions.date);

  const exactCandidates = index[hour].filter(entry => entry.phase === conditions.phase);
  const fallback = exactCandidates.length < 5;
  const candidates = fallback ? index[hour] : exactCandidates;
  if (candidates.length < 5) return null;

  const matches = candidates
    .map(entry => {
      const [, , cars, , , temperature, rain] = entry.row;
      const daysApart = Math.abs(entry.season - targetSeason);
      const sameWeekend = entry.weekend === targetWeekend;
      const sameDow = entry.dow === targetDow;

      let distance =
        (sameWeekend ? (sameDow ? 0 : 0.5) : 3.0) +
        (entry.holiday === targetHoliday ? 0 : 1.5) +
        (entry.phase === conditions.phase ? 0 : 2.5) +
        Math.min(daysApart, 366 - daysApart) / 300;

      if (conditions.audience !== null && conditions.phase !== 'none') {
        distance +=
          entry.audience === null
            ? 1.0
            : Math.min(3.0, Math.abs(Math.log1p(entry.audience) - Math.log1p(conditions.audience)) * 0.9);
      }
      if (conditions.temperature !== null) {
        distance += temperature === null ? 0.2 : Math.min(1.5, Math.abs(temperature - conditions.temperature) / 20);
      }
      if (conditions.rain !== null) {
        // Agency leaves precipitation blank on dry hours; treat blank as 0 mm.
        const entryRained = rain !== null && rain > 0;
        const targetRained = conditions.rain > 0;
        distance += entryRained === targetRained ? 0 : 1.8;
      }
      return { cars, distance };
    })
    .sort((a, b) => a.distance - b.distance)
    .slice(0, NEIGHBORS);

  const weighted = matches
    .map(match => ({ cars: match.cars, weight: 1 / (0.4 + match.distance) ** 2 }))
    .sort((a, b) => a.cars - b.cars);
  const totalWeight = weighted.reduce((sum, item) => sum + item.weight, 0);

  return {
    hour,
    cars: Math.round(weightedQuantile(weighted, totalWeight, 0.5)),
    lower: weightedQuantile(weighted, totalWeight, 0.2),
    upper: weightedQuantile(weighted, totalWeight, 0.8),
    samples: matches.length,
    fallback,
  };
}

function evaluateSplit(trainRows: readonly HistoryRow[], testRows: readonly HistoryRow[]) {
  const index = buildIndex(trainRows);
  const baselines = index.map(items =>
    [false, true].map(isWknd => {
      const group = items.filter(item => item.weekend === isWknd);
      const sample = group.length ? group : items;
      return sample.length ? sample.reduce((sum, { row }) => sum + row[2], 0) / sample.length : NaN;
    }),
  );

  let err = 0;
  let baseErr = 0;
  let evErr = 0;
  let evBaseErr = 0;
  let evaluated = 0;
  let eventHours = 0;

  for (const { row: [date, hour, cars, , , temperature, rain, holiday], phase, audience } of describeRows(testRows)) {
    const pred = predictFromIndex(index, hour, {
      date,
      phase,
      audience,
      temperature,
      rain: rain ?? 0,
      holiday: holiday === 1,
    });
    const base = baselines[hour][Number(isWeekendDay(date) || holiday === 1)];
    if (!pred || !Number.isFinite(base)) continue;
    err += Math.abs(pred.cars - cars);
    baseErr += Math.abs(base - cars);
    evaluated++;
    if (phase !== 'none') {
      evErr += Math.abs(pred.cars - cars);
      evBaseErr += Math.abs(base - cars);
      eventHours++;
    }
  }
  return { err, baseErr, evErr, evBaseErr, evaluated, eventHours };
}

/**
 * Encapsulated Olympic Park parking congestion predictor.
 * Keeps raw/cleaned rows, hourly neighbor indices, and validation cache strictly private.
 */
export class ParkingCongestionModel {
  readonly #rawRows: readonly HistoryRow[];
  readonly #cleanRows: readonly HistoryRow[];
  readonly #quality: DataQualityReport;
  readonly #dailyQuality: readonly DailyQualityPoint[];
  readonly #index: HistoryIndex;
  #validationCache: ValidationReport | null = null;
  #timelineCache: QualityTimelineReport | null = null;

  constructor(rawRows: readonly HistoryRow[]) {
    this.#rawRows = rawRows;
    const { rows, report, days } = classifyHistory(rawRows);
    this.#cleanRows = rows;
    this.#quality = report;
    this.#dailyQuality = days;
    this.#index = buildIndex(rows);
  }

  get quality(): DataQualityReport {
    return this.#quality;
  }

  getDailyQualityTimeline(): QualityTimelineReport {
    if (this.#timelineCache) return this.#timelineCache;
    const monthBuckets = new Map<string, MonthlyQualitySummary>();
    let concertDays = 0;
    let concertOverflowDays = 0;
    let nonConcertDays = 0;
    let nonConcertOverflowDays = 0;

    for (const day of this.#dailyQuality) {
      const month = day.date.slice(0, 7);
      const monthNum = Number(day.date.slice(5, 7));
      const existing = monthBuckets.get(month) ?? {
        month,
        label: `${monthNum}월`,
        cleanDays: 0,
        incompleteDays: 0,
        outageDays: 0,
        boundaryDays: 0,
        totalDays: 0,
      };
      monthBuckets.set(month, {
        ...existing,
        cleanDays: existing.cleanDays + Number(day.status === 'clean'),
        incompleteDays: existing.incompleteDays + Number(day.status === 'incomplete'),
        outageDays: existing.outageDays + Number(day.status === 'outage'),
        boundaryDays: existing.boundaryDays + Number(day.status === 'boundary'),
        totalDays: existing.totalDays + 1,
      });

      if (day.status === 'clean') {
        if (day.hasEvent) {
          concertDays++;
          if (day.overflow) concertOverflowDays++;
        } else {
          nonConcertDays++;
          if (day.overflow) nonConcertOverflowDays++;
        }
      }
    }

    const months = [...monthBuckets.values()].sort((a, b) => a.month.localeCompare(b.month));
    this.#timelineCache = Object.freeze({
      days: Object.freeze([...this.#dailyQuality]),
      months: Object.freeze(months),
      concertDays,
      concertOverflowDays,
      nonConcertDays,
      nonConcertOverflowDays,
    });
    return this.#timelineCache;
  }

  predictHour(hour: number, conditions: PredictionConditions): HourPrediction | null {
    if (hour < 0 || hour > 23) return null;
    return predictFromIndex(this.#index, hour, conditions);
  }

  predictDay(scenario: DayForecastScenario): HourlyChartPoint[] {
    const { date, hasEvent, startMinute, endMinute, audience, weatherMode, weatherByKey } = scenario;
    if (!date || (hasEvent && (!Number.isFinite(startMinute) || !Number.isFinite(endMinute) || startMinute >= endMinute))) {
      return [];
    }
    const holiday = isKoreaHoliday(date);

    return Array.from({ length: 24 }, (_, hour) => {
      const time = hourLabel(hour);
      const hourlyWeather = weatherByKey?.get(`${date}T${time}`);
      const baseConditions: PredictionConditions = {
        date,
        phase: 'none',
        audience: null,
        temperature: hourlyWeather?.temperature ?? null,
        rain: weatherMode === 'auto' ? hourlyWeather?.rain ?? null : Number(weatherMode === 'rain'),
        holiday,
      };
      const baseline = predictFromIndex(this.#index, hour, baseConditions);
      const beginning = hour * 60;
      const phase: EventPhase = !hasEvent
        ? 'none'
        : beginning + 60 > startMinute && beginning < endMinute
          ? 'during'
          : beginning < startMinute && beginning >= startMinute - 120
            ? 'before'
            : beginning >= endMinute && beginning < endMinute + 120
              ? 'after'
              : 'none';

      const prediction =
        phase !== 'none'
          ? predictFromIndex(this.#index, hour, { ...baseConditions, phase, audience })
          : baseline;

      const cars = prediction?.cars ?? null;
      const baseCars = baseline?.cars ?? null;
      return {
        hour,
        time,
        cars,
        available: cars === null ? null : remainingSpots(cars, CAPACITY.parkTotal),
        range: prediction ? [prediction.lower, prediction.upper] : null,
        availableRange: prediction
          ? [remainingSpots(prediction.upper, CAPACITY.parkTotal), remainingSpots(prediction.lower, CAPACITY.parkTotal)]
          : null,
        samples: prediction?.samples ?? null,
        baseline: baseCars,
        baseAvailable: baseCars === null ? null : remainingSpots(baseCars, CAPACITY.parkTotal),
      };
    });
  }

  validate(): ValidationReport {
    if (this.#validationCache) return this.#validationCache;

    const cleanDates = [...new Set(this.#cleanRows.map(r => r[0]))].sort();
    if (cleanDates.length < 5) {
      this.#validationCache = Object.freeze({
        quality: this.#quality,
        holdout: Object.freeze({ cutoff: '', evaluated: 0, eventHours: 0, mae: null, baselineMae: null, eventMae: null, eventBaselineMae: null }),
        cv5: Object.freeze({ evaluated: 0, eventHours: 0, mae: null, baselineMae: null, rawMae: null, eventMae: null, eventBaselineMae: null, eventRawMae: null }),
        rawHoldout: Object.freeze({ cutoff: '', mae: null, baselineMae: null }),
      });
      return this.#validationCache;
    }
    const cutoff = cleanDates[Math.floor(cleanDates.length * 0.8)];
    const rawTrainingRows = this.#rawRows.filter(row => row[0] < cutoff);
    const holdoutRows = this.#cleanRows.filter(row => row[0] >= cutoff);
    const hold = evaluateSplit(cleanHistory(rawTrainingRows).rows, holdoutRows);
    const rawHold = evaluateSplit(rawTrainingRows, holdoutRows);

    let cvErr = 0;
    let cvBaseErr = 0;
    let cvRawErr = 0;
    let cvEvErr = 0;
    let cvEvBaseErr = 0;
    let cvEvRawErr = 0;
    let cvEvaluated = 0;
    let cvRawEvaluated = 0;
    let cvEventHours = 0;
    let cvRawEventHours = 0;
    for (let fold = 0; fold < 5; fold++) {
      const testDates = new Set(cleanDates.filter((_, idx) => idx % 5 === fold));
      const foldTest = this.#cleanRows.filter(r => testDates.has(r[0]));
      const res = evaluateSplit(
        this.#cleanRows.filter(r => !testDates.has(r[0])),
        foldTest,
      );
      const rawRes = evaluateSplit(
        this.#rawRows.filter(r => !testDates.has(r[0])),
        foldTest,
      );
      cvErr += res.err;
      cvBaseErr += res.baseErr;
      cvEvErr += res.evErr;
      cvEvBaseErr += res.evBaseErr;
      cvEvaluated += res.evaluated;
      cvEventHours += res.eventHours;
      cvRawErr += rawRes.err;
      cvEvRawErr += rawRes.evErr;
      cvRawEvaluated += rawRes.evaluated;
      cvRawEventHours += rawRes.eventHours;
    }

    this.#validationCache = Object.freeze({
      quality: this.#quality,
      holdout: Object.freeze({
        cutoff,
        evaluated: hold.evaluated,
        eventHours: hold.eventHours,
        mae: hold.evaluated ? Math.round(hold.err / hold.evaluated) : null,
        baselineMae: hold.evaluated ? Math.round(hold.baseErr / hold.evaluated) : null,
        eventMae: hold.eventHours ? Math.round(hold.evErr / hold.eventHours) : null,
        eventBaselineMae: hold.eventHours ? Math.round(hold.evBaseErr / hold.eventHours) : null,
      }),
      cv5: Object.freeze({
        evaluated: cvEvaluated,
        eventHours: cvEventHours,
        mae: cvEvaluated ? Math.round(cvErr / cvEvaluated) : null,
        baselineMae: cvEvaluated ? Math.round(cvBaseErr / cvEvaluated) : null,
        rawMae: cvRawEvaluated ? Math.round(cvRawErr / cvRawEvaluated) : null,
        eventMae: cvEventHours ? Math.round(cvEvErr / cvEventHours) : null,
        eventBaselineMae: cvEventHours ? Math.round(cvEvBaseErr / cvEventHours) : null,
        eventRawMae: cvRawEventHours ? Math.round(cvEvRawErr / cvRawEventHours) : null,
      }),
      rawHoldout: Object.freeze({
        cutoff,
        mae: rawHold.evaluated ? Math.round(rawHold.err / rawHold.evaluated) : null,
        baselineMae: rawHold.evaluated ? Math.round(rawHold.baseErr / rawHold.evaluated) : null,
      }),
    });
    return this.#validationCache;
  }
}
