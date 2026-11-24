import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const directory = new URL('../frontend/public/data/', import.meta.url);
const historyEndpoint = 'https://api.kcisa.kr/openapi/API_CPM_009/request';
const eventPage = 'https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoListText?mid=a20301010200';
const eventAjaxEndpoint = 'https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoListTextAjax.es';

function decode(text) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, name) => {
    if (name[0] !== '#') return entities[name] ?? match;
    const code = name.startsWith('#x') ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : match;
  }).trim();
}

function tag(xml, name) {
  const value = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1] ?? '';
  return value.startsWith('<![CDATA[') ? value.slice(9, -3).trim() : decode(value);
}

function field(text, name) {
  return text.match(new RegExp(`(?:^|,)\\s*${name}\\s*:\\s*([^,]*)`))?.[1].trim() ?? '';
}

function number(value) {
  return value !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
}

async function request(url, options) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(25_000) });
    if (response.ok) return response;
    if (response.status !== 429) throw new Error(`HTTP ${response.status}`);
    await response.body?.cancel();
    const retryAfter = Number(response.headers.get('retry-after'));
    await delay(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 30) * 1000 : 2000 * (attempt + 1));
  }
  throw new Error('HTTP 429: source rate limit');
}

async function save(name, value) {
  await mkdir(directory, { recursive: true });
  await writeFile(new URL(name, directory), `${JSON.stringify(value)}\n`);
}

async function syncHistory() {
  const key = process.env.KCISA_SERVICE_KEY;
  if (!key) throw new Error('KCISA_SERVICE_KEY is required.');
  const rows = new Map();
  let count = 0;
  let total = Infinity;
  for (let page = 1; count < total; page++) {
    if (page > 1) await delay(1500);
    const url = new URL(historyEndpoint);
    url.searchParams.set('serviceKey', decodeURIComponent(key));
    url.searchParams.set('numOfRows', '2000');
    url.searchParams.set('pageNo', String(page));
    const xml = await (await request(url)).text();
    if (tag(xml, 'resultCode') !== '0000') throw new Error('Culture Portal did not authorize the data request.');
    total = Number(tag(xml, 'totalCount'));
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)];
    if (!Number.isInteger(total) || total <= 0 || !items.length || count + items.length > total || Number(tag(xml, 'pageNo')) !== page) {
      throw new Error('Unexpected history pagination.');
    }
    count += items.length;
    for (const [, item] of items) {
      const timestamp = tag(item, 'ISSUED_DATE');
      const title = tag(item, 'TITLE');
      const description = tag(item, 'DESCRIPTION');
      const cars = number(field(description, '주차대수'));
      if (!/^\d{4}-\d{2}-\d{2} (?:[01]\d|2[0-3]):00:00$/.test(timestamp) || cars === null || cars < 0) continue;
      const audience = number(field(title, '공연관람객수'));
      const event = /공연명\s*:\s*\S/.test(title.split(/,\s*공연관람객수/)[0]) || audience > 0;
      if (rows.has(timestamp)) throw new Error('Duplicate history timestamp.');
      rows.set(timestamp, [timestamp.slice(0, 10), Number(timestamp.slice(11, 13)), cars, event ? 1 : 0,
        audience, number(field(description, '기온')), number(field(description, '강수량')), field(description, '휴일') ? 1 : 0]);
    }
    console.log(`History: ${count}/${total} source records`);
  }
  const ordered = [...rows.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, row]) => row);
  if (!ordered.length) throw new Error('No usable hourly parking records.');
  await save('parking-history.json', { fetchedAt: new Date().toISOString(), total, rows: ordered });
  console.log(`Saved ${ordered.length} usable hourly records.`);
}

function upcomingMonthKeys(count = 3) {
  const kstNow = new Date(Date.now() + 9 * 3_600_000);
  const baseYear = kstNow.getUTCFullYear();
  const baseMonth = kstNow.getUTCMonth();
  return Array.from({ length: count }, (_, offset) => {
    const dt = new Date(Date.UTC(baseYear, baseMonth + offset, 1));
    return `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}

async function syncEvents() {
  const byId = new Map();
  for (const nowYM of upcomingMonthKeys(3)) {
    try {
      const response = await request(eventAjaxEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json;charset=UTF-8' },
        body: JSON.stringify({ nowYM, plcCd: '' }),
      });
      const payload = await response.json();
      const rows = Array.isArray(payload) && Array.isArray(payload[0]) ? payload[0] : [];
      for (const item of rows) {
        const id = String(item?.evtSeq ?? '').trim();
        const title = decode(String(item?.title ?? ''));
        const startDate = String(item?.beginDt ?? '').trim();
        const endDate = String(item?.endDt ?? '').trim();
        const venue = decode(String(item?.plc ?? ''));
        if (!id || !title || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) continue;
        byId.set(id, { id, title, startDate, endDate, venue });
      }
    } catch (error) {
      console.warn(`Monthly event sync skipped for ${nowYM}: ${error.message}`);
    }
  }

  // Fallback to current-month HTML table if AJAX returned nothing
  if (!byId.size) {
    const html = await (await request(eventPage)).text();
    const table = html.match(/<tbody\s+id="rowSpace">([\s\S]*?)<\/tbody>/i)?.[1] ?? '';
    for (const [, id, title, startDate, endDate, venue] of table.matchAll(/<a\b[^>]*href="[^"]*\bevtSeq=(\d+)"[^>]*>([^<]+)<\/a>[\s\S]*?<span class="date">\s*(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})\s*<\/span>[\s\S]*?<em class="place">([^<]+)<\/em>/gi)) {
      byId.set(id, { id, title: decode(title), startDate, endDate, venue: decode(venue) });
    }
  }

  const events = [...byId.values()].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id));
  if (!events.length) throw new Error('The official events table had no readable rows.');
  await save('events.json', { fetchedAt: new Date().toISOString(), events });
  console.log(`Saved ${events.length} official events.`);
}

const task = process.argv[2];
try {
  if (task === 'history') await syncHistory();
  else if (task === 'events') await syncEvents();
  else throw new Error('Choose history or events.');
} catch (error) {
  console.error(`Data sync failed: ${error.message}`);
  process.exitCode = 1;
}
