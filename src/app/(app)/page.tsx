"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight, CalendarClock, Mic } from "lucide-react";
import { openVoice } from "@/components/VoiceSheet";
import { useData } from "@/lib/store";
import { money, monthStart, relativeDue } from "@/lib/format";
import { homeSummary, shareCharges, shareModeOf, txOfMonth, usageSlices } from "@/lib/finance";
import { IconBubble } from "@/lib/icons";
import { LogoLoop } from "@/components/Logo";
import { ScopeSwitcher } from "@/components/Switchers";
import { UsageCard } from "@/components/UsageCard";
import { ChargeCheck } from "@/components/ChargeCheck";
import { BankBalanceCard } from "@/components/BankBalance";
import { Avatar, Card, SectionTitle, Page } from "@/components/ui";

/**
 * Accueil volontairement simple :
 * 1. le compte (comme à la banque, et après les charges qui restent),
 * 2. les charges fixes du mois à cocher, avec le partage entre vous,
 * 3. où va l'argent ce mois-ci.
 */
export default function HomePage() {
  const d = useData();
  const { scope } = d;
  const month = useMemo(() => monthStart(new Date()), []);
  const memberIds = d.members.map((m) => m.user_id);
  const planned = d.household?.split_settings?.incomes;

  const s = useMemo(
    () => homeSummary({ transactions: d.transactions, recurring: d.recurring_expenses, scheduled: d.scheduled_transactions, month, scope, memberIds, planned }),
    [d.transactions, d.recurring_expenses, d.scheduled_transactions, month, scope, memberIds.join(), planned], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const monthTx = useMemo(() => txOfMonth(d.transactions, month), [d.transactions, month]);

  // Charges du mois (pour la personne choisie, ou les deux)
  const paid = s.occ.filter((o) => o.status === "paid");
  const pending = s.occ.filter((o) => o.status === "pending").sort((a, b) => a.due_on.localeCompare(b.due_on));
  const paidCents = paid.reduce((a, o) => a + o.amount_cents, 0);
  const pendingCents = pending.reduce((a, o) => a + o.amount_cents, 0);
  const totalCents = paidCents + pendingCents;

  const usage = usageSlices({ monthTx, scope, categories: d.categories, income: s.income, saving: s.saving, pendingCharges: pendingCents });

  // Partage des charges : une phrase
  const share =
    memberIds.length === 2
      ? shareCharges({
          recurring: d.recurring_expenses, memberIds, mode: shareModeOf(d.household?.split_settings?.mode),
          incomes: planned, custom: d.household?.split_settings?.custom,
        })
      : null;
  const modeLabel = { equal: "50 / 50", prorata: "au salaire", custom: "au pourcentage" }[shareModeOf(d.household?.split_settings?.mode)];

  return (
    <Page>
      <header className="grid grid-cols-[48px_1fr_48px] items-center pt-2">
        <button onClick={openVoice} aria-label="Dicter une dépense" className="press flex h-11 w-11 items-center justify-center rounded-full bg-surface text-ink">
          <Mic size={20} />
        </button>
        <h1 className="flex justify-center">
          <LogoLoop size={26} wordHeight={26} withWord />
        </h1>
        <Link href="/profil" aria-label="Profil" className="justify-self-end">
          <Avatar profile={d.me} size={44} />
        </Link>
      </header>

      <ScopeSwitcher className="mt-5" />

      {/* 1. Le compte */}
      <BankBalanceCard />

      {/* 2. Les charges fixes du mois */}
      <SectionTitle href="/profil/charges" action="Gérer">Charges du mois</SectionTitle>
      <Card className="!p-5">
        {totalCents === 0 ? (
          <div className="flex items-center gap-3 text-sm text-muted">
            <CalendarClock size={20} /> Ajoutez vos charges fixes (loyer, crédit, abonnements…).
          </div>
        ) : (
          <>
            <div className="flex items-baseline justify-between">
              <p className="font-num tabular text-[26px] font-semibold text-ink">{money(totalCents)}</p>
              <p className="text-[13px] text-muted">{pending.length ? `${money(pendingCents)} à venir` : "tout est passé"}</p>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-track">
              <div className="grow-x h-full rounded-full bg-ok transition-[width] duration-700" style={{ width: `${(paidCents / totalCents) * 100}%` }} />
            </div>
            <p className="mt-1.5 text-[12.5px] text-muted">
              {paid.length} passée{paid.length > 1 ? "s" : ""} · {pending.length} à venir · cochez quand c&apos;est prélevé
            </p>

            {pending.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {pending.slice(0, 6).map((o) => {
                  const cat = d.categories.find((c) => c.id === o.recurring.category_id);
                  const who = d.members.find((m) => m.user_id === o.recurring.assigned_to)?.profile;
                  return (
                    <div key={o.recurring.id + o.due_on} className="flex items-center gap-3 rounded-2xl bg-surface-2 py-2 pl-2 pr-2.5">
                      <IconBubble name={cat?.icon ?? "repeat"} color={cat?.color ?? "#9C8FE0"} size={36} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium text-ink">{o.recurring.label}</span>
                        <span className="flex items-center gap-1.5 truncate whitespace-nowrap text-[12.5px] text-muted">
                          {scope === "all" && who && <Avatar profile={who} size={16} />}
                          {relativeDue(o.due_on)}
                          {o.recurring.auto_pay !== false ? " · auto" : ""}
                        </span>
                      </span>
                      <span className="font-num tabular text-[15px] font-semibold text-ink">{money(o.amount_cents)}</span>
                      <ChargeCheck o={o} size={28} />
                    </div>
                  );
                })}
                {pending.length > 6 && (
                  <Link href="/profil/charges" className="block pt-1 text-center text-[13px] font-medium text-muted">
                    + {pending.length - 6} autres
                  </Link>
                )}
              </div>
            )}
          </>
        )}

        {/* Le partage, en une phrase */}
        {share && share.total > 0 && (
          <Link href="/profil/repartition" className="press mt-3 flex items-center gap-3 rounded-2xl bg-surface-2 px-4 py-3">
            <span className="min-w-0 flex-1 text-[13.5px] leading-snug text-ink">
              <span className="block text-[12px] text-muted">Partage {share.missingIncomes ? "50 / 50 (salaires à indiquer)" : modeLabel}</span>
              {share.transfer && share.transfer.cents >= 100
                ? <>{d.nameOf(share.transfer.from)} verse <b className="font-num tabular">{money(share.transfer.cents)}</b> à {d.nameOf(share.transfer.to)} / mois</>
                : "Vous êtes à l'équilibre"}
            </span>
            <ArrowRight size={16} className="shrink-0 text-muted" />
          </Link>
        )}
      </Card>

      {/* 3. Où va l'argent */}
      <div className="mt-7">
        <UsageCard key={scope} usage={usage} income={s.income} estimated={s.estimated} monthTx={monthTx} pending={pending} />
      </div>
    </Page>
  );
}
