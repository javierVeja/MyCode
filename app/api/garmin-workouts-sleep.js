// Deploy as app/api/garmin-workouts-sleep.js. Read-only, owner-restricted preview.
const SUPABASE_URL = 'https://jivmgdowkdycqevlwbpa.supabase.co';
const SUPABASE_PUBLIC_KEY = 'sb_publishable_pAgAdBWzXLZ3VIJ2iKNuXg_6vRmQXws';
const BASE = 'https://personal.connectapi.garmin.com';

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.GARMIN_API_KEY;
  const owner = process.env.GARMIN_OWNER_EMAIL?.trim().toLowerCase();
  if (!key || !owner) return res.status(503).json({ error: 'Garmin configuration missing.' });
  const bearer = (req.headers.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1];
  if (!bearer) return res.status(401).json({ error: 'Sign in to FitTrack first.' });
  const date = req.body?.date;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
    return res.status(400).json({ error: 'Invalid date.' });
  }
  try {
    const auth = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_PUBLIC_KEY, Authorization: `Bearer ${bearer}` },
      signal: AbortSignal.timeout(8000)
    });
    if (!auth.ok) return res.status(401).json({ error: 'FitTrack session expired.' });
    const user = await auth.json();
    if (user.email?.toLowerCase() !== owner) return res.status(403).json({ error: 'Garmin access restricted to owner.' });
    const tokenResponse = await fetch(`${BASE}/personalapitoken-service/personal-api/personal-api-key/token`, {
      method: 'POST', headers: { Authorization: `ApiKey ${key}` }, signal: AbortSignal.timeout(15000)
    });
    if (!tokenResponse.ok) return res.status(502).json({ error: `Garmin token HTTP ${tokenResponse.status}` });
    const raw = (await tokenResponse.text()).trim();
    let token;
    if (raw.startsWith('{')) {
      try { const parsed = JSON.parse(raw); token = parsed.access_token || parsed.accessToken; }
      catch { return res.status(502).json({ error: 'Unexpected Garmin token format.' }); }
    } else token = raw;
    if (!token || /\s/.test(token)) return res.status(502).json({ error: 'Invalid Garmin token response.' });
    const get = async path => {
      const response = await fetch(BASE + path, {
        headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) return { httpStatus: response.status };
      const text = await response.text();
      try { return { httpStatus: response.status, data: JSON.parse(text) }; }
      catch { return { httpStatus: response.status, error: 'Unexpected response format' }; }
    };
    // These Garmin Personal API routes are documented; query parameters still need live validation.
    const [workouts, sleep] = await Promise.all([
      get(`/activitylist-service/activities/search/activities?startDate=${date}&endDate=${date}&limit=100`),
      get(`/sleep-service/sleep/dailySleep?date=${date}`)

    ]);
    return res.status(200).json({ date, workouts, sleep });
  } catch (error) {
    console.error('Garmin workouts/sleep request:', error.name);
    return res.status(502).json({ error: 'Garmin data request failed.' });
  }
}
module.exports = handler;
