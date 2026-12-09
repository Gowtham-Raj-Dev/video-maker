"use client";

import { useEffect, useRef, useState } from "react";
import { AdSlot, adsAllowed } from "@/components/AdSlot";
import styles from "./AdSlot.module.css";

function ScaledSlot({ w, h, scale }: { w: number; h: number; scale: number }) {
  const size = w === 300 ? "300x250" : "320x50";
  return (
    <div className="cast-ad-fit" style={{ width: Math.round(w * scale), height: Math.round(h * scale) }}>
      <div className="cast-ad-scale" style={{ width: w, height: h, transform: `scale(${scale})` }}>
        <AdSlot kind="banner" size={size} reserve hideLabel />
      </div>
    </div>
  );
}

/**
 * Cast grid ad tile holding 2 mixed ads (300×250 boxes and 320×50 banners) so every slot feels
 * varied rather than repeating identical strips, while fitting cleanly inside the grid cell.
 */
export function CastAdTile({ span, variant = 0 }: { span: 2 | 4; variant?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [ok, setOk] = useState(false);
  const [decided, setDecided] = useState(false);
  const [boxW, setBoxW] = useState(0);

  useEffect(() => {
    setDecided(true);
    if (adsAllowed()) setOk(true);
  }, []);

  useEffect(() => {
    if (!ok) return;
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const avail = Math.max(0, el.clientWidth - 16);
      if (avail > 0) setBoxW(avail);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ok]);

  if (decided && !ok) return null;

  const sideBySide = span === 4 && boxW >= 460;
  const pairKind = span === 2 ? (variant % 2 === 0 ? "box+strip" : "strip+strip") : variant % 3 === 0 ? "box+box" : variant % 3 === 1 ? "box+strip" : "strip+strip";

  const renderPair = () => {
    if (!boxW) return null;
    if (sideBySide) {
      const halfW = Math.floor((boxW - 8) / 2);
      const boxScale = Math.min(0.76, halfW / 300); // max ~190px tall so row height matches character cards
      const stripScale = Math.min(1, halfW / 320);
      if (pairKind === "box+box") {
        return (
          <div className="cast-ad-row">
            <ScaledSlot w={300} h={250} scale={boxScale} />
            <ScaledSlot w={300} h={250} scale={boxScale} />
          </div>
        );
      }
      if (pairKind === "box+strip") {
        return (
          <div className="cast-ad-row">
            <ScaledSlot w={300} h={250} scale={boxScale} />
            <ScaledSlot w={320} h={50} scale={stripScale} />
          </div>
        );
      }
      return (
        <div className="cast-ad-row">
          <ScaledSlot w={320} h={50} scale={stripScale} />
          <ScaledSlot w={320} h={50} scale={stripScale} />
        </div>
      );
    }

    // Stacked layout (span 2 end-gap cells or narrower screens)
    const stripScale = Math.min(1, boxW / 320);
    const boxScale = Math.min(0.62, boxW / 300); // ~155px tall + 40px strip fits cleanly inside ~220px cell
    if (pairKind === "strip+strip") {
      return (
        <div className="cast-ad-col">
          <ScaledSlot w={320} h={50} scale={stripScale} />
          <ScaledSlot w={320} h={50} scale={stripScale} />
        </div>
      );
    }
    return (
      <div className="cast-ad-col">
        <ScaledSlot w={300} h={250} scale={boxScale} />
        <ScaledSlot w={320} h={50} scale={stripScale} />
      </div>
    );
  };

  return (
    <div ref={ref} className={`cast-tile cast-ad cast-ad-${span}`}>
      {ok && (
        <>
          <span className={styles.label}>Advertisement</span>
          {renderPair()}
        </>
      )}
    </div>
  );
}
