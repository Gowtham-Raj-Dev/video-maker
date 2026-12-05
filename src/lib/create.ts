/**
 * The "Create" page (/create/): a video made from a popup, without opening the editor.
 * Settings, project building, rendering (voices → MP4) and small helpers shared by
 * CreateStudio and CreateVideoModal. Saved projects are the same ones the editor uses.
 */

import { buildTimeline } from "@/engine/audio";
import { canEncodeMp4, exportMp4, exportRecording, toSrt, type Quality } from "@/engine/export";
import type { VideoMeta } from "@/engine/gemini";
import { drawFrame, frameSize } from "@/engine/renderer";
import { SAMPLES, defaultProject, parseScript, syncCast } from "@/engine/script";
import type { CameraStyle, CastMember, Format, LanguageId, MusicId, Project, SubtitlePosition, SubtitleStyle, Timeline, VideoFilter, VideoMode } from "@/engine/types";
import { cachedVoices, recordVoices } from "@/engine/voice";

export type ScriptSource = "gemini" | "paste" | "template" | "own";

export interface CreateSettings {
  mode: VideoMode;
  language: LanguageId;
  format: Format;
  /** A scene id, or "auto": the place the script asks for ([bg: …]). */
  background: string;
  /** Screen colour for a text-only video. */
  plainColor: string;
  subtitleStyle: SubtitleStyle;
  subtitlePosition: SubtitlePosition;
  subtitleSize: number;
  highlight: string;
  upper: boolean;
  music: Exclude<MusicId, "custom">;
  musicVolume: number;
  sfx: boolean;
  /** "ai": Gemini voices (needs a key); "none": music and captions only. */
  voice: "ai" | "none";
  /** The voice of a text-only video's narrator. */
  narratorVoice: string;
  quality: Quality;
  fps: number;
  camera: CameraStyle;
  filter: VideoFilter;
  badge: string;
  endCard: string;
  progressBar: boolean;
  /** When the MP4 is ready: show it here, or send it straight to UTubeFlow to upload. */
  afterMake: "show" | "utubeflow";
}

const SETTINGS_KEY = "videomaker.create.v1";
const META_KEY = "videomaker.meta.v1";

export const DEFAULT_SETTINGS: CreateSettings = {
  mode: "characters",
  language: "tanglish",
  format: "9:16",
  background: "auto",
  plainColor: "#111111",
  subtitleStyle: "pop",
  subtitlePosition: "top",
  subtitleSize: 1,
  highlight: "#FFD166",
  upper: false,
  music: "funny",
  musicVolume: 0.5,
  sfx: true,
  voice: "ai",
  narratorVoice: "Charon",
  quality: 1080,
  fps: 30,
  camera: "calm",
  filter: "none",
  badge: "",
  endCard: "",
  progressBar: false,
  afterMake: "show",
};

/** What a mode changes when it is picked: where captions sit, the music and the screen. */
export function settingsForMode(s: CreateSettings, mode: VideoMode): CreateSettings {
  if (s.mode === mode) return s;
  return mode === "captions"
    ? { ...s, mode, subtitlePosition: "middle", music: s.music === "funny" ? "smooth" : s.music }
    : { ...s, mode, subtitlePosition: "top", music: s.music === "smooth" ? "funny" : s.music };
}

export function loadSettings(): CreateSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null") as Partial<CreateSettings> | null;
    if (raw && typeof raw === "object") return { ...DEFAULT_SETTINGS, ...raw };
  } catch {
    // Fresh settings.
  }
  return DEFAULT_SETTINGS;
}

export function saveSettings(s: CreateSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // Not remembered.
  }
}

/** Takes out "[bg: …]" rows, for when the visitor picked the scene themselves. */
const withoutPlaces = (script: string) =>
  script
    .split(/\r?\n/)
    .filter((row) => !/^\s*\[\s*(?:bg|background|scene)\s*[:=]/i.test(row))
    .join("\n");

/** The project a script and the popup's settings make. `cast` keeps choices made on the check step. */
export function buildProject(s: CreateSettings, script: string, title: string, cast?: CastMember[]): Project {
  const base = defaultProject(s.language);
  const captions = s.mode === "captions";
  const text = captions || s.background !== "auto" ? withoutPlaces(script) : script;
  const lines = parseScript(text).lines;
  let members = syncCast(lines, cast ?? []);
  if (captions && !cast) members = members.map((m) => ({ ...m, voice: s.narratorVoice }));
  return {
    ...base,
    mode: s.mode,
    language: s.language,
    format: s.format,
    background: captions ? "plain" : s.background === "auto" ? (lines.find((l) => l.bg)?.bg ?? "room") : s.background,
    plainColor: s.plainColor,
    script: text,
    cast: members,
    title: title.trim() || base.title,
    subtitleStyle: s.subtitleStyle,
    subtitlePosition: s.subtitlePosition,
    subtitleSize: s.subtitleSize,
    highlight: s.highlight,
    upper: s.upper,
    music: s.music,
    musicVolume: s.musicVolume,
    sfx: s.sfx,
    camera: s.camera,
    filter: s.filter,
    badge: s.badge,
    endCard: s.endCard,
    progressBar: s.progressBar,
    // A text video with one narrator needs no name tag.
    showNames: captions ? members.length > 1 : base.showNames,
    singleCamera: true,
  };
}

/** The popup's settings, read back from a saved project (for "Quick changes"). */
export function settingsOf(p: Project, prev: CreateSettings): CreateSettings {
  return {
    ...prev,
    mode: p.mode ?? "characters",
    language: p.language,
    format: p.format,
    background: p.mode === "captions" ? prev.background : p.background,
    plainColor: p.plainColor,
    subtitleStyle: p.subtitleStyle,
    subtitlePosition: p.subtitlePosition,
    subtitleSize: p.subtitleSize,
    highlight: p.highlight,
    upper: p.upper,
    music: p.music === "custom" ? "none" : p.music,
    musicVolume: p.musicVolume,
    sfx: p.sfx,
    camera: p.camera,
    filter: p.filter ?? "none",
    badge: p.badge ?? "",
    endCard: p.endCard,
    progressBar: p.progressBar,
  };
}

/** Made in the editor with the visitor's own picture, video, music or clips: those files only load there. */
export const usesOwnMedia = (p: Project) => p.background === "custom" || p.background === "video" || p.music === "custom" || Object.keys(p.clips ?? {}).length > 0;

/** A saved project with "Quick changes" applied: its script's own scene changes stay as they are. */
export function applyLook(p: Project, s: CreateSettings, script: string, title: string, cast: CastMember[]): Project {
  const lines = parseScript(script).lines;
  const captions = (p.mode ?? "characters") === "captions";
  return {
    ...p,
    title: title.trim() || p.title,
    script,
    cast: syncCast(lines, cast),
    format: s.format,
    background: captions ? p.background : s.background === "auto" ? p.background : s.background,
    plainColor: s.plainColor,
    subtitleStyle: s.subtitleStyle,
    subtitlePosition: s.subtitlePosition,
    subtitleSize: s.subtitleSize,
    highlight: s.highlight,
    upper: s.upper,
    music: s.music,
    musicVolume: s.musicVolume,
    sfx: s.sfx,
    camera: s.camera,
    filter: s.filter,
    badge: s.badge,
    endCard: s.endCard,
    progressBar: s.progressBar,
  };
}

/** A script to show in the preview before the real one is written. */
export function previewScript(s: CreateSettings, castNames: string[]): string {
  const sample = SAMPLES[s.language].script;
  if (s.mode === "captions") {
    return sample
      .split("\n")
      .filter((r) => !r.trim().startsWith("["))
      .map((r) => r.replace(/^[^:(|]+(\([^)]*\))?\s*:/, "Narrator$1:"))
      .join("\n");
  }
  if (!castNames.length) return sample;
  // The sample's speakers, in order of appearance, swapped for the chosen people.
  const order: string[] = [];
  for (const l of parseScript(sample).lines) if (!order.includes(l.speaker)) order.push(l.speaker);
  return sample
    .split("\n")
    .map((row) => {
      const m = /^([^:(|[]+?)(\s*\([^)]*\))?\s*:(.*)$/.exec(row);
      if (!m) return row;
      const i = order.indexOf(m[1].trim());
      return i < 0 ? row : `${castNames[i % castNames.length]}${m[2] ?? ""}:${m[3]}`;
    })
    .join("\n");
}

const FONT_FACES: Array<[string, string]> = [["Baloo 2", "Aa"], ["Baloo 2", "अ"], ["Baloo Thambi 2", "அ"], ["Baloo Tammudu 2", "అ"]];

/** The fonts the video is drawn with, loaded before the first frame. */
export async function loadFonts(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  await Promise.all(FONT_FACES.map(([family, text]) => document.fonts.load(`800 40px "${family}"`, text).catch(() => [])));
}

export interface RenderProgress {
  stage: "voice" | "video";
  note: string;
  share: number;
}

export interface Rendered {
  blob: Blob;
  ext: string;
  timeline: Timeline;
}

/** Voices (from this browser's store when already recorded) → timeline → MP4, all in this browser. */
export async function renderProject(
  project: Project,
  keys: string[],
  opts: { voice: boolean; quality: Quality; fps: number },
  onProgress: (p: RenderProgress) => void,
  signal: AbortSignal,
): Promise<Rendered> {
  await loadFonts();
  const lines = parseScript(project.script).lines;
  const dialogue = lines.filter((l) => !l.clipId);
  if (!lines.length) throw new Error("The script has no lines. Each line looks like  Meena: Hello!");
  let voices = null;
  if (opts.voice && dialogue.length) {
    if (!keys.length) throw new Error("AI voices need your free Gemini API key. Connect it, or pick “No voice”.");
    onProgress({ stage: "voice", note: "Recording voices…", share: 0 });
    voices = await recordVoices(dialogue, project.cast, keys, project.voiceMode === "line", false, (p) => onProgress({ stage: "voice", note: p.note || "Recording voices…", share: p.done / Math.max(1, p.total) }), signal);
  }
  const timeline = buildTimeline(lines, project, voices);
  const progress = (share: number) => onProgress({ stage: "video", note: share < 0.95 ? "Drawing the video…" : "Finishing the file…", share });
  progress(0);
  const options = { quality: opts.quality, fps: opts.fps, assets: null };
  let out;
  if (canEncodeMp4()) {
    try {
      out = await exportMp4(project, timeline, options, progress, signal);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") throw e;
      onProgress({ stage: "video", note: "Fast export isn't available here — recording as it plays…", share: 0 });
      out = await exportRecording(project, timeline, options, progress, signal);
    }
  } else {
    onProgress({ stage: "video", note: "Recording the video as it plays (this browser has no fast export)…", share: 0 });
    out = await exportRecording(project, timeline, options, progress, signal);
  }
  return { ...out, timeline };
}

/** A small JPEG of the first line, for the video list. */
export function thumbnailOf(project: Project, timeline: Timeline): string | undefined {
  try {
    const { W, H } = frameSize(project.format);
    const w = 240;
    const k = w / W;
    const canvas = Object.assign(document.createElement("canvas"), { width: w, height: Math.round(H * k) });
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return undefined;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const first = timeline.spans.find((s) => !s.clip) ?? timeline.spans[0];
    drawFrame(ctx, project, timeline, first ? Math.min(timeline.duration, first.start + Math.min(0.8, (first.end - first.start) / 2)) : 0, null);
    return canvas.toDataURL("image/jpeg", 0.7);
  } catch {
    return undefined;
  }
}

/** Subtitles for a saved project: timed by its recorded voices when this browser still has them. */
export async function srtOf(project: Project): Promise<string> {
  const lines = parseScript(project.script).lines;
  const voices = await cachedVoices(lines.filter((l) => !l.clipId), project.cast);
  return toSrt(buildTimeline(lines, project, voices));
}

export function loadMeta(id: string): VideoMeta | null {
  try {
    const all = JSON.parse(localStorage.getItem(META_KEY) ?? "{}") as Record<string, VideoMeta>;
    return all[id] ?? null;
  } catch {
    return null;
  }
}

export function saveMeta(id: string, meta: VideoMeta | null) {
  try {
    const all = JSON.parse(localStorage.getItem(META_KEY) ?? "{}") as Record<string, VideoMeta>;
    if (meta) all[id] = meta;
    else delete all[id];
    localStorage.setItem(META_KEY, JSON.stringify(all));
  } catch {
    // Not kept.
  }
}

export const fileNameOf = (title: string) => (title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "video").toLowerCase();

/** A plain description from the script's subtitles, when Gemini hasn't written one. */
export const descriptionOf = (script: string) =>
  script
    .split("\n")
    .filter((l) => l.includes(":") && !l.trim().startsWith("["))
    .map((l) => l.replace(/\s*\([^)]*\)\s*:/, ":").split("|").pop()!.trim())
    .join("\n");

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = Object.assign(document.createElement("textarea"), { value: text });
    area.style.cssText = "position:fixed;opacity:0;top:0;left:0";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

export const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";
export const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
