"use client";

import { useEffect, useRef, useState } from "react";
import { AdSlot, adsAllowed } from "@/components/AdSlot";
import styles from "./AdSlot.module.css";

/**
 * Small stacked 320×50 ads filling the full vertical height of the wide left/right gutters
 * beside the hero product window (desktop >= 1280px). Scales to fit column width with zero overflow.
 */
export function HeroSideAds({ side }: { side: "left" | "right" }) {
  const ref = useRef<HTMLElement>(null);
  const [layout, setLayout] = useState<{ scale: number; count: number }>({ scale: 0, count: 0 });

  useEffect(() => {
    if (!adsAllowed()) return;
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      if (window.innerWidth < 1280) {
        setLayout({ scale: 0, count: 0 });
        return;
      }
      const w = el.clientWidth;
      if (w < 140) {
        setLayout({ scale: 0, count: 0 });
        return;
      }
      const scale = Math.min(1, w / 320);
      const itemH = Math.round(50 * scale);
      const gap = 6;
      // Subtract top/bottom padding (56 + 24) and the single "Advertisement" label (~20px)
      const availH = Math.max(0, el.clientHeight - 80 - 20);
      const count = Math.max(3, Math.floor((availH + gap) / (itemH + gap)));
      setLayout({ scale, count });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const itemW = Math.round(320 * layout.scale);
  const itemH = Math.round(50 * layout.scale);

  return (
    <aside ref={ref} className={`hero-side-ads hero-side-${side}`} aria-label="Advertisements">
      {layout.scale > 0 && layout.count > 0 && (
        <div className="hero-side-stack">
          <span className={styles.label}>Advertisement</span>
          <div className="hero-side-items">
            {Array.from({ length: layout.count }, (_, i) => (
              <div key={i} className="hero-side-item" style={{ width: itemW, height: itemH }}>
                <div className="hero-side-scale" style={{ width: 320, height: 50, transform: `scale(${layout.scale})` }}>
                  <AdSlot kind="banner" size="320x50" hideLabel />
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
