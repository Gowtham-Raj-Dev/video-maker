"use client";

import { Mail, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/**
 * "Get new feature updates by email" popup. Video Maker has no login, so this is how we learn who uses it.
 * The email goes to the CodeLove tracker (admin.codelove.in/t.js) through window.clUser, which saves the person in
 * Firestore u/ with provider "updates"; admin → Users → Emails lists them with the site they came from.
 * The address is kept in this browser too, so every later visit is linked to the same person.
 */
type ClUser = (u: { email: string; name?: string; provider?: string } | null) => void;
declare global {
  interface Window {
    clUser?: ClUser;
  }
}

const SAVED = "videomaker.updates.email";
const SEEN = "videomaker.updates.session";
const LATER = "videomaker.updates.later";
/** The own-character popup shows at 5 s; this one never shows in the same visit as that one. */
const OWN_SEEN = "videomaker.ownpop.session";
const WAIT_MS = 30000;
/** "Not now" keeps it away for this long. */
const SNOOZE_MS = 5 * 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function readSaved(): { email: string; name: string } | null {
  try {
    const v = JSON.parse(localStorage.getItem(SAVED) || "null");
    return v && typeof v.email === "string" && EMAIL_RE.test(v.email) ? { email: v.email, name: String(v.name || "") } : null;
  } catch {
    return null;
  }
}

/** Hand the person to the tracker; t.js loads with defer, so wait for it a little. */
function tellTracker(email: string, name: string) {
  let tries = 0;
  const go = () => {
    if (typeof window.clUser === "function") {
      window.clUser({ email, name, provider: "updates" });
      return;
    }
    if (++tries < 40) window.setTimeout(go, 500);
  };
  go();
}

export function UpdatesEmailPopup() {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const saved = readSaved();
    if (saved) {
      tellTracker(saved.email, saved.name);
      return;
    }
    if (window.self !== window.top) return;
    try {
      if (sessionStorage.getItem(SEEN) || sessionStorage.getItem(OWN_SEEN)) return;
      if (Date.now() - Number(localStorage.getItem(LATER) || 0) < SNOOZE_MS) return;
    } catch {
      return;
    }
    let timer = 0;
    const tryOpen = () => {
      try {
        if (sessionStorage.getItem(OWN_SEEN) || readSaved()) return;
      } catch {
        return;
      }
      const busy = window.location.pathname.startsWith("/editor") || document.querySelector('[aria-modal="true"]');
      if (busy) {
        timer = window.setTimeout(tryOpen, 5000);
        return;
      }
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
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close(!done);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, done]);

  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => close(false), 2600);
    return () => window.clearTimeout(t);
  }, [done]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const em = email.trim().toLowerCase();
    const nm = name.trim().slice(0, 80);
    if (!EMAIL_RE.test(em) || em.length > 120) {
      setError("Please type a valid email address.");
      return;
    }
    try {
      localStorage.setItem(SAVED, JSON.stringify({ email: em, name: nm, at: Date.now() }));
    } catch {
      // Still sent once below.
    }
    tellTracker(em, nm);
    setDone(true);
  };

  if (!open) return null;
  return (
    <div className="ocp-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && close(!done)}>
      <div className="ocp upd" role="dialog" aria-modal="true" aria-labelledby="upd-title">
        <button type="button" className="btn btn-ghost btn-icon ocp-close" onClick={() => close(!done)} aria-label="Close">
          <X size={18} />
        </button>
        <div className="ocp-body">
          <span className="upd-icon" aria-hidden="true">
            <Mail size={22} />
          </span>
          {done ? (
            <>
              <h2 id="upd-title">Thanks{name.trim() ? `, ${name.trim().split(/\s+/)[0]}` : ""}!</h2>
              <p>We&apos;ll mail you when new Video Maker features are out.</p>
            </>
          ) : (
            <>
              <h2 id="upd-title">Get new feature updates</h2>
              <p>New characters, voices and video styles are coming. Leave your email and we&apos;ll tell you when they&apos;re out.</p>
              <form className="upd-form" onSubmit={submit} noValidate>
                <input
                  ref={inputRef}
                  className="field"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  aria-label="Your email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError("");
                  }}
                  maxLength={120}
                  required
                />
                <input className="field" type="text" autoComplete="given-name" placeholder="Your name (optional)" aria-label="Your name (optional)" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
                {error && (
                  <span className="upd-error" role="alert">
                    {error}
                  </span>
                )}
                <button type="submit" className="btn btn-primary">
                  Send me updates
                </button>
              </form>
              <span className="upd-note">Only Video Maker news, no spam. Reply &ldquo;stop&rdquo; to any mail to stop them.</span>
              <button type="button" className="ocp-later" onClick={() => close(true)}>
                Not now
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
