// 주말 공연 실측 로그(field-log/live-YYYY-MM-DD.csv)와 모델 예측치 비교 스크립트
// 사용: node --experimental-strip-types scripts/compare-field-log.mjs [YYYY-MM-DD] [startHH:MM] [endHH:MM] [audience]
import fs from 'node:fs';
import path from 'node:path';
import { CAPACITY } from '../frontend/domain/constants.ts';
import { ParkingCongestionModel } from '../frontend/services/parkingModel.ts';

function kstToday() {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function parseMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    throw new Error(`Invalid time format: ${hhmm}`);
  }
  return h * 60 + m;
}

const rootDir = path.resolve(import.meta.dirname, '..');
const date = process.argv[2] ?? kstToday();
const startStr = process.argv[3] ?? '17:00';
const endStr = process.argv[4] ?? '20:00';
const audience = Number(process.argv[5] ?? 18000);

const startMinute = parseMinutes(startStr);
const endMinute = parseMinutes(endStr);

const logPath = path.join(rootDir, 'field-log', `live-${date}.csv`);
if (!fs.existsSync(logPath)) {
  console.error(`로그 파일이 없습니다: ${logPath}`);
  console.error(`먼저 실행하세요: node scripts/log-live-parking.mjs 5`);
  process.exit(1);
}

const logLines = fs.readFileSync(logPath, 'utf8').trim().split(/\r?\n/).slice(1);
const hourlySamples = new Map();
for (const line of logLines) {
  if (!line.trim()) continue;
  const [rowDate, timeKst, parkingSumRaw, status] = line.split(',');
  if (rowDate !== date || status !== 'ok') continue;
  const cars = Number(parkingSumRaw);
  const hour = Number(timeKst?.slice(0, 2));
  if (!Number.isFinite(cars) || !Number.isInteger(hour) || hour < 0 || hour > 23) continue;
  const list = hourlySamples.get(hour) ?? [];
  list.push(cars);
  hourlySamples.set(hour, list);
}

const historyPath = path.join(rootDir, 'frontend', 'public', 'data', 'parking-history.json');
const historyJson = JSON.parse(fs.readFileSync(historyPath, 'utf8'));
const model = new ParkingCongestionModel(historyJson.rows);

const forecast = model.predictDay({
  date,
  hasEvent: true,
  startMinute,
  endMinute,
  audience,
  weatherMode: 'clear',
});

console.log(`# ${date} 실측 vs 예측 비교 (공연 ${startStr}~${endStr}, 관람객 ${audience.toLocaleString()}명 가정, 맑음 기준)`);
console.log('');
console.log('| 시각 | 3개문 실측 평균 (2,200면) | 실측 점유율 | 전체 예측 (2,800면) | 예측 점유율 | 표본수 |');
console.log('| --- | ---: | ---: | ---: | ---: | ---: |');

for (const point of forecast) {
  const samples = hourlySamples.get(point.hour);
  if (!samples || !samples.length) continue;
  const avgLive = Math.round(samples.reduce((sum, v) => sum + v, 0) / samples.length);
  const liveRatioPct = Math.round((avgLive * 100) / CAPACITY.liveThreeGates);
  const liveRatioText = avgLive > CAPACITY.liveThreeGates ? '기준 면수 초과' : `${liveRatioPct}%`;
  const predText = point.cars === null ? '-' : `${Math.round(point.cars)}대`;
  const predRatioText = point.cars === null ? '-' : `${Math.round((point.cars * 100) / CAPACITY.parkTotal)}%`;
  console.log(`| ${point.time} | ${avgLive}대 | ${liveRatioText} | ${predText} | ${predRatioText} | ${samples.length}건 |`);
}

console.log('');
console.log('※ 기준 안내: 실시간 API(parking_sum)는 동2·남2·북2문(2,200면) 합계이며, 예측 모델은 공원 전체(2,800면) 기준입니다. 집계 범위가 달라 단순 차감·비례 환산 없이 병행 비교합니다.');
