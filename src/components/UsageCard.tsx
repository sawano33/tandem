"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { dayShort, money, moneyShort, relativeDue } from "@/lib/format";
import { inScope, type Occurrence, type usageSlices } from "@/lib/finance";
import { useData } from "@/lib/store";
import { IconBubble } from "@/lib/icons";
import type { Transaction } from "@/lib/types";
import { Pie } from "./Charts";
import { Avatar, Sheet, cx } from "./ui";

type Usage = ReturnType<typeof usageSlices>;

/** Camembert d'utilisation des revenus : vue d'ensemble (barre empilée), camembert détaillé, légende cliquable. */
export function UsageCard({
  usage, income, estimated, title = "Où va l'argent", monthTx, pending,
}: { usage: Usage; income: number; estimated?: boolean; title?: string; monthTx?: Transaction[]; pending?: Occurrence[] }) {
  const [slice, setSlice] = useState<string | null>(null);
  const [detail, setDetail] = useState(false);
  const sel = usage.slices.find((x) => x.id === slice);
  const groups = usage.groups.filter((g) => g.cents > 0);

  return (
    <section className="rounded-[26px] border border-line/70 bg-surface p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[20px] font-semibold text-ink">{title}</h2>
        <span className="text-[12.5px] text-muted">
          sur <span className="font-num tabular font-semibold text-ink">{moneyShort(income)}</span>
          {estimated ? " prévus" : ""}
        </span>
      </div>

      {/* Vue d'ensemble : dépensé / épargné / à venir / reste */}
      <div className="mt-4 flex h-2.5 w-full gap-[3px] overflow-hidden rounded-full">
        {groups.map((g) => (
          <div key={g.id} className="grow-x h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${g.share * 100}%`, background: g.color }} />
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
        {groups.map((g) => (
          <div key={g.id} className="flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: g.color }} />
            <span className="text-[13px] text-muted">{g.name}</span>
            <span className="font-num tabular ml-auto text-[13px] font-semibold text-ink">{moneyShort(g.cents)}</span>
          </div>
        ))}
      </div>
      {usage.overspent > 0 && (
        <p className="mt-3 rounded-xl bg-over/12 px-3 py-2 text-center text-[13px] font-medium text-over">
          Dépassement de {money(usage.overspent)} sur les revenus
        </p>
      )}

      {usage.slices.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-line px-4 py-8 text-center">
          <p className="text-[15px] font-medium text-ink">Rien à afficher pour l&apos;instant</p>
          <p className="mt-1 text-[13px] text-muted">Ajoutez vos salaires et vos dépenses avec le bouton + : le camembert se remplit tout seul.</p>
        </div>
      ) : (
      <>
      {/* Camembert */}
      <div className="mt-5 flex justify-center">
        <Pie size={224} slices={usage.slices.map((x) => ({ id: x.id, value: x.cents, color: x.color }))} selected={slice} onSelect={setSlice} />
      </div>
      <div className="mt-3 min-h-11 text-center">
        {sel ? (
          <>
            <p key={sel.id} className="num-in font-num tabular text-[20px] font-semibold leading-tight text-ink">{money(sel.cents)}</p>
            <p className="truncate text-[12.5px] text-muted">
              {sel.name} · {Math.round(sel.share * 100)} % des revenus{sel.detail ? ` · ${sel.detail}` : ""}
            </p>
            {canDetail(sel, monthTx, pending) && (
              <button onClick={() => setDetail(true)} className="press mx-auto mt-2 flex items-center gap-1 rounded-full bg-surface-2 px-3.5 py-1.5 text-[13px] font-semibold text-ink">
                Détail <ChevronRight size={15} />
              </button>
            )}
          </>
        ) : (
          <p className="pt-3 text-[12.5px] text-muted">Touchez une part pour le détail</p>
        )}
      </div>

      {/* Légende */}
      <ul className="mt-2 -mx-2">
        {usage.slices.map((x) => (
          <li key={x.id}>
            <button
              onClick={() => setSlice(slice === x.id ? null : x.id)}
              className={cx(
                "flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors",
                slice === x.id ? "bg-surface-2" : "",
                slice && slice !== x.id && "opacity-50",
              )}
            >
              <span className="h-3 w-3 shrink-0 rounded-[4px]" style={{ background: x.color }} />
              <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{x.name}</span>
              <span className="font-num tabular text-[14px] font-semibold text-ink">{moneyShort(x.cents)}</span>
              <span className="font-num tabular w-10 text-right text-[12.5px] text-muted">{Math.round(x.share * 100)}%</span>
            </button>
          </li>
        ))}
      </ul>
      </>
      )}
      {sel && <DetailSheet open={detail} onClose={() => setDetail(false)} slice={sel} monthTx={monthTx ?? []} pending={pending ?? []} />}
    </section>
  );
}

type Slice = Usage["slices"][number];

function canDetail(sel: Slice, monthTx?: Transaction[], pending?: Occurrence[]) {
  if (sel.kind === "expense" || sel.kind === "saving") return !!monthTx;
  if (sel.kind === "pending") return !!pending?.length;
  return false;
}

type Row = { id: string; label: string; cents: number; date: string; who: string | null; icon: string; color: string; sub: string };

/** Liste des opérations qui composent une part du camembert. */
function DetailSheet({ open, onClose, slice, monthTx, pending }: { open: boolean; onClose: () => void; slice: Slice; monthTx: Transaction[]; pending: Occurrence[] }) {
  const d = useData();
  const cat = (id: string | null) => d.categories.find((c) => c.id === id);
  let rows: Row[] = [];
  if (slice.kind === "pending") {
    rows = pending.map((o) => {
      const c = cat(o.recurring.category_id);
      return { id: o.recurring.id + o.due_on, label: o.recurring.label, cents: o.amount_cents, date: o.due_on, who: o.recurring.assigned_to, icon: c?.icon ?? "repeat", color: c?.color ?? slice.color, sub: relativeDue(o.due_on) };
    });
  } else {
    const ids = slice.kind === "expense" ? (slice.catIds ?? [slice.id]) : [];
    rows = monthTx
      .filter((t) => inScope(t.assigned_to, d.scope))
      .filter((t) => (slice.kind === "saving" ? t.kind === "saving" : t.kind === "expense" && ids.includes(t.category_id ?? "none")))
      .map((t) => {
        const c = cat(t.category_id);
        return { id: t.id, label: t.label || c?.name || "Opération", cents: t.amount_cents, date: t.occurred_on, who: t.assigned_to, icon: c?.icon ?? slice.icon, color: c?.color ?? slice.color, sub: dayShort(t.occurred_on) + (slice.id === "others" && c ? ` · ${c.name}` : "") };
      });
  }
  rows.sort((a, b) => (slice.kind === "pending" ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date) || b.cents - a.cents));
  const total = rows.reduce((s, r) => s + r.cents, 0);
  const perWho = d.members
    .map((m) => ({ m, cents: rows.filter((r) => r.who === m.user_id).reduce((s, r) => s + r.cents, 0) }))
    .filter((x) => x.cents > 0);
  const common = rows.filter((r) => !r.who).reduce((s, r) => s + r.cents, 0);

  return (
    <Sheet open={open} onClose={onClose} title={slice.name}>
      <div className="rounded-[22px] bg-surface p-4">
        <p className="text-[12.5px] text-muted">{rows.length} opération{rows.length > 1 ? "s" : ""}{slice.kind === "pending" ? " à venir" : " ce mois-ci"}</p>
        <p className="font-num tabular text-[28px] font-semibold leading-tight text-ink">{money(total)}</p>
        {d.scope === "all" && (perWho.length > 0 || common > 0) && (
          <div className="mt-2 flex flex-wrap gap-2">
            {perWho.map(({ m, cents }) => (
              <span key={m.user_id} className="flex items-center gap-1.5 rounded-full bg-surface-2 py-1 pl-1 pr-2.5 text-[12.5px] text-ink">
                <Avatar profile={m.profile} size={18} />
                <span className="font-num tabular font-semibold">{money(cents)}</span>
              </span>
            ))}
            {common > 0 && (
              <span className="rounded-full bg-surface-2 px-2.5 py-1 text-[12.5px] text-ink">
                Commun <span className="font-num tabular font-semibold">{money(common)}</span>
              </span>
            )}
          </div>
        )}
      </div>
      <ul className="mt-3 space-y-1.5">
        {rows.map((r) => {
          const who = d.members.find((m) => m.user_id === r.who)?.profile;
          return (
            <li key={r.id} className="flex items-center gap-3 rounded-2xl bg-surface py-2 pl-2 pr-3">
              <IconBubble name={r.icon} color={r.color} size={36} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium text-ink">{r.label}</span>
                <span className="flex items-center gap-1.5 truncate text-[12.5px] text-muted">
                  {d.scope === "all" && who && <Avatar profile={who} size={16} />}
                  {d.scope === "all" && !r.who && "Commun · "}
                  {r.sub}
                </span>
              </span>
              <span className="font-num tabular text-[15px] font-semibold text-ink">{money(r.cents)}</span>
            </li>
          );
        })}
        {rows.length === 0 && <li className="py-6 text-center text-[13px] text-muted">Aucune opération</li>}
      </ul>
    </Sheet>
  );
}
