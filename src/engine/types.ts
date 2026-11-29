export type Mood = "normal" | "happy" | "sad" | "shocked" | "sleep" | "proud" | "deadpan" | "angry";
export type Arm = "down" | "hold" | "point" | "up" | "facepalm" | "clasp";
export type Format = "9:16" | "16:9" | "1:1";
export type SubtitleStyle = "pop" | "box" | "karaoke" | "clean" | "off";
export type SubtitlePosition = "top" | "middle" | "bottom";
export type MusicId = "none" | "funny" | "chill" | "smooth" | "suspense" | "custom";
/** "characters": cartoon people act the lines; "captions": no people, just big subtitles on a plain screen (or a scene). */
export type VideoMode = "characters" | "captions";
export type CameraStyle = "still" | "calm" | "dynamic";
export type TransitionType = "cut" | "fade" | "slide" | "zoom";
export type VideoFilter = "none" | "warm" | "cool" | "vivid" | "cinema";

/** An extra video clip or title/image card placed directly on the timeline. */
export interface MediaClip {
  id: string;
  kind: "video" | "card";
  name: string;
  /** Seconds (for card, or full source duration for video). */
  duration: number;
  /** Video trim start in seconds. */
  trimStart?: number;
  /** Video trim end in seconds. */
  trimEnd?: number;
  /** Video clip volume 0–1. */
  volume?: number;
  /** How a video or image clip fits the frame. */
  fit?: "cover" | "contain";
  /** Optional caption shown over the clip. */
  caption?: string;
  /** Card title text. */
  title?: string;
  /** Card subtitle text. */
  subtitle?: string;
  /** Card background color. */
  bgColor?: string;
  /** Whether the card has an uploaded image in IndexedDB. */
  hasImage?: boolean;
}

/** Things the visitor brought that don't fit in a saved project: they last until the page is closed. */
export interface Assets {
  bgImage: CanvasImageSource | null;
  bgSize: [number, number];
  /** Mono, at MIX_RATE. */
  music: Float32Array | null;
  /** The visitor's own video, drawn behind everything when the background is "video". */
  bgVideo?: HTMLVideoElement | null;
  /** That video's sound, mono at MIX_RATE (null when it has none). */
  videoAudio?: Float32Array | null;
  /** Uploaded video clips placed on the timeline via "+ Add Clip", keyed by clipId. */
  clipVideos?: Record<string, HTMLVideoElement>;
  /** Decoded mono audio for uploaded video clips, keyed by clipId. */
  clipAudio?: Record<string, Float32Array | null>;
  /** Uploaded images for card/image clips, keyed by clipId. */
  clipImages?: Record<string, { img: CanvasImageSource; size: [number, number] }>;
}
export type LanguageId = "tamil" | "tanglish" | "english" | "telugu" | "hindi" | "hinglish";

/** One spoken line or appended clip of the script. */
export interface Line {
  /** The name written in the script (or "Clip" / "Card" for media clips). */
  speaker: string;
  /** What the voice says. */
  text: string;
  /** What the subtitle shows (the text after "|"), the spoken text when not given. */
  caption: string;
  mood?: Mood;
  /** A background set from this line on ("[bg: park]" in the script). */
  bg?: string;
  /** Extra seconds of quiet before this line ("[pause: 1.5]" in the script). */
  pause?: number;
  /** Where the line is in the script text (its row), for editing it from the timeline. */
  row?: number;
  /** When set, this timeline item is an appended video or title card clip (`project.clips[clipId]`). */
  clipId?: string;
  /** Transition entering this clip/line (`[transition: fade]` in the script). */
  transition?: TransitionType;
  /** Force camera-facing eye contact even with multiple speakers, or override single-character behavior. */
  lookCamera?: boolean;
  /** Optional arm pose override (`[arm: point]` in the script). */
  arm?: Arm;
}

/** Who plays a name from the script. */
export interface CastMember {
  name: string;
  characterId: string;
  voice: string;
}

export interface Project {
  mode: VideoMode;
  /** The screen's colour when the background is "plain". */
  plainColor: string;
  script: string;
  cast: CastMember[];
  language: LanguageId;
  format: Format;
  background: string;
  subtitleStyle: SubtitleStyle;
  subtitlePosition: SubtitlePosition;
  subtitleSize: number;
  showNames: boolean;
  title: string;
  handle: string;
  music: MusicId;
  musicVolume: number;
  sfx: boolean;
  punch: boolean;
  /** "batch": few requests, cut back into lines; "line": one request a line. */
  voiceMode: "batch" | "line";
  /** The colour of the word being spoken. */
  highlight: string;
  upper: boolean;
  camera: CameraStyle;
  /** The people's size, 1 as designed. */
  charScale: number;
  /** Seconds of quiet between lines. */
  lineGap: number;
  progressBar: boolean;
  /** Words shown after the last line, empty for none. */
  endCard: string;
  /** Seconds skipped at the start of the visitor's own music track. */
  musicStart?: number;
  /** Music gets quieter while someone speaks. */
  duck?: boolean;
  /** The visitor's own video as the background ("video"): how loud its sound is (0 = muted). */
  videoVolume?: number;
  /** Seconds skipped at the start of the visitor's video. */
  videoStart?: number;
  /** Single character automatically faces and talks straight into the camera (default true). */
  singleCamera?: boolean;
  /** Colour look / filter applied over the video frame. */
  filter?: VideoFilter;
  /** Optional corner sticker/badge text (e.g. "PART 1", "SUBSCRIBE"). */
  badge?: string;
  /** Extra video/card clips added onto the timeline, keyed by clipId. */
  clips?: Record<string, MediaClip>;
}

/** A line or clip placed in time, with its mouth movement. */
export interface Span {
  line: Line;
  start: number;
  end: number;
  /** Mouth opening 0–1, ENVELOPE_RATE values a second from `start`. */
  envelope: Float32Array;
  /** Mouth width 0–1 (round to wide), on the same clock. */
  shape: Float32Array;
  /** Resolved clip metadata when `line.clipId` is set. */
  clip?: MediaClip;
}

export interface Timeline {
  spans: Span[];
  duration: number;
  /** The mixed sound, mono at MIX_RATE; null for a silent preview. */
  audio: Float32Array | null;
  /** True when made without a voice (estimated lengths). */
  silent: boolean;
}

export const ENVELOPE_RATE = 60;
export const MIX_RATE = 48_000;
export const FPS = 30;
