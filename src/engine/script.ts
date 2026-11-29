import { findBackground } from "./backgrounds";
import { CHARACTERS } from "./characters";
import type { Arm, CastMember, LanguageId, Line, Mood, Project, TransitionType } from "./types";

export const MAX_LINES = 40;
export const MAX_LINE_CHARS = 320;

const MOOD_WORDS: Record<string, Mood> = {
  normal: "normal", happy: "happy", smile: "happy", santhosam: "happy", khush: "happy",
  sad: "sad", cry: "sad", sogam: "sad", udaas: "sad",
  shocked: "shocked", shock: "shocked", surprised: "shocked",
  sleep: "sleep", sleepy: "sleep", thookam: "sleep",
  proud: "proud", gethu: "proud", smug: "proud",
  deadpan: "deadpan", flat: "deadpan", bored: "deadpan",
  angry: "angry", kovam: "angry", gussa: "angry",
};

export const MOODS: Mood[] = ["normal", "happy", "sad", "shocked", "angry", "proud", "deadpan", "sleep"];
export const TRANSITIONS: TransitionType[] = ["cut", "fade", "slide", "zoom"];
export const ARMS: Arm[] = ["down", "hold", "point", "up", "clasp", "facepalm"];

const CLIP_RE = /^\[\s*clip\s*[:=]\s*([a-zA-Z0-9_-]+)\s*\]$/i;
const TRANS_RE = /^\[\s*(?:transition|trans|tx)\s*[:=]\s*(cut|fade|slide|zoom)\s*\]$/i;
const LOOK_RE = /^\[\s*look\s*[:=]\s*(camera|front|side)\s*\]$/i;
const ARM_RE = /^\[\s*arm\s*[:=]\s*(down|hold|point|up|facepalm|clasp|auto)\s*\]$/i;

export interface Parsed {
  lines: Line[];
  /** Things the writer should know: lines cut short, an unknown background… */
  notes: string[];
}

/**
 * Reads a script:
 *
 *   [bg: classroom]
 *   Meena (happy): What she says | What the subtitle shows
 *
 * Also supports `[clip: id]` for timeline video/card clips, `[transition: fade]`, and `[pause: 1.5]`.
 * A line with no "Name:" belongs to whoever spoke last.
 */
export function parseScript(text: string): Parsed {
  const lines: Line[] = [];
  const notes: string[] = [];
  let bg: string | undefined;
  let transition: TransitionType | undefined;
  let lookCamera: boolean | undefined;
  let arm: Arm | undefined;
  let pause = 0;
  let last = "";
  const rows = text.split(/\r?\n/);
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index].trim();
    if (!row || row.startsWith("#") || row.startsWith("//")) continue;
    const wait = PAUSE_RE.exec(row);
    if (wait) {
      pause = Math.min(10, pause + Number(wait[1]));
      continue;
    }
    const trans = TRANS_RE.exec(row);
    if (trans) {
      transition = trans[1].toLowerCase() as TransitionType;
      continue;
    }
    const look = LOOK_RE.exec(row);
    if (look) {
      lookCamera = look[1].toLowerCase() !== "side";
      continue;
    }
    const armMatch = ARM_RE.exec(row);
    if (armMatch) {
      const val = armMatch[1].toLowerCase();
      arm = val === "auto" ? undefined : (val as Arm);
      continue;
    }
    const clip = CLIP_RE.exec(row);
    if (clip) {
      if (lines.length >= MAX_LINES) {
        notes.push(`Only the first ${MAX_LINES} clips/lines are used.`);
        break;
      }
      lines.push({
        speaker: "Clip",
        text: "",
        caption: "",
        clipId: clip[1],
        bg,
        transition,
        row: index,
        ...(pause ? { pause } : {}),
      });
      bg = undefined;
      transition = undefined;
      lookCamera = undefined;
      arm = undefined;
      pause = 0;
      continue;
    }
    const directive = /^\[\s*(?:bg|background|scene)\s*[:=]\s*(.+?)\s*\]$/i.exec(row);
    if (directive) {
      const found = findBackground(directive[1]);
      if (found) bg = found.id;
      else notes.push(`Background "${directive[1]}" isn't one we have — kept the current one.`);
      continue;
    }
    const m = /^([^:：|()]{1,24}?)\s*(?:\(\s*([^)]*?)\s*\))?\s*[:：]\s*(.+)$/u.exec(row);
    let speaker = last || "Narrator";
    let mood: Mood | undefined;
    let body = row;
    if (m) {
      speaker = m[1].trim();
      body = m[3];
      if (m[2]) {
        mood = MOOD_WORDS[m[2].toLowerCase()];
        if (!mood) notes.push(`Mood "${m[2]}" isn't known — try ${MOODS.join(", ")}.`);
      }
    }
    const [spoken, shown] = body.split("|").map((x) => x.trim());
    if (!spoken) continue;
    if (lines.length >= MAX_LINES) {
      notes.push(`Only the first ${MAX_LINES} lines are used.`);
      break;
    }
    let textOut = spoken;
    if (textOut.length > MAX_LINE_CHARS) {
      textOut = textOut.slice(0, MAX_LINE_CHARS);
      notes.push(`${speaker}'s line was cut to ${MAX_LINE_CHARS} letters — split long lines in two.`);
    }
    lines.push({
      speaker,
      text: textOut,
      caption: shown || textOut,
      mood,
      bg,
      transition,
      ...(lookCamera !== undefined ? { lookCamera } : {}),
      ...(arm !== undefined ? { arm } : {}),
      row: index,
      ...(pause ? { pause } : {}),
    });
    bg = undefined;
    transition = undefined;
    lookCamera = undefined;
    arm = undefined;
    pause = 0;
    last = speaker;
  }
  return { lines, notes };
}

type Writing = "tamil" | "devanagari" | "telugu" | "latin" | "none";

/** The letters most of a text is written in. */
function writingOf(text: string): Writing {
  const count = { tamil: 0, devanagari: 0, telugu: 0, latin: 0 };
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    if (c >= 0x0b80 && c <= 0x0bff) count.tamil++;
    else if (c >= 0x0900 && c <= 0x097f) count.devanagari++;
    else if (c >= 0x0c00 && c <= 0x0c7f) count.telugu++;
    else if ((c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a)) count.latin++;
  }
  const best = (Object.entries(count) as Array<[Writing, number]>).sort((a, b) => b[1] - a[1])[0];
  return best[1] ? best[0] : "none";
}

const VOICE_WRITING: Record<LanguageId, Writing> = { tamil: "tamil", tanglish: "tamil", english: "latin", telugu: "telugu", hindi: "devanagari", hinglish: "devanagari" };

/**
 * Lines whose words don't match the chosen language: the voice reads what is written, so a
 * Tamil video needs Tamil letters (a Tanglish line spoken by the voice sounds like broken English),
 * and an English video needs English. For Tanglish / Hinglish the subtitle should be in English letters.
 */
export function languageProblems(lines: Line[], language: LanguageId): Array<{ index: number; why: string }> {
  const want = VOICE_WRITING[language];
  const name = LANGUAGES.find((l) => l.id === language)?.name ?? language;
  const problems: Array<{ index: number; why: string }> = [];
  lines.forEach((l, index) => {
    const spoken = writingOf(l.text);
    if (spoken !== "none" && spoken !== want) {
      problems.push({ index, why: want === "latin" ? `not in English` : `spoken words aren't in ${name === "Tanglish" ? "Tamil" : name === "Hinglish" ? "Hindi" : name} letters` });
      return;
    }
    if ((language === "tanglish" || language === "hinglish") && l.caption === l.text) problems.push({ index, why: "no English-letters subtitle after |" });
  });
  return problems;
}

const PAUSE_RE =/^\[\s*(?:pause|wait|gap)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*s?\s*\]$/i;

// ─── Editing one line from the timeline: the script text stays the one source ────

export interface LinePatch {
  speaker?: string;
  mood?: Mood | "";
  text?: string;
  caption?: string;
  pause?: number;
  transition?: TransitionType;
  bg?: string;
  lookCamera?: boolean;
  arm?: Arm | "";
}

/** A line as the script writes it: "Name (mood): spoken | subtitle". */
export function formatLine(l: { speaker: string; mood?: Mood | ""; text: string; caption?: string }): string {
  const mood = l.mood && l.mood !== "normal" ? ` (${l.mood === "sleep" ? "sleepy" : l.mood})` : "";
  const shown = l.caption?.trim() && l.caption.trim() !== l.text.trim() ? ` | ${l.caption.trim()}` : "";
  return `${l.speaker.trim() || "Narrator"}${mood}: ${l.text.replace(/\s*\n\s*/g, " ").trim()}${shown}`;
}

/** The rows that belong to line `i`: from just after the line before it, to the line itself. */
function blockOf(rows: string[], lines: Line[], i: number): [number, number] {
  const from = i === 0 ? 0 : (lines[i - 1].row ?? 0) + 1;
  return [from, lines[i].row ?? from];
}

/** Changes line `i` of the script (words, who, mood, the pause/transition/bg/look/arm before it). */
export function updateLine(script: string, i: number, patch: LinePatch): string {
  const rows = script.split(/\r?\n/);
  const lines = parseScript(script).lines;
  const line = lines[i];
  if (!line || line.row === undefined) return script;
  if (!line.clipId) {
    const text = patch.text ?? line.text;
    rows[line.row] = formatLine({
      speaker: patch.speaker ?? line.speaker,
      mood: patch.mood !== undefined ? patch.mood : line.mood,
      text: text.trim() ? text : line.text,
      caption: patch.caption !== undefined ? patch.caption : line.caption === line.text ? "" : line.caption,
    });
  }
  const hasBlockPatch = patch.pause !== undefined || patch.transition !== undefined || patch.bg !== undefined || patch.lookCamera !== undefined || patch.arm !== undefined;
  if (hasBlockPatch) {
    const [from, to] = blockOf(rows, lines, i);
    let kept = rows.slice(from, to);
    if (patch.pause !== undefined) kept = kept.filter((r) => !PAUSE_RE.test(r.trim()));
    if (patch.transition !== undefined) kept = kept.filter((r) => !TRANS_RE.test(r.trim()));
    if (patch.bg !== undefined) kept = kept.filter((r) => !/^\[\s*(?:bg|background|scene)\s*[:=]/i.test(r.trim()));
    if (patch.lookCamera !== undefined) kept = kept.filter((r) => !LOOK_RE.test(r.trim()));
    if (patch.arm !== undefined) kept = kept.filter((r) => !ARM_RE.test(r.trim()));

    const extra: string[] = [];
    if (patch.bg !== undefined && patch.bg) extra.push(`[bg: ${patch.bg}]`);
    if (patch.transition !== undefined && patch.transition !== "cut") extra.push(`[transition: ${patch.transition}]`);
    if (patch.lookCamera !== undefined) extra.push(`[look: ${patch.lookCamera ? "camera" : "side"}]`);
    if (patch.arm !== undefined && patch.arm) extra.push(`[arm: ${patch.arm}]`);
    if (patch.pause !== undefined) {
      const pause = Math.round(Math.max(0, Math.min(10, patch.pause)) * 10) / 10;
      if (pause > 0) extra.push(`[pause: ${pause}]`);
    }
    rows.splice(from, to - from, ...kept, ...extra);
  }
  return rows.join("\n");
}

/** Splits dialogue line `i` in half by words so it becomes two separate clips on the timeline. */
export function splitDialogueLine(script: string, i: number): string {
  const lines = parseScript(script).lines;
  const line = lines[i];
  if (!line || line.clipId || line.row === undefined) return script;
  const words = line.text.trim().split(/\s+/);
  if (words.length < 2) return script;
  const mid = Math.ceil(words.length / 2);
  const firstText = words.slice(0, mid).join(" ");
  const secondText = words.slice(mid).join(" ");
  const hasSeparateCap = line.caption !== line.text;
  let capA = "";
  let capB = "";
  if (hasSeparateCap) {
    const capWords = line.caption.trim().split(/\s+/);
    const cMid = Math.max(1, Math.ceil(capWords.length / 2));
    capA = capWords.slice(0, cMid).join(" ");
    capB = capWords.slice(cMid).join(" ") || capA;
  }
  const rows = script.split(/\r?\n/);
  rows.splice(
    line.row,
    1,
    formatLine({ speaker: line.speaker, mood: line.mood, text: firstText, caption: capA }),
    formatLine({ speaker: line.speaker, mood: line.mood, text: secondText, caption: capB }),
  );
  return rows.join("\n");
}

/** Moves line `i` one place earlier (-1) or later (+1), with its scene and pause. */
export function moveLine(script: string, i: number, dir: -1 | 1): string {
  const lines = parseScript(script).lines;
  const j = i + dir;
  if (!lines[i] || !lines[j]) return script;
  const rows = script.split(/\r?\n/);
  const [a, b] = dir < 0 ? [j, i] : [i, j];
  const [aFrom, aTo] = blockOf(rows, lines, a);
  const [bFrom, bTo] = blockOf(rows, lines, b);
  const first = rows.slice(aFrom, aTo + 1);
  const second = rows.slice(bFrom, bTo + 1);
  rows.splice(aFrom, bTo + 1 - aFrom, ...second, ...first);
  return rows.join("\n");
}

/** Removes line `i` (a scene change written above it stays, for the next line, unless it was a clip). */
export function deleteLine(script: string, i: number): string {
  const lines = parseScript(script).lines;
  const line = lines[i];
  if (!line || line.row === undefined) return script;
  const rows = script.split(/\r?\n/);
  const [from, to] = blockOf(rows, lines, i);
  const kept = rows.slice(from, to).filter((r) => !PAUSE_RE.test(r.trim()) && !TRANS_RE.test(r.trim()) && !LOOK_RE.test(r.trim()));
  rows.splice(from, to + 1 - from, ...kept);
  return rows.join("\n");
}

/** A copy of line `i` right after it. */
export function duplicateLine(script: string, i: number): string {
  const line = parseScript(script).lines[i];
  if (!line || line.row === undefined) return script;
  const rows = script.split(/\r?\n/);
  rows.splice(line.row + 1, 0, rows[line.row]);
  return rows.join("\n");
}

/** Labels other AIs put around a script that aren't anyone speaking. */
const NOT_A_SPEAKER = /^(video\s+)?(title|tone|topic|characters?|cast|setting|location|scene description|description|notes?|caption|hashtags?|tags|duration|language|format|script|dialogue|dialog|output|summary|moral)$/i;
const CHATTER = /^(here('s| is| are)|sure|okay|ok[,!. ]|of course|certainly|absolutely|great|hope|let me know|feel free|enjoy|would you like|i('ve| have| hope))/i;

/** One spoken part: no surrounding quotes, no "(laughs)" or "*sighs*" stage directions. */
function cleanSpeech(text: string): string {
  return text
    .split("|")
    .map((part) =>
      part
        .replace(/\*[^*]{1,40}\*/g, " ")
        .replace(/^\s*[([][^)\]]{1,40}[)\]]\s*/, "")
        .trim()
        .replace(/^["“”'‘’«]+|["“”'‘’»]+$/g, "")
        .trim(),
    )
    .filter(Boolean)
    .join(" | ");
}

/**
 * Turns a reply copied from ChatGPT, Claude, Gemini or any other AI into our script format:
 * drops the chatter around it, markdown, numbering, quotes and stage directions, and keeps
 * "[bg: …]" lines and moods we know. A "Title:" line becomes the video title.
 */
export function cleanPastedScript(text: string): { script: string; title: string } {
  let title = "";
  const out: string[] = [];
  // A line with no name only carries on a speech directly above it (no blank line between).
  let follows = false;
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    let row = raw.trim();
    const carriesOn = follows;
    follows = false;
    if (!row || /^```/.test(row) || /^([-*_=]\s*){3,}$/.test(row)) continue;
    row = row
      .replace(/^>\s*/, "")
      .replace(/^#{1,6}\s+/, "")
      .replace(/^(?:[-*•–]\s+|\d{1,3}[.)]\s+)/, "")
      .replace(/\*\*|__/g, "")
      .trim();
    if (!row) continue;

    const place = /^\[\s*(?:bg|background|scene|location|place|setting)\s*[:=\-–]\s*(.+?)\s*\]$/i.exec(row);
    if (place) {
      out.push(`[bg: ${place[1]}]`);
      continue;
    }
    if (PAUSE_RE.test(row)) {
      out.push(row);
      continue;
    }
    // "(Meena enters)", "[Music plays]": stage directions, not words.
    if (/^[[(].*[\])]$/.test(row) || /^\*[^*]+\*$/.test(row)) continue;

    const m = /^([^:：|()[\]]{1,24}?)\s*(?:[([]\s*([^)\]]*?)\s*[)\]])?\s*[:：]\s*(.*)$/u.exec(row);
    if (m) {
      const name = m[1].trim().replace(/^["'*_]+|["'*_]+$/g, "");
      const body = m[3].trim();
      if (NOT_A_SPEAKER.test(name)) {
        if (/title$/i.test(name) && body && !title) title = body.replace(/^["“'‘]+|["”'’]+$/g, "").slice(0, 80);
        continue;
      }
      if (/^(scene|act|part|take|line)\s*\d*$/i.test(name) || !body) continue;
      const mood = m[2] ? MOOD_WORDS[m[2].toLowerCase()] : undefined;
      const speech = cleanSpeech(body);
      if (speech) {
        out.push(`${name}${mood ? ` (${mood === "sleep" ? "sleepy" : mood})` : ""}: ${speech}`);
        follows = true;
      }
      continue;
    }
    // Words with no name: the AI's own chatter around the script, or a speech that carries on.
    if (!carriesOn || CHATTER.test(row) || /[:：]$/.test(row)) continue;
    const speech = cleanSpeech(row);
    if (speech) {
      out.push(speech);
      follows = true;
    }
  }
  return { script: out.join("\n"), title };
}

/** The cast for a script: keeps who was already chosen, seats new names on the characters still free. */
export function syncCast(lines: Line[], cast: CastMember[]): CastMember[] {
  const names = [...new Set(lines.filter((l) => !l.clipId).map((l) => l.speaker))];
  const kept = names.map((name) => cast.find((c) => c.name.toLowerCase() === name.toLowerCase()));
  const taken = new Set(kept.filter(Boolean).map((c) => c!.characterId));
  // First every name that is a character's own ("Machan", "Rico Meena"), so a stranger can't take it; then the rest.
  const slug = (s: string) => s.trim().toLowerCase().replace(/\s+/g, "-");
  const chosen = names.map((name, i) => {
    if (kept[i]) return kept[i]!.characterId;
    const own = CHARACTERS.find((c) => !taken.has(c.id) && (c.id === slug(name) || c.name.toLowerCase() === name.trim().toLowerCase()));
    if (own) taken.add(own.id);
    return own?.id ?? null;
  });
  return names.map((name, i) => {
    const existing = kept[i];
    if (existing) return { ...existing, name };
    let id = chosen[i];
    if (!id) {
      id = (CHARACTERS.find((c) => !taken.has(c.id)) ?? CHARACTERS[i % CHARACTERS.length]).id;
      taken.add(id);
    }
    const pick = CHARACTERS.find((c) => c.id === id)!;
    return { name, characterId: pick.id, voice: pick.voice };
  });
}

export const LANGUAGES: Array<{ id: LanguageId; name: string; native: string; hint: string }> = [
  { id: "tamil", name: "Tamil", native: "தமிழ்", hint: "Tamil script for both the voice and the subtitles." },
  { id: "tanglish", name: "Tanglish", native: "Tamil + English letters", hint: "Voice in Tamil script, subtitles in English letters: write  Tamil | Tanglish." },
  { id: "english", name: "English", native: "English", hint: "Plain English." },
  { id: "telugu", name: "Telugu", native: "తెలుగు", hint: "Telugu script for both the voice and the subtitles." },
  { id: "hindi", name: "Hindi", native: "हिन्दी", hint: "Devanagari for both the voice and the subtitles." },
  { id: "hinglish", name: "Hinglish", native: "Hindi + English letters", hint: "Voice in Devanagari, subtitles in English letters: write  Hindi | Hinglish." },
];

export const SAMPLES: Record<LanguageId, { title: string; script: string }> = {
  english: {
    title: "Teacher's favourite student… but why? 😴",
    script: `[bg: room]
Meena (happy): Mom, my teacher says I'm her favourite student!
Amma: Really? Why?
Meena (proud): Because I never disturb the class.
Amma (happy): Aww, that's so good!
Meena: Yeah, I sleep through all of it!`,
  },
  tamil: {
    title: "டீச்சரோட ஃபேவரிட் ஸ்டூடன்ட்… ஏன் தெரியுமா? 😴",
    script: `[bg: room]
Meena (happy): அம்மா, நான்தான் டீச்சரோட ஃபேவரிட் ஸ்டூடன்ட்!
Amma: அப்படியா? ஏன்?
Meena (proud): நான் கிளாஸ்ல யாரையும் தொந்தரவு பண்ண மாட்டேன்.
Amma (happy): அடடா, நல்ல பொண்ணு!
Meena: ஆமா, நான் முழு கிளாஸும் தூங்கிடுவேன்!`,
  },
  tanglish: {
    title: "Teacher-oda favourite student… yen theriyuma? 😴",
    script: `[bg: room]
Meena (happy): அம்மா, நான்தான் டீச்சரோட ஃபேவரிட் ஸ்டூடன்ட்! | Amma, naan thaan teacher-oda favourite student!
Amma: அப்படியா? ஏன்? | Appadiya? Yen?
Meena (proud): நான் கிளாஸ்ல யாரையும் தொந்தரவு பண்ண மாட்டேன். | Naan class-la yaaraiyum disturb panna maatten.
Amma (happy): அடடா, நல்ல பொண்ணு! | Adada, nalla ponnu!
Meena: ஆமா, நான் முழு கிளாஸும் தூங்கிடுவேன்! | Aama, naan muzhu class-um thoongiduven!`,
  },
  telugu: {
    title: "టీచర్ ఫేవరెట్ స్టూడెంట్… ఎందుకో తెలుసా? 😴",
    script: `[bg: room]
Meena (happy): అమ్మా, నేనే టీచర్ ఫేవరెట్ స్టూడెంట్‌ని!
Amma: అవునా? ఎందుకు?
Meena (proud): ఎందుకంటే నేను క్లాస్‌లో ఎవరినీ డిస్టర్బ్ చేయను.
Amma (happy): అబ్బా, ఎంత మంచి పిల్ల!
Meena: అవును, క్లాస్ అంతా నిద్రపోతాను!`,
  },
  hindi: {
    title: "टीचर की फेवरेट स्टूडेंट… पर क्यों? 😴",
    script: `[bg: room]
Meena (happy): मम्मी, मैं टीचर की फेवरेट स्टूडेंट हूँ!
Amma: अच्छा? क्यों?
Meena (proud): क्योंकि मैं क्लास में किसी को डिस्टर्ब नहीं करती।
Amma (happy): वाह, कितनी अच्छी बच्ची है!
Meena: हाँ, मैं पूरी क्लास में सोती रहती हूँ!`,
  },
  hinglish: {
    title: "Teacher ki favourite student… par kyun? 😴",
    script: `[bg: room]
Meena (happy): मम्मी, मैं टीचर की फेवरेट स्टूडेंट हूँ! | Mummy, main teacher ki favourite student hoon!
Amma: अच्छा? क्यों? | Achha? Kyun?
Meena (proud): क्योंकि मैं क्लास में किसी को डिस्टर्ब नहीं करती। | Kyunki main class mein kisi ko disturb nahi karti.
Amma (happy): वाह, कितनी अच्छी बच्ची है! | Wah, kitni achhi bachchi hai!
Meena: हाँ, मैं पूरी क्लास में सोती रहती हूँ! | Haan, main poori class mein soti rehti hoon!`,
  },
};

export interface VideoTemplate {
  id: string;
  name: string;
  desc: string;
  badge: string;
  mode: "characters" | "captions";
  format: "9:16" | "16:9" | "1:1";
  background: string;
  title: string;
  script: string;
}

export const TEMPLATES: VideoTemplate[] = [
  {
    id: "solo-camera",
    name: "Solo Camera Talk",
    desc: "1 character looking straight at the camera and speaking",
    badge: "Single Character",
    mode: "characters",
    format: "9:16",
    background: "office",
    title: "3 Things Nobody Tells You 👇",
    script: `[bg: office]
YouTuber (happy): Hey friends! Stop scrolling for ten seconds.
YouTuber (proud): Here is one quick tip that actually saves you hours every week.
[transition: zoom]
YouTuber (normal): Start small, stay consistent, and finish one thing before starting the next!
YouTuber (happy): Follow for part two!`,
  },
  {
    id: "comedy-duo",
    name: "Comedy Skit (2 People)",
    desc: "Classic two-character dialogue with punch-line ending",
    badge: "Popular",
    mode: "characters",
    format: "9:16",
    background: "room",
    title: "Wait for the last line 😂",
    script: `[bg: room]
Meena (happy): Mom, my teacher says I'm her favourite student!
Amma: Really? Why?
Meena (proud): Because I never disturb the class.
Amma (happy): Aww, that's so good!
Meena: Yeah, I sleep through all of it!`,
  },
  {
    id: "story-reel",
    name: "Multi-Scene Story",
    desc: "Changes scenes across park, street, and tea shop",
    badge: "Story",
    mode: "characters",
    format: "9:16",
    background: "park",
    title: "Monday Morning Reality 😅",
    script: `[bg: park]
Machan (happy): Today I am waking up at 5 AM and changing my life!
[transition: fade]
[bg: teashop]
Nanban (deadpan): Bro, it is already 11 AM and you're at the tea shop.
Machan (proud): Life change starts tomorrow morning!`,
  },
  {
    id: "text-facts",
    name: "Bold Text Reel",
    desc: "Clean high-contrast subtitles, no characters",
    badge: "Text Only",
    mode: "captions",
    format: "9:16",
    background: "plain",
    title: "Did you know? 🤯",
    script: `Narrator: Honey never spoils — even after 3,000 years!
[transition: fade]
Narrator: Archaeologists found edible honey in ancient tombs.
Narrator: Nature's forever snack.`,
  },
  {
    id: "youtube-explainer",
    name: "16:9 YouTube Presenter",
    desc: "Widescreen single presenter facing the camera",
    badge: "YouTube",
    mode: "characters",
    format: "16:9",
    background: "living",
    title: "Welcome Back to the Channel!",
    script: `[bg: living]
Surya (happy): Welcome back everyone! Today we have something awesome to share.
Surya (normal): You can add more scenes or upload your own video clips right on the timeline below.
Surya (proud): Hit subscribe and let's dive right in!`,
  },
  {
    id: "blank",
    name: "Blank Video",
    desc: "Empty timeline ready for your own clips or script",
    badge: "Blank",
    mode: "characters",
    format: "9:16",
    background: "room",
    title: "Untitled Video",
    script: `[bg: room]
YouTuber (happy): Hello! Let's make something awesome today.`,
  },
];

type TemplateId = "solo-camera" | "comedy-duo" | "story-reel" | "text-facts" | "youtube-explainer" | "blank";

const TEMPLATE_LOCALES: Record<TemplateId, Partial<Record<LanguageId, { title: string; script: string }>>> = {
  "solo-camera": {
    tamil: {
      title: "யாரும் சொல்லாத 3 விஷயங்கள் 👇",
      script: `[bg: office]
YouTuber (happy): வணக்கம் நண்பர்களே! பத்து செகண்ட் மட்டும் இதை கேளுங்க.
YouTuber (proud): தினமும் உங்க நேரத்தை மிச்சப்படுத்த ஒரு சூப்பர் டிப்ஸ் சொல்றேன்.
[transition: zoom]
YouTuber (normal): சின்னதா ஆரம்பிங்க, தினமும் தொடர்ந்து பண்ணுங்க, அதுவே பெரிய வெற்றி தரும்!
YouTuber (happy): பார்ட் 2 பார்க்க ஃபாலோ பண்ணுங்க!`,
    },
    tanglish: {
      title: "Yaarum sollatha 3 vishayangal 👇",
      script: `[bg: office]
YouTuber (happy): வணக்கம் நண்பர்களே! பத்து செகண்ட் மட்டும் இதை கேளுங்க. | Vanakkam nanbargale! Paththu second mattum idha kelunga.
YouTuber (proud): தினமும் உங்க நேரத்தை மிச்சப்படுத்த ஒரு சூப்பர் டிப்ஸ் சொல்றேன். | Dhinamum unga neratha michapadutha oru super tips solren.
[transition: zoom]
YouTuber (normal): சின்னதா ஆரம்பிங்க, தினமும் தொடர்ந்து பண்ணுங்க, அதுவே பெரிய வெற்றி தரும்! | Chinnadha aarambinga, dhinamum thodarndhu pannunga, adhuve periya vetri tharum!
YouTuber (happy): பார்ட் 2 பார்க்க ஃபாலோ பண்ணுங்க! | Part 2 paarka follow pannunga!`,
    },
    telugu: {
      title: "ఎవరూ చెప్పని 3 ముఖ్య విషయాలు 👇",
      script: `[bg: office]
YouTuber (happy): హలో ఫ్రెండ్స్! పది సెకన్లు స్క్రోల్ చేయడం ఆపండి.
YouTuber (proud): ప్రతి వారం మీ సమయాన్ని ఆదా చేసే ఒక మంచి చిట్కా చెప్తాను.
[transition: zoom]
YouTuber (normal): చిన్నగా మొదలుపెట్టండి, రోజూ కొనసాగించండి, అదే పెద్ద విజయాన్ని ఇస్తుంది!
YouTuber (happy): పార్ట్ 2 కోసం ఫాలో అవ్వండి!`,
    },
    hindi: {
      title: "3 बातें जो कोई नहीं बताता 👇",
      script: `[bg: office]
YouTuber (happy): नमस्ते दोस्तों! बस दस सेकंड रुककर यह सुनिए।
YouTuber (proud): आज एक ऐसी ट्रिक बता रहा हूँ जो हर हफ्ते आपके कई घंटे बचाएगी।
[transition: zoom]
YouTuber (normal): छोटी शुरुआत करें, रोज़ लगातार काम करें, एक काम पूरा करके ही अगला शुरू करें!
YouTuber (happy): पार्ट 2 के लिए फॉलो करें!`,
    },
    hinglish: {
      title: "3 baatein jo koi nahi batata 👇",
      script: `[bg: office]
YouTuber (happy): नमस्ते दोस्तों! बस दस सेकंड रुककर यह सुनिए। | Namaste dosto! Bas das second rukkar yeh suniye.
YouTuber (proud): आज एक ऐसी ट्रिक बता रहा हूँ जो आपके घंटे बचाएगी। | Aaj ek aisi trick bata raha hoon jo aapke ghante bachayegi.
[transition: zoom]
YouTuber (normal): छोटी शुरुआत करें और रोज़ लगातार काम करें! | Chhoti shuruat karein aur roz lagataar kaam karein!
YouTuber (happy): पार्ट 2 के लिए फॉलो करें! | Part 2 ke liye follow karein!`,
    },
  },
  "comedy-duo": SAMPLES,
  "story-reel": {
    tamil: {
      title: "திங்கட்கிழமை காலை நிலைமை 😅",
      script: `[bg: park]
Machan (happy): இன்னைக்கு காலை 5 மணிக்கு எழுந்து வாழ்க்கையை மாத்தப் போறேன்!
[transition: fade]
[bg: teashop]
Nanban (deadpan): டேய், மணி பதினொண்ணு ஆகுது, நீ இன்னும் டீக்கடையில நிக்கிற!
Machan (proud): வாழ்க்கை மாற்றம் நாளைக்கு காலையில இருந்து ஆரம்பம்!`,
    },
    tanglish: {
      title: "Monday morning nilamai 😅",
      script: `[bg: park]
Machan (happy): இன்னைக்கு காலை 5 மணிக்கு எழுந்து வாழ்க்கையை மாத்தப் போறேன்! | Innaiku kaalai 5 manikku ezhundhu vaazhkaiya maatha poren!
[transition: fade]
[bg: teashop]
Nanban (deadpan): டேய், மணி பதினொண்ணு ஆகுது, நீ இன்னும் டீக்கடையில நிக்கிற! | Dei, mani pathinonnu aagudhu, nee innum teashop-la nikkira!
Machan (proud): வாழ்க்கை மாற்றம் நாளைக்கு காலையில இருந்து ஆரம்பம்! | Life change naalaiku kaalaila irundhu aarambam!`,
    },
    telugu: {
      title: "సోమవారం ఉదయం పరిస్థితి 😅",
      script: `[bg: park]
Machan (happy): ఈరోజు ఉదయం 5 గంటలకు లేచి నా లైఫ్ మార్చేస్తాను!
[transition: fade]
[bg: teashop]
Nanban (deadpan): అరేయ్, టైం పదకొండు అయింది, నువ్వు ఇంకా టీ కొట్టు దగ్గరే ఉన్నావు!
Machan (proud): లైఫ్ ఛేంజ్ రేపు ఉదయం నుంచి మొదలవుతుంది!`,
    },
    hindi: {
      title: "मंडे मॉर्निंग की सच्चाई 😅",
      script: `[bg: park]
Machan (happy): आज सुबह 5 बजे उठकर मैं अपनी ज़िंदगी बदलने वाला हूँ!
[transition: fade]
[bg: teashop]
Nanban (deadpan): भाई, ग्यारह बज गए और तू अभी भी चाय की दुकान पर खड़ा है!
Machan (proud): ज़िंदगी बदलने का प्लान कल सुबह से शुरू होगा!`,
    },
    hinglish: {
      title: "Monday morning ki sachai 😅",
      script: `[bg: park]
Machan (happy): आज सुबह 5 बजे उठकर मैं अपनी ज़िंदगी बदलने वाला हूँ! | Aaj subah 5 baje uthkar main apni life badalne wala hoon!
[transition: fade]
[bg: teashop]
Nanban (deadpan): भाई, ग्यारह बज गए और तू अभी भी चाय की दुकान पर खड़ा है! | Bhai, gyarah baj gaye aur tu abhi bhi chai ki dukaan par khada hai!
Machan (proud): ज़िंदगी बदलने का प्लान कल सुबह से शुरू होगा! | Life change kal subah se shuru hoga!`,
    },
  },
  "text-facts": {
    tamil: {
      title: "இது உங்களுக்கு தெரியுமா? 🤯",
      script: `Narrator: தேன் மூவாயிரம் வருஷம் ஆனாலும் கெட்டுப் போகாது!
[transition: fade]
Narrator: பழைய கல்லறைகளில் கூட சாப்பிடக்கூடிய தேனை கண்டுபிடிச்சிருக்காங்க.
Narrator: இயற்கையின் அற்புதம் இதுதான்.`,
    },
    tanglish: {
      title: "Idhu ungalukku theriyuma? 🤯",
      script: `Narrator: தேன் மூவாயிரம் வருஷம் ஆனாலும் கெட்டுப் போகாது! | Then 3,000 varusham aanaalum kettu pogaadhu!
[transition: fade]
Narrator: பழைய கல்லறைகளில் கூட சாப்பிடக்கூடிய தேனை கண்டுபிடிச்சிருக்காங்க. | Pazhaya kallaraigal-la kooda saapidakkoodiya thena kandupidichirukkaanga.
Narrator: இயற்கையின் அற்புதம் இதுதான். | Iyarkaiyin arpudham idhuthaan.`,
    },
    telugu: {
      title: "మీకు ఇది తెలుసా? 🤯",
      script: `Narrator: తేనె మూడు వేల సంవత్సరాలైనా చెడిపోదు!
[transition: fade]
Narrator: పురాతన సమాధుల్లో కూడా తినగలిగే తేనె దొరికింది.
Narrator: ప్రకృతి వింత అంటే ఇదే.`,
    },
    hindi: {
      title: "क्या आप यह जानते हैं? 🤯",
      script: `Narrator: शहद तीन हज़ार साल बाद भी खराब नहीं होता!
[transition: fade]
Narrator: पुरानी कब्रों में भी खाने लायक असली शहद मिला है।
Narrator: यही तो कुदरत का कमाल है।`,
    },
    hinglish: {
      title: "Kya aap yeh jaante hain? 🤯",
      script: `Narrator: शहद तीन हज़ार साल बाद भी खराब नहीं होता! | Shahad 3,000 saal baad bhi kharab nahi hota!
[transition: fade]
Narrator: पुरानी कब्रों में भी खाने लायक असली शहद मिला है। | Purani kabron mein bhi khaane layak shahad mila hai.
Narrator: यही तो कुदरत का कमाल है। | Yahi toh kudrat ka kamaal hai.`,
    },
  },
  "youtube-explainer": {
    tamil: {
      title: "சேனலுக்கு நல்வரவு!",
      script: `[bg: living]
Surya (happy): எல்லாருக்கும் வணக்கம்! இன்னைக்கு ஒரு சூப்பரான விஷயத்தை பார்க்கலாம்.
Surya (normal): கீழே இருக்கிற டைம்லைன்ல நீங்க புது சீன் அல்லது உங்க வீடியோ கிளிப்பை சேர்க்கலாம்.
Surya (proud): சப்ஸ்கிரைப் பண்ணிட்டு வீடியோவை முழுசா பாருங்க!`,
    },
    tanglish: {
      title: "Channel-ukku nalvaravu!",
      script: `[bg: living]
Surya (happy): எல்லாருக்கும் வணக்கம்! இன்னைக்கு ஒரு சூப்பரான விஷயத்தை பார்க்கலாம். | Ellarukkum vanakkam! Innaiku oru super vishayatha paarkalam.
Surya (normal): கீழே இருக்கிற டைம்லைன்ல நீங்க புது சீன் அல்லது உங்க வீடியோ கிளிப்பை சேர்க்கலாம். | Keezha irukkira timeline-la neenga pudhu scene alladhu unga video clip serkkalam.
Surya (proud): சப்ஸ்கிரைப் பண்ணிட்டு வீடியோவை முழுசா பாருங்க! | Subscribe pannitu videova muzhusa paarunga!`,
    },
    telugu: {
      title: "ఛానల్‌కు స్వాగతం!",
      script: `[bg: living]
Surya (happy): అందరికీ నమస్కారం! ఈరోజు ఒక అద్భుతమైన విషయాన్ని చూద్దాం.
Surya (normal): కింద ఉన్న టైమ్‌లైన్‌లో మీరు కొత్త సీన్స్ లేదా మీ వీడియో క్లిప్స్ జతచేయవచ్చు.
Surya (proud): సబ్‌స్క్రైబ్ చేసి వీడియో పూర్తిగా చూడండి!`,
    },
    hindi: {
      title: "चैनल पर आपका स्वागत है!",
      script: `[bg: living]
Surya (happy): आप सभी का स्वागत है! आज हम कुछ कमाल का सीखने वाले हैं।
Surya (normal): नीचे टाइमलाइन में आप नए सीन या अपनी वीडियो क्लिप जोड़ सकते हैं।
Surya (proud): सब्सक्राइब करें और वीडियो को पूरा देखें!`,
    },
    hinglish: {
      title: "Channel par aapka swagat hai!",
      script: `[bg: living]
Surya (happy): आप सभी का स्वागत है! आज हम कुछ कमाल का सीखने वाले हैं। | Aap sabhi ka swagat hai! Aaj hum kuch kamaal ka seekhne wale hain.
Surya (normal): नीचे टाइमलाइन में आप नए सीन या अपनी वीडियो क्लिप जोड़ सकते हैं। | Neeche timeline mein aap naye scene ya apni video clip jod sakte hain.
Surya (proud): सब्सक्राइब करें और वीडियो को पूरा देखें! | Subscribe karein aur video poora dekhein!`,
    },
  },
  blank: {
    tamil: {
      title: "புதிய வீடியோ",
      script: `[bg: room]
YouTuber (happy): வணக்கம்! இன்னைக்கு ஒரு சூப்பர் வீடியோ உருவாக்கலாம்.`,
    },
    tanglish: {
      title: "Pudhu Video",
      script: `[bg: room]
YouTuber (happy): வணக்கம்! இன்னைக்கு ஒரு சூப்பர் வீடியோ உருவாக்கலாம். | Vanakkam! Innaiku oru super video uruvaakkalam.`,
    },
    telugu: {
      title: "కొత్త వీడియో",
      script: `[bg: room]
YouTuber (happy): హలో! ఈరోజు ఒక అద్భుతమైన వీడియో చేద్దాం.`,
    },
    hindi: {
      title: "नया वीडियो",
      script: `[bg: room]
YouTuber (happy): नमस्ते! चलिए आज एक शानदार वीडियो बनाते हैं।`,
    },
    hinglish: {
      title: "Naya Video",
      script: `[bg: room]
YouTuber (happy): नमस्ते! चलिए आज एक शानदार वीडियो बनाते हैं। | Namaste! Chaliye aaj ek shandaar video banate hain.`,
    },
  },
};

export function templatesForLanguage(lang: LanguageId): VideoTemplate[] {
  return TEMPLATES.map((tpl) => {
    const loc = TEMPLATE_LOCALES[tpl.id as TemplateId]?.[lang];
    return loc ? { ...tpl, title: loc.title, script: loc.script } : tpl;
  });
}

export type SpokenLanguage = "tamil" | "english" | "hindi" | "telugu";
export type ScriptChoice = "native" | "latin";

export const SPOKEN_LANGUAGES: Array<{
  id: SpokenLanguage;
  name: string;
  native: string;
  hasLatinSub: boolean;
  nativeSubLabel?: string;
  latinSubLabel?: string;
}> = [
  {
    id: "tamil",
    name: "Tamil",
    native: "தமிழ்",
    hasLatinSub: true,
    nativeSubLabel: "தமிழ் (Tamil letters)",
    latinSubLabel: "Tanglish (English letters)",
  },
  { id: "english", name: "English", native: "English", hasLatinSub: false },
  {
    id: "hindi",
    name: "Hindi",
    native: "हिन्दी",
    hasLatinSub: true,
    nativeSubLabel: "हिन्दी (Hindi letters)",
    latinSubLabel: "Hinglish (English letters)",
  },
  { id: "telugu", name: "Telugu", native: "తెలుగు", hasLatinSub: false },
];

export function splitLanguageId(lang: LanguageId): { spoken: SpokenLanguage; subScript: ScriptChoice } {
  if (lang === "tanglish") return { spoken: "tamil", subScript: "latin" };
  if (lang === "hinglish") return { spoken: "hindi", subScript: "latin" };
  if (lang === "tamil" || lang === "english" || lang === "hindi" || lang === "telugu") {
    return { spoken: lang, subScript: "native" };
  }
  return { spoken: "tamil", subScript: "latin" };
}

export function joinLanguageId(spoken: SpokenLanguage, subScript: ScriptChoice): LanguageId {
  if (spoken === "tamil") return subScript === "latin" ? "tanglish" : "tamil";
  if (spoken === "hindi") return subScript === "latin" ? "hinglish" : "hindi";
  return spoken;
}

const STARTER_SCRIPTS: Set<string> = (() => {
  const set = new Set<string>();
  const norm = (s: string) => s.replace(/\r\n/g, "\n").trim();
  for (const s of Object.values(SAMPLES)) set.add(norm(s.script));
  for (const lang of LANGUAGES) {
    for (const tpl of templatesForLanguage(lang.id)) set.add(norm(tpl.script));
  }
  return set;
})();

/** True if `script` is still an unedited starter/sample script from any language. */
export function isStarterScript(script: string): boolean {
  return STARTER_SCRIPTS.has(script.replace(/\r\n/g, "\n").trim());
}

export function defaultProject(language: LanguageId = "tanglish"): Project {
  const sample = SAMPLES[language];
  return {
    mode: "characters",
    plainColor: "#111111",
    script: sample.script,
    cast: syncCast(parseScript(sample.script).lines, []),
    language,
    format: "9:16",
    background: "room",
    subtitleStyle: "pop",
    subtitlePosition: "top",
    subtitleSize: 1,
    showNames: true,
    title: sample.title,
    handle: "",
    music: "funny",
    musicVolume: 0.5,
    sfx: true,
    punch: true,
    voiceMode: "batch",
    highlight: "#FFD166",
    upper: false,
    camera: "calm",
    charScale: 1,
    lineGap: 0.22,
    progressBar: false,
    endCard: "",
    musicStart: 0,
    duck: true,
    videoVolume: 0.5,
    videoStart: 0,
    singleCamera: true,
    filter: "none",
    badge: "",
    clips: {},
  };
}
