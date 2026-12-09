"use client";

import { useEffect, useRef, useState } from "react";
import { AdSlot, adsAllowed } from "@/components/AdSlot";
import styles from "./AdSlot.module.css";

type SideItem = { kind: "300x250" | "320x50"; w: number; h: number; rw: number; rh: number };

/**
 * Mixed 300×250 square boxes and 320×50 horizontal banners filling the full vertical height of the
 * wide left/right gutters beside the hero product window (desktop >= 1280px).
 */
export function HeroSideAds({ side }: { side: "left" | "right" }) {
  const ref = useRef<HTMLElement>(null);
  const [items, setItems] = useState<SideItem[]>([]);

  useEffect(() => {
    if (!adsAllowed()) return;
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      if (window.innerWidth < 1280) {
        setItems([]);
        return;
      }
      const w = el.clientWidth;
      if (w < 140) {
        setItems([]);
        return;
      }
      const availH = Math.max(0, el.clientHeight - 80 - 20);
      const gap = 6;
      const pattern: Array<"320x50" | "300x250"> = side === "left"
        ? ["300x250", "320x50", "320x50", "300x250", "320x50"]
        : ["320x50", "300x250", "320x50", "320x50", "300x250"];

      const stripScale = Math.min(1, w / 320);
      const stripItem: SideItem = { kind: "320x50", w: 320, h: 50, rw: Math.round(320 * stripScale), rh: Math.round(50 * stripScale) };
      const boxScale = Math.min(0.88, w / 300);
      const boxItem: SideItem = { kind: "300x250", w: 300, h: 250, rw: Math.round(300 * boxScale), rh: Math.round(250 * boxScale) };

      const out: SideItem[] = [];
      let used = 0;
      let step = 0;
      while (step < 40) {
        const want = pattern[step % pattern.length];
        const cand = want === "300x250" ? boxItem : stripItem;
        const need = cand.rh + (out.length ? gap : 0);
        if (used + need <= availH) {
          out.push(cand);
          used += need;
        } else if (want === "300x250" && used + stripItem.rh + (out.length ? gap : 0) <= availH) {
          out.push(stripItem);
          used += stripItem.rh + (out.length ? gap : 0);
        } else {
          break;
        }
        step++;
      }
      setItems(out);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [side]);

  return (
    <aside ref={ref} className={`hero-side-ads hero-side-${side}`} aria-label="Advertisements">
      {items.length > 0 && (
        <div className="hero-side-stack">
          <span className={styles.label}>Advertisement</span>
          <div className="hero-side-items">
            {items.map((it, i) => (
              <div key={`${it.kind}-${i}`} className="hero-side-item" style={{ width: it.rw, height: it.rh }}>
                <div className="hero-side-scale" style={{ width: it.w, height: it.h, transform: `scale(${it.rw / it.w})` }}>
                  <AdSlot kind="banner" size={it.kind} hideLabel />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}

/** Below the hero product window: 728×90 leaderboard on desktop, 3 compact 320×50 banners on mobile. */
export function HeroBelowAd() {
  const [mobile, setMobile] = useState(false);
  const [ok, setOk] = useState(false);

  useEffect(() => {
    if (!adsAllowed()) return;
    setOk(true);
    const check = () => setMobile(window.innerWidth < 740);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  if (!ok) return null;
  if (!mobile) return <AdSlot kind="banner" size="728x90" />;
  return (
    <div className={styles.rowMobileStack}>
      <AdSlot kind="banner" size="320x50" />
      <AdSlot kind="banner" size="320x50" hideLabel />
      <AdSlot kind="banner" size="320x50" hideLabel />
    </div>
  );
}
