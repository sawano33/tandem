"use client";

import { Recover } from "@/components/Recover";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="fr">
      <body style={{ margin: 0 }}>
        <Recover error={error} reset={reset} />
      </body>
    </html>
  );
}
