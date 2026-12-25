import sports from "../sports.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });
  const { sport, frames, reps = [] } = req.body || {};
  const ok = (sport === "Auto-detect" || sports.includes(sport)) && Array.isArray(frames) && frames.length && frames.length <= 6 &&
    frames.every(f => typeof f?.image === "string" && f.image.length < 400000) && Array.isArray(reps) && reps.length <= 20;
  if (!ok) return res.status(400).json({ error: "That recording could not be read" });
  // Numbers only, so nobody can slip their own text into your prompt
  const num = o => Object.fromEntries(["leftElbow", "rightElbow", "leftKnee", "rightKnee", "knee", "lean", "seconds"].filter(k => typeof o?.[k] === "number").map(k => [k, o[k]]));
  const content = frames.flatMap((f, i) => [
    { type: "text", text: `Frame ${i + 1}, joint angles: ${JSON.stringify(num(f))}` },
    { type: "image", source: { type: "base64", media_type: "image/jpeg", data: f.image } }
  ]);
  content.push({ type: "text", text: `${sport === "Auto-detect" ? "You are an experienced sports and fitness coach. First name the activity you see and how sure you are. If you cannot tell, ask the user to pick it from the list and give no corrections." : "You are an experienced " + sport + " coach. If the images do not show this activity, say so."} ${frames.length === 1 ? "This is a single photo, so judge only the position shown." : "The frames are in time order from one recording."} ${reps.length ? "Rep data: " + JSON.stringify(reps.map(num)) : ""}\nIn plain text under 200 words: what is done well, the two biggest problems (name the frame numbers), and a drill for each. Say what you cannot judge from still frames. Tell them to stop if anything hurts.` });
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: "claude-sonnet-5-6",
        max_tokens: 2000,
        messages: [{ role: "user", content }]
      })
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error?.message);
    res.status(200).json({ text: data.content.filter(c => c.type === "text").map(c => c.text).join("") });
  } catch (e) {
    console.error(e);
    res.status(502).json({ error: "The review failed. Try again." });
  }
}
