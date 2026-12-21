// Deploy as app/api/garmin-test.js. Never expose Garmin keys or tokens to browsers.
const SUPABASE_URL = 'https://jivmgdowkdycqevlwbpa.supabase.co';
const SUPABASE_PUBLIC_KEY = 'sb_publishable_pAgAdBWzXLZ3VIJ2iKNuXg_6vRmQXws';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'POST only' });
  }
  const key = process.env.GARMIN_API_KEY;
  const owner = process.env.GARMIN_OWNER_EMAIL?.trim().toLowerCase();
  if (!key || !owner) return res.status(503).json({ error: 'Garmin server settings incomplete.' });
  const bearer = (req.headers.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1];
  if (!bearer) return res.status(401).json({ error: 'Sign in to FitTrack first.' });
  try {
    const auth = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_PUBLIC_KEY, Authorization: `Bearer ${bearer}` },
      signal: AbortSignal.timeout(8000)
    });
    if (!auth.ok) return res.status(401).json({ error: 'FitTrack session expired.' });
    const user = await auth.json();
    if (!user.email || user.email.toLowerCase() !== owner) {
      return res.status(403).json({ error: 'This Garmin connection is restricted to its owner.' });
    }
    const response = await fetch('https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token', {
      method: 'POST',
      headers: { Authorization: `ApiKey ${key}` },
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) {
      console.error('Garmin token request failed with HTTP status:', response.status);
      return res.status(502).json({ error: `Garmin token request failed (HTTP ${response.status}).` });
    }
    // Deliberately do not return or log the access token.
    return res.status(200).json({ connected: true, message: 'Garmin accepted the Personal API key.' });
  } catch (error) {
    console.error('Garmin connection test failed:', error.name);
    return res.status(502).json({ error: 'Could not reach Garmin. Try again.' });
  }
}
