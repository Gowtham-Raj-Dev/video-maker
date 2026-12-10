"use client";

import { useEffect, useRef, useState } from "react";
import { AdSlot, adsAllowed } from "@/components/AdSlot";
import { AdNote } from "@/components/AdNote";
import { ADSTERRA, type BannerSize } from "@/lib/adsterra";
import "./editor-ads.css";

/**
 * Ads in the editor, kept out of the way of the canvas and the timeline:
 * - wide screens (1280px+): a fixed right-hand column (no scrollbar) mixing 300×250 boxes and
 *   small 320×50 banners auto-fitted to the exact visible column height;
 * - phones and small tablets (under 1024px): compact 320×50 banners at the bottom, after the script panel;
 * - in between, with ?ads=off or in another site's frame (html.vm-noads, set before the page paints): none.
 *   Inside UTubeFlow (?embed=utubeflow) the same ads show as on the site.
 */
export function EditorAds() {
  const sideRef = useRef<HTMLElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const [off, setOff] = useState(false);
  const [sideItems, setSideItems] = useState<BannerSize[]>([]);

  useEffect(() => {
    if (!adsAllowed(true)) {
      setOff(true);
      return;
    }
    const el = sideRef.current;
    if (!el) return;
    const tall = Boolean(ADSTERRA.banners["160x600"]);
    const gap = 6;
    const measure = () => {
      if (window.innerWidth < 1280) {
        setSideItems([]);
        return;
      }
      const totalH = el.clientHeight;
      const headH = headRef.current?.offsetHeight ?? 84;
      const avail = totalH - 20 - headH - 20; // vertical padding (20) + head + single Advertisement label
      if (tall) {
        const fit = Math.max(1, Math.min(3, Math.floor((avail + gap) / (600 + gap))));
        setSideItems(Array.from({ length: fit }, () => "160x600"));
        return;
      }
      // Mix 300x250 boxes and 320x50 strips to fill the visible column without any scrollbar.
      const pattern: BannerSize[] = ["320x50", "300x250", "320x50", "320x50", "300x250", "320x50"];
      const out: BannerSize[] = [];
      let used = 0;
      let step = 0;
      while (step < 30) {
        const want = pattern[step % pattern.length];
        const h = want === "300x250" ? 250 : 50;
        const need = h + (out.length ? gap : 0);
        if (used + need <= avail) {
          out.push(want);
          used += need;
        } else if (want === "300x250" && used + 50 + (out.length ? gap : 0) <= avail) {
          out.push("320x50");
          used += 50 + (out.length ? gap : 0);
        } else {
          break;
        }
        step++;
      }
      if (!out.length && avail >= 50) out.push("320x50");
      setSideItems(out);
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
        {sideItems.length > 0 && (
          <div className="ed-ads-list">
            {sideItems.map((size, i) => (
              <AdSlot key={`${size}-${i}`} kind="banner" size={size} inEditor reserve hideLabel={i > 0} />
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
