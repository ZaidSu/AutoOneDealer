// Creates the tables. Safe to run more than once (Developer page → Set up database).
import { db, markReady, SCHEMA_VERSION, withTimeout } from "./index";
import { LEADS_TABLE_SQL } from "./leads-sql";

export const DEFAULT_SOURCES = [
  "Cars.com", "CarsForSale", "CarGurus", "CarZing", "Carfax", "Edmunds", "Autotrader", "Facebook", "OfferUp", "Hammer",
  "Google", "NCU (myncu.com)", "Auto Link / Credit Union of Texas", "Word of mouth", "Drive-by", "Repeat customer", "Other",
];
export const DEFAULT_REPS = ["Zach", "Steve", "Abdul"];

/** Columns added after the first setup. Safe to run repeatedly; runs automatically when the site starts. */
export const UPGRADE_SQL = `
alter table appointments add column if not exists email text;
alter table appointments add column if not exists followed_up boolean not null default false;
alter table customers add column if not exists follow_up_at date;
alter table customers add column if not exists contacted_at timestamptz;
-- v4: ready-made customer rows, kept up to date as leads are saved
alter table customers add column if not exists phone text;
alter table customers add column if not exists email text;
alter table customers add column if not exists location text;
alter table customers add column if not exists state_code text;
alter table customers add column if not exists auto_scope text;
alter table customers add column if not exists vehicles text[] not null default '{}';
alter table customers add column if not exists providers text[] not null default '{}';
alter table customers add column if not exists first_seen timestamptz;
alter table customers add column if not exists last_seen timestamptz;
alter table customers add column if not exists lead_count integer not null default 0;
alter table customers add column if not exists app_count integer not null default 0;
alter table customers add column if not exists last_inquiry_at timestamptz;
alter table customers add column if not exists last_app_at timestamptz;
alter table customers add column if not exists first_provider text;
alter table customers add column if not exists last_provider text;
alter table customers add column if not exists last_vehicle text;
alter table customers add column if not exists loan_amount numeric;
alter table customers add column if not exists search text not null default '';
create index if not exists customers_last_seen on customers (last_seen desc nulls last);
create index if not exists customers_phone on customers (phone);
create index if not exists customers_email on customers (email);
-- v11: after-purchase follow-up texts
alter table customers add column if not exists purchased_vehicle text;
alter table customers add column if not exists purchase_followup_at timestamptz;
alter table customers add column if not exists purchase_followup_off boolean not null default false;
alter table customers add column if not exists email_optout boolean not null default false;
-- v22: AI switched off for one customer, and new-lead texts already handled
alter table customers add column if not exists ai_paused boolean not null default false;
alter table leads add column if not exists sms_handled boolean not null default false;
-- v23: when the AI last alerted the dealership phone that this customer wants a sales rep
alter table customers add column if not exists rep_requested_at timestamptz;
-- v13: inventory copied from the dealership website, with what sold
create table if not exists inventory (
  id text primary key,
  finance_id text,
  url text,
  year integer,
  make text,
  model text,
  slug text,
  title text,
  price integer,
  mileage integer,
  status text not null default 'available',
  missed integer not null default 0,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  sold_at timestamptz,
  sold_price integer,
  sold_by text,
  sold_note text,
  updated_at timestamptz not null default now()
);
create index if not exists inventory_status on inventory (status, last_seen desc);
create index if not exists inventory_sold_at on inventory (sold_at desc) where status = 'sold';
alter table inventory enable row level security;
-- v14: To do list: what was marked done or snoozed
create table if not exists todo_state (
  key text primary key,
  state text not null,
  until timestamptz,
  by text,
  updated_at timestamptz not null default now()
);
alter table todo_state enable row level security;
-- v15: proof that people agreed to receive texts (the public sign-up form)
create table if not exists sms_consents (
  id bigserial primary key,
  phone text not null,
  name text,
  vehicle text,
  source text not null default 'text-updates page',
  consent_text text not null,
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists sms_consents_phone on sms_consents (phone, created_at desc);
create index if not exists sms_consents_ip on sms_consents (ip, created_at desc);
alter table sms_consents enable row level security;
-- v16: cars that were already Sold on the website when AutoDash first saw them have no known sale date (it used to stamp the day they were first seen)
update inventory set sold_at = null, sold_note = 'Shown as Sold on the website (date unknown)'
  where status = 'sold' and sold_by is null and sold_note = 'Marked sold on the website' and sold_price is null and sold_at <= first_seen + interval '2 minutes';
-- v17: cars the website already showed as Sold when AutoDash first saw them (no known sale) are hidden, not counted as sales
update inventory set status = 'ignored' where status = 'sold' and sold_at is null and sold_by is null;
-- v18: customer reviews (read from Google's review emails, or added by hand)
create table if not exists reviews (
  id text primary key,
  source text not null default 'Google',
  reviewer text,
  rating integer,
  body text,
  link text,
  reviewed_at timestamptz not null,
  status text not null default 'active',
  gmail_id text,
  added_by text,
  created_at timestamptz not null default now()
);
create index if not exists reviews_when on reviews (reviewed_at desc);
create index if not exists reviews_gmail on reviews (gmail_id);
alter table reviews enable row level security;
-- v19: a review Google removed was counted because its removal email was read before the review itself. Repair it and re-read the emails.
update reviews set status = 'removed' where source = 'Google' and rating = 1 and lower(reviewer) like 'craig%' and reviewed_at < timestamptz '2026-07-09 00:00:00+00';
delete from app_settings where key in ('reviews_last_sync', 'reviews_removed_seen');
-- v20: speeds up the To do list's customer replies
create index if not exists customers_status_seen on customers (status, last_seen desc);
create index if not exists customers_follow_up on customers (follow_up_at) where follow_up_at is not null;
create index if not exists leads_kind_received on leads (kind, received_at desc) where not ignored;
create table if not exists activities (
  id bigserial primary key,
  customer_key text not null,
  kind text not null,
  body text not null default '',
  staff text,
  created_at timestamptz not null default now()
);
create index if not exists activities_customer on activities (customer_key, created_at desc);
alter table activities enable row level security;
-- v5: AI email replies. One row per lead: the AI's draft, then what was sent (or why not).
create table if not exists ai_replies (
  id bigserial primary key,
  lead_id text not null unique,
  customer_key text,
  customer_name text,
  to_email text not null,
  vehicle text,
  provider text,
  customer_message text not null default '',
  subject text not null,
  body text not null,
  status text not null default 'draft',
  error text,
  lead_received_at timestamptz,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  sent_by text,
  gmail_id text
);
create index if not exists ai_replies_status on ai_replies (status, created_at desc);
alter table ai_replies enable row level security;
-- v6: monthly bills for AutoDash itself. Amounts are in cents; items is the itemized breakdown.
create table if not exists billing_invoices (
  id bigserial primary key,
  period text not null unique,
  number text not null,
  items jsonb not null,
  subtotal integer not null,
  tax integer not null,
  total integer not null,
  status text not null default 'open',
  due_date date not null,
  stripe_session_id text,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
alter table billing_invoices enable row level security;
-- v7: the AI's summary of everything that happened with a customer (emails, AI replies, texts, notes).
create table if not exists customer_summaries (
  customer_key text primary key,
  summary text not null,
  next_step text,
  sources text,
  updated_at timestamptz not null default now()
);
alter table customer_summaries enable row level security;
-- v8: text messages (both directions, plus AI drafts waiting for approval) and people who replied STOP.
create table if not exists sms_messages (
  id bigserial primary key,
  customer_key text,
  phone text not null,
  direction text not null,
  body text not null,
  status text not null,
  ai boolean not null default false,
  sent_by text,
  error text,
  twilio_sid text unique,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists sms_messages_phone on sms_messages (phone, created_at);
create index if not exists sms_messages_customer on sms_messages (customer_key, created_at);
create index if not exists sms_messages_status on sms_messages (status, created_at desc);
alter table sms_messages enable row level security;
create table if not exists sms_optouts (
  phone text primary key,
  opted_out_at timestamptz not null default now()
);
alter table sms_optouts enable row level security;
-- v9: bank payments through GoCardless (ACH). A bill being collected is 'processing' until the bank confirms it.
alter table billing_invoices add column if not exists gc_payment_id text;
alter table billing_invoices add column if not exists payment_method text;
alter table billing_invoices add column if not exists payment_note text;
alter table billing_invoices add column if not exists gc_attempts integer not null default 0;
create unique index if not exists billing_invoices_gc_payment on billing_invoices (gc_payment_id) where gc_payment_id is not null;
-- v10: customers replying by email. Replies are saved, and AI answers go back in the same Gmail thread.
alter table ai_replies add column if not exists kind text not null default 'lead';
alter table ai_replies add column if not exists thread_id text;
alter table ai_replies add column if not exists in_reply_to text;
alter table ai_replies add column if not exists references_header text;
create table if not exists customer_replies (
  gmail_id text primary key,
  thread_id text,
  customer_key text,
  from_email text not null,
  from_name text,
  subject text not null default '',
  body text not null default '',
  message_id text,
  references_header text,
  received_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists customer_replies_received on customer_replies (received_at desc);
create index if not exists customer_replies_customer on customer_replies (customer_key, received_at desc);
alter table customer_replies enable row level security;
create table if not exists email_seen (gmail_id text primary key, seen_at timestamptz not null default now());
alter table email_seen enable row level security;
-- v21: each car's photo, VIN and photos from its own page on the website
alter table inventory add column if not exists image_url text;
alter table inventory add column if not exists vin text;
alter table inventory add column if not exists images jsonb not null default '[]'::jsonb;
alter table inventory add column if not exists details_at timestamptz;
-- v24: who bought a sold car
alter table inventory add column if not exists sold_customer_key text;
alter table inventory add column if not exists sold_customer_name text;
-- v25: a deposit is on this car (it is spoken for but not sold yet)
alter table inventory add column if not exists deposit_at timestamptz;
alter table inventory add column if not exists deposit_by text;
-- v29: a sale can have a co-buyer; they are their own customer (so the AI follows up with both) tied to the main buyer
alter table customers add column if not exists co_buyer_of text;
-- v33: the customer pipeline (New, Urgent follow-up, Follow up, Interested, Purchased, Dead deal) with a reason for every move
create table if not exists pipeline (
  customer_key text primary key,
  stage text not null default 'new',
  reason text,
  dead_reason text,
  entered_at timestamptz not null default now(),
  stage_at timestamptz not null default now(),
  last_followed_at timestamptz,
  last_followed_by text,
  follow_ups integer not null default 0,
  moved_by text,
  added_by text,
  updated_at timestamptz not null default now()
);
create index if not exists pipeline_stage on pipeline (stage, stage_at);
alter table pipeline enable row level security;
create table if not exists pipeline_events (
  id bigserial primary key,
  customer_key text not null,
  kind text not null,
  from_stage text,
  to_stage text,
  reason text,
  by_name text,
  at timestamptz not null default now()
);
create index if not exists pipeline_events_at on pipeline_events (at desc);
create index if not exists pipeline_events_customer on pipeline_events (customer_key, at);
alter table pipeline_events enable row level security;
create index if not exists customers_first_seen on customers (first_seen);
-- v34: the Customer Board has no Interested column anymore (those customers go to Follow up); it has Appointment instead
update pipeline set stage = 'follow_up' where stage = 'interested';
update pipeline_events set to_stage = 'follow_up' where to_stage = 'interested';
update pipeline_events set from_stage = 'follow_up' where from_stage = 'interested';
-- v35: no New column on the Customer Board: new customers start in Follow up
update pipeline set stage = 'follow_up' where stage = 'new';
update pipeline_events set to_stage = 'follow_up' where to_stage = 'new';
update pipeline_events set from_stage = 'follow_up' where from_stage = 'new';
-- v36: the AI's follow-ups with a customer who went quiet (at most two ever; n = 0 means "leave them alone"),
-- and which incoming texts the AI has already looked at (so texts that arrive outside AI hours still get answered)
create table if not exists ai_followups (
  customer_key text not null,
  n integer not null,
  channel text,
  note text,
  at timestamptz not null default now(),
  primary key (customer_key, n)
);
alter table ai_followups enable row level security;
alter table sms_messages add column if not exists ai_checked boolean not null default false;
-- v37: indexes for the queries behind the Dashboard and the AI (the "since last night" lists filter on coalesce(sent_at, created_at), which no
-- index covered, so each page load read whole tables and sometimes hit the database's time limit)
create index if not exists sms_messages_when on sms_messages ((coalesce(sent_at, created_at)));
create index if not exists ai_replies_when on ai_replies ((coalesce(sent_at, created_at)));
create index if not exists ai_replies_customer on ai_replies (customer_key, created_at desc);
create index if not exists ai_replies_email on ai_replies (to_email, created_at desc);
create index if not exists leads_received on leads (received_at desc);
create index if not exists sms_messages_sent on sms_messages (sent_at desc) where sent_at is not null;
create index if not exists ai_replies_sent on ai_replies (sent_at desc) where sent_at is not null;

-- v32: Deals board (working, pending, done, dead) with each deal's lender funding, read from Westlake's funding emails
create table if not exists deals (
  id bigserial primary key,
  customer_name text not null,
  customer_key text,
  phone text,
  vehicle text,
  vin text,
  stage text not null default 'working',
  funding text not null default 'none',
  lender text,
  app_number text,
  amount_financed numeric(12,2),
  net_check numeric(12,2),
  hold_reason text,
  funded_at timestamptz,
  funding_email_at timestamptz,
  rep_id integer references reps(id) on delete set null,
  notes text not null default '',
  position double precision not null default 1000,
  stage_at timestamptz not null default now(),
  from_email boolean not null default false,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists deals_lender_app on deals (lower(lender), app_number) where app_number is not null and lender is not null;
create index if not exists deals_stage on deals (stage, position);
create index if not exists deals_vin on deals (vin) where vin is not null;
alter table deals enable row level security;
create table if not exists deal_emails (
  message_id text primary key,
  deal_id bigint,
  kind text,
  received_at timestamptz,
  created_at timestamptz not null default now()
);
alter table deal_emails enable row level security;
-- v31: each car's own CARFAX report link, read from the website's "Show me the CARFAX" badge
alter table inventory add column if not exists carfax_url text;
-- v30: Edmunds CarCode leads are counted as Edmunds (one source, not two)
update leads set provider = 'Edmunds' where provider = 'Edmunds CarCode';
update customers set first_provider = 'Edmunds' where first_provider = 'Edmunds CarCode';
update customers set heard_from = 'Edmunds' where heard_from = 'Edmunds CarCode';
update customers set providers = array_replace(providers, 'Edmunds CarCode', 'Edmunds') where 'Edmunds CarCode' = any(providers);
delete from sources where name = 'Edmunds CarCode';
-- v30: allocation requests (Inventory -> Allocations): cars the team needs to get, move, or sort out
create table if not exists allocations (
  id bigserial primary key,
  title text not null,
  section text not null default 'customers',
  priority text not null default 'medium',
  category text,
  units integer,
  start_date date,
  due_date date,
  assignee_id integer references reps(id) on delete set null,
  customer_key text,
  notes text,
  position double precision not null default 0,
  done_at timestamptz,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists allocations_section on allocations (section, position);
alter table allocations enable row level security;
-- v28: AutoDash keeps no car photos (the list is model, price, mileage, VIN and date), so clear any saved before
update inventory set image_url = null, images = '[]'::jsonb where image_url is not null or images <> '[]'::jsonb;
-- v27: when a car was deleted (deleted cars are cleared 48 hours later) and the one-VIN-one-car cleanup
alter table inventory add column if not exists deleted_at timestamptz;
update inventory set deleted_at = now() where status = 'deleted' and deleted_at is null;
-- v26: registration stickers (photo, who, where it is in the process)
create table if not exists registrations (
  id bigserial primary key,
  customer_key text,
  name text,
  phone text,
  vehicle text,
  stage text not null default 'waiting',
  copy text not null default 'needed',
  deferred boolean not null default false,
  note text not null default '',
  purchased_at timestamptz,
  reminders integer not null default 0,
  reminder_at timestamptz,
  photo bytea,
  thumb bytea,
  photo_type text,
  history jsonb not null default '[]'::jsonb,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists registrations_stage on registrations (stage, created_at desc);
create index if not exists registrations_customer on registrations (customer_key);
alter table registrations enable row level security;

-- Buy Here Pay Here: cars Auto One financed itself. Money is whole cents. A payment is never edited or deleted, only voided.
create table if not exists bhph_loans (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  phone text,
  email text,
  vehicle text not null,
  vin text,
  vin_ending text,
  stock_number text,
  contract_date date,
  starting_cents bigint not null check (starting_cents > 0),
  balance_as_of date not null,
  payment_cents bigint not null check (payment_cents > 0),
  frequency text not null check (frequency in ('weekly','biweekly','semimonthly','monthly')),
  semimonthly_days smallint[],
  first_due date not null,
  behind_at_start_cents bigint not null default 0 check (behind_at_start_cents >= 0),
  behind_since date,
  official_system text not null default 'paper',
  official_account text,
  status text not null default 'active' check (status in ('active','on_hold','paid_off','repossessed','closed')),
  status_note text,
  created_by text,
  created_at timestamptz not null default now(),
  check (behind_at_start_cents = 0 or behind_since is not null),
  check (frequency <> 'semimonthly' or coalesce(array_length(semimonthly_days, 1), 0) = 2)
);
create index if not exists bhph_loans_status on bhph_loans (status);
create table if not exists bhph_payments (
  id uuid primary key default gen_random_uuid(),
  receipt_no bigint generated always as identity (start with 1001) unique,
  loan_id uuid not null references bhph_loans(id),
  amount_cents bigint not null check (amount_cents > 0),
  paid_on date not null,
  method text not null check (method in ('cash','check','card','transfer','other')),
  reference text,
  taken_by text not null,
  note text,
  client_request_id uuid not null unique,
  recorded_by text,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by text,
  void_reason text,
  check (method not in ('check','card','transfer') or reference is not null)
);
create index if not exists bhph_payments_loan on bhph_payments (loan_id);
create table if not exists bhph_adjustments (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references bhph_loans(id),
  amount_cents bigint not null check (amount_cents <> 0),
  reason text not null,
  recorded_by text,
  created_at timestamptz not null default now()
);
create index if not exists bhph_adjustments_loan on bhph_adjustments (loan_id);
create table if not exists bhph_promises (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references bhph_loans(id),
  amount_cents bigint not null check (amount_cents > 0),
  promised_for date not null,
  note text,
  recorded_by text,
  created_at timestamptz not null default now()
);
create index if not exists bhph_promises_loan on bhph_promises (loan_id);
create table if not exists bhph_notes (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references bhph_loans(id),
  body text not null,
  recorded_by text,
  created_at timestamptz not null default now()
);
create index if not exists bhph_notes_loan on bhph_notes (loan_id);
-- A history of every change on a loan (added, payment, void, adjustment, hold, ...).
create table if not exists bhph_events (
  id bigint generated always as identity primary key,
  loan_id uuid not null references bhph_loans(id),
  kind text not null,
  detail text,
  actor text,
  created_at timestamptz not null default now()
);
create index if not exists bhph_events_loan on bhph_events (loan_id, created_at desc);
create table if not exists bhph_staff (
  name text primary key,
  active boolean not null default true
);
insert into bhph_staff (name) values ('Zach'), ('Steve'), ('Abdul') on conflict (name) do nothing;
alter table bhph_loans enable row level security;
alter table bhph_payments enable row level security;
alter table bhph_adjustments enable row level security;
alter table bhph_promises enable row level security;
alter table bhph_notes enable row level security;
alter table bhph_events enable row level security;
alter table bhph_staff enable row level security;
-- v39: paper titles (8 folders, check out / in) and their history
create table if not exists bhph_titles (
  id uuid primary key default gen_random_uuid(),
  vin text,
  vin_ending text not null,
  year integer,
  make text,
  model text,
  state text,
  brand text,
  stock_number text,
  folder smallint not null check (folder between 1 and 8),
  note text,
  owner_on_title text,
  lienholder text,
  checked_out_to text,
  checked_out_at timestamptz,
  checked_out_reason text,
  released_on date,
  released_to text,
  created_at timestamptz not null default now()
);
create unique index if not exists bhph_titles_vin on bhph_titles (vin) where vin is not null;
create index if not exists bhph_titles_ending on bhph_titles (vin_ending);
create table if not exists bhph_title_events (
  id bigint generated always as identity primary key,
  title_id uuid not null references bhph_titles(id),
  event text not null check (event in ('added','moved','checked_out','checked_in','released','edited')),
  detail text,
  actor text,
  created_at timestamptz not null default now()
);
create index if not exists bhph_title_events_title on bhph_title_events (title_id, created_at desc);
alter table bhph_titles enable row level security;
alter table bhph_title_events enable row level security;
-- v40: a readable account number on every financing account
alter table bhph_loans add column if not exists account_no bigint generated by default as identity;
create unique index if not exists bhph_loans_account_no on bhph_loans (account_no);
-- v41: customer portal sign-ins (one per phone number; the customer sees every financing account with that phone)
create table if not exists bhph_portal_users (
  phone text primary key,
  password_hash text,
  invite_hash text,
  invite_expires timestamptz,
  failed_logins integer not null default 0,
  locked_until timestamptz,
  last_login timestamptz,
  created_by text,
  created_at timestamptz not null default now()
);
create index if not exists bhph_portal_invite on bhph_portal_users (invite_hash);
alter table bhph_portal_users enable row level security;
-- v42: forgot password by text code (code stored only as a hash; limits on tries and on how often a code can be sent), and a version that signs old devices out when the password changes
alter table bhph_portal_users add column if not exists reset_hash text;
alter table bhph_portal_users add column if not exists reset_expires timestamptz;
alter table bhph_portal_users add column if not exists reset_attempts integer not null default 0;
alter table bhph_portal_users add column if not exists reset_sent_at timestamptz;
alter table bhph_portal_users add column if not exists reset_window_start timestamptz;
alter table bhph_portal_users add column if not exists reset_sends integer not null default 0;
alter table bhph_portal_users add column if not exists pw_version integer not null default 0;
-- v43: the monthly bill for the Auto One Finance software (one row per month)
create table if not exists fin_invoices (
  period text primary key,
  number text not null,
  cents integer not null,
  status text not null default 'due',
  paid_at timestamptz,
  method text,
  note text,
  created_at timestamptz not null default now()
);
alter table fin_invoices enable row level security;
-- v44: online payments through Square (a customer pays on Square's page; Square tells us when it went through)
alter table bhph_payments drop constraint if exists bhph_payments_method_check;
alter table bhph_payments add constraint bhph_payments_method_check check (method in ('cash','check','card','transfer','other','square'));
create table if not exists bhph_online_payments (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references bhph_loans(id),
  amount_cents bigint not null check (amount_cents > 0),
  status text not null default 'created',
  square_order_id text,
  square_payment_id text,
  link_url text,
  payment_id uuid,
  note text,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bhph_online_order on bhph_online_payments (square_order_id);
create index if not exists bhph_online_loan on bhph_online_payments (loan_id);
alter table bhph_online_payments enable row level security;
-- v45: autopay (cards saved on Square, charged at 9am on the due date), the urgent-contact flag, and the card fee on online payments
alter table bhph_loans add column if not exists urgent_at timestamptz;
alter table bhph_loans add column if not exists urgent_reason text;
alter table bhph_online_payments add column if not exists fee_cents bigint not null default 0;
create table if not exists bhph_autopay (
  loan_id uuid primary key references bhph_loans(id),
  square_customer_id text not null,
  main_card_id text not null,
  main_label text not null,
  backup_card_id text,
  backup_label text,
  enabled boolean not null default true,
  consent_at timestamptz not null,
  consent_text text not null,
  consent_phone text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table bhph_autopay enable row level security;
create table if not exists bhph_autopay_attempts (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references bhph_loans(id),
  due_on date not null,
  day_no integer not null,
  slot text not null,
  amount_cents bigint not null,
  fee_cents bigint not null default 0,
  status text not null default 'trying',
  square_payment_id text,
  payment_id uuid,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (loan_id, due_on, day_no, slot)
);
create index if not exists bhph_autopay_attempts_pay on bhph_autopay_attempts (square_payment_id);
alter table bhph_autopay_attempts enable row level security;
-- v46: "I sent it": a customer says they paid by Zelle or Cash App; staff confirm or deny. Zelle and Cash App become payment methods.
alter table bhph_payments drop constraint if exists bhph_payments_method_check;
alter table bhph_payments add constraint bhph_payments_method_check check (method in ('cash','check','card','transfer','other','square','zelle','cashapp'));
create table if not exists bhph_payment_claims (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references bhph_loans(id),
  amount_cents bigint not null check (amount_cents > 0),
  method text not null check (method in ('zelle','cashapp')),
  status text not null default 'pending' check (status in ('pending','confirmed','denied')),
  created_by text,
  decided_by text,
  decided_at timestamptz,
  decided_note text,
  payment_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists bhph_payment_claims_status on bhph_payment_claims (status, created_at);
alter table bhph_payment_claims enable row level security;
-- v47: autopay can use a bank account (ACH) as well as a card. kind is 'card' or 'bank'; auth is the bank's reusable Square charge token (not an account number).
alter table bhph_autopay add column if not exists main_kind text not null default 'card';
alter table bhph_autopay add column if not exists main_auth text;
alter table bhph_autopay add column if not exists backup_kind text not null default 'card';
alter table bhph_autopay add column if not exists backup_auth text;
`;

export async function setupDatabase(): Promise<void> {
  const sql = db();
  if (!sql) throw new Error("DATABASE_URL is not set");
  // A server that was frozen mid-transaction can leave a session holding table locks forever
  // ("idle in transaction"). End any that have been stuck for over a minute so the upgrade can run.
  await sql`
    select pg_terminate_backend(pid, 1000) from pg_stat_activity
    where datname = current_database() and pid <> pg_backend_pid()
      and state in ('idle in transaction', 'idle in transaction (aborted)')
      and now() - state_change > interval '60 seconds'`.catch(() => undefined);
  // And ask Postgres to end such sessions by itself from now on (may not be permitted; harmless if not).
  await sql`alter database postgres set idle_in_transaction_session_timeout = '60s'`.catch(() => undefined);
  for (let attempt = 1; ; attempt++) {
    try {
await withTimeout(sql.begin(async (tx) => {
        // Two servers starting at once take turns instead of colliding.
        // Never hang a page waiting on another server's setup: give up after 8 seconds and try again next request.
        await tx`set local lock_timeout = '2s'`;
        await tx`select pg_advisory_xact_lock(724001)`;
        await tx`
          create table if not exists reps (
            id serial primary key,
            name text not null,
            active boolean not null default true,
            created_at timestamptz not null default now()
          )`;
        await tx`
          create table if not exists sources (
            id serial primary key,
            name text not null unique,
            active boolean not null default true,
            created_at timestamptz not null default now()
          )`;
        // One row per customer, keyed like the Customers page (phone, else email). Only what staff set by hand.
        await tx`
          create table if not exists customers (
            key text primary key,
            name text,
            rep_id integer references reps(id) on delete set null,
            status text not null default 'new',
            financing text,
            heard_from text,
            state_scope text,
            notes text not null default '',
            purchased_at timestamptz,
            updated_at timestamptz not null default now()
          )`;
        await tx`
          create table if not exists appointments (
            id serial primary key,
            customer_key text,
            customer_name text not null,
            phone text,
            vehicle text,
            rep_id integer references reps(id) on delete set null,
            starts_at timestamptz not null,
            duration_min integer not null default 60,
            status text not null default 'scheduled',
            notes text not null default '',
            created_at timestamptz not null default now(),
            updated_at timestamptz not null default now()
          )`;
        await tx`create index if not exists appointments_starts_at on appointments (starts_at)`;
        await tx`create index if not exists appointments_customer on appointments (customer_key)`;
        // Small key/value settings, e.g. the encrypted Gmail connection shared by every device.
        await tx`
          create table if not exists app_settings (
            key text primary key,
            value text not null,
            updated_at timestamptz not null default now()
          )`;
    
        await tx.unsafe(LEADS_TABLE_SQL);
        await tx.unsafe(UPGRADE_SQL);
    
        // Keep tables private: Supabase's public data API can't read them; AutoDash's own connection (the owner) still can.
        for (const table of ["reps", "sources", "customers", "appointments", "app_settings"]) {
          await tx.unsafe(`alter table ${table} enable row level security`);
        }
    
        for (const name of DEFAULT_SOURCES) await tx`insert into sources (name) values (${name}) on conflict (name) do nothing`;
        const [{ count }] = await tx`select count(*)::int as count from reps`;
        if (count === 0) for (const name of DEFAULT_REPS) await tx`insert into reps (name) values (${name})`;
        await tx`insert into app_settings (key, value) values ('schema_version', ${SCHEMA_VERSION})
          on conflict (key) do update set value = excluded.value, updated_at = now()`;
      }), 25000);
      break;
    } catch (error) {
      // 55P03 = a table was briefly locked by other work; wait a moment and try again (3 tries).
      if ((error as { code?: string })?.code !== "55P03" || attempt >= 4) throw error;
      // Something is holding a table the upgrade needs: a session stuck in a transaction, or a query running far too long
      // (an older server instance that was frozen). End those from this app's own login and try again.
      await sql`
        select pg_terminate_backend(pid, 1000) from pg_stat_activity
        where datname = current_database() and pid <> pg_backend_pid() and usename = current_user
          and (state like 'idle in transaction%' or (state = 'active' and now() - xact_start > interval '20 seconds'))`.catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
    }
  }
  markReady();
}
