"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Plus, Scale } from "lucide-react";
import { ChargeSheet } from "@/components/ChargeSheet";
import { useData } from "@/lib/store";
import { shareCharges, shareModeOf, type ShareMode } from "@/lib/finance";
import { centsToInput, money, parseAmount } from "@/lib/format";
import { Avatar, Card, Page, PageHeader, Toggle, cx, inputClass } from "@/components/ui";
import { perMonth } from "@/lib/finance";

const MODES: { value: ShareMode; label: string; hint: string }[] = [
  { value: "equal", label: "50 / 50", hint: "Chacun paie la moitié des charges fixes." },
  { value: "prorata", label: "Au salaire", hint: "Celui qui gagne plus paie plus, en proportion de son salaire." },
  { value: "custom", label: "Pourcentage", hint: "Vous choisissez vous-mêmes la part de chacun." },
];

/** Partage des charges fixes : une méthode, et une phrase « qui verse combien à qui ». */
export default function PartagePage() {
  const d = useData();
  const settings = d.household?.split_settings;
  const ids = d.members.map((m) => m.user_id);
  const profile = (id: string) => d.members.find((m) => m.user_id === id)?.profile;

  const [mode, setMode] = useState<ShareMode>(shareModeOf(settings?.mode));
  const [incomes, setIncomes] = useState<Record<string, string>>(() =>
    Object.fromEntries(ids.map((id) => [id, settings?.incomes?.[id] ? centsToInput(settings.incomes[id]) : ""])),
  );
  const [first, setFirst] = useState<number>(() => settings?.custom?.[ids[0]] ?? 50);
  const [adding, setAdding] = useState(false);

  const incomeCents = Object.fromEntries(ids.map((id) => [id, parseAmount(incomes[id] ?? "") ?? 0]));
  const custom = ids.length === 2 ? { [ids[0]]: first, [ids[1]]: 100 - first } : {};
  const r = shareCharges({ recurring: d.recurring_expenses, memberIds: ids, mode, incomes: incomeCents, custom });

  // Enregistre tout de suite : pas de bouton à chercher
  const persist = (patch: { mode?: ShareMode; incomes?: Record<string, number>; custom?: Record<string, number> }) =>
    d.updateHousehold({ split_settings: { mode: patch.mode ?? mode, incomes: patch.incomes ?? incomeCents, custom: patch.custom ?? custom } });

  if (ids.length < 2) {
    return (
      <Page>
        <PageHeader title="Partage des charges" back="/profil" />
        <Card className="!p-5 text-[15px] text-muted">
          Invitez votre partenaire pour partager les charges. <Link href="/profil/partenaire" className="font-semibold text-ink">Inviter</Link>
        </Card>
      </Page>
    );
  }

  const name = (id: string) => profile(id)?.first_name ?? "…";

  return (
    <Page>
      <PageHeader title="Partage des charges" back="/profil" />

      {/* Le résultat d'abord, en une phrase */}
      <Card className="!p-5">
        <p className="text-[14px] font-medium text-muted">Charges partagées</p>
        <p className="font-num tabular mt-0.5 text-[34px] font-semibold leading-tight text-ink">
          {money(r.total)} <span className="text-[15px] font-medium text-muted">/ mois</span>
        </p>
        <div className="mt-4 rounded-2xl bg-surface-2 p-4">
          {r.transfer && r.transfer.cents >= 100 ? (
            <div className="flex items-center gap-3">
              <Avatar profile={profile(r.transfer.from)} size={36} />
              <ArrowRight size={18} className="shrink-0 text-muted" />
              <Avatar profile={profile(r.transfer.to)} size={36} />
              <p className="min-w-0 flex-1 text-[15px] leading-snug text-ink">
                <b>{name(r.transfer.from)}</b> verse <b className="font-num tabular">{money(r.transfer.cents)}</b> à {name(r.transfer.to)} chaque mois
              </p>
            </div>
          ) : (
            <p className="flex items-center gap-2 text-[15px] text-ink">
              <Scale size={18} className="text-ok" /> Vous êtes à l&apos;équilibre, personne ne doit rien.
            </p>
          )}
        </div>
      </Card>

      {/* La méthode */}
      <p className="mb-2 mt-6 px-1 text-[14px] font-semibold text-ink">Comment partager ?</p>
      <div className="grid grid-cols-3 gap-1 rounded-full bg-surface p-1">
        {MODES.map((m) => (
          <button
            key={m.value}
            onClick={() => {
              setMode(m.value);
              persist({ mode: m.value });
            }}
            className={cx("press rounded-full py-2.5 text-[13.5px] font-semibold transition-colors", mode === m.value ? "bg-strong text-on-strong" : "text-muted")}
          >
            {m.label}
          </button>
        ))}
      </div>
      <p className="mt-2 px-1 text-[13px] text-muted">{MODES.find((m) => m.value === mode)?.hint}</p>

      {(
        <Card className="mt-3 space-y-3 !p-4">
          <p className="text-[13px] text-muted">Salaires nets par mois{mode !== "prorata" && " (servent aussi au camembert de l'accueil)"}</p>
          {ids.map((id) => (
            <label key={id} className="flex items-center gap-3">
              <Avatar profile={profile(id)} size={32} />
              <span className="w-20 shrink-0 truncate text-[14px] text-ink">{name(id)}</span>
              <input
                value={incomes[id] ?? ""}
                onChange={(e) => setIncomes((v) => ({ ...v, [id]: e.target.value }))}
                inputMode="decimal"
                placeholder="0"
                className={cx(inputClass, "font-num h-11 text-right")}
              />
              <span className="text-muted">€</span>
            </label>
          ))}
          {(() => {
            const saved = settings?.incomes ?? {};
            const dirty = ids.some((id) => (saved[id] ?? 0) !== incomeCents[id]);
            return (
              <button
                disabled={!dirty}
                onClick={async () => {
                  if (await persist({})) d.toast("Salaires enregistrés");
                }}
                className="press h-11 w-full rounded-2xl bg-strong text-[14.5px] font-semibold text-on-strong disabled:bg-surface-2 disabled:text-muted"
              >
                {dirty ? "Enregistrer les salaires" : "Salaires enregistrés"}
              </button>
            );
          })()}
          {mode === "prorata" && r.missingIncomes && <p className="text-[12.5px] text-muted">Indiquez les deux salaires nets. En attendant, c&apos;est moitié-moitié.</p>}
        </Card>
      )}

      {mode === "custom" && (
        <Card className="mt-3 !p-4">
          <div className="flex items-center justify-between text-[14px] font-semibold text-ink">
            <span>{name(ids[0])} {first} %</span>
            <span>{name(ids[1])} {100 - first} %</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={first}
            onChange={(e) => setFirst(Number(e.target.value))}
            onPointerUp={() => persist({})}
            onKeyUp={() => persist({})}
            className="mt-3 w-full accent-[#C5B6F2]"
            aria-label={`Part de ${name(ids[0])}`}
          />
        </Card>
      )}

      {/* Détail par personne, en clair */}
      <p className="mb-2 mt-6 px-1 text-[14px] font-semibold text-ink">Chacun</p>
      <div className="space-y-2">
        {r.lines.map((l) => (
          <Card key={l.user_id} className="!p-4">
            <div className="flex items-center gap-3">
              <Avatar profile={profile(l.user_id)} size={36} />
              <p className="flex-1 text-[15px] font-semibold text-ink">{name(l.user_id)}</p>
              <p className="text-[13px] text-muted">{Math.round(l.ratio * 100)} % des charges</p>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-surface-2 p-3">
                <p className="text-[12px] text-muted">Paie aujourd&apos;hui</p>
                <p className="font-num tabular text-[17px] font-semibold text-ink">{money(l.paid)}</p>
              </div>
              <div className="rounded-2xl bg-surface-2 p-3">
                <p className="text-[12px] text-muted">Sa part</p>
                <p className="font-num tabular text-[17px] font-semibold text-ink">{money(l.due)}</p>
              </div>
            </div>
          </Card>
        ))}
      </div>
      {/* Quelles charges on partage */}
      <div className="mb-1 mt-6 flex items-center justify-between px-1">
        <p className="text-[14px] font-semibold text-ink">Quelles charges partager ?</p>
        <button onClick={() => setAdding(true)} className="press flex h-9 items-center gap-1.5 rounded-full bg-surface px-3.5 text-[13px] font-semibold text-ink">
          <Plus size={15} /> Ajouter
        </button>
      </div>
      <p className="mb-2 px-1 text-[13px] text-muted">Le loyer ou l&apos;électricité, oui ; ton crédit ou tes abonnements perso, non.</p>
      <Card className="space-y-1.5 !p-2">
        {d.recurring_expenses.filter((x) => x.active).map((x) => (
          <div key={x.id} className="flex items-center gap-3 rounded-2xl bg-surface-2 px-3 py-2.5">
            <Avatar profile={profile(x.assigned_to ?? "")} size={22} />
            <div className="min-w-0 flex-1">
              <Toggle
                checked={!!x.shared}
                onChange={(v: boolean) => d.update("recurring_expenses", x.id, { shared: v })}
                label={`${x.label} · ${money(perMonth(x))}`}
              />
            </div>
          </div>
        ))}
      </Card>
      <p className="mt-5 px-2 text-center text-xs text-muted">
        Une charge ajoutée ici apparaît aussi dans les charges fixes, sur l&apos;accueil et dans le partage.
        <br />« Paie aujourd&apos;hui » = les charges partagées à son nom. <Link href="/profil/charges" className="font-semibold text-ink">Voir toutes les charges</Link>
      </p>
      <ChargeSheet item={adding ? "new" : null} onClose={() => setAdding(false)} defaultShared />
    </Page>
  );
}
