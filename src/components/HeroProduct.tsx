"use client";

import { ArrowRight, Pause, Volume2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { speakFreeLine, speakerGender } from "@/components/usePlayer";
import { buildTimeline } from "@/engine/audio";
import { characterById } from "@/engine/characters";
import { drawFrame, frameSize } from "@/engine/renderer";
import { LANGUAGES, defaultProject, parseScript } from "@/engine/script";
import { MIX_RATE, type LanguageId } from "@/engine/types";
import { cachedVoices, type LineVoice } from "@/engine/voice";

const SHOWN: Array<{ id: LanguageId; label: string }> = [
  { id: "english", label: "English" },
  { id: "tamil", label: "Tamil · தமிழ்" },
  { id: "tanglish", label: "Tamil · Tanglish" },
  { id: "telugu", label: "Telugu · తెలుగు" },
  { id: "hindi", label: "Hindi · हिन्दी" },
  { id: "hinglish", label: "Hindi · Hinglish" },
];
const COLORS = ["#FF8A5B", "#5BB8A6", "#F2C14E", "#8FA8F0"];
const clock = (s: number) => `0:${String(Math.floor(s)).padStart(2, "0")}`;

interface DemoManifest {
  languages?: LanguageId[];
}

interface DemoSliceMeta {
  rate: number;
  slices: Array<{ offset: number; length: number }>;
}

function wavBytesToInt16(buf: ArrayBuffer): Int16Array {
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  let from = 44;
  let end = bytes.length;
  if (bytes.length > 44 && tag(0) === "RIFF") {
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
  const out = new Int16Array(Math.floor((end - from) / 2));
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(from + i * 2, true);
  return out;
}

async function fetchDemoVoices(lang: LanguageId): Promise<LineVoice[] | null> {
  try {
    const [metaRes, wavRes] = await Promise.all([
      fetch(`/demos/${lang}.json`),
      fetch(`/demos/${lang}.wav`),
    ]);
    if (!metaRes.ok || !wavRes.ok) return null;
    const meta = (await metaRes.json()) as DemoSliceMeta;
    const pcm = wavBytesToInt16(await wavRes.arrayBuffer());
    return meta.slices.map((s) => {
      const slice = new Float32Array(s.length);
      for (let i = 0; i < s.length; i++) slice[i] = (pcm[s.offset + i] ?? 0) / 32768;
      return { samples: slice, rate: meta.rate || 24000 };
    });
  } catch {
    return null;
  }
}

/**
 * Interactive preview on the home page: script + voice toggle on the left, animated cartoon stage in the center,
 * cast, video details & Open in editor on the right. Once voice is enabled, switching language tabs automatically
 * keeps playing that language's pre-generated Gemini AI voice from 0:00.
 */
export function HeroProduct() {
  const [language, setLanguage] = useState<LanguageId>("english");
  const [t, setT] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [voicesByLang, setVoicesByLang] = useState<Partial<Record<LanguageId, LineVoice[]>>>({});

  const ref = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const audioStartRef = useRef<{ clock: number; startedAt: number } | null>(null);
  const spokenSpanRef = useRef(-1);

  const { W, H } = frameSize("9:16");
  const K = 0.5;

  // Preload all available /demos/*.wav voice packs once so tab switching plays instantaneously.
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const res = await fetch("/demos/manifest.json");
        const data = res.ok ? ((await res.json()) as DemoManifest) : null;
        const langs = Array.isArray(data?.languages) ? data.languages : [];
        const entries = await Promise.all(
          langs.map(async (lang) => [lang, await fetchDemoVoices(lang)] as const),
        );
        if (!live) return;
        const loaded: Partial<Record<LanguageId, LineVoice[]>> = {};
        for (const [lang, v] of entries) {
          if (v) loaded[lang] = v;
        }
        if (Object.keys(loaded).length) {
          setVoicesByLang((prev) => ({ ...loaded, ...prev }));
        }
      } catch {
        // Ignore network errors
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const baseProject = useMemo(
    () => ({ ...defaultProject(language), title: "", camera: "dynamic" as const, music: "none" as const }),
    [language],
  );
  const lines = useMemo(() => parseScript(baseProject.script).lines, [baseProject.script]);
  const activeVoices = voicesByLang[language] ?? null;

  const timeline = useMemo(
    () => buildTimeline(lines, baseProject, activeVoices),
    [lines, baseProject, activeVoices],
  );

  // Fallback check in IndexedDB if a language wasn't in manifest.json
  useEffect(() => {
    let live = true;
    if (voicesByLang[language]) return;
    void cachedVoices(lines, baseProject.cast).then((found) => {
      if (live && found) {
        setVoicesByLang((prev) => ({ ...prev, [language]: found }));
      }
    });
    return () => {
      live = false;
    };
  }, [language, lines, baseProject.cast, voicesByLang]);

  const silenceOnly = useCallback(() => {
    try {
      sourceRef.current?.stop();
    } catch {
      // already stopped
    }
    sourceRef.current = null;
    audioStartRef.current = null;
    spokenSpanRef.current = -1;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const startPlayback = useCallback(
    (tl = timeline) => {
      silenceOnly();
      const ctx = (audioRef.current ??= new AudioContext());
      const startTrack = () => {
        if (tl.audio) {
          const buffer = ctx.createBuffer(1, tl.audio.length, MIX_RATE);
          buffer.getChannelData(0).set(tl.audio);
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.connect(ctx.destination);
          src.start(0, 0);
          sourceRef.current = src;
        }
        audioStartRef.current = { clock: ctx.currentTime, startedAt: performance.now() };
      };
      audioStartRef.current = { clock: ctx.currentTime, startedAt: performance.now() };
      if (ctx.state === "suspended") {
        void ctx.resume().then(startTrack);
      } else {
        startTrack();
      }
    },
    [silenceOnly, timeline],
  );

  const toggleVoice = () => {
    if (voiceEnabled) {
      silenceOnly();
      setVoiceEnabled(false);
    } else {
      setVoiceEnabled(true);
      startPlayback(timeline);
    }
  };

  // When voice is ON and user switches language (or timeline audio loads), start playing the new language immediately!
  useEffect(() => {
    if (!voiceEnabled) {
      silenceOnly();
      return;
    }
    startPlayback(timeline);
  }, [voiceEnabled, language, timeline, startPlayback, silenceOnly]);

  useEffect(() => () => {
    silenceOnly();
    void audioRef.current?.close();
  }, [silenceOnly]);

  // Animation loop: loops smoothly when muted OR loops with synced voice playback when voiceEnabled=true.
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d", { alpha: false });
    if (!canvas || !ctx) return;
    const paint = (at: number) => {
      ctx.setTransform(K, 0, 0, K, 0, 0);
      drawFrame(ctx, baseProject, timeline, at);
    };
    if (!voiceEnabled && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      paint(1.4);
      setT(1.4);
      void document.fonts.ready.then(() => paint(1.4));
      return;
    }

    let raf = 0;
    let visible = true;
    let frame = 0;
    const began = performance.now();

    const tick = () => {
      let at: number;
      if (voiceEnabled && audioStartRef.current) {
        const audio = audioRef.current;
        const elapsed = audio ? audio.currentTime - audioStartRef.current.clock : (performance.now() - audioStartRef.current.startedAt) / 1000;
        if (elapsed >= timeline.duration) {
          startPlayback(timeline);
          at = 0;
        } else {
          at = Math.max(0, elapsed);
        }

        if (timeline.silent && typeof window !== "undefined" && "speechSynthesis" in window) {
          const idx = timeline.spans.findIndex((s) => !s.clip && at >= s.start && at <= s.end);
          if (idx >= 0 && spokenSpanRef.current !== idx) {
            spokenSpanRef.current = idx;
            const span = timeline.spans[idx];
            const gender = speakerGender(span.line.speaker, baseProject.cast);
            const sIdx = Math.max(0, baseProject.cast.findIndex((c) => c.name === span.line.speaker));
            speakFreeLine(span.line.text, span.line.caption, language, gender, sIdx);
          }
        }
      } else {
        at = ((performance.now() - began) / 1000) % timeline.duration;
      }

      if (visible || voiceEnabled) {
        paint(at);
        if (frame++ % 3 === 0 || voiceEnabled) setT(at);
      }
      raf = requestAnimationFrame(tick);
    };

    const watch = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting));
    watch.observe(canvas);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      watch.disconnect();
    };
  }, [baseProject, timeline, voiceEnabled, language, startPlayback]);

  const color = (name: string) => COLORS[Math.max(0, baseProject.cast.findIndex((c) => c.name === name)) % COLORS.length];
  const speaking = timeline.spans.findIndex((s) => t >= s.start - 0.2 && t <= s.end + 0.15);
  const langName = LANGUAGES.find((l) => l.id === language)?.name ?? language;

  return (
    <div className="pf">
      <div className="pf-bar">
        <span className="pf-dots" aria-hidden="true"><i /><i /><i /></span>
        <div className="pf-tabs" role="group" aria-label="Sample language">
          {SHOWN.map((item) => (
            <button key={item.id} type="button" aria-pressed={language === item.id} onClick={() => setLanguage(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
        <span className="pf-url">videomaker.codelove.in/editor</span>
      </div>

      <div className="pf-body">
        <div className="pf-script" aria-label="The script">
          <p className="pf-head">Script · {langName}</p>
          <div className="pf-script-list">
            {lines.map((l, i) => (
              <div key={i} className="pf-line" data-on={i === speaking}>
                <span style={{ background: color(l.speaker) }}>{l.speaker}</span>
                <p>{l.caption}</p>
              </div>
            ))}
          </div>
          <div className="pf-voice-foot">
            <button
              type="button"
              className={`btn ${voiceEnabled ? "btn-primary" : "btn-accent"}`}
              style={{ width: "100%" }}
              onClick={toggleVoice}
            >
              {voiceEnabled ? <><Pause size={14} /> Mute preview</> : <><Volume2 size={14} /> Watch with voice</>}
            </button>
          </div>
        </div>

        <div className="pf-stage">
          <canvas
            ref={ref}
            width={W * K}
            height={H * K}
            onClick={toggleVoice}
            style={{ cursor: "pointer" }}
            role="img"
            aria-label="Cartoon preview with synced voice and captions. Click to play or mute."
          />
          <div className="pf-voice-mobile">
            <button
              type="button"
              className={`btn btn-sm ${voiceEnabled ? "btn-primary" : "btn-accent"}`}
              onClick={toggleVoice}
            >
              {voiceEnabled ? <><Pause size={13} /> Mute preview</> : <><Volume2 size={13} /> Watch with voice</>}
            </button>
          </div>
        </div>

        <div className="pf-side">
          <p className="pf-head">Cast</p>
          {baseProject.cast.map((m) => (
            <div key={m.name} className="pf-cast">
              <Avatar id={m.characterId} size={36} />
              <span>
                <b>{m.name}</b>
                <small>{characterById(m.characterId).name} · voice {m.voice}</small>
              </span>
            </div>
          ))}

          <p className="pf-head" style={{ marginTop: 12 }}>Video</p>
          <dl className="pf-props">
            <div><dt>Format</dt><dd>9:16 Shorts</dd></div>
            <div><dt>Captions</dt><dd>{language === "tanglish" || language === "hinglish" ? "English letters" : `${langName} script`}</dd></div>
            <div><dt>Camera</dt><dd>Follow speaker</dd></div>
          </dl>
          <Link href={`/editor/?lang=${language}`} className="pf-export" style={{ textDecoration: "none", padding: "0 12px" }}>
            Open in editor <ArrowRight size={14} />
          </Link>
        </div>
      </div>

      <div className="pf-timeline" aria-hidden="true">
        <span className="pf-time">{clock(t)}</span>
        <div className="pf-track">
          {timeline.spans.map((s, i) => (
            <i key={i} style={{ left: `${(s.start / timeline.duration) * 100}%`, width: `${((s.end - s.start) / timeline.duration) * 100}%`, background: color(s.line.speaker), opacity: i === speaking ? 1 : 0.55 }} />
          ))}
          <b style={{ left: `${(t / timeline.duration) * 100}%` }} />
        </div>
        <span className="pf-time">{clock(timeline.duration)}</span>
      </div>
    </div>
  );
}
