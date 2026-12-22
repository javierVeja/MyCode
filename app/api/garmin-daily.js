// Read-only Garmin Personal API test. Deploy as app/api/garmin-daily.js.
const SUPABASE_URL = 'https://jivmgdowkdycqevlwbpa.supabase.co';
const SUPABASE_PUBLIC_KEY = 'sb_publishable_pAgAdBWzXLZ3VIJ2iKNuXg_6vRmQXws';
const BASE = 'https://personal.connectapi.garmin.com';

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.GARMIN_API_KEY;
  const owner = process.env.GARMIN_OWNER_EMAIL?.trim().toLowerCase();
  if (!key || !owner) return res.status(503).json({ error: 'Garmin environment variables missing.' });
  const bearer = (req.headers.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1];
  if (!bearer) return res.status(401).json({ error: 'Sign in to FitTrack.' });
  const date = req.body?.date;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
    return res.status(400).json({ error: 'Provide date as YYYY-MM-DD.' });
  }
  try {
    const auth = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_PUBLIC_KEY, Authorization: `Bearer ${bearer}` },
      signal: AbortSignal.timeout(8000)
    });
    if (!auth.ok) return res.status(401).json({ error: 'FitTrack session expired.' });
    const user = await auth.json();
    if (user.email?.toLowerCase() !== owner) return res.status(403).json({ error: 'Not the Garmin account owner.' });

    const tokenResponse = await fetch(`${BASE}/personalapitoken-service/personal-api/personal-api-key/token`, {
      method: 'POST', headers: { Authorization: `ApiKey ${key}` }, signal: AbortSignal.timeout(15000)
    });
    if (!tokenResponse.ok) return res.status(502).json({ error: `Garmin token HTTP ${tokenResponse.status}` });
    const raw = (await tokenResponse.text()).trim();
    const contentType = tokenResponse.headers.get('content-type') || '';
    let accessToken;
    if (contentType.includes('json') || raw.startsWith('{')) {
      let parsed;
      try { parsed = JSON.parse(raw); }
      catch { return res.status(502).json({ error: 'Invalid Garmin token response.' }); }
      accessToken = parsed.access_token || parsed.accessToken;
    } else {
      accessToken = raw;
    }
    if (!accessToken || /\s/.test(accessToken)) return res.status(502).json({ error: 'Garmin token response was empty or invalid.' });

    const get = async (path) => {
      const response = await fetch(BASE + path, {
        headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) return { httpStatus: response.status };
      const body = await response.text();
      try { return { httpStatus: response.status, data: JSON.parse(body) }; }
      catch { return { httpStatus: response.status, error: 'Garmin returned non-JSON daily data.' }; }
    };
    const [steps, summary] = await Promise.all([
      get(`/usersummary-service/stats/steps/daily/${date}/${date}`),
      get(`/usersummary-service/usersummary/daily?calendarDate=${date}`)
    ]);
    return res.status(200).json({ date, steps, summary });
  } catch (e) {
    console.error('Garmin daily test failed:', e.name);
    return res.status(502).json({ error: 'Garmin request failed or timed out.' });
  }
}
module.exports = handler;
