-- Une saisie manuelle n'est rattachée qu'à une charge de la même personne
-- (sinon le Netflix d'Emma pouvait « payer » une charge de Guillaume au même montant).
create or replace function public.find_manual_charge_tx(p_recurring uuid, p_due date, p_amount bigint, p_exclude uuid default null)
returns uuid language sql stable security invoker set search_path = '' as $$
  select t.id
  from public.transactions t
  join public.recurring_expenses r on r.id = p_recurring
  where t.household_id = r.household_id
    and t.kind = 'expense'
    and t.assigned_to is not distinct from r.assigned_to
    and t.amount_cents = p_amount
    and date_trunc('month', t.occurred_on) = date_trunc('month', p_due)
    and (t.category_id is not distinct from r.category_id or t.label ilike r.label || '%')
    and (p_exclude is null or t.id <> p_exclude)
    and not exists (select 1 from public.scheduled_transactions s where s.transaction_id = t.id)
  order by t.occurred_on
  limit 1
$$;
