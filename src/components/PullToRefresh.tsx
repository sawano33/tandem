"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useData } from "@/lib/store";

const THRESHOLD = 72;

/** Tirer vers le bas en haut de page pour recharger les données de la page. */
export function PullToRefresh() {
  const d = useData();
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const start = useRef<number | null>(null);
  const pullRef = useRef(0);
  const busyRef = useRef(false);
  const dRef = useRef(d);
  dRef.current = d;

  useEffect(() => {
    const onStart = (e: TouchEvent) => {
      // Pas quand une feuille (ajout, modification) est ouverte ni hors du haut de la page
      if (busyRef.current || window.scrollY > 0 || document.querySelector("[role=dialog]")) return;
      start.current = e.touches[0].clientY;
    };
    const onMove = (e: TouchEvent) => {
      if (start.current == null) return;
      const dy = e.touches[0].clientY - start.current;
      if (dy <= 0 || window.scrollY > 0) {
        pullRef.current = 0;
        setPull(0);
        return;
      }
      pullRef.current = Math.min(120, dy * 0.5);
      setPull(pullRef.current);
    };
    const onEnd = async () => {
      if (start.current == null) return;
      start.current = null;
      if (pullRef.current < THRESHOLD * 0.75) {
        pullRef.current = 0;
        setPull(0);
        return;
      }
      busyRef.current = true;
      setBusy(true);
      setPull(THRESHOLD * 0.75);
      const t0 = Date.now();
      try {
        await Promise.all([dRef.current.reloadProfiles(), dRef.current.reload()]);
      } finally {
        await new Promise((r) => setTimeout(r, Math.max(0, 700 - (Date.now() - t0))));
        busyRef.current = false;
        setBusy(false);
        pullRef.current = 0;
        setPull(0);
      }
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  if (!pull && !busy) return null;
  const ratio = Math.min(1, pull / (THRESHOLD * 0.75));
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center pt-safe" style={{ transform: `translateY(${pull - 8}px)`, transition: start.current == null ? "transform .25s ease" : "none" }}>
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface text-lavande shadow-lg" style={{ opacity: Math.max(0.3, ratio) }}>
        <RefreshCw size={18} className={busy ? "animate-spin" : ""} style={busy ? undefined : { transform: `rotate(${ratio * 270}deg)` }} />
      </span>
    </div>
  );
}
