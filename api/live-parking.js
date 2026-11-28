const DEFAULT_LIVE_PARKING_UPSTREAM =
  'https://www.ksponco.or.kr/online/main/parkingorsApi.do?apiKey=PARKING21803504';
const LIVE_PARKING_UPSTREAM =
  process.env.KSPO_LIVE_PARKING_URL || DEFAULT_LIVE_PARKING_UPSTREAM;

export default async function handler(_req, res) {
  try {
    const upstream = await fetch(LIVE_PARKING_UPSTREAM, {
      signal: AbortSignal.timeout(8000),
    });
    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: `Upstream HTTP ${upstream.status}` });
    }
    const data = await upstream.json();
    res.setHeader('Cache-Control', 'public, s-maxage=20, stale-while-revalidate=20');
    return res.status(200).json(data);
  } catch (error) {
    return res.status(502).json({
      error: error instanceof Error ? error.message : 'Upstream fetch failed',
    });
  }
}
