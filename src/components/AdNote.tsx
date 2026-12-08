"use client";

import { useEffect, useState } from "react";
import { adsAllowed } from "@/components/AdSlot";
import styles from "./AdSlot.module.css";

/** A short, honest line next to the ads: we don't pick them, why they are here, and that they can be ignored. */
export function AdNote({ inEditor = false, short = false }: { inEditor?: boolean; short?: boolean }) {
  const [show, setShow] = useState(inEditor);
  useEffect(() => {
    setShow(adsAllowed(inEditor));
  }, [inEditor]);
  if (!show) return null;
  return (
    <p className={styles.note}>
      <b>Sorry for the ads.</b>{" "}
      {short
        ? "We don't choose them, the ad network does. They help pay the growing cost of running this site, and we placed them so they won't disturb you. Please feel free to ignore them."
        : "We don't choose these ads ourselves; the ad network decides what shows here. Running this website costs more every month, and the ads help us keep it free. We placed them so they don't get in your way, so please feel free to ignore them."}
    </p>
  );
}
