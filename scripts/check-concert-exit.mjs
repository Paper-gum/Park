// 공연 종료 후 실제 차량 출차 여부를 판정하는 조건문 스크립트
// 사용: node scripts/check-concert-exit.mjs [YYYY-MM-DD]
// 종료가 확인되면 exit code 0, 아직 진행 중이면 exit code 2를 반환합니다.
import fs from 'node:fs';
import path from 'node:path';

function kstNow() {
  const iso = new Date(Date.now() + 9 * 3600 * 1000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 19), hhmm: iso.slice(11, 16) };
}

const now = kstNow();
const date = process.argv[2] ?? now.date;
const rootDir = path.resolve(import.meta.dirname, '..');
const csvPath = path.join(rootDir, 'field-log', `live-${date}.csv`);

if (!fs.existsSync(csvPath)) {
  console.log(JSON.stringify({ date, nowKst: now.hhmm, confirmed: false, reason: 'missing_csv' }, null, 2));
  process.exit(2);
}

const lines = fs.readFileSync(csvPath, 'utf8').trim().split(/\r?\n/).slice(1);
const samples = [];
for (const line of lines) {
  if (!line.trim()) continue;
  const [rowDate, timeKst, rawCars, status] = line.split(',');
  if (rowDate !== date || status !== 'ok' || !timeKst) continue;
  const cars = Number(rawCars);
  const hour = Number(timeKst.slice(0, 2));
  if (!Number.isFinite(cars) || !Number.isInteger(hour)) continue;
  samples.push({ time: timeKst.slice(0, 5), hour, cars });
}

const eveningSamples = samples.filter(s => s.hour >= 20);
if (eveningSamples.length === 0) {
  console.log(JSON.stringify({ date, nowKst: now.hhmm, confirmed: false, reason: 'no_evening_samples' }, null, 2));
  process.exit(2);
}

const peak = eveningSamples.reduce((best, cur) => (cur.cars > best.cars ? cur : best), eveningSamples[0]);
const latest = eveningSamples[eveningSamples.length - 1];
const netDrop = peak.cars - latest.cars;
const hasHour21Plus = eveningSamples.some(s => s.hour >= 21);

let recent3Spread = null;
if (eveningSamples.length >= 3) {
  const last3 = eveningSamples.slice(-3).map(s => s.cars);
  recent3Spread = Math.max(...last3) - Math.min(...last3);
}

const clearedBelow1200 = latest.cars <= 1200;
const stabilizedAfterMajorOutflow = netDrop >= 700 && recent3Spread !== null && recent3Spread <= 30;
const reachedWindowEnd = now.hhmm >= '23:10';

const confirmed =
  hasHour21Plus &&
  netDrop >= 500 &&
  (clearedBelow1200 || stabilizedAfterMajorOutflow || reachedWindowEnd);

const reasons = [];
if (!hasHour21Plus) reasons.push('waiting_for_21h_plus_sample');
if (netDrop < 500) reasons.push(`net_drop_too_small(${netDrop}<500)`);
if (hasHour21Plus && netDrop >= 500 && !confirmed) {
  reasons.push('exit_still_in_progress(waiting_for_<=1200_or_stabilized_or_23:10)');
}

console.log(
  JSON.stringify(
    {
      date,
      nowKst: now.hhmm,
      confirmed,
      eveningSampleCount: eveningSamples.length,
      hasHour21Plus,
      eveningPeak: peak,
      latest,
      netDrop,
      recent3Spread,
      triggers: {
        clearedBelow1200,
        stabilizedAfterMajorOutflow,
        reachedWindowEnd,
      },
      reasons,
    },
    null,
    2,
  ),
);

process.exit(confirmed ? 0 : 2);
