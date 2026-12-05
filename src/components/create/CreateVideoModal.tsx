"use client";

import {
  ArrowLeft, Captions, Check, ChevronDown, Clapperboard, Copy, ExternalLink, LayoutTemplate, Loader2, PenLine, RefreshCw, Sparkles, Square, Upload, Wand2, X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Avatar } from "@/components/Avatar";
import { Select, type Option } from "@/components/Select";
import { BACKGROUNDS } from "@/engine/backgrounds";
import { CHARACTERS, STYLES, aboutCharacter, characterById } from "@/engine/characters";
import { fixScriptLanguage, scriptPrompt, splitKeys, withPool, writeScript, type ScriptAsk } from "@/engine/gemini";
import { LANGUAGES, cleanPastedScript, languageProblems, parseScript, syncCast, templatesForLanguage } from "@/engine/script";
import type { CastMember, LanguageId, Project, VideoMode } from "@/engine/types";
import { buildProject, copyText, isAbort, loadSettings, messageOf, previewScript, saveSettings, settingsForMode, type CreateSettings, type ScriptSource } from "@/lib/create";
import { connectUTubeFlow, watchUTubeFlowLink } from "@/lib/utubeflow";
import { CastEditor, KeyConnect, LanguagePicker, LivePreview, LookControls, Row, Seg, useFonts } from "./parts";

export interface CreateRequest {
  project: Project;
  settings: CreateSettings;
}

interface Props {
  initialTopic: string;
  initialMode: VideoMode;
  initialSource?: ScriptSource;
  keysText: string;
  onKeysChange: (text: string) => void;
  onClose: () => void;
  onCreate: (req: CreateRequest) => void;
  /** Inside UTubeFlow's Video Maker page: the video goes to its Ready to Post. */
  embedded?: boolean;
}

const MODES: Record<VideoMode, { title: string; hint: string; icon: typeof Clapperboard }> = {
  characters: { title: "Cartoon video", hint: "Characters act the lines with AI voices and lip sync", icon: Clapperboard },
  captions: { title: "Text video", hint: "Big word-by-word captions on a plain screen, with a narrator voice", icon: Captions },
};

const SOURCES: Array<{ id: ScriptSource; name: string; icon: typeof Sparkles }> = [
  { id: "gemini", name: "Gemini writes", icon: Sparkles },
  { id: "paste", name: "Any AI (copy & paste)", icon: Copy },
  { id: "template", name: "Template", icon: LayoutTemplate },
  { id: "own", name: "Write my own", icon: PenLine },
];

const IDEAS: Record<VideoMode, string[]> = {
  characters: ["Amma vs my phone", "Exam results day at home", "Monday morning at office", "Thatha's old-school advice", "Friends plan a trip that never happens"],
  captions: ["3 space facts nobody tells you", "30-second motivation for students", "Why we dream — explained simply", "5 money habits to start at 20"],
};

const TONES: Array<Option<string>> = ["funny", "emotional", "motivational", "educational", "spooky-funny", "romantic comedy", "sarcastic"].map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }));

const OTHER_AIS: Array<{ name: string; url: (prompt: string) => string }> = [
  { name: "ChatGPT", url: (p) => `https://chatgpt.com/?q=${encodeURIComponent(p)}` },
  { name: "Claude", url: (p) => `https://claude.ai/new?q=${encodeURIComponent(p)}` },
  { name: "Gemini", url: () => "https://gemini.google.com/app" },
];

/** One of each name: the cast list the AI may choose from. */
const LIBRARY = CHARACTERS.filter((c, i) => CHARACTERS.findIndex((x) => x.name === c.name) === i);
const MAX_CHOSEN = 4;

export function CreateVideoModal({ initialTopic, initialMode, initialSource, keysText, onKeysChange, onClose, onCreate, embedded = false }: Props) {
  const fonts = useFonts();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [flowLinked, setFlowLinked] = useState(false);
  useEffect(() => (embedded ? undefined : watchUTubeFlowLink(setFlowLinked)), [embedded]);

  const [s, setS] = useState<CreateSettings>(() => settingsForMode(loadSettings(), initialMode));
  useEffect(() => saveSettings(s), [s]);
  const [modeMenu, setModeMenu] = useState(false);
  const [stage, setStage] = useState<"setup" | "review">("setup");
  const [source, setSource] = useState<ScriptSource>(initialSource ?? "gemini");
  const [topic, setTopic] = useState(initialTopic);
  const [tone, setTone] = useState(initialMode === "captions" ? "educational" : "funny");
  const [count, setCount] = useState(6);
  const [people, setPeople] = useState(2);
  const [castMode, setCastMode] = useState<"auto" | "choose">("auto");
  const [chosen, setChosen] = useState<string[]>([]);
  const [templateId, setTemplateId] = useState(initialMode === "captions" ? "text-facts" : "comedy-duo");
  const [own, setOwn] = useState("");
  const [pasted, setPasted] = useState("");
  const [draft, setDraft] = useState("");
  const [title, setTitle] = useState("");
  const [cast, setCast] = useState<CastMember[]>([]);
  const [live, setLive] = useState("");
  const [writing, setWriting] = useState<"" | "write" | "fix">("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const keyRef = useRef<HTMLDivElement>(null);
  const topicRef = useRef<HTMLTextAreaElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  useEffect(() => mainRef.current?.scrollTo({ top: 0 }), [stage]);
  const keys = splitKeys(keysText);
  const characters = s.mode === "characters";
  const language = LANGUAGES.find((l) => l.id === s.language) ?? LANGUAGES[0];

  const templates = useMemo(() => templatesForLanguage(s.language).filter((t) => t.id !== "blank"), [s.language]);
  const template = templates.find((t) => t.id === templateId) ?? templates[0];
  const pastedClean = useMemo(() => cleanPastedScript(pasted), [pasted]);
  const pastedLines = useMemo(() => parseScript(pastedClean.script).lines, [pastedClean]);
  const ownLines = useMemo(() => parseScript(own).lines, [own]);

  // ─── Setup preview ───
  const setupScript =
    source === "template" ? template.script
      : source === "own" && ownLines.length ? own
        : source === "paste" && pastedLines.length ? pastedClean.script
          : previewScript(s, castMode === "choose" ? chosen.map((id) => characterById(id).name) : []);
  const setupProject = useMemo(() => buildProject(s, setupScript, "Preview"), [s, setupScript]);

  // ─── Review ───
  const draftLines = useMemo(() => parseScript(draft).lines.filter((l) => !l.clipId), [draft]);
  const reviewCast = useMemo(() => syncCast(draftLines, cast), [draftLines, cast]);
  const reviewProject = useMemo(() => buildProject(s, draft, title, reviewCast), [s, draft, title, reviewCast]);
  const problems = useMemo(() => languageProblems(draftLines, s.language), [draftLines, s.language]);

  const close = () => {
    abortRef.current?.abort();
    onClose();
  };
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (modeMenu) setModeMenu(false);
      else closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modeMenu]);

  // The page behind stays still while the popup is open.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const setMode = (mode: VideoMode) => {
    setS((prev) => settingsForMode(prev, mode));
    setModeMenu(false);
    setTone(mode === "captions" ? "educational" : "funny");
    if (source === "template") setTemplateId(mode === "captions" ? "text-facts" : "comedy-duo");
  };

  const pickTemplate = (id: string) => {
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    setTemplateId(id);
    setS((prev) => ({ ...settingsForMode(prev, t.mode), format: t.format, background: t.mode === "characters" ? "auto" : prev.background }));
  };

  const toggleChosen = (id: string) =>
    setChosen((list) => (list.includes(id) ? list.filter((x) => x !== id) : list.length >= MAX_CHOSEN ? list : [...list, id]));

  const topicTitle = () => topic.trim().replace(/^./, (c) => c.toUpperCase()).slice(0, 60);

  const ask = (): ScriptAsk => {
    const picked = chosen.map((id) => characterById(id));
    const pick = castMode === "auto" || !picked.length;
    return {
      topic: topic.trim() || (characters ? "a funny everyday moment at home" : "a surprising fact"),
      language: s.language,
      tone,
      lines: count,
      people: pick ? people : picked.length,
      cast: (pick ? LIBRARY : picked).map((c) => ({ name: c.name, about: aboutCharacter(c) })),
      pick,
      backgrounds: BACKGROUNDS.slice(0, 12).map((b) => b.id),
      narration: !characters,
    };
  };

  const goReview = (script: string, t: string) => {
    const p = buildProject(s, script, t);
    setDraft(script.trim());
    setTitle(t || topicTitle() || "My video");
    setCast(p.cast);
    setError("");
    setStage("review");
  };

  const needKey = () => {
    setError("no-key");
    window.setTimeout(() => keyRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 30);
  };

  async function writeWithGemini() {
    setError("");
    if (!topic.trim()) {
      topicRef.current?.focus();
      return setError("Tell Gemini what the video is about.");
    }
    if (!keys.length) return needKey();
    const abort = new AbortController();
    abortRef.current = abort;
    setWriting("write");
    setLive("");
    try {
      const text = await withPool(keys, "text", (key, model) => writeScript(key, model, ask(), { signal: abort.signal, onText: setLive }));
      const { script, title: t } = cleanPastedScript(text);
      if (!parseScript(script).lines.length) throw new Error("Gemini's reply had no lines like  Name: words. Try again, or use Any AI (copy & paste).");
      goReview(script, t);
    } catch (e) {
      if (!isAbort(e)) setError(messageOf(e));
    } finally {
      setWriting("");
      setLive("");
      abortRef.current = null;
    }
  }

  async function fixLanguage() {
    setError("");
    if (!keys.length) return setError("Fixing the language uses Gemini — connect your key on the first step, or edit the lines yourself.");
    const abort = new AbortController();
    abortRef.current = abort;
    setWriting("fix");
    setLive("");
    try {
      const text = await withPool(keys, "text", (key, model) => fixScriptLanguage(key, model, draft, s.language, { signal: abort.signal, onText: setLive }));
      const { script } = cleanPastedScript(text);
      if (!parseScript(script).lines.length) throw new Error("Gemini's reply had no lines. Try again.");
      setDraft(script);
    } catch (e) {
      if (!isAbort(e)) setError(messageOf(e));
    } finally {
      setWriting("");
      setLive("");
      abortRef.current = null;
    }
  }

  const copyPrompt = async () => {
    setError("");
    if (!topic.trim()) {
      topicRef.current?.focus();
      return setError("Write what the video is about first — it goes into the prompt.");
    }
    const ok = await copyText(scriptPrompt(ask(), true));
    setCopied(ok);
    if (!ok) setShowPrompt(true);
  };

  const next = () => {
    setError("");
    if (source === "gemini") return void writeWithGemini();
    if (source === "paste") {
      if (!pastedLines.length) return setError("Paste the AI's reply first. Each line should look like  Meena: words");
      return goReview(pastedClean.script, pastedClean.title);
    }
    if (source === "template") return goReview(template.script, template.title);
    if (!ownLines.length) return setError("Write at least one line, like  Meena: Hello!");
    goReview(own, title);
  };

  const generate = () => {
    setError("");
    if (!draftLines.length) return setError("The script has no lines like  Name: words");
    if (s.voice === "ai" && !keys.length) return setError("voice-key");
    onCreate({ project: reviewProject, settings: s });
  };

  if (!mounted) return null;
  const ModeIcon = MODES[s.mode].icon;

  const errorNote =
    error === "no-key" ? (
      <p className="note note-info" role="alert">Gemini needs your free API key — connect it in <b>AI connection</b> below. No key? Pick <b>Any AI (copy &amp; paste)</b>.</p>
    ) : error === "voice-key" ? (
      <div className="note note-info cr-inline-note" role="alert">
        <span>AI voices need your Gemini key. Connect it below, or make the video with <b>No voice</b> (captions + music).</span>
        <button type="button" className="btn btn-sm" onClick={() => { setS((p) => ({ ...p, voice: "none" })); setError(""); }}>Use no voice</button>
      </div>
    ) : error ? (
      <p className="note note-error" role="alert">{error}</p>
    ) : null;

  const body =
    stage === "setup" ? (
      <>
        <section className="cr-sec">
          <h3 className="cr-sec-title"><span>1</span> Script</h3>
          <div className="cr-sources" role="tablist" aria-label="Where the script comes from">
            {SOURCES.map((o) => (
              <button key={o.id} type="button" role="tab" aria-selected={source === o.id} onClick={() => { setSource(o.id); setError(""); }}>
                <o.icon size={15} /> {o.name}
              </button>
            ))}
          </div>

          {(source === "gemini" || source === "paste") && (
            <>
              <Row label={characters ? "What happens in the video?" : "What is the video about?"}>
                <textarea
                  ref={topicRef}
                  className="field cr-topic"
                  rows={2}
                  maxLength={400}
                  value={topic}
                  placeholder={characters ? "e.g. Amma catches Thambi gaming at 2 AM" : "e.g. 3 facts about the ocean that sound fake"}
                  onChange={(e) => setTopic(e.target.value)}
                />
              </Row>
              <div className="cr-chips">
                {IDEAS[s.mode].map((idea) => (
                  <button key={idea} type="button" className="cr-chip" onClick={() => setTopic(idea)}>{idea}</button>
                ))}
              </div>
              <div className="cr-three">
                <Row label="Tone">
                  <Select<string> small value={tone} options={TONES} ariaLabel="Tone" onChange={setTone} />
                </Row>
                <Row label="Length">
                  <Seg<number> label="Number of lines" value={count} onChange={setCount} items={[4, 6, 8, 10, 12].map((n) => ({ id: n, name: `${n}` }))} />
                </Row>
                {characters && castMode === "auto" && (
                  <Row label="People">
                    <Seg<number> label="How many people" value={people} onChange={setPeople} items={[1, 2, 3, 4].map((n) => ({ id: n, name: `${n}` }))} />
                  </Row>
                )}
              </div>
              {characters && (
                <Row label="Who's in it">
                  <Seg<"auto" | "choose"> label="Who's in it" value={castMode} onChange={setCastMode} items={[{ id: "auto", name: "AI picks who fits" }, { id: "choose", name: `I choose (up to ${MAX_CHOSEN})` }]} />
                </Row>
              )}
              {characters && castMode === "choose" && (
                <div className="cr-pick">
                  {STYLES.map((st) => (
                    <div key={st.id} className="cr-pick-group">
                      <span className="cr-pick-head">{st.name}</span>
                      <div className="cr-pick-grid">
                        {LIBRARY.filter((c) => c.style === st.id).map((c) => {
                          const on = chosen.includes(c.id);
                          return (
                            <button key={c.id} type="button" className="cr-pick-tile" aria-pressed={on} title={c.blurb} disabled={!on && chosen.length >= MAX_CHOSEN} onClick={() => toggleChosen(c.id)}>
                              <Avatar id={c.id} size={44} />
                              <span>{c.name}</span>
                              {on && <i className="cr-pick-n">{chosen.indexOf(c.id) + 1}</i>}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {source === "paste" && (
            <div className="cr-paste">
              <ol className="cr-steps">
                <li>
                  <span>Copy the prompt and open any AI.</span>
                  <div className="cr-ai-links">
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => void copyPrompt()}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy prompt"}</button>
                    {OTHER_AIS.map((o) => (
                      <a key={o.name} className="btn btn-sm" href={topic.trim() ? o.url(scriptPrompt(ask(), true)) : undefined} target="_blank" rel="noopener noreferrer" onClick={(e) => { if (!topic.trim()) e.preventDefault(); void copyPrompt(); }}>
                        {o.name} <ExternalLink size={12} />
                      </a>
                    ))}
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setShowPrompt((v) => !v)}>{showPrompt ? "Hide prompt" : "See the prompt"}</button>
                  </div>
                  {showPrompt && <textarea className="field cr-prompt" readOnly rows={6} value={scriptPrompt(ask(), true)} onFocus={(e) => e.currentTarget.select()} />}
                </li>
                <li>
                  <span>Paste the AI&apos;s reply here — the chatter around it is cleaned away.</span>
                  <textarea className="field cr-script" rows={6} value={pasted} placeholder={"Title: …\nMeena (happy): …\nAmma: …"} onChange={(e) => setPasted(e.target.value)} />
                  {pasted.trim() && <p className={`cr-hint ${pastedLines.length ? "is-ok" : "is-bad"}`}>{pastedLines.length ? `${pastedLines.length} lines found${pastedClean.title ? ` · title: ${pastedClean.title}` : ""}` : "No lines found yet — each line needs  Name: words"}</p>}
                </li>
              </ol>
            </div>
          )}

          {source === "template" && (
            <div className="cr-templates">
              {templates.map((t) => (
                <button key={t.id} type="button" className="cr-tpl" aria-pressed={t.id === template.id} onClick={() => pickTemplate(t.id)}>
                  <span className="cr-tpl-badge">{t.badge}</span>
                  <b>{t.name}</b>
                  <small>{t.desc}</small>
                  <span className="cr-tpl-meta">{t.mode === "captions" ? "Text video" : "Cartoon"} · {t.format}</span>
                </button>
              ))}
            </div>
          )}

          {source === "own" && (
            <Row label="Your script" hint={<>One line per turn: <code>Meena (happy): Hello!</code> · Tanglish/Hinglish: <code>spoken | subtitle</code> · scene: <code>[bg: park]</code></>}>
              <textarea className="field cr-script" rows={7} value={own} placeholder={characters ? "[bg: room]\nMeena (happy): Amma, guess what!\nAmma: What now?" : "Narrator: Did you know the ocean has waterfalls?\nNarrator (shocked): The biggest one is under the sea!"} onChange={(e) => setOwn(e.target.value)} />
            </Row>
          )}
        </section>

        <section className="cr-sec">
          <h3 className="cr-sec-title"><span>2</span> Language</h3>
          <LanguagePicker value={s.language} onChange={(language: LanguageId) => setS((p) => ({ ...p, language }))} />
        </section>

        <section className="cr-sec" ref={keyRef}>
          <h3 className="cr-sec-title"><span>3</span> AI connection</h3>
          <KeyConnect keysText={keysText} onChange={onKeysChange} />
        </section>

        <section className="cr-sec">
          <h3 className="cr-sec-title"><span>4</span> Look &amp; sound</h3>
          <LookControls s={s} onChange={setS} showNarrator />
        </section>
      </>
    ) : (
      <>
        <section className="cr-sec">
          <h3 className="cr-sec-title"><Check size={14} /> Check the script</h3>
          <Row label="Video title">
            <input className="field" value={title} maxLength={90} onChange={(e) => setTitle(e.target.value)} />
          </Row>
          {problems.length > 0 && (
            <div className="note note-warn cr-inline-note">
              <span>{problems.length} {problems.length === 1 ? "line isn't" : "lines aren't"} written for {language.name} — the voice reads exactly what is written.</span>
              <button type="button" className="btn btn-sm" onClick={() => void fixLanguage()} disabled={Boolean(writing)}>
                {writing === "fix" ? <Loader2 size={13} className="spin" /> : <Wand2 size={13} />} Fix with Gemini
              </button>
            </div>
          )}
          <div className="cr-lines">
            {draftLines.map((l, i) => {
              const member = reviewCast.find((c) => c.name === l.speaker);
              const bad = problems.some((p) => p.index === i);
              return (
                <div key={`${i}-${l.speaker}`} className="cr-line" data-bad={bad}>
                  {characters && member ? <Avatar id={member.characterId} size={28} /> : <span className="cr-line-n">{i + 1}</span>}
                  <div>
                    <b>{l.speaker}{l.mood && l.mood !== "normal" ? <em> · {l.mood}</em> : null}</b>
                    <p>{l.text}</p>
                    {l.caption !== l.text && <small>{l.caption}</small>}
                  </div>
                </div>
              );
            })}
          </div>
          <details className="cr-raw">
            <summary>Edit the lines as text</summary>
            <textarea className="field cr-script" rows={8} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <p className="cr-hint">Format: <code>Name (mood): spoken words{s.language === "tanglish" || s.language === "hinglish" ? " | subtitle" : ""}</code></p>
          </details>
        </section>

        <section className="cr-sec">
          <h3 className="cr-sec-title"><span>✓</span> {characters ? "Cast & voices" : "Voice"}</h3>
          <CastEditor cast={reviewCast} characters={characters} onChange={setCast} />
        </section>

        <section className="cr-sec">
          <h3 className="cr-sec-title"><span>✓</span> Look &amp; sound</h3>
          <LookControls s={s} onChange={setS} />
          {s.voice === "ai" && !keys.length && (
            <div className="cr-key-wrap">
              <KeyConnect keysText={keysText} onChange={onKeysChange} why="AI voices are recorded with your free Gemini key. It stays in this browser." />
            </div>
          )}
        </section>

        <section className="cr-sec">
          <h3 className="cr-sec-title"><span>✓</span> When the MP4 is ready</h3>
          <Seg
            label="When the MP4 is ready"
            value={s.afterMake}
            onChange={(v) => setS({ ...s, afterMake: v })}
            items={[
              { id: "show", name: "Show it to me" },
              { id: "utubeflow", name: embedded ? "Add to Ready to Post" : "Upload with UTubeFlow" },
            ]}
          />
          {s.afterMake === "utubeflow" && (
            <div className="cr-flow-box">
              <Upload size={16} />
              <div>
                {embedded ? (
                  <p>The finished video goes straight to UTubeFlow&apos;s <b>Ready to Post</b>, with its title and description.</p>
                ) : (
                  <>
                    <p>The finished video opens in <b>UTubeFlow</b> (free YouTube uploader) with its title and description filled in — pick <b>Upload now</b> or a time there.</p>
                    {flowLinked ? (
                      <p className="cr-flow-ok"><Check size={14} /> UTubeFlow tab is connected</p>
                    ) : (
                      <button type="button" className="btn btn-sm" onClick={() => connectUTubeFlow(s.format === "9:16" ? "short" : "video")}>
                        <ExternalLink size={13} /> Open UTubeFlow now &amp; sign in (optional)
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </section>
      </>
    );

  return createPortal(
    <div className="cr-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && stage === "setup" && !writing) close(); }}>
      <div className="cr-modal" role="dialog" aria-modal="true" aria-label="Create a video">
        <header className="cr-modal-head">
          <span className="cr-badge"><Sparkles size={12} /> Video Maker</span>
          <div className="cr-mode">
            <button type="button" className="cr-mode-btn" aria-expanded={modeMenu} onClick={() => setModeMenu((v) => !v)} disabled={stage === "review"}>
              <ModeIcon size={17} /> {MODES[s.mode].title} {stage === "setup" && <ChevronDown size={15} />}
            </button>
            {modeMenu && (
              <div className="cr-mode-menu" role="menu">
                {(Object.keys(MODES) as VideoMode[]).map((m) => {
                  const M = MODES[m];
                  return (
                    <button key={m} type="button" role="menuitemradio" aria-checked={s.mode === m} onClick={() => setMode(m)}>
                      <M.icon size={17} />
                      <span><b>{M.title}</b><small>{M.hint}</small></span>
                      {s.mode === m && <Check size={15} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <button type="button" className="btn btn-ghost btn-icon" onClick={close} aria-label="Close"><X size={18} /></button>
        </header>

        <div className="cr-stepper" aria-label="Steps">
          <span data-on={stage === "setup"} data-done={stage === "review"}>1 · Script &amp; settings</span>
          <i />
          <span data-on={stage === "review"}>2 · Check &amp; generate</span>
          <i />
          <span>3 · Your MP4</span>
        </div>

        <div className="cr-modal-body">
          <aside className="cr-modal-side">
            <LivePreview
              key={stage}
              project={stage === "review" ? reviewProject : setupProject}
              fonts={fonts}
              tag={stage === "review" ? "Preview · free voice (MP4 uses AI voice)" : source === "gemini" || source === "paste" ? "Sample · your script comes next" : "Preview · free browser voice"}
            />
          </aside>
          <div className="cr-modal-main" ref={mainRef}>
            {errorNote}
            {writing && (
              <div className="cr-live" aria-live="polite">
                <div className="cr-live-head">
                  <Loader2 size={14} className="spin" /> {writing === "fix" ? `Putting every line in ${language.name}…` : "Gemini is writing your script…"}
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => abortRef.current?.abort()}><Square size={12} /> Stop</button>
                </div>
                {live && <pre>{live}</pre>}
              </div>
            )}
            {body}
          </div>
        </div>

        <footer className="cr-modal-foot">
          {stage === "setup" ? (
            <>
              <span className="cr-foot-note">{keys.length ? "Gemini connected" : source === "gemini" ? "Connect Gemini to write with AI" : "Nothing is spent until you generate"}</span>
              <div className="cr-foot-actions">
                <button type="button" className="btn" onClick={close}>Cancel</button>
                <button type="button" className="btn btn-primary" onClick={next} disabled={Boolean(writing)}>
                  {writing ? <Loader2 size={15} className="spin" /> : source === "gemini" ? <Sparkles size={15} /> : null}
                  {source === "gemini" ? "Write the script" : "Next: check the script"}
                </button>
              </div>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-ghost" onClick={() => { setStage("setup"); setError(""); }} disabled={Boolean(writing)}><ArrowLeft size={15} /> Back</button>
              <div className="cr-foot-actions">
                {source === "gemini" && (
                  <button type="button" className="btn" onClick={() => void writeWithGemini()} disabled={Boolean(writing)}><RefreshCw size={14} /> Write again</button>
                )}
                <button type="button" className="btn btn-accent" onClick={generate} disabled={Boolean(writing) || !draftLines.length}>
                  <Sparkles size={15} /> {s.afterMake === "utubeflow" ? (embedded ? "Generate & add to Ready to Post" : "Generate & upload") : "Generate video"}
                </button>
              </div>
            </>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  );
}
