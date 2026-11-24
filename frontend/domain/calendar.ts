const KST_OFFSET_MS = 9 * 3_600_000;
const DAY_MS = 86_400_000;

// Korean public holidays other than ordinary Sundays, including temporary and substitute holidays.
// 2025 election: https://www.korea.kr/news/policyNewsView.do?newsId=148941443
// 2026/2027 updates: https://www.kasa.go.kr/bbs/BBSMSTR_000000000018/view.do?nttId=B000000003234Li6nD2
const KOREA_HOLIDAYS: ReadonlySet<string> = new Set([
  // 2025
  '2025-01-01', '2025-01-27', '2025-01-28', '2025-01-29', '2025-01-30',
  '2025-03-01', '2025-03-03', '2025-05-05', '2025-05-06', '2025-06-03', '2025-06-06',
  '2025-08-15', '2025-10-03', '2025-10-05', '2025-10-06', '2025-10-07', '2025-10-08', '2025-10-09', '2025-12-25',
  // 2026
  '2026-01-01', '2026-02-16', '2026-02-17', '2026-02-18',
  '2026-03-01', '2026-03-02', '2026-05-01', '2026-05-05', '2026-05-24', '2026-05-25', '2026-06-03', '2026-06-06', '2026-07-17',
  '2026-08-15', '2026-08-17', '2026-09-24', '2026-09-25', '2026-09-26',
  '2026-10-03', '2026-10-05', '2026-10-09', '2026-12-25',
  // 2027
  '2027-01-01', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09',
  '2027-03-01', '2027-05-01', '2027-05-03', '2027-05-05', '2027-05-13', '2027-06-06', '2027-07-17', '2027-07-19',
  '2027-08-15', '2027-08-16', '2027-09-14', '2027-09-15', '2027-09-16',
  '2027-10-03', '2027-10-04', '2027-10-09', '2027-10-11', '2027-12-25', '2027-12-27',
]);

export const formatNumber = (value: number) => value.toLocaleString('ko-KR');

export const koreaDate = (timestamp = Date.now()) =>
  new Date(timestamp + KST_OFFSET_MS).toISOString().slice(0, 10);

export const koreaHour = (timestamp = Date.now()) =>
  new Date(timestamp + KST_OFFSET_MS).getUTCHours();

export const toKoreaDateTimeInput = (timestamp = Date.now()) =>
  new Date(timestamp + KST_OFFSET_MS).toISOString().slice(0, 16);

export const parseKoreaDateTime = (localInput: string) => Date.parse(`${localInput}:00+09:00`);

export const formatClock = (timestamp: number) =>
  new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(timestamp);

export const formatDateTimeShort = (timestamp: number) =>
  new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(timestamp);

export const hourLabel = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

export const shortDate = (date: string) => date.slice(5).replace('-', '.');

export const parseTimeToMinutes = (time: string) => {
  if (!/^\d{2}:\d{2}$/.test(time)) return NaN;
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
};

export const dayOfWeek = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

export const isWeekendDay = (date: string) => {
  const dow = dayOfWeek(date);
  return dow === 0 || dow === 6;
};

export const isKoreaHoliday = (date: string) => KOREA_HOLIDAYS.has(date);

export const isMonthEnd = (date: string) => {
  const dt = new Date(`${date}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.getUTCDate() === 1;
};

export const seasonDayOfYear = (date: string) => Date.parse(`2024-${date.slice(5)}T00:00:00Z`) / DAY_MS;

export function formatDuration(ms: number): string {
  const totalMinutes = Math.max(0, Math.floor(ms / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) return `${mins}분`;
  return mins === 0 ? `${hours}시간` : `${hours}시간 ${mins}분`;
}

export function enumerateDates(startDate: string, endDate: string, maxDays = 7): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return [];
  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const endMs = Date.parse(`${endDate}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs || maxDays <= 0) return [];
  const dates: string[] = [];
  for (let ts = startMs; ts <= endMs && dates.length < maxDays; ts += DAY_MS) {
    dates.push(new Date(ts).toISOString().slice(0, 10));
  }
  return dates;
}

function escapeIcsText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function formatIcsUtc(timestamp: number): string {
  return new Date(timestamp).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function buildCalendarIcs({
  title,
  location,
  description,
  date,
  startTime,
  endTime,
}: {
  readonly title: string;
  readonly location: string;
  readonly description: string;
  readonly date: string;
  readonly startTime: string;
  readonly endTime: string;
}): string {
  const startTs = parseKoreaDateTime(`${date}T${startTime}`);
  let endTs = parseKoreaDateTime(`${date}T${endTime}`);
  if (!Number.isFinite(startTs)) {
    throw new Error('Invalid calendar start date or time');
  }
  if (!Number.isFinite(endTs) || endTs <= startTs) {
    endTs = startTs + 3 * 3_600_000;
  }
  const stamp = formatIcsUtc(Date.now());
  const uid = `olpark-${date}-${startTime.replace(':', '')}@park-plan`;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Olpark Parking Plan//KR',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${formatIcsUtc(startTs)}`,
    `DTEND:${formatIcsUtc(endTs)}`,
    `SUMMARY:${escapeIcsText(title)}`,
    `LOCATION:${escapeIcsText(location)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}
