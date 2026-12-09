"use client";

import {
  ArrowRight, Captions, Check, ChevronRight, Clapperboard, Copy, Download, ExternalLink, FileText, Film, LayoutTemplate, Loader2, Pencil, Plus, RefreshCw, Sparkles, Trash2, Upload, X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Logo } from "@/components/Logo";
import { OwnCharacterCard } from "@/components/OwnCharacter";
import { ThemeToggle } from "@/components/ThemeToggle";
import { splitKeys, withPool, writeMeta, type VideoMeta } from "@/engine/gemini";
import { LANGUAGES, isStarterScript, parseScript } from "@/engine/script";
import {
  createNewProjectRecord, deleteProjectRecord, getExportedVideo, loadKeys, loadProjectsList, putExportedVideo, saveKeys, setActiveProjectId, upsertProjectRecord, type SavedVideoProject,
} from "@/engine/store";
import type { CastMember, Project, VideoMode } from "@/engine/types";
import {
  applyLook, clock, copyText, descriptionOf, downloadBlob, fileNameOf, isAbort, loadMeta, loadSettings, messageOf, renderProject, saveMeta, settingsOf, srtOf, thumbnailOf, usesOwnMedia,
  type CreateSettings, type RenderProgress, type ScriptSource,
} from "@/lib/create";
import { SITE } from "@/lib/site";
import { AdRow } from "@/components/AdRow";
import { PopupBlockedError, isEmbeddedInUTubeFlow, linkToUTubeFlowParent, sendToUTubeFlow, sendToUTubeFlowParent, watchUTubeFlowLink } from "@/lib/utubeflow";
import { CreateVideoModal, type CreateRequest } from "./CreateVideoModal";
import { CastEditor, KeyConnect, LookControls } from "./parts";

type Job = RenderProgress & { title: string; withVoice: boolean };
type ModalState = { nonce: number; topic: string; mode: VideoMode; source?: ScriptSource };
type Shown = { id: string; url: string; blob: Blob; ext: string };

const IDEAS: Array<{ text: string; mode: VideoMode }> = [
  { text: "Amma catches Thambi gaming at 2 AM", mode: "characters" },
  { text: "Exam results day at home", mode: "characters" },
  { text: "Boss asks for weekend work", mode: "characters" },
  { text: "3 space facts nobody tells you", mode: "captions" },
  { text: "30-second motivation for students", mode: "captions" },
];

const QUICK: Array<{ title: string; text: string; mode: VideoMode; source: ScriptSource; icon: typeof Sparkles }> = [
  { title: "Cartoon skit", text: "Gemini writes a funny dialogue; characters act it out.", mode: "characters", source: "gemini", icon: Clapperboard },
  { title: "Text video", text: "Big captions, a narrator voice and music — for facts and stories.", mode: "captions", source: "gemini", icon: Captions },
  { title: "From ChatGPT / Claude", text: "Copy our prompt, paste the reply. No Gemini key needed to write.", mode: "characters", source: "paste", icon: Copy },
  { title: "Ready template", text: "Start from a ready script and change what you like.", mode: "characters", source: "template", icon: LayoutTemplate },
];

/** Quick changes on the result page: a re-render reuses every voice already recorded. */
function QuickChanges({ item, keysText, onKeysChange, busy, onApply }: { item: SavedVideoProject; keysText: string; onKeysChange: (t: string) => void; busy: boolean; onApply: (p: Project, s: CreateSettings) => void }) {
  const p = item.project;
  const [s, setS] = useState<CreateSettings>(() => ({
    ...settingsOf(p, loadSettings()),
    voice: item.lastExport?.silent ? "none" : "ai",
    quality: (item.lastExport?.quality as CreateSettings["quality"]) ?? 1080,
    fps: item.lastExport?.fps ?? 30,
  }));
  const [script, setScript] = useState(p.script);
  const [cast, setCast] = useState<CastMember[]>(p.cast);
  const lines = useMemo(() => parseScript(script).lines.filter((l) => !l.clipId), [script]);
  const keys = splitKeys(keysText);
  const characters = (p.mode ?? "characters") === "characters";
  const own = usesOwnMedia(p);

  if (own) {
    return (
      <div className="note note-info">
        This video uses your own picture, video, music or clips, which only load in the editor. Make changes there.
      </div>
    );
  }
  return (
    <div className="cr-quick">
      <details className="cr-raw">
        <summary>Script — {lines.length} lines</summary>
        <textarea className="field cr-script" rows={8} value={script} onChange={(e) => setScript(e.target.value)} />
        <p className="cr-hint">Only changed lines are recorded again — the rest reuse their saved voices.</p>
      </details>
      <details className="cr-raw">
        <summary>{characters ? "Cast & voices" : "Voice"}</summary>
        <CastEditor cast={cast.filter((c) => lines.some((l) => l.speaker === c.name))} characters={characters} onChange={(next) => setCast((all) => all.map((c) => next.find((n) => n.name === c.name) ?? c))} />
      </details>
      <LookControls s={s} onChange={setS} />
      {s.voice === "ai" && !keys.length && <KeyConnect keysText={keysText} onChange={onKeysChange} />}
      <button type="button" className="btn btn-accent cr-apply" disabled={busy || !lines.length} onClick={() => onApply(applyLook(p, s, script, p.title, cast), s)}>
        <RefreshCw size={15} /> Apply changes &amp; make the MP4 again
      </button>
    </div>
  );
}

export function CreateStudio() {
  const [list, setList] = useState<SavedVideoProject[]>([]);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<"home" | "make" | "result">("home");
  const [activeId, setActiveId] = useState("");
  const [shown, setShown] = useState<Shown | null>(null);
  const [keysText, setKeysText] = useState("");
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState("");
  const [modal, setModal] = useState<ModalState | null>(null);
  const [prompt, setPrompt] = useState("");
  const [homeMode, setHomeMode] = useState<VideoMode>("characters");
  const [embedded, setEmbedded] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState("");
  const [meta, setMeta] = useState<VideoMeta | null>(null);
  const [metaBusy, setMetaBusy] = useState(false);
  const [copiedField, setCopiedField] = useState("");
  const [flow, setFlow] = useState<{ state: "idle" | "busy" | "done" | "error" | "blocked"; text: string }>({ state: "idle", text: "" });
  const [flowLinked, setFlowLinked] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const nonce = useRef(0);

  const visible = useMemo(() => list.filter((p) => p.lastExport || !isStarterScript(p.project.script)), [list]);
  const active = list.find((p) => p.id === activeId) ?? null;

  const showVideo = useCallback((id: string, blob: Blob, ext: string) => {
    setShown((old) => {
      if (old) URL.revokeObjectURL(old.url);
      return { id, url: URL.createObjectURL(blob), blob, ext };
    });
  }, []);

  const openResult = useCallback(async (id: string) => {
    setModal(null);
    setActiveId(id);
    setView("result");
    setMeta(loadMeta(id));
    setFlow({ state: "idle", text: "" });
    setActiveProjectId(id);
    const url = new URL(window.location.href);
    url.searchParams.delete("make");
    url.searchParams.set("id", id);
    window.history.replaceState(null, "", url);
    window.scrollTo({ top: 0 });
    const exp = await getExportedVideo(id);
    if (exp) showVideo(id, exp.blob, exp.ext);
    else
      setShown((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return null;
      });
  }, [showVideo]);

  const goHome = () => {
    setModal(null);
    setView("home");
    setError("");
    const url = new URL(window.location.href);
    url.searchParams.delete("id");
    url.searchParams.delete("make");
    window.history.replaceState(null, "", url);
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    const all = loadProjectsList();
    setList(all);
    setKeysText(loadKeys());
    setReady(true);
    const params = new URLSearchParams(window.location.search);
    const id = params.get("id");
    if (id && all.some((p) => p.id === id)) void openResult(id);
    else if (params.get("make") === "1") {
      nonce.current += 1;
      setModal({ nonce: nonce.current, topic: "", mode: "characters" });
      setView("make");
    }
  }, [openResult]);

  useEffect(() => {
    if (!isEmbeddedInUTubeFlow()) return watchUTubeFlowLink(setFlowLinked);
    setEmbedded(true);
    return linkToUTubeFlowParent();
  }, []);

  useEffect(() => {
    setTitleDraft(active?.title ?? "");
  }, [active?.id, active?.title]);

  const setKeys = (text: string) => {
    setKeysText(text);
    saveKeys(text);
  };

  const openModal = (topic = "", mode: VideoMode = homeMode, source?: ScriptSource) => {
    nonce.current += 1;
    setError("");
    setModal({ nonce: nonce.current, topic, mode, source });
    setView("make");
    const url = new URL(window.location.href);
    url.searchParams.delete("id");
    url.searchParams.set("make", "1");
    window.history.replaceState(null, "", url);
    window.scrollTo({ top: 0 });
  };

  async function make(project: Project, settings: CreateSettings, existingId?: string, autoSend = false) {
    setModal(null);
    setError("");
    let id = existingId;
    if (id) {
      const existing = loadProjectsList().find((p) => p.id === id);
      setList(upsertProjectRecord({ ...(existing ?? { id, createdAt: Date.now(), duration: 0 }), id, title: project.title, updatedAt: Date.now(), project } as SavedVideoProject));
    } else {
      const created = createNewProjectRecord(project, 0);
      id = created.record.id;
      setList(created.list);
    }
    const withVoice = settings.voice === "ai";
    const abort = new AbortController();
    abortRef.current = abort;
    setJob({ title: project.title, withVoice, stage: withVoice ? "voice" : "video", note: "Getting ready…", share: 0 });
    try {
      const out = await renderProject(project, splitKeys(keysText), { voice: withVoice, quality: settings.quality, fps: settings.fps }, (p) => setJob((j) => (j ? { ...j, ...p } : j)), abort.signal);
      const exportedAt = Date.now();
      await putExportedVideo(id, { blob: out.blob, ext: out.ext, exportedAt });
      const existing = loadProjectsList().find((p) => p.id === id);
      const next = upsertProjectRecord({
        id,
        title: project.title || "Untitled video",
        createdAt: existing?.createdAt ?? exportedAt,
        updatedAt: exportedAt,
        duration: out.timeline.duration,
        thumbnail: thumbnailOf(project, out.timeline) ?? existing?.thumbnail,
        lastExport: { exportedAt, ext: out.ext, size: out.blob.size, quality: settings.quality, fps: settings.fps, silent: out.timeline.silent },
        project,
      });
      setList(next);
      // Upload with UTubeFlow: give it a YouTube title, description and tags first (one Gemini text call).
      let ytMeta = loadMeta(id);
      const keys = splitKeys(keysText);
      if (autoSend && !ytMeta && keys.length) {
        setJob((j) => (j ? { ...j, note: "Writing the YouTube title & description…", share: 1 } : j));
        try {
          const language = LANGUAGES.find((l) => l.id === project.language)?.name ?? "English";
          ytMeta = await withPool(keys, "text", (key, model) => writeMeta(key, model, project.script, language));
          saveMeta(id, ytMeta);
        } catch {
          ytMeta = null; // The plain title and script summary are used instead.
        }
      }
      await openResult(id);
      showVideo(id, out.blob, out.ext);
      if (autoSend) void deliver({ title: project.title || "Untitled video", project }, out.blob, out.ext, ytMeta);
    } catch (e) {
      if (!isAbort(e)) setError(messageOf(e));
      await openResult(id);
    } finally {
      setJob(null);
      abortRef.current = null;
    }
  }

  const onCreate = (req: CreateRequest) => void make(req.project, req.settings, undefined, req.settings.afterMake === "utubeflow");

  const renderAgain = (item: SavedVideoProject) => {
    const s = { ...settingsOf(item.project, loadSettings()), voice: item.lastExport?.silent ? ("none" as const) : ("ai" as const), quality: (item.lastExport?.quality as CreateSettings["quality"]) ?? 1080, fps: item.lastExport?.fps ?? 30 };
    void make(item.project, s, item.id);
  };

  const remove = (id: string) => {
    setList(deleteProjectRecord(id));
    saveMeta(id, null);
    setConfirmDelete("");
    if (activeId === id) goHome();
  };

  const downloadOf = async (item: SavedVideoProject) => {
    const exp = await getExportedVideo(item.id);
    if (!exp) return setError("This video's MP4 isn't saved in this browser anymore — open it and make it again.");
    downloadBlob(exp.blob, `${fileNameOf(item.title)}.${exp.ext}`);
  };

  const saveTitle = () => {
    if (!active || !titleDraft.trim() || titleDraft.trim() === active.title) return;
    const t = titleDraft.trim().slice(0, 90);
    setList(upsertProjectRecord({ ...active, title: t, project: { ...active.project, title: t } }));
  };

  async function writeYouTubeMeta() {
    if (!active) return;
    const keys = splitKeys(keysText);
    if (!keys.length) return setError("Writing the YouTube title and tags uses Gemini — connect your free key under “Quick changes”, or from a new video.");
    setMetaBusy(true);
    setError("");
    try {
      const language = LANGUAGES.find((l) => l.id === active.project.language)?.name ?? "English";
      const m = await withPool(keys, "text", (key, model) => writeMeta(key, model, active.project.script, language));
      setMeta(m);
      saveMeta(active.id, m);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setMetaBusy(false);
    }
  }

  const copyField = async (name: string, text: string) => {
    if (await copyText(text)) {
      setCopiedField(name);
      window.setTimeout(() => setCopiedField(""), 1600);
    }
  };

  /** Hands the MP4 to UTubeFlow: its Ready to Post when we're inside it, else its upload page in a tab. */
  async function deliver(item: { title: string; project: Project }, blob: Blob, ext: string, m: VideoMeta | null) {
    const tags = m?.tags?.length ? `\n\n${m.tags.slice(0, 15).map((t) => `#${t.replace(/[^\p{L}\p{N}]+/gu, "")}`).filter((t) => t.length > 1).join(" ")}` : "";
    const send = {
      blob,
      fileName: `${fileNameOf(item.title)}.${ext}`,
      title: m?.title || item.title || "Video",
      description: m ? `${m.description}${m.description.includes("#") ? "" : tags}` : descriptionOf(item.project.script),
      kind: item.project.format === "9:16" ? "short" : "video",
    } as const;
    setFlow({ state: "busy", text: embedded ? "Adding to Ready to Post…" : flowLinked ? "Sending to your UTubeFlow tab…" : "Opening UTubeFlow… sign in there if it asks." });
    try {
      const count = embedded
        ? await sendToUTubeFlowParent(send)
        : await sendToUTubeFlow(send, () => setFlow({ state: "busy", text: "UTubeFlow connected — sending the video…" }));
      setFlow({
        state: count ? "done" : "error",
        text: count
          ? embedded
            ? "Added to Ready to Post."
            : "In UTubeFlow now, with its title and description. Switch to the UTubeFlow tab and press Upload (now or scheduled)."
          : "UTubeFlow got the message but no video. Try again.",
      });
    } catch (e) {
      setFlow({ state: e instanceof PopupBlockedError ? "blocked" : "error", text: messageOf(e) });
    }
  }

  function sendToFlow() {
    if (!active || !shown) return;
    void deliver(active, shown.blob, shown.ext, meta);
  }

  const downloadSrt = async () => {
    if (!active) return;
    downloadBlob(new Blob([await srtOf(active.project)], { type: "text/plain" }), `${fileNameOf(active.title)}.srt`);
  };

  const editorHref = `/editor/${embedded ? "?embed=utubeflow" : ""}`;
  const shownForActive = shown && active && shown.id === active.id ? shown : null;
  const busy = Boolean(job);

  return (
    <div className="cr-app">
      {!embedded && (
        <header className="cr-top">
          <div className="cr-top-row">
            <button type="button" className="brand cr-brand" onClick={goHome}>
              <Logo size={26} /> {SITE.name}
            </button>
            <nav className="cr-top-nav" aria-label="Video Maker">
              <button type="button" onClick={goHome} aria-current={view === "home" ? "page" : undefined}>Create</button>
              <Link href="/editor/">Advanced editor</Link>
              <Link href="/">About</Link>
            </nav>
            <div className="cr-top-actions">
              <ThemeToggle />
              <button type="button" className="btn btn-primary" onClick={() => openModal("", homeMode)}><Plus size={16} /> New video</button>
            </div>
          </div>
        </header>
      )}

      {error && (
        <div className="cr-wrap">
          <div className="note note-error cr-error" role="alert">
            <span>{error}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setError("")} aria-label="Dismiss"><X size={14} /></button>
          </div>
        </div>
      )}

      {view === "home" && (
        <main className="cr-wrap cr-home">
          <section className="cr-hero">
            <h1>What video should we make?</h1>
            <p>Describe it in one line. Pick the style, the language and the cast in the next step — the script, voices, captions and music are made for you. No editor needed.</p>
            <form
              className="cr-prompt-bar"
              onSubmit={(e) => {
                e.preventDefault();
                openModal(prompt.trim(), homeMode);
              }}
            >
              <div className="cr-prompt-modes" role="radiogroup" aria-label="Kind of video">
                <button type="button" role="radio" aria-checked={homeMode === "characters"} onClick={() => setHomeMode("characters")}><Clapperboard size={15} /> Cartoon video</button>
                <button type="button" role="radio" aria-checked={homeMode === "captions"} onClick={() => setHomeMode("captions")}><Captions size={15} /> Text video</button>
              </div>
              <div className="cr-prompt-row">
                <input
                  className="cr-prompt-input"
                  value={prompt}
                  maxLength={400}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={homeMode === "characters" ? "e.g. Amma catches Thambi gaming at 2 AM" : "e.g. 3 facts about the ocean that sound fake"}
                  aria-label="What the video is about"
                />
                <button type="submit" className="btn btn-accent btn-lg"><Sparkles size={17} /> Generate</button>
              </div>
            </form>
            <div className="cr-ideas">
              <span>Try:</span>
              {IDEAS.map((idea) => (
                <button key={idea.text} type="button" className="cr-chip" onClick={() => { setHomeMode(idea.mode); openModal(idea.text, idea.mode); }}>{idea.text}</button>
              ))}
            </div>
            <p className="cr-meta">Free · No sign-up · No watermark · Runs in your browser with your own Gemini key</p>
          </section>

          <section className="cr-quick-start" aria-label="Start another way">
            {QUICK.map((q) => (
              <button key={q.title} type="button" className="cr-quick-card" onClick={() => openModal("", q.mode, q.source)}>
                <span className="cr-quick-icon"><q.icon size={18} /></span>
                <b>{q.title}</b>
                <small>{q.text}</small>
                <ChevronRight size={16} className="cr-quick-arrow" />
              </button>
            ))}
          </section>

          <ol className="cr-how">
            <li><span>1</span><b>Describe</b><small>One line about the video.</small></li>
            <li><span>2</span><b>Script, AI &amp; look</b><small>Gemini or any AI writes it; pick language, cast, captions, music.</small></li>
            <li><span>3</span><b>Check &amp; generate</b><small>Preview free, fix lines, then make the MP4.</small></li>
            <li><span>4</span><b>Download or post</b><small>MP4 + subtitles, YouTube title and tags, send to UTubeFlow.</small></li>
          </ol>

          <div style={{ marginBlock: 16 }}>
            <AdRow max={4} />
          </div>

          <section className="cr-videos">
            <div className="cr-videos-head">
              <h2>Your videos</h2>
              {visible.length > 0 && <span>{visible.length} saved in this browser</span>}
            </div>
            {!ready ? (
              <div className="cr-grid">{[1, 2, 3].map((n) => <div key={n} className="cr-card cr-card-skel" />)}</div>
            ) : visible.length ? (
              <div className="cr-grid">
                {visible.map((p) => (
                  <div key={p.id} className="cr-card">
                    <button type="button" className="cr-card-open" onClick={() => void openResult(p.id)}>
                      <span className="cr-thumb" data-format={p.project.format}>
                        {p.thumbnail ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.thumbnail} alt="" />
                        ) : (
                          <Film size={26} />
                        )}
                        <span className="cr-thumb-tag">{p.project.format}</span>
                        {p.duration > 0 && <span className="cr-thumb-time">{clock(p.duration)}</span>}
                      </span>
                      <span className="cr-card-text">
                        <b>{p.title}</b>
                        <small>
                          {(p.project.mode ?? "characters") === "captions" ? "Text video" : "Cartoon"} · {LANGUAGES.find((l) => l.id === p.project.language)?.name}
                          {" · "}
                          {p.lastExport ? <span className="cr-ok">MP4 ready</span> : <span>Not made yet</span>}
                        </small>
                      </span>
                    </button>
                    <div className="cr-card-actions">
                      {p.lastExport && (
                        <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Download MP4" aria-label="Download MP4" onClick={() => void downloadOf(p)}><Download size={15} /></button>
                      )}
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Delete" aria-label="Delete video" onClick={() => setConfirmDelete(p.id)}><Trash2 size={15} /></button>
                    </div>
                    {confirmDelete === p.id && (
                      <div className="cr-confirm">
                        <span>Delete this video?</span>
                        <button type="button" className="btn btn-sm" onClick={() => setConfirmDelete("")}>Keep</button>
                        <button type="button" className="btn btn-sm cr-danger" onClick={() => remove(p.id)}>Delete</button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="cr-empty">
                <Film size={22} />
                <p>Videos you make appear here. They are saved only in this browser.</p>
                <button type="button" className="btn btn-primary" onClick={() => openModal("", homeMode)}><Plus size={15} /> Make your first video</button>
              </div>
            )}
          </section>

          <div style={{ marginBlock: 16 }}>
            <AdRow kind="native" max={4} />
          </div>

          <OwnCharacterCard />
        </main>
      )}
      {view === "home" && (
        <div style={{ paddingBlock: "8px 24px" }}>
          <AdRow max={4} />
        </div>
      )}

      {view === "result" && active && (
        <main className="cr-wrap cr-result">
          <nav className="cr-crumbs" aria-label="Breadcrumb">
            <button type="button" onClick={goHome}>Your videos</button>
            <ChevronRight size={14} />
            <span>{active.title}</span>
          </nav>

          <div className="cr-result-grid">
            <section className="cr-player-card">
              <div className="cr-player" data-format={active.project.format}>
                {shownForActive ? (
                  <video key={shownForActive.url} src={`${shownForActive.url}#t=0.8`} controls playsInline autoPlay={false} />
                ) : (
                  <div className="cr-player-empty">
                    <Film size={28} />
                    <p>{active.lastExport ? "The MP4 isn't saved in this browser anymore." : "This video hasn't been made yet."}</p>
                    {usesOwnMedia(active.project) ? (
                      <Link className="btn btn-primary" href={editorHref}>Open in editor</Link>
                    ) : (
                      <button type="button" className="btn btn-accent" onClick={() => renderAgain(active)} disabled={busy}><Sparkles size={15} /> Make the MP4</button>
                    )}
                  </div>
                )}
              </div>
              <div className="cr-player-actions">
                <button type="button" className="btn btn-primary" disabled={!shownForActive} onClick={() => shownForActive && downloadBlob(shownForActive.blob, `${fileNameOf(active.title)}.${shownForActive.ext}`)}>
                  <Download size={15} /> Download {shownForActive?.ext.toUpperCase() ?? "MP4"}
                </button>
                <button type="button" className="btn" onClick={() => void downloadSrt()}><FileText size={15} /> Subtitles (.srt)</button>
                <button type="button" className="btn btn-accent" disabled={!shownForActive || flow.state === "busy"} onClick={sendToFlow}>
                  {flow.state === "busy" ? <Loader2 size={15} className="spin" /> : <Upload size={15} />} {embedded ? "Add to Ready to Post" : "Upload on UTubeFlow"}
                </button>
                <Link className="btn btn-ghost" href={editorHref} onClick={() => setActiveProjectId(active.id)}><Pencil size={15} /> Open in editor</Link>
              </div>
              {flow.text && <p className={`note ${flow.state === "error" ? "note-error" : flow.state === "done" ? "note-ok" : ""}`} role="status">{flow.text}</p>}
              {active.lastExport && (
                <p className="cr-hint cr-result-meta">
                  {clock(active.duration)} · {active.lastExport.quality}p · {active.lastExport.fps} fps · {(active.lastExport.size / 1_048_576).toFixed(1)} MB{active.lastExport.silent ? " · no voice" : ""}
                </p>
              )}
            </section>

            <div className="cr-side">
              <section className="cr-panel">
                <h3>Title &amp; YouTube details</h3>
                <input className="field" value={titleDraft} maxLength={90} onChange={(e) => setTitleDraft(e.target.value)} onBlur={saveTitle} onKeyDown={(e) => e.key === "Enter" && saveTitle()} aria-label="Video title" />
                {meta ? (
                  <div className="cr-meta-box">
                    {([["Title", meta.title], ["Description", meta.description], ["Tags", meta.tags.join(", ")]] as const).map(([name, text]) => (
                      <div key={name} className="cr-meta-field">
                        <div className="cr-meta-head">
                          <span className="lbl">{name}</span>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copyField(name, text)}>{copiedField === name ? <Check size={13} /> : <Copy size={13} />} {copiedField === name ? "Copied" : "Copy"}</button>
                        </div>
                        <p>{text}</p>
                      </div>
                    ))}
                    <button type="button" className="btn btn-sm" onClick={() => void writeYouTubeMeta()} disabled={metaBusy}>{metaBusy ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />} Write again</button>
                  </div>
                ) : (
                  <button type="button" className="btn" onClick={() => void writeYouTubeMeta()} disabled={metaBusy}>
                    {metaBusy ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} Write YouTube title, description &amp; tags
                  </button>
                )}
              </section>

              <section className="cr-panel">
                <h3>Quick changes <small>no editor needed</small></h3>
                <QuickChanges key={`${active.id}-${active.updatedAt}`} item={active} keysText={keysText} onKeysChange={setKeys} busy={busy} onApply={(p, s) => void make(p, s, active.id)} />
              </section>

              <section className="cr-panel cr-panel-plain">
                <button type="button" className="btn btn-primary" onClick={() => openModal("", (active.project.mode ?? "characters") as VideoMode)}><Plus size={15} /> Make another video</button>
                <Link className="btn btn-ghost" href={editorHref} onClick={() => setActiveProjectId(active.id)}>Need the timeline? Open the advanced editor <ArrowRight size={14} /></Link>
              </section>
            </div>
          </div>

        </main>
      )}
      {view === "result" && active && (
        <div style={{ paddingBlock: "8px 32px" }}>
          <AdRow max={4} mobileCount={6} />
        </div>
      )}

      {view === "make" && modal && (
        <>
          <main className="cr-wrap cr-make-wrap">
            <nav className="cr-crumbs" aria-label="Breadcrumb">
              <button type="button" onClick={goHome}>Your videos</button>
              <ChevronRight size={14} />
              <span>Make a video</span>
            </nav>
            <CreateVideoModal
              key={modal.nonce}
              initialTopic={modal.topic}
              initialMode={modal.mode}
              initialSource={modal.source}
              keysText={keysText}
              onKeysChange={setKeys}
              onClose={goHome}
              onCreate={onCreate}
              embedded={embedded}
            />
          </main>
          <div style={{ paddingBlock: "8px 32px" }}>
            <AdRow max={4} mobileCount={6} />
          </div>
        </>
      )}

      {job && (
        <div className="cr-backdrop cr-job-backdrop" role="presentation">
          <div className="cr-job" role="dialog" aria-modal="true" aria-label="Making your video">
            <Loader2 size={22} className="spin cr-job-spin" />
            <h3>Making your video</h3>
            <p className="cr-job-title">{job.title}</p>
            <ol className="cr-job-steps">
              <li data-state="done">Script ready</li>
              {job.withVoice && <li data-state={job.stage === "voice" ? "on" : "done"}>Recording AI voices</li>}
              <li data-state={job.stage === "video" ? "on" : "wait"}>Drawing the MP4</li>
            </ol>
            <div className="bar cr-job-bar"><i style={{ width: `${Math.round(job.share * 100)}%` }} /></div>
            <p className="cr-job-note">{job.note} {job.share > 0 && <b>{Math.round(job.share * 100)}%</b>}</p>
            <p className="cr-hint">Keep this tab open. Everything happens in your browser.</p>
            <button type="button" className="btn" onClick={() => abortRef.current?.abort()}><X size={15} /> Cancel</button>
          </div>
        </div>
      )}

      {flow.state === "blocked" && view === "result" && shownForActive && (
        <div className="cr-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && setFlow({ state: "idle", text: "" })}>
          <div className="cr-handoff" role="dialog" aria-modal="true" aria-labelledby="cr-handoff-title">
            <span className="cr-handoff-icon"><Check size={22} /></span>
            <h3 id="cr-handoff-title">Your video is ready</h3>
            <p>Tap once to open UTubeFlow. The video, its title and description go there by themselves — then press Upload there.</p>
            <button type="button" className="btn btn-accent btn-lg" onClick={sendToFlow} autoFocus><Upload size={17} /> Upload on UTubeFlow</button>
            <button type="button" className="btn btn-ghost" onClick={() => setFlow({ state: "idle", text: "" })}>Not now</button>
          </div>
        </div>
      )}

      {!embedded && (view === "home" || view === "make") && (
        <footer className="cr-foot">
          <span>{SITE.name} by CodeLove · your videos and key stay on this device</span>
          <a href="https://utubeflow.codelove.in" target="_blank" rel="noopener noreferrer">Schedule on YouTube with UTubeFlow <ExternalLink size={12} /></a>
        </footer>
      )}
    </div>
  );
}
