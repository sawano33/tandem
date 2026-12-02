"use client";

import { useState } from "react";
import { confirmAction } from "@/lib/demo";
import { useData } from "@/lib/store";
import { Icon } from "@/lib/icons";
import { centsToInput, parseAmount, today } from "@/lib/format";
import type { Frequency, RecurringExpense } from "@/lib/types";
import { Avatar, Button, Card, Chip, Field, Sheet, Toggle, inputClass } from "@/components/ui";

const FREQ: { value: Frequency; label: string }[] = [
  { value: "monthly", label: "Mensuelle" },
  { value: "quarterly", label: "Trimestrielle" },
  { value: "yearly", label: "Annuelle" },
  { value: "weekly", label: "Hebdomadaire" },
];

const IDEAS = ["Loyer", "Électricité", "Eau", "Assurances", "Crédit", "Internet", "Téléphone", "Abonnement"];

/** Ajout / modification d'une charge fixe (utilisé dans Charges fixes et Partage des charges). */
export function ChargeSheet({ item, onClose, defaultShared = false }: { item: RecurringExpense | "new" | null; onClose: () => void; defaultShared?: boolean }) {
  const d = useData();
  const r = item && item !== "new" ? item : null;
  const [key, setKey] = useState("");
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [freq, setFreq] = useState<Frequency>("monthly");
  const [day, setDay] = useState("5");
  const [cat, setCat] = useState<string | null>(null);
  const [who, setWho] = useState<string | null>(null);
  const [active, setActive] = useState(true);
  const [auto, setAuto] = useState(true);
  const [shared, setShared] = useState(false);
  const k = item ? (r?.id ?? "new") : "";
  if (k !== key) {
    setKey(k);
    setLabel(r?.label ?? "");
    setAmount(r ? centsToInput(r.amount_cents) : "");
    setFreq(r?.frequency ?? "monthly");
    setDay(String(r?.day_of_month ?? 5));
    setCat(r?.category_id ?? d.categories.find((c) => c.name === "Logement")?.id ?? null);
    setWho(r?.assigned_to ?? d.user?.id ?? null);
    setActive(r?.active ?? true);
    setAuto(r?.auto_pay ?? true);
    setShared(r ? !!r.shared : defaultShared);
  }
  const cents = parseAmount(amount);
  const dayN = Math.min(31, Math.max(1, Number(day) || 1));

  async function save() {
    if (!cents || !label.trim() || !who) return;
    const row = {
      label: label.trim(), amount_cents: cents, frequency: freq, day_of_month: dayN, category_id: cat, account_id: null,
      assigned_to: who, active, auto_pay: auto, shared, ...(r ? {} : { start_date: today().slice(0, 8) + "01" }),
    };
    const ok = r ? await d.update("recurring_expenses", r.id, row) : !!(await d.insert("recurring_expenses", row));
    if (ok) {
      d.toast(r ? "Charge modifiée" : "Charge ajoutée");
      onClose();
    }
  }
  async function del() {
    if (r && confirmAction(`Supprimer « ${r.label} » ? Les dépenses déjà enregistrées sont conservées.`)) {
      await d.remove("recurring_expenses", r.id);
      onClose();
    }
  }

  return (
    <Sheet
      open={!!item}
      onClose={onClose}
      title={r ? r.label : "Nouvelle charge"}
      footer={
        <div className="flex gap-2">
          {r && <Button variant="danger" className="w-auto" onClick={del}>Supprimer</Button>}
          <Button onClick={save} disabled={!cents || !label.trim() || !who}>Enregistrer</Button>
        </div>
      }
    >
      <div className="space-y-5">
        {!r && (
          <div className="flex flex-wrap gap-2">
            {IDEAS.map((i) => (
              <Chip key={i} active={label === i} onClick={() => setLabel(i)}>{i}</Chip>
            ))}
          </div>
        )}
        <Field label="Intitulé">
          <input value={label} onChange={(e) => setLabel(e.target.value)} className={inputClass} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Montant (€)">
            <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className={inputClass} />
          </Field>
          <Field label="Jour du prélèvement">
            <input value={day} onChange={(e) => setDay(e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={2} className={inputClass} />
          </Field>
        </div>
        <div>
          <p className="mb-2 px-1 text-[13px] font-medium text-muted">Fréquence</p>
          <div className="flex flex-wrap gap-2">
            {FREQ.map((f) => (
              <Chip key={f.value} active={freq === f.value} onClick={() => setFreq(f.value)}>{f.label}</Chip>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 px-1 text-[13px] font-medium text-muted">Catégorie</p>
          <div className="flex flex-wrap gap-2">
            {d.categories.filter((c) => c.kind === "expense" && !c.archived).map((c) => (
              <Chip key={c.id} active={cat === c.id} color={c.color} onClick={() => setCat(c.id)}>
                <Icon name={c.icon} size={16} /> {c.name}
              </Chip>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 px-1 text-[13px] font-medium text-muted">Payée par</p>
          <div className="flex flex-wrap gap-2">
            {d.members.map((m) => (
              <Chip key={m.user_id} active={who === m.user_id} onClick={() => setWho(m.user_id)}>{m.profile?.first_name}</Chip>
            ))}
          </div>
        </div>
        <Card className="space-y-3">
          <Toggle checked={shared} onChange={setShared} label="À partager entre nous" />
          <Toggle checked={auto} onChange={setAuto} label="Prélèvement automatique" />
          <p className="text-[12px] leading-snug text-muted">
            {auto ? "Marquée payée toute seule à sa date, et comptée dans les dépenses." : "À cocher toi-même quand c'est payé."}
          </p>
          {r && <Toggle checked={active} onChange={setActive} label="Charge active" />}
        </Card>
      </div>
    </Sheet>
  );
}
