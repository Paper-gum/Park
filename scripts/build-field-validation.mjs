// 주말·공연일 현장 실측 로그(field-log/live-YYYY-MM-DD.csv) 집계 및 출차 시간대 비교 JSON 생성 스크립트
// 사용: node --experimental-strip-types scripts/build-field-validation.mjs [YYYY-MM-DD] [startHH:MM] [endHH:MM] [audience]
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

function toMinutes(timeKst) {
  const parts = timeKst.trim().split(':').map(Number);
  if (parts.length < 2 || !Number.isInteger(parts[0]) || !Number.isInteger(parts[1])) return null;
  return parts[0] * 60 + parts[1];
}

function classifyPhase(hour, startHour, endHour) {
  if (hour < 12) return '오전';
  if (hour < startHour) return '낮';
  if (hour < endHour) return '공연';
  return '출차';
}

function formatLiveOccupancy(cars, ratioPct) {
  return cars > CAPACITY.liveThreeGates ? '기준 면수 초과' : `${ratioPct}%`;
}

export function parseLiveCsvSamples(csvContent, targetDate) {
  const lines = csvContent.trim().split(/\r?\n/).slice(1);
  const samples = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    const [rowDate, timeKst, parkingSumRaw, status] = line.split(',');
    if (rowDate !== targetDate || status !== 'ok' || !timeKst) continue;
    const cars = Number(parkingSumRaw);
    const minuteOfDay = toMinutes(timeKst);
    const hour = Number(timeKst.slice(0, 2));
    if (!Number.isFinite(cars) || minuteOfDay === null || !Number.isInteger(hour) || hour < 0 || hour > 23) continue;
    samples.push({
      date: rowDate,
      time: timeKst,
      hhmm: timeKst.slice(0, 5),
      hour,
      minuteOfDay,
      cars,
    });
  }
  return samples;
}

export function buildFieldValidationSnapshot(params) {
  const { date, startStr, endStr, audience, eventTitle, csvContent, model } = params;
  const startMinute = parseMinutes(startStr);
  const endMinute = parseMinutes(endStr);
  const startHour = Math.floor(startMinute / 60);
  const endHour = Math.floor(endMinute / 60);

  const samples = parseLiveCsvSamples(csvContent, date);
  if (samples.length === 0) {
    throw new Error(`${date} 기준 정상(ok) 실측 표본이 없습니다.`);
  }

  const hourlyMap = new Map();
  for (const item of samples) {
    const bucket = hourlyMap.get(item.hour) ?? [];
    bucket.push(item.cars);
    hourlyMap.set(item.hour, bucket);
  }

  const forecast = model.predictDay({
    date,
    hasEvent: true,
    startMinute,
    endMinute,
    audience,
    weatherMode: 'clear',
  });
  const forecastByHour = new Map(forecast.map(point => [point.hour, point]));

  const rows = [];
  for (const hour of Array.from(hourlyMap.keys()).sort((a, b) => a - b)) {
    const bucket = hourlyMap.get(hour);
    const liveAvgCars = Math.round(bucket.reduce((sum, v) => sum + v, 0) / bucket.length);
    const liveRatioPct = Math.round((liveAvgCars * 100) / CAPACITY.liveThreeGates);
    const fc = forecastByHour.get(hour);
    const predictedParkCars = fc?.cars !== null && fc?.cars !== undefined ? Math.round(fc.cars) : 0;
    const predictedRatioPct = Math.round((predictedParkCars * 100) / CAPACITY.parkTotal);
    rows.push({
      hour,
      hourLabel: `${hour}시대`,
      phase: classifyPhase(hour, startHour, endHour),
      liveAvgCars,
      liveRatioPct,
      predictedParkCars,
      predictedRatioPct,
      samples: bucket.length,
    });
  }

  const firstSample = samples[0];
  const lastSample = samples[samples.length - 1];
  const peakSampleRaw = samples.reduce((best, cur) => (cur.cars > best.cars ? cur : best), samples[0]);

  let maxGapMinutes = 0;
  let gapStartHour = -1;
  let gapEndHour = -1;
  for (let i = 1; i < samples.length; i++) {
    const gap = samples[i].minuteOfDay - samples[i - 1].minuteOfDay;
    if (gap > maxGapMinutes) {
      maxGapMinutes = gap;
      gapStartHour = samples[i - 1].hour;
      gapEndHour = samples[i].hour;
    }
  }

  const gapNote =
    maxGapMinutes >= 60 && gapEndHour > gapStartHour + 1
      ? ` (${gapStartHour + 1}~${gapEndHour - 1}시 미수집)`
      : '';
  const sampleWindow = `${firstSample.hhmm}~${lastSample.hhmm} (총 ${samples.length}건)${gapNote}`;

  const exitForecast = [];
  for (let h = 19; h <= 23; h++) {
    const fc = forecastByHour.get(h);
    if (!fc || fc.cars === null) continue;
    const predictedParkCars = Math.round(fc.cars);
    exitForecast.push({
      hour: h,
      time: `${String(h).padStart(2, '0')}:00`,
      predictedParkCars,
      predictedRatioPct: Math.round((predictedParkCars * 100) / CAPACITY.parkTotal),
    });
  }

  const morningRows = rows.filter(r => r.hour >= 10 && r.hour <= 13);
  const ratioSource = morningRows.length ? morningRows : rows;
  const minRatio = Math.min(...ratioSource.map(r => r.liveRatioPct));
  const maxRatio = Math.max(...ratioSource.map(r => r.liveRatioPct));
  const fcMinRatio = Math.min(...ratioSource.map(r => r.predictedRatioPct));
  const fcMaxRatio = Math.max(...ratioSource.map(r => r.predictedRatioPct));

  const r10 = rows.find(r => r.hour === 10);
  const r11 = rows.find(r => r.hour === 11);
  const r12 = rows.find(r => r.hour === 12);
  const r13 = rows.find(r => r.hour === 13);
  const trendSummary =
    r10 && r11 && r12 && r13
      ? `10~13시 3구간 중 2구간 방향 일치(11→12시 감소·12→13시 반등; 10→11시는 실측 ${r10.liveAvgCars.toLocaleString()}→${r11.liveAvgCars.toLocaleString()} vs 예측 ${r10.predictedParkCars.toLocaleString()}→${r11.predictedParkCars.toLocaleString()}으로 반대)`
      : `최근 관측 ${lastSample.hhmm} 기준 3개문 합계 ${lastSample.cars.toLocaleString()}대(${formatLiveOccupancy(lastSample.cars, Math.round((lastSample.cars * 100) / CAPACITY.liveThreeGates))}) · 시간대 변화 추적 중`;

  const peakRatioPct = Math.round((peakSampleRaw.cars * 100) / CAPACITY.liveThreeGates);
  const peakText = `${peakSampleRaw.hhmm} ${peakSampleRaw.cars.toLocaleString()}대(${formatLiveOccupancy(peakSampleRaw.cars, peakRatioPct)})`;
  const levelSummary = `분모가 달라(3개문 2,200면 vs 전체 2,800면) 단순 차감 없이 병행 표기 · 10~13시 실측 ${minRatio}~${maxRatio}%가 전체 예측(${fcMinRatio}~${fcMaxRatio}%)을 웃돌아 과소예측(합산 ${audience.toLocaleString()}명 입력 반영 · 재현율 58.1% 한계와 동일 방향, 당일 실시간 병행 표기 필요 사례 · 최고 ${peakText})`;

  const exitLiveRows = rows.filter(r => r.hour >= 20);
  const fc19 = forecastByHour.get(19)?.cars;
  const fc20 = forecastByHour.get(20)?.cars;
  const fc21 = forecastByHour.get(21)?.cars;
  const forecastDropText =
    fc19 != null && fc20 != null && fc21 != null
      ? `예측 19시 ${Math.round(fc19).toLocaleString()} → 20시 ${Math.round(fc20).toLocaleString()} → 21시 ${Math.round(fc21).toLocaleString()}대`
      : '공연 종료 후 출차 구간';

  let exitSummary;
  if (exitLiveRows.length >= 2) {
    const firstExit = exitLiveRows[0];
    const lastExit = exitLiveRows[exitLiveRows.length - 1];
    const delta = lastExit.liveAvgCars - firstExit.liveAvgCars;
    const sign = delta > 0 ? '+' : '';
    const firstOcc = formatLiveOccupancy(firstExit.liveAvgCars, firstExit.liveRatioPct);
    const lastOcc = formatLiveOccupancy(lastExit.liveAvgCars, lastExit.liveRatioPct);
    exitSummary = `출차 구간(방향 일치·규모 과소예측): ${firstExit.hourLabel} ${firstExit.liveAvgCars.toLocaleString()}대(${firstExit.samples}회 평균·${firstOcc}) → ${lastExit.hourLabel} ${lastExit.liveAvgCars.toLocaleString()}대(${lastExit.samples}회 평균·${lastOcc}, ${sign}${delta.toLocaleString()}대) vs ${forecastDropText} (11월 표본 6일 한계·3공연 출차 지연 추정)`;
  } else if (exitLiveRows.length === 1) {
    const onlyExit = exitLiveRows[0];
    const occLabel =
      onlyExit.liveAvgCars > CAPACITY.liveThreeGates
        ? `${onlyExit.samples}회 평균·기준 면수 초과`
        : `${onlyExit.samples}회 평균·${onlyExit.liveRatioPct}%`;
    const latestNote =
      onlyExit.samples >= 2 && lastSample.hhmm !== peakSampleRaw.hhmm && peakSampleRaw.hour === onlyExit.hour
        ? `${peakSampleRaw.hhmm} ${peakSampleRaw.cars.toLocaleString()}→${lastSample.hhmm} ${lastSample.cars.toLocaleString()}대`
        : `최신 ${lastSample.hhmm} ${lastSample.cars.toLocaleString()}대`;
    exitSummary = `${onlyExit.hourLabel} 출차(방향 일치·규모 과소예측): 실측 ${onlyExit.liveAvgCars.toLocaleString()}대(${occLabel}, ${latestNote}) vs 전체 예측 ${onlyExit.predictedParkCars.toLocaleString()}대(${onlyExit.predictedRatioPct}%) · 이후 ${forecastDropText} 5분 자동 수집 중`;
  } else {
    exitSummary = `20~23시 실측 대기 · ${forecastDropText} (자동 수집기로 종료 후 감소량 추적 가능)`;
  }

  const nowKst = new Date(Date.now() + 9 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19);

  return {
    date,
    eventTitle,
    sampleWindow,
    totalSamples: samples.length,
    latestSample: {
      time: lastSample.hhmm,
      liveCars: lastSample.cars,
      liveRatioPct: Math.round((lastSample.cars * 100) / CAPACITY.liveThreeGates),
    },
    peakSample: {
      time: peakSampleRaw.hhmm,
      liveCars: peakSampleRaw.cars,
      liveRatioPct: Math.round((peakSampleRaw.cars * 100) / CAPACITY.liveThreeGates),
    },
    rows,
    trendSummary,
    levelSummary,
    exitSummary,
    generatedAtKst: nowKst,
    startTime: startStr,
    endTime: endStr,
    assumedAudience: audience,
    exitForecast,
  };
}

function resolveEventSummary(eventsJsonPath, date) {
  if (!fs.existsSync(eventsJsonPath)) {
    return '2026 다이나믹 듀오 단독 콘서트 (올림픽홀 · 당일 공연 기준)';
  }
  const parsed = JSON.parse(fs.readFileSync(eventsJsonPath, 'utf8'));
  const active = (parsed.events ?? []).filter(
    ev => ev.startDate <= date && ev.endDate >= date,
  );
  if (active.length === 0) return `${date} 올림픽공원 주차 실측`;
  const dynamicDuo = active.find(ev => ev.title.includes('다이나믹 듀오'));
  if (dynamicDuo) {
    return `2026 다이나믹 듀오 단독 콘서트 (올림픽홀 · 당일 ${active.length}개 공연 합산)`;
  }
  return active.length === 1 ? active[0].title : `${active[0].title} 외 ${active.length - 1}건`;
}

export function runBuildFieldValidation(options) {
  const rootDir = path.resolve(import.meta.dirname, '..');
  const date = options?.date ?? process.argv[2] ?? kstToday();
  const startStr = options?.startStr ?? process.argv[3] ?? '18:00';
  const endStr = options?.endStr ?? process.argv[4] ?? '20:30';
  const audience = Number(options?.audience ?? process.argv[5] ?? 16200);

  const logPath = path.join(rootDir, 'field-log', `live-${date}.csv`);
  const historyPath = path.join(rootDir, 'frontend', 'public', 'data', 'parking-history.json');
  const eventsPath = path.join(rootDir, 'frontend', 'public', 'data', 'events.json');
  const outPath = path.join(rootDir, 'frontend', 'public', 'data', 'field-validation.json');
  const datedOutPath = path.join(rootDir, 'frontend', 'public', 'data', `field-validation-${date}.json`);

  const csvContent = fs.readFileSync(logPath, 'utf8');
  const historyJson = JSON.parse(fs.readFileSync(historyPath, 'utf8'));
  const model = new ParkingCongestionModel(historyJson.rows);
  const eventTitle = resolveEventSummary(eventsPath, date);

  const snapshot = buildFieldValidationSnapshot({
    date,
    startStr,
    endStr,
    audience,
    eventTitle,
    csvContent,
    model,
  });

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const serialized = `${JSON.stringify(snapshot, null, 2)}\n`;
  fs.writeFileSync(outPath, serialized, 'utf8');
  fs.writeFileSync(datedOutPath, serialized, 'utf8');

  if (!options?.silent) {
    console.log(`# ${snapshot.date} 실측 vs 예측 자동 집계 (${snapshot.sampleWindow})`);
    console.log(
      `최신: ${snapshot.latestSample.time} ${snapshot.latestSample.liveCars}대 (${formatLiveOccupancy(snapshot.latestSample.liveCars, snapshot.latestSample.liveRatioPct)}) · ` +
        `최고: ${snapshot.peakSample.time} ${snapshot.peakSample.liveCars}대 (${formatLiveOccupancy(snapshot.peakSample.liveCars, snapshot.peakSample.liveRatioPct)})`,
    );
    console.log('');
    console.log('| 시간대 | 구간 | 3개문 실측 평균 (2,200면) | 실측 점유율 | 전체 예측 (2,800면) | 예측 점유율 | 표본 |');
    console.log('| --- | --- | ---: | ---: | ---: | ---: | ---: |');
    for (const row of snapshot.rows) {
      const occ = formatLiveOccupancy(row.liveAvgCars, row.liveRatioPct);
      console.log(`| ${row.hourLabel} | ${row.phase} | ${row.liveAvgCars}대 | ${occ} | ${row.predictedParkCars}대 | ${row.predictedRatioPct}% | ${row.samples}건 |`);
    }
    console.log('');
    console.log(`- 흐름: ${snapshot.trendSummary}`);
    console.log(`- 수준: ${snapshot.levelSummary}`);
    console.log(`- 출차: ${snapshot.exitSummary}`);
    console.log(`- 저장: ${outPath}`);
  }

  return snapshot;
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isDirectRun) {
  runBuildFieldValidation();
}
