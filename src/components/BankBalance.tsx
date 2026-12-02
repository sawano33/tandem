"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { useData } from "@/lib/store";
import { bankBalance, occurrencesForMonth } from "@/lib/finance";
import { money, monthStart } from "@/lib/format";
import { Avatar, Button, Field, Sheet, cx, inputClass } from "@/components/ui";
import type { Profile } from "@/lib/types";


/** « 2 018,41 », « -35,5 », « 1 200 € » → centimes (négatif accepté : découvert). */
function parseBalance(input: string): number | null {
  const clean = input.replace(/\s|€/g, "").replace(",", ".").replace("−", "-");
  if (!/^-?\d+(\.\d{0,2})?$/.test(clean)) return null;
  return Math.round(parseFloat(clean) * 100);
}

/**
 * Carte « Compte » : pour chacun, le solde comme à la banque,
 * et ce qu'il restera une fois passées ses charges fixes du mois pas encore cochées.
 */
export function BankBalanceCard() {
  const d = useData();
  const [open, setOpen] = useState(false);
  const people = d.members
    .map((m) => m.profile)
    .filter((p): p is Profile => !!p)
    .filter((p) => d.scope === "all" || p.id === d.scope)
    .sort((a, b) => (a.id === d.me?.id ? -1 : b.id === d.me?.id ? 1 : 0));
  if (!people.length) return null;
  const occ = occurrencesForMonth(d.recurring_expenses, d.scheduled_transactions, monthStart(new Date()), "all");
  const solo = people.length === 1;

  return (
    <section className="animate-rise mt-4 space-y-2">
      {people.map((p) => {
        const b = bankBalance(p, d.transactions);
        const mine = p.id === d.me?.id;
        const left = occ.filter((o) => o.status === "pending" && o.recurring.assigned_to === p.id);
        const leftCents = left.reduce((a, o) => a + o.amount_cents, 0);
        return (
          <div key={p.id} className="rounded-[26px] bg-surface p-5">
            <div className="flex items-center gap-2">
              <Avatar profile={p} size={solo ? 26 : 28} />
              <p className="flex-1 text-[14px] font-medium text-muted">{mine ? "Mon compte" : `Compte de ${p.first_name}`}</p>
              {mine && (
                <button
                  onClick={() => setOpen(true)}
                  className="press flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-[12.5px] font-semibold text-ink"
                >
                  <RefreshCw size={13} /> {b ? "Recaler" : "Indiquer"}
                </button>
              )}
            </div>
            {b ? (
              <>
                <p className={cx("num-in font-num tabular mt-2 font-semibold leading-tight", solo ? "text-[42px]" : "text-[32px]", b.cents < 0 ? "text-over" : "text-ink")}>
                  {money(b.cents)}
                </p>
                <div className="mt-3 flex items-center justify-between rounded-2xl bg-surface-2 px-4 py-3">
                  <span className="text-[13.5px] text-muted">
                    {left.length ? `Après ${left.length} charge${left.length > 1 ? "s" : ""} à venir` : "Toutes les charges du mois sont passées"}
                  </span>
                  {left.length > 0 && (
                    <span className={cx("font-num tabular text-[16px] font-semibold", b.cents - leftCents < 0 ? "text-over" : "text-ink")}>
                      {money(b.cents - leftCents)}
                    </span>
                  )}
                </div>
              </>
            ) : (
              <p className="mt-2 text-[14px] text-muted">
                {mine ? "Indique le solde affiché par ta banque pour suivre ton compte ici." : `${p.first_name} n'a pas encore indiqué son solde.`}
              </p>
            )}
          </div>
        );
      })}
      <RecalSheet open={open} onClose={() => setOpen(false)} />
    </section>
  );
}

function RecalSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const d = useData();
  const [value, setValue] = useState("");
  const cents = parseBalance(value);
  const save = async () => {
    if (cents == null) return;
    const ok = await d.updateProfile({ bank_balance_cents: cents, bank_balance_at: new Date().toISOString() });
    if (ok) {
      d.toast("Solde recalé sur la banque");
      setValue("");
      onClose();
    }
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Solde de ton compte"
      footer={<Button onClick={save} disabled={cents == null} className="mb-3">Recaler</Button>}
    >
      <Field label="Solde affiché par ta banque (€)" hint="Prends le solde qui inclut les opérations carte en cours. Ensuite, chaque revenu, dépense ou épargne daté d'aujourd'hui ou après le fait bouger. Ce qui est daté d'avant est considéré comme déjà dans le solde de la banque.">
        <input
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/[^\d,.\s−-]/g, ""))}
          onKeyDown={(e) => e.key === "Enter" && save()}
          inputMode="decimal"
          placeholder="2 018,41"
          autoFocus
          className={cx(inputClass, "font-num text-xl")}
        />
      </Field>
    </Sheet>
  );
}
