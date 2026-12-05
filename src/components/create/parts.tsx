"use client";

import { Check, ExternalLink, KeyRound, Loader2, Pause, Play } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Avatar } from "@/components/Avatar";
import { Select, type Option } from "@/components/Select";
import { usePlayer } from "@/components/usePlayer";
import { buildTimeline } from "@/engine/audio";
import { BACKGROUNDS } from "@/engine/backgrounds";
import { CHARACTERS, STYLES, VOICES } from "@/engine/characters";
import type { Quality } from "@/engine/export";
import { checkKey, splitKeys } from "@/engine/gemini";
import { SPOKEN_LANGUAGES, joinLanguageId, parseScript, splitLanguageId, type ScriptChoice } from "@/engine/script";
import type { CastMember, Format, LanguageId, Project, SubtitlePosition, SubtitleStyle } from "@/engine/types";
import { clock, loadFonts, messageOf, type CreateSettings } from "@/lib/create";

export const FORMATS: Array<{ id: Format; name: string }> = [
  { id: "9:16", name: "9:16 Shorts" },
  { id: "16:9", name: "16:9 YouTube" },
  { id: "1:1", name: "1:1 Post" },
];
const SUB_STYLES: Array<{ id: SubtitleStyle; name: string }> = [
  { id: "pop", name: "Pop" },
  { id: "karaoke", name: "Karaoke" },
  { id: "box", name: "Box" },
  { id: "clean", name: "Clean" },
  { id: "off", name: "Off" },
];
const SUB_POSITIONS: Array<{ id: SubtitlePosition; name: string }> = [
  { id: "top", name: "Top" },
  { id: "middle", name: "Middle" },
  { id: "bottom", name: "Bottom" },
];
const MUSIC: Array<{ id: CreateSettings["music"]; name: string }> = [
  { id: "funny", name: "Funny" },
  { id: "smooth", name: "Smooth" },
  { id: "chill", name: "Chill" },
  { id: "suspense", name: "Suspense" },
  { id: "none", name: "None" },
];
const QUALITIES: Array<{ id: Quality; name: string }> = [
  { id: 720, name: "720p" },
  { id: 1080, name: "1080p" },
  { id: 1440, name: "1440p" },
  { id: 2160, name: "4K" },
];
export const HIGHLIGHTS = ["#FFD166", "#80ED99", "#5CC8FF", "#FF8FAB", "#FF6B6B", "#C9B6FF", "#FFFFFF"];
const PLAIN_COLORS: Array<[string, string]> = [["#111111", "Black"], ["#0f1b2d", "Navy"], ["#1d3a2a", "Forest"], ["#3b1f4a", "Plum"], ["#f6f4ef", "Paper"], ["#ffffff", "White"], ["#ffd84d", "Yellow"]];

export const characterOptions: Array<Option<string>> = CHARACTERS.map((c) => ({
  value: c.id,
  label: c.name,
  hint: c.blurb,
  group: STYLES.find((s) => s.id === c.style)?.name,
  icon: <Avatar id={c.id} size={28} />,
}));
export const voiceOptions: Array<Option<string>> = VOICES.map((v) => ({ value: v.name, label: v.name, hint: v.tone, group: v.kind === "F" ? "Female voices" : "Male voices" }));
const sceneOptions: Array<Option<string>> = [
  { value: "auto", label: "Auto — the script picks", hint: "Gemini chooses a place that fits" },
  ...BACKGROUNDS.slice(0, 12).map((b) => ({
    value: b.id,
    label: b.name,
    icon: <span aria-hidden="true" className="cr-scene-dot" style={{ background: `linear-gradient(${b.swatch[0]} 0 62%, ${b.swatch[1]} 62%)` }} />,
  })),
];

/** A row of choices where one is on. */
export function Seg<T extends string | number>({ value, onChange, items, label, disabled }: { value: T; onChange: (v: T) => void; items: Array<{ id: T; name: string }>; label: string; disabled?: boolean }) {
  return (
    <div className="seg cr-seg" role="group" aria-label={label}>
      {items.map((it) => (
        <button key={String(it.id)} type="button" aria-pressed={value === it.id} disabled={disabled} onClick={() => onChange(it.id)}>
          {it.name}
        </button>
      ))}
    </div>
  );
}

export function Row({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="cr-row">
      <span className="lbl">{label}</span>
      {children}
      {hint && <p className="cr-hint">{hint}</p>}
    </div>
  );
}

/** Spoken language, then (for Tamil and Hindi) which letters the subtitles use. */
export function LanguagePicker({ value, onChange }: { value: LanguageId; onChange: (v: LanguageId) => void }) {
  const { spoken, subScript } = splitLanguageId(value);
  const meta = SPOKEN_LANGUAGES.find((l) => l.id === spoken) ?? SPOKEN_LANGUAGES[0];
  return (
    <div className="cr-lang">
      <div className="cv-lang-row" role="radiogroup" aria-label="Voice language">
        {SPOKEN_LANGUAGES.map((l) => (
          <button key={l.id} type="button" role="radio" aria-checked={spoken === l.id} onClick={() => onChange(joinLanguageId(l.id, l.hasLatinSub && spoken === l.id ? subScript : l.hasLatinSub ? "latin" : "native"))}>
            <b>{l.name}</b>
            <small>{l.native}</small>
          </button>
        ))}
      </div>
      {meta.hasLatinSub && (
        <div className="cr-lang-sub">
          <span className="cr-hint">Subtitles in</span>
          <Seg<ScriptChoice>
            label="Subtitle letters"
            value={subScript}
            onChange={(sc) => onChange(joinLanguageId(spoken, sc))}
            items={[
              { id: "latin", name: meta.latinSubLabel ?? "English letters" },
              { id: "native", name: meta.nativeSubLabel ?? meta.native },
            ]}
          />
        </div>
      )}
    </div>
  );
}

/** Loads the drawing fonts once; the number changes when they arrive, so canvases redraw. */
export function useFonts(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    void loadFonts().then(() => live && setN((x) => x + 1));
    return () => {
      live = false;
    };
  }, []);
  return n;
}

/** The video as it will look, playable with the browser's free voice (nothing spent). */
export function LivePreview({ project, fonts, tag }: { project: Project; fonts: number; tag?: string }) {
  const lines = useMemo(() => parseScript(project.script).lines, [project.script]);
  const timeline = useMemo(() => buildTimeline(lines, project, null), [lines, project]);
  const player = usePlayer(project, timeline, null, fonts, false, true);
  const { seek } = player;

  // Still frame from inside the first line, so the people and a caption show.
  useEffect(() => {
    const first = timeline.spans[0];
    if (first) seek(first.start + Math.min(0.9, (first.end - first.start) / 2));
  }, [timeline, seek]);

  return (
    <div className="cr-preview" data-format={project.format}>
      <div className="cr-preview-frame">
        <canvas ref={player.canvasRef} width={player.width} height={player.height} aria-label="Video preview" />
        <button type="button" className="cr-play" onClick={() => (player.playing ? player.stop() : player.playFrom(0))} aria-label={player.playing ? "Stop preview" : "Play preview"}>
          {player.playing ? <Pause size={18} /> : <Play size={18} />}
        </button>
      </div>
      <div className="cr-preview-foot">
        <span>{tag ?? "Preview · free browser voice"}</span>
        <span className="tabular-nums">{clock(player.time)} / {clock(timeline.duration)}</span>
      </div>
      <div className="bar"><i style={{ width: `${timeline.duration ? (player.time / timeline.duration) * 100 : 0}%` }} /></div>
    </div>
  );
}

/** Connect a free Gemini key (kept only in this browser). */
export function KeyConnect({ keysText, onChange, why }: { keysText: string; onChange: (text: string) => void; why?: string }) {
  const keys = splitKeys(keysText);
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function connect() {
    const fresh = splitKeys(input).filter((k) => !keys.includes(k));
    if (!fresh.length) return setMsg({ ok: false, text: keys.length ? "That key is already connected." : "Paste your Gemini API key first." });
    setBusy(true);
    setMsg(null);
    const results = await Promise.all(fresh.map((k) => checkKey(k).then(() => ({ k, ok: true, err: "" }), (e) => ({ k, ok: false, err: messageOf(e) }))));
    setBusy(false);
    const good = results.filter((r) => r.ok).map((r) => r.k);
    if (!good.length) return setMsg({ ok: false, text: results[0]?.err || "That key didn't pass Google's check." });
    onChange([...keys, ...good].join(", "));
    setInput("");
    setEditing(false);
    setMsg({ ok: true, text: `${good.length === 1 ? "Key" : `${good.length} keys`} connected.` });
  }

  async function test() {
    setBusy(true);
    const results = await Promise.all(keys.map((k) => checkKey(k).then(() => true, () => false)));
    setBusy(false);
    const good = results.filter(Boolean).length;
    setMsg(good === keys.length ? { ok: true, text: keys.length > 1 ? `All ${keys.length} keys work.` : "Your key works." } : { ok: good > 0, text: `${good} of ${keys.length} keys work.` });
  }

  return (
    <div className="cr-key" data-on={keys.length > 0}>
      <div className="cr-key-head">
        <span className="cr-key-icon">{keys.length ? <Check size={15} /> : <KeyRound size={15} />}</span>
        <div className="cr-key-text">
          <b>{keys.length ? `Gemini connected · ${keys.length} ${keys.length === 1 ? "key" : "keys"}` : "Connect Gemini (free)"}</b>
          <small>{why ?? "Writes the script and records the voices. The key stays in this browser and goes only to Google."}</small>
        </div>
        {keys.length > 0 && !editing && (
          <div className="cr-key-actions">
            <button type="button" className="btn btn-sm" onClick={() => void test()} disabled={busy}>{busy ? <Loader2 size={13} className="spin" /> : "Test"}</button>
            <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>Add key</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => { onChange(""); setMsg(null); }}>Remove</button>
          </div>
        )}
      </div>
      {(!keys.length || editing) && (
        <div className="cr-key-form">
          <input className="field" type="password" autoComplete="off" spellCheck={false} placeholder="Paste your Gemini API key (AIza…)" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void connect()} aria-label="Gemini API key" />
          <button type="button" className="btn btn-primary" onClick={() => void connect()} disabled={busy}>{busy ? <Loader2 size={15} className="spin" /> : null} Connect</button>
          {editing && <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>Cancel</button>}
        </div>
      )}
      {(!keys.length || editing) && (
        <a className="cr-key-link" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">
          Get a free key from Google AI Studio <ExternalLink size={12} />
        </a>
      )}
      {msg && <p className={`cr-key-msg ${msg.ok ? "is-ok" : "is-bad"}`} role="status">{msg.text}</p>}
    </div>
  );
}

/** Who plays each name, and with which voice. */
export function CastEditor({ cast, characters, onChange }: { cast: CastMember[]; characters: boolean; onChange: (cast: CastMember[]) => void }) {
  if (!cast.length) return null;
  const set = (name: string, patch: Partial<CastMember>) => onChange(cast.map((c) => (c.name === name ? { ...c, ...patch } : c)));
  return (
    <div className="cr-cast">
      {cast.map((m) => (
        <div key={m.name} className="cr-cast-row">
          {characters && <Avatar id={m.characterId} size={36} />}
          <b className="cr-cast-name">{m.name}</b>
          {characters && (
            <div className="cr-cast-sel">
              <Select<string>
                small
                search
                value={m.characterId}
                options={characterOptions}
                ariaLabel={`Character for ${m.name}`}
                onChange={(id) => set(m.name, { characterId: id, voice: CHARACTERS.find((c) => c.id === id)?.voice ?? m.voice })}
              />
            </div>
          )}
          <div className="cr-cast-sel">
            <Select<string> small value={m.voice} options={voiceOptions} ariaLabel={`Voice for ${m.name}`} onChange={(v) => set(m.name, { voice: v })} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** How the video looks and sounds — used in the popup and in "Quick changes". */
export function LookControls({ s, onChange, showQuality = true, showVoice = true, showNarrator = false }: { s: CreateSettings; onChange: (s: CreateSettings) => void; showQuality?: boolean; showVoice?: boolean; showNarrator?: boolean }) {
  const set = <K extends keyof CreateSettings>(k: K, v: CreateSettings[K]) => onChange({ ...s, [k]: v });
  const [more, setMore] = useState(false);
  return (
    <div className="cr-look">
      <Row label="Shape">
        <Seg<Format> label="Shape" value={s.format} onChange={(v) => set("format", v)} items={FORMATS} />
      </Row>
      {s.mode === "characters" ? (
        <Row label="Scene">
          <Select<string> value={s.background} options={sceneOptions} ariaLabel="Scene" onChange={(v) => set("background", v)} />
        </Row>
      ) : (
        <Row label="Screen colour">
          <div className="cr-swatches">
            {PLAIN_COLORS.map(([c, name]) => (
              <button key={c} type="button" className="cr-swatch" title={name} aria-label={name} aria-pressed={s.plainColor === c} style={{ background: c }} onClick={() => set("plainColor", c)} />
            ))}
          </div>
        </Row>
      )}
      <Row label="Captions">
        <Seg<SubtitleStyle> label="Caption style" value={s.subtitleStyle} onChange={(v) => set("subtitleStyle", v)} items={SUB_STYLES} />
      </Row>
      {s.subtitleStyle !== "off" && (
        <div className="cr-two">
          <Row label="Position">
            <Seg<SubtitlePosition> label="Caption position" value={s.subtitlePosition} onChange={(v) => set("subtitlePosition", v)} items={SUB_POSITIONS} />
          </Row>
          <Row label="Word colour">
            <div className="cr-swatches">
              {HIGHLIGHTS.map((c) => (
                <button key={c} type="button" className="cr-swatch" aria-label={`Highlight ${c}`} aria-pressed={s.highlight === c} style={{ background: c }} onClick={() => set("highlight", c)} />
              ))}
            </div>
          </Row>
        </div>
      )}
      <Row label="Music">
        <Seg<CreateSettings["music"]> label="Music" value={s.music} onChange={(v) => set("music", v)} items={MUSIC} />
      </Row>
      {showVoice && (
        <Row label="Voice" hint={s.voice === "ai" ? "Real AI voices with lip sync — uses your free Gemini key." : "No voice: captions and music only. No key needed."}>
          <Seg<CreateSettings["voice"]> label="Voice" value={s.voice} onChange={(v) => set("voice", v)} items={[{ id: "ai", name: "AI voice (Gemini)" }, { id: "none", name: "No voice" }]} />
        </Row>
      )}
      {showNarrator && s.mode === "captions" && s.voice === "ai" && (
        <Row label="Narrator voice">
          <Select<string> value={s.narratorVoice} options={voiceOptions} ariaLabel="Narrator voice" onChange={(v) => set("narratorVoice", v)} />
        </Row>
      )}
      {showQuality && (
        <Row label="Quality">
          <Seg<Quality> label="Quality" value={s.quality} onChange={(v) => set("quality", v)} items={QUALITIES} />
        </Row>
      )}
      <button type="button" className="cr-more" aria-expanded={more} onClick={() => setMore((m) => !m)}>
        {more ? "Fewer options" : "More options"} — camera, colour look, badge, end card
      </button>
      {more && (
        <div className="cr-look-more">
          {s.mode === "characters" && (
            <Row label="Camera">
              <Seg label="Camera" value={s.camera} onChange={(v) => set("camera", v)} items={[{ id: "still", name: "Still" }, { id: "calm", name: "Calm" }, { id: "dynamic", name: "Follow speaker" }]} />
            </Row>
          )}
          <Row label="Colour look">
            <Seg label="Colour look" value={s.filter} onChange={(v) => set("filter", v)} items={[{ id: "none", name: "Natural" }, { id: "warm", name: "Warm" }, { id: "cool", name: "Cool" }, { id: "vivid", name: "Vivid" }, { id: "cinema", name: "Cinema" }]} />
          </Row>
          <div className="cr-two">
            <Row label="Corner badge">
              <input className="field" value={s.badge} maxLength={24} placeholder="e.g. PART 1" onChange={(e) => set("badge", e.target.value)} />
            </Row>
            <Row label="End card text">
              <input className="field" value={s.endCard} maxLength={60} placeholder="e.g. Follow for part 2" onChange={(e) => set("endCard", e.target.value)} />
            </Row>
          </div>
          <label className="switch">
            <span>Capital letters in captions</span>
            <input type="checkbox" checked={s.upper} onChange={(e) => set("upper", e.target.checked)} />
          </label>
          <label className="switch">
            <span>Progress bar</span>
            <input type="checkbox" checked={s.progressBar} onChange={(e) => set("progressBar", e.target.checked)} />
          </label>
          <label className="switch">
            <span>Sound effects</span>
            <input type="checkbox" checked={s.sfx} onChange={(e) => set("sfx", e.target.checked)} />
          </label>
          {s.music !== "none" && (
            <Row label={`Music volume · ${Math.round(s.musicVolume * 100)}%`}>
              <input type="range" min={0} max={1} step={0.05} value={s.musicVolume} onChange={(e) => set("musicVolume", Number(e.target.value))} />
            </Row>
          )}
        </div>
      )}
    </div>
  );
}
