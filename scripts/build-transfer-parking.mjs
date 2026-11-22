import fs from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { isKoreaHoliday, isWeekendDay } from '../frontend/domain/calendar.ts';

const LOT_DEFINITIONS = [
  { id: 'cheonho', csvName: '천호역', name: '천호역 공영주차장' },
  { id: 'bokjeong', csvName: '복정역', name: '복정역 환승주차장' },
  { id: 'suseo', csvName: '수서역', name: '수서역 공영주차장' },
  { id: 'jamsil', csvName: '잠실역', name: '잠실역 공영주차장' },
];

const LOT_BY_CSV_NAME = new Map(LOT_DEFINITIONS.map(item => [item.csvName, item]));

function round1(value) {
  return Math.round(value * 10) / 10;
}

function emptyHourBuckets() {
  return Array.from({ length: 24 }, () => ({ inSum: 0, outSum: 0, count: 0 }));
}

async function main() {
  const csvPath = process.argv[2]
    ? new URL(process.argv[2], `file://${process.cwd().replace(/\\/g, '/')}/`)
    : new URL('../../서울시설공단_공영주차장 시간별 주차현황_20260630.csv', import.meta.url);
  const historyUrl = new URL('../frontend/public/data/parking-history.json', import.meta.url);
  const outUrl = new URL('../frontend/public/data/transfer-parking.json', import.meta.url);

  const historyJson = JSON.parse(fs.readFileSync(historyUrl, 'utf8'));
  const parkByDay = new Map();
  for (const row of historyJson.rows ?? []) {
    const [date, , cars, hasEvent] = row;
    const entry = parkByDay.get(date) || { maxCars: 0, count: 0, hasEvent: false };
    entry.maxCars = Math.max(entry.maxCars, cars);
    entry.count += 1;
    if (hasEvent) entry.hasEvent = true;
    parkByDay.set(date, entry);
  }

  const busyDays = new Set();
  const overflowDays = new Set();
  for (const [date, info] of parkByDay) {
    if (date >= '2025-06-01' && info.count >= 22 && info.hasEvent) {
      if (info.maxCars >= 2400) busyDays.add(date);
      if (info.maxCars >= 2800) overflowDays.add(date);
    }
  }

  const rawCsv = fs.readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, '');
  const lines = rawCsv.split(/\r?\n/);

  const accumulators = new Map(
    LOT_DEFINITIONS.map(def => [
      def.id,
      {
        id: def.id,
        name: def.name,
        capacity: 0,
        totalHours: 0,
        weekday: emptyHourBuckets(),
        weekend: emptyHourBuckets(),
        overflowIn: 0,
        overflowOut: 0,
        overflowCount: 0,
      },
    ]),
  );

  let minDate = '9999-99-99';
  let maxDate = '0000-00-00';
  const distinctDates = new Set();

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const [csvName, dateTime, capStr, inStr, outStr] = line.split(',');
    const def = LOT_BY_CSV_NAME.get(csvName);
    if (!def) continue;

    const acc = accumulators.get(def.id);
    const capacity = Number(capStr);
    const inCount = Number(inStr);
    const outCount = Number(outStr);
    const date = dateTime.slice(0, 10);
    const hour = Number(dateTime.slice(11, 13));

    if (!Number.isFinite(capacity) || !Number.isFinite(inCount) || !Number.isFinite(outCount) || hour < 0 || hour > 23) {
      continue;
    }

    acc.capacity = capacity;
    acc.totalHours += 1;
    if (date < minDate) minDate = date;
    if (date > maxDate) maxDate = date;
    distinctDates.add(date);

    const isRestDay = isWeekendDay(date) || isKoreaHoliday(date);
    const bucket = (isRestDay ? acc.weekend : acc.weekday)[hour];
    bucket.inSum += inCount;
    bucket.outSum += outCount;
    bucket.count += 1;

    if (overflowDays.has(date) && hour >= 15 && hour <= 18) {
      acc.overflowIn += inCount;
      acc.overflowOut += outCount;
      acc.overflowCount += 1;
    }
  }

  const lots = LOT_DEFINITIONS.map(def => {
    const acc = accumulators.get(def.id);
    if (!acc.totalHours) {
      throw new Error(`No CSV records found for lot "${def.csvName}"`);
    }
    const toHourlyPairs = buckets =>
      buckets.map(b => (b.count > 0 ? [round1(b.inSum / b.count), round1(b.outSum / b.count)] : [0, 0]));
    const ovAvgIn = acc.overflowCount > 0 ? round1(acc.overflowIn / acc.overflowCount) : 0;
    const ovAvgOut = acc.overflowCount > 0 ? round1(acc.overflowOut / acc.overflowCount) : 0;
    return {
      id: acc.id,
      name: acc.name,
      capacity: acc.capacity,
      totalHours: acc.totalHours,
      weekday: toHourlyPairs(acc.weekday),
      weekend: toHourlyPairs(acc.weekend),
      parkOverflowPeak: {
        avgIn: ovAvgIn,
        avgOut: ovAvgOut,
        net: round1(ovAvgIn - ovAvgOut),
      },
    };
  });

  const output = {
    generatedAt: new Date().toISOString(),
    source: '서울시설공단_공영주차장 시간별 주차현황 (2025.06~2026.06)',
    period: {
      start: minDate,
      end: maxDate,
      days: distinctDates.size,
    },
    overlapSummary: {
      busyDays: busyDays.size,
      overflowDays: overflowDays.size,
      window: '15:00~18:00',
    },
    lots,
  };

  await mkdir(new URL('../frontend/public/data/', import.meta.url), { recursive: true });
  await writeFile(outUrl, `${JSON.stringify(output)}\n`, 'utf8');
  console.log(
    `Generated transfer-parking.json (${lots.length} lots, ${distinctDates.size} days: ${minDate} ~ ${maxDate}, overflowDays=${overflowDays.size}).`,
  );
}

main().catch(error => {
  console.error(`Failed to build transfer-parking.json: ${error.message}`);
  process.exitCode = 1;
});
