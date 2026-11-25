import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildCalendarIcs,
  enumerateDates,
  formatDuration,
  isKoreaHoliday,
  isMonthEnd,
  koreaHour,
  parseKoreaDateTime,
  parseTimeToMinutes,
} from '../frontend/domain/calendar.ts';
import {
  CAPACITY,
  findParkingZone,
  GATES,
  kakaoMapSearchUrl,
  matchVenue,
  naverMapSearchUrl,
  PARKING_ZONES,
} from '../frontend/domain/constants.ts';
import {
  buildArrivalPlan,
  buildDeparturePlan,
  classifyCongestion,
  computeEventPeakBadge,
  computeLiveCalibration,
  evaluateDelayedDepartureFee,
  findPeakPoint,
  remainingSpots,
  summarizeShortTermTrend,
} from '../frontend/domain/congestion.ts';
import { calculateParkingFee } from '../frontend/domain/parkingFee.ts';
import { buildQuickDecision } from '../frontend/domain/quickGuide.ts';
import { calculateTransferLotFee, recommendTransferLots, SUBWAY_ROUND_TRIP_FARE } from '../frontend/domain/transferParking.ts';
import { ParkingCongestionModel } from '../frontend/services/parkingModel.ts';
import { ParkingMemoStore } from '../frontend/services/storage.ts';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  PASS  ${name}`);
}

console.log('Running Olympic Park domain & model verification suite...\n');

// 1. Calendar & Holiday tests
test('Calendar: detects 2025-2027 official Korean holidays & month ends', () => {
  assert.equal(isKoreaHoliday('2026-07-17'), true);
  assert.equal(isKoreaHoliday('2026-12-25'), true);
  assert.equal(isKoreaHoliday('2027-01-01'), true);
  assert.equal(isKoreaHoliday('2027-07-19'), true);
  assert.equal(isKoreaHoliday('2026-11-27'), false);
  assert.equal(isMonthEnd('2025-02-28'), true);
  assert.equal(isMonthEnd('2025-02-27'), false);
  assert.equal(parseTimeToMinutes('19:30'), 1170);
  assert.ok(Number.isNaN(parseTimeToMinutes('')));
  assert.equal(formatDuration(150 * 60_000), '2시간 30분');
});

// 2. Parking Fee Calculator tests
test('ParkingFee: free 10-minute grace period', () => {
  const entry = parseKoreaDateTime('2026-11-27T18:00');
  const exit = parseKoreaDateTime('2026-11-27T18:10');
  const res = calculateParkingFee({ entryTs: entry, exitTs: exit, vehicle: 'small', halfDiscount: false });
  assert.equal(res.fee, 0);
  assert.equal(res.isFreeGrace, true);
});

test('ParkingFee: small vs large, 50% discount, and daily cap', () => {
  const entry = parseKoreaDateTime('2026-11-27T18:00');
  // 2 hours = 10 min free + 110 min (11 units * 600 = 6,600)
  const exit2h = parseKoreaDateTime('2026-11-27T20:00');
  assert.equal(calculateParkingFee({ entryTs: entry, exitTs: exit2h, vehicle: 'small', halfDiscount: false }).fee, 6600);
  assert.equal(calculateParkingFee({ entryTs: entry, exitTs: exit2h, vehicle: 'small', halfDiscount: true }).fee, 3300);
  assert.equal(calculateParkingFee({ entryTs: entry, exitTs: exit2h, vehicle: 'large', halfDiscount: false }).fee, 13200);

  // 8 hours hits daily cap (20,000 small / 24,000 large)
  const exit8h = parseKoreaDateTime('2026-11-27T23:59');
  const capSmall = calculateParkingFee({ entryTs: entry, exitTs: exit8h, vehicle: 'small', halfDiscount: false });
  assert.equal(capSmall.fee, 20000);
  const capSmallHalf = calculateParkingFee({ entryTs: entry, exitTs: exit8h, vehicle: 'small', halfDiscount: true });
  assert.equal(capSmallHalf.fee, 10000);
});

test('ParkingFee: overnight crossing midnight charges properly', () => {
  const entry = parseKoreaDateTime('2026-11-27T23:55');
  const exit = parseKoreaDateTime('2026-11-28T00:15');
  // 10 min free ends at 00:05; 10 min billed on 11-28 -> 600 KRW
  const res = calculateParkingFee({ entryTs: entry, exitTs: exit, vehicle: 'small', halfDiscount: false });
  assert.equal(res.fee, 600);
});

// 3. Domain constants & congestion tests
test('Domain: 11 parking zones map to valid gates and venues', () => {
  assert.equal(PARKING_ZONES.length, 11);
  for (const zone of PARKING_ZONES) {
    assert.ok(GATES[zone.gateIndex], `Invalid gateIndex for ${zone.id}`);
    assert.ok(matchVenue(zone.plannerVenue), `Invalid plannerVenue for ${zone.id}`);
  }
  assert.equal(findParkingZone('P5').code, 'P5');
  assert.equal(remainingSpots(3100, CAPACITY.parkTotal), 0);
  assert.equal(classifyCongestion(2100, CAPACITY.liveThreeGates).tone, 'full');
  assert.equal(classifyCongestion(2023, CAPACITY.liveThreeGates).tone, 'busy');
  assert.equal(classifyCongestion(2024, CAPACITY.liveThreeGates).tone, 'full');
});

// 4. Encapsulated Storage Repository tests (with mock in-memory localStorage)
test('Storage: ParkingMemoStore saves, normalizes legacy fields, and clears safely', () => {
  const backing = new Map();
  globalThis.localStorage = {
    getItem: k => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => backing.set(k, String(v)),
    removeItem: k => backing.delete(k),
  };
  const store = new ParkingMemoStore('test_key');
  backing.set('test_key', JSON.stringify({ lotName: '북2문 · P5', level: 'B1', spotNumber: 'A-12', entry: '2026-11-27T18:00' }));
  const legacy = store.read();
  assert.equal(legacy.notes, 'B1 · A-12');
  assert.equal(legacy.vehicle, 'small');

  assert.equal(store.save({ lotName: '동2문 · P2', notes: '기둥 4', entry: '2026-11-27T18:30', vehicle: 'large', discount: true }), true);
  const reloaded = store.read();
  assert.equal(reloaded.vehicle, 'large');
  assert.equal(reloaded.discount, true);
  assert.equal(store.clear(), true);
  assert.equal(store.read(), null);
});

// 5. Encapsulated ParkingCongestionModel tests on real 2025 public dataset
const historyJson = JSON.parse(
  fs.readFileSync(new URL('../frontend/public/data/parking-history.json', import.meta.url), 'utf8'),
);
const model = new ParkingCongestionModel(historyJson.rows);

test('Model: filters 111 anomalous days and retains 5,926 clean rows', () => {
  assert.equal(model.quality.rawRows, 7803);
  assert.equal(model.quality.cleanRows, 5926);
  assert.equal(model.quality.excludedDays, 111);
  assert.deepEqual(model.quality.breakdown, { incomplete: 44, outageRegime: 61, boundary: 6 });
});

test('Model: validation outperforms naive baseline on both 5-Fold CV and chronological holdout', () => {
  const report = model.validate();
  assert.equal(report.cv5.mae, 136);
  assert.equal(report.cv5.baselineMae, 183);
  assert.equal(report.cv5.rawMae, 206);
  assert.equal(report.cv5.eventRawMae, 393);
  assert.ok(report.cv5.mae < report.cv5.baselineMae);
  assert.ok(report.cv5.mae < report.cv5.rawMae);
  assert.ok(report.cv5.eventMae < report.cv5.eventBaselineMae);
  assert.ok(report.cv5.eventMae < report.cv5.eventRawMae);
  assert.equal(report.holdout.mae, 207);
  assert.equal(report.rawHoldout.cutoff, report.holdout.cutoff);
  assert.equal(report.rawHoldout.mae, 209);
  assert.ok(report.holdout.mae < report.holdout.baselineMae);
  // Cached validation returns identical object reference
  assert.strictEqual(model.validate(), report);
});

test('Model: holiday flag, multi-concert audience scaling, and day scenario integrity', () => {
  const xmasHoliday = model.predictHour(14, { date: '2026-12-25', phase: 'none', audience: null, temperature: 2, rain: 0, holiday: true });
  const xmasWeekday = model.predictHour(14, { date: '2026-12-25', phase: 'none', audience: null, temperature: 2, rain: 0, holiday: false });
  assert.ok(xmasWeekday.cars - xmasHoliday.cars > 500);

  const dayChart = model.predictDay({
    date: '2026-11-27',
    hasEvent: true,
    startMinute: 19 * 60,
    endMinute: 21 * 60 + 30,
    audience: 15000,
    weatherMode: 'dry',
    weatherByKey: null,
  });
  assert.equal(dayChart.length, 24);
  assert.ok(dayChart.every(p => p.cars !== null && p.available !== null));
  const arrival = buildArrivalPlan(dayChart, '2026-11-27', 19, Date.parse('2026-11-22T00:00:00+09:00'));
  assert.equal(arrival.options.length, 3);
  assert.ok(arrival.best !== null);
  const departure = buildDeparturePlan(dayChart, 22);
  assert.ok(departure.options.length >= 2);
  const visitPeak = findPeakPoint(dayChart, { startHour: 16, endHour: 23 });
  assert.ok(visitPeak.hour >= 16 && visitPeak.hour <= 23);
});

test('Model: handles empty dataset gracefully without throwing', () => {
  const emptyModel = new ParkingCongestionModel([]);
  assert.equal(emptyModel.predictHour(14, { date: '2026-11-27', phase: 'none', audience: null, temperature: null, rain: null }), null);
  assert.equal(emptyModel.validate().cv5.mae, null);
});

// 6. Cross-agency Park & Ride Transfer Parking tests
test('TransferParking: calculates official Seoul public parking fees, 50% transit discount, and daily cap', () => {
  const cheonho4h = calculateTransferLotFee({
    minutes: 240,
    feePer5Min: 360,
    dailyCap: 25900,
    applyTransitDiscount: true,
    transitDiscountEligible: true,
  });
  assert.equal(cheonho4h.regularFee, 17280);
  assert.equal(cheonho4h.finalFee, 8640);
  assert.equal(cheonho4h.discountApplied, true);

  const cheonhoLongCap = calculateTransferLotFee({
    minutes: 1400,
    feePer5Min: 360,
    dailyCap: 25900,
    applyTransitDiscount: true,
    transitDiscountEligible: true,
  });
  assert.equal(cheonhoLongCap.regularFee, 25900);
  assert.equal(cheonhoLongCap.finalFee, 25900);

  const jamsil4h = calculateTransferLotFee({
    minutes: 240,
    feePer5Min: 440,
    dailyCap: 31600,
    applyTransitDiscount: true,
    transitDiscountEligible: false,
  });
  assert.equal(jamsil4h.regularFee, 21120);
  assert.equal(jamsil4h.finalFee, 21120);
  assert.equal(jamsil4h.discountApplied, false);
});

test('TransferParking: loads transfer-parking.json and ranks outflow-favorable transfer lots for weekend concert hours', () => {
  const transferJson = JSON.parse(
    fs.readFileSync(new URL('../frontend/public/data/transfer-parking.json', import.meta.url), 'utf8'),
  );
  assert.equal(transferJson.lots.length, 4);
  assert.equal(transferJson.overlapSummary.overflowDays, 11);

  const ranked = recommendTransferLots({
    dataset: transferJson,
    isWeekendOrHoliday: true,
    targetHour: 16,
    visitMinutes: 240,
    applyTransitDiscount: true,
    preferMongchon: false,
  });
  assert.equal(ranked.length, 4);
  assert.equal(ranked[0].lot.id, 'cheonho');
  assert.equal(ranked[0].flow.tone, 'smooth');
  assert.ok(ranked[0].flow.net < 0);
  assert.ok(ranked[0].savingsVsPark > 0);
  assert.equal(ranked[0].route.station, '올림픽공원역 (5호선)');

  const jamsilRec = ranked.find(item => item.lot.id === 'jamsil');
  assert.ok(jamsilRec);
  assert.equal(jamsilRec.fee.discountApplied, false);

  const mongchonRanked = recommendTransferLots({
    dataset: transferJson,
    isWeekendOrHoliday: true,
    targetHour: 16,
    visitMinutes: 240,
    applyTransitDiscount: true,
    preferMongchon: true,
  });
  assert.equal(mongchonRanked[0].route.station, '몽촌토성역 (8호선)');
});

// 7. Delayed departure fee delta & map search link tests
test('DepartureFee: detects 0 KRW extra fee when already at daily cap and computes delta otherwise', () => {
  const capped = evaluateDelayedDepartureFee({
    date: '2026-11-27',
    entryTime: '16:00',
    immediateOption: { offset: 0, label: '종료 직후', time: '22:00', cars: 2500, available: 300 },
    delayedOption: { offset: 1, label: '+1시간', time: '23:00', cars: 2200, available: 600 },
  });
  assert.ok(capped);
  assert.equal(capped.immediateFee, 20000);
  assert.equal(capped.delayedFee, 20000);
  assert.equal(capped.extraFee, 0);
  assert.equal(capped.alreadyCapped, true);
  assert.equal(capped.extraSpots, 300);

  const uncapped = evaluateDelayedDepartureFee({
    date: '2026-11-27',
    entryTime: '18:00',
    immediateOption: { offset: 0, label: '종료 직후', time: '21:00', cars: 2400, available: 400 },
    delayedOption: { offset: 1, label: '+1시간', time: '22:00', cars: 2100, available: 700 },
  });
  assert.ok(uncapped);
  assert.equal(uncapped.extraFee, 3600);
  assert.equal(uncapped.alreadyCapped, false);
});

test('MapLinks: builds valid encoded Naver Map and Kakao Map search URLs', () => {
  const gateNaver = naverMapSearchUrl('올림픽공원 북2문 주차장');
  const gateKakao = kakaoMapSearchUrl('올림픽공원 북2문 주차장');
  const cheonhoNaver = naverMapSearchUrl('천호역 공영주차장');
  const cheonhoKakao = kakaoMapSearchUrl('천호역 공영주차장');

  assert.equal(gateNaver, 'https://map.naver.com/p/search/%EC%98%AC%EB%A6%BC%ED%94%BD%EA%B3%B5%EC%9B%90%20%EB%B6%812%EB%AC%B8%20%EC%A3%BC%EC%B0%A8%EC%9E%A5');
  assert.equal(gateKakao, 'https://map.kakao.com/?q=%EC%98%AC%EB%A6%BC%ED%94%BD%EA%B3%B5%EC%9B%90%20%EB%B6%812%EB%AC%B8%20%EC%A3%BC%EC%B0%A8%EC%9E%A5');
  assert.ok(cheonhoNaver.startsWith('https://map.naver.com/p/search/'));
  assert.ok(cheonhoKakao.startsWith('https://map.kakao.com/?q='));
});

// 8. Improvements: Calendar ICS, Zone general-visit flags, Weather temp preservation, Live fusion, Timeline, Corridor & Subway fare
test('Calendar: enumerates date ranges, KST hour, and generates valid RFC 5545 .ics output', () => {
  assert.deepEqual(enumerateDates('2026-12-24', '2026-12-26'), ['2026-12-24', '2026-12-25', '2026-12-26']);
  assert.equal(koreaHour(Date.parse('2026-11-27T10:30:00+09:00')), 10);
  const ics = buildCalendarIcs({
    title: '[올팍 주차] 테스트 공연',
    location: '올림픽공원 KSPO DOME (북2문 · P5)',
    description: '추천 진입: 북2문\n예상 남은 자리: 약 800자리',
    date: '2026-12-05',
    startTime: '16:00',
    endTime: '22:00',
  });
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('DTSTART:20261205T070000Z'));
  assert.ok(ics.includes('DTEND:20261205T130000Z'));
  assert.ok(ics.includes('END:VCALENDAR'));
});

test('Domain: marks SOMA and GREEN as general-visit zones and preserves venue zones', () => {
  const general = PARKING_ZONES.filter(z => z.isGeneralVisit).map(z => z.id);
  assert.deepEqual(general, ['SOMA', 'GREEN']);
  assert.equal(Boolean(findParkingZone('P5').isGeneralVisit), false);
});

test('Model: preserves forecast temperature under dry/rain overrides and builds 12-month quality timeline', () => {
  const weatherByKey = new Map([['2026-12-05T18:00', { temperature: -5, rain: 0 }]]);
  const withForecastTemp = model.predictDay({
    date: '2026-12-05',
    hasEvent: true,
    startMinute: 19 * 60,
    endMinute: 21 * 60 + 30,
    audience: 12000,
    weatherMode: 'dry',
    weatherByKey,
  });
  const withoutTemp = model.predictDay({
    date: '2026-12-05',
    hasEvent: true,
    startMinute: 19 * 60,
    endMinute: 21 * 60 + 30,
    audience: 12000,
    weatherMode: 'dry',
    weatherByKey: null,
  });
  // Weather temperature (-5°C vs null) should affect the 18:00 prediction even in dry mode
  assert.notEqual(withForecastTemp[18].cars, withoutTemp[18].cars);

  const timeline = model.getDailyQualityTimeline();
  assert.equal(timeline.months.length, 12);
  assert.equal(timeline.concertDays, 98);
  assert.equal(timeline.concertOverflowDays, 24);
  assert.equal(timeline.nonConcertOverflowDays, 2);
});

test('Fusion: computes live calibration, short-term trend, and multi-day event peak badge', () => {
  const higher = computeLiveCalibration(1980, 1960); // 90% vs 70% (+20%p)
  assert.equal(higher.status, 'higher');
  assert.equal(higher.ratioDeltaPct, 20);

  const aligned = computeLiveCalibration(1540, 1960); // 70% vs 70%
  assert.equal(aligned.status, 'aligned');

  const dayChart = model.predictDay({
    date: '2026-12-05',
    hasEvent: true,
    startMinute: 19 * 60,
    endMinute: 21 * 60 + 30,
    audience: 12000,
    weatherMode: 'dry',
    weatherByKey: null,
  });
  const trend = summarizeShortTermTrend(dayChart, 15);
  assert.ok(trend !== null);
  assert.equal(trend.targetHour, 17);

  const badgeRes = computeEventPeakBadge(
    (hour, cond) => model.predictHour(hour, cond),
    { id: 'test-1', startDate: '2026-12-04', endDate: '2026-12-06', venue: 'KSPO DOME' },
    [{ id: 'test-1', startDate: '2026-12-04', endDate: '2026-12-06', venue: 'KSPO DOME' }],
    '2026-12-01',
  );
  assert.ok(badgeRes !== null);
  assert.ok(badgeRes.peakCars > 2000);
});

test('TransferParking: prioritizes selected corridor and adds subway round-trip fare when enabled', () => {
  const transferJson = JSON.parse(
    fs.readFileSync(new URL('../frontend/public/data/transfer-parking.json', import.meta.url), 'utf8'),
  );
  const southWithSubway = recommendTransferLots({
    dataset: transferJson,
    isWeekendOrHoliday: true,
    targetHour: 16,
    visitMinutes: 240,
    applyTransitDiscount: true,
    preferMongchon: false,
    corridor: 'south',
    includeSubwayFare: true,
  });
  assert.equal(southWithSubway[0].lot.id, 'bokjeong');
  assert.equal(southWithSubway[0].corridorMatch, true);
  assert.equal(southWithSubway[0].subwayFare, SUBWAY_ROUND_TRIP_FARE);
  assert.equal(southWithSubway[0].totalCost, southWithSubway[0].fee.finalFee + SUBWAY_ROUND_TRIP_FARE);
  assert.equal(
    southWithSubway[0].totalSavingsVsPark,
    southWithSubway[0].parkReferenceFee - southWithSubway[0].totalCost,
  );
});

// 9. PWA manifest & offline asset integrity tests
test('PWA: manifest.webmanifest, service worker, and all app icons exist and are valid', () => {
  const publicDir = new URL('../frontend/public/', import.meta.url);
  const manifest = JSON.parse(fs.readFileSync(new URL('manifest.webmanifest', publicDir), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.shortcuts.length, 3);
  assert.ok(manifest.icons.length >= 3);
  for (const icon of manifest.icons) {
    const rel = icon.src.replace(/^\//, '');
    assert.ok(fs.existsSync(new URL(rel, publicDir)), `Missing PWA icon: ${rel}`);
  }
  assert.ok(fs.existsSync(new URL('sw.js', publicDir)), 'Missing service worker sw.js');
  assert.ok(fs.existsSync(new URL('icons/apple-touch-icon.png', publicDir)), 'Missing apple-touch-icon.png');
  assert.ok(fs.existsSync(new URL('icons/favicon.svg', publicDir)), 'Missing favicon.svg');
});

// 10. Unified 3-Second Quick Decision Guide tests
test('QuickGuide: unifies remaining spots, gate detour, corridor transfer lot, and fee into one decision', () => {
  const transferJson = JSON.parse(
    fs.readFileSync(new URL('../frontend/public/data/transfer-parking.json', import.meta.url), 'utf8'),
  );

  const crowdedSouth = buildQuickDecision({
    mode: 'now',
    zoneId: 'P5',
    corridor: 'south',
    stayHours: 4,
    liveCars: 2094,
    shortTermTrend: null,
    currentHour: 15,
    today: '2026-11-28',
    visitDate: '2026-11-28',
    hasEvent: true,
    startHour: 19,
    endHour: 22,
    chart: [],
    transferDataset: transferJson,
  });
  assert.equal(crowdedSouth.availableSpots, 106);
  assert.equal(crowdedSouth.isCrowded, true);
  assert.equal(crowdedSouth.parkRoute.highlightBackup, true);
  assert.equal(crowdedSouth.topTransfer.lot.id, 'bokjeong');
  assert.equal(crowdedSouth.feeSummary.smallRegularFee, 13800);

  const greenZone = buildQuickDecision({
    mode: 'now',
    zoneId: 'GREEN',
    corridor: 'east',
    stayHours: 4,
    liveCars: 2094,
    shortTermTrend: null,
    currentHour: 15,
    today: '2026-11-28',
    visitDate: '2026-11-28',
    hasEvent: false,
    startHour: 14,
    endHour: 18,
    chart: [],
    transferDataset: transferJson,
  });
  assert.equal(greenZone.isSeparateLiveZone, true);
  assert.equal(greenZone.availableSpots, null);
  assert.equal(greenZone.threeGateLiveSpots, 106);
  assert.equal(greenZone.isCrowded, false);
  assert.equal(greenZone.parkRoute.highlightBackup, false);
  assert.equal(greenZone.parkRoute.navQuery, '올림픽공원 남4문 주차장');
  assert.equal(greenZone.topTransfer.lot.id, 'cheonho');

  const weekdayOffice = buildQuickDecision({
    mode: 'now',
    zoneId: 'P5',
    corridor: 'all',
    stayHours: 4,
    liveCars: 2089,
    shortTermTrend: null,
    currentHour: 15,
    today: '2026-11-25',
    hasTodayEvent: false,
    visitDate: '2026-11-25',
    hasEvent: false,
    startHour: 14,
    endHour: 18,
    chart: [],
    transferDataset: transferJson,
  });
  assert.ok(weekdayOffice.verdictSub.includes('월주차'));

  const concertChart = model.predictDay({
    date: '2026-11-27',
    hasEvent: true,
    startMinute: 19 * 60,
    endMinute: 21 * 60 + 30,
    audience: 15000,
    weatherMode: 'dry',
    weatherByKey: null,
  });
  const upcomingConcert = buildQuickDecision({
    mode: 'upcoming',
    zoneId: 'P5',
    corridor: 'all',
    stayHours: 4,
    liveCars: null,
    shortTermTrend: null,
    currentHour: 15,
    today: '2026-11-25',
    visitDate: '2026-11-27',
    hasEvent: true,
    startHour: 19,
    endHour: 22,
    chart: concertChart,
    transferDataset: transferJson,
  });
  assert.ok(upcomingConcert.availableSpots !== null);
  assert.ok(upcomingConcert.statusBadge !== null);
  assert.ok(upcomingConcert.topTransfer !== null);
});

console.log(`\nAll ${passed} tests passed.`);
