-- Ideeënmuur voor gastlessen (eerste keer: Cruyff College, 8 december 2026).
-- Studenten sturen anoniem een idee in via /ideeen/, de klas ziet ze op /ideeen/live/.
-- Admins kunnen ongepaste ideeën verbergen.

create table if not exists public.class_ideas (
  id uuid primary key default gen_random_uuid(),
  session text not null default 'cruyff-college-2026-12-08',
  idea text not null check (char_length(btrim(idea)) between 3 and 200),
  first_name text not null default '' check (char_length(first_name) <= 30),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists class_ideas_session_created_idx on public.class_ideas(session, created_at desc);

alter table public.class_ideas enable row level security;

-- Iedereen mag een idee insturen, maar nooit verborgen of met een eigen tijdstip.
create policy "anyone submits class ideas" on public.class_ideas
for insert to anon, authenticated
with check (hidden = false and session ~ '^[a-z0-9-]{3,60}$');

-- Iedereen ziet de zichtbare ideeën (de live muur); admins zien alles.
create policy "anyone reads visible class ideas" on public.class_ideas
for select to anon
using (hidden = false);

create policy "signed in reads visible or as admin all class ideas" on public.class_ideas
for select to authenticated
using (hidden = false or private.is_admin(array['owner','admin']));

create policy "admins moderate class ideas" on public.class_ideas
for update to authenticated
using (private.is_admin(array['owner','admin']))
with check (private.is_admin(array['owner','admin']));

grant select, insert on public.class_ideas to anon, authenticated;
grant update (hidden) on public.class_ideas to authenticated;

-- Remmen tegen spam: maximaal 400 ideeën per sessie, 60 per 10 seconden, geen dubbele.
create or replace function private.class_ideas_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.idea := btrim(new.idea);
  new.first_name := btrim(new.first_name);
  new.created_at := now();
  if (select count(*) from public.class_ideas where session = new.session) >= 400 then
    raise exception 'Deze ideeënmuur is vol.';
  end if;
  if (select count(*) from public.class_ideas where created_at > now() - interval '10 seconds') >= 60 then
    raise exception 'Even te druk, probeer het zo nog eens.';
  end if;
  if exists (select 1 from public.class_ideas where session = new.session and lower(idea) = lower(new.idea)) then
    raise exception 'Dit idee staat er al.';
  end if;
  return new;
end;
$$;

drop trigger if exists class_ideas_guard on public.class_ideas;
create trigger class_ideas_guard before insert on public.class_ideas
for each row execute function private.class_ideas_guard();
