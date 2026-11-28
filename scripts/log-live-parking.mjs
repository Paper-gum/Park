// 공연일 현장 검증용 실시간 주차 기록기
// 사용:
//   node scripts/log-live-parking.mjs [간격(분), 기본 5] [--once] [--until=23:10] [--auto-stats] [--only-event-days]
// 배포된 Vercel 프록시(/api/live-parking)를 호출하므로 인증키가 필요 없습니다.
// 결과: field-log/live-YYYY-MM-DD.csv (KST 기준, 동2·남2·북2문 합계 2,200면 기준)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ENDPOINT = process.env.LIVE_LOG_ENDPOINT ?? 'https://park-frontend-mu.vercel.app/api/live-parking';
const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'field-log');
const EVENTS_PATH = path.join(ROOT_DIR, 'frontend', 'public', 'data', 'events.json');
const STATS_SCRIPT = path.join(ROOT_DIR, 'scripts', 'build-field-validation.mjs');

const args = process.argv.slice(2);
const positionalInterval = args.find(arg => !arg.startsWith('--') && /^\d+(\.\d+)?$/.test(arg));
const INTERVAL_MIN = Number(positionalInterval ?? 5);
const ONCE = args.includes('--once');
const AUTO_STATS = args.includes('--auto-stats');
const ONLY_EVENT_DAYS = args.includes('--only-event-days');
const untilArg = args.find(arg => arg.startsWith('--until='));
const UNTIL_HHMM = untilArg ? untilArg.slice('--until='.length).trim() : null;

if (UNTIL_HHMM !== null && !/^\d{2}:\d{2}$/.test(UNTIL_HHMM)) {
  console.error(`Invalid --until format (expected HH:MM): ${UNTIL_HHMM}`);
  process.exit(1);
}

function kstParts(date = new Date()) {
  const kst = new Date(date.getTime() + 9 * 3600 * 1000).toISOString();
  return { day: kst.slice(0, 10), time: kst.slice(11, 19), hhmm: kst.slice(11, 16) };
}

function hasEventOnDate(day) {
  if (!fs.existsSync(EVENTS_PATH)) return false;
  const parsed = JSON.parse(fs.readFileSync(EVENTS_PATH, 'utf8'));
  return (parsed.events ?? []).some(ev => ev.startDate <= day && ev.endDate >= day);
}

function runAutoStats(day) {
  try {
    execFileSync(process.execPath, ['--experimental-strip-types', STATS_SCRIPT, day], {
      cwd: ROOT_DIR,
      stdio: 'inherit',
    });
  } catch (error) {
    console.error(`자동 통계 집계 실패: ${error instanceof Error ? error.message : 'unknown'}`);
  }
}

const startDay = kstParts().day;

if (ONLY_EVENT_DAYS && !hasEventOnDate(startDay)) {
  console.log(`${startDay} 기준 등록된 공연 일정이 없어 --only-event-days 옵션으로 종료합니다.`);
  process.exit(0);
}

let timer = null;

async function sample() {
  const { day, time, hhmm } = kstParts();
  if (UNTIL_HHMM && (day > startDay || hhmm > UNTIL_HHMM)) {
    console.log(`KST ${hhmm}이 종료 시각(${UNTIL_HHMM})을 지나 자동 수집을 종료합니다.`);
    if (timer) clearInterval(timer);
    process.exit(0);
  }

  const file = path.join(OUT_DIR, `live-${day}.csv`);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, 'date_kst,time_kst,parking_sum,status\n');

  let cars = '';
  let status = 'ok';
  try {
    const res = await fetch(ENDPOINT, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();
    const raw = Array.isArray(payload) ? payload[0]?.parking_sum : undefined;
    if (raw === undefined || !/^\d+$/.test(String(raw).trim())) throw new Error('invalid parking_sum');
    cars = String(Number(raw));
  } catch (error) {
    status = `error:${error instanceof Error ? error.message : 'unknown'}`.replaceAll(',', ' ');
  }

  fs.appendFileSync(file, `${day},${time},${cars},${status}\n`);
  console.log(`${day} ${time}  parking_sum=${cars || '-'}  ${status}`);

  if (status === 'ok' && AUTO_STATS) {
    runAutoStats(day);
  }

  if (ONCE || (UNTIL_HHMM && hhmm >= UNTIL_HHMM)) {
    if (timer) clearInterval(timer);
    if (!ONCE && UNTIL_HHMM) {
      console.log(`KST ${hhmm} 종료 시각(${UNTIL_HHMM}) 도달로 자동 수집을 마칩니다.`);
    }
    process.exit(0);
  }
}

await sample();
if (!ONCE) {
  timer = setInterval(() => {
    void sample();
  }, INTERVAL_MIN * 60 * 1000);
}
