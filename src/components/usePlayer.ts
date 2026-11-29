"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { VOICES } from "@/engine/characters";
import { activeVideo, seekVideo, videoTimeAt } from "@/engine/media";
import { activeClipVideoAt, drawFrame, frameSize } from "@/engine/renderer";
import { MIX_RATE, type Assets, type CastMember, type LanguageId, type Project, type Timeline } from "@/engine/types";

/** How sharp the preview canvas is, against the video's full frame. */
const K = 2 / 3;

const LANG_TAGS: Record<LanguageId, { bcp47: string; prefs: string[] }> = {
  tamil: { bcp47: "ta-IN", prefs: ["ta-IN", "ta"] },
  tanglish: { bcp47: "ta-IN", prefs: ["ta-IN", "ta"] },
  telugu: { bcp47: "te-IN", prefs: ["te-IN", "te"] },
  hindi: { bcp47: "hi-IN", prefs: ["hi-IN", "hi"] },
  hinglish: { bcp47: "hi-IN", prefs: ["hi-IN", "hi"] },
  english: { bcp47: "en-IN", prefs: ["en-IN", "en-US", "en-GB", "en"] },
};

const FEMALE_NAME_RE = /\b(female|woman|girl|pallavi|swara|shruti|neerja|zira|heera|kalpana|priya|lekha|veena|samantha|victoria|karen|aria|jenny|sonia|libby|natasha|ava|emma|sara|maya|ananya|kavya)\b/i;
const MALE_NAME_RE = /\b(male|man|boy|valluvar|madhur|mohan|prabhat|david|mark|ravi|hemant|george|daniel|guy|ryan|andrew|brian|arjun|vikram|karthik|alex)\b/i;

export function speakerGender(speaker: string, cast: CastMember[]): "F" | "M" {
  const member = cast.find((c) => c.name.toLowerCase() === speaker.toLowerCase());
  const voice = member ? VOICES.find((v) => v.name === member.voice) : undefined;
  if (voice) return voice.kind;
  if (/amma|meena|priya|divya|riya|tara|paati|akka|athai|pappa|nurse|teacher|swathi|kamala/i.test(speaker)) return "F";
  return "M";
}

export function pickFreeVoice(
  lang: LanguageId,
  gender: "F" | "M",
  speakerIndex = 0,
): { voice: SpeechSynthesisVoice | null; bcp47: string; hasNativeLang: boolean; pitch: number; rate: number } {
  const info = LANG_TAGS[lang] ?? LANG_TAGS.english;
  const basePitch = gender === "F" ? 1.18 + (speakerIndex % 2) * 0.08 : 0.8 + (speakerIndex % 2) * 0.07;
  const baseRate = gender === "F" ? 1.04 : 0.98;

  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return { voice: null, bcp47: info.bcp47, hasNativeLang: false, pitch: basePitch, rate: baseRate };
  }
  const all = window.speechSynthesis.getVoices();
  if (!all.length) {
    return { voice: null, bcp47: info.bcp47, hasNativeLang: false, pitch: basePitch, rate: baseRate };
  }

  // 1. Collect all voices matching the requested language (e.g. ta-IN for Tamil/Tanglish, en-* for English).
  let langVoices: SpeechSynthesisVoice[] = [];
  for (const code of info.prefs) {
    const matches = all.filter((v) => v.lang.toLowerCase().startsWith(code.toLowerCase()));
    if (matches.length) {
      langVoices = matches;
      break;
    }
  }

  const hasNativeLang = langVoices.length > 0;
  const pool = hasNativeLang ? langVoices : all.filter((v) => v.lang.toLowerCase().startsWith("en")) || all;

  // 2. Differentiate Male vs Female inside the language pool.
  const wantRe = gender === "F" ? FEMALE_NAME_RE : MALE_NAME_RE;
  const otherRe = gender === "F" ? MALE_NAME_RE : FEMALE_NAME_RE;
  let picked = pool.find((v) => wantRe.test(v.name));
  if (!picked && pool.length > 1) {
    // Pick a voice that isn't explicitly the opposite gender, or alternate by gender index.
    const nonOpposite = pool.filter((v) => !otherRe.test(v.name));
    if (nonOpposite.length > 0) {
      picked = gender === "F" ? nonOpposite[0] : nonOpposite[nonOpposite.length - 1];
    } else {
      picked = pool[gender === "F" ? 0 : pool.length - 1];
    }
  }
  if (!picked) picked = pool[0] ?? null;

  // If the picked voice explicitly matches the requested gender, use subtle natural pitch; if shared/single voice, accentuate pitch difference.
  const matchedExplicitly = picked ? wantRe.test(picked.name) : false;
  const pitch = matchedExplicitly
    ? (gender === "F" ? 1.06 + (speakerIndex % 2) * 0.05 : 0.92 + (speakerIndex % 2) * 0.05)
    : basePitch;

  return { voice: picked, bcp47: picked?.lang || info.bcp47, hasNativeLang, pitch, rate: baseRate };
}

export function speakFreeLine(text: string, caption: string, lang: LanguageId, gender: "F" | "M", speakerIndex = 0) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const { voice, bcp47, hasNativeLang, pitch, rate } = pickFreeVoice(lang, gender, speakerIndex);
  // Speak native script (Tamil/Hindi/Telugu) if native voice exists or browser routes by bcp47; for Tanglish/Hinglish fall back to English-letters caption only if OS only has English voices.
  const isMixed = lang === "tanglish" || lang === "hinglish";
  const words = isMixed && !hasNativeLang && voice?.lang.toLowerCase().startsWith("en") ? (caption || text) : text;
  if (!words.trim()) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(words);
  if (voice) utter.voice = voice;
  utter.lang = hasNativeLang ? bcp47 : LANG_TAGS[lang]?.bcp47 ?? "en-IN";
  utter.pitch = pitch;
  utter.rate = rate;
  window.speechSynthesis.speak(utter);
}

/** Plays a timeline on a canvas with its sound; falls back to free browser SpeechSynthesis when Gemini voices aren't recorded. */
export function usePlayer(project: Project, timeline: Timeline, assets: Assets | null, redraw: number, loop = false, freeVoice = true) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const startRef = useRef({ clock: 0, from: 0 });
  const spokenSpanRef = useRef<number>(-1);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [, setVoicesReady] = useState(0);
  const { W, H } = frameSize(project.format);

  // Ensure browser voices list (Tamil, Hindi, Telugu, English Male/Female) is loaded as soon as available.
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const onVoices = () => setVoicesReady((n) => n + 1);
    window.speechSynthesis.getVoices();
    window.speechSynthesis.addEventListener?.("voiceschanged", onVoices);
    return () => window.speechSynthesis.removeEventListener?.("voiceschanged", onVoices);
  }, []);

  const paint = useCallback(
    (t: number) => {
      const ctx = canvasRef.current?.getContext("2d", { alpha: false });
      if (!ctx) return;
      ctx.setTransform(K, 0, 0, K, 0, 0);
      drawFrame(ctx, project, timeline, t, assets);
    },
    [project, timeline, assets],
  );

  // The visitor's background video plays along with the sound; when paused it is moved to the frame shown.
  const video = activeVideo(project, assets);

  const silence = useCallback(() => {
    try {
      sourceRef.current?.stop();
    } catch {
      // Already stopped.
    }
    sourceRef.current = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    spokenSpanRef.current = -1;
    video?.pause();
    if (assets?.clipVideos) {
      for (const cv of Object.values(assets.clipVideos)) cv.pause();
    }
  }, [video, assets]);

  const stop = useCallback(() => {
    silence();
    setPlaying(false);
  }, [silence]);

  const start = useCallback(
    (from: number) => {
      silence();
      const audio = (audioRef.current ??= new AudioContext());
      const launchAudio = () => {
        if (timeline.audio) {
          const buffer = audio.createBuffer(1, timeline.audio.length, MIX_RATE);
          buffer.getChannelData(0).set(timeline.audio);
          const source = audio.createBufferSource();
          source.buffer = buffer;
          source.connect(audio.destination);
          source.start(0, from);
          sourceRef.current = source;
        }
        startRef.current = { clock: audio.currentTime, from };
      };
      startRef.current = { clock: audio.currentTime, from };
      if (audio.state === "suspended") {
        void audio.resume().then(launchAudio);
      } else {
        launchAudio();
      }
      if (video) {
        video.currentTime = videoTimeAt(project, video, from);
        void video.play().catch(() => {});
      }
      setPlaying(true);
    },
    [timeline, silence, video, project],
  );

  const play = useCallback(() => start(time >= timeline.duration - 0.05 ? 0 : time), [start, time, timeline.duration]);
  const toggle = useCallback(() => (playing ? stop() : play()), [playing, stop, play]);
  const seek = useCallback(
    (t: number) => {
      stop();
      setTime(Math.max(0, Math.min(timeline.duration, t)));
    },
    [stop, timeline.duration],
  );

  // A new timeline (new script, new voices): stop, and stay inside it.
  useEffect(() => {
    stop();
    setTime((t) => Math.min(t, timeline.duration));
  }, [timeline, stop]);

  useEffect(() => {
    if (playing) return;
    paint(time);
    const activeClip = activeClipVideoAt(timeline, time, assets);
    if (!video && !activeClip) return;
    let live = true;
    const tasks: Promise<void>[] = [];
    if (video) tasks.push(seekVideo(video, videoTimeAt(project, video, time)));
    if (activeClip) tasks.push(seekVideo(activeClip.video, activeClip.localTime));
    void Promise.all(tasks).then(() => live && paint(time));
    return () => {
      live = false;
    };
  }, [paint, time, playing, redraw, W, H, video, project, timeline, assets]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const audio = audioRef.current;
      const t = startRef.current.from + (audio ? audio.currentTime - startRef.current.clock : 0);
      if (t >= timeline.duration) {
        if (loop) {
          start(0);
          return;
        }
        setTime(timeline.duration);
        stop();
        return;
      }
      if (video && !video.seeking) {
        const want = videoTimeAt(project, video, t);
        if (Math.abs(video.currentTime - want) > 0.3) video.currentTime = want;
      }
      const activeClip = activeClipVideoAt(timeline, t, assets);
      if (assets?.clipVideos) {
        for (const [id, cv] of Object.entries(assets.clipVideos)) {
          if (activeClip && activeClip.clip.id === id) {
            if (cv.paused) void cv.play().catch(() => {});
            if (!cv.seeking && Math.abs(cv.currentTime - activeClip.localTime) > 0.3) {
              cv.currentTime = activeClip.localTime;
            }
          } else if (!cv.paused) {
            cv.pause();
          }
        }
      }
      // Free browser voice sync when Gemini voices aren't recorded yet, matching language + male/female gender.
      if (timeline.silent && freeVoice && typeof window !== "undefined" && "speechSynthesis" in window) {
        const idx = timeline.spans.findIndex((s) => !s.clip && t >= s.start && t <= s.end);
        if (idx >= 0 && spokenSpanRef.current !== idx) {
          spokenSpanRef.current = idx;
          const span = timeline.spans[idx];
          const gender = speakerGender(span.line.speaker, project.cast);
          const sIdx = Math.max(0, project.cast.findIndex((c) => c.name === span.line.speaker));
          speakFreeLine(span.line.text, span.line.caption, project.language, gender, sIdx);
        }
      }
      paint(t);
      setTime(t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, paint, timeline, stop, start, loop, video, project, assets, freeVoice]);

  useEffect(
    () => () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
      void audioRef.current?.close();
    },
    [],
  );

  /** Opens the sound while the visitor is clicking, so sound started later (after recording) is allowed to play. */
  const prime = useCallback(() => {
    const audio = (audioRef.current ??= new AudioContext());
    void audio.resume();
  }, []);

  return { canvasRef, width: Math.round(W * K), height: Math.round(H * K), playing, time, play, playFrom: start, prime, stop, toggle, seek };
}
