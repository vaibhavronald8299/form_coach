import sports from "../sports.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });
  const { sport, hint, frames, reps = [] } = req.body || {};
  const ok = (sport === "Auto-detect" || sports.includes(sport)) && Array.isArray(frames) && frames.length && frames.length <= 6 &&
    frames.every(f => typeof f?.image === "string" && f.image.length < 400000) && Array.isArray(reps) && reps.length <= 20;
  if (!ok) return res.status(400).json({ error: "That recording could not be read" });
  // Numbers only, so nobody can slip their own text into your prompt
  const num = o => Object.fromEntries(["leftElbow", "rightElbow", "leftKnee", "rightKnee", "knee", "lean", "seconds"].filter(k => typeof o?.[k] === "number").map(k => [k, o[k]]));
  const content = frames.flatMap((f, i) => [
    { text: `Frame ${i + 1}, joint angles: ${JSON.stringify(num(f))}` },
    { inline_data: { mime_type: "image/jpeg", data: f.image } }
  ]);
  content.push({ text: `${sport === "Auto-detect" && sports.includes(hint) ? "A small classifier guessed " + hint + ". It knows few activities and is often wrong, so trust the frames over it. " : ""}${sport === "Auto-detect" ? "You are an experienced sports and fitness coach. Name every activity you see, in order, with its frame numbers and how sure you are, since the user may switch partway. Coach each one separately, and keeping each to a few lines. If you cannot tell, ask the user to pick it from the list and give no corrections." : "You are an experienced " + sport + " coach. If the images do not show this activity, say so."} ${frames.length === 1 ? "This is a single photo, so judge only the position shown." : "The frames are in time order from one recording."} ${reps.length ? "Rep data: " + JSON.stringify(reps.map(num)) : ""}\nReply in under 90 words of simple plain text with no markdown or asterisks: one line on what is good, the two biggest fixes as one short line each with frame number, and one drill. Add that they should stop if anything hurts.` });
  // Try a second model if the first is slow or busy
  let problem = "no answer";
  for (const model of ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
        body: JSON.stringify({ contents: [{ role: "user", parts: content }] }),
        signal: AbortSignal.timeout(20000)
      });
      const data = await r.json();
      const text = (data.candidates?.[0]?.content?.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join("");
      if (r.ok && text) return res.status(200).json({ text: text.replace(/\*\*|^#+\s*/gm, "") });
      problem = r.status === 429 ? "free limit reached, wait and try again" : "Google error " + r.status;
      console.error(model, r.status, data.error?.message);
    } catch (e) {
      problem = e.name === "TimeoutError" ? "Google took too long" : "connection problem";
      console.error(model, e);
    }
  }
  res.status(502).json({ error: `The review failed: ${problem}.` });
}
