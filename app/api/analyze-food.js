// Deploy as app/api/analyze-food.js in the existing Vercel project.
// Requires GEMINI_API_KEY in Vercel Production environment variables.
const SUPABASE_URL = 'https://jivmgdowkdycqevlwbpa.supabase.co';
const SUPABASE_PUBLIC_KEY = 'sb_publishable_pAgAdBWzXLZ3VIJ2iKNuXg_6vRmQXws';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'POST only' });
  }
  if (!process.env.GEMINI_API_KEY) return res.status(503).json({ error: 'Gemini key not configured on Vercel.' });
  const token = (req.headers.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return res.status(401).json({ error: 'Sign in to FitTrack before scanning food.' });
  try {
    // Verify the Supabase session on the server; do not trust a user ID from the browser.
    const auth = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_PUBLIC_KEY, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000)
    });
    if (!auth.ok) return res.status(401).json({ error: 'Your session expired. Sign in again.' });
    const { image, mimeType } = req.body || {};
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType) || typeof image !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(image) || image.length > 5_500_000) {
      return res.status(400).json({ error: 'Use a JPG, PNG or WebP image under 4 MB.' });
    }
    const prompt = `Analyze the photograph for visible food. Return ONLY JSON with this structure:
{"foods":[{"name":"string","estimated_grams":number,"calories":number,"protein":number,"carbs":number,"fat":number}],"notes":"string"}.
Numbers are estimates for each pictured portion, not per 100 g. Identify distinct foods; do not invent invisible ingredients. If uncertain, say so in notes. If there is no recognizable food, return an empty foods array. No markdown.`;
    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: image } }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }),
      signal: AbortSignal.timeout(25000)
    });
    const payload = await response.json();
    if (!response.ok) {
  const googleMessage =
    payload.error?.message || 'Unknown Gemini API error';

  console.error('Gemini API error:', response.status, googleMessage);

  return res.status(response.status === 429 ? 429 : 502).json({
    error: `Gemini error ${response.status}: ${googleMessage}`
  });
}
    const text = payload.candidates?.[0]?.content?.parts?.find(p => typeof p.text === 'string')?.text;
    if (!text) return res.status(502).json({ error: 'Gemini returned no food analysis.' });
    const parsed = JSON.parse(text);
    const foods = (Array.isArray(parsed.foods) ? parsed.foods : []).slice(0, 12).map(f => ({
      name: String(f.name || '').slice(0, 100),
      estimated_grams: safeNumber(f.estimated_grams),
      calories: safeNumber(f.calories), protein: safeNumber(f.protein),
      carbs: safeNumber(f.carbs), fat: safeNumber(f.fat)
    })).filter(f => f.name);
    return res.status(200).json({ foods, notes: String(parsed.notes || '').slice(0, 500), estimated: true });
  } catch (e) {
    console.error('Food analysis error:', e.message);
    return res.status(502).json({ error: 'Could not analyze the image. Try again.' });
  }
}
function safeNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(100000, Math.max(0, Math.round(n * 10) / 10)) : 0;
}
