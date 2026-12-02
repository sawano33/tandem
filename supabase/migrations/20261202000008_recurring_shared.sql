-- Charges fixes « à partager » : seules celles-ci entrent dans le partage 50/50, au salaire ou en %.
alter table public.recurring_expenses add column if not exists shared boolean not null default false;
