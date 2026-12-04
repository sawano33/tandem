"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Mic, Square, Trash2, Wand2 } from "lucide-react";
import { useData } from "@/lib/store";
import { parseSpeech, type Draft } from "@/lib/voice";
import { centsToInput, dayShort, money, parseAmount } from "@/lib/format";
import { IconBubble } from "@/lib/icons";
import { Avatar, Button, Sheet, cx, inputClass } from "./ui";

/** Ouvre l'assistant vocal depuis n'importe où (accueil, bouton +). */
export const openVoice = () => window.dispatchEvent(new Event("tandem:voice"));

type SR = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
  start: () => void; stop: () => void;
};
const getSR = (): (new () => SR) | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const EXAMPLES = ["Carrefour 52 € hier, Emma a payé", "Resto 48 € en commun", "Netflix c'est passé", "Essence 60 € ce matin"];

/**
 * Assistant vocal gratuit : on parle (ou on tape), l'app prépare les opérations,
 * on vérifie et on enregistre. Rien ne part sans validation.
 */
export function VoiceSheet() {
  const d = useData();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [listening, setListening] = useState(false);
  const [saving, setSaving] = useState(false);
  const rec = useRef<SR | null>(null);
  const supported = !!getSR();

  useEffect(() => {
    const on = () => {
      setText("");
      setDrafts(null);
      setOpen(true);
    };
    window.addEventListener("tandem:voice", on);
    return () => window.removeEventListener("tandem:voice", on);
  }, []);

  const close = () => {
    rec.current?.stop();
    setOpen(false);
  };

  function listen() {
    const SRc = getSR();
    if (!SRc) return;
    if (listening) {
      rec.current?.stop();
      return;
    }
    const r = new SRc();
    r.lang = "fr-FR";
    r.interimResults = true;
    r.continuous = false;
    const base = text ? text.trim() + " " : "";
    r.onresult = (e) => {
      let s = "";
      for (let i = 0; i < e.results.length; i++) s += e.results[i][0].transcript;
      setText(base + s);
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") d.toast("Micro refusé : autorise-le, ou utilise le micro du clavier", "error");
    };
    r.onend = () => setListening(false);
    rec.current = r;
    setDrafts(null);
    setListening(true);
    try {
      r.start();
    } catch {
      setListening(false);
    }
  }

  function analyse() {
    const out = parseSpeech(text, {
      categories: d.categories, transactions: d.transactions, recurring: d.recurring_expenses,
      scheduled: d.scheduled_transactions, members: d.members, me: d.user?.id ?? null,
    });
    setDrafts(out);
    if (!out.length) d.toast("Je n'ai pas trouvé de montant. Ex. : « Carrefour 52 € »", "error");
  }

  // Analyse automatique à la fin de la dictée
  useEffect(() => {
    if (!listening && text && drafts === null && open) analyse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listening]);

  const patch = (key: string, p: Partial<Draft>) => setDrafts((xs) => xs?.map((x) => (x.key === key ? { ...x, ...p } : x)) ?? null);
  const ready = drafts?.filter((x) => x.amount_cents) ?? [];

  async function saveAll() {
    if (!ready.length || saving) return;
    setSaving(true);
    let n = 0;
    for (const x of ready) {
      if (x.charge) {
        if (await d.payCharge({ ...x.charge, amount_cents: x.amount_cents! }, true)) n++;
      } else {
        const ok = await d.insert("transactions", {
          kind: x.kind, amount_cents: x.amount_cents, label: x.label.trim() || "Dépense",
          category_id: x.category_id, account_id: null, occurred_on: x.occurred_on, assigned_to: x.assigned_to,
        });
        if (ok) n++;
      }
    }
    setSaving(false);
    d.toast(n > 1 ? `${n} opérations enregistrées` : n === 1 ? "Opération enregistrée" : "Rien n'a pu être enregistré", n ? "default" : "error");
    if (n) close();
  }

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Dicter"
      footer={
        drafts && drafts.length > 0 ? (
          <Button onClick={saveAll} disabled={!ready.length || saving} className="mb-3">
            <Check size={18} /> Enregistrer {ready.length > 1 ? `les ${ready.length}` : ""}
          </Button>
        ) : (
          <Button onClick={analyse} disabled={!text.trim()} className="mb-3">
            <Wand2 size={18} /> Préparer
          </Button>
        )
      }
    >
      {/* Micro */}
      <div className="flex flex-col items-center pt-1">
        {supported ? (
          <button
            onClick={listen}
            aria-label={listening ? "Arrêter" : "Parler"}
            className={cx(
              "press flex h-20 w-20 items-center justify-center rounded-full transition-colors",
              listening ? "bg-over text-white" : "bg-strong text-on-strong",
            )}
          >
            {listening ? <Square size={26} className="fill-current" /> : <Mic size={30} />}
          </button>
        ) : null}
        <p className="mt-2 text-center text-[13px] text-muted">
          {listening ? "Je t'écoute…" : supported ? "Touche le micro et parle" : "Touche le champ puis le micro de ton clavier"}
        </p>
      </div>

      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setDrafts(null);
        }}
        rows={2}
        placeholder="« Carrefour 52 € hier, Emma a payé, et Netflix c'est passé »"
        className={cx(inputClass, "mt-3 h-auto resize-none py-3 text-[15px] leading-snug")}
      />

      {!text && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {EXAMPLES.map((e) => (
            <button key={e} onClick={() => setText(e)} className="press rounded-full bg-surface-2 px-3 py-1.5 text-[12.5px] text-muted">
              {e}
            </button>
          ))}
        </div>
      )}

      {/* Ce que l'app a compris : modifiable avant d'enregistrer */}
      {drafts && drafts.length > 0 && (
        <div className="mt-4 space-y-2">
          <p className="px-1 text-[13px] font-medium text-muted">Vérifie avant d&apos;enregistrer</p>
          {drafts.map((x) => (
            <DraftCard key={x.key} x={x} onChange={(p) => patch(x.key, p)} onRemove={() => setDrafts((xs) => xs?.filter((y) => y.key !== x.key) ?? null)} />
          ))}
        </div>
      )}
    </Sheet>
  );
}

function DraftCard({ x, onChange, onRemove }: { x: Draft; onChange: (p: Partial<Draft>) => void; onRemove: () => void }) {
  const d = useData();
  const cats = d.categories.filter((c) => c.kind === x.kind && !c.archived);
  const cat = d.categories.find((c) => c.id === x.category_id);
  const [amount, setAmount] = useState(x.amount_cents ? centsToInput(x.amount_cents) : "");
  const kindLabel = x.charge ? "Charge à cocher payée" : x.kind === "income" ? "Revenu" : x.kind === "saving" ? "Épargne" : "Dépense";

  return (
    <div className="rounded-2xl bg-surface p-3">
      <div className="flex items-center gap-2.5">
        <IconBubble name={cat?.icon ?? "receipt"} color={cat?.color ?? "#9C8FE0"} size={36} />
        <div className="min-w-0 flex-1">
          <p className="text-[11.5px] font-semibold uppercase tracking-wide text-muted">{kindLabel}</p>
          {x.charge ? (
            <p className="truncate text-[15px] font-medium text-ink">{x.label}</p>
          ) : (
            <input
              value={x.label}
              onChange={(e) => onChange({ label: e.target.value })}
              className="w-full bg-transparent text-[15px] font-medium text-ink outline-none"
              aria-label="Libellé"
            />
          )}
        </div>
        <div className="flex items-baseline">
          <input
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              onChange({ amount_cents: parseAmount(e.target.value) });
            }}
            inputMode="decimal"
            className="font-num tabular w-20 bg-transparent text-right text-[17px] font-semibold text-ink outline-none"
            aria-label="Montant"
          />
          <span className="ml-0.5 text-muted">€</span>
        </div>
        <button onClick={onRemove} aria-label="Retirer" className="press -mr-1 p-1.5 text-muted">
          <Trash2 size={16} />
        </button>
      </div>

      {!x.charge && (
        <>
          {/* Qui */}
          <div className="mt-2.5 flex items-center gap-1.5">
            {d.members.map((m) => (
              <button
                key={m.user_id}
                onClick={() => onChange({ assigned_to: m.user_id })}
                className={cx("press flex items-center gap-1.5 rounded-full py-1 pl-1 pr-2.5 text-[12.5px] font-semibold", x.assigned_to === m.user_id ? "bg-strong text-on-strong" : "bg-surface-2 text-muted")}
              >
                <Avatar profile={m.profile} size={20} /> {m.profile?.first_name}
              </button>
            ))}
            <button
              onClick={() => onChange({ assigned_to: null })}
              className={cx("press rounded-full px-2.5 py-1 text-[12.5px] font-semibold", x.assigned_to === null ? "bg-strong text-on-strong" : "bg-surface-2 text-muted")}
            >
              Commun
            </button>
            {/* Date lisible ; le vrai sélecteur est posé dessus, invisible */}
            <label className="relative ml-auto shrink-0 rounded-full bg-surface-2 px-2.5 py-1 text-[12.5px] font-semibold text-muted">
              {dayShort(x.occurred_on)}
              <input
                type="date"
                value={x.occurred_on}
                onChange={(e) => e.target.value && onChange({ occurred_on: e.target.value })}
                className="absolute inset-0 opacity-0"
                aria-label="Date"
              />
            </label>
          </div>
          {/* Catégorie */}
          {x.kind !== "saving" && (
            <div className="-mx-3 mt-2 flex gap-1.5 overflow-x-auto px-3 pb-0.5 [scrollbar-width:none]">
              {cats.map((c) => (
                <button
                  key={c.id}
                  onClick={() => onChange({ category_id: c.id })}
                  className={cx("press shrink-0 rounded-full px-2.5 py-1 text-[12.5px] font-semibold", x.category_id === c.id ? "bg-strong text-on-strong" : "bg-surface-2 text-muted")}
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {x.charge && (
        <p className="mt-1.5 text-[12.5px] text-muted">
          Échéance du {dayShort(x.charge.due_on)} · {d.nameOf(x.charge.recurring.assigned_to)} · prévu {money(x.charge.amount_cents)}
        </p>
      )}
    </div>
  );
}
