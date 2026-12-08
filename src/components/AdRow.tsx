"use client";

import { useEffect, useRef, useState } from "react";
import { AdSlot } from "@/components/AdSlot";
import { AdNote } from "@/components/AdNote";
import styles from "./AdSlot.module.css";

/**
 * A full-width row of ads between two page sections.
 * - "boxes": as many 300×250 banners as fit side by side (up to 4), across the full screen width.
 * - "native": the native ad cards, which stretch across the row.
 * Each ad is its own AdSlot (sandboxed frame, lazy, folds away when empty).
 */
export function AdRow({ kind = "boxes", max = 4 }: { kind?: "boxes" | "native"; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const w = ref.current?.clientWidth ?? window.innerWidth;
    // On phones the native cards stack into a very tall column, so a phone gets one 300×250 instead.
    setNarrow(w < 600);
    setCount(Math.max(1, Math.min(max, Math.floor((w - 32 + 16) / (300 + 16)))));
  }, [max]);
  return (
    <div ref={ref} className={kind === "native" && !narrow ? `wrap ${styles.row}` : styles.rowWide} data-ad-row="">
      {kind === "native" && !narrow ? (
        <>
          <AdNote />
          <AdSlot kind="native" />
        </>
      ) : (
        <div className={styles.rowInner}>
          {count > 0 && <AdNote short={narrow} />}
          <div className={styles.rowBoxes}>
            {Array.from({ length: count }, (_, i) => <AdSlot key={i} kind="banner" size="300x250" />)}
          </div>
        </div>
      )}
    </div>
  );
}
