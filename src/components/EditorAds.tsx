"use client";

import { useEffect, useRef, useState } from "react";
import { AdSlot, adsAllowed } from "@/components/AdSlot";
import { AdNote } from "@/components/AdNote";
import { ADSTERRA } from "@/lib/adsterra";
import "./editor-ads.css";

/**
 * Ads in the editor, kept out of the way of the canvas and the timeline:
 * - wide screens (1280px+): a fixed right-hand column (no scrollbar) filled with as many small 320×50
 *   banners as fit inside the visible column height from top to bottom;
 * - phones and small tablets (under 1024px): compact 320×50 banners at the bottom, after the script panel;
 * - in between, and inside UTubeFlow (html.vm-noads, set before the page paints): none.
 */
export function EditorAds() {
  const sideRef = useRef<HTMLElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const [off, setOff] = useState(false);
  const [sideCount, setSideCount] = useState(0);

  useEffect(() => {
    if (!adsAllowed(true)) {
      setOff(true);
      return;
    }
    const el = sideRef.current;
    if (!el) return;
    const tall = Boolean(ADSTERRA.banners["160x600"]);
    const unitH = tall ? 600 : 50;
    const gap = 6;
    const measure = () => {
      if (window.innerWidth < 1280) {
        setSideCount(0);
        return;
      }
      const totalH = el.clientHeight;
      const headH = headRef.current?.offsetHeight ?? 84;
      const avail = totalH - 20 - headH - 18; // vertical padding (20) + head + single Advertisement label
      const fit = Math.max(1, Math.floor((avail + gap) / (unitH + gap)));
      setSideCount(tall ? Math.min(3, fit) : fit);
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

  if (off) return null;
  const tall = Boolean(ADSTERRA.banners["160x600"]);
  return (
    <>
      <aside ref={sideRef} className={`ed-ads ed-ads-side ${tall ? "ed-ads-narrow" : ""}`} aria-label="Advertisements">
        <div ref={headRef} className="ed-ads-head">
          <AdNote inEditor short />
        </div>
        {sideCount > 0 && (
          <div className="ed-ads-list">
            {Array.from({ length: sideCount }, (_, i) => (
              <AdSlot key={i} kind="banner" size={tall ? "160x600" : "320x50"} inEditor reserve hideLabel={i > 0} />
            ))}
          </div>
        )}
      </aside>
      <aside className="ed-ads ed-ads-bottom" aria-label="Advertisements">
        <AdNote inEditor short />
        <AdSlot kind="banner" size="320x50" inEditor reserve />
        <AdSlot kind="banner" size="320x50" inEditor reserve hideLabel />
        <AdSlot kind="banner" size="320x50" inEditor reserve hideLabel />
        <AdSlot kind="banner" size="320x50" inEditor reserve hideLabel />
      </aside>
    </>
  );
}
