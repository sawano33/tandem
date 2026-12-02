"use client";

import { Recover } from "@/components/Recover";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <Recover error={error} reset={reset} />;
}
