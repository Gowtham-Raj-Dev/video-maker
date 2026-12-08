"use client";

import { useEffect, useState } from "react";
import { AdSlot, adsAllowed } from "@/components/AdSlot";
import { ADSTERRA } from "@/lib/adsterra";
import "./editor-ads.css";

/**
 * Ads in the editor, kept out of the way of the canvas and the timeline:
 * - wide screens (1280px+): a narrow column on the right with one tall 160×600 banner
 *   (or one 300×250 in a wider column until the 160×600 unit exists);
 * - phones and small tablets (under 1024px): one 300×250 at the very bottom, after the script panel;
 * - in between, and inside UTubeFlow: none.
 */
const WIDE = "(min-width: 1280px)";
const SMALL = "(max-width: 1023px)";

export function EditorAds() {
  const [mode, setMode] = useState<"wide" | "small" | null>(null);
  useEffect(() => {
    if (!adsAllowed(true)) return;
    const wide = window.matchMedia(WIDE), small = window.matchMedia(SMALL);
    const update = () => setMode(wide.matches ? "wide" : small.matches ? "small" : null);
    update();
    wide.addEventListener("change", update);
    small.addEventListener("change", update);
    return () => {
      wide.removeEventListener("change", update);
      small.removeEventListener("change", update);
    };
  }, []);
  if (!mode) return null;
  if (mode === "small") {
    return (
      <aside className="ed-ads ed-ads-bottom" aria-label="Advertisement">
        <AdSlot kind="banner" size="300x250" inEditor />
      </aside>
    );
  }
  const tall = Boolean(ADSTERRA.banners["160x600"]);
  return (
    <aside className={`ed-ads ed-ads-side ${tall ? "ed-ads-narrow" : ""}`} aria-label="Advertisement">
      <AdSlot kind="banner" size={tall ? "160x600" : "300x250"} inEditor />
    </aside>
  );
}
