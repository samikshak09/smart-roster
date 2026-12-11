export default async function handler(req, res) {
  const facts = req.body?.facts
  if (req.method !== 'POST' || typeof facts !== 'string' || facts.length > 1500) {
    return res.status(400).json({ error: 'Bad request' })
  }
  const prompt = `Explain this roster coverage gap to an operations manager in 2-3 plain sentences and suggest what to do. Use only these facts: ${facts}`
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
  })
  const data = await r.json()
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text).join('')
  if (!text) return res.status(502).json({ error: 'No explanation' })
  res.status(200).json({ text })
}