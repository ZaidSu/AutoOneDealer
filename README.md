# AutoDash

Dealership operations platform for Auto One Motors: leads, credit applications, customers, appointments
and analytics, built from the dealership's Gmail and a Supabase database.

Built with Next.js (React + TypeScript) and Tailwind. There are no `.html` files on purpose: each page is a
`page.tsx` file and Next.js turns it into HTML when the site runs.

## Where things are

```
src/
  app/                      pages and API (Next.js routes by folder)
    (public)/login/         login page ("/" sends you here or to the dashboard)
    (app)/                  signed-in pages (every page and API checks the session; signed-out visitors go to /login)
      dashboard/  inbox/  leads/  credit-applications/  customers/
      pipeline/  appointments/  analytics/  settings/  developer/
    api/                    backend endpoints (login, Google callback, Gmail, lead sync, health, ...)
    actions.ts              form actions (customer labels, appointments, team, sources)
    globals.css             site-wide styles and theme colors
    layout.tsx, fonts.ts    root HTML shell and fonts
  components/               UI pieces, one folder per page (+ layout/ for sidebar and search, ui/ for shared bits)
  lib/                      backend logic, no UI
    auth/                   sessions, encryption, roles, Google sign-in
    gmail/                  reading the dealership mailbox
    parsers/                turning lead emails (CarsForSale, ADF/XML, Cars.com, ...) into structured leads
    leads/                  saving leads to the database and background sync
    customers/              grouping leads into customers
    crm/                    customer, pipeline and analytics queries
    db/                     Supabase connection, table setup, data access
    dealership/             dealership name and settings
    utils/                  formatting, dates/time zones, states, small helpers
tests/
  unit/                     fast tests, no database (npm test)
  integration/              database tests (npm run test:db)
  fixtures/                 sample lead emails used by the tests
```

Each page folder in `src/app/(app)/` has a `page.tsx` (the page) and usually a `loading.tsx` (shown while it
loads). Its pieces live in the matching `src/components/<page>/` folder.

## Run it locally (VS Code)

1. Open this folder in VS Code (File → Open Folder) and accept the recommended extensions.
2. `npm install`
3. Fill in `.env.local` (`.env.example` explains each value). Quickest: `npx vercel env pull .env.local`,
   then set `GOOGLE_REDIRECT_URI` back to `http://localhost:3000/api/google-callback`.
4. `npm run dev` (or press F5) and open http://localhost:3000

For Gmail connect to work locally, add `http://localhost:3000/api/google-callback` under **Authorized redirect
URIs** in Google Cloud. Without `DATABASE_URL` the site still runs, minus the database features.

| Command | What it does |
| --- | --- |
| `npm run dev` | Local dev server with live reload |
| `npm test` | Unit tests |
| `npm run build` | Type check + production build (run before pushing) |
| `DATABASE_URL=postgres://... npm run test:db` | Database tests. Drops and recreates tables, so use a throwaway database |

## Deploying

Pushing to `main` deploys production on Vercel (https://auto-one-dealer.vercel.app). Environment variables live
in Vercel → Project → Settings → Environment Variables, set for **Production** (and Preview if you use branches):

- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI` = `https://auto-one-dealer.vercel.app/api/google-callback`
- `SESSION_SECRET` (32+ random characters)
- `GMAIL_ALLOWED_EMAIL`, optional `STAFF_ACCESS`
- `DATABASE_URL` (Supabase **Transaction pooler**, port 6543)
- `REQUIRE_GOOGLE_SIGNIN=true` to require Google sign-in with the staff allowlist

`/api/health` confirms a deployment is live, and the Developer page shows which settings are missing.

## Debugging slow pages

The server writes a short trail to **Vercel → Logs** (lines starting with `[autodash:...]`):

- `[autodash:db] opened page connection` / `replacing page connection (unused for 42s)`: a fresh database connection.
- `... <- slow`: any page step or database check that took over a second, with its time.
- `Follow-ups: stuck after 4000ms, retrying on a fresh connection` then `recovered on retry`: a database read got stuck and
  fixed itself. `FAILED again after retry` means it didn't, and that part of the page shows an error.

Set `AUTODASH_DEBUG=1` in Vercel (then redeploy) to log every step of every page load, including the fast ones.
`DB_DEBUG=1` also logs each database query. Turn both off again when you're done.

## AI email replies

When a lead with the customer's own email address comes in, Claude writes a reply using **AI assistant → Dealership
info** and **Train your AI**. A person checks it on **AI assistant → Email replies**, edits anything, and clicks Send;
AutoDash sends it from the dealership Gmail to the customer (never back to the listing site's no-reply address).

- Replies are written Monday to Saturday, 9 AM to 7 PM Dallas time (`aiHours` in `src/lib/dealership/index.ts`).
- **Automatic sending** switch on the Email replies page: off (default) = drafts wait for someone to click Send; on = the AI sends by itself during AI hours.
- Only replies to leads from `AI_REPLIES_START` (default 2026-09-30) on, and never to leads more than 2 days old.
- **Customers who write back:** the timer finds inbox emails from existing customers, logs "Replied by email", shows them on the Dashboard, and drafts an answer in the same Gmail thread using the whole conversation (skipped if the team already answered). Code: `src/lib/ai/followups.ts`, table `customer_replies`.
- One AI email per customer per 7 days (first replies to new leads only; follow-ups in a conversation are not limited).
- **AI summary** on each customer page: reads their leads, Gmail back-and-forth, AI emails, appointments and notes, and writes what happened plus a next step (`src/lib/ai/summary.ts`, table `customer_summaries`). Leads with no email (e.g. phone-call leads) are skipped.
- Needs `ANTHROPIC_API_KEY` in Vercel, Gmail reconnected once so it can send, and the timer below.
- Code: `src/lib/ai/replies.ts` (drafting, sending), `src/lib/ai/claude.ts` (API call), table `ai_replies`.

### The timer (cron-job.org)

`/api/cron/tick` pulls new leads and writes AI drafts. cron-job.org calls it every 5 minutes so this happens even
when nobody has AutoDash open. Set `CRON_SECRET` in Vercel to a long random string, then create a cron job for
`https://auto-one-dealer.vercel.app/api/cron/tick?key=<CRON_SECRET>` every 5 minutes.

### Visits the AI books, and holidays
- Models: `AI_MODEL` (summaries) and `AI_MODEL_SMART` (replies, texts, follow-ups, booking, rep alerts) are set in Vercel; `AI_MODEL_SMART` defaults to `AI_MODEL`. See `src/lib/ai/claude.ts`.
- The only thing that closes the dealership for the AI is a saved **Special day** (AI > Dealership info) or a weekly day off. AutoDash does not guess holidays; the Special days section lists the usual holidays coming up with no hours saved, one click to add (`src/lib/ai/holidays.ts`).
- Before booking, `checkVisit` (`src/lib/ai/calendar.ts`): a closed day or a time more than 2 hours outside opening hours is NOT booked (staff get a note on the customer); a midnight-ish time ("12" read as 12 AM) becomes the same hour in the day; a visit on an unsaved holiday gets a "check you're open" note.

### Follow-ups when a customer goes quiet (AI > Automations)
- **No double texting.** A customer who stays quiet gets **two texts in total**: the first text and ONE follow-up (about 1 day later, changeable). Then the AI leaves them alone.
  A second inquiry from the same person (another car, another site, even another phone number with the same email) is NOT texted again; it only adds a note to their page.
  The last check is in `sendText` (`kind: first | followup | reply | purchase`, rules in `src/lib/sms/double-text.ts`): a text the AI sends by itself is refused when it would be a second text in a row. Answers to a customer who wrote are never blocked.
- It stays out if the team wrote or called, or the customer asked for a person, booked a visit, bought, said no, replied STOP or unsubscribe, or the text/email failed.
- Code: `src/lib/ai/checkins.ts`, rules in `followup-plan.ts`, table `ai_followups` (`n = 0` means "leave them alone").
- **One failed text and AutoDash stops texting that number** (`src/lib/sms/block-rules.ts`). If they text first, it turns back on.

## AI texting (Twilio)

Customers text the dealership number; the text shows on their customer page (live) and on **AI assistant → Text
messages**. During AI hours the AI writes a short, friendly reply; with **Automatic texting** off (default) staff
approve it, on = it sends itself. Staff can also text from the customer page. The first text to a number adds
"Reply STOP to opt out"; STOP blocks texting until START. Texts are part of each customer's **AI summary**, which
refreshes itself after new texts (at most once every 12 hours).

- Env: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` (optional `TWILIO_MESSAGING_SERVICE_SID`, `APP_URL`).
- In Twilio, "A message comes in" -> Webhook, HTTP POST -> `https://auto-one-dealer.vercel.app/api/sms/incoming`.
- Delivery reports arrive at `/api/sms/status`. Both check Twilio's signature.
- Code: `src/lib/sms/`, table `sms_messages` and `sms_optouts`. Texts deliver only after A2P 10DLC approval.

### The AI's safety net (texts and emails)

Everything the AI writes passes two checks before a customer can see it, even with automatic sending on:
- `src/lib/ai/reply-guard.ts` keeps only the words meant for the customer (the AI writes them between `<text>` tags) and
  cuts out its own notes ("Here's the text:", "No text needed…", a note then `---`). Notes about not replying become no
  message. If anything had to be cut, the reply waits as a draft.
- `riskyPromise` in `src/lib/ai/status-rules.ts` holds replies that promise what only a person can: holds, approvals,
  "we work with all types of credit", application status, set times for the team, mechanics/off-lot, warranties, best
  price, payoffs, condition claims, a "yes" to a title question, paperwork lists. Held drafts show the reason.
- Financing talk (pre-approval, down payment, payments, credit) is handed to a sales rep: the AI says a rep will reach out (never when), doesn't answer numbers and doesn't ask them to come "finalize". A reply that doesn't hand it off is held for a person (`riskyPromise` with `financeHandoff`).
- Reactions ("Liked …") and texts with no words (pictures, shown as "(Sent a picture or file)") get no AI reply. Texts we start (first texts, check-ins) only
  go out 8 AM to 9 PM Dallas time. Numbers whose area code starts with 0 or 1 are treated as mistyped and never texted.

## Billing

**Billing** (sidebar, owner and developer only) shows this month's bill line by line (plan, one-time setup fee on the
first bill, any extra AI emails/texts from last month, sales tax on the taxable share), usage against what's
included, past bills, and documents. The owner pays by card on Stripe's own page.

- Prices, limits, tax rate, due day and documents: **Billing → Prices and settings** (developer role only).
- Billed by High Level Technologies by default (Billing → Prices and settings to change).
- Set `BILLING_START` (like `2026-10`) and bills create themselves from that month on, no developer needed.
- Bills are green (paid, on autopay, or due later), yellow (due within 7 days) or red (past due, with a warning that
  AutoDash will be locked 3 days after the due date).
- **Card autopay:** the owner ticks *Pay automatically each month* when paying; Stripe saves the card and the timer
  charges it on the due date. The restricted key needs Checkout Sessions (write), PaymentIntents (write),
  PaymentMethods (read) and Customers (write).
- Needs `STRIPE_SECRET_KEY`, and a Stripe webhook to `https://auto-one-dealer.vercel.app/api/stripe/webhook`
  (event `checkout.session.completed`) with its signing secret in `STRIPE_WEBHOOK_SECRET`.
- Tax defaults (8.25% on 80%) are placeholders to confirm with an accountant.
- **Pay by bank (GoCardless, ACH):** the owner connects the bank once ("Pay by bank"); then each bill is collected
  automatically on its due date (shows "Processing" until the bank confirms, usually a few business days). Failed
  payments go back to "Due" with the reason and a retry button. Needs `GOCARDLESS_ACCESS_TOKEN` and a GoCardless
  webhook to `/api/billing/gocardless/webhook` with its secret in `GOCARDLESS_WEBHOOK_SECRET`. Card (Stripe) stays
  available as a backup if its keys are set.

## Buy Here Pay Here (loans)

- **Start page** (`/`): owner, manager and developer see two boxes, Buy Here Pay Here and the AI Customer Management System
  (opens the Dashboard). Salespeople go straight to the Dashboard. Works the same at `staff.autoonemotorstx.com` once that
  domain is added in Vercel (then update the Google sign-in redirect, Twilio and Stripe webhook addresses, the cron-job.org
  address and any env var holding the site address).
- **Loans** are their own section with their own top bar and no AI sidebar (`src/app/(loans)/`, `LoansShell`). (`/loans`, `src/lib/bhph/`, `src/app/bhph-actions.ts`): only owner, manager and developer (`can.viewLoans`).
  List with Late / Due this week / All active / On hold / Paid off tabs; each loan has Take payment, promises, notes, Fix
  balance, Hold or close, a schedule, history, and printable receipts (`/loans/[id]/receipt/[paymentId]`).
- Money rules: cents only; "late" is worked out each time and never stored; payments cover the oldest amount owed first;
  a payment due today is not late; payments are never edited or deleted, only voided with a reason; a double press records one
  payment (`client_request_id`); the loan row is locked so two people cannot overpay; no interest or fees are added; no
  Social Security, license, card or bank numbers are stored (notes with such numbers are refused).
- Tables: `bhph_loans`, `bhph_payments`, `bhph_adjustments`, `bhph_promises`, `bhph_notes`, `bhph_events`, `bhph_staff`
  (the "Taken by" list: Zach, Steve, Abdul). Schema version 38.
- **Titles** (`/titles`): the 8 paper-title folders. Search by last 6, check out and in, move, release, full history. Adding a loan
  moves its title to folder 8. "Import titles file" reads the titles CSV (running it twice adds nothing new). Tables
  `bhph_titles`, `bhph_title_events` (schema 39).
- **Reports** (`/reports`): collected by day, how paid and who took it; how late (aging); late list; CSV downloads from
  `/api/bhph/export/{payments,loans,late,titles}` (owner/manager/developer only; text that starts with = + - @ is made safe for Excel).
- Not built yet: Square online payments, text reminders, autopay.

## Features

- **Dashboard** (`/dashboard`, the first page after sign-in; the old Home page was merged into it, `/home` redirects here;
  data from `/api/dashboard`, `src/lib/today.ts`): the numbers since last night, who to reach out to, everyone the AI
  texted or emailed since 6 PM yesterday (Dallas time) with "Needs you" for replies held for a person (click a person to
  read and answer the texts and see the emails), upcoming appointments for 7 days with the salesperson as a label, and
  every new lead overnight. Visits the AI books also text the alert phones (Dealership info).
- **Inventory → Allocations** (`/allocations`, table `allocations`, `src/lib/allocations/`): a board like the
  manager's Asana project. Columns Customers / Pending requests / In progress / Completed; each request has a
  priority, vehicle category, units, start and due dates, an assignee (salesperson) and notes. Board (drag and
  drop), List (with unit sums) and Dashboard views. "+ Create" in the top bar starts one from any page.
- **Sign-in**: Google identity only (`openid email profile`), staff allowlist with roles (owner, manager,
  salesperson, developer). Without `REQUIRE_GOOGLE_SIGNIN=true` the login screen is open: username and
  password are not checked. Sessions last 30 days.
- **Settings → Connect Gmail** (owners/managers): read-only scope, Test / Reconnect / Disconnect. Only the
  mailbox in `GMAIL_ALLOWED_EMAIL` is accepted.
- **Inbox**: read-only list, views, search, text-only reading view (email HTML is never rendered).
- **Credit Applications**: CarsForSale "New Loan App Submitted" emails parsed into applicant, phone, location,
  loan amount, down payment, application ID and a link to the full application.
- **Leads**: credit applications plus website inquiries from every lead source, newest first.
- **Westlake Financial pre-qualifications** ("Pre-Qualification" in the subject) are read as financing leads: customer, car, down payment, amount financed, monthly payment, voucher and what to bring. The AI welcomes them in as pre-qualified (never as a final approval).
- **Customers**: leads grouped into people by phone (then email), with every inquiry, application, source,
  vehicle asked about, and their email conversations with the dealership.
- **Dashboard**: today's date, today's appointments, and every lead and credit application since 6 PM the night before.
- **Data start**: pages only show customers, leads and emails from `DATA_START` (default 2026-09-30) on. Older data stays in the database. The Pipeline only shows customers active since then (new lead, text, or added by hand).
- **Add customer** (Customers and Pipeline pages): walk-ins, calls and referrals. Merges into an existing customer with the same phone/email.
- **AI assistant** (sidebar group): Dealership info and Train your AI save for real; Email replies, Text messages, Phone numbers and Automations are placeholders until AI replies are built.
- **Analytics**: lead sources, in state vs out of state, top out-of-state states, leads over time, credit
  applications; with the database, purchases by source and salesperson results.

### Saved leads

With the database connected, each lead email is read from Gmail once, parsed and saved in the `leads` table
(`src/lib/leads/`), so pages load in well under a second. While AutoDash is open, a background check runs every
few minutes (`src/components/layout/AutoSync.tsx`), plus an **Update now** button. The first run imports the last
12 months in batches. Non-lead matches (e.g. "Re:" replies) are remembered so they're never re-read.

### Database features (Supabase)

Turned on by `DATABASE_URL`. The site creates and upgrades its own tables on first use (tracked by
`schema_version`):

- **Settings → Sales team** and **Where customers heard about us** (editable lists).
- **Customer labels**: salesperson, status, financing (auto "Needs review" for loan apps), heard about us (auto
  from lead source), in/out of state (auto), notes, and booking appointments. "Returning" is added automatically
  when a purchased customer sends a new lead.
- **Appointments**: week view, filter by salesperson, double-booking warning, Showed up / No-show / Canceled,
  and a no-shows-to-call-back list.

## History

The previous version of the site is preserved in the git tag `backup-before-rebuild-2026-09-26`.

## Managing billing in Stripe (recommended)

Set `STRIPE_CUSTOMER_ID` (the `cus_...` id) next to `STRIPE_SECRET_KEY` and billing is managed in Stripe itself. The Billing page in AutoDash then shows whatever Stripe has: invoices, amounts, paid or not, the saved card. Change something in Stripe and it shows up in AutoDash within a minute (instantly if the webhook is set up).

One-time setup in Stripe:
1. Create the customer (Auto One Motors, with the owner's email).
2. Add a subscription: $379 every month.
3. Add one-time items for the first invoice: $99 connection fee and $11 phone number fee (total $489).
4. Settings > Billing > Customer portal: turn it on (lets the owner change the card).
5. Developers > Webhooks: add `invoice.*`, `customer.subscription.*`, `payment_method.*` events (same endpoint as before, `/api/stripe/webhook`).
6. Add `STRIPE_CUSTOMER_ID` in Vercel and redeploy.

Prices, discounts, refunds, credit notes, pausing or cancelling are all done in Stripe. Once a month AutoDash adds any extra AI email or text charges (past the monthly allowance) to the customer in Stripe as invoice items, so they land on the next invoice and can be edited or removed there first. Leave `STRIPE_CUSTOMER_ID` empty to keep the older built-in billing.

### Developer-only price editing (saved in Stripe)

Sign in with an account listed as `developer` in `STAFF_ACCESS`. On the Billing page you get a "Prices and billing" section where you can change the monthly price and add or remove one-time charges (or credits, with a minus sign). Each change is written to Stripe and the bill on the page updates right after. The dealership owner never sees this section or the Developer page. The page also lists every payment received, one row per month, each opening a printable receipt that shows only the business name (no street address). Payouts to your bank stay in Stripe.

The restricted Stripe key needs: Customers (read), Subscriptions (write), Invoices (write, which covers invoice items), Prices and Products (write), PaymentMethods (read), Customer portal (write), Checkout Sessions (write), PaymentIntents (write).


## Financing design (update 148)

The financing side (`src/app/(loans)`) has its own light design system, scoped to the `.fin` class in `src/components/fin/fin.css`. It does not touch the AI Customer Management pages. Pages: `/finance` (overview), `/loans` (accounts table), `/loans/[id]` (account profile), `/payments` (with the Record Payment panel), `/reports`. The landing page (`/`) is a light workspace chooser. Accounts get a number like AO-1001 (schema version 40). Charts are plain SVG, drawn only from real payments and schedules.

## Customer portal (update 151)

`pay.autoonemotorstx.com` is the customer portal. The middleware serves it from `src/app/(portal)/portal` and blocks every staff page and `/api` call on that address. Staff open an account, choose More Actions, Customer sign-in, and send the link. The customer sets a password and signs in with the phone number on the account (one sign-in per phone; it shows every account on that number). Customers only ever see balance, schedule, payments and receipts, never staff notes. Five wrong passwords lock a sign-in for 15 minutes. Turn it off per customer from the same menu.

Vercel settings: `PAY_ZELLE` (email or phone Zelle goes to) and `PAY_CASHAPP` (the $cashtag) show on the Payments tab. The logo is a stand-in until a file is added (see `components/fin/Wordmark.tsx` and `portal/icon/route.tsx`). Optional `PORTAL_HOST` overrides the address.

### Customer portal: forgot password (update 154)
On the sign-in page, "Forgot password?" asks for the phone number and texts a 6-digit code (works 10 minutes, 5 wrong tries, one code a minute, 5 an hour). The answer is the same whether or not the number has a sign-in. The code is stored only as a hash and blanked in the Texts history after sending. A new password signs out every other device (`pw_version`) and clears a lockout. Customers who never made a password use their invite link; staff can always make a new link (More Actions, Customer sign-in).

### Finance billing page (update 155)
Sidebar "Billing" (`/finance/billing`): $20.99 a month, taken on the 1st, billed by Nawra Technologies. One invoice per month is made automatically from the first bill month (`FIN_FIRST_MONTH` = 2027-01 in `lib/bhph/finbill-core.ts`, with `FIN_MONTHLY_CENTS`). Each invoice opens a printable page (Print / Save PDF). The developer account can mark a bill paid or not paid; nothing here charges a card by itself.

### Online payments with Square (update 156)
Customers pick an amount on the portal Payments page and pay on Square's own page (bank account or card; we never see the numbers). Square calls `/api/square/webhook` (signature checked), and a COMPLETED payment is recorded once as method "square" (a repeat does nothing). A payment that later FAILS or is returned (bank payments can) is voided. If money was taken but can't be posted (account paid off meanwhile, or a different amount), it shows as "needs a look" on the staff Payments page. The Pay online box only appears when `SQUARE_ACCESS_TOKEN`, `SQUARE_LOCATION_ID` and `SQUARE_WEBHOOK_SIGNATURE_KEY` are set in Vercel. Use `SQUARE_ENV=sandbox` with sandbox keys first. Subscribe the webhook to `payment.updated` at `https://staff.autoonemotorstx.com/api/square/webhook` (or set `SQUARE_WEBHOOK_URL` to exactly what you registered). No card surcharge is added.

## Financing autopay (update 157)

- Customers save a card (and an optional backup) under **Autopay** in their portal. The card box is Square's; the number never reaches our server. Needs `SQUARE_APPLICATION_ID` (public) plus the existing `SQUARE_ACCESS_TOKEN` and `SQUARE_LOCATION_ID`. Without them the Autopay screen says it is not available.
- The 5-minute timer (`/api/cron/tick`) runs `runAutopay`. From **9:00 AM Texas time**, for each account with autopay that owes money (past due plus today's payment): try the main card; if it fails, the backup (if any). Next day: main again, then backup. If everything fails, the customer gets one text and the account is flagged **Urgent** (red badge on the landing card, Urgent tab, notification bell, banner on the account). A payment of any kind clears the flag; staff can also press "I contacted them".
- Every try has its own Square idempotency key and its own row in `bhph_autopay_attempts`, so the same try never charges twice.
- Card fees are paid by the customer, capped at the lesser of $10 or 5% of the payment (Texas Finance Code 348.416). The owner can switch the fee off on the Payments page. Only the payment (not the fee) counts toward the balance.
- Staff can fix a customer's name, phone and email (More Actions, Edit customer info). Changing the phone turns off the old number's sign-in and can text the new number a link.
- Finance software bill: $22.99 a month, charged 6 months at a time: $137.94 on January 1 and July 1, starting January 1, 2027.

## Zelle / Cash App confirmations and card on file (update 159)

- Customers with an open account must save a card (Autopay) before using the home, payments and history pages, when autopay is configured.
- After paying by Zelle or Cash App the customer taps "I sent it" with the amount. Staff see it in the bell, as a blue "to confirm" tag on the Financing card, and as a box at the top of the Payments page. Confirm records a normal payment once (the amount can be fixed first); Deny records nothing. Zelle and Cash App are payment methods in Record Payment and in reports.

## Update 161: bank (ACH) autopay, view as customer, taken-by names
- **Bank autopay.** On the autopay page the customer picks Card or Bank account. The bank is linked in Square's own window (Plaid). We keep only Square ids and a charge token, never an account number. Bank payments have no fee for the customer, start as pending and finish in 2 to 3 business days (Square webhook `payment.updated` records them). A returned bank payment is voided and the account is flagged URGENT with a text to the customer. Turning autopay off disables the bank account at Square. Set `AUTOPAY_BANK=off` in Vercel to hide the bank choice.
- **View as customer.** A "View as customer" button on each loan opens that customer's portal, read only, for 30 minutes (banner with Exit). Pay, save-card and password buttons do nothing in a preview.
- **Taken by** now lists the sales team (reps) from the main AutoDash.

## Update 162: Autotrader lead reminders are read again
Autotrader's "Shopper Lead Reminder" emails put a tracking link under "Email:" and the real address below it, so the shopper's email was missed and the reminder was thrown away. The address is now found below the link. The lead import also looks for reminders by name, and re-reads the last 10 days of reminders once.

## Update 163: the database upgrade clears what is blocking it
When an upgrade needs a table that another session is holding (the "financing can't read the database" error, code 55P03), the app now ends sessions stuck in a transaction or running over 20 seconds, then tries again (4 tries).

## Update 164: card payments show the payment, the fee and the total on separate lines
