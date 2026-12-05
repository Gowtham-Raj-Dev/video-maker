/**
 * "Send to UTubeFlow": hands a finished video to UTubeFlow (utubeflow.codelove.in), our free YouTube
 * bulk uploader and scheduler, without downloading it first.
 *
 * Video Maker opens UTubeFlow's upload page in a named tab. That tab (window.opener = us) says hello;
 * we answer and send the video. The tab stays linked, so the next video goes straight to it.
 * Origins are checked on both sides.
 *   UTubeFlow tab → Video Maker: { type: "utubeflow:hello", kind }
 *   Video Maker → UTubeFlow tab: { type: "videomaker:linked" }
 *   Video Maker → UTubeFlow tab: { type: "videomaker:clips", kind, clips: [{ name, type, blob, title, description, index }] }
 *   UTubeFlow tab → Video Maker: { type: "utubeflow:received", count }
 * For local testing of both apps: NEXT_PUBLIC_UTUBEFLOW_URL=http://localhost:5173 (and VITE_VIDEOMAKER_URL there).
 */

const isLocalHost = typeof window !== "undefined" && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);
export const UTUBEFLOW_URL = (process.env.NEXT_PUBLIC_UTUBEFLOW_URL || (isLocalHost ? "http://localhost:5173" : "https://utubeflow.codelove.in")).replace(/\/$/, "");
const UTUBEFLOW_ORIGIN = new URL(UTUBEFLOW_URL).origin;

const isUTubeFlowOrigin = (origin: string) =>
  origin === UTUBEFLOW_ORIGIN || origin === "https://utubeflow.codelove.in" || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);

/**
 * Inside UTubeFlow: its "Video Maker" page shows the editor in a frame (/editor/?embed=utubeflow).
 * Then a finished video goes straight to UTubeFlow's Ready to Post instead of opening a new tab.
 *   Video Maker → UTubeFlow page: { type: "videomaker:ready" }
 *   UTubeFlow page → Video Maker: { type: "utubeflow:init", theme }
 *   Video Maker → UTubeFlow page: { type: "videomaker:clips", kind, clips }
 *   UTubeFlow page → Video Maker: { type: "utubeflow:received", count }
 */
export const isEmbeddedInUTubeFlow = () =>
  typeof window !== "undefined" && window.parent !== window && new URLSearchParams(window.location.search).get("embed") === "utubeflow";

let parentOrigin: string | null = null;

/** Says hello to UTubeFlow and learns its origin from its answer. Call once on mount; returns a cleanup. */
export function linkToUTubeFlowParent(): () => void {
  const onMessage = (e: MessageEvent) => {
    if (e.source !== window.parent || !isUTubeFlowOrigin(e.origin)) return;
    const data = e.data as { type?: string; theme?: unknown };
    if (data?.type !== "utubeflow:init") return;
    parentOrigin = e.origin;
    // UTubeFlow's light / dark theme: sent on load and again whenever it is switched there.
    const dark = data.theme === "dark";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#000000" : "#F6F4EF");
  };
  window.addEventListener("message", onMessage);
  // Nothing private in a hello; the parent answers only if it is UTubeFlow, and we check its origin.
  window.parent.postMessage({ type: "videomaker:ready" }, "*");
  return () => window.removeEventListener("message", onMessage);
}

/** Sends the video to the UTubeFlow page around us; resolves with how many videos it took. */
export function sendToUTubeFlowParent(video: SendVideo): Promise<number> {
  if (!parentOrigin) {
    // Hello lost (slow load): ask again and give it a moment.
    window.parent.postMessage({ type: "videomaker:ready" }, "*");
  }
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const trySend = () => {
      if (!parentOrigin) {
        if (Date.now() - started > 8000) return reject(new Error("UTubeFlow didn't answer. Reload the page and try again."));
        return void window.setTimeout(trySend, 300);
      }
      const origin = parentOrigin;
      const timer = window.setTimeout(() => {
        window.removeEventListener("message", onMessage);
        reject(new Error("UTubeFlow didn't confirm. Try again."));
      }, 60_000);
      const onMessage = (e: MessageEvent) => {
        if (e.source !== window.parent || e.origin !== origin) return;
        const data = e.data as { type?: string; count?: unknown };
        if (data?.type !== "utubeflow:received") return;
        window.clearTimeout(timer);
        window.removeEventListener("message", onMessage);
        resolve(Number(data.count) || 0);
      };
      window.addEventListener("message", onMessage);
      const clip = { name: video.fileName, type: video.blob.type || "video/mp4", blob: video.blob, title: video.title.slice(0, 100), description: video.description, index: 1 };
      window.parent.postMessage({ type: "videomaker:clips", kind: video.kind, clips: [clip] }, origin);
    };
    trySend();
  });
}
const TAB = "utubeflow";

export interface SendVideo {
  blob: Blob;
  fileName: string;
  title: string;
  description: string;
  /** Shorts go to UTubeFlow's Shorts list, the rest to long videos. */
  kind: "short" | "video";
}

/** The browser stopped UTubeFlow's tab from opening (no click just before it): ask for one tap. */
export class PopupBlockedError extends Error {
  constructor() {
    super("Your browser stopped UTubeFlow from opening. Tap “Upload on UTubeFlow” once, or allow pop-ups for this site.");
    this.name = "PopupBlockedError";
  }
}

/**
 * The UTubeFlow tab stays linked after the first video, so later videos go straight to it (no new tab,
 * no pop-up blocker). Only one video is on its way at a time.
 */
let tab: Window | null = null;
let tabOrigin: string | null = null;
type Pending = { video: SendVideo; resolve: (n: number) => void; reject: (e: Error) => void; onLinked?: () => void; sent: boolean; timer: number; retry: number };
let pending: Pending | null = null;
const watchers = new Set<(linked: boolean) => void>();
let listening = false;

const uploadUrl = (kind: SendVideo["kind"]) => `${UTUBEFLOW_URL}/upload/${kind}?from=videomaker`;
export const isUTubeFlowLinked = () => Boolean(tab && !tab.closed && tabOrigin);
const notify = () => watchers.forEach((w) => w(isUTubeFlowLinked()));

/** Calls back whenever the UTubeFlow tab links or closes; returns the unsubscribe. */
export function watchUTubeFlowLink(cb: (linked: boolean) => void): () => void {
  listen();
  watchers.add(cb);
  cb(isUTubeFlowLinked());
  return () => void watchers.delete(cb);
}

function finish(p: Pending) {
  window.clearTimeout(p.timer);
  window.clearTimeout(p.retry);
  if (pending === p) pending = null;
}

function post(p: Pending) {
  if (!tab || !tabOrigin) return;
  const v = p.video;
  const clip = { name: v.fileName, type: v.blob.type || "video/mp4", blob: v.blob, title: v.title.slice(0, 100), description: v.description, index: 1 };
  tab.postMessage({ type: "videomaker:clips", kind: v.kind, clips: [clip] }, tabOrigin);
  p.sent = true;
  // Its upload page answers at once. No answer: the tab is on another UTubeFlow page, so bring it back
  // to the upload page; that page says hello again and gets the video.
  window.clearTimeout(p.retry);
  p.retry = window.setTimeout(() => {
    if (pending !== p || !tab || tab.closed) return;
    p.sent = false;
    tabOrigin = null;
    try {
      tab.location.href = uploadUrl(v.kind);
    } catch {
      // Can't steer it: the main timeout reports it.
    }
  }, 5000);
}

function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("message", (e: MessageEvent) => {
    if (!tab || e.source !== tab || !isUTubeFlowOrigin(e.origin)) return;
    const data = e.data as { type?: string; count?: unknown };
    if (data?.type === "utubeflow:hello") {
      tabOrigin = e.origin;
      tab.postMessage({ type: "videomaker:linked" }, e.origin);
      notify();
      if (pending && !pending.sent) {
        pending.onLinked?.();
        post(pending);
      }
    } else if (data?.type === "utubeflow:received" && pending) {
      const p = pending;
      finish(p);
      p.resolve(Number(data.count) || 0);
    }
  });
  window.setInterval(() => {
    if (tab && tab.closed) {
      tab = null;
      tabOrigin = null;
      notify();
      if (pending) {
        const p = pending;
        finish(p);
        p.reject(new Error("The UTubeFlow tab was closed before the video arrived. Press Upload on UTubeFlow again."));
      }
    }
  }, 1500);
}

/** Opens UTubeFlow's upload page now (call from a click), so the video can go there by itself later. */
export function connectUTubeFlow(kind: SendVideo["kind"]): boolean {
  listen();
  if (isUTubeFlowLinked()) {
    try {
      tab!.focus();
    } catch {
      // Fine.
    }
    return true;
  }
  const w = window.open(uploadUrl(kind), TAB);
  if (!w) return false;
  tab = w;
  tabOrigin = null;
  return true;
}

/**
 * Sends the video to UTubeFlow: straight to its tab when one is linked, else opens it and sends once it
 * says hello (after the visitor signs in there, if they must). Resolves with how many videos it took.
 * Rejects with PopupBlockedError when the tab can't open without a click.
 */
export function sendToUTubeFlow(video: SendVideo, onLinked?: () => void): Promise<number> {
  listen();
  if (pending) {
    const old = pending;
    finish(old);
    old.reject(new Error("A newer video was sent instead."));
  }
  return new Promise((resolve, reject) => {
    const p: Pending = { video, resolve, reject, onLinked, sent: false, timer: 0, retry: 0 };
    p.timer = window.setTimeout(() => {
      finish(p);
      reject(new Error(p.sent ? "UTubeFlow didn't confirm. Check its tab, then press Upload on UTubeFlow again." : "UTubeFlow didn't answer. Sign in with Google on its tab, keep it open, then press Upload on UTubeFlow again."));
    }, 5 * 60_000);
    pending = p;
    if (isUTubeFlowLinked()) {
      post(p);
      try {
        tab!.focus();
      } catch {
        // Fine.
      }
      return;
    }
    if (!tab || tab.closed) {
      const w = window.open(uploadUrl(video.kind), TAB);
      if (!w) {
        finish(p);
        return reject(new PopupBlockedError());
      }
      tab = w;
      tabOrigin = null;
    }
    // Else: a tab opened by connectUTubeFlow is still loading; its hello sends the video.
  });
}
