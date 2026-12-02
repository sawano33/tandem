"use client";

/**
 * Écran affiché si une page plante, au lieu du message anglais de Next.
 * Après une mise à jour de l'app, un téléphone resté ouvert peut chercher d'anciens fichiers :
 * on recharge alors tout seul une fois, sinon on propose de recharger.
 */
import { useEffect } from "react";

const isStaleBundle = (msg: string) => /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(msg);

export function reloadOnce() {
  try {
    const last = Number(sessionStorage.getItem("tandem.reloaded") ?? 0);
    if (Date.now() - last < 15000) return false;
    sessionStorage.setItem("tandem.reloaded", String(Date.now()));
  } catch {}
  window.location.reload();
  return true;
}

export function Recover({ error, reset }: { error: Error & { digest?: string }; reset?: () => void }) {
  useEffect(() => {
    console.error(error);
    if (isStaleBundle(String(error?.message ?? ""))) reloadOnce();
  }, [error]);
  return (
    <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, background: "#1F1838", color: "#F4EFFF", fontFamily: "Inter, system-ui, sans-serif", textAlign: "center" }}>
      <div style={{ maxWidth: 340 }}>
        <p style={{ fontSize: 20, fontWeight: 600 }}>Oups, la page n&apos;a pas pu s&apos;afficher</p>
        <p style={{ marginTop: 8, fontSize: 14, opacity: 0.7 }}>L&apos;app vient sûrement d&apos;être mise à jour. Recharge pour avoir la dernière version.</p>
        <button
          onClick={() => {
            try { sessionStorage.removeItem("tandem.reloaded"); } catch {}
            window.location.reload();
          }}
          style={{ marginTop: 20, height: 48, padding: "0 24px", borderRadius: 999, border: 0, background: "#F4EFFF", color: "#1F1838", fontWeight: 600, fontSize: 15 }}
        >
          Recharger
        </button>
        {reset && (
          <button onClick={reset} style={{ display: "block", margin: "12px auto 0", background: "none", border: 0, color: "#F4EFFF", opacity: 0.7, fontSize: 14 }}>
            Réessayer sans recharger
          </button>
        )}
        <p style={{ marginTop: 20, fontSize: 11, opacity: 0.45, wordBreak: "break-word" }}>{String(error?.message ?? "")}</p>
      </div>
    </div>
  );
}

/** Écoute les erreurs de chargement de fichiers périmés n'importe où dans l'app. */
export function StaleBundleGuard() {
  useEffect(() => {
    const onErr = (e: ErrorEvent | PromiseRejectionEvent) => {
      const msg = "reason" in e ? String((e.reason as Error)?.message ?? e.reason) : String(e.message);
      if (isStaleBundle(msg)) reloadOnce();
    };
    window.addEventListener("error", onErr);
    window.addEventListener("unhandledrejection", onErr);
    return () => {
      window.removeEventListener("error", onErr);
      window.removeEventListener("unhandledrejection", onErr);
    };
  }, []);
  return null;
}
