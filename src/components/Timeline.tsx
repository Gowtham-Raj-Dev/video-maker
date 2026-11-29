"use client";

import {
  ArrowLeft, ArrowRight, Clapperboard, CopyPlus, Film, Image as ImageIcon, Mic, Music, Plus, Scissors, Sparkles, Trash2, Type, Video, ZoomIn, ZoomOut,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Avatar } from "@/components/Avatar";
import { BACKGROUNDS } from "@/engine/backgrounds";
import type { MusicId, Project, Span, Timeline, TransitionType } from "@/engine/types";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export type AddClipAction = "dialogue" | "video" | "card" | "scene";

interface TimelineProps {
  timeline: Timeline;
  time: number;
  onSeek: (t: number) => void;
  project: Project;
  colorOf: (name: string) => string;
  characters: boolean;
  selected: number | null;
  onSelect: (i: number) => void;
  onOpen: (tab: "scene" | "audio") => void;
  onAddClip: (action: AddClipAction) => void;
  onMoveClip: (i: number, dir: -1 | 1) => void;
  onDuplicateClip: (i: number) => void;
  onSplitClip: (i: number) => void;
  onDeleteClip: (i: number) => void;
  onCycleTransition: (i: number) => void;
  videoName: string;
  musicLabel: string;
}

const TX_LABELS: Record<TransitionType, string> = {
  cut: "Cut",
  fade: "Fade",
  slide: "Slide",
  zoom: "Zoom",
};

export function CanvaTimeline({
  timeline,
  time,
  onSeek,
  project,
  colorOf,
  characters,
  selected,
  onSelect,
  onOpen,
  onAddClip,
  onMoveClip,
  onDuplicateClip,
  onSplitClip,
  onDeleteClip,
  onCycleTransition,
  videoName,
  musicLabel,
}: TimelineProps) {
  const innerRef = useRef<HTMLDivElement>(null);
  const addBtnRef = useRef<HTMLButtonElement>(null);
  const addPopRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [addOpen, setAddOpen] = useState(false);
  const [popPos, setPopPos] = useState<{ right: number; bottom: number } | null>(null);

  useLayoutEffect(() => {
    if (!addOpen) return;
    const place = () => {
      const r = addBtnRef.current?.getBoundingClientRect();
      if (!r) return;
      setPopPos({
        right: Math.max(10, window.innerWidth - r.right),
        bottom: Math.max(10, window.innerHeight - r.top + 8),
      });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [addOpen]);

  useEffect(() => {
    if (!addOpen) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (addPopRef.current?.contains(target) || addBtnRef.current?.contains(target)) return;
      setAddOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [addOpen]);

  const d = Math.max(timeline.duration, 0.01);
  const pct = (t: number) => `${(Math.max(0, Math.min(d, t)) / d) * 100}%`;
  const step = [1, 2, 5, 10, 15, 30, 60].find((s) => d / zoom / s <= 10) ?? 120;
  const ticks: number[] = [];
  for (let t = 0; t <= d + 1e-6; t += step) ticks.push(t);
  const minor: number[] = [];
  for (let t = 0; t <= d + 1e-6; t += step / 2) minor.push(t);

  const sceneName = (id: string) =>
    id === "plain"
      ? "Plain colour"
      : id === "custom"
        ? "Your picture"
        : id === "video"
          ? `Your video${videoName ? ` · ${videoName}` : ""}`
          : BACKGROUNDS.find((b) => b.id === id)?.name ?? id;

  const sceneSwatch = (id: string) => {
    if (id === "plain") return project.plainColor;
    if (id === "video") return "repeating-linear-gradient(90deg, #16151a 0 3px, #555 3px 5px)";
    const b = BACKGROUNDS.find((x) => x.id === id);
    return b ? `linear-gradient(${b.swatch[0]} 0 60%, ${b.swatch[1]} 60%)` : "var(--surface-3)";
  };

  const scenes: Array<{ id: string; start: number; end: number }> = [];
  let curBg = project.background;
  let from = 0;
  if (characters && project.background !== "video" && project.background !== "custom") {
    timeline.spans.forEach((s, i) => {
      if (!s.line.bg || s.line.bg === curBg) return;
      if (i > 0) {
        scenes.push({ id: curBg, start: from, end: s.start - 0.2 });
        from = s.start - 0.2;
      }
      curBg = s.line.bg;
    });
  }
  scenes.push({ id: curBg, start: from, end: d });

  const seekAt = (clientX: number) => {
    const r = innerRef.current?.getBoundingClientRect();
    if (r) onSeek(((clientX - r.left) / r.width) * d);
  };

  const castMap = new Map(project.cast.map((c) => [c.name, c]));

  const clipTitle = (s: Span) => {
    if (s.clip) return s.clip.name || (s.clip.kind === "video" ? "Video clip" : s.clip.title || "Title card");
    return s.line.speaker;
  };

  const clipSub = (s: Span) => {
    if (s.clip) return s.clip.kind === "video" ? `${(s.end - s.start).toFixed(1)}s video` : s.clip.title || s.clip.subtitle || "Title card";
    return s.line.caption;
  };

  const selectedSpan = selected !== null ? timeline.spans[selected] : null;

  return (
    <div className="cv-tl-wrap">
      <div className="cv-tl-bar">
        <div className="cv-tl-bar-left">
          <span className="cv-tl-tag">Timeline · {timeline.spans.length} {timeline.spans.length === 1 ? "clip" : "clips"}</span>
          {selected !== null && selectedSpan && (
            <div className="cv-tl-sel-actions">
              <button type="button" className="btn btn-sm btn-ghost" disabled={selected === 0} onClick={() => onMoveClip(selected, -1)} title="Move clip earlier">
                <ArrowLeft size={13} />
              </button>
              <button type="button" className="btn btn-sm btn-ghost" disabled={selected >= timeline.spans.length - 1} onClick={() => onMoveClip(selected, 1)} title="Move clip later">
                <ArrowRight size={13} />
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => onSplitClip(selected)} title="Split clip into two">
                <Scissors size={13} /> <span className="hidden md:inline">Split</span>
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => onDuplicateClip(selected)} title="Duplicate clip">
                <CopyPlus size={13} />
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => onCycleTransition(selected)} title="Cycle clip transition">
                <Sparkles size={13} /> {TX_LABELS[selectedSpan.line.transition ?? "cut"]}
              </button>
              <button type="button" className="btn btn-sm btn-ghost li-del" onClick={() => onDeleteClip(selected)} title="Delete clip">
                <Trash2 size={13} />
              </button>
            </div>
          )}
        </div>
        <div className="cv-tl-bar-right">
          <button type="button" className="btn btn-sm" onClick={() => onAddClip("video")} title="Upload & append MP4/WebM clip at end">
            <Video size={13} /> <span className="hidden sm:inline">+ Video clip</span>
          </button>
          <button type="button" className="btn btn-sm btn-ghost btn-icon" onClick={() => setZoom((z) => Math.max(1, +(z - 0.5).toFixed(1)))} disabled={zoom <= 1} title="Zoom out timeline" aria-label="Zoom out timeline">
            <ZoomOut size={14} />
          </button>
          <span className="cv-tl-zoom">{zoom.toFixed(1)}×</span>
          <button type="button" className="btn btn-sm btn-ghost btn-icon" onClick={() => setZoom((z) => Math.min(4, +(z + 0.5).toFixed(1)))} disabled={zoom >= 4} title="Zoom in timeline" aria-label="Zoom in timeline">
            <ZoomIn size={14} />
          </button>
        </div>
      </div>

      {/* 3-column grid: Labels | Scrollable Tracks | Pinned "+" End Slot aligned directly with Clips row */}
      <div className="cv-tl-grid">
        <div className="tl2-labels" aria-hidden="true">
          <div className="tl2-corner" />
          <div className="tl2-label cv-tl-main-lbl"><Film size={13} /> Clips</div>
          <div className="tl2-label tl2-sm"><ImageIcon size={13} /> Scene</div>
          <div className="tl2-label tl2-sm"><Music size={13} /> Music</div>
        </div>

        <div className="cv-tl-scroll">
          <div
            className="tl2-area cv-tl-area"
            style={{ width: zoom > 1 ? `${zoom * 100}%` : "100%" }}
            role="slider"
            tabIndex={0}
            aria-label="Timeline"
            aria-valuemin={0}
            aria-valuemax={Math.round(d)}
            aria-valuenow={Math.round(time)}
            aria-valuetext={`${clock(time)} of ${clock(d)}`}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              seekAt(e.clientX);
            }}
            onPointerMove={(e) => {
              if (e.buttons & 1) seekAt(e.clientX);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") {
                e.preventDefault();
                onSeek(time + 1);
              }
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                onSeek(time - 1);
              }
            }}
          >
            <div className="tl2-inner" ref={innerRef}>
              <div className="tl2-ruler">
                {minor.map((t) => (
                  <i key={`m${t}`} style={{ left: pct(t) }} />
                ))}
                {ticks.map((t) => (
                  <span key={t} style={{ left: pct(t) }}>
                    {clock(t)}
                  </span>
                ))}
              </div>

              <div className="tl2-lane cv-tl-clips-lane">
                {timeline.spans.map((s, i) => {
                  const isMedia = Boolean(s.clip);
                  const c = isMedia ? (s.clip?.kind === "video" ? "#0D9488" : "#D97706") : colorOf(s.line.speaker);
                  const on = time >= s.start && time <= s.end;
                  const pause = s.line.pause ?? 0;
                  const dur = (s.end - s.start).toFixed(1);
                  const member = !isMedia ? castMap.get(s.line.speaker) : undefined;
                  const tx = s.line.transition;
                  return (
                    <div key={i}>
                      {pause > 0 && (
                        <div className="tl2-pause" style={{ left: pct(s.start - pause), width: pct(pause) }} title={`${pause} s pause`}>
                          <span>{pause}s</span>
                        </div>
                      )}
                      <button
                        type="button"
                        className="tl2-clip cv-clip-card"
                        data-on={on}
                        data-sel={selected === i}
                        data-media={isMedia}
                        title={`${clipTitle(s)}: ${clipSub(s)} (${dur}s) — click to edit`}
                        style={{
                          left: pct(s.start),
                          width: pct(s.end - s.start),
                          borderColor: c,
                          background: `color-mix(in srgb, ${c} ${on || selected === i ? 28 : 16}%, var(--surface))`,
                        }}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          onSelect(i);
                          onSeek(s.start + 0.01);
                        }}
                      >
                        <div className="cv-clip-top">
                          {isMedia ? (
                            <span className="cv-clip-ico" style={{ background: c }}>
                              {s.clip?.kind === "video" ? <Video size={10} /> : <Type size={10} />}
                            </span>
                          ) : characters && member ? (
                            <Avatar id={member.characterId} size={18} />
                          ) : (
                            <span className="cv-clip-ico" style={{ background: c }}>
                              <Mic size={10} />
                            </span>
                          )}
                          <b>{clipTitle(s)}</b>
                          {tx && tx !== "cut" && <em className="cv-clip-tx">{TX_LABELS[tx]}</em>}
                          <small className="cv-clip-dur">{dur}s</small>
                        </div>
                        <span className="cv-clip-sub">{clipSub(s)}</span>
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="tl2-lane tl2-sm">
                {scenes.map((s, i) => (
                  <button
                    type="button"
                    key={i}
                    className="tl2-bar"
                    style={{ left: pct(s.start), width: pct(s.end - s.start) }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => onOpen("scene")}
                    title="Change the scene"
                  >
                    <i style={{ background: sceneSwatch(s.id) }} />
                    <span>{sceneName(s.id)}</span>
                  </button>
                ))}
              </div>

              <div className="tl2-lane tl2-sm">
                {(project.music as MusicId) === "none" ? (
                  <button type="button" className="tl2-empty" onPointerDown={(e) => e.stopPropagation()} onClick={() => onOpen("audio")}>
                    No music · add
                  </button>
                ) : (
                  <button
                    type="button"
                    className="tl2-bar tl2-music"
                    style={{ left: 0, width: "100%", opacity: 0.45 + project.musicVolume * 0.55 }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => onOpen("audio")}
                    title="Change the music"
                  >
                    <span>
                      {musicLabel}
                      {project.duck ? " · quieter under voices" : ""}
                      {timeline.silent ? " · plays once voices are recorded" : ""}
                    </span>
                  </button>
                )}
              </div>

              <div className="tl2-head" style={{ left: pct(time) }}>
                <b />
              </div>
            </div>
          </div>
        </div>

        {/* Right end column aligned row-by-row with the timeline tracks */}
        <div className="cv-tl-end">
          <div className="cv-tl-end-corner" />
          <div className="cv-tl-end-clips">
            <button
              ref={addBtnRef}
              type="button"
              className="cv-tl-add-btn"
              aria-expanded={addOpen}
              aria-label="Add clip to end of timeline"
              title="Add video clip, talking line, or outro card to the end"
              onClick={() => setAddOpen((o) => !o)}
            >
              <Plus size={18} />
            </button>
          </div>
          <div className="cv-tl-end-sm" />
          <div className="cv-tl-end-sm" />
        </div>
      </div>

      {/* Portal menu so it is NEVER clipped or cropped by timeline overflow */}
      {addOpen && popPos && createPortal(
        <div
          ref={addPopRef}
          className="cv-tl-add-pop"
          role="menu"
          style={{ position: "fixed", right: popPos.right, bottom: popPos.bottom }}
        >
          <div className="cv-tl-add-head">Add to end of timeline</div>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setAddOpen(false);
              onAddClip("video");
            }}
          >
            <Video size={16} />
            <span>
              <b>Add Video Clip</b>
              <small>Upload MP4 / WebM at the end</small>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setAddOpen(false);
              onAddClip("dialogue");
            }}
          >
            <Mic size={16} />
            <span>
              <b>Talking Character Clip</b>
              <small>Add a speaking line at the end</small>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setAddOpen(false);
              onAddClip("card");
            }}
          >
            <Type size={16} />
            <span>
              <b>Title / Image / Outro Card</b>
              <small>Add text or photo slide at the end</small>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setAddOpen(false);
              onAddClip("scene");
            }}
          >
            <Clapperboard size={16} />
            <span>
              <b>New Scene + Dialogue</b>
              <small>Change background &amp; continue</small>
            </span>
          </button>
        </div>,
        document.body,
      )}
    </div>
  );
}
