import { NextResponse } from "next/server";

// Appelée chaque jour par Vercel : une petite requête à la base pour que Supabase (offre gratuite)
// ne mette pas le projet en veille après quelques jours sans utilisation.
export const dynamic = "force-dynamic";

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.json({ ok: false, reason: "config" }, { status: 500 });
  const res = await fetch(`${url}/rest/v1/categories?select=id&limit=1`, { headers: { apikey: key }, cache: "no-store" });
  return NextResponse.json({ ok: res.ok, status: res.status, at: new Date().toISOString() });
}
