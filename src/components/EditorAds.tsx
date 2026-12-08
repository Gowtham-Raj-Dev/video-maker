"use client";

import { useEffect, useState } from "react";
import { AdSlot, adsAllowed } from "@/components/AdSlot";
import "./editor-ads.css";

/**
 * The editor's right-hand ad column: a 300×250 banner on top and native ads under it.
 * Only on wide screens (1280px+) so the canvas and timeline keep their room, and never inside
 * UTubeFlow. The column sits next to the stage and timeline, never over them.
 */
const WIDE = "(min-width: 1280px)";

export function EditorAds() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!adsAllowed(true)) return;
    const mq = window.matchMedia(WIDE);
    const update = () => setShow(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  if (!show) return null;
  return (
    <aside className="ed-ads" aria-label="Advertisements">
      <AdSlot kind="banner" size="300x250" inEditor />
      <AdSlot kind="native" inEditor />
    </aside>
  );
}
