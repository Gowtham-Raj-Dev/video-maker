"use client";

import { useEffect, useState } from "react";
import { AdSlot, adsAllowed } from "@/components/AdSlot";
import { AdNote } from "@/components/AdNote";
import { ADSTERRA } from "@/lib/adsterra";
import "./editor-ads.css";

/**
 * Ads in the editor, kept out of the way of the canvas and the timeline:
 * - wide screens (1280px+): a right-hand column filled with ads, top to bottom (scrolls for more);
 * - phones and small tablets (under 1024px): one 300×250 at the very bottom, after the script panel;
 * - in between, and inside UTubeFlow (html.vm-noads, set before the page paints): none.
 *
 * Both blocks are in the server HTML and CSS decides which one shows, so the column is there from the
 * first paint: the editor never jumps sideways when the ads arrive. Ads inside a hidden block never load.
 */
export function EditorAds() {
  const [off, setOff] = useState(false);
  useEffect(() => {
    if (!adsAllowed(true)) setOff(true);
  }, []);
  if (off) return null;
  const tall = Boolean(ADSTERRA.banners["160x600"]);
  return (
    <>
      <aside className={`ed-ads ed-ads-side ${tall ? "ed-ads-narrow" : ""}`} aria-label="Advertisements">
        <AdNote inEditor short />
        {tall ? (
          <>
            <AdSlot kind="banner" size="160x600" inEditor reserve />
            <AdSlot kind="banner" size="160x600" inEditor reserve />
            <AdSlot kind="banner" size="160x600" inEditor reserve />
          </>
        ) : (
          <>
            <AdSlot kind="banner" size="300x250" inEditor reserve />
            <AdSlot kind="banner" size="300x250" inEditor reserve />
            <AdSlot kind="native" inEditor reserve />
            <AdSlot kind="banner" size="300x250" inEditor reserve />
            <AdSlot kind="banner" size="300x250" inEditor reserve />
          </>
        )}
      </aside>
      <aside className="ed-ads ed-ads-bottom" aria-label="Advertisements">
        <AdNote inEditor short />
        <AdSlot kind="banner" size="320x50" inEditor reserve />
        <AdSlot kind="banner" size="320x50" inEditor reserve hideLabel />
        <AdSlot kind="banner" size="320x50" inEditor reserve hideLabel />
      </aside>
    </>
  );
}
