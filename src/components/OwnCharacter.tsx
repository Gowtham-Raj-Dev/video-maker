"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { FeatureVote } from "@/components/FeatureVote";
import { Figure } from "@/components/Figure";
import { CHARACTERS } from "@/engine/characters";
import { GOAL, hasRequested } from "@/lib/requests";

const TEXT = `Pick the face, skin tone, hair, outfit and colours — or start from your own photo — and give them any voice. Your character, in every video you make. When ${GOAL} people tap “I want this”, we build it.`;

/** The "Coming soon: create your own character" card with its live vote. */
export function OwnCharacterCard() {
  return (
    <div className="own-card">
      <span className="own-badge">Coming soon</span>
      <div>
        <h3>Create your own character</h3>
        <p>{TEXT}</p>
      </div>
      <FeatureVote feature="own-character" />
    </div>
  );
}

const SEEN = "videomaker.ownpop.session";
const LATER = "videomaker.ownpop.later";
const WAIT_MS = 5000;
/** "Maybe later" keeps it away for this long. */
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
const SAMPLE = CHARACTERS.filter((c, i) => CHARACTERS.findIndex((x) => x.name === c.name) === i).slice(0, 3);

/**
 * The same card as a popup, 5 seconds after a page opens. Once a visit, never after "I want this",
 * and not again for 3 days after "Maybe later". Never in the editor or inside UTubeFlow, and it waits
 * while another dialog (the create popup, a render) is open.
 */
export function OwnCharacterPopup() {
  const [open, setOpen] = useState(false);
  const [thanks, setThanks] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (window.self !== window.top || hasRequested("own-character")) return;
    try {
      if (sessionStorage.getItem(SEEN)) return;
      if (Date.now() - Number(localStorage.getItem(LATER) || 0) < SNOOZE_MS) return;
    } catch {
      return;
    }
    let timer = 0;
    const tryOpen = () => {
      const busy = window.location.pathname.startsWith("/editor") || document.querySelector('[aria-modal="true"], .cr-make-page');
      if (busy) {
        timer = window.setTimeout(tryOpen, 4000);
        return;
      }
      if (hasRequested("own-character")) return;
      setOpen(true);
      try {
        sessionStorage.setItem(SEEN, "1");
      } catch {
        // Shown again next page; harmless.
      }
    };
    timer = window.setTimeout(tryOpen, WAIT_MS);
    return () => window.clearTimeout(timer);
  }, []);

  const close = (snooze: boolean) => {
    setOpen(false);
    if (snooze) {
      try {
        localStorage.setItem(LATER, String(Date.now()));
      } catch {
        // Not remembered.
      }
    }
  };

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close(!thanks);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, thanks]);

  useEffect(() => {
    if (!thanks) return;
    const t = window.setTimeout(() => close(false), 2200);
    return () => window.clearTimeout(t);
  }, [thanks]);

  if (!open) return null;
  return (
    <div className="ocp-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && close(!thanks)}>
      <div className="ocp" role="dialog" aria-modal="true" aria-labelledby="ocp-title">
        <button ref={closeRef} type="button" className="btn btn-ghost btn-icon ocp-close" onClick={() => close(!thanks)} aria-label="Close">
          <X size={18} />
        </button>
        <div className="ocp-art" aria-hidden="true">
          {SAMPLE.map((c) => (
            <Figure key={c.id} id={c.id} height={104} />
          ))}
          <span className="ocp-you">+ you</span>
        </div>
        <div className="ocp-body">
          <span className="own-badge">Coming soon</span>
          <h2 id="ocp-title">Create your own character</h2>
          <p>{TEXT}</p>
          <FeatureVote feature="own-character" onAsked={() => setThanks(true)} />
          {!thanks && (
            <button type="button" className="ocp-later" onClick={() => close(true)}>
              Maybe later
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
