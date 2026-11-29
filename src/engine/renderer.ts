import { backgroundById } from "./backgrounds";
import { characterById, drawCharacter } from "./characters";
import { FONT, INK, blob, clamp01, easeOutBack, label, type Ctx } from "./draw";
import { ENVELOPE_RATE, type Arm, type Assets, type CastMember, type Format, type Line, type MediaClip, type Mood, type Project, type Span, type Timeline } from "./types";

interface Layout {
  W: number;
  H: number;
  floor: number;
  /** The people's scale. */
  cs: number;
  /** How far the two people stand from the middle, as a share of the width. */
  spread: number;
  subSize: number;
  subY: { top: number; middle: number; bottom: number };
  titleY: number;
  titleSize: number;
}

const LAYOUTS: Record<Format, Layout> = {
  "9:16": { W: 1080, H: 1920, floor: 1536, cs: 0.72, spread: 0.22, subSize: 70, subY: { top: 330, middle: 960, bottom: 1730 }, titleY: 150, titleSize: 54 },
  "16:9": { W: 1920, H: 1080, floor: 940, cs: 0.6, spread: 0.17, subSize: 56, subY: { top: 170, middle: 540, bottom: 1032 }, titleY: 62, titleSize: 40 },
  "1:1": { W: 1080, H: 1080, floor: 930, cs: 0.56, spread: 0.22, subSize: 54, subY: { top: 190, middle: 540, bottom: 1032 }, titleY: 66, titleSize: 40 },
};

export const frameSize = (format: Format) => ({ W: LAYOUTS[format].W, H: LAYOUTS[format].H });

/** The mood a line's words suggest, when the script doesn't say. */
function moodOf(line: Line, punch: boolean): Mood {
  if (line.mood) return line.mood;
  const text = line.text + line.caption;
  if (/😭|😢|🥺/u.test(text)) return "sad";
  if (/😡|🤬/u.test(text)) return "angry";
  if (/😱|😳|🤯/u.test(text)) return "shocked";
  if (/😴|💤/u.test(text)) return "sleep";
  if (punch) return "proud";
  if (/[?？]\s*$/u.test(line.text)) return "normal";
  if (/!/.test(line.text)) return "happy";
  return "normal";
}

function armOf(mood: Mood, line: Line, index: number, into: number): Arm {
  switch (mood) {
    case "happy": return into < 0.8 ? "up" : "clasp";
    case "shocked": return "up";
    case "proud":
    case "angry": return "point";
    case "sad":
    case "sleep":
    case "deadpan": return "down";
    default: return /[?？]\s*$/u.test(line.text) ? "hold" : index % 2 ? "hold" : "point";
  }
}

interface Seat {
  name: string;
  /** Where they stand, as a share of the width. */
  x: number;
}

const stagingCache = new WeakMap<Timeline, Seat[][]>();

/** Returns the active span index at time `t`. */
export function activeSpanIndex(spans: Span[], t: number): number {
  let cur = 0;
  for (let i = 0; i < spans.length; i++) {
    const lead = spans[i].clip ? 0 : 0.2;
    if (t >= spans[i].start - lead) cur = i;
  }
  return cur;
}

/** Returns the active uploaded video clip (and its local playback time) at time `t`, if any. */
export function activeClipVideoAt(timeline: Timeline, t: number, assets: Assets | null): { clip: MediaClip; video: HTMLVideoElement; localTime: number } | null {
  if (!timeline.spans.length || !assets?.clipVideos) return null;
  const span = timeline.spans[activeSpanIndex(timeline.spans, t)];
  if (!span?.clip || span.clip.kind !== "video") return null;
  const video = assets.clipVideos[span.clip.id];
  if (!video) return null;
  const trimStart = Math.max(0, span.clip.trimStart ?? 0);
  const dur = Math.max(0.1, Number.isFinite(video.duration) ? video.duration - trimStart : span.end - span.start);
  const localTime = trimStart + (Math.max(0, t - span.start) % dur);
  return { clip: span.clip, video, localTime };
}

/**
 * Who is on screen for each line. Up to three people all stay on; with more,
 * it is a two-shot: whoever speaks and whoever they are talking to.
 */
function stagingOf(timeline: Timeline, spread: number): Seat[][] {
  const hit = stagingCache.get(timeline);
  if (hit) return hit;
  const dialogueSpeakers = timeline.spans.filter((s) => !s.clip).map((s) => s.line.speaker);
  const speakers = timeline.spans.map((s) => (s.clip ? "" : s.line.speaker));
  const names = [...new Set(dialogueSpeakers)];
  let staging: Seat[][];
  if (names.length <= 3) {
    const xs = names.length === 1 ? [0.5] : names.length === 2 ? [0.5 - spread, 0.5 + spread] : [0.5 - spread - 0.08, 0.5, 0.5 + spread + 0.08];
    const seats = names.map((name, i) => ({ name, x: xs[i] }));
    staging = speakers.map(() => seats);
  } else {
    let left: string | null = null;
    let right: string | null = null;
    staging = speakers.map((speaker, i) => {
      if (!speaker) return [];
      if (speaker !== left && speaker !== right) {
        if (!left) left = speaker;
        else if (!right) right = speaker;
        else if (speakers[i - 1] === left) right = speaker;
        else left = speaker;
      }
      // An empty side takes whoever speaks next, so nobody talks to thin air.
      if (!left || !right) {
        const next = speakers.slice(i + 1).find((s) => s && s !== speaker) ?? null;
        if (!left) left = next;
        else right = next;
      }
      const seats: Seat[] = [];
      if (left) seats.push({ name: left, x: right ? 0.5 - spread : 0.5 });
      if (right) seats.push({ name: right, x: 0.5 + spread });
      return seats;
    });
  }
  stagingCache.set(timeline, staging);
  return staging;
}

const PAD = 600;
/** Backgrounds the visitor brought: script scene changes don't replace them. */
export const OWN_BACKGROUNDS = new Set(["video", "custom"]);

const sample = (values: Float32Array, seconds: number) => values[Math.max(0, Math.min(values.length - 1, Math.round(seconds * ENVELOPE_RATE)))] ?? 0;

/** One frame of the video at time `t`, on a context already scaled to the frame's W × H. */
export function drawFrame(ctx: Ctx, project: Project, timeline: Timeline, t: number, assets: Assets | null = null) {
  const L = LAYOUTS[project.format];
  const { W, H, floor } = L;
  const spans = timeline.spans;
  const u = L.cs / 0.72;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.clip();
  if (!spans.length) {
    drawBackground(ctx, project, project.background, { W, H, floor, u, t }, assets);
    ctx.restore();
    return;
  }

  const cur = activeSpanIndex(spans, t);
  const span = spans[cur];
  const txProgress = span.line.transition && span.line.transition !== "cut" ? clamp01((t - span.start) / 0.35) : 1;

  // Transition transform wrapper for fade / slide / zoom entering a clip or line.
  ctx.save();
  if (txProgress < 1) {
    const tx = span.line.transition;
    if (tx === "fade") {
      ctx.fillStyle = "#111116";
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = txProgress;
    } else if (tx === "slide") {
      const ease = 1 - Math.pow(1 - txProgress, 3);
      ctx.translate((1 - ease) * W * 0.25, 0);
      ctx.globalAlpha = 0.2 + 0.8 * ease;
    } else if (tx === "zoom") {
      const ease = 1 - Math.pow(1 - txProgress, 3);
      const z = 0.88 + 0.12 * ease;
      ctx.translate(W / 2, H / 2);
      ctx.scale(z, z);
      ctx.translate(-W / 2, -H / 2);
      ctx.globalAlpha = 0.2 + 0.8 * ease;
    }
  }

  if (span.clip) {
    drawMediaClipFrame(ctx, L, project, timeline, span, cur, t, assets);
  } else if (project.mode === "captions") {
    drawCaptionsFrame(ctx, L, project, timeline, t, assets);
  } else {
    drawCharactersFrame(ctx, L, project, timeline, span, cur, t, assets);
  }

  ctx.restore();

  // Optional colour look filter & corner badge over the whole frame.
  applyFilter(ctx, W, H, project.filter);
  if (project.badge?.trim()) drawCornerBadge(ctx, L, project.badge.trim(), project.highlight ?? "#FFD166");
  ctx.restore();
}

function drawCharactersFrame(ctx: Ctx, L: Layout, project: Project, timeline: Timeline, span: Span, cur: number, t: number, assets: Assets | null) {
  const { W, H, floor } = L;
  const spans = timeline.spans;
  const dialogueSpans = spans.filter((s) => !s.clip);
  const lastDialogue = dialogueSpans[dialogueSpans.length - 1] ?? spans[spans.length - 1];
  const punch = project.punch && dialogueSpans.length > 1;
  const speaking = t >= span.start && t <= span.end;
  const afterPunch = punch && span === lastDialogue && t > lastDialogue.end + 0.25;
  const staging = stagingOf(timeline, L.spread);
  const seats = staging[cur];
  const isSolo = seats.length === 1;
  const crowd = seats.length >= 3 ? 0.86 : isSolo ? 1.12 : 1;
  const cs = L.cs * crowd * (project.charScale ?? 1);
  const u = L.cs / 0.72;

  // The visitor's own video or picture stays for the whole video; otherwise "[bg: …]" lines change the place.
  let bg = project.background;
  if (!OWN_BACKGROUNDS.has(bg)) for (let i = 0; i <= cur; i++) bg = spans[i].line.bg ?? bg;

  // The camera: a slow breath, and a push in on the punch line.
  const kick = punch && span === lastDialogue && t >= lastDialogue.start ? Math.exp(-(t - lastDialogue.start) * 2.2) : 0;
  const camera = project.camera ?? "calm";
  let zoom = camera === "still" ? 1 : 1 + 0.012 * Math.sin(t * 0.7) + 0.07 * kick;
  let focusX = W / 2;
  if (camera === "dynamic" && seats.length > 1) {
    const xOf = (i: number) => (staging[i].find((s) => s.name === spans[i].line.speaker)?.x ?? 0.5) * W;
    const k = clamp01((t - (span.start - 0.2)) / 0.45);
    const glide = k * k * (3 - 2 * k);
    const from = cur > 0 && !spans[cur - 1].clip ? xOf(cur - 1) : W / 2;
    focusX = W / 2 + (from + (xOf(cur) - from) * glide - W / 2) * 0.55;
    zoom += 0.14;
  } else if (camera === "dynamic" && isSolo) {
    zoom += 0.05 + 0.02 * Math.sin(t * 0.9);
  }
  ctx.save();
  ctx.translate(W / 2, floor - 320 * u);
  ctx.scale(zoom, zoom);
  ctx.translate(-focusX, -(floor - 320 * u));
  drawBackground(ctx, project, bg, { W, H, floor, u, t }, assets);

  const speakerSeat = seats.find((s) => s.name === span.line.speaker);
  const speakerMood = moodOf(span.line, punch && span === lastDialogue);
  const cast = new Map(project.cast.map((c) => [c.name, c]));
  let listener = 0;
  for (const seat of seats) {
    const member: CastMember | undefined = cast.get(seat.name);
    const look = characterById(member?.characterId ?? "meena").look;
    const isSpeaker = seat === speakerSeat;
    // Single character faces & looks straight at the camera; multi-character faces whoever they speak to.
    const lookAtCamera = (isSolo && project.singleCamera !== false) || (isSpeaker && span.line.lookCamera === true);
    let target = speakerSeat?.x ?? 0.5;
    if (isSpeaker && !lookAtCamera) {
      const before = [...spans.slice(0, cur)].reverse().find((s) => !s.clip && s.line.speaker !== seat.name && seats.some((x) => x.name === s.line.speaker));
      const other = seats.find((s) => s.name === before?.line.speaker) ?? seats.find((s) => s !== seat);
      target = other?.x ?? 1;
    }
    const face = lookAtCamera ? 1 : target >= seat.x ? 1 : -1;
    const into = t - span.start;
    let mood: Mood = "normal";
    let arm: Arm = "down";
    let jump = 0;
    if (isSpeaker) {
      mood = speakerMood;
      arm = span.line.arm ?? (speaking || into < 0 ? armOf(mood, span.line, cur, into) : lookAtCamera ? "hold" : "down");
      if ((mood === "happy" || mood === "shocked") && into > 0 && into < 0.45) jump = Math.abs(Math.sin(into * 7)) * 18;
    } else {
      if (afterPunch) {
        mood = "deadpan";
        arm = listener === 0 && t > lastDialogue.end + 0.6 ? "facepalm" : "down";
      } else if (speakerMood === "angry") mood = "sad";
      else if (speakerMood === "happy" && speaking) mood = "happy";
      listener++;
    }
    // Someone new walks on with a pop.
    const isNew = cur > 0 && !staging[cur - 1].some((s) => s.name === seat.name);
    const enter = isNew ? easeOutBack((t - (span.start - 0.2)) / 0.3) : 1;
    if (enter <= 0.02) continue;
    drawCharacter(ctx, seat.x * W, floor, look, {
      t,
      talk: isSpeaker && speaking ? sample(span.envelope, into) : 0,
      shape: isSpeaker && speaking ? sample(span.shape, into) : 0.5,
      mood,
      face,
      front: lookAtCamera,
      arm,
      jump,
      scale: cs * enter,
    });
    if (project.showNames) nameTag(ctx, seat.name, seat.x * W, floor + 52 * u, 30 * u, isSpeaker && speaking);
  }
  ctx.restore();

  // Laughs floating up once the punch has landed.
  if (afterPunch) {
    const since = t - lastDialogue.end - 0.25;
    for (let k = 0; k < 5; k++) {
      const born = k * 0.14;
      if (since < born) continue;
      const age = since - born;
      const x = W * [0.13, 0.87, 0.3, 0.72, 0.5][k];
      const y = floor - [760, 820, 900, 880, 940][k] * u - age * 70 * u;
      ctx.save();
      ctx.globalAlpha = clamp01(1.6 - age * 0.9);
      ctx.translate(x, y);
      ctx.rotate(Math.sin(age * 3 + k) * 0.2);
      const pop = easeOutBack(age / 0.25);
      ctx.scale(pop, pop);
      label(ctx, "😂", 0, 0, 104 * u, "#fff");
      ctx.restore();
    }
  }

  drawOverlays(ctx, L, project, timeline, cur, t, {});
}

/** Draws an appended video clip or title/image card clip added on the timeline. */
function drawMediaClipFrame(ctx: Ctx, L: Layout, project: Project, timeline: Timeline, span: Span, cur: number, t: number, assets: Assets | null) {
  const clip = span.clip!;
  const { W, H } = L;
  const u = L.cs / 0.72;
  ctx.fillStyle = clip.bgColor || "#14131a";
  ctx.fillRect(0, 0, W, H);

  if (clip.kind === "video") {
    const video = assets?.clipVideos?.[clip.id];
    if (video && video.readyState >= 2 && video.videoWidth) {
      const iw = video.videoWidth;
      const ih = video.videoHeight;
      const fit = clip.fit ?? "cover";
      const k = fit === "contain" ? Math.min(W / iw, H / ih) : Math.max(W / iw, H / ih);
      ctx.drawImage(video, W / 2 - (iw * k) / 2, H / 2 - (ih * k) / 2, iw * k, ih * k);
    } else {
      label(ctx, clip.name || "Video clip", W / 2, H / 2, 42 * u, "#ffffff");
    }
  } else {
    // Card / Image slide
    const imgAsset = assets?.clipImages?.[clip.id];
    if (imgAsset) {
      const [iw, ih] = imgAsset.size;
      const fit = clip.fit ?? "cover";
      const k = fit === "contain" ? Math.min(W / iw, H / ih) : Math.max(W / iw, H / ih);
      ctx.drawImage(imgAsset.img, W / 2 - (iw * k) / 2, H / 2 - (ih * k) / 2, iw * k, ih * k);
      ctx.fillStyle = "rgba(10,10,16,0.34)";
      ctx.fillRect(0, 0, W, H);
    } else {
      // Subtle animated radial glow on solid card
      const x = W * (0.5 + 0.18 * Math.sin(t * 0.4));
      const y = H * (0.45 + 0.14 * Math.cos(t * 0.35));
      const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(W, H) * 0.65);
      g.addColorStop(0, "rgba(255,255,255,0.14)");
      g.addColorStop(1, "rgba(0,0,0,0.22)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    const age = clamp01((t - span.start) / 0.35);
    const pop = 0.85 + 0.15 * easeOutBack(age);
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(pop, pop);
    ctx.globalAlpha = clamp01((t - span.start) / 0.18);
    if (clip.title?.trim()) {
      label(ctx, clip.title.trim(), 0, clip.subtitle?.trim() ? -44 * u : 0, 68 * u, "#FFFFFF", 8 * u, 800);
    }
    if (clip.subtitle?.trim()) {
      label(ctx, clip.subtitle.trim(), 0, 52 * u, 38 * u, project.highlight ?? "#FFD166", 6 * u, 700);
    }
    ctx.restore();
  }

  // Optional caption overlay on the clip + progress bar + channel handle.
  if (clip.caption?.trim() && project.subtitleStyle !== "off") {
    const fakeSpan: Span = {
      ...span,
      line: { ...span.line, caption: clip.caption.trim(), text: clip.caption.trim() },
    };
    drawSubtitle(ctx, L, project, [fakeSpan], 0, t, { light: false });
  }
  if (project.progressBar) {
    ctx.fillStyle = "rgba(30,27,46,0.35)";
    ctx.fillRect(0, H - 12 * u, W, 12 * u);
    ctx.fillStyle = project.highlight ?? "#FFD166";
    ctx.fillRect(0, H - 12 * u, W * clamp01(t / timeline.duration), 12 * u);
  }
  if (project.handle.trim()) {
    ctx.save();
    ctx.globalAlpha = 0.9;
    label(ctx, project.handle.trim(), W / 2, H - 34 * u - (project.format === "9:16" ? 30 : 0), 30 * u, "#fff", 7 * u, 700);
    ctx.restore();
  }
  void cur;
}

function applyFilter(ctx: Ctx, W: number, H: number, filter: Project["filter"]) {
  if (!filter || filter === "none") return;
  ctx.save();
  if (filter === "warm") {
    ctx.fillStyle = "rgba(255, 145, 65, 0.12)";
    ctx.fillRect(0, 0, W, H);
  } else if (filter === "cool") {
    ctx.fillStyle = "rgba(70, 145, 255, 0.13)";
    ctx.fillRect(0, 0, W, H);
  } else if (filter === "vivid") {
    ctx.globalCompositeOperation = "soft-light";
    ctx.fillStyle = "rgba(255, 220, 180, 0.16)";
    ctx.fillRect(0, 0, W, H);
  } else if (filter === "cinema") {
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(10,12,20,0.42)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

function drawCornerBadge(ctx: Ctx, L: Layout, text: string, fill: string) {
  const u = L.cs / 0.72;
  const size = 28 * u;
  ctx.font = `800 ${size}px ${FONT}`;
  const w = ctx.measureText(text).width + size * 1.3;
  const h = size * 1.65;
  const x = L.W - w - 34 * u;
  const y = 34 * u;
  blob(ctx, INK, () => ctx.roundRect(x + 4, y + 5, w, h, h / 2), 0);
  blob(ctx, fill, () => ctx.roundRect(x, y, w, h, h / 2), 5);
  label(ctx, text, x + w / 2, y + h / 2 + size * 0.03, size, INK);
}

/** Text only: no people — the screen, big subtitles, and who is speaking. */
function drawCaptionsFrame(ctx: Ctx, L: Layout, project: Project, timeline: Timeline, t: number, assets: Assets | null) {
  const { W, H, floor } = L;
  const spans = timeline.spans;
  let cur = 0;
  for (let i = 0; i < spans.length; i++) if (t >= spans[i].start - 0.2) cur = i;
  const u = L.cs / 0.72;
  const plain = project.background === "plain";
  drawBackground(ctx, project, project.background, { W, H, floor, u, t }, assets);
  if (!plain) {
    // A picture behind words: dim it so the words read.
    ctx.fillStyle = "rgba(10,10,14,0.42)";
    ctx.fillRect(0, 0, W, H);
  }
  const speakers = new Set(spans.map((s) => s.line.speaker));
  drawOverlays(ctx, L, project, timeline, cur, t, {
    scale: 1.3,
    speaker: speakers.size > 1 ? spans[cur].line.speaker : undefined,
    light: plain && isLight(project.plainColor),
  });
}

/** Relative brightness of a #rrggbb colour, 0–1. */
function isLight(hex: string) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex ?? "");
  if (!m) return false;
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6;
}

interface SubOptions {
  /** Bigger words (text-only videos). */
  scale?: number;
  /** A name shown above the words. */
  speaker?: string;
  /** Dark words on a light screen. */
  light?: boolean;
}

/** Subtitle, end card, progress bar, title and channel name: the same in every mode. */
function drawOverlays(ctx: Ctx, L: Layout, project: Project, timeline: Timeline, cur: number, t: number, sub: SubOptions) {
  const { W, H } = L;
  const spans = timeline.spans;
  const lastIndex = spans.length - 1;
  const u = L.cs / 0.72;
  const endAt = spans[lastIndex].end + 0.7;
  const ending = Boolean(project.endCard?.trim()) && t > endAt;
  if (project.subtitleStyle !== "off" && !ending) drawSubtitle(ctx, L, project, spans, cur, t, sub);
  if (ending) {
    const pop = easeOutBack((t - endAt) / 0.3);
    ctx.save();
    ctx.translate(W / 2, L.subY[project.subtitlePosition]);
    ctx.scale(pop, pop);
    ctx.translate(-W / 2, -L.subY[project.subtitlePosition]);
    drawTitle(ctx, { ...L, titleY: L.subY[project.subtitlePosition], titleSize: L.subSize * 0.95 }, project.endCard.trim(), project.highlight ?? "#FFD166");
    ctx.restore();
  }
  if (project.progressBar) {
    ctx.fillStyle = "rgba(30,27,46,0.35)";
    ctx.fillRect(0, H - 12 * u, W, 12 * u);
    ctx.fillStyle = project.highlight ?? "#FFD166";
    ctx.fillRect(0, H - 12 * u, W * clamp01(t / timeline.duration), 12 * u);
  }
  if (project.title.trim()) drawTitle(ctx, L, project.title.trim());
  if (project.handle.trim()) {
    ctx.save();
    ctx.globalAlpha = 0.9;
    label(ctx, project.handle.trim(), W / 2, H - 34 * u - (project.format === "9:16" ? 30 : 0), 30 * u, "#fff", 7 * u, 700);
    ctx.restore();
  }
}

function nameTag(ctx: Ctx, name: string, x: number, y: number, size: number, active: boolean) {
  ctx.font = `800 ${size}px ${FONT}`;
  const w = ctx.measureText(name).width + size * 1.2;
  blob(ctx, active ? "#FFD166" : "#FFFFFF", () => ctx.roundRect(x - w / 2, y - size * 0.8, w, size * 1.6, size * 0.8), 5);
  label(ctx, name, x, y + size * 0.04, size, INK);
}

function drawBackground(ctx: Ctx, project: Project, id: string, stage: { W: number; H: number; floor: number; u: number; t: number }, assets: Assets | null) {
  if (id === "plain") {
    // A blank screen in one colour, with a faint light drifting slowly across it so it never looks frozen.
    const { W, H, t } = stage;
    const color = project.plainColor || "#111111";
    ctx.fillStyle = color;
    ctx.fillRect(-PAD, -PAD, W + PAD * 2, H + PAD * 2);
    const x = W * (0.5 + 0.25 * Math.sin(t * 0.21));
    const y = H * (0.42 + 0.18 * Math.cos(t * 0.17));
    const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(W, H) * 0.7);
    const light = isLight(color);
    g.addColorStop(0, light ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.09)");
    g.addColorStop(1, light ? "rgba(0,0,0,0.04)" : "rgba(0,0,0,0.22)");
    ctx.fillStyle = g;
    ctx.fillRect(-PAD, -PAD, W + PAD * 2, H + PAD * 2);
    return;
  }
  if (id === "video") {
    // The visitor's own video, filling the frame (with a margin for the camera). The player keeps it at the right moment.
    const video = assets?.bgVideo;
    if (video && video.readyState >= 2 && video.videoWidth) {
      const iw = video.videoWidth;
      const ih = video.videoHeight;
      const m = 0.08;
      const k = Math.max((stage.W * (1 + m * 2)) / iw, (stage.H * (1 + m * 2)) / ih);
      ctx.drawImage(video, stage.W / 2 - (iw * k) / 2, stage.H / 2 - (ih * k) / 2, iw * k, ih * k);
    } else {
      ctx.fillStyle = "#16151a";
      ctx.fillRect(-PAD, -PAD, stage.W + PAD * 2, stage.H + PAD * 2);
    }
    return;
  }
  if (id === "custom" && assets?.bgImage) {
    // The visitor's own picture, filling the frame (and a margin, for when the camera moves).
    const [iw, ih] = assets.bgSize;
    const m = 0.14;
    const k = Math.max((stage.W * (1 + m * 2)) / iw, (stage.H * (1 + m * 2)) / ih);
    ctx.drawImage(assets.bgImage, stage.W / 2 - (iw * k) / 2, stage.H / 2 - (ih * k) / 2, iw * k, ih * k);
    return;
  }
  backgroundById(id === "custom" ? "room" : id).draw(ctx, stage);
}

function drawTitle(ctx: Ctx, L: Layout, title: string, fill = "#FFD166") {
  let size = L.titleSize;
  const max = L.W * 0.9 - size * 1.6;
  ctx.font = `800 ${size}px ${FONT}`;
  let w = ctx.measureText(title).width;
  if (w > max) {
    size = Math.max(L.titleSize * 0.55, (size * max) / w);
    ctx.font = `800 ${size}px ${FONT}`;
    w = Math.min(max, ctx.measureText(title).width);
  }
  const bw = w + size * 1.6;
  const bh = size * 1.9;
  const x = L.W / 2 - bw / 2;
  const y = L.titleY - bh / 2;
  blob(ctx, INK, () => ctx.roundRect(x + 6, y + 8, bw, bh, bh / 2), 0);
  blob(ctx, fill, () => ctx.roundRect(x, y, bw, bh, bh / 2), 7);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + size * 0.5, y, bw - size, bh);
  ctx.clip();
  label(ctx, title, L.W / 2, L.titleY + size * 0.05, size, INK);
  ctx.restore();
}

interface Word {
  text: string;
  w: number;
  index: number;
}

function wrap(ctx: Ctx, words: string[], size: number, max: number): Array<{ words: Word[]; width: number }> {
  ctx.font = `800 ${size}px ${FONT}`;
  const space = size * 0.34;
  const rows: Array<{ words: Word[]; width: number }> = [{ words: [], width: 0 }];
  words.forEach((text, index) => {
    const w = ctx.measureText(text).width;
    let row = rows[rows.length - 1];
    if (row.words.length && row.width + space + w > max) {
      row = { words: [], width: 0 };
      rows.push(row);
    }
    row.width += (row.words.length ? space : 0) + w;
    row.words.push({ text, w, index });
  });
  return rows;
}

function drawSubtitle(ctx: Ctx, L: Layout, project: Project, spans: Span[], cur: number, t: number, sub: SubOptions = {}) {
  const span = spans[cur];
  const words = (project.upper ? span.line.caption.toUpperCase() : span.line.caption).split(/\s+/).filter(Boolean);
  const hot = project.highlight ?? "#FFD166";
  if (!words.length || t < span.start - 0.15) return;
  const style = project.subtitleStyle;
  const light = Boolean(sub.light);
  const max = L.W * 0.86;
  const maxRows = sub.scale ? 5 : 3;
  let size = L.subSize * project.subtitleSize * (sub.scale ?? 1) * (project.punch && cur === spans.length - 1 && spans.length > 1 ? 1.08 : 1);
  let rows = wrap(ctx, words, size, max);
  for (let k = 0; k < 5 && rows.length > maxRows; k++) {
    size *= 0.86;
    rows = wrap(ctx, words, size, max);
  }
  const lineH = size * 1.28;
  const blockH = rows.length * lineH;
  const anchor = L.subY[project.subtitlePosition];
  const top = project.subtitlePosition === "top" ? anchor - lineH / 2 : project.subtitlePosition === "bottom" ? anchor - blockH + lineH / 2 : anchor - blockH / 2;

  // The word being said now: words take time in proportion to their length.
  const weights = words.map((w) => w.length + 2 + (/[,.!?…।]$/u.test(w) ? 3 : 0));
  const total = weights.reduce((s, x) => s + x, 0);
  const progress = (t - span.start) / (span.end - span.start);
  let active = -1;
  if (progress >= 1) active = words.length;
  else if (progress >= 0) {
    let acc = 0;
    active = words.length - 1;
    for (let i = 0; i < words.length; i++) {
      acc += weights[i];
      if (acc / total > progress) {
        active = i;
        break;
      }
    }
  }

  const appear = easeOutBack((t - (span.start - 0.15)) / 0.22);
  ctx.save();
  ctx.translate(L.W / 2, top + blockH / 2);
  ctx.scale(0.6 + 0.4 * appear, 0.6 + 0.4 * appear);
  ctx.globalAlpha = clamp01((t - (span.start - 0.15)) / 0.1);
  ctx.translate(-L.W / 2, -(top + blockH / 2));

  if (sub.speaker) {
    // Who is speaking, in a small tag above the words.
    const ns = size * 0.5;
    ctx.font = `800 ${ns}px ${FONT}`;
    const nw = ctx.measureText(sub.speaker).width + ns * 1.4;
    const ny = top - size * (style === "box" ? 0.75 : 0.45) - ns;
    blob(ctx, hot, () => ctx.roundRect(L.W / 2 - nw / 2, ny - ns * 0.8, nw, ns * 1.6, ns * 0.8), 0);
    label(ctx, sub.speaker, L.W / 2, ny + ns * 0.04, ns, INK);
  }
  if (style === "box") {
    const bw = Math.max(...rows.map((r) => r.width)) + size * 1.1;
    blob(ctx, light ? "rgba(255,255,255,0.92)" : "rgba(30,27,46,0.88)", () => ctx.roundRect(L.W / 2 - bw / 2, top - size * 0.3, bw, blockH + size * 0.6, size * 0.5), 0);
  }
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  const space = size * 0.34;
  rows.forEach((row, r) => {
    let x = L.W / 2 - row.width / 2;
    const y = top + lineH * (r + 0.5);
    for (const word of row.words) {
      const isActive = word.index === active;
      const spoken = word.index < active;
      let fill = "#FFFFFF";
      let alpha = 1;
      if ((style === "pop" || style === "box") && isActive) fill = hot;
      if (style === "karaoke") {
        fill = spoken || isActive ? hot : "#FFFFFF";
        alpha = spoken || isActive ? 1 : 0.6;
      }
      ctx.save();
      ctx.translate(x + word.w / 2, y);
      if (isActive && style !== "clean") {
        ctx.translate(0, -size * 0.05);
        ctx.scale(1.1, 1.1);
      }
      if (light) {
        // Dark words on a light screen; the highlight becomes a marker behind the word.
        const marked = style === "karaoke" ? spoken || isActive : isActive && style !== "clean";
        if (marked) {
          ctx.fillStyle = hot;
          ctx.beginPath();
          ctx.roundRect(-word.w / 2 - size * 0.14, -size * 0.58, word.w + size * 0.28, size * 1.12, size * 0.22);
          ctx.fill();
        }
        ctx.globalAlpha *= style === "karaoke" && !marked ? 0.55 : 1;
        ctx.fillStyle = INK;
        ctx.fillText(word.text, 0, 0);
        ctx.restore();
        x += word.w + space;
        continue;
      }
      if (style !== "box") {
        ctx.strokeStyle = INK;
        ctx.lineWidth = size * (style === "clean" ? 0.14 : 0.24);
        ctx.strokeText(word.text, 0, 0);
      }
      ctx.globalAlpha *= alpha;
      ctx.fillStyle = fill;
      ctx.fillText(word.text, 0, 0);
      ctx.restore();
      x += word.w + space;
    }
  });
  ctx.restore();
}
