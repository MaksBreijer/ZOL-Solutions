-- De teller mocht maar tot 3 lopen, waardoor het bijwerken na de vierde mail stil mislukte
-- en die mail elke dag opnieuw werd verstuurd.
alter table public.customers drop constraint if exists customers_purchase_reminder_count_check;
alter table public.customers add constraint customers_purchase_reminder_count_check check (purchase_reminder_count >= 0);

-- Teller en laatste verzenddatum herstellen uit het maillog, zodat de volgende mail pas over een maand gaat.
update public.customers c
set purchase_reminder_count = m.step, purchase_reminder_last_sent_at = m.last_sent, purchase_reminder_attempt_at = null
from (
  select customer_id, max((regexp_match(dedupe_key, '-([0-9]+)$'))[1]::integer) as step, max(sent_at) as last_sent
  from public.email_messages
  where kind = 'welcome_reminder' and status = 'sent' and customer_id is not null and dedupe_key ~ '-[0-9]+$'
  group by customer_id
) m
where m.customer_id = c.id and m.step >= 4;
