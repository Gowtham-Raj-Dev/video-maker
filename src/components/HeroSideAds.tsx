"use client";

import { useEffect, useRef, useState } from "react";
import { AdSlot, adsAllowed } from "@/components/AdSlot";
import styles from "./AdSlot.module.css";

/**
 * Small stacked 320×50 ads in the wide left/right gutters beside the hero product window (desktop >= 1280px).
 * Scales smoothly to fit the available gutter width so nothing overflows or overlaps the center showcase.
 */
export function HeroSideAds({ side, count = 3 }: { side: "left" | "right"; count?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);

  useEffect(() => {
    if (!adsAllowed()) return;
    const measure = () => {
      if (window.innerWidth < 1280) {
        setScale(0);
        return;
      }
      const w = ref.current?.clientWidth ?? 0;
      if (w < 140) {
        setScale(0);
        return;
      }
      setScale(Math.min(1, w / 320));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const itemW = Math.round(320 * scale);
  const itemH = Math.round(50 * scale);

  return (
    <aside ref={ref} className={`hero-side-ads hero-side-${side}`} aria-label="Advertisements">
      {scale > 0 && (
        <div className="hero-side-stack">
          <span className={styles.label}>Advertisement</span>
          {Array.from({ length: count }, (_, i) => (
            <div key={i} className="hero-side-item" style={{ width: itemW, height: itemH }}>
              <div className="hero-side-scale" style={{ width: 320, height: 50, transform: `scale(${scale})` }}>
                <AdSlot kind="banner" size="320x50" hideLabel />
              </div>
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}
