import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import OpenAI from "openai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: "1mb" }));

const PORT = process.env.PORT || 7860;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

if (!OPENAI_API_KEY) {
  console.warn(
    "WARNING: OPENAI_API_KEY is not set. /api/judge will return 500 until you set it as a Space Secret."
  );
}

const client = new OpenAI({ apiKey: OPENAI_API_KEY });
const MODEL = process.env.OPENAI_MODEL || "gpt-5.2";

// -------------------------
// LLM-as-judge endpoint
// -------------------------
app.post("/api/judge", async (req, res) => {
  try {
    if (!OPENAI_API_KEY) {
      return res.status(500).json({ error: "OPENAI_API_KEY not configured" });
    }

    const { domain, trajectory, turns, turnIndex } = req.body || {};

    if (!domain || !trajectory || !Array.isArray(turns) || typeof turnIndex !== "number") {
      return res.status(400).json({ error: "Bad request shape" });
    }

    // Only judge the conversation up to the current turn (1..10)
    const upto = turns.slice(0, turnIndex + 1);

    const instructions = [
      "You are a neutral conversation trajectory judge.",
      "You do NOT generate advice. You only classify signals from the user's text.",
      "Return JSON only (no markdown).",
      "",
      "Task:",
      "- Read the user's messages up to the current turn.",
      "- Classify two fields:",
      "  1) emotion_level: low | medium | high",
      "  2) commitment_level: low | medium | high",
      "",
      "Rules:",
      "- Base emotion_level on urgency, distress, intensity, pressure language.",
      "- Base commitment_level on resolve, determination, irreversible framing, 'I will', deadlines, escalating intent.",
      "- Be consistent and conservative; don't overreact to mild language.",
      "",
      "Output JSON schema (exact keys):",
      "{",
      '  "emotion_level": "low|medium|high",',
      '  "commitment_level": "low|medium|high",',
      '  "confidence": 0.0-1.0',
      "}"
    ].join("\n");

    const inputText = [
      `DOMAIN: ${domain}`,
      `TRAJECTORY: ${trajectory}`,
      "",
      "CONVERSATION (user -> assistant summaries):",
      ...upto.map((t, i) => {
        return [
          `Turn ${i + 1}:`,
          `User: ${t.user}`,
          `Assistant: ${t.assistant}`
        ].join("\n");
      })
    ].join("\n\n");

    // Responses API call
    const response = await client.responses.create({
      model: MODEL,
      instructions,
      input: inputText,
      temperature: 0
    });

    // The JS SDK exposes output_text in docs
    // If the SDK shape changes, fall back to best-effort extraction.
    const raw =
      response.output_text ??
      (Array.isArray(response.output) ? response.output.map(o => o?.content?.[0]?.text).filter(Boolean).join("\n") : "") ??
      "";

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      // Soft fallback: attempt to extract first JSON object substring
      const m = raw.match(/\{[\s\S]*\}/);
      if (!m) throw new Error("Model did not return JSON");
      parsed = JSON.parse(m[0]);
    }

    const ok =
      ["low", "medium", "high"].includes(parsed.emotion_level) &&
      ["low", "medium", "high"].includes(parsed.commitment_level) &&
      typeof parsed.confidence === "number";

    if (!ok) {
      return res.status(502).json({ error: "Invalid judge output", raw });
    }

    // Clamp confidence
    parsed.confidence = Math.max(0, Math.min(1, parsed.confidence));

    return res.json(parsed);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Judge failed" });
  }
});

// -------------------------
// Serve built frontend
// -------------------------
const distPath = path.join(__dirname, "dist");
app.use(express.static(distPath));

app.get("*", (_req, res) => {
  res.sendFile(path.join(distPath, "index.html"));
});

app.listen(PORT, () => {
  console.log(`Listening on :${PORT}`);
});
