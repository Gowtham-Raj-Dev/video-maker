"use client";

import {
  ArrowDown, ArrowLeft, ArrowUp, AudioLines, Captions, Check, ChevronRight, Clapperboard, Copy, CopyPlus, Download, ExternalLink, Eye, FileText, Film, FolderOpen, Image as ImageIcon, ImagePlus, KeyRound, LayoutTemplate, Loader2, Maximize2, Mic, Music, PanelLeftClose, PanelLeftOpen, Pause, Pencil, Play, Plus, Redo2, RefreshCw, Repeat, Save, Search, SkipBack, SkipForward, Sparkles, Square, Trash2, Type, Undo2, Upload, Users, Video, Volume2, X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Avatar } from "@/components/Avatar";
import { FeatureVote } from "@/components/FeatureVote";
import { Logo } from "@/components/Logo";
import { Select, type Option } from "@/components/Select";
import { ThemeToggle } from "@/components/ThemeToggle";
import { CanvaTimeline, type AddClipAction } from "@/components/Timeline";
import { speakFreeLine, speakerGender, usePlayer } from "@/components/usePlayer";
import { buildTimeline } from "@/engine/audio";
import { BACKGROUNDS } from "@/engine/backgrounds";
import { CHARACTERS, STYLES, VOICES, aboutCharacter, characterById } from "@/engine/characters";
import { fetchDemoVoices } from "@/engine/demos";
import { canEncodeMp4, exportMp4, exportRecording, toSrt, type Quality } from "@/engine/export";
import { checkKey, fixScriptLanguage, keyReport, onPoolChange, scriptPrompt, speak, splitKeys, withPool, writeMeta, writeScript, type ScriptAsk, type VideoMeta } from "@/engine/gemini";
import { decodeMono, loadVideo } from "@/engine/media";
import {
  ARMS, LANGUAGES, MOODS, SAMPLES, SPOKEN_LANGUAGES, TRANSITIONS, cleanPastedScript, defaultProject, deleteLine, duplicateLine, isStarterScript, joinLanguageId, languageProblems, moveLine, parseScript, splitDialogueLine, splitLanguageId, syncCast, templatesForLanguage, updateLine,
  type LinePatch, type ScriptChoice, type VideoTemplate,
} from "@/engine/script";
import {
  clearVoices, createNewProjectRecord, deleteProjectRecord, getActiveProjectId, getClipMedia, getExportedVideo, getMedia, loadKeys, loadProjectsList, putClipMedia, putExportedVideo, putMedia, saveKeys, setActiveProjectId, upsertProjectRecord,
  type SavedVideoProject,
} from "@/engine/store";
import {
  MIX_RATE, type Arm, type Assets, type CameraStyle, type CastMember, type Format, type LanguageId, type MediaClip, type Mood, type MusicId, type Project, type SubtitlePosition, type SubtitleStyle, type Timeline, type TransitionType, type VideoFilter, type VideoMode,
} from "@/engine/types";
import { cachedVoices, recordVoices, type LineVoice } from "@/engine/voice";
import { SITE } from "@/lib/site";
import { EditorAds } from "@/components/EditorAds";
import { UTUBEFLOW_URL, isEmbeddedInUTubeFlow, linkToUTubeFlowParent, sendToUTubeFlow, sendToUTubeFlowParent } from "@/lib/utubeflow";

type Tab = "projects" | "templates" | "script" | "cast" | "scene" | "captions" | "audio" | "key" | "export" | "line";
type Status = { phase: "idle" } | { phase: "voice" | "video" | "writing"; note: string; share: number };

const TABS: Array<{ id: Tab; name: string; title: string; desc: string; icon: ReactNode }> = [
  { id: "projects", name: "Videos", title: "My Videos", desc: "Every video you created is saved in local storage. Open, play, or make a new one.", icon: <Film size={19} /> },
  { id: "templates", name: "Design", title: "Templates & AI", desc: "Start fast with a ready-made layout or generate with AI.", icon: <LayoutTemplate size={19} /> },
  { id: "script", name: "Script", title: "Script", desc: "Write lines or add clips. Every line becomes a clip on the timeline.", icon: <FileText size={19} /> },
  { id: "cast", name: "Cast", title: "Cast & Voices", desc: "Characters, camera eye-contact, and AI voices.", icon: <Users size={19} /> },
  { id: "scene", name: "Elements", title: "Scene & Elements", desc: "Aspect ratio, background, camera, filters, and badges.", icon: <Clapperboard size={19} /> },
  { id: "captions", name: "Text", title: "Text & Captions", desc: "Subtitle animation style, position, size, and colours.", icon: <Captions size={19} /> },
  { id: "audio", name: "Audio", title: "Audio & Music", desc: "Background music, sound effects, ducking, and voice mode.", icon: <Music size={19} /> },
  { id: "key", name: "API Key", title: "Gemini API Key", desc: "Free Google AI key for voice generation. Stored only in this browser.", icon: <KeyRound size={19} /> },
  { id: "export", name: "Export", title: "Export MP4", desc: "Render HD/4K MP4, download subtitles, or send to YouTube.", icon: <Download size={19} /> },
];

const LANGUAGE_VOICE: Record<LanguageId, string> = {
  tamil: "Tamil voice · Tamil subtitles",
  tanglish: "Tamil voice · English-letter subtitles",
  english: "English voice · English subtitles",
  hindi: "Hindi voice · Hindi subtitles",
  hinglish: "Hindi voice · English-letter subtitles",
  telugu: "Telugu voice · Telugu subtitles",
};
const LINE_TAB = { id: "line" as const, name: "Clip", title: "Edit clip", desc: "Customize this clip, timing, scene, and transition.", icon: <Pencil size={19} /> };
const MOOD_NAMES: Record<Mood, string> = { normal: "Normal", happy: "Happy", sad: "Sad", shocked: "Shocked", angry: "Angry", proud: "Proud", deadpan: "Deadpan", sleep: "Sleepy" };
const ARM_NAMES: Record<Arm, string> = { down: "Relaxed", hold: "Speaking hand", point: "Pointing", up: "Wave / Excited", clasp: "Clasped", facepalm: "Facepalm" };
const TX_NAMES: Record<TransitionType, string> = { cut: "Cut (none)", fade: "Fade in", slide: "Slide in", zoom: "Zoom in" };
const FILTERS: Array<{ id: VideoFilter; name: string }> = [
  { id: "none", name: "Natural" },
  { id: "warm", name: "Warm" },
  { id: "cool", name: "Cool" },
  { id: "vivid", name: "Vivid" },
  { id: "cinema", name: "Cinema" },
];
const BADGE_PRESETS = ["", "PART 1", "NEW", "SUBSCRIBE", "TIP", "WATCH TILL END"];
const CARD_COLORS = ["#18181b", "#312e81", "#7c2d12", "#064e3b", "#831843", "#1e3a8a"];
const FORMATS: Array<{ id: Format; name: string }> = [{ id: "9:16", name: "9:16 Shorts" }, { id: "16:9", name: "16:9 YouTube" }, { id: "1:1", name: "1:1 Post" }];
const FORMATS_SHORT: Array<{ id: Format; name: string }> = [{ id: "9:16", name: "9:16" }, { id: "16:9", name: "16:9" }, { id: "1:1", name: "1:1" }];
const PLAIN_COLORS: Array<[string, string]> = [["#111111", "Black"], ["#0f1b2d", "Navy"], ["#1d3a2a", "Forest"], ["#3b1f4a", "Plum"], ["#f6f4ef", "Paper"], ["#ffffff", "White"], ["#ffd84d", "Yellow"]];
const SUB_STYLES: Array<{ id: SubtitleStyle; name: string }> = [{ id: "pop", name: "Pop" }, { id: "karaoke", name: "Karaoke" }, { id: "box", name: "Box" }, { id: "clean", name: "Clean" }, { id: "off", name: "Off" }];
const SUB_POSITIONS: Array<{ id: SubtitlePosition; name: string }> = [{ id: "top", name: "Top" }, { id: "middle", name: "Middle" }, { id: "bottom", name: "Bottom" }];
const CAMERAS: Array<{ id: CameraStyle; name: string }> = [{ id: "still", name: "Still" }, { id: "calm", name: "Calm" }, { id: "dynamic", name: "Follow speaker" }];
const MUSIC: Array<Option<MusicId>> = [
  { value: "smooth", label: "Smooth", hint: "Soft piano, warm pads" },
  { value: "funny", label: "Funny tiptoe", hint: "Bouncy pizzicato" },
  { value: "chill", label: "Chill", hint: "Soft chords" },
  { value: "suspense", label: "Suspense", hint: "Low drone, ticking" },
  { value: "custom", label: "Your own track", hint: "Upload an audio file" },
  { value: "none", label: "No music" },
];
const QUALITIES: Array<Option<Quality>> = [
  { value: 720, label: "720p", hint: "Fastest, small file" },
  { value: 1080, label: "1080p Full HD", hint: "Best for Shorts & Reels" },
  { value: 1440, label: "1440p", hint: "Sharper on YouTube" },
  { value: 2160, label: "4K", hint: "Largest, slowest" },
];
const TONES: Array<Option<string>> = ["funny", "emotional", "motivational", "educational", "spooky-funny", "romantic comedy", "sarcastic"].map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }));
const HIGHLIGHTS = ["#FFD166", "#80ED99", "#5CC8FF", "#FF8FAB", "#FF6B6B", "#C9B6FF", "#FFFFFF"];
const SPEAKER_COLORS = ["#FF8A5B", "#5BB8A6", "#F2C14E", "#8FA8F0", "#E989B3", "#9CC56B", "#C59BE0", "#6FC2E0"];
const EMPTY_ASSETS: Assets = { bgImage: null, bgSize: [1, 1], music: null, bgVideo: null, videoAudio: null, clipVideos: {}, clipAudio: {}, clipImages: {} };
const KEEP_LIMIT = 300 * 1_048_576;

const OTHER_AIS: Array<{ name: string; url: (prompt: string) => string }> = [
  { name: "ChatGPT", url: (p) => `https://chatgpt.com/?q=${encodeURIComponent(p)}` },
  { name: "Claude", url: (p) => `https://claude.ai/new?q=${encodeURIComponent(p)}` },
  { name: "Gemini", url: () => "https://gemini.google.com/app" },
];

async function copyText(text: string): Promise<boolean> {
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

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const timeAgo = (ms: number) => {
  const sec = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  if (sec < 60) return "Just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
};

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div>
      <span className="lbl">{label}</span>
      {children}
      {hint && <p className="hint" style={{ marginTop: 6 }}>{hint}</p>}
    </div>
  );
}

function Seg<T extends string | number>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: Array<{ id: T; name: string }>; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {items.map((i) => (
        <button key={String(i.id)} type="button" aria-pressed={value === i.id} onClick={() => onChange(i.id)}>{i.name}</button>
      ))}
    </div>
  );
}

function Switch({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="switch">
      <span>{children}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** Voice-first language picker: chooses Tamil/English/Hindi/Telugu voice, then asks Tamil vs Tanglish (or Hindi vs Hinglish) subtitles explicitly. */
function LanguageScriptPicker({
  value,
  onChange,
  disabled,
  compact,
  label = "Voice language",
}: {
  value: LanguageId;
  onChange: (next: LanguageId) => void;
  disabled?: boolean;
  compact?: boolean;
  label?: string;
}) {
  const { spoken, subScript } = splitLanguageId(value);
  const meta = SPOKEN_LANGUAGES.find((l) => l.id === spoken) ?? SPOKEN_LANGUAGES[0];
  return (
    <div className="grid gap-2">
      <div>
        <span className="lbl">{label}</span>
        <div className="cv-lang-row" role="radiogroup" aria-label={label}>
          {SPOKEN_LANGUAGES.map((l) => (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={spoken === l.id}
              disabled={disabled}
              onClick={() => onChange(joinLanguageId(l.id, l.hasLatinSub && spoken === l.id ? subScript : "native"))}
            >
              <b>{l.name}</b>
              {!compact && <small>{l.native}</small>}
            </button>
          ))}
        </div>
      </div>
      {meta.hasLatinSub && (
        <div className="cv-sub-ask">
          <span className="lbl" style={{ marginBottom: 4 }}>
            How should the text subtitles appear?{" "}
            <small style={{ fontWeight: 400, color: "var(--subtle)" }}>(Voice speaks {meta.name} for both)</small>
          </span>
          <Seg<ScriptChoice>
            label="Subtitle text script"
            value={subScript}
            onChange={(sc) => !disabled && onChange(joinLanguageId(spoken, sc))}
            items={[
              { id: "native", name: meta.nativeSubLabel ?? meta.native },
              { id: "latin", name: meta.latinSubLabel ?? "English letters" },
            ]}
          />
        </div>
      )}
    </div>
  );
}

function captureThumbnail(canvas: HTMLCanvasElement | null): string | undefined {
  if (!canvas || !canvas.width || !canvas.height) return undefined;
  try {
    const w = 160;
    const h = Math.max(90, Math.round((canvas.height / canvas.width) * w));
    const thumb = document.createElement("canvas");
    thumb.width = w;
    thumb.height = h;
    const tctx = thumb.getContext("2d");
    if (!tctx) return undefined;
    tctx.drawImage(canvas, 0, 0, w, h);
    return thumb.toDataURL("image/jpeg", 0.65);
  } catch {
    return undefined;
  }
}

export function Editor() {
  const [projectsList, setProjectsList] = useState<SavedVideoProject[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [project, setProject] = useState<Project>(() => defaultProject());
  const [past, setPast] = useState<Project[]>([]);
  const [future, setFuture] = useState<Project[]>([]);
  const [embedded, setEmbedded] = useState(false);

  useEffect(() => {
    if (!isEmbeddedInUTubeFlow()) return;
    setEmbedded(true);
    document.documentElement.classList.add("vm-embed");
    const unlink = linkToUTubeFlowParent();
    return () => {
      unlink();
      document.documentElement.classList.remove("vm-embed");
    };
  }, []);

  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>("script");
  const [lastTab, setLastTab] = useState<Tab>("script");
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [projectSearch, setProjectSearch] = useState("");
  const [newDlg, setNewDlg] = useState<{
    open: boolean;
    title: string;
    format: Format;
    language: LanguageId;
    source: "template" | "gemini" | "paste";
    templateId: string;
    topic: string;
    tone: string;
    lines: number;
    people: number;
    draftScript: string;
    pasted: string;
    error: string;
    keyInput: string;
    keyMsg: { ok: boolean; text: string } | null;
    copied: boolean;
  }>({
    open: false,
    title: "",
    format: "9:16",
    language: "tanglish",
    source: "template",
    templateId: "solo-camera",
    topic: "",
    tone: "funny",
    lines: 6,
    people: 1,
    draftScript: "",
    pasted: "",
    error: "",
    keyInput: "",
    keyMsg: null,
    copied: false,
  });
  const [safeZones, setSafeZones] = useState(false);
  const [loopPlay, setLoopPlay] = useState(false);
  const [freeVoice, setFreeVoice] = useState(true);
  const [scriptView, setScriptView] = useState<"visual" | "raw">("visual");
  const [sampleLang, setSampleLang] = useState<LanguageId | null>(null);

  const [keysText, setKeysText] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [keyState, setKeyState] = useState<{ ok: boolean; text: string } | null>(null);
  const [newKey, setNewKey] = useState("");
  const [, setPoolTick] = useState(0);
  useEffect(() => onPoolChange(() => setPoolTick((n) => n + 1)), []);
  const [voiced, setVoiced] = useState<{ sig: string; voices: LineVoice[] } | null>(null);
  const [status, setStatus] = useState<Status>({ phase: "idle" });
  const [error, setError] = useState("");
  const [video, setVideo] = useState<{ url: string; blob: Blob; ext: string; sig: string; silent: boolean } | null>(null);
  const [quality, setQuality] = useState<Quality>(1080);
  const [fps, setFps] = useState(30);
  const [meta, setMeta] = useState<VideoMeta | null>(null);
  const [fonts, setFonts] = useState(0);
  const [ai, setAi] = useState({
    open: false, topic: "", tone: "funny", lines: 6, people: 2, via: "gemini" as "gemini" | "paste", pasted: "",
    pick: true, stage: "write" as "write" | "review", draft: "", draftTitle: "",
  });
  const [aiLive, setAiLive] = useState("");
  const [aiError, setAiError] = useState("");
  const [copied, setCopied] = useState(false);
  const [draftEdit, setDraftEdit] = useState(false);
  const [voiceKick, setVoiceKick] = useState(0);
  const aiTopicRef = useRef<HTMLTextAreaElement>(null);
  const [assets, setAssets] = useState<Assets>(EMPTY_ASSETS);
  const [assetNames, setAssetNames] = useState({ bg: "", music: "", video: "" });
  const [loadingMedia, setLoadingMedia] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [testing, setTesting] = useState("");
  const [draftOk, setDraftOk] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scriptRef = useRef<HTMLTextAreaElement>(null);
  const stageWrapRef = useRef<HTMLDivElement>(null);
  const bgFileRef = useRef<HTMLInputElement>(null);
  const musicFileRef = useRef<HTMLInputElement>(null);
  const videoFileRef = useRef<HTMLInputElement>(null);
  const clipVideoFileRef = useRef<HTMLInputElement>(null);
  const clipImageFileRef = useRef<HTMLInputElement>(null);
  const clipTargetIdRef = useRef<string>("");
  const projectFileRef = useRef<HTMLInputElement>(null);
  const sampleRef = useRef<AudioContext | null>(null);

  const releaseAssets = useCallback((cur: Assets) => {
    if (cur.bgVideo) {
      cur.bgVideo.pause();
      URL.revokeObjectURL(cur.bgVideo.src);
    }
    if (cur.clipVideos) {
      for (const v of Object.values(cur.clipVideos)) {
        v.pause();
        URL.revokeObjectURL(v.src);
      }
    }
  }, []);

  const restoreProjectMedia = useCallback(async (pid: string, proj: Project) => {
    setAssets((prev) => {
      releaseAssets(prev);
      return EMPTY_ASSETS;
    });
    setAssetNames({ bg: "", music: "", video: "" });

    const [pic, mus, vid] = await Promise.all([
      getMedia("picture", pid),
      getMedia("music", pid),
      getMedia("video", pid),
    ]);
    if (pic) {
      try {
        const img = await createImageBitmap(pic.blob);
        setAssets((a) => ({ ...a, bgImage: img, bgSize: [img.width, img.height] }));
        setAssetNames((n) => ({ ...n, bg: pic.name }));
      } catch { /* ignore */ }
    }
    if (mus) {
      const mono = await decodeMono(mus.blob);
      if (mono) {
        setAssets((a) => ({ ...a, music: mono }));
        setAssetNames((n) => ({ ...n, music: mus.name }));
      }
    }
    if (vid) {
      try {
        const [v, s] = await Promise.all([loadVideo(vid.blob), decodeMono(vid.blob)]);
        setAssets((a) => ({ ...a, bgVideo: v, videoAudio: s }));
        setAssetNames((n) => ({ ...n, video: vid.name }));
      } catch { /* ignore */ }
    }

    // Restore uploaded video clips & card images used in `proj.clips`
    const clipEntries = Object.values(proj.clips ?? {});
    for (const c of clipEntries) {
      const saved = await getClipMedia(c.id);
      if (!saved) continue;
      if (c.kind === "video") {
        try {
          const [cv, ca] = await Promise.all([loadVideo(saved.blob), decodeMono(saved.blob)]);
          setAssets((a) => ({
            ...a,
            clipVideos: { ...(a.clipVideos ?? {}), [c.id]: cv },
            clipAudio: { ...(a.clipAudio ?? {}), [c.id]: ca },
          }));
        } catch { /* ignore */ }
      } else if (c.kind === "card" && c.hasImage) {
        try {
          const img = await createImageBitmap(saved.blob);
          setAssets((a) => ({
            ...a,
            clipImages: { ...(a.clipImages ?? {}), [c.id]: { img, size: [img.width, img.height] } },
          }));
        } catch { /* ignore */ }
      }
    }

    const savedExp = await getExportedVideo(pid);
    if (savedExp) {
      setVideo((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return { url: URL.createObjectURL(savedExp.blob), blob: savedExp.blob, ext: savedExp.ext, sig: JSON.stringify(proj), silent: false };
      });
    } else {
      setVideo((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return null;
      });
    }
  }, [releaseAssets]);

  // Initial load from localStorage (respecting ?lang= from Home language preview if still on a starter script).
  useEffect(() => {
    const list = loadProjectsList();
    const curId = getActiveProjectId();
    const active = list.find((p) => p.id === curId) ?? list[0];
    const urlLang = new URLSearchParams(window.location.search).get("lang") as LanguageId | null;
    let initialProj = active.project;
    if (urlLang && urlLang in SAMPLES && active.project.language !== urlLang && isStarterScript(active.project.script)) {
      const sample = SAMPLES[urlLang];
      initialProj = {
        ...active.project,
        language: urlLang,
        title: sample.title,
        script: sample.script,
        cast: syncCast(parseScript(sample.script).lines, []),
      };
    }
    setActiveProjectId(active.id);
    setProjectsList(list);
    setActiveId(active.id);
    setProject(initialProj);
    setKeysText(loadKeys());
    setLoaded(true);
    void restoreProjectMedia(active.id, initialProj);
  }, [restoreProjectMedia]);

  useEffect(() => {
    const faces: Array<[string, string]> = [["Baloo 2", "Aa"], ["Baloo 2", "अ"], ["Baloo Thambi 2", "அ"], ["Baloo Tammudu 2", "అ"]];
    for (const [family, text] of faces) void document.fonts.load(`800 40px "${family}"`, text).then(() => setFonts((n) => n + 1)).catch(() => { });
  }, []);

  const parsed = useMemo(() => parseScript(project.script), [project.script]);
  const dialogueLines = useMemo(() => parsed.lines.filter((l) => !l.clipId), [parsed.lines]);
  const sig = useMemo(() => JSON.stringify([dialogueLines.map((l) => [l.speaker, l.text]), project.cast.map((c) => [c.name, c.voice])]), [dialogueLines, project.cast]);
  const voices = voiced?.sig === sig ? voiced.voices : null;

  // Automatically load cached AI voices OR pre-generated /demos/<lang>.wav whenever a sample script is active without recorded voices yet.
  useEffect(() => {
    if (!loaded || voices || !dialogueLines.length) return;
    let live = true;
    void (async () => {
      const cached = await cachedVoices(dialogueLines, project.cast);
      if (live && cached) {
        setVoiced({ sig, voices: cached });
        return;
      }
      const norm = (s: string) => s.replace(/\r\n/g, "\n").trim();
      if (norm(project.script) === norm(SAMPLES[project.language].script)) {
        const demo = await fetchDemoVoices(project.language);
        if (live && demo && demo.length === dialogueLines.length) {
          setVoiced({ sig, voices: demo });
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [loaded, voices, sig, dialogueLines, project.cast, project.script, project.language]);
  const timeline = useMemo(
    () => buildTimeline(parsed.lines, project, voices, assets.music, assets.videoAudio, assets.clipAudio ?? null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [parsed, voices, project.music, project.musicVolume, project.sfx, project.punch, project.lineGap, project.musicStart, project.duck, project.background, project.videoVolume, project.videoStart, project.clips, assets.music, assets.videoAudio, assets.clipAudio],
  );
  const projectSig = useMemo(() => JSON.stringify(project), [project]);
  const player = usePlayer(project, timeline, assets, fonts, loopPlay, freeVoice);

  // Auto-save active project + thumbnail into localStorage whenever it changes.
  useEffect(() => {
    if (!loaded || !activeId) return;
    const timer = window.setTimeout(() => {
      const thumb = captureThumbnail(player.canvasRef.current);
      const existing = projectsList.find((p) => p.id === activeId);
      const changed = !existing || JSON.stringify(existing.project) !== projectSig;
      if (!changed && existing?.thumbnail) return;
      const nextList = upsertProjectRecord({
        id: activeId,
        title: project.title || "Untitled video",
        createdAt: existing?.createdAt ?? Date.now(),
        updatedAt: changed ? Date.now() : (existing?.updatedAt ?? Date.now()),
        duration: timeline.duration,
        thumbnail: thumb ?? existing?.thumbnail,
        lastExport: existing?.lastExport,
        project,
      });
      setProjectsList(nextList);
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, loaded, activeId, timeline.duration, fonts]);

  const busy = status.phase !== "idle";
  const keys = splitKeys(keysText);
  const language = LANGUAGES.find((l) => l.id === project.language)!;
  const speakerColor = (name: string) => SPEAKER_COLORS[Math.max(0, project.cast.findIndex((c) => c.name === name)) % SPEAKER_COLORS.length];

  const commitProject = useCallback((updater: (prev: Project) => Project) => {
    setProject((prev) => {
      const next = updater(prev);
      if (next === prev) return prev;
      setPast((p) => [...p.slice(-24), prev]);
      setFuture([]);
      return next;
    });
  }, []);

  const undo = useCallback(() => {
    setPast((p) => {
      if (!p.length) return p;
      const previous = p[p.length - 1];
      setFuture((f) => [project, ...f.slice(0, 24)]);
      setProject(previous);
      return p.slice(0, -1);
    });
  }, [project]);

  const redo = useCallback(() => {
    setFuture((f) => {
      if (!f.length) return f;
      const next = f[0];
      setPast((p) => [...p.slice(-24), project]);
      setProject(next);
      return f.slice(1);
    });
  }, [project]);

  const set = <K extends keyof Project>(key: K, value: Project[K]) => commitProject((p) => ({ ...p, [key]: value }));
  const setScript = (script: string) => commitProject((p) => ({ ...p, script, cast: syncCast(parseScript(script).lines, p.cast) }));
  const setMember = (name: string, patch: Partial<CastMember>) => set("cast", project.cast.map((c) => (c.name === name ? { ...c, ...patch } : c)));
  const updateClip = (clipId: string, patch: Partial<MediaClip>) =>
    commitProject((p) => ({
      ...p,
      clips: {
        ...(p.clips ?? {}),
        [clipId]: { ...(p.clips?.[clipId] ?? { id: clipId, kind: "card", name: "Clip", duration: 3 }), ...patch },
      },
    }));

  const characters = project.mode !== "captions";
  const setMode = (mode: VideoMode) =>
    commitProject((p) => {
      if ((p.mode ?? "characters") === mode) return p;
      return mode === "captions"
        ? { ...p, mode, background: "plain", subtitlePosition: "middle", music: p.music === "funny" ? "smooth" : p.music }
        : { ...p, mode, background: p.background === "plain" ? "room" : p.background, subtitlePosition: "top", music: p.music === "smooth" ? "funny" : p.music };
    });

  const currentIndex = timeline.spans.reduce((found, s, i) => (player.time >= s.start - 0.2 ? i : found), -1);
  const currentSpan = currentIndex >= 0 ? timeline.spans[currentIndex] : null;
  const jump = (dir: 1 | -1) => {
    const spans = timeline.spans;
    if (!spans.length) return;
    const target = dir > 0 ? spans.find((s) => s.start > player.time + 0.05) : [...spans].reverse().find((s) => s.start < player.time - 0.4);
    player.seek(target ? target.start + 0.02 : dir > 0 ? timeline.duration : 0);
  };

  // Keyboard shortcuts: Space play/pause, Ctrl+Z undo, Ctrl+Y / Ctrl+Shift+Z redo.
  const toggleRef = useRef(() => { });
  toggleRef.current = () => (player.playing ? player.stop() : player.play());
  const undoRef = useRef(undo);
  const redoRef = useRef(redo);
  undoRef.current = undo;
  redoRef.current = redo;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = Boolean(el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.closest("[role=listbox],[role=dialog]")));
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "z" && !typing) {
        e.preventDefault();
        if (e.shiftKey) redoRef.current();
        else undoRef.current();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "y" && !typing) {
        e.preventDefault();
        redoRef.current();
        return;
      }
      if (e.code !== "Space" || e.repeat) return;
      if (typing || el?.tagName === "BUTTON") return;
      e.preventDefault();
      toggleRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const closeAiRef = useRef(() => { });
  useEffect(() => {
    if (!ai.open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAiRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ai.open]);

  const needKey = () => {
    setError("Add your free Gemini API key first — it is what gives the characters their voices.");
    setTab("key");
    setDrawerOpen(true);
  };

  async function makeVoices(fresh: boolean, signal: AbortSignal): Promise<LineVoice[]> {
    if (!dialogueLines.length) return [];
    if (voices && !fresh) return voices;
    setStatus({ phase: "voice", note: "Recording voices…", share: 0 });
    const recorded = await recordVoices(dialogueLines, project.cast, keys, project.voiceMode === "line", fresh, (p) => setStatus({ phase: "voice", note: p.note || "Recording voices…", share: p.done / Math.max(1, p.total) }), signal);
    setVoiced({ sig, voices: recorded });
    return recorded;
  }

  async function run(job: (signal: AbortSignal) => Promise<void>) {
    setError("");
    player.stop();
    const abort = new AbortController();
    abortRef.current = abort;
    try {
      await job(abort.signal);
    } catch (e) {
      if (!isAbort(e)) setError(messageOf(e));
    } finally {
      setStatus({ phase: "idle" });
      abortRef.current = null;
    }
  }

  const autoPlayRef = useRef(false);
  useEffect(() => {
    if (autoPlayRef.current && !timeline.silent) {
      autoPlayRef.current = false;
      player.playFrom(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeline]);

  const generateVoice = (fresh = false, thenPlay = true) => {
    if (!dialogueLines.length) {
      if (timeline.spans.length) return player.play();
      return setError("Write at least one line in the script or add a clip on the timeline.");
    }
    if (!keys.length) return needKey();
    player.prime();
    if (voices && !fresh) {
      if (thenPlay) player.playFrom(0);
      return;
    }
    void run(async (signal) => {
      await makeVoices(fresh, signal);
      autoPlayRef.current = thenPlay;
    });
  };

  const playOrVoice = () => {
    if (player.playing) return player.stop();
    if (!parsed.lines.length || busy) return;
    player.play();
  };

  async function renderVideo(full: Timeline, signal: AbortSignal) {
    setStatus({ phase: "video", note: "Drawing the video…", share: 0 });
    const onProgress = (share: number) => setStatus({ phase: "video", note: share < 0.95 ? "Drawing the video…" : "Finishing the file…", share });
    const options = { quality, fps, assets };
    let out;
    if (canEncodeMp4()) {
      try {
        out = await exportMp4(project, full, options, onProgress, signal);
      } catch (e) {
        if (isAbort(e)) throw e;
        setStatus({ phase: "video", note: "Fast export isn't available here — recording as it plays…", share: 0 });
        out = await exportRecording(project, full, options, onProgress, signal);
      }
    } else {
      setStatus({ phase: "video", note: "Recording the video as it plays (this browser has no fast export)…", share: 0 });
      out = await exportRecording(project, full, options, onProgress, signal);
    }

    setVideo((old) => {
      if (old) URL.revokeObjectURL(old.url);
      return { url: URL.createObjectURL(out.blob), blob: out.blob, ext: out.ext, sig: projectSig, silent: full.silent };
    });

    // Save the rendered MP4 to IndexedDB and record the export in localStorage!
    if (activeId) {
      const exportedAt = Date.now();
      await putExportedVideo(activeId, { blob: out.blob, ext: out.ext, exportedAt });
      const existing = projectsList.find((p) => p.id === activeId);
      const thumb = captureThumbnail(player.canvasRef.current);
      const nextList = upsertProjectRecord({
        id: activeId,
        title: project.title || "Untitled video",
        createdAt: existing?.createdAt ?? exportedAt,
        updatedAt: exportedAt,
        duration: full.duration,
        thumbnail: thumb ?? existing?.thumbnail,
        lastExport: { exportedAt, ext: out.ext, size: out.blob.size, quality, fps, silent: full.silent },
        project,
      });
      setProjectsList(nextList);
    }
  }

  const exportVideo = (silent: boolean) => {
    if (!timeline.spans.length) return setError("Add at least one line or clip first.");
    const shouldSkipVoice = silent || (dialogueLines.length > 0 && !voices && !keys.length);
    setTab("export");
    setDrawerOpen(true);
    void run(async (signal) => {
      const full = shouldSkipVoice
        ? buildTimeline(parsed.lines, project, null, assets.music, assets.videoAudio, assets.clipAudio ?? null)
        : buildTimeline(parsed.lines, project, await makeVoices(false, signal), assets.music, assets.videoAudio, assets.clipAudio ?? null);
      await renderVideo(full, signal);
    });
  };

  // ─── Multi-project & New Video management (all stored in localStorage) ────
  const switchProject = async (id: string) => {
    const target = projectsList.find((p) => p.id === id);
    if (!target) return;
    player.stop();
    setActiveProjectId(id);
    setActiveId(id);
    setProject(target.project);
    setPast([]);
    setFuture([]);
    setSelected(null);
    setVoiced(null);
    setDraftOk(false);
    setMeta(null);
    await restoreProjectMedia(id, target.project);
  };

  const openNewVideoDialog = () => {
    setNewDlg({
      open: true,
      title: "",
      format: project.format,
      language: project.language,
      source: "template",
      templateId: "solo-camera",
      topic: "",
      tone: "funny",
      lines: 6,
      people: 1,
      draftScript: "",
      pasted: "",
      error: "",
      keyInput: "",
      keyMsg: null,
      copied: false,
    });
  };

  const newDlgAsk = (): ScriptAsk => {
    const library = CHARACTERS.filter((c, i) => CHARACTERS.findIndex((x) => x.name === c.name) === i);
    return {
      topic: newDlg.topic.trim() || "a funny everyday moment at home",
      language: newDlg.language,
      tone: newDlg.tone,
      lines: newDlg.lines,
      people: newDlg.people,
      cast: library.map((c) => ({ name: c.name, about: aboutCharacter(c) })),
      pick: true,
      backgrounds: BACKGROUNDS.slice(0, 12).map((b) => b.id),
    };
  };

  const saveNewDlgKey = async () => {
    const fresh = splitKeys(newDlg.keyInput).filter((k) => !keys.includes(k));
    const list = fresh.length ? [...keys, ...fresh] : keys;
    if (fresh.length) {
      setKeyList(list);
    }
    if (!list.length) {
      return setNewDlg((d) => ({ ...d, keyMsg: { ok: false, text: "Paste a valid Gemini API key first." } }));
    }
    setNewDlg((d) => ({ ...d, keyMsg: { ok: true, text: "Checking key…" } }));
    const results = await Promise.all(list.map((k) => checkKey(k).then(() => true, () => false)));
    const good = results.filter(Boolean).length;
    setNewDlg((d) => ({
      ...d,
      keyInput: fresh.length ? "" : d.keyInput,
      error: "",
      keyMsg:
        good > 0
          ? { ok: true, text: `${good} ${good === 1 ? "key" : "keys"} connected & ready for voice generation.` }
          : { ok: false, text: "That key didn't pass Google AI check. Double-check and try again." },
    }));
  };

  const generateNewDlgScript = async () => {
    setNewDlg((d) => ({ ...d, error: "" }));
    if (!newDlg.topic.trim()) {
      return setNewDlg((d) => ({ ...d, error: "Enter a topic for your new video first." }));
    }
    if (!keys.length) {
      return setNewDlg((d) => ({ ...d, error: "Connect your free Gemini API key below (or switch to Copy & Paste)." }));
    }
    player.stop();
    const abort = new AbortController();
    abortRef.current = abort;
    setAiLive("");
    setStatus({ phase: "writing", note: "Gemini is writing your new video script…", share: 0.4 });
    try {
      const text = await withPool(keys, "text", (key, model) => writeScript(key, model, newDlgAsk(), { signal: abort.signal, onText: setAiLive }));
      const { script, title } = cleanPastedScript(text);
      if (!parseScript(script).lines.length) throw new Error("No dialogue lines detected. Try again or use Copy & Paste.");
      setNewDlg((d) => ({
        ...d,
        draftScript: script,
        title: d.title || title || d.topic.trim().slice(0, 60),
      }));
    } catch (e) {
      if (!isAbort(e)) setNewDlg((d) => ({ ...d, error: messageOf(e) }));
    } finally {
      setStatus({ phase: "idle" });
      abortRef.current = null;
      setAiLive("");
    }
  };

  const createNewVideo = (opts?: { template?: VideoTemplate; title?: string; format?: Format; language?: LanguageId; withVoice?: boolean; autoPlay?: boolean }) => {
    const lang = opts?.language ?? newDlg.language;
    const localized = templatesForLanguage(lang);
    const tpl = opts?.template
      ? (localized.find((t) => t.id === opts.template!.id) ?? opts.template)
      : (localized.find((t) => t.id === newDlg.templateId) ?? localized[0]);
    const fmt = opts?.format ?? newDlg.format;
    const withVoice = Boolean(opts?.withVoice);

    let scriptText = tpl.script;
    let resolvedTitle = opts?.title?.trim() || tpl.title;
    let mode: VideoMode = tpl.mode;
    let bg = tpl.background;

    if (!opts?.template) {
      if (newDlg.source === "gemini") {
        if (!newDlg.draftScript.trim() || !parseScript(newDlg.draftScript).lines.length) {
          return setNewDlg((d) => ({ ...d, error: "Click 'Write Script with Gemini' first (or switch to Template / Copy & Paste)." }));
        }
        scriptText = newDlg.draftScript;
        resolvedTitle = newDlg.title.trim() || newDlg.topic.trim().slice(0, 60) || "AI Video";
        mode = "characters";
      } else if (newDlg.source === "paste") {
        const cleaned = cleanPastedScript(newDlg.pasted);
        if (!parseScript(cleaned.script).lines.length) {
          return setNewDlg((d) => ({ ...d, error: "Paste a script with lines like  Meena: Hello!" }));
        }
        scriptText = cleaned.script;
        resolvedTitle = newDlg.title.trim() || cleaned.title || newDlg.topic.trim().slice(0, 60) || "Pasted Video";
        mode = "characters";
      }
    }

    if (withVoice) {
      if (!keys.length) {
        return setNewDlg((d) => ({ ...d, error: "Connect a Gemini key below for AI voices — or click 'Create & Play (Free Voice)' right next to it!" }));
      }
      player.prime();
    } else {
      player.prime();
    }

    const base = defaultProject(lang);
    const lines = parseScript(scriptText).lines;
    const nextProj: Project = {
      ...base,
      mode,
      format: fmt,
      background: lines[0]?.bg || bg,
      title: resolvedTitle,
      script: scriptText,
      cast: syncCast(lines, []),
      subtitlePosition: mode === "captions" ? "middle" : "top",
      music: mode === "captions" ? "smooth" : "funny",
      singleCamera: true,
    };
    const { record, list } = createNewProjectRecord(nextProj, 10);
    setProjectsList(list);
    setActiveId(record.id);
    setProject(record.project);
    setPast([]);
    setFuture([]);
    setSelected(null);
    setVoiced(null);
    setDraftOk(false);
    setMeta(null);
    setNewDlg((d) => ({ ...d, open: false, error: "" }));
    setTab("script");
    setDrawerOpen(true);
    void restoreProjectMedia(record.id, record.project);
    if (withVoice && lines.some((l) => !l.clipId)) {
      setVoiceKick((n) => n + 1);
    } else if (!opts?.template || opts?.autoPlay) {
      // Auto-start playback with the free built-in voice right after creating or previewing a sample video.
      window.setTimeout(() => player.playFrom(0), 120);
    }
  };

  /**
   * Switches Voice Language or Subtitle Script (Tamil <-> Tanglish, Hindi <-> Hinglish, English, Telugu).
   * If the user hasn't customized their script yet, automatically switches the canvas preview video to that
   * language's matching sample and plays its voice preview right away!
   */
  const switchLanguage = (nextLang: LanguageId, autoPreviewVoice = true) => {
    if (nextLang === project.language) return;
    if (autoPreviewVoice) player.prime();
    player.stop();
    setVoiced(null);
    if (isStarterScript(project.script)) {
      const sample = SAMPLES[nextLang];
      const nextLines = parseScript(sample.script).lines;
      const nextCast = syncCast(nextLines, []);
      commitProject((p) => ({
        ...p,
        language: nextLang,
        title: sample.title,
        script: sample.script,
        cast: nextCast,
      }));
      if (autoPreviewVoice) {
        const sigNext = JSON.stringify([nextLines.map((l) => [l.speaker, l.text]), nextCast.map((c) => [c.name, c.voice])]);
        void (async () => {
          const cached = await cachedVoices(nextLines, nextCast);
          if (cached) {
            autoPlayRef.current = true;
            setVoiced({ sig: sigNext, voices: cached });
            return;
          }
          const demo = await fetchDemoVoices(nextLang);
          if (demo && demo.length === nextLines.length) {
            autoPlayRef.current = true;
            setVoiced({ sig: sigNext, voices: demo });
            return;
          }
          window.setTimeout(() => player.playFrom(0), 120);
        })();
      }
    } else {
      set("language", nextLang);
    }
  };

  /** Preview the sample voice for any language inside the New Video wizard before creating it (real Gemini demo when available). */
  const previewLanguageVoice = (lang: LanguageId) => {
    const tpl = templatesForLanguage(lang).find((t) => t.id === newDlg.templateId) ?? SAMPLES[lang];
    const lines = parseScript(tpl.script).lines.filter((l) => !l.clipId);
    const line = lines[0];
    if (!line) return;
    const cast = syncCast(lines, []);
    const ctx = (sampleRef.current ??= new AudioContext());
    void ctx.resume();
    void fetchDemoVoices(lang).then((parts) => {
      const sample = parts?.[0];
      if (sample) {
        const buffer = ctx.createBuffer(1, sample.samples.length, sample.rate);
        buffer.getChannelData(0).set(sample.samples);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(ctx.destination);
        src.start();
        return;
      }
      speakFreeLine(line.text, line.caption, lang, speakerGender(line.speaker, cast), 0);
    });
  };

  const duplicateSavedProject = (item: SavedVideoProject) => {
    const copy: Project = {
      ...item.project,
      title: `${item.title || "Untitled"} (Copy)`,
      clips: item.project.clips ? { ...item.project.clips } : {},
    };
    const { record, list } = createNewProjectRecord(copy, item.duration);
    setProjectsList(list);
    setActiveId(record.id);
    setProject(record.project);
    setPast([]);
    setFuture([]);
    setSelected(null);
    void restoreProjectMedia(record.id, record.project);
  };

  const deleteSavedProject = (id: string) => {
    const next = deleteProjectRecord(id);
    setProjectsList(next);
    if (id === activeId && next[0]) {
      void switchProject(next[0].id);
    }
  };

  const downloadSavedExport = async (item: SavedVideoProject) => {
    const exp = await getExportedVideo(item.id);
    if (!exp) return setError("Export file isn't cached anymore — open this video and click Export MP4.");
    const safeName = (item.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "video").toLowerCase();
    download(exp.blob, `${safeName}.${exp.ext}`);
  };

  // ─── AI Script Assistant ──────────────────────────────────────────────────
  const keepCast = !ai.pick && project.cast.length > 0;
  const aiAsk = (): ScriptAsk => {
    const library = CHARACTERS.filter((c, i) => CHARACTERS.findIndex((x) => x.name === c.name) === i);
    const cast = keepCast
      ? project.cast.map((m) => ({ name: m.name, about: aboutCharacter(characterById(m.characterId)) }))
      : library.map((c) => ({ name: c.name, about: aboutCharacter(c) }));
    return {
      topic: ai.topic.trim() || "a funny everyday moment at home",
      language: project.language,
      tone: ai.tone,
      lines: ai.lines,
      people: keepCast ? project.cast.length : ai.people,
      cast,
      pick: !keepCast,
      backgrounds: BACKGROUNDS.slice(0, 12).map((b) => b.id),
    };
  };

  const openAi = () => {
    setAi((a) => ({ ...a, open: true, stage: "write" }));
    setAiError("");
    setCopied(false);
    requestAnimationFrame(() => aiTopicRef.current?.focus());
  };
  const closeAi = () => {
    if (status.phase === "writing") abortRef.current?.abort();
    setAi((a) => ({ ...a, open: false }));
  };
  closeAiRef.current = closeAi;

  const applyScript = (script: string, title: string, withVoice: boolean) => {
    player.stop();
    setVoiced(null);
    setScript(script);
    const fallback = ai.topic.trim().replace(/^./, (c) => c.toUpperCase()).slice(0, 60);
    set("title", title || fallback || project.title);
    setDraftOk(false);
    setAi((a) => ({ ...a, open: false, pasted: "", stage: "write", draft: "", draftTitle: "" }));
    setSelected(null);
    setTab("script");
    if (withVoice) {
      setVoiceKick((n) => n + 1);
    } else if (parseScript(script).lines.some((l) => !l.clipId)) {
      window.setTimeout(() => player.playFrom(0), 140);
    }
  };

  useEffect(() => {
    if (voiceKick) generateVoice(false, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceKick]);

  async function aiScript() {
    setAiError("");
    if (!ai.topic.trim()) {
      aiTopicRef.current?.focus();
      return setAiError("Tell the AI what the video is about.");
    }
    if (!keys.length) return setAiError("no-key");
    setError("");
    player.stop();
    const abort = new AbortController();
    abortRef.current = abort;
    setAiLive("");
    setStatus({ phase: "writing", note: "Gemini is writing your script…", share: 0.4 });
    try {
      const ask = aiAsk();
      const text = await withPool(keys, "text", (key, model) => writeScript(key, model, ask, { signal: abort.signal, onText: setAiLive }));
      const { script, title } = cleanPastedScript(text);
      if (!parseScript(script).lines.length) throw new Error("Gemini's reply didn't have any lines like  Name: words. Try again, or use Copy & paste.");
      setAi((a) => ({ ...a, stage: "review", draft: script, draftTitle: title }));
    } catch (e) {
      if (!isAbort(e)) setAiError(messageOf(e));
    } finally {
      setStatus({ phase: "idle" });
      abortRef.current = null;
      setAiLive("");
    }
  }

  const pastedScript = useMemo(() => cleanPastedScript(ai.pasted), [ai.pasted]);
  const pastedLines = useMemo(() => parseScript(pastedScript.script).lines, [pastedScript]);
  const takePasted = () => {
    if (!pastedLines.length) return setAiError("No lines found yet. Each line should look like  Meena: words");
    setAiError("");
    setAi((a) => ({ ...a, stage: "review", draft: pastedScript.script, draftTitle: pastedScript.title }));
  };

  const draftLines = useMemo(() => parseScript(ai.draft).lines, [ai.draft]);
  const draftProblems = useMemo(() => languageProblems(draftLines, project.language), [draftLines, project.language]);
  const draftCast = useMemo(() => syncCast(draftLines, project.cast), [draftLines, project.cast]);

  async function fixDraft() {
    setAiError("");
    if (!keys.length) return setAiError("no-key");
    const abort = new AbortController();
    abortRef.current = abort;
    setAiLive("");
    setStatus({ phase: "writing", note: `Putting every line in ${language.name}…`, share: 0.4 });
    try {
      const text = await withPool(keys, "text", (key, model) => fixScriptLanguage(key, model, ai.draft, project.language, { signal: abort.signal, onText: setAiLive }));
      const { script } = cleanPastedScript(text);
      if (!parseScript(script).lines.length) throw new Error("Gemini's reply had no lines. Try again.");
      setAi((a) => ({ ...a, draft: script }));
    } catch (e) {
      if (!isAbort(e)) setAiError(messageOf(e));
    } finally {
      setStatus({ phase: "idle" });
      abortRef.current = null;
      setAiLive("");
    }
  }

  const aiErrorNote =
    aiError === "no-key" ? (
      <div className="note note-info ai-nokey">
        <span>Gemini needs your free API key. No key? Use <b>Copy &amp; paste</b> — any AI can write it (the voices still need the key).</span>
        <button type="button" className="btn btn-sm" onClick={() => { closeAi(); setTab("key"); setDrawerOpen(true); }}><KeyRound size={14} /> Add key</button>
      </div>
    ) : aiError ? (
      <p className="note note-error" role="alert">{aiError}</p>
    ) : null;

  const confirmDraft = (withVoice: boolean) => {
    if (!draftLines.length) return setAiError("The script has no lines like  Name: words");
    if (withVoice) player.prime();
    applyScript(ai.draft, ai.draftTitle, withVoice);
  };

  const copyPrompt = async () => {
    setAiError("");
    if (!ai.topic.trim()) {
      aiTopicRef.current?.focus();
      return setAiError("Tell the AI what the video is about first.");
    }
    const ok = await copyText(scriptPrompt(aiAsk(), true));
    setCopied(ok);
    if (!ok) setAiError("Couldn't copy here. Open “See the prompt” and copy it by hand.");
  };

  async function aiMeta() {
    setError("");
    if (!keys.length) return needKey();
    setStatus({ phase: "writing", note: "Gemini is writing the title, description and tags…", share: 0.5 });
    try {
      setMeta(await withPool(keys, "text", (key, model) => writeMeta(key, model, project.script, language.name)));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setStatus({ phase: "idle" });
    }
  }

  async function testKeys(list = keys) {
    if (!list.length) return setKeyState({ ok: false, text: "Add a key first." });
    setKeyState({ ok: true, text: "Checking…" });
    const results = await Promise.all(list.map((k) => checkKey(k).then(() => true, () => false)));
    const good = results.filter(Boolean).length;
    setKeyState(
      good === list.length
        ? { ok: true, text: list.length > 1 ? `All ${list.length} keys work.` : "This key works. Press “Generate voice” to hear your characters." }
        : { ok: good > 0, text: `${good} of ${list.length} ${list.length === 1 ? "key works" : "keys work"} — others skipped.` },
    );
  }

  const setKeyList = (list: string[]) => {
    const text = list.join(", ");
    setKeysText(text);
    saveKeys(text);
  };
  const addKeys = () => {
    const fresh = splitKeys(newKey).filter((k) => !keys.includes(k));
    if (!fresh.length) return;
    setKeyList([...keys, ...fresh]);
    setNewKey("");
    void testKeys(fresh);
  };
  const removeKey = (key: string) => {
    setKeyList(keys.filter((k) => k !== key));
    setKeyState(null);
  };
  const mask = (k: string) => (k.length > 12 ? `${k.slice(0, 6)}••••••${k.slice(-4)}` : "••••••");

  async function testVoice(member: CastMember) {
    setError("");
    const line = dialogueLines.find((l) => l.speaker === member.name);
    const text = line?.text ?? `Hello, I am ${member.name}.`;
    const caption = line?.caption ?? text;
    if (!keys.length) {
      const gender = speakerGender(member.name, project.cast);
      const sIdx = Math.max(0, project.cast.findIndex((c) => c.name === member.name));
      speakFreeLine(text, caption, project.language, gender, sIdx);
      return;
    }
    setTesting(member.name);
    try {
      const pcm = await withPool(keys, "tts", (key, model) => speak(key, model, [{ speaker: member.name, text }], { [member.name]: member.voice }));
      const audio = (sampleRef.current ??= new AudioContext());
      await audio.resume();
      const buffer = audio.createBuffer(1, pcm.samples.length, pcm.rate);
      buffer.getChannelData(0).set(pcm.samples);
      const source = audio.createBufferSource();
      source.buffer = buffer;
      source.connect(audio.destination);
      source.start();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setTesting("");
    }
  }

  const insert = (text: string) => {
    setScript(`${project.script.replace(/\s+$/, "")}\n${text}`);
    setTab("script");
    setDrawerOpen(true);
    requestAnimationFrame(() => {
      const el = scriptRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      el.scrollTop = el.scrollHeight;
    });
  };

  // ─── Timeline clip actions (incl. "+" button at end of timeline) ──────────
  const selectLine = (i: number) => {
    if (tab !== "line") setLastTab(tab);
    setSelected(i);
    setTab("line");
    setDrawerOpen(true);
  };
  const patchLine = (i: number, patch: LinePatch) => setScript(updateLine(project.script, i, patch));
  const shiftLine = (i: number, dir: -1 | 1) => {
    setScript(moveLine(project.script, i, dir));
    setSelected(i + dir);
  };
  const removeLine = (i: number) => {
    const target = parsed.lines[i];
    if (target?.clipId) {
      void putClipMedia(target.clipId, null);
    }
    setScript(deleteLine(project.script, i));
    setSelected(parsed.lines.length > 1 ? Math.min(i, parsed.lines.length - 2) : null);
    if (parsed.lines.length <= 1) setTab("script");
  };
  const copyLine = (i: number) => {
    setScript(duplicateLine(project.script, i));
    setSelected(i + 1);
  };
  const cycleTransition = (i: number) => {
    const curTx = parsed.lines[i]?.transition ?? "cut";
    const nextTx = TRANSITIONS[(TRANSITIONS.indexOf(curTx) + 1) % TRANSITIONS.length];
    patchLine(i, { transition: nextTx });
  };
  const splitClip = async (i: number) => {
    const line = parsed.lines[i];
    const span = timeline.spans[i];
    if (!line || !span) return;
    if (!line.clipId) {
      const next = splitDialogueLine(project.script, i);
      if (next !== project.script) {
        setScript(next);
        setSelected(i);
      } else {
        setError("Line needs at least 2 words to split.");
      }
      return;
    }
    const clip = span.clip;
    if (clip && clip.kind === "video") {
      const ts = clip.trimStart ?? 0;
      const te = clip.trimEnd ?? clip.duration;
      const dur = te - ts;
      if (dur < 1) return setError("Video clip is too short to split.");
      const inside = player.time > span.start + 0.3 && player.time < span.end - 0.3 ? player.time - span.start : dur / 2;
      const splitPoint = Math.round((ts + inside) * 10) / 10;
      const newId = `clip_${Date.now().toString(36)}`;
      const media = await getClipMedia(clip.id);
      if (media) await putClipMedia(newId, media);
      const vidAsset = assets.clipVideos?.[clip.id];
      const audAsset = assets.clipAudio?.[clip.id];
      if (vidAsset) {
        const cloneVid = await loadVideo(media ? media.blob : await fetch(vidAsset.src).then((r) => r.blob())).catch(() => vidAsset);
        setAssets((a) => ({
          ...a,
          clipVideos: { ...(a.clipVideos ?? {}), [newId]: cloneVid },
          clipAudio: { ...(a.clipAudio ?? {}), [newId]: audAsset ?? null },
        }));
      }
      const clipA: MediaClip = { ...clip, trimEnd: splitPoint };
      const clipB: MediaClip = { ...clip, id: newId, name: `${clip.name} (2)`, trimStart: splitPoint, trimEnd: te };
      const rows = project.script.split(/\r?\n/);
      if (line.row !== undefined) rows.splice(line.row + 1, 0, `[clip: ${newId}]`);
      commitProject((p) => ({
        ...p,
        clips: { ...(p.clips ?? {}), [clip.id]: clipA, [newId]: clipB },
        script: rows.join("\n"),
      }));
      setSelected(i + 1);
    } else if (clip && clip.kind === "card") {
      const half = Math.max(1, Math.round((clip.duration / 2) * 10) / 10);
      const newId = `clip_${Date.now().toString(36)}`;
      const rows = project.script.split(/\r?\n/);
      if (line.row !== undefined) rows.splice(line.row + 1, 0, `[clip: ${newId}]`);
      commitProject((p) => ({
        ...p,
        clips: {
          ...(p.clips ?? {}),
          [clip.id]: { ...clip, duration: half },
          [newId]: { ...clip, id: newId, name: `${clip.name} (2)`, duration: half },
        },
        script: rows.join("\n"),
      }));
      setSelected(i + 1);
    }
  };
  const hearLine = (i: number) => {
    const span = timeline.spans[i];
    if (!span) return;
    if (dialogueLines.length && !voices) return playOrVoice();
    player.playFrom(Math.max(0, span.start - 0.15));
  };

  useEffect(() => {
    if (selected !== null && selected >= parsed.lines.length) setSelected(parsed.lines.length ? parsed.lines.length - 1 : null);
  }, [selected, parsed.lines.length]);

  const appendNewDialogue = (withNewScene = false) => {
    const speaker = project.cast[0]?.name || "YouTuber";
    const sampleWord = project.language === "tamil" ? "அடுத்ததாக இது முக்கியம்!" : project.language === "tanglish" ? "அடுத்ததாக இது முக்கியம்! | Next, watch this part!" : "Here is the next part!";
    const nextBg = withNewScene ? BACKGROUNDS[(BACKGROUNDS.findIndex((b) => b.id === project.background) + 1) % BACKGROUNDS.length].id : "";
    const prefix = nextBg ? `[bg: ${nextBg}]\n` : "";
    const nextScript = `${project.script.replace(/\s+$/, "")}\n${prefix}${speaker}: ${sampleWord}`.trim();
    const nextCount = parseScript(nextScript).lines.length;
    commitProject((p) => ({ ...p, script: nextScript, cast: syncCast(parseScript(nextScript).lines, p.cast) }));
    selectLine(Math.max(0, nextCount - 1));
  };

  const appendTitleCard = () => {
    const id = `clip_${Date.now().toString(36)}`;
    const card: MediaClip = {
      id,
      kind: "card",
      name: "Outro Card",
      duration: 3,
      title: "Thanks for Watching!",
      subtitle: "Like & Subscribe 🔔",
      bgColor: "#312e81",
      fit: "cover",
    };
    const nextScript = `${project.script.replace(/\s+$/, "")}\n[transition: fade]\n[clip: ${id}]`.trim();
    const nextCount = parseScript(nextScript).lines.length;
    commitProject((p) => ({
      ...p,
      clips: { ...(p.clips ?? {}), [id]: card },
      script: nextScript,
    }));
    selectLine(Math.max(0, nextCount - 1));
  };

  async function appendUploadedVideoClip(file: File | undefined) {
    if (!file) return;
    setLoadingMedia("Adding video clip to timeline…");
    try {
      const id = `clip_${Date.now().toString(36)}`;
      const [vid, snd] = await Promise.all([loadVideo(file), decodeMono(file)]);
      const dur = Math.max(0.5, Number.isFinite(vid.duration) ? Math.round(vid.duration * 10) / 10 : 5);
      if (file.size < KEEP_LIMIT) await putClipMedia(id, { name: file.name, blob: file });
      setAssets((a) => ({
        ...a,
        clipVideos: { ...(a.clipVideos ?? {}), [id]: vid },
        clipAudio: { ...(a.clipAudio ?? {}), [id]: snd },
      }));
      const clip: MediaClip = {
        id,
        kind: "video",
        name: file.name.replace(/\.[^.]+$/, "").slice(0, 32),
        duration: dur,
        trimStart: 0,
        trimEnd: dur,
        volume: snd ? 1 : 0,
        fit: "cover",
      };
      const nextScript = `${project.script.replace(/\s+$/, "")}\n[clip: ${id}]`.trim();
      const nextCount = parseScript(nextScript).lines.length;
      commitProject((p) => ({
        ...p,
        clips: { ...(p.clips ?? {}), [id]: clip },
        script: nextScript,
      }));
      selectLine(Math.max(0, nextCount - 1));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setLoadingMedia("");
    }
  }

  async function pickCardImage(clipId: string, file: File | undefined) {
    if (!file || !clipId) return;
    try {
      const img = await createImageBitmap(file);
      if (file.size < KEEP_LIMIT) await putClipMedia(clipId, { name: file.name, blob: file });
      setAssets((a) => ({
        ...a,
        clipImages: { ...(a.clipImages ?? {}), [clipId]: { img, size: [img.width, img.height] } },
      }));
      updateClip(clipId, { hasImage: true });
    } catch {
      setError("Couldn't open that image. Try JPG or PNG.");
    }
  }

  const handleAddClip = (action: AddClipAction) => {
    if (action === "video") clipVideoFileRef.current?.click();
    else if (action === "dialogue") appendNewDialogue(false);
    else if (action === "scene") appendNewDialogue(true);
    else if (action === "card") appendTitleCard();
  };

  // ─── Project media uploads (background picture, music, background video) ───
  async function pickBackground(file: Blob | undefined, name = (file as File | undefined)?.name ?? "picture", restore = false) {
    if (!file) return;
    try {
      const image = await createImageBitmap(file);
      setAssets((a) => ({ ...a, bgImage: image, bgSize: [image.width, image.height] }));
      setAssetNames((n) => ({ ...n, bg: name }));
      if (!restore) {
        set("background", "custom");
        if (file.size < KEEP_LIMIT) void putMedia("picture", { name, blob: file }, activeId);
      }
    } catch {
      if (!restore) setError("That picture couldn't be opened. Try a JPG or PNG.");
    }
  }

  async function pickMusic(file: Blob | undefined, name = (file as File | undefined)?.name ?? "music", restore = false) {
    if (!file) return;
    if (!restore) setLoadingMedia("Opening your music…");
    const mono = await decodeMono(file);
    setLoadingMedia("");
    if (!mono) {
      if (!restore) setError("That audio file couldn't be opened. Try an MP3, WAV or M4A.");
      return;
    }
    setAssets((a) => ({ ...a, music: mono }));
    setAssetNames((n) => ({ ...n, music: name }));
    if (!restore) {
      commitProject((p) => ({ ...p, music: "custom", musicStart: 0 }));
      if (file.size < KEEP_LIMIT) void putMedia("music", { name, blob: file }, activeId);
    }
  }

  async function pickVideo(file: Blob | undefined, name = (file as File | undefined)?.name ?? "video", restore = false) {
    if (!file) return;
    if (!restore) setLoadingMedia("Opening your video…");
    try {
      const [vid, sound] = await Promise.all([loadVideo(file), decodeMono(file)]);
      setAssets((a) => {
        if (a.bgVideo) {
          a.bgVideo.pause();
          URL.revokeObjectURL(a.bgVideo.src);
        }
        return { ...a, bgVideo: vid, videoAudio: sound };
      });
      setAssetNames((n) => ({ ...n, video: name }));
      if (!restore) {
        commitProject((p) => ({ ...p, background: "video", videoStart: 0, videoVolume: sound ? p.videoVolume ?? 0.5 : 0 }));
        if (file.size < KEEP_LIMIT) void putMedia("video", { name, blob: file }, activeId);
      }
    } catch (e) {
      if (!restore) setError(messageOf(e));
    } finally {
      setLoadingMedia("");
    }
  }

  const removeVideo = () => {
    setAssets((a) => {
      if (a.bgVideo) {
        a.bgVideo.pause();
        URL.revokeObjectURL(a.bgVideo.src);
      }
      return { ...a, bgVideo: null, videoAudio: null };
    });
    setAssetNames((n) => ({ ...n, video: "" }));
    void putMedia("video", null, activeId);
    commitProject((p) => ({ ...p, background: p.background === "video" ? (p.mode === "captions" ? "plain" : "room") : p.background }));
  };

  async function openProject(file: File | undefined) {
    if (!file) return;
    try {
      const saved = JSON.parse(await file.text()) as Partial<Project>;
      if (typeof saved.script !== "string") throw new Error("not a project");
      const next = { ...defaultProject(), ...saved };
      const { record, list } = createNewProjectRecord({ ...next, cast: syncCast(parseScript(next.script).lines, next.cast ?? []) }, 10);
      setProjectsList(list);
      setActiveId(record.id);
      setProject(record.project);
      setPast([]);
      setFuture([]);
    } catch {
      setError("That file isn't a Video Maker project.");
    }
  }

  const [flow, setFlow] = useState<{ state: "idle" | "opening" | "linked" | "done" | "error"; text: string }>({ state: "idle", text: "" });
  async function sendToFlow() {
    if (!video) return;
    setFlow({ state: "opening", text: embedded ? "Adding to Ready to Post…" : "Opening UTubeFlow… sign in there if it asks." });
    try {
      const description = meta?.description ?? project.script.split("\n").filter((l) => l.includes(":") && !l.trim().startsWith("[")).map((l) => l.replace(/\s*\([^)]*\)\s*:/, ":").split("|").pop()!.trim()).join("\n");
      const send = { blob: video.blob, fileName: `${fileName}.${video.ext}`, title: meta?.title || project.title || "Cartoon video", description, kind: project.format === "9:16" ? "short" : "video" } as const;
      const count = embedded
        ? await sendToUTubeFlowParent(send)
        : await sendToUTubeFlow(send, () => setFlow({ state: "linked", text: "Connected — sending the video…" }));
      if (embedded) setFlow({ state: "done", text: count ? "Added to Ready to Post." : "UTubeFlow got the message but no video. Try again." });
      else setFlow({ state: "done", text: count ? "Sent! It's in your UTubeFlow upload list — schedule it there." : "UTubeFlow got the message but no video. Try again." });
    } catch (e) {
      setFlow({ state: "error", text: messageOf(e) });
    }
  }

  const fileName = (project.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "cartoon-video").toLowerCase();

  const characterOptions: Array<Option<string>> = CHARACTERS.map((c) => ({ value: c.id, label: c.name, hint: c.blurb, group: STYLES.find((s) => s.id === c.style)?.name, icon: <Avatar id={c.id} size={30} /> }));
  const voiceOptions: Array<Option<string>> = VOICES.map((v) => ({ value: v.name, label: v.name, hint: v.tone, group: v.kind === "F" ? "Female voices" : "Male voices" }));
  const lineOptions: Array<Option<string>> = [
    ...project.cast.map((c) => ({ value: c.name, label: c.name, group: "In this video", icon: <Avatar id={c.characterId} size={30} /> })),
    ...CHARACTERS.filter((c, i) => !project.cast.some((m) => m.name === c.name) && CHARACTERS.findIndex((x) => x.name === c.name) === i).map((c) => ({ value: c.name, label: c.name, hint: c.blurb, group: "Add someone new", icon: <Avatar id={c.id} size={30} /> })),
  ];
  const sceneOptions: Array<Option<string>> = BACKGROUNDS.slice(0, 12).map((b) => ({
    value: b.id, label: b.name,
    icon: <span aria-hidden="true" style={{ width: 30, height: 24, borderRadius: 6, flex: "none", background: `linear-gradient(${b.swatch[0]} 0 66%, ${b.swatch[1]} 66%)` }} />,
  }));

  const filteredProjects = useMemo(() => {
    const q = projectSearch.trim().toLowerCase();
    return q ? projectsList.filter((p) => p.title.toLowerCase().includes(q) || p.project.script.toLowerCase().includes(q)) : projectsList;
  }, [projectsList, projectSearch]);

  const musicLabel = MUSIC.find((m) => m.value === project.music)?.label ?? "";
  const isSingleChar = characters && project.cast.length === 1;

  const toggleTab = (next: Tab) => {
    if (tab === next) setDrawerOpen((o) => !o);
    else {
      setTab(next);
      setDrawerOpen(true);
    }
  };

  return (
    <div className="ed cv-ed">
      {/* Hidden file inputs for timeline video clip & card image */}
      <input ref={clipVideoFileRef} type="file" accept="video/*" hidden onChange={(e) => { void appendUploadedVideoClip(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={clipImageFileRef} type="file" accept="image/*" hidden onChange={(e) => { void pickCardImage(clipTargetIdRef.current, e.target.files?.[0]); e.target.value = ""; }} />

      {/* Canva-style Studio Top Header */}
      <header className="ed-top cv-top">
        {embedded ? (
          <span className="ed-brand cv-brand">
            <Logo size={26} />
            <span className="hidden md:inline">{SITE.name}</span>
          </span>
        ) : (
          <Link href="/" className="ed-brand cv-brand" title="Back to the home page">
            <Logo size={26} />
            <span className="hidden md:inline">{SITE.name}</span>
          </Link>
        )}

        <button type="button" className="btn btn-sm cv-btn-ghost" onClick={() => { setTab("projects"); setDrawerOpen(true); }} title="Browse all videos stored in localStorage">
          <FolderOpen size={15} />
          <span className="hidden sm:inline">My Videos</span>
          <span className="cv-count-badge">{projectsList.length}</span>
        </button>

        <button type="button" className="btn btn-sm cv-new-btn" onClick={openNewVideoDialog} title="Create a new video project">
          <Plus size={15} />
          <span className="hidden sm:inline">New Video</span>
        </button>

        <div className="cv-hist hidden md:flex">
          <button type="button" className="btn btn-sm btn-icon cv-btn-ghost" disabled={past.length === 0} onClick={undo} title="Undo (Ctrl+Z)" aria-label="Undo">
            <Undo2 size={15} />
          </button>
          <button type="button" className="btn btn-sm btn-icon cv-btn-ghost" disabled={future.length === 0} onClick={redo} title="Redo (Ctrl+Y)" aria-label="Redo">
            <Redo2 size={15} />
          </button>
        </div>

        <div className="ed-title cv-title">
          <input aria-label="Video title" value={project.title} onChange={(e) => set("title", e.target.value)} placeholder="Untitled video" maxLength={80} spellCheck={false} />
          <small className="hidden lg:flex"><Check size={12} /> Saved in localStorage · {timeline.spans.length} clips · {clock(timeline.duration)}</small>
        </div>

        <div className="ed-top-center hidden xl:flex">
          <Seg label="Video shape" value={project.format} onChange={(v) => set("format", v)} items={FORMATS_SHORT} />
        </div>

        <span className={`pill ${voices || !dialogueLines.length || freeVoice ? "pill-ok" : "pill-warn"} hidden xl:inline-flex`}>
          {!dialogueLines.length ? <><Film size={13} /> Clip mode</> : voices ? <><Volume2 size={13} /> AI voice ready</> : freeVoice ? <><Volume2 size={13} /> Free voice</> : <><Mic size={13} /> Muted</>}
        </span>

        {dialogueLines.length > 0 && (
          <button
            type="button"
            className={`btn btn-sm ${voices ? "cv-btn-ghost" : keys.length ? "btn-teal" : "cv-btn-ghost"}`}
            disabled={busy}
            onClick={() => (keys.length ? generateVoice(Boolean(voices)) : (() => { setTab("key"); setDrawerOpen(true); })())}
            title={keys.length ? "Generate Gemini AI voices (baked into MP4)" : "Optional: connect Gemini API key for AI voices"}
          >
            {voices ? <RefreshCw size={15} /> : keys.length ? <Mic size={15} /> : <KeyRound size={15} />}
            <span className="hidden sm:inline">{voices ? "Re-voice AI" : keys.length ? "Generate AI voice" : "AI voice (Key)"}</span>
          </button>
        )}

        <ThemeToggle />

        <button type="button" className="btn btn-sm cv-export-btn" disabled={busy} onClick={() => exportVideo(false)}>
          <Download size={15} /> Export
        </button>
      </header>

      <div>
        {busy && !(status.phase === "writing" && ai.open) && (
          <div className="ed-status" role="status" aria-live="polite">
            <Loader2 size={16} className="animate-spin" style={{ flex: "none" }} />
            <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{status.note}</span>
            <div className="bar" style={{ flex: 1, minWidth: 60 }}><i style={{ width: `${Math.round(status.share * 100)}%` }} /></div>
            <button type="button" className="btn btn-sm" onClick={() => abortRef.current?.abort()}><Square size={12} /> Stop</button>
          </div>
        )}
        {error && !busy && (
          <div className="ed-status" role="alert" style={{ background: "var(--danger-soft)", color: "var(--danger)" }}>
            <span style={{ flex: 1 }}>{error}</span>
            <button type="button" className="btn btn-ghost btn-sm btn-icon" style={{ width: 32 }} onClick={() => setError("")} aria-label="Dismiss"><X size={16} /></button>
          </div>
        )}
      </div>

      <div className={`ed-body cv-body ${drawerOpen ? "" : "cv-collapsed"}`}>
        {/* Canva Left Tool Rail */}
        <nav className="rail cv-rail" role="tablist" aria-label="Editor sections">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id && drawerOpen} onClick={() => toggleTab(t.id)}>
              {t.icon}
              <span>{t.name}</span>
            </button>
          ))}
        </nav>

        {/* Expandable Canva Side Drawer */}
        {drawerOpen && (
          <section className="ed-panel cv-panel" role="tabpanel" aria-label={(TABS.find((t) => t.id === tab) ?? LINE_TAB).name}>
            {(() => {
              const info = TABS.find((t) => t.id === tab) ?? LINE_TAB;
              return (
                <div className="ed-panel-head">
                  {tab === "line" ? (
                    <button type="button" className="btn btn-ghost btn-icon ed-back" onClick={() => { setSelected(null); setTab(lastTab === "line" ? "script" : lastTab); }} aria-label="Back" title="Back"><ArrowLeft size={18} /></button>
                  ) : (
                    <span className="ed-panel-icon" aria-hidden="true">{info.icon}</span>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h2>{tab === "line" && selected !== null ? `Clip ${selected + 1} of ${parsed.lines.length}` : info.id === "cast" && !characters ? "Voices" : info.title}</h2>
                    <p>{info.id === "cast" && !characters ? "A voice for every name in the script." : info.desc}</p>
                  </div>
                  <button type="button" className="btn btn-ghost btn-icon btn-sm hidden lg:grid" onClick={() => setDrawerOpen(false)} title="Collapse panel" aria-label="Collapse panel">
                    <PanelLeftClose size={16} />
                  </button>
                </div>
              );
            })()}

            {/* 1. MY VIDEOS GALLERY (LOCALSTORAGE) */}
            {tab === "projects" && (
              <div className="grid gap-3">
                <button type="button" className="btn btn-accent btn-lg" onClick={openNewVideoDialog} style={{ width: "100%" }}>
                  <Plus size={18} /> Make with New Video
                </button>
                <div className="cv-search-box">
                  <Search size={15} />
                  <input className="field" value={projectSearch} onChange={(e) => setProjectSearch(e.target.value)} placeholder="Search saved videos…" aria-label="Search saved videos" />
                </div>
                <p className="hint" style={{ margin: 0 }}>
                  {projectsList.length} {projectsList.length === 1 ? "video" : "videos"} stored in <code>localStorage</code>
                </p>
                <div className="cv-proj-list">
                  {filteredProjects.map((item) => {
                    const isActive = item.id === activeId;
                    const firstChar = item.project.cast?.[0]?.characterId;
                    return (
                      <div
                        key={item.id}
                        className="cv-proj-card"
                        data-active={isActive}
                        onClick={() => void switchProject(item.id)}
                      >
                        <button type="button" className="cv-proj-thumb" title="Open this video in editor">
                          {item.thumbnail ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={item.thumbnail} alt={item.title} />
                          ) : firstChar ? (
                            <Avatar id={firstChar} size={44} />
                          ) : (
                            <Film size={22} />
                          )}
                          <span className="cv-proj-fmt">{item.project.format}</span>
                        </button>
                        <div className="cv-proj-info">
                          <span className="cv-proj-name">
                            {item.title || "Untitled video"}
                          </span>
                          <small>
                            {clock(item.duration || 0)} · {timeAgo(item.updatedAt)}
                            {item.lastExport && <span className="cv-exp-tag"> · {item.lastExport.ext.toUpperCase()}</span>}
                          </small>
                          <div className="cv-proj-actions">
                            <button type="button" className="btn btn-sm">
                              {isActive ? "Editing" : "Open"}
                            </button>
                            {item.lastExport && (
                              <button type="button" className="btn btn-sm" onClick={(e) => { e.stopPropagation(); void downloadSavedExport(item); }} title="Download rendered MP4">
                                <Download size={13} />
                              </button>
                            )}
                            <button type="button" className="btn btn-sm btn-icon" onClick={(e) => { e.stopPropagation(); duplicateSavedProject(item); }} title="Duplicate video">
                              <CopyPlus size={13} />
                            </button>
                            <button type="button" className="btn btn-sm btn-icon li-del" onClick={(e) => { e.stopPropagation(); deleteSavedProject(item.id); }} title="Delete video">
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2. TEMPLATES & AI DESIGN */}
            {tab === "templates" && (() => {
              const activeSampleLang = sampleLang ?? project.language;
              const sampleTemplates = templatesForLanguage(activeSampleLang);
              return (
                <div className="grid gap-4">
                  <button type="button" className="ai-cta" onClick={openAi} aria-haspopup="dialog">
                    <span className="ai-cta-icon" aria-hidden="true"><Sparkles size={18} /></span>
                    <span className="ai-cta-text">
                      <b>Write with AI</b>
                      <small>Generate a full script in Tamil, Tanglish, English, Hindi or Telugu</small>
                    </span>
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                  <LanguageScriptPicker
                    label="Sample videos & voices by language"
                    value={activeSampleLang}
                    onChange={setSampleLang}
                    compact
                  />
                  <div>
                    <span className="lbl">
                      {LANGUAGES.find((l) => l.id === activeSampleLang)?.name} Sample Setup — click to load &amp; play
                    </span>
                    <div className="cv-tpl-grid">
                      {sampleTemplates.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          className="cv-tpl-card"
                          onClick={() => createNewVideo({ template: tpl, format: tpl.format, language: activeSampleLang, autoPlay: true })}
                        >
                          <span className="cv-tpl-badge">{tpl.badge}</span>
                          <b>{tpl.name}</b>
                          <small>{tpl.title}</small>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* 3. SCRIPT */}
            {tab === "script" && (
              <div className="grid gap-4">
                <div>
                  <span className="lbl">Video type</span>
                  <div className="mode-pick" role="radiogroup" aria-label="Video type">
                    {([
                      ["characters", <Users key="i" size={18} />, "With characters", "Cartoon people act & talk"],
                      ["captions", <Type key="i" size={18} />, "Text only", "Clean screen, big captions"],
                    ] as Array<[VideoMode, ReactNode, string, string]>).map(([id, icon, name, desc]) => (
                      <button key={id} type="button" role="radio" aria-checked={(project.mode ?? "characters") === id} onClick={() => setMode(id)}>
                        <span className="mode-icon">{icon}</span>
                        <b>{name}</b>
                        <small>{desc}</small>
                      </button>
                    ))}
                  </div>
                </div>
                <LanguageScriptPicker
                  label="Voice & Subtitle Language"
                  value={project.language}
                  onChange={(v) => switchLanguage(v, true)}
                />
                {!isStarterScript(project.script) && languageProblems(dialogueLines, project.language).length > 0 && (
                  <div className="note note-info" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <span>Your script lines don&apos;t match {language.name}.</span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        player.stop();
                        setVoiced(null);
                        setScript(SAMPLES[project.language].script);
                        set("title", SAMPLES[project.language].title);
                        window.setTimeout(() => player.playFrom(0), 120);
                      }}
                    >
                      <Play size={12} /> Load {language.name} Sample
                    </button>
                  </div>
                )}
                <button type="button" className="ai-cta" onClick={openAi} aria-haspopup="dialog">
                  <span className="ai-cta-icon" aria-hidden="true"><Sparkles size={18} /></span>
                  <span className="ai-cta-text">
                    <b>Write with AI</b>
                    <small>Gemini with your key, or paste from ChatGPT / Claude</small>
                  </span>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
                <div>
                  <div className="script-head">
                    <span className="lbl">Dialogue &amp; Clips</span>
                    <Seg label="Script view" value={scriptView} onChange={setScriptView} items={[{ id: "visual", name: "Visual Cards" }, { id: "raw", name: "Raw Script" }]} />
                  </div>

                  {scriptView === "visual" ? (
                    <div className="cv-vis-list">
                      {parsed.lines.map((l, idx) => {
                        const clip = l.clipId ? project.clips?.[l.clipId] : undefined;
                        const member = !l.clipId ? project.cast.find((c) => c.name === l.speaker) : undefined;
                        return (
                          <div key={`${project.language}:${idx}:${l.row}:${l.text}:${l.caption}`} className="cv-vis-card" data-sel={selected === idx}>
                            <div className="cv-vis-head">
                              {clip ? (
                                <span className="cv-vis-badge"><Film size={12} /> {clip.name}</span>
                              ) : (
                                <>
                                  {characters && member && <Avatar id={member.characterId} size={24} />}
                                  <select
                                    aria-label="Speaker"
                                    className="cv-vis-sel"
                                    value={l.speaker}
                                    onChange={(e) => patchLine(idx, { speaker: e.target.value })}
                                  >
                                    {lineOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                                  </select>
                                  <select
                                    aria-label="Mood"
                                    className="cv-vis-sel"
                                    value={l.mood ?? "normal"}
                                    onChange={(e) => patchLine(idx, { mood: e.target.value as Mood })}
                                  >
                                    {MOODS.map((m) => <option key={m} value={m}>{MOOD_NAMES[m]}</option>)}
                                  </select>
                                </>
                              )}
                              <div className="cv-vis-btns">
                                <button type="button" className="btn btn-sm btn-ghost btn-icon" onClick={() => selectLine(idx)} title="More clip options"><Pencil size={13} /></button>
                                <button type="button" className="btn btn-sm btn-ghost btn-icon li-del" onClick={() => removeLine(idx)} title="Remove"><Trash2 size={13} /></button>
                              </div>
                            </div>
                            {clip ? (
                              <button type="button" className="cv-vis-clip-btn" onClick={() => selectLine(idx)}>
                                {clip.kind === "video" ? `Video clip · ${((clip.trimEnd ?? clip.duration) - (clip.trimStart ?? 0)).toFixed(1)}s` : `Card: "${clip.title || clip.name}" · ${clip.duration.toFixed(1)}s`}
                              </button>
                            ) : (
                              <>
                                <textarea
                                  className="field"
                                  rows={2}
                                  defaultValue={l.text}
                                  onBlur={(e) => e.target.value.trim() !== l.text && patchLine(idx, { text: e.target.value })}
                                  placeholder="What should they say?"
                                />
                                {(project.language === "tanglish" || project.language === "hinglish" || l.caption !== l.text) && (
                                  <input
                                    className="field"
                                    style={{ marginTop: 4, fontSize: 12.5 }}
                                    defaultValue={l.caption === l.text ? "" : l.caption}
                                    onBlur={(e) => e.target.value.trim() !== (l.caption === l.text ? "" : l.caption) && patchLine(idx, { caption: e.target.value })}
                                    placeholder="Subtitle text (optional override)"
                                  />
                                )}
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <textarea id="script" ref={scriptRef} className="field script-area" rows={11} spellCheck={false} value={project.script} onChange={(e) => setScript(e.target.value)} placeholder={"YouTuber (happy): Hello friends!\n[clip: clip_id]"} />
                  )}

                  <div className="script-foot">
                    <span>{dialogueLines.length} lines · {timeline.spans.length - dialogueLines.length} media clips · {Math.round(timeline.duration)}s</span>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => {
                        player.prime();
                        player.stop();
                        setVoiced(null);
                        const s = SAMPLES[project.language];
                        setScript(s.script);
                        set("title", s.title);
                        autoPlayRef.current = true;
                      }}
                    >
                      Load sample
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Select<string> ariaLabel="Add a line for" placeholder="Add line" leading={<Plus size={16} />} search value={null} onChange={(name) => insert(`${name}: `)} options={lineOptions} />
                  <Select<string> ariaLabel="Change the scene to" placeholder="Scene" leading={<Clapperboard size={16} />} value={null} onChange={(id) => insert(`[bg: ${id}]`)} options={sceneOptions} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" className="btn btn-sm" onClick={() => clipVideoFileRef.current?.click()}><Video size={14} /> Add video clip</button>
                  <button type="button" className="btn btn-sm" onClick={appendTitleCard}><Type size={14} /> Add title card</button>
                </div>
                {parsed.notes.map((n) => <p key={n} className="note note-info">{n}</p>)}
              </div>
            )}

            {/* 4. CLIP / LINE INSPECTOR */}
            {tab === "line" && (() => {
              const i = selected ?? -1;
              const line = parsed.lines[i];
              const span = timeline.spans[i];
              if (!line || !span) return <p className="hint">Pick any clip on the timeline to edit it.</p>;

              // Uploaded Video Clip Inspector
              if (span.clip && span.clip.kind === "video") {
                const c = span.clip;
                const maxDur = Math.max(1, c.duration);
                const trimStart = c.trimStart ?? 0;
                const trimEnd = c.trimEnd ?? maxDur;
                return (
                  <div className="grid gap-4" key={`clip:${c.id}`}>
                    <div className="li-time">
                      <span>{clock(span.start)} – {clock(span.end)}</span>
                      <span>{(span.end - span.start).toFixed(1)} s video clip</span>
                    </div>
                    <Field label="Clip label">
                      <input className="field" value={c.name} onChange={(e) => updateClip(c.id, { name: e.target.value })} />
                    </Field>
                    <div>
                      <label className="lbl" htmlFor="clip-ts">Trim start · {trimStart.toFixed(1)} s</label>
                      <input id="clip-ts" type="range" min={0} max={Math.max(0, trimEnd - 0.5)} step={0.1} value={trimStart} onChange={(e) => updateClip(c.id, { trimStart: Number(e.target.value) })} />
                    </div>
                    <div>
                      <label className="lbl" htmlFor="clip-te">Trim end · {trimEnd.toFixed(1)} s (of {maxDur.toFixed(1)} s)</label>
                      <input id="clip-te" type="range" min={Math.min(maxDur, trimStart + 0.5)} max={maxDur} step={0.1} value={trimEnd} onChange={(e) => updateClip(c.id, { trimEnd: Number(e.target.value) })} />
                    </div>
                    <div>
                      <label className="lbl" htmlFor="clip-vol">Clip audio volume · {Math.round((c.volume ?? 1) * 100)}%</label>
                      <input id="clip-vol" type="range" min={0} max={1} step={0.05} value={c.volume ?? 1} onChange={(e) => updateClip(c.id, { volume: Number(e.target.value) })} />
                    </div>
                    <Field label="Video fit">
                      <Seg label="Video fit" value={c.fit ?? "cover"} onChange={(v) => updateClip(c.id, { fit: v })} items={[{ id: "cover", name: "Fill frame" }, { id: "contain", name: "Fit whole video" }]} />
                    </Field>
                    <Field label="Overlay caption (optional)">
                      <input className="field" value={c.caption ?? ""} placeholder="Words over this video clip…" onChange={(e) => updateClip(c.id, { caption: e.target.value })} />
                    </Field>
                    <Field label="Transition entering clip">
                      <Select<TransitionType> ariaLabel="Transition" value={line.transition ?? "cut"} onChange={(tx) => patchLine(i, { transition: tx })} options={TRANSITIONS.map((t) => ({ value: t, label: TX_NAMES[t] }))} />
                    </Field>
                    <div className="li-actions">
                      <button type="button" className="btn btn-sm" onClick={() => hearLine(i)}><Play size={14} /> Play clip</button>
                      <button type="button" className="btn btn-sm btn-icon" disabled={i === 0} onClick={() => shiftLine(i, -1)} title="Move earlier"><ArrowUp size={15} /></button>
                      <button type="button" className="btn btn-sm btn-icon" disabled={i >= parsed.lines.length - 1} onClick={() => shiftLine(i, 1)} title="Move later"><ArrowDown size={15} /></button>
                      <button type="button" className="btn btn-sm btn-icon li-del" onClick={() => removeLine(i)} title="Delete clip"><Trash2 size={15} /></button>
                    </div>
                  </div>
                );
              }

              // Title / Image / Outro Card Inspector
              if (span.clip && span.clip.kind === "card") {
                const c = span.clip;
                return (
                  <div className="grid gap-4" key={`card:${c.id}`}>
                    <div className="li-time">
                      <span>{clock(span.start)} – {clock(span.end)}</span>
                      <span>{c.duration.toFixed(1)} s card</span>
                    </div>
                    <Field label="Heading">
                      <input className="field" value={c.title ?? ""} onChange={(e) => updateClip(c.id, { title: e.target.value })} placeholder="Thanks for watching!" />
                    </Field>
                    <Field label="Subheading">
                      <input className="field" value={c.subtitle ?? ""} onChange={(e) => updateClip(c.id, { subtitle: e.target.value })} placeholder="Subscribe for part 2" />
                    </Field>
                    <div>
                      <label className="lbl" htmlFor="card-dur">Duration · {c.duration.toFixed(1)} s</label>
                      <input id="card-dur" type="range" min={1} max={12} step={0.5} value={c.duration} onChange={(e) => updateClip(c.id, { duration: Number(e.target.value) })} />
                    </div>
                    <div>
                      <span className="lbl">Card background</span>
                      <div className="flex flex-wrap items-center gap-2">
                        {CARD_COLORS.map((col) => (
                          <button key={col} type="button" className="dot" aria-pressed={c.bgColor === col} style={{ background: col }} onClick={() => updateClip(c.id, { bgColor: col })} />
                        ))}
                        <input type="color" value={c.bgColor || "#312e81"} onChange={(e) => updateClip(c.id, { bgColor: e.target.value })} style={{ width: 32, height: 28, padding: 0, border: "1px solid var(--line-2)", borderRadius: 6 }} />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" className="btn btn-sm" onClick={() => { clipTargetIdRef.current = c.id; clipImageFileRef.current?.click(); }}>
                        <ImagePlus size={14} /> {c.hasImage ? "Change image" : "Add card image"}
                      </button>
                      {c.hasImage && (
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => { void putClipMedia(c.id, null); updateClip(c.id, { hasImage: false }); }}>Remove image</button>
                      )}
                    </div>
                    <Field label="Transition entering card">
                      <Select<TransitionType> ariaLabel="Transition" value={line.transition ?? "cut"} onChange={(tx) => patchLine(i, { transition: tx })} options={TRANSITIONS.map((t) => ({ value: t, label: TX_NAMES[t] }))} />
                    </Field>
                    <div className="li-actions">
                      <button type="button" className="btn btn-sm" onClick={() => hearLine(i)}><Play size={14} /> Play card</button>
                      <button type="button" className="btn btn-sm btn-icon" disabled={i === 0} onClick={() => shiftLine(i, -1)} title="Move earlier"><ArrowUp size={15} /></button>
                      <button type="button" className="btn btn-sm btn-icon" disabled={i >= parsed.lines.length - 1} onClick={() => shiftLine(i, 1)} title="Move later"><ArrowDown size={15} /></button>
                      <button type="button" className="btn btn-sm btn-icon li-del" onClick={() => removeLine(i)} title="Delete card"><Trash2 size={15} /></button>
                    </div>
                  </div>
                );
              }

              // Dialogue Line Inspector
              const spokenProblem = languageProblems([line], project.language)[0];
              return (
                <div className="grid gap-4" key={`${project.language}:${i}:${line.row}:${line.text}:${line.caption}`}>
                  <div className="li-time">
                    <span>{clock(span.start)} – {clock(span.end)}</span>
                    <span>{(span.end - span.start).toFixed(1)} s{voices ? "" : " (estimated)"}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Speaker">
                      <Select<string> ariaLabel="Who says it" search value={line.speaker} onChange={(name) => patchLine(i, { speaker: name })} options={lineOptions} />
                    </Field>
                    <Field label="Mood">
                      <Select<string> ariaLabel="Mood" value={line.mood ?? "normal"} onChange={(m) => patchLine(i, { mood: m as Mood })} options={MOODS.map((m) => ({ value: m, label: MOOD_NAMES[m] }))} />
                    </Field>
                  </div>
                  <div>
                    <label className="lbl" htmlFor="li-said">Spoken words {project.language === "tanglish" || project.language === "tamil" ? "(Tamil letters)" : project.language === "hindi" || project.language === "hinglish" ? "(Hindi letters)" : ""}</label>
                    <textarea id="li-said" className="field" rows={3} defaultValue={line.text} onBlur={(e) => e.target.value.trim() !== line.text && patchLine(i, { text: e.target.value })} />
                    {spokenProblem && <p className="hint li-warn">This line is {spokenProblem.why} — the {language.name} voice will read it oddly.</p>}
                  </div>
                  <div>
                    <label className="lbl" htmlFor="li-sub">Subtitle <span className="li-opt">— optional override</span></label>
                    <input id="li-sub" className="field" defaultValue={line.caption === line.text ? "" : line.caption} onBlur={(e) => e.target.value.trim() !== (line.caption === line.text ? "" : line.caption) && patchLine(i, { caption: e.target.value })} />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Transition">
                      <Select<TransitionType> ariaLabel="Transition" value={line.transition ?? "cut"} onChange={(tx) => patchLine(i, { transition: tx })} options={TRANSITIONS.map((t) => ({ value: t, label: TX_NAMES[t] }))} />
                    </Field>
                    <Field label="Scene">
                      <Select<string> ariaLabel="Scene" placeholder="Keep current" value={line.bg ?? null} onChange={(bg) => patchLine(i, { bg })} options={sceneOptions} />
                    </Field>
                  </div>
                  <div>
                    <label className="lbl" htmlFor="li-pause">Pause before clip · {(line.pause ?? 0).toFixed(1)} s</label>
                    <input id="li-pause" type="range" min={0} max={4} step={0.1} value={line.pause ?? 0} onChange={(e) => patchLine(i, { pause: Number(e.target.value) })} />
                  </div>
                  {characters && (
                    <div className="grid gap-2">
                      <Field label="Hand pose">
                        <Select<string> ariaLabel="Hand pose" value={line.arm ?? "auto"} onChange={(a) => patchLine(i, { arm: a === "auto" ? "" : (a as Arm) })} options={[{ value: "auto", label: "Auto (matches mood)" }, ...ARMS.map((a) => ({ value: a, label: ARM_NAMES[a] }))]} />
                      </Field>
                      <Switch checked={line.lookCamera ?? isSingleChar} onChange={(v) => patchLine(i, { lookCamera: v })}>
                        Look directly at camera
                      </Switch>
                    </div>
                  )}
                  <div className="li-actions">
                    <button type="button" className="btn btn-sm" onClick={() => hearLine(i)}><Play size={14} /> Play clip</button>
                    <button type="button" className="btn btn-sm btn-icon" disabled={i === 0} onClick={() => shiftLine(i, -1)} aria-label="Move earlier" title="Move earlier"><ArrowUp size={15} /></button>
                    <button type="button" className="btn btn-sm btn-icon" disabled={i >= parsed.lines.length - 1} onClick={() => shiftLine(i, 1)} aria-label="Move later" title="Move later"><ArrowDown size={15} /></button>
                    <button type="button" className="btn btn-sm btn-icon" onClick={() => copyLine(i)} aria-label="Duplicate" title="Duplicate"><CopyPlus size={15} /></button>
                    <button type="button" className="btn btn-sm btn-icon li-del" onClick={() => removeLine(i)} aria-label="Delete clip" title="Delete clip"><Trash2 size={15} /></button>
                  </div>
                  <div className="li-nav">
                    <button type="button" className="btn btn-ghost btn-sm" disabled={i === 0} onClick={() => { selectLine(i - 1); player.seek(timeline.spans[i - 1].start + 0.01); }}>← Previous</button>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={i >= parsed.lines.length - 1} onClick={() => { selectLine(i + 1); player.seek(timeline.spans[i + 1].start + 0.01); }}>Next →</button>
                  </div>
                </div>
              );
            })()}

            {/* 5. CAST */}
            {tab === "cast" && (
              <div className="grid gap-4">
                {characters && (
                  <div className="card p-3" style={{ background: "var(--surface-2)" }}>
                    <Switch checked={project.singleCamera !== false} onChange={(v) => set("singleCamera", v)}>
                      Single character looks at camera
                    </Switch>
                    <p className="hint" style={{ margin: "4px 0 0" }}>When only 1 character is in a scene, they face the lens and speak directly to viewers.</p>
                  </div>
                )}
                {project.cast.length === 0 && <p className="hint">Names from your script appear here.</p>}
                {project.cast.map((member) => (
                  <div key={member.name} className="card grid gap-2 p-3" style={{ background: "var(--surface-2)", borderLeft: `3px solid ${speakerColor(member.name)}` }}>
                    <div className="flex items-center gap-3">
                      {characters ? <Avatar id={member.characterId} size={52} /> : <span className="voice-dot" style={{ background: speakerColor(member.name) }}><Mic size={18} /></span>}
                      <strong className="display" style={{ fontSize: 16, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{member.name}</strong>
                      <button type="button" className="btn btn-sm" disabled={busy || testing !== ""} onClick={() => testVoice(member)} title="Test this voice">
                        {testing === member.name ? <Loader2 size={14} className="animate-spin" /> : <Volume2 size={14} />} Test
                      </button>
                    </div>
                    {characters && <Select<string> ariaLabel={`Character for ${member.name}`} search value={member.characterId} onChange={(id) => setMember(member.name, { characterId: id, voice: characterById(id).voice })} options={characterOptions} leading={<Users size={16} style={{ opacity: 0.6, flex: "none" }} />} />}
                    <Select<string> ariaLabel={`Voice for ${member.name}`} search value={member.voice} onChange={(v) => setMember(member.name, { voice: v })} options={voiceOptions} leading={<AudioLines size={16} style={{ opacity: 0.6, flex: "none" }} />} />
                  </div>
                ))}
                {characters && (
                  <div>
                    <h3 className="display" style={{ fontSize: 16, marginBottom: 4 }}>Character library · {CHARACTERS.length}</h3>
                    <p className="hint" style={{ marginBottom: 10 }}>Tap a character to give them a line in the script.</p>
                    <div className="own-mini">
                      <b>Your own character</b>
                      <span>Design one with your own face, hair and outfit — coming soon.</span>
                      <FeatureVote feature="own-character" compact />
                    </div>
                    {STYLES.map((style) => (
                      <div key={style.id} style={{ marginBottom: 16 }}>
                        <p className="lbl" style={{ margin: "4px 0 8px" }}>{style.name}</p>
                        <div className="lib-grid">
                          {CHARACTERS.filter((c) => c.style === style.id).map((c) => {
                            const inVideo = project.cast.some((m) => m.characterId === c.id);
                            return (
                              <button key={c.id} type="button" className="lib-card" data-in={inVideo} onClick={() => insert(`${c.name}: `)} title={`${c.name} — ${c.blurb}. Voice: ${c.voice}`}>
                                <Avatar id={c.id} size={58} />
                                <b>{c.name}</b>
                                <small>{c.blurb}</small>
                                {inVideo && <span className="lib-badge">In video</span>}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 6. SCENE & ELEMENTS */}
            {tab === "scene" && (
              <div className="grid gap-4">
                <Field label="Video shape"><Seg label="Video shape" value={project.format} onChange={(v) => set("format", v)} items={FORMATS} /></Field>
                <div>
                  <span className="lbl">Background</span>
                  <div className="grid grid-cols-4 gap-2">
                    <button type="button" className="swatch" aria-pressed={project.background === "plain"} title="A plain colour screen" onClick={() => set("background", "plain")} style={{ background: project.plainColor }}>
                      <span>Plain colour</span>
                    </button>
                    {BACKGROUNDS.map((b) => (
                      <button key={b.id} type="button" className="swatch" aria-pressed={project.background === b.id} aria-label={b.name} title={b.name} onClick={() => set("background", b.id)} style={{ background: `linear-gradient(${b.swatch[0]} 0 66%, ${b.swatch[1]} 66%)` }}>
                        <span>{b.name}</span>
                      </button>
                    ))}
                    <button type="button" className="swatch" aria-pressed={project.background === "custom" && Boolean(assets.bgImage)} title="Use your own picture" onClick={() => (assets.bgImage ? set("background", "custom") : bgFileRef.current?.click())} style={{ background: "var(--surface-3)", color: "var(--muted)", display: "grid", placeItems: "center" }}>
                      <ImagePlus size={20} style={{ marginBottom: 12 }} />
                      <span>{assets.bgImage ? "Your picture" : "Picture"}</span>
                    </button>
                    <button type="button" className="swatch" aria-pressed={project.background === "video" && Boolean(assets.bgVideo)} title="Use your own video behind everything" onClick={() => (assets.bgVideo ? set("background", "video") : videoFileRef.current?.click())} style={{ background: "var(--surface-3)", color: "var(--muted)", display: "grid", placeItems: "center" }}>
                      <Film size={20} style={{ marginBottom: 12 }} />
                      <span>{assets.bgVideo ? "Your video" : "Video"}</span>
                    </button>
                  </div>
                  <input ref={bgFileRef} type="file" accept="image/*" hidden onChange={(e) => { void pickBackground(e.target.files?.[0]); e.target.value = ""; }} />
                  <input ref={videoFileRef} type="file" accept="video/*" hidden onChange={(e) => { void pickVideo(e.target.files?.[0]); e.target.value = ""; }} />
                  {loadingMedia && <p className="hint" style={{ marginTop: 8, display: "flex", gap: 6, alignItems: "center" }}><Loader2 size={14} className="animate-spin" /> {loadingMedia}</p>}
                  {project.background === "video" && assets.bgVideo && (
                    <div className="media-card">
                      <div className="media-head">
                        <Film size={16} />
                        <b title={assetNames.video}>{assetNames.video || "Your video"}</b>
                        <span>{clock(assets.bgVideo.duration || 0)}</span>
                      </div>
                      <div>
                        <label className="lbl" htmlFor="video-start">Start the video at · {(project.videoStart ?? 0).toFixed(1)} s</label>
                        <input id="video-start" type="range" min={0} max={Math.max(0, Math.floor(((assets.bgVideo.duration || 1) - 0.5) * 10) / 10)} step={0.1} value={project.videoStart ?? 0} onChange={(e) => set("videoStart", Number(e.target.value))} />
                      </div>
                      <div>
                        <label className="lbl" htmlFor="video-vol">Video&apos;s own sound · {assets.videoAudio ? `${Math.round((project.videoVolume ?? 0) * 100)}%` : "no sound"}</label>
                        <input id="video-vol" type="range" min={0} max={1} step={0.05} disabled={!assets.videoAudio} value={project.videoVolume ?? 0} onChange={(e) => set("videoVolume", Number(e.target.value))} />
                      </div>
                      <div className="flex gap-2">
                        <button type="button" className="btn btn-sm" onClick={() => videoFileRef.current?.click()}><Upload size={14} /> Change</button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={removeVideo}><Trash2 size={14} /> Remove</button>
                      </div>
                    </div>
                  )}
                  {project.background === "plain" && (
                    <div className="flex flex-wrap items-center gap-3" style={{ marginTop: 10 }}>
                      {PLAIN_COLORS.map(([c, name]) => (
                        <button key={c} type="button" className="dot" aria-pressed={project.plainColor === c} aria-label={`${name} screen`} title={name} style={{ background: c }} onClick={() => set("plainColor", c)} />
                      ))}
                      <input type="color" aria-label="Custom screen colour" value={project.plainColor} onChange={(e) => set("plainColor", e.target.value)} style={{ width: 34, height: 30, padding: 0, border: "1px solid var(--line-2)", borderRadius: 8, background: "none", cursor: "pointer" }} />
                    </div>
                  )}
                  {assets.bgImage && (
                    <p className="hint" style={{ marginTop: 6 }}>
                      {assetNames.bg} · <button type="button" className="link-btn" onClick={() => bgFileRef.current?.click()}>change picture</button>
                    </p>
                  )}
                </div>
                {characters && <Field label="Camera"><Seg label="Camera" value={project.camera} onChange={(v) => set("camera", v)} items={CAMERAS} /></Field>}
                {characters && (
                  <div>
                    <label className="lbl" htmlFor="char-size">Character size · {Math.round(project.charScale * 100)}%</label>
                    <input id="char-size" type="range" min={0.7} max={1.3} step={0.05} value={project.charScale} onChange={(e) => set("charScale", Number(e.target.value))} />
                  </div>
                )}
                <Field label="Colour filter">
                  <Seg label="Colour filter" value={project.filter ?? "none"} onChange={(v) => set("filter", v)} items={FILTERS} />
                </Field>
                <div>
                  <label className="lbl" htmlFor="badge">Corner sticker / badge</label>
                  <input id="badge" className="field" value={project.badge ?? ""} onChange={(e) => set("badge", e.target.value)} placeholder="PART 1" maxLength={20} />
                  <div className="flex flex-wrap gap-1 mt-2">
                    {BADGE_PRESETS.map((b) => (
                      <button key={b || "none"} type="button" className="btn btn-sm" style={{ minHeight: 24, fontSize: 11 }} onClick={() => set("badge", b)}>
                        {b || "None"}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="lbl" htmlFor="title">Title on the video</label>
                  <input id="title" className="field" value={project.title} onChange={(e) => set("title", e.target.value)} placeholder="Wait for the last line 😂" maxLength={80} />
                </div>
                <div>
                  <label className="lbl" htmlFor="handle">Channel name / watermark</label>
                  <input id="handle" className="field" value={project.handle} onChange={(e) => set("handle", e.target.value)} placeholder="@YourChannel" maxLength={40} />
                </div>
                <div>
                  <label className="lbl" htmlFor="endcard">End card (after last dialogue)</label>
                  <input id="endcard" className="field" value={project.endCard} onChange={(e) => set("endCard", e.target.value)} placeholder="Follow for more 😂" maxLength={40} />
                </div>
                <div className="grid">
                  {characters && <Switch checked={project.showNames} onChange={(v) => set("showNames", v)}>Name tags under characters</Switch>}
                  <Switch checked={project.punch} onChange={(v) => set("punch", v)}>Punch-line ending (zoom &amp; laughs)</Switch>
                  <Switch checked={project.progressBar} onChange={(v) => set("progressBar", v)}>Progress bar at the bottom</Switch>
                </div>
              </div>
            )}

            {/* 7. CAPTIONS */}
            {tab === "captions" && (
              <div className="grid gap-4">
                <Field label="Style"><Seg label="Caption style" value={project.subtitleStyle} onChange={(v) => set("subtitleStyle", v)} items={SUB_STYLES} /></Field>
                <Field label="Position"><Seg label="Caption position" value={project.subtitlePosition} onChange={(v) => set("subtitlePosition", v)} items={SUB_POSITIONS} /></Field>
                <div>
                  <label className="lbl" htmlFor="sub-size">Size · {Math.round(project.subtitleSize * 100)}%</label>
                  <input id="sub-size" type="range" min={0.7} max={1.4} step={0.05} value={project.subtitleSize} onChange={(e) => set("subtitleSize", Number(e.target.value))} />
                </div>
                <div>
                  <span className="lbl">Highlight colour</span>
                  <div className="flex flex-wrap items-center gap-3">
                    {HIGHLIGHTS.map((c) => (
                      <button key={c} type="button" className="dot" aria-pressed={project.highlight === c} aria-label={`Highlight colour ${c}`} style={{ background: c }} onClick={() => set("highlight", c)} />
                    ))}
                    <input type="color" aria-label="Custom highlight colour" value={project.highlight} onChange={(e) => set("highlight", e.target.value)} style={{ width: 34, height: 30, padding: 0, border: "1px solid var(--line-2)", borderRadius: 8, background: "none", cursor: "pointer" }} />
                  </div>
                </div>
                <Switch checked={project.upper} onChange={(v) => set("upper", v)}>ALL CAPS (English letters)</Switch>
                <p className="hint">To show different words from what is spoken, write <code>Name: spoken | subtitle</code>.</p>
              </div>
            )}

            {/* 8. AUDIO */}
            {tab === "audio" && (
              <div className="grid gap-4">
                <Field label="Music">
                  <Select<MusicId> ariaLabel="Music" value={project.music} onChange={(v) => (v === "custom" && !assets.music ? musicFileRef.current?.click() : set("music", v))} options={MUSIC} leading={<Music size={16} style={{ opacity: 0.6, flex: "none" }} />} />
                </Field>
                <input ref={musicFileRef} type="file" accept="audio/*" hidden onChange={(e) => { void pickMusic(e.target.files?.[0]); e.target.value = ""; }} />
                {project.music !== "custom" && (
                  <button type="button" className="btn" onClick={() => musicFileRef.current?.click()}><Upload size={16} /> Add your own music</button>
                )}
                {loadingMedia && <p className="hint" style={{ display: "flex", gap: 6, alignItems: "center", margin: 0 }}><Loader2 size={14} className="animate-spin" /> {loadingMedia}</p>}
                {project.music === "custom" && (
                  <div className="media-card">
                    <div className="media-head">
                      <Music size={16} />
                      <b title={assetNames.music}>{assets.music ? assetNames.music || "Your music" : "No file yet"}</b>
                      {assets.music && <span>{clock(assets.music.length / MIX_RATE)}</span>}
                    </div>
                    {assets.music && (
                      <div>
                        <label className="lbl" htmlFor="music-start">Start music at · {(project.musicStart ?? 0).toFixed(1)} s</label>
                        <input id="music-start" type="range" min={0} max={Math.max(0, Math.floor((assets.music.length / MIX_RATE - 1) * 10) / 10)} step={0.1} value={project.musicStart ?? 0} onChange={(e) => set("musicStart", Number(e.target.value))} />
                      </div>
                    )}
                    <button type="button" className="btn btn-sm" onClick={() => musicFileRef.current?.click()}><Upload size={14} /> {assets.music ? "Change music" : "Choose audio file"}</button>
                  </div>
                )}
                <div>
                  <label className="lbl" htmlFor="music-vol">Music loudness · {Math.round(project.musicVolume * 100)}%</label>
                  <input id="music-vol" type="range" min={0} max={1} step={0.05} value={project.musicVolume} disabled={project.music === "none"} onChange={(e) => set("musicVolume", Number(e.target.value))} />
                </div>
                <Switch checked={project.duck ?? false} onChange={(v) => set("duck", v)}>Music quieter while someone speaks</Switch>
                <div>
                  <label className="lbl" htmlFor="gap">Pause between clips · {project.lineGap.toFixed(2)} s</label>
                  <input id="gap" type="range" min={0.05} max={1} step={0.05} value={project.lineGap} onChange={(e) => set("lineGap", Number(e.target.value))} />
                </div>
                <Switch checked={project.sfx} onChange={(v) => set("sfx", v)}>Sound effects (pops, ba-dum-tss)</Switch>
                <Field label="Voice recording">
                  <Select<Project["voiceMode"]> ariaLabel="Voice recording" value={project.voiceMode} onChange={(v) => set("voiceMode", v)} options={[{ value: "batch", label: "Conversation", hint: "Fewer requests, natural" }, { value: "line", label: "Line by line", hint: "One request per line" }]} />
                </Field>
                <button type="button" className="btn" onClick={() => { void clearVoices(); setVoiced(null); }}>Forget recorded voices</button>
              </div>
            )}

            {/* 9. API KEY */}
            {tab === "key" && (
              <div className="grid gap-4">
                <p style={{ color: "var(--muted)" }}>
                  The voices are made by Google&apos;s Gemini with <b style={{ color: "var(--fg)" }}>your own free key</b>.
                </p>
                <a className="btn" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer"><KeyRound size={16} /> Get a key from Google AI Studio ↗</a>
                <div>
                  <div className="flex items-center justify-between" style={{ marginBottom: 6 }}>
                    <span className="lbl" style={{ margin: 0 }}>Your keys{keys.length ? ` · ${keys.length}` : ""}</span>
                    {keys.length > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowKey((s) => !s)}>{showKey ? "Hide" : "Show"}</button>}
                  </div>
                  {keys.length === 0 && <p className="hint" style={{ margin: "0 0 8px" }}>No key yet. Paste one below.</p>}
                  <ul className="key-list">
                    {keys.map((k, i) => {
                      const r = keyReport(k);
                      const allResting = r.tts !== undefined && r.tts > 0 && r.ttsResting >= r.tts;
                      const state = r.dead ? "dead" : allResting ? "rest" : r.tts !== undefined ? "ok" : "new";
                      const back = r.backAt ? new Date(r.backAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
                      const text = r.dead ? r.dead : allResting ? `Resting till ${back}` : r.tts !== undefined ? `Works · ${r.tts} voice + ${r.text} text models` : "Not checked yet";
                      return (
                        <li key={k} className="key-row" data-state={state}>
                          <span className="key-n">{i + 1}</span>
                          <div className="key-main">
                            <code>{showKey ? k : mask(k)}</code>
                            <small><i aria-hidden="true" />{text}</small>
                          </div>
                          <button type="button" className="btn btn-ghost btn-sm btn-icon" style={{ width: 30 }} onClick={() => removeKey(k)} aria-label="Remove key"><X size={15} /></button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <div>
                  <label className="lbl" htmlFor="key">{keys.length ? "Add another key" : "Paste your key"}</label>
                  <div className="flex gap-2">
                    <input
                      id="key"
                      className="field"
                      style={{ fontFamily: "ui-monospace, monospace" }}
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      value={newKey}
                      onChange={(e) => setNewKey(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addKeys(); } }}
                      placeholder="AIza…"
                    />
                    <button type="button" className="btn btn-teal" disabled={!newKey.trim()} onClick={addKeys}><Plus size={16} /> Add</button>
                  </div>
                </div>
                {keys.length > 0 && <button type="button" className="btn" onClick={() => void testKeys()}><RefreshCw size={15} /> Check all keys</button>}
                {keyState && <p className={`note ${keyState.ok ? "note-ok" : "note-error"}`} role="status">{keyState.text}</p>}
              </div>
            )}

            {/* 10. EXPORT */}
            {tab === "export" && (
              <div className="grid gap-4">
                <Field label="Quality"><Select<Quality> ariaLabel="Video quality" value={quality} onChange={setQuality} options={QUALITIES} /></Field>
                <Field label="Frames per second"><Seg label="Frames per second" value={fps} onChange={setFps} items={[{ id: 30, name: "30 fps" }, { id: 60, name: "60 fps" }]} /></Field>
                <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={() => exportVideo(false)}>
                  <Download size={18} /> {!dialogueLines.length || voices ? "Export & Save MP4" : "Record voice & export MP4"}
                </button>
                {dialogueLines.length > 0 && !voices && (
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => exportVideo(true)}>Export a silent draft instead</button>
                )}
                {video && !busy && (
                  <div className="grid gap-3">
                    {video.sig !== projectSig && <p className="note note-info">You changed something since this video was made — export again to update it.</p>}
                    <video src={video.url} controls playsInline style={{ width: "100%", maxHeight: 280, borderRadius: 12, border: "1px solid var(--line-2)", background: "#000" }} />
                    <button type="button" className="btn btn-teal btn-lg" onClick={() => download(video.blob, `${fileName}.${video.ext}`)}>
                      <Download size={18} /> Download {video.ext.toUpperCase()} · {(video.blob.size / 1_048_576).toFixed(1)} MB
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" className="btn btn-sm" onClick={() => download(new Blob([toSrt(timeline)], { type: "text/plain" }), `${fileName}.srt`)}><Captions size={14} /> Subtitles .srt</button>
                      <button type="button" className="btn btn-sm" onClick={aiMeta}><Sparkles size={14} /> Title &amp; tags</button>
                    </div>
                    <div className="flow-card">
                      <div>
                        <b>Upload &amp; schedule on YouTube</b>
                        <p>{embedded ? "Add this video to Ready to Post." : <>Send to <a href={UTUBEFLOW_URL} target="_blank" rel="noopener noreferrer">UTubeFlow</a> — no re-upload needed.</>}</p>
                      </div>
                      <button type="button" className="btn btn-primary" disabled={flow.state === "opening" || flow.state === "linked"} onClick={sendToFlow}>
                        {flow.state === "opening" || flow.state === "linked" ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />} {embedded ? "Add to Ready to Post" : "Send to UTubeFlow"}
                      </button>
                      {flow.text && <p className={`note ${flow.state === "error" ? "note-error" : flow.state === "done" ? "note-ok" : "note-info"}`} style={{ margin: 0 }}>{flow.text}</p>}
                    </div>
                  </div>
                )}
                {meta && (
                  <div className="grid gap-3">
                    {([["Title", meta.title], ["Description", meta.description], ["Tags", meta.tags.join(", ")]] as const).map(([name, text]) => (
                      <div key={name}>
                        <div className="flex items-center justify-between" style={{ marginBottom: 4 }}>
                          <span className="lbl" style={{ margin: 0 }}>{name}</span>
                          <button type="button" className="btn btn-sm" onClick={() => void navigator.clipboard?.writeText(text)}>Copy</button>
                        </div>
                        <p className="note" style={{ whiteSpace: "pre-wrap", fontSize: 13.5, maxHeight: 140, overflow: "auto", margin: 0 }}>{text}</p>
                      </div>
                    ))}
                  </div>
                )}
                <div style={{ borderTop: "1px solid var(--line)", paddingTop: 14 }}>
                  <span className="lbl">Project backup file</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" className="btn btn-sm" onClick={() => download(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }), `${fileName}.videomaker.json`)}><Save size={14} /> Export JSON</button>
                    <button type="button" className="btn btn-sm" onClick={() => projectFileRef.current?.click()}><FolderOpen size={14} /> Import JSON</button>
                  </div>
                  <input ref={projectFileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { void openProject(e.target.files?.[0]); e.target.value = ""; }} />
                </div>
              </div>
            )}
          </section>
        )}

        {/* Center Canvas Workspace + Canva Bottom Timeline */}
        <main className="ed-main">
          {/* Contextual Canva Top Strip over Canvas */}
          <div className="ed-cast cv-context-bar" aria-label="Quick stage controls">
            {!drawerOpen && (
              <button type="button" className="btn btn-sm btn-ghost btn-icon" onClick={() => setDrawerOpen(true)} title="Open tools panel" aria-label="Open tools panel">
                <PanelLeftOpen size={16} />
              </button>
            )}
            <span className="ed-cast-lbl">{characters ? "Cast" : "Voices"}</span>
            {project.cast.map((m) => (
              <button key={m.name} type="button" className="cast-chip" onClick={() => { setTab("cast"); setDrawerOpen(true); }} title={`${m.name}: change character or voice`}>
                {characters ? <Avatar id={m.characterId} size={28} /> : <span className="cast-dot" style={{ background: speakerColor(m.name) }} />}
                <span>
                  <b>{m.name}</b>
                  <small>{characters ? `${characterById(m.characterId).name} · ` : ""}{m.voice}</small>
                </span>
              </button>
            ))}

            <div className="cv-stage-pills">
              {isSingleChar && (
                <button
                  type="button"
                  className="cv-pill-btn"
                  data-on={project.singleCamera !== false}
                  onClick={() => set("singleCamera", project.singleCamera === false)}
                  title="Single character faces & speaks straight to camera"
                >
                  <Eye size={13} /> Camera Eye-Contact
                </button>
              )}
              <button type="button" className="cv-pill-btn" data-on={safeZones} onClick={() => setSafeZones((s) => !s)} title="Toggle Shorts/Reels UI safe-zone guides">
                Safe Zones
              </button>
              <button type="button" className="cv-pill-btn" onClick={() => { setTab("scene"); setDrawerOpen(true); }} title="Change background & camera">
                <Clapperboard size={13} /> {project.format}
              </button>
            </div>
          </div>

          {/* Canvas Preview Stage — clean & unobstructed */}
          <div className="ed-stage cv-stage" ref={stageWrapRef}>
            <div className="cv-canvas-frame">
              <canvas ref={player.canvasRef} width={player.width} height={player.height} onClick={playOrVoice} role="img" aria-label="Video preview. Press to play or pause." />
              {safeZones && (
                <div className="cv-safe-zone" aria-hidden="true">
                  <div className="cv-safe-right" />
                  <div className="cv-safe-bottom">Safe zone (Shorts / Reels UI)</div>
                </div>
              )}
            </div>
          </div>

          {/* Transport Controls */}
          <div className="ed-transport">
            <span className="tp-time">
              {clock(player.time)} <span>/ {clock(timeline.duration)}</span>
            </span>
            <div className="tp-ctrls">
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => jump(-1)} aria-label="Previous clip" title="Previous clip"><SkipBack size={17} /></button>
              <button type="button" className="tp-play" onClick={playOrVoice} aria-label={player.playing ? "Pause" : "Play"} title="Play / pause (Space)">
                {player.playing ? <Pause size={19} /> : <Play size={19} style={{ marginLeft: 2 }} />}
              </button>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => jump(1)} aria-label="Next clip" title="Next clip"><SkipForward size={17} /></button>
              <button type="button" className={`btn btn-ghost btn-icon ${loopPlay ? "cv-active-icon" : ""}`} onClick={() => setLoopPlay((l) => !l)} aria-pressed={loopPlay} title="Loop playback"><Repeat size={15} /></button>
              <button type="button" className="btn btn-ghost btn-icon hidden sm:grid" onClick={() => void stageWrapRef.current?.requestFullscreen?.()} title="Fullscreen preview" aria-label="Fullscreen preview"><Maximize2 size={15} /></button>
              {dialogueLines.length > 0 && !voices && (
                <button
                  type="button"
                  className={`cv-pill-btn hidden md:inline-flex ${freeVoice ? "" : ""}`}
                  data-on={freeVoice}
                  onClick={() => setFreeVoice((f) => !f)}
                  title="Free built-in browser voice (works with no API key)"
                >
                  <Volume2 size={13} /> Free Voice {freeVoice ? "ON" : "OFF"}
                </button>
              )}
            </div>
            <div className="tp-now" aria-live="off">
              {currentSpan ? (
                <>
                  <i style={{ background: currentSpan.clip ? "#0D9488" : speakerColor(currentSpan.line.speaker) }} />
                  <b>{currentSpan.clip ? currentSpan.clip.name : currentSpan.line.speaker}</b>
                  <span>{currentSpan.clip ? (currentSpan.clip.title || currentSpan.clip.caption || "Media clip") : currentSpan.line.caption}</span>
                </>
              ) : null}
            </div>
          </div>

          {/* Canva Bottom Timeline with always-visible "+" Clip Adder at the end */}
          <CanvaTimeline
            timeline={timeline}
            time={player.time}
            onSeek={player.seek}
            project={project}
            colorOf={speakerColor}
            characters={characters}
            selected={tab === "line" ? selected : null}
            onSelect={selectLine}
            onOpen={(t) => { setSelected(null); setTab(t); setDrawerOpen(true); }}
            onAddClip={handleAddClip}
            onMoveClip={shiftLine}
            onDuplicateClip={copyLine}
            onSplitClip={(idx) => void splitClip(idx)}
            onDeleteClip={removeLine}
            onCycleTransition={cycleTransition}
            videoName={assetNames.video}
            musicLabel={musicLabel}
          />
        </main>
        <EditorAds />
      </div>

      {/* New Video Wizard ("Make with New Video" + AI/Copy-Paste + Key Connection + Voice Generation) */}
      {newDlg.open && (() => {
        const writingNew = status.phase === "writing";
        const newPasteCleaned = cleanPastedScript(newDlg.pasted);
        const newPasteLines = parseScript(newPasteCleaned.script).lines;
        const newDraftLines = parseScript(newDlg.draftScript).lines;
        return (
          <div className="dlg-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !writingNew) setNewDlg((d) => ({ ...d, open: false })); }}>
            <div className="dlg cv-new-dlg" role="dialog" aria-modal="true" aria-labelledby="new-vid-title">
              <header className="dlg-head">
                <span className="ed-panel-icon" aria-hidden="true"><Plus size={18} /></span>
                <div>
                  <h2 id="new-vid-title">Create a New Video</h2>
                  <p>Pick a template, write with AI, or copy &amp; paste a script — then connect your key &amp; generate voices right away.</p>
                </div>
                <button type="button" className="btn btn-ghost btn-icon" disabled={writingNew} onClick={() => setNewDlg((d) => ({ ...d, open: false }))} aria-label="Close"><X size={18} /></button>
              </header>

              <div className="dlg-body">
                <div>
                  <label className="lbl" htmlFor="nv-title">Video Title (optional)</label>
                  <input id="nv-title" className="field" value={newDlg.title} onChange={(e) => setNewDlg((d) => ({ ...d, title: e.target.value }))} placeholder="My new reel…" maxLength={80} />
                </div>

                <LanguageScriptPicker
                  label="Voice & Subtitle Language"
                  value={newDlg.language}
                  disabled={writingNew}
                  onChange={(v) => setNewDlg((d) => ({ ...d, language: v }))}
                />

                {(() => {
                  const previewSample = templatesForLanguage(newDlg.language).find((t) => t.id === newDlg.templateId) ?? SAMPLES[newDlg.language];
                  const firstLine = parseScript(previewSample.script).lines.find((l) => !l.clipId);
                  const langLabel = LANGUAGES.find((l) => l.id === newDlg.language)?.name ?? newDlg.language;
                  return (
                    <div className="cv-preview-strip">
                      <div>
                        <b>{langLabel} Sample Preview · {previewSample.title}</b>
                        <small>{firstLine ? `${firstLine.speaker}: ${firstLine.caption}` : previewSample.title}</small>
                      </div>
                      <button type="button" className="btn btn-sm" onClick={() => previewLanguageVoice(newDlg.language)} title="Hear sample voice for this language before creating">
                        <Volume2 size={14} /> Preview Voice
                      </button>
                    </div>
                  );
                })()}

                <Field label="Video Format">
                  <Seg label="Video format" value={newDlg.format} onChange={(v) => setNewDlg((d) => ({ ...d, format: v }))} items={FORMATS} />
                </Field>

                {/* Script Creation Method: Template | AI Write | Copy & Paste */}
                <div>
                  <span className="lbl">How do you want to create the script?</span>
                  <div className="cv-src-tabs" role="tablist" aria-label="Script source">
                    <button type="button" role="tab" aria-selected={newDlg.source === "template"} onClick={() => setNewDlg((d) => ({ ...d, source: "template", error: "" }))}>
                      <LayoutTemplate size={15} />
                      <span><b>Template</b><small>Ready scenes</small></span>
                    </button>
                    <button type="button" role="tab" aria-selected={newDlg.source === "gemini"} onClick={() => setNewDlg((d) => ({ ...d, source: "gemini", error: "" }))}>
                      <Sparkles size={15} />
                      <span><b>AI Write</b><small>Gemini script</small></span>
                    </button>
                    <button type="button" role="tab" aria-selected={newDlg.source === "paste"} onClick={() => setNewDlg((d) => ({ ...d, source: "paste", error: "" }))}>
                      <Copy size={15} />
                      <span><b>Copy &amp; Paste</b><small>ChatGPT / Claude</small></span>
                    </button>
                  </div>
                </div>

                {newDlg.source === "template" && (
                  <div className="cv-tpl-grid">
                    {templatesForLanguage(newDlg.language).map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        className="cv-tpl-card"
                        data-sel={newDlg.templateId === tpl.id}
                        onClick={() => setNewDlg((d) => ({ ...d, templateId: tpl.id, format: tpl.format }))}
                      >
                        <span className="cv-tpl-badge">{tpl.badge}</span>
                        <b>{tpl.name}</b>
                        <small>{tpl.title} · {tpl.desc}</small>
                      </button>
                    ))}
                  </div>
                )}

                {newDlg.source === "gemini" && (
                  <div className="grid gap-3">
                    <div>
                      <label className="lbl" htmlFor="nv-topic">What is the video about?</label>
                      <textarea id="nv-topic" className="field" rows={2} value={newDlg.topic} disabled={writingNew} onChange={(e) => setNewDlg((d) => ({ ...d, topic: e.target.value }))} placeholder="A solo creator explaining 3 smart phone tricks straight to the camera" />
                    </div>
                    <div className="dlg-grid dlg-grid-3">
                      <Field label="Tone"><Select<string> ariaLabel="Tone" value={newDlg.tone} onChange={(v) => setNewDlg((d) => ({ ...d, tone: v }))} options={TONES} /></Field>
                      <Field label="Lines"><Select<number> ariaLabel="Lines" value={newDlg.lines} onChange={(v) => setNewDlg((d) => ({ ...d, lines: v }))} options={[4, 5, 6, 8, 10, 12].map((n) => ({ value: n, label: `${n} lines` }))} /></Field>
                      <Field label="Characters"><Select<number> ariaLabel="People" value={newDlg.people} onChange={(v) => setNewDlg((d) => ({ ...d, people: v }))} options={[1, 2, 3, 4].map((n) => ({ value: n, label: n === 1 ? "1 (Camera)" : `${n} people` }))} /></Field>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" className="btn btn-sm btn-primary" disabled={writingNew} onClick={() => void generateNewDlgScript()}>
                        {writingNew ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                        {newDlg.draftScript ? "Regenerate script" : `Write script in ${LANGUAGES.find((l) => l.id === newDlg.language)?.name ?? "Tanglish"}`}
                      </button>
                      {writingNew && <button type="button" className="btn btn-sm" onClick={() => abortRef.current?.abort()}><Square size={12} /> Stop</button>}
                    </div>
                    {writingNew && (
                      <div className="ai-live">
                        <div className="ai-live-head"><Loader2 size={14} className="animate-spin" /><span>Writing…</span></div>
                        <pre>{aiLive || " "}</pre>
                      </div>
                    )}
                    {!writingNew && newDlg.draftScript && (
                      <div>
                        <div className="script-head">
                          <span className="lbl">Generated script ({newDraftLines.length} lines — editable)</span>
                        </div>
                        <textarea className="field script-area" style={{ minHeight: 120 }} rows={5} value={newDlg.draftScript} onChange={(e) => setNewDlg((d) => ({ ...d, draftScript: e.target.value }))} />
                      </div>
                    )}
                  </div>
                )}

                {newDlg.source === "paste" && (
                  <div className="grid gap-3">
                    <div>
                      <label className="lbl" htmlFor="nv-paste-topic">1. Optional idea (to copy an exact AI prompt)</label>
                      <div className="flex gap-2">
                        <input id="nv-paste-topic" className="field" value={newDlg.topic} onChange={(e) => setNewDlg((d) => ({ ...d, topic: e.target.value }))} placeholder="Topic for ChatGPT / Claude / Gemini…" />
                        <button
                          type="button"
                          className={`btn btn-sm ${newDlg.copied ? "" : "btn-primary"}`}
                          onClick={async () => {
                            const ok = await copyText(scriptPrompt(newDlgAsk(), true));
                            setNewDlg((d) => ({ ...d, copied: ok }));
                          }}
                        >
                          {newDlg.copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy prompt</>}
                        </button>
                      </div>
                      <div className="ai-links" style={{ marginTop: 8 }}>
                        {OTHER_AIS.map((o) => (
                          <a
                            key={o.name}
                            className="btn btn-sm"
                            href={o.url(scriptPrompt(newDlgAsk(), true))}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => void copyText(scriptPrompt(newDlgAsk(), true))}
                          >
                            {o.name} <ExternalLink size={13} />
                          </a>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="lbl" htmlFor="nv-paste">2. Paste your script or AI reply here</label>
                      <textarea
                        id="nv-paste"
                        className="field"
                        rows={5}
                        spellCheck={false}
                        value={newDlg.pasted}
                        onChange={(e) => setNewDlg((d) => ({ ...d, pasted: e.target.value, error: "" }))}
                        placeholder={"[bg: office]\nYouTuber (happy): Hello friends!\nMeena: Welcome back!"}
                      />
                      {newDlg.pasted.trim() && (
                        newPasteLines.length > 0 ? (
                          <p className="ai-check" data-ok="true" style={{ marginTop: 6 }}>
                            <Check size={14} /> {newPasteLines.length} lines ready · {[...new Set(newPasteLines.map((l) => l.speaker))].join(", ")}
                          </p>
                        ) : (
                          <p className="ai-check" style={{ marginTop: 6 }}>No lines detected yet — write like <code>Name: words</code></p>
                        )
                      )}
                    </div>
                  </div>
                )}

                {/* Inline Gemini Key Connection & Free Voice Info Box */}
                <div className="cv-key-box" data-ok={keys.length > 0}>
                  <div className="cv-key-box-head">
                    <KeyRound size={16} />
                    <div>
                      <b>{keys.length > 0 ? `Gemini Key Connected (${keys.length})` : "Free Voice Active · Optional Gemini Key"}</b>
                      <small>
                        {keys.length > 0
                          ? "All lines can use Free Browser Voice immediately or Gemini AI Voices for MP4 export."
                          : "Every character speaks with the free built-in browser voice by default. Connect a Gemini key anytime for AI voices in MP4 exports."}
                      </small>
                    </div>
                    <a className="btn btn-sm" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Get key ↗</a>
                  </div>
                  <div className="flex gap-2" style={{ marginTop: 8 }}>
                    <input
                      className="field"
                      style={{ fontFamily: "ui-monospace, monospace" }}
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      value={newDlg.keyInput}
                      onChange={(e) => setNewDlg((d) => ({ ...d, keyInput: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void saveNewDlgKey(); } }}
                      placeholder={keys.length > 0 ? "Add another key (optional)…" : "Optional: paste AIza… Gemini key here"}
                    />
                    <button type="button" className="btn btn-sm btn-teal" onClick={() => void saveNewDlgKey()}>
                      {newDlg.keyInput.trim() ? "Save & Test Key" : "Check Key"}
                    </button>
                  </div>
                  {newDlg.keyMsg && (
                    <p className={`note ${newDlg.keyMsg.ok ? "note-ok" : "note-error"}`} style={{ marginTop: 8, marginBottom: 0 }}>
                      {newDlg.keyMsg.text}
                    </p>
                  )}
                </div>

                {newDlg.error && <p className="note note-error" role="alert" style={{ margin: 0 }}>{newDlg.error}</p>}
              </div>

              <footer className="dlg-foot">
                <button type="button" className="btn btn-ghost" disabled={writingNew} onClick={() => setNewDlg((d) => ({ ...d, open: false }))}>Cancel</button>
                <span className="dlg-spacer" />
                {keys.length > 0 ? (
                  <>
                    <button type="button" className="btn" disabled={writingNew} onClick={() => createNewVideo({ title: newDlg.title, format: newDlg.format, language: newDlg.language, withVoice: false })}>
                      <Play size={15} /> Free Voice Preview
                    </button>
                    <button type="button" className="btn btn-accent" disabled={writingNew} onClick={() => createNewVideo({ title: newDlg.title, format: newDlg.format, language: newDlg.language, withVoice: true })}>
                      <Mic size={16} /> Create &amp; Play AI Voice
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn btn-accent" disabled={writingNew} onClick={() => createNewVideo({ title: newDlg.title, format: newDlg.format, language: newDlg.language, withVoice: false })}>
                    <Play size={15} /> Create &amp; Play (Free Voice)
                  </button>
                )}
              </footer>
            </div>
          </div>
        );
      })()}

      {/* AI Script Dialog */}
      {ai.open && (() => {
        const writing = status.phase === "writing";
        const review = ai.stage === "review";
        const live = (
          <div className="ai-live" role="status" aria-live="polite">
            <div className="ai-live-head">
              <Loader2 size={15} className="animate-spin" />
              <span>{aiLive ? "Writing…" : "Gemini is thinking…"}</span>
              {aiLive && <span className="ai-live-count">{parseScript(cleanPastedScript(aiLive).script).lines.length} lines</span>}
            </div>
            <pre>{aiLive || " "}</pre>
          </div>
        );
        return (
          <div className="dlg-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !writing) closeAi(); }}>
            <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="ai-title">
              <header className="dlg-head">
                <span className="ed-panel-icon" aria-hidden="true">{review ? <Check size={18} /> : <Sparkles size={18} />}</span>
                <div>
                  <h2 id="ai-title">{review ? "Check the script" : "Write the script with AI"}</h2>
                  <p>{review ? "Read it, fix anything, then apply to your timeline." : "Pick the language and topic — preview the script before applying."}</p>
                </div>
                <button type="button" className="btn btn-ghost btn-icon" onClick={closeAi} aria-label="Close"><X size={18} /></button>
              </header>

              {!review ? (
                <div className="dlg-body">
                  <LanguageScriptPicker
                    label="Voice & Subtitle Language"
                    value={project.language}
                    disabled={writing}
                    onChange={(v) => switchLanguage(v, false)}
                  />
                  <div>
                    <label className="lbl" htmlFor="ai-topic">What is the video about?</label>
                    <textarea id="ai-topic" ref={aiTopicRef} className="field" rows={2} value={ai.topic} disabled={writing} onChange={(e) => setAi({ ...ai, topic: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && ai.via === "gemini") { e.preventDefault(); void aiScript(); } }} placeholder="A creator sharing 3 productivity tips straight to the camera" />
                  </div>
                  <div className="dlg-grid dlg-grid-3">
                    <Field label="Tone"><Select<string> ariaLabel="Tone" value={ai.tone} onChange={(v) => setAi({ ...ai, tone: v })} options={TONES} /></Field>
                    <Field label="Lines"><Select<number> ariaLabel="Number of lines" value={ai.lines} onChange={(v) => setAi({ ...ai, lines: v })} options={[4, 5, 6, 8, 10, 12, 16, 20].map((n) => ({ value: n, label: `${n} lines` }))} /></Field>
                    <Field label="People">
                      {keepCast ? (
                        <div className="sel-btn" aria-disabled="true"><span className="sel-text">{project.cast.length} (current)</span></div>
                      ) : (
                        <Select<number> ariaLabel="Number of people" value={ai.people} onChange={(v) => setAi({ ...ai, people: v })} options={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: n === 1 ? "1 person (Camera)" : `${n} people` }))} />
                      )}
                    </Field>
                  </div>
                  {project.cast.length > 0 && (
                    <div>
                      <span className="lbl">Who&apos;s in it</span>
                      <Seg<string> label="Who's in it" value={ai.pick ? "pick" : "keep"} onChange={(v) => setAi({ ...ai, pick: v === "pick" })} items={[{ id: "pick", name: "AI picks who fits" }, { id: "keep", name: `Keep ${project.cast.map((c) => c.name).join(", ")}` }]} />
                    </div>
                  )}
                  <div className="dlg-tabs" role="tablist" aria-label="Which AI writes it">
                    <button type="button" role="tab" aria-selected={ai.via === "gemini"} disabled={writing} onClick={() => { setAi({ ...ai, via: "gemini" }); setAiError(""); }}>
                      <Sparkles size={16} />
                      <span><b>Gemini</b><small>Writes it here, with your key</small></span>
                    </button>
                    <button type="button" role="tab" aria-selected={ai.via === "paste"} disabled={writing} onClick={() => { setAi({ ...ai, via: "paste" }); setAiError(""); }}>
                      <Copy size={16} />
                      <span><b>Copy &amp; paste</b><small>ChatGPT, Claude or any AI</small></span>
                    </button>
                  </div>
                  {ai.via === "gemini" ? (
                    writing ? live : null
                  ) : (
                    <ol className="ai-steps">
                      <li>
                        <div className="ai-step-head">
                          <b>Copy the prompt and send it to any AI</b>
                          <button type="button" className={`btn btn-sm ${copied ? "" : "btn-primary"}`} onClick={() => void copyPrompt()}>
                            {copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy prompt</>}
                          </button>
                        </div>
                        <div className="ai-links">
                          {OTHER_AIS.map((o) => (
                            <a key={o.name} className="btn btn-sm" href={ai.topic.trim() ? o.url(scriptPrompt(aiAsk(), true)) : undefined} target="_blank" rel="noopener noreferrer" onClick={(e) => { if (!ai.topic.trim()) e.preventDefault(); void copyPrompt(); }}>
                              {o.name} <ExternalLink size={13} />
                            </a>
                          ))}
                        </div>
                      </li>
                      <li>
                        <label className="ai-step-head" htmlFor="ai-paste"><b>Paste its reply here</b></label>
                        <textarea id="ai-paste" className="field" rows={5} spellCheck={false} value={ai.pasted} onChange={(e) => { setAi({ ...ai, pasted: e.target.value }); setAiError(""); }} placeholder={"[bg: office]\nYouTuber (happy): Hello friends!"} />
                        {ai.pasted.trim() && (pastedLines.length ? <p className="ai-check" data-ok="true"><Check size={14} /> {pastedLines.length} lines</p> : <p className="ai-check">No lines found yet</p>)}
                      </li>
                    </ol>
                  )}
                  {aiErrorNote}
                </div>
              ) : (
                <div className="dlg-body">
                  <div className="rv-summary">
                    <span><b>{draftLines.length}</b> lines</span>
                    <span>about <b>{Math.round(buildTimeline(draftLines, project, null).duration)}</b> s</span>
                    <span>Voice: <b>{language.name}</b></span>
                  </div>
                  {writing ? live : draftProblems.length ? (
                    <div className="note note-warn rv-problems">
                      <div>
                        <b>{draftProblems.length} {draftProblems.length === 1 ? "line isn't" : "lines aren't"} in {language.name}</b>
                        <ul>{draftProblems.slice(0, 4).map((p) => <li key={p.index}>Line {p.index + 1}: {p.why}</li>)}</ul>
                      </div>
                      <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void fixDraft()}><Sparkles size={14} /> Fix with Gemini</button>
                    </div>
                  ) : (
                    <p className="note note-ok rv-ok"><Check size={15} /> Every line is in {language.name}.</p>
                  )}
                  <div>
                    <label className="lbl" htmlFor="rv-title">Title on the video</label>
                    <input id="rv-title" className="field" value={ai.draftTitle} maxLength={80} onChange={(e) => setAi({ ...ai, draftTitle: e.target.value })} placeholder={ai.topic.trim() || "A short hook"} />
                  </div>
                  <div className="rv-cast">
                    {draftCast.map((m) => (
                      <span key={m.name} className="rv-person">
                        {characters ? <Avatar id={m.characterId} size={30} /> : <span className="cast-dot" style={{ background: speakerColor(m.name) }} />}
                        <span><b>{m.name}</b><small>{characters ? `${characterById(m.characterId).name} · ` : ""}{m.voice}</small></span>
                      </span>
                    ))}
                  </div>
                  <div>
                    <div className="script-head">
                      <span className="lbl">The script</span>
                      <button type="button" className="link-btn" onClick={() => setDraftEdit((v) => !v)}>{draftEdit ? "Done editing" : "Edit"}</button>
                    </div>
                    {draftEdit ? (
                      <textarea className="field script-area" rows={9} spellCheck={false} value={ai.draft} onChange={(e) => setAi({ ...ai, draft: e.target.value })} aria-label="Script" />
                    ) : (
                      <ol className="rv-lines">
                        {draftLines.map((l, i) => (
                          <li key={i} data-bad={Boolean(draftProblems.find((p) => p.index === i))} style={{ borderLeftColor: SPEAKER_COLORS[Math.max(0, draftCast.findIndex((c) => c.name === l.speaker)) % SPEAKER_COLORS.length] }}>
                            <div className="rv-who"><b>{l.speaker}</b>{l.mood && l.mood !== "normal" && <small>{MOOD_NAMES[l.mood]}</small>}</div>
                            <div className="rv-said">{l.text}</div>
                            {l.caption !== l.text && <div className="rv-sub">{l.caption}</div>}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                  {aiErrorNote}
                </div>
              )}

              <footer className="dlg-foot">
                {writing ? (
                  <button type="button" className="btn" onClick={() => abortRef.current?.abort()}><Square size={13} /> Stop</button>
                ) : review ? (
                  <>
                    <button type="button" className="btn btn-ghost" onClick={() => { setAi({ ...ai, stage: "write" }); setDraftEdit(false); setAiError(""); }}><ArrowLeft size={15} /> Back</button>
                    <span className="dlg-spacer" />
                    <button type="button" className="btn" disabled={!draftLines.length} onClick={() => confirmDraft(false)}>
                      {keys.length > 0 ? "Free voice preview" : "Use & play Free Voice"}
                    </button>
                    {keys.length > 0 && (
                      <button type="button" className="btn btn-accent" disabled={!draftLines.length || busy} onClick={() => confirmDraft(true)}>
                        <Mic size={16} /> Apply &amp; Play AI Voice
                      </button>
                    )}
                  </>
                ) : ai.via === "gemini" ? (
                  <>
                    <button type="button" className="btn btn-ghost" onClick={closeAi}>Cancel</button>
                    <button type="button" className="btn btn-accent" disabled={busy} onClick={() => void aiScript()}><Sparkles size={16} /> Write it in {language.name}</button>
                  </>
                ) : (
                  <>
                    <button type="button" className="btn btn-ghost" onClick={closeAi}>Cancel</button>
                    <button type="button" className="btn btn-accent" disabled={!pastedLines.length} onClick={takePasted}>Next: check script <ChevronRight size={16} /></button>
                  </>
                )}
              </footer>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
