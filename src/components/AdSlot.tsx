"use client";

import { useEffect, useRef, useState } from "react";
import { ADSTERRA, type BannerSize } from "@/lib/adsterra";
import styles from "./AdSlot.module.css";

/**
 * One Adsterra ad in a fixed box, labelled "Advertisement".
 *
 * - The ad runs in its own sandboxed frame: it can open a new tab when someone clicks it, but it
 *   can't redirect this page, cover it, or read what the user is doing.
 * - Nothing loads until the page has finished loading and the box is near the screen, so the ad
 *   never slows the page or the video tools.
 * - If no ad comes back, the box folds away instead of leaving an empty space.
 * - Shown inside UTubeFlow too (?embed=utubeflow in its frame); never in other sites' frames or with ?ads=off.
 */
/** reserve: hold the box from the first paint (also before JS runs) and keep it even when no ad comes back. */
type Props = ({ kind: "banner"; size: BannerSize | "responsive" } | { kind: "native" }) & { className?: string; inEditor?: boolean; reserve?: boolean; hideLabel?: boolean };

const SIZES: Record<BannerSize, [number, number]> = { "300x250": [300, 250], "728x90": [728, 90], "320x50": [320, 50], "160x600": [160, 600] };
const EMPTY_CHECK_MS = 15000;

export function adsAllowed(inEditor = false) {
  if (!ADSTERRA.enabled) return false;
  const q = location.search;
  if (/[?&]ads=off/.test(q)) return false;
  // Inside UTubeFlow (its Video Maker page frames /create/?embed=utubeflow) ads show as on the site.
  // Any other site framing us, or a stray ?embed= link opened on its own, gets none.
  let framed = true;
  try {
    framed = window.parent !== window;
  } catch {
    /* keep framed */
  }
  const inUTubeFlow = /[?&]embed=utubeflow(&|$)/.test(q);
  if (framed !== inUTubeFlow) return false;
  if (!inEditor && location.pathname.startsWith("/editor")) return false;
  return true;
}

const HEAD = `<meta charset="utf-8"><base target="_blank"><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}body{display:flex;justify-content:center}</style>`;

function bannerDoc(key: string, w: number, h: number) {
  return `<!doctype html><html><head>${HEAD}</head><body><script>atOptions={'key':'${key}','format':'iframe','height':${h},'width':${w},'params':{}};</script><script data-cfasync="false" src="${ADSTERRA.bannerHost}${key}"></script></body></html>`;
}

/** Native ads come unstyled (Times, black); give them the site's font and the current theme's ink. */
function nativeDoc(id: string) {
  const dark = document.documentElement.dataset.theme === "dark";
  const css = `body{display:block;font:600 13.5px/1.35 "Instrument Sans",system-ui,-apple-system,"Segoe UI",sans-serif;color:${dark ? "#f2f2f2" : "#16151a"}}a{color:inherit;text-decoration:none}img{border-radius:8px}`;
  return `<!doctype html><html><head>${HEAD}<style>${css}</style></head><body><script async data-cfasync="false" src="${ADSTERRA.nativeHost}${id}"></script><div id="container-${id}"></div></body></html>`;
}

/** Waits for the page's own load, then for the box to come within ~one screen of view. */
function useWhenNear(ref: React.RefObject<HTMLElement | null>, on: boolean) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!on || near || !ref.current) return;
    const el = ref.current;
    let io: IntersectionObserver | null = null;
    const watch = () => {
      io = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io?.disconnect();
        }
      }, { rootMargin: "400px 0px" });
      io.observe(el);
    };
    if (document.readyState === "complete") watch();
    else window.addEventListener("load", watch, { once: true });
    return () => {
      window.removeEventListener("load", watch);
      io?.disconnect();
    };
  }, [on, near, ref]);
  return near;
}

export function AdSlot(props: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [allowed, setAllowed] = useState(false);
  const [decided, setDecided] = useState(false);
  const [size, setSize] = useState<BannerSize | null>(props.kind === "banner" && props.size !== "responsive" ? props.size : null);
  const [empty, setEmpty] = useState(false);
  const [nativeHeight, setNativeHeight] = useState(0);

  useEffect(() => {
    setDecided(true);
    if (!adsAllowed(props.inEditor)) return;
    setAllowed(true);
    if (props.kind === "banner") {
      const wide = (boxRef.current?.parentElement?.clientWidth ?? window.innerWidth) >= 740;
      setSize(props.size === "responsive" ? (wide ? "728x90" : "320x50") : props.size);
    }
  }, [props.kind, props.kind === "banner" ? props.size : ""]); // eslint-disable-line react-hooks/exhaustive-deps

  const near = useWhenNear(boxRef, allowed && !empty);

  // Fold the box away if no ad arrived; keep a native ad's frame as tall as its content.
  useEffect(() => {
    if (!near) return;
    const frame = frameRef.current;
    let ro: ResizeObserver | null = null;
    const timer = window.setTimeout(() => {
      try {
        const doc = frame?.contentDocument;
        if (!doc) return;
        const filled = Array.from(doc.querySelectorAll("iframe, img, a")).some((n) => (n as HTMLElement).getBoundingClientRect().height > 10);
        if (!filled && !props.reserve) setEmpty(true);
      } catch {
        /* cross-origin: an ad is in there */
      }
    }, EMPTY_CHECK_MS);
    if (props.kind === "native" && frame) {
      const hook = () => {
        try {
          const body = frame.contentDocument?.body;
          if (!body) return;
          const fit = () => setNativeHeight(Math.ceil(body.scrollHeight));
          fit();
          ro = new ResizeObserver(fit);
          ro.observe(body);
        } catch {
          /* ignore */
        }
      };
      frame.addEventListener("load", hook);
      hook();
      return () => {
        window.clearTimeout(timer);
        frame.removeEventListener("load", hook);
        ro?.disconnect();
      };
    }
    return () => window.clearTimeout(timer);
  }, [near, props.kind, props.reserve]);

  if (empty || (decided && !allowed) || (!decided && !props.reserve)) return null;

  const sandbox = "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox";

  if (props.kind === "native") {
    return (
      <div ref={boxRef} className={`${styles.slot} ${styles.native} ${props.className ?? ""}`} style={{ minHeight: nativeHeight ? undefined : props.reserve ? 250 : 120 }}>
        {!props.hideLabel && <span className={styles.label}>Advertisement</span>}
        {near && (
          <iframe
            ref={frameRef}
            title="Advertisement"
            className={styles.frame}
            style={{ width: "100%", height: nativeHeight || 1 }}
            srcDoc={nativeDoc(ADSTERRA.native)}
            sandbox={sandbox}
            scrolling="no"
          />
        )}
      </div>
    );
  }

  if (!size) return <div ref={boxRef} className={styles.slot} />;
  if (!ADSTERRA.banners[size]) return null;
  const [w, h] = SIZES[size];
  return (
    <div ref={boxRef} className={`${styles.slot} ${size === "320x50" ? styles.slotCompact : ""} ${props.className ?? ""}`}>
      {!props.hideLabel && <span className={styles.label}>Advertisement</span>}
      <div className={styles.box} style={{ width: w, height: h }}>
        {near && (
          <iframe
            ref={frameRef}
            title="Advertisement"
            className={styles.frame}
            width={w}
            height={h}
            srcDoc={bannerDoc(ADSTERRA.banners[size], w, h)}
            sandbox={sandbox}
            scrolling="no"
          />
        )}
      </div>
    </div>
  );
}
