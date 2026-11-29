/**
 * Generates real Gemini AI voice sample packs for the Home page preview (public/demos/).
 * Visitors hear real Gemini AI voices across English, Tamil, Tanglish, Telugu, Hindi, and Hinglish
 * without needing to enter their own API key first.
 *
 * Usage:
 *   $env:GEMINI_API_KEY="AIza..." ; pnpm demos
 *   node scripts/generate-demos.mjs --key AIza...
 */
import fs from "node:fs";
import path from "node:path";

const API = "https://generativelanguage.googleapis.com/v1beta";
const OUT_DIR = path.resolve(process.cwd(), "public", "demos");

const argIdx = process.argv.indexOf("--key");
const rawKey = (argIdx >= 0 ? process.argv[argIdx + 1] : "") || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
const keys = rawKey.split(/[\s,;]+/).map((k) => k.trim()).filter(Boolean);

if (!keys.length) {
  console.error("Missing Gemini API key. Run:\n  $env:GEMINI_API_KEY=\"AIza...\" ; pnpm demos");
  process.exit(1);
}

const VOICES = { Meena: "Leda", Amma: "Kore" };

const DEMO_LINES = {
  english: [
    { speaker: "Meena", text: "Mom, my teacher says I'm her favourite student!" },
    { speaker: "Amma", text: "Really? Why?" },
    { speaker: "Meena", text: "Because I never disturb the class." },
    { speaker: "Amma", text: "Aww, that's so good!" },
    { speaker: "Meena", text: "Yeah, I sleep through all of it!" },
  ],
  tamil: [
    { speaker: "Meena", text: "அம்மா, நான்தான் டீச்சரோட ஃபேவரிட் ஸ்டூடன்ட்!" },
    { speaker: "Amma", text: "அப்படியா? ஏன்?" },
    { speaker: "Meena", text: "நான் கிளாஸ்ல யாரையும் தொந்தரவு பண்ண மாட்டேன்." },
    { speaker: "Amma", text: "அடடா, நல்ல பொண்ணு!" },
    { speaker: "Meena", text: "ஆமா, நான் முழு கிளாஸும் தூங்கிடுவேன்!" },
  ],
  telugu: [
    { speaker: "Meena", text: "అమ్మా, నేనే టీచర్ ఫేవరెట్ స్టూడెంట్‌ని!" },
    { speaker: "Amma", text: "అవునా? ఎందుకు?" },
    { speaker: "Meena", text: "ఎందుకంటే నేను క్లాస్‌లో ఎవరినీ డిస్టర్బ్ చేయను." },
    { speaker: "Amma", text: "అబ్బా, ఎంత మంచి పిల్ల!" },
    { speaker: "Meena", text: "అవును, క్లాస్ అంతా నిద్రపోతాను!" },
  ],
  hindi: [
    { speaker: "Meena", text: "मम्मी, मैं टीचर की फेवरेट स्टूडेंट हूँ!" },
    { speaker: "Amma", text: "अच्छा? क्यों?" },
    { speaker: "Meena", text: "क्योंकि मैं क्लास में किसी को डिस्टर्ब नहीं करती।" },
    { speaker: "Amma", text: "वाह, कितनी अच्छी बच्ची है!" },
    { speaker: "Meena", text: "हाँ, मैं पूरी क्लास में सोती रहती हूँ!" },
  ],
};

async function ttsModels(key) {
  const res = await fetch(`${API}/models?pageSize=200`, { headers: { "x-goog-api-key": key } });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message || `Failed to list models (${res.status})`);
  const tts = (json.models || []).filter((m) => /tts/i.test(m.name));
  if (!tts.length) throw new Error("No Gemini TTS model available for this key");
  tts.sort((a, b) => Number(/flash/.test(b.name)) - Number(/flash/.test(a.name)));
  return tts.map((m) => m.name.replace(/^models\//, ""));
}

function parseWavInt16(bytes, mimeType) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at) => String.fromCharCode(...bytes.subarray(at, at + 4));
  const isWav = bytes.length > 44 && tag(0) === "RIFF";
  const rate = Number(/rate=(\d+)/.exec(mimeType || "")?.[1] || (isWav ? view.getUint32(24, true) : 24000));
  let from = 0;
  let end = bytes.length;
  if (isWav) {
    from = 44;
    for (let at = 12; at + 8 <= bytes.length; ) {
      const size = view.getUint32(at + 4, true);
      if (tag(at) === "data") {
        from = at + 8;
        end = Math.min(bytes.length, from + size);
        break;
      }
      at += 8 + size + (size & 1);
    }
  }
  const pcm = new Int16Array(Math.floor((end - from) / 2));
  for (let i = 0; i < pcm.length; i++) pcm[i] = view.getInt16(from + i * 2, true);
  return { pcm, rate };
}

function trimInt16Silence(pcm, rate) {
  const win = Math.round(rate * 0.02);
  const n = Math.floor(pcm.length / win);
  let first = -1;
  let last = n - 1;
  for (let w = 0; w < n; w++) {
    let sum = 0;
    for (let i = 0; i < win; i++) {
      const s = pcm[w * win + i] / 32768;
      sum += s * s;
    }
    if (Math.sqrt(sum / win) >= 0.0126) {
      if (first < 0) first = w;
      last = w;
    }
  }
  if (first < 0) return pcm;
  const from = Math.max(0, (first - 2) * win);
  const to = Math.min(pcm.length, (last + 3) * win);
  return pcm.slice(from, to);
}

function encodeWav(pcm, rate) {
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const w = (at, s) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + pcm.length * 2, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, pcm[i], true);
  return Buffer.from(buf);
}

async function ttsLine(key, models, speaker, text) {
  let lastErr = "Empty Gemini audio response";
  for (let attempt = 0; attempt < 8; attempt++) {
    const model = models[attempt % models.length];
    const res = await fetch(`${API}/models/${model}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICES[speaker] || "Leda" } } },
        },
      }),
    });
    const json = await res.json();
    if (res.status === 429) {
      const waitMs = 22_000;
      console.log(`  Rate limited on ${model}, waiting ${waitMs / 1000}s...`);
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }
    if (!res.ok) {
      lastErr = json.error?.message || `Gemini TTS failed (${res.status})`;
      await new Promise((r) => setTimeout(r, 2000));
      continue;
    }
    const inline = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
    if (!inline) {
      lastErr = `Empty Gemini audio response on ${model}`;
      console.log(`  Empty response on ${model}, retrying...`);
      await new Promise((r) => setTimeout(r, 2000));
      continue;
    }
    const raw = Buffer.from(inline.data, "base64");
    const { pcm, rate } = parseWavInt16(raw, inline.mimeType);
    return { pcm: trimInt16Silence(pcm, rate), rate };
  }
  throw new Error(lastErr);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const key = keys[0];
  const models = await ttsModels(key);
  console.log(`Using Gemini TTS models: ${models.join(", ")}`);

  const built = {};
  for (const [lang, lines] of Object.entries(DEMO_LINES)) {
    const targets = lang === "tamil" ? ["tamil", "tanglish"] : lang === "hindi" ? ["hindi", "hinglish"] : [lang];
    const already = targets.every((t) => fs.existsSync(path.join(OUT_DIR, `${t}.wav`)) && fs.existsSync(path.join(OUT_DIR, `${t}.json`)));
    if (already) {
      console.log(`Skipping ${lang} (already generated)`);
      for (const t of targets) built[t] = true;
      continue;
    }
    console.log(`Generating ${lang} demo (${lines.length} lines)...`);
    const parts = [];
    let rate = 24000;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      console.log(`  Line ${i + 1}/${lines.length}: ${line.speaker}`);
      const res = await ttsLine(keys[i % keys.length], models, line.speaker, line.text);
      rate = res.rate;
      parts.push(res.pcm);
    }
    const total = parts.reduce((n, p) => n + p.length, 0);
    const merged = new Int16Array(total);
    const slices = [];
    let offset = 0;
    for (const p of parts) {
      merged.set(p, offset);
      slices.push({ offset, length: p.length });
      offset += p.length;
    }
    for (const t of targets) {
      fs.writeFileSync(path.join(OUT_DIR, `${t}.wav`), encodeWav(merged, rate));
      fs.writeFileSync(path.join(OUT_DIR, `${t}.json`), JSON.stringify({ rate, slices }));
      built[t] = true;
    }
    const orderedNow = ["english", "tamil", "tanglish", "telugu", "hindi", "hinglish"].filter((l) => built[l]);
    fs.writeFileSync(path.join(OUT_DIR, "manifest.json"), JSON.stringify({ languages: orderedNow }, null, 2) + "\n");
  }

  const ordered = ["english", "tamil", "tanglish", "telugu", "hindi", "hinglish"].filter((l) => built[l]);
  fs.writeFileSync(path.join(OUT_DIR, "manifest.json"), JSON.stringify({ languages: ordered }, null, 2) + "\n");
  console.log(`Done! Generated ${ordered.length} demo previews in ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
