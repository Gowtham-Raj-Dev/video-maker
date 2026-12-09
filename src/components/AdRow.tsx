"use client";

import { useEffect, useRef, useState } from "react";
import { AdSlot, adsAllowed } from "@/components/AdSlot";
import { AdNote } from "@/components/AdNote";
import styles from "./AdSlot.module.css";

/**
 * A full-width row of ads between two page sections.
 * - Desktop (>= 600px): "native" shows full-width native cards; "boxes" shows up to `max` 300×250 banners side by side.
 * - Mobile (< 600px): shows a compact stack of smaller 320×50 banners (`mobileCount`) so ads stay small and unobtrusive
 *   while still fitting multiple placements in less vertical space than a single 300×250.
 * Each ad is its own AdSlot (sandboxed frame, lazy, folds away when empty).
 */
export function AdRow({ kind = "boxes", max = 4, mobileCount = 4 }: { kind?: "boxes" | "native"; max?: number; mobileCount?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0);
  const [narrow, setNarrow] = useState(false);
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    setAllowed(adsAllowed());
    const measure = () => {
      const w = ref.current?.clientWidth ?? window.innerWidth;
      setNarrow(w < 600);
      setCount(Math.max(1, Math.min(max, Math.floor((w - 32 + 16) / (300 + 16)))));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [max]);

  if (!allowed && count === 0) return <div ref={ref} />;
  if (!allowed) return null;

  return (
    <div ref={ref} className={kind === "native" && !narrow ? `wrap ${styles.row}` : styles.rowWide} data-ad-row="">
      {kind === "native" && !narrow ? (
        <>
          <AdNote />
          <AdSlot kind="native" />
        </>
      ) : narrow ? (
        <div className={styles.rowInner} style={{ width: "100%", maxWidth: 420 }}>
          <AdNote short />
          <span className={`${styles.label} ${styles.rowMobileLabel}`}>Advertisement</span>
          <div className={styles.rowMobileStack}>
            {Array.from({ length: mobileCount }, (_, i) => (
              <AdSlot key={`m-${i}`} kind="banner" size="320x50" hideLabel />
            ))}
          </div>
        </div>
      ) : (
        <div className={styles.rowInner}>
          {count > 0 && <AdNote />}
          <div className={styles.rowBoxes}>
            {Array.from({ length: count }, (_, i) => <AdSlot key={i} kind="banner" size="300x250" />)}
          </div>
        </div>
      )}
    </div>
  );
}
