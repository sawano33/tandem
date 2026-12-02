-- Décocher une charge ne supprime plus une dépense saisie à la main :
-- seule la dépense créée par le « coché » lui-même est retirée.
alter table public.scheduled_transactions add column if not exists created_tx boolean not null default true;

create or replace function public.pay_charge(p_recurring uuid, p_due date, p_amount bigint default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  r public.recurring_expenses%rowtype;
  amt bigint;
  sid uuid;
  tid uuid;
  made boolean := false;
begin
  select * into r from public.recurring_expenses where id = p_recurring;
  if not found then raise exception 'Charge introuvable'; end if;
  amt := coalesce(p_amount, r.amount_cents);
  insert into public.scheduled_transactions (household_id, recurring_expense_id, due_on, amount_cents, status)
    values (r.household_id, r.id, p_due, amt, 'paid')
    on conflict (recurring_expense_id, due_on) do update
      set status = 'paid', amount_cents = excluded.amount_cents
      where public.scheduled_transactions.status = 'unpaid'
    returning id into sid;
  if sid is null then return null; end if;
  tid := public.find_manual_charge_tx(r.id, p_due, amt);
  if tid is null then
    insert into public.transactions (household_id, kind, amount_cents, label, category_id, occurred_on, assigned_to)
      values (r.household_id, 'expense', amt, r.label, r.category_id, p_due, r.assigned_to)
      returning id into tid;
    made := true;
  end if;
  update public.scheduled_transactions set transaction_id = tid, created_tx = made where id = sid;
  return tid;
end $$;

create or replace function public.unpay_charge(p_recurring uuid, p_due date)
returns void language plpgsql security invoker set search_path = '' as $$
declare tid uuid; made boolean;
begin
  select transaction_id, created_tx into tid, made from public.scheduled_transactions where recurring_expense_id = p_recurring and due_on = p_due;
  update public.scheduled_transactions set status = 'unpaid', transaction_id = null where recurring_expense_id = p_recurring and due_on = p_due;
  if tid is not null and made then delete from public.transactions where id = tid; end if;
end $$;
