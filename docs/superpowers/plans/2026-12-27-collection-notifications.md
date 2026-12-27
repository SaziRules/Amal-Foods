# Collection Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add bulk "Schedule your collection" reminder emails with multi-day batching and per-order "Order ready" emails to the Collections management pages for both admin and manager dashboards.

**Architecture:** Two Supabase tables (`notification_batches`, `notification_sends`) act as the history log and deduplication anchor. Four server-side API routes (service role) enforce the shared 300/day email budget and hard deduplication before every Brevo call. A new `NotificationsPanel` component handles capacity display, batch progress, history, and the send flow. Both collections pages gain the panel below the KPI strip and a per-row Notify Ready action in the table.

**Tech Stack:** Next.js 15 App Router, Supabase service role (`lib/supabaseAdmin`), Brevo SMTP via `sendBrevoEmail` from `lib/brevo`, TypeScript, Tailwind CSS, Lucide icons.

**Spec:** Design approved in conversation 2026-12-27.

## Global Constraints

- 300/day total email budget shared across campaigns + notifications; enforced server-side before any Brevo call
- If `available <= 0`, API returns 429 without calling Brevo
- Deduplication - reminder: blocked if `(type='reminder', email)` exists in `notification_sends` (lifetime); ready: blocked if `(type='ready', email, order_number)` exists
- UI copy never mentions "Brevo" - use "Sending capacity today" or "Daily email budget"
- All API routes use `supabaseAdmin` only - never the anon client
- Sends dispatch in parallel batches of 10, identical pattern to `app/api/admin/campaigns/send/route.ts`
- `export const maxDuration = 60` on both send routes
- Both `/admin/collections` and `/dashboard/collections` must have identical notifications functionality

## Review Focus

1. **Budget overrun** - if `available = 0`, `send-reminders` must return 429 before touching Brevo; `NotificationsPanel` disables the send button when `available === 0` - enforced in Task 4 logic and Task 6 UI state.
2. **Duplicate ready email** - if `(type='ready', email, order_number)` already exists in `notification_sends`, `send-ready` returns `{ alreadySent: true }` with 409 without calling Brevo - verified in Task 5, Step 2.
3. **Empty eligible list** - if all customer emails are already in `notification_sends(type='reminder')`, `send-reminders` returns `{ sent: 0, remaining_eligible: 0 }` and must NOT insert a batch row - verified in Task 4, Step 2.
4. **Null/blank email guard** - eligible customer query must include `WHERE email IS NOT NULL AND email != ''`; orders with blank email are silently skipped - confirmed in Task 4, Step 1.
5. **Accidental double-send** - `NotificationsPanel` sets `sendingReminders = true` before the fetch and disables + shows spinner on the button; subsequent clicks during send are blocked by the disabled state - handled in Task 6 component implementation.

---

## File Map

**Create:**
- `database/migrations/003_notification_tables.sql`
- `lib/notificationTemplates.ts`
- `app/api/admin/notifications/status/route.ts`
- `app/api/admin/notifications/history/route.ts`
- `app/api/admin/notifications/send-reminders/route.ts`
- `app/api/admin/notifications/send-ready/route.ts`
- `components/dashboard/NotificationsPanel.tsx`

**Modify:**
- `app/admin/collections/page.tsx`
- `app/dashboard/collections/page.tsx`

---

### Task 1: Database migration

**Files:**
- Create: `database/migrations/003_notification_tables.sql`

**Interfaces:**
- Produces: `notification_batches` and `notification_sends` tables, available to Tasks 3-8.

- [ ] **Step 1: Write the migration SQL**

```sql
create table notification_batches (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('reminder', 'ready')),
  subject text not null,
  total_eligible int not null default 0,
  sent_count int not null default 0,
  failed_count int not null default 0,
  status text not null default 'in_progress'
    check (status in ('in_progress', 'complete')),
  created_by text,
  created_at timestamptz not null default now()
);

create table notification_sends (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid references notification_batches(id) on delete set null,
  type text not null check (type in ('reminder', 'ready')),
  email text not null,
  customer_name text,
  order_number text,
  status text not null default 'sent' check (status in ('sent', 'failed')),
  sent_at timestamptz not null default now()
);

create index notification_sends_type_email_idx
  on notification_sends(type, email);
create index notification_sends_type_email_order_idx
  on notification_sends(type, email, order_number);
create index notification_sends_sent_at_idx
  on notification_sends(sent_at);
```

- [ ] **Step 2: Run migration in Supabase**

Paste SQL into Supabase Studio > SQL Editor and execute. Verify both tables and all three indexes appear in the Table Editor.

- [ ] **Step 3: Commit**

```bash
git add database/migrations/003_notification_tables.sql
git commit -m "db: add notification_batches and notification_sends tables"
```

---

### Task 2: Email templates

**Files:**
- Create: `lib/notificationTemplates.ts`

**Interfaces:**
- Produces:
  - `buildCollectionReminder({ customerName, baseUrl }: { customerName: string; baseUrl: string }): string`
  - `buildOrderReady({ customerName, orderNumber, location, baseUrl }: { customerName: string; orderNumber: string; location: string; baseUrl: string }): string`

- [ ] **Step 1: Create `lib/notificationTemplates.ts`**

Both functions return self-contained HTML strings. Use the same dark Montserrat style as `buildPromo` in `lib/emailTemplates.ts`. Logo: `${baseUrl}/images/logo-dark.png`. Footer identical to existing templates. No hero image for either notification type.

**`buildCollectionReminder`:** Heading "Collection Slots Now Open". Body: "Hi [customerName], your Amal Foods order is ready to be collected. Book your preferred date and time using the link below." CTA button "Book Collection Slot" linking to `${baseUrl}/schedule`. Use `#B80013` for the CTA button background.

**`buildOrderReady`:** Include a location display map at top of file:
```ts
const LOCATION_DISPLAY: Record<string, string> = {
  durban: "Durban",
  pmb: "Pietermaritzburg",
  tongaat: "Tongaat",
  stanger: "Stanger",
};
```
Heading "Your Order is Ready". Body: "Hi [customerName], great news! Your Amal Foods order [orderNumber] has been packed and is ready for collection." A simple two-row info table: "Order" / `orderNumber`, "Branch" / `LOCATION_DISPLAY[location] ?? location`. CTA button "View Collection Schedule" linking to `${baseUrl}/schedule`.

- [ ] **Step 2: Verify**

Add a temporary script call in a local `.js` file, log both functions' output, confirm valid HTML. Delete the script.

- [ ] **Step 3: Commit**

```bash
git add lib/notificationTemplates.ts
git commit -m "feat: add collection reminder and order-ready email templates"
```

---

### Task 3: Status and history API routes

**Files:**
- Create: `app/api/admin/notifications/status/route.ts`
- Create: `app/api/admin/notifications/history/route.ts`

**Interfaces:**
- Consumes: `notification_batches`, `notification_sends`, `campaign_sends`, `orders` tables via `supabaseAdmin`
- Produces:
  - `GET /api/admin/notifications/status` returns:
    ```ts
    {
      available: number;
      campaigns_today: number;
      notifications_today: number;
      eligible_count: number;
      active_batch: {
        id: string; sent_count: number; total_eligible: number;
        failed_count: number; status: string; created_at: string;
      } | null;
    }
    ```
  - `GET /api/admin/notifications/history` returns:
    ```ts
    Array<{
      id: string; type: string; subject: string;
      sent_count: number; failed_count: number;
      total_eligible: number; status: string; created_at: string;
    }>
    ```

- [ ] **Step 1: Implement `status/route.ts`**

```ts
export async function GET(): Promise<NextResponse> { ... }
```

Run these four queries in parallel:

1. `campaign_sends` where `date = new Date().toISOString().split('T')[0]` → `campaigns_today` (default 0 if no row)
2. `count(*)` from `notification_sends` where `sent_at >= today_start AND status = 'sent'` using `.gte('sent_at', todayISO)` where `todayISO = new Date().toISOString().split('T')[0] + 'T00:00:00.000Z'` → `notifications_today`
3. All rows from `orders` where `email IS NOT NULL AND email != ''`, select only `email`; then filter client-side against a Set of already-notified emails from `notification_sends` where `type = 'reminder'`. Count distinct emails not in the set → `eligible_count`. (Alternatively use a Supabase RPC if the join is needed; for simplicity, fetch both sets and diff in JS.)
4. Most recent row from `notification_batches` where `status = 'in_progress' AND type = 'reminder'` ordered by `created_at desc` limit 1 → `active_batch` (null if none)

`available = Math.max(0, 300 - campaigns_today - notifications_today)`

Return JSON matching the shape above.

- [ ] **Step 2: Implement `history/route.ts`**

```ts
export async function GET(): Promise<NextResponse> { ... }
```

Single query: `notification_batches` ordered by `created_at desc`, limit 20. Return array matching the shape above.

- [ ] **Step 3: Manual verification**

Start dev server (`npm run dev`). Open `http://localhost:3000/api/admin/notifications/status` in browser. Confirm JSON with `available`, `eligible_count`, `active_batch: null`. Open `/api/admin/notifications/history`. Confirm empty array `[]`.

- [ ] **Step 4: Commit**

```bash
git add app/api/admin/notifications/status/route.ts \
        app/api/admin/notifications/history/route.ts
git commit -m "feat: add notification status and history API routes"
```

---

### Task 4: Send reminders API route

**Files:**
- Create: `app/api/admin/notifications/send-reminders/route.ts`

**Interfaces:**
- Consumes: `sendBrevoEmail` from `lib/brevo`, `buildCollectionReminder` from `lib/notificationTemplates`, `supabaseAdmin`, `notification_batches`, `notification_sends`, `campaign_sends`, `orders` tables
- Body: `{ batch_id?: string }`
- Produces:
  ```ts
  // success:
  { sent: number; failed: number; batch_id: string; remaining_eligible: number; }
  // error:
  { error: string }  // 429 if no capacity, 500 on server error
  ```

```ts
export const maxDuration = 60;
export async function POST(req: NextRequest): Promise<NextResponse> { ... }
```

Logic (in order):

1. Calculate `available` same as status route. If `<= 0` return 429 `{ error: "Daily email budget reached. Try again tomorrow." }`.

2. Build eligible list: fetch all `orders` rows where `email IS NOT NULL AND email != ''`, select `email, customer_name`. Fetch all `notification_sends` where `type = 'reminder'`, select `email`. Build a `Set<string>` of already-notified emails. Filter orders to those whose email is NOT in the set. Deduplicate by email (keep first occurrence per email). Result = `eligibleAll`.

3. If `eligibleAll.length === 0` return `{ sent: 0, failed: 0, batch_id: body.batch_id ?? null, remaining_eligible: 0 }` without inserting any rows.

4. `toSend = eligibleAll.slice(0, available)`.

5. If no `batch_id` in body, insert new `notification_batches` row: `{ type: 'reminder', subject: 'Your Amal Foods collection slot is ready to book', total_eligible: eligibleAll.length, sent_count: 0, failed_count: 0, status: 'in_progress' }`. Use returned `id` as `batch_id`. If `batch_id` provided, use it directly.

6. Send `toSend` in parallel batches of 10:
   ```ts
   const BATCH = 10;
   const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.amalfoods.co.za';
   // For each recipient r:
   sendBrevoEmail({
     to: r.email, name: r.customer_name || '',
     subject: 'Your Amal Foods collection slot is ready to book',
     htmlContent: buildCollectionReminder({ customerName: r.customer_name || 'Valued Customer', baseUrl }),
   })
   ```

7. For each settled result, build `notification_sends` insert rows with `batch_id`, `type: 'reminder'`, `email`, `customer_name`, `status: 'sent'|'failed'`. Bulk insert all at once after all batches complete.

8. Update `notification_batches`: `sent_count += sent`, `failed_count += failed`. Re-query `eligibleAll` length after the sends (re-run step 2). If `remaining = new eligibleAll length after update = 0`, set `status = 'complete'`.

9. Return `{ sent, failed, batch_id, remaining_eligible: updated eligible count }`.

- [ ] **Step 1: Implement the route following the logic above**

- [ ] **Step 2: Verify Review Focus items 1, 3, and 4**

- Budget overrun: temporarily hardcode `available = 0` at the top of the handler and confirm 429 is returned. Revert.
- Empty list: manually insert a row in `notification_sends` for every email in `orders` with `type='reminder'` in Supabase SQL editor, call the route, confirm `{ sent: 0, remaining_eligible: 0 }` and no new `notification_batches` row. Delete the test rows.
- Null email guard: confirm the eligible query filters include `IS NOT NULL` and `!= ''` checks in the code.

- [ ] **Step 3: Integration test**

POST to `/api/admin/notifications/send-reminders` with `{}` body using a REST client. Confirm one test email arrives. Confirm `notification_sends` has the row. POST again - confirm the same email is not in the next send (remaining_eligible decreased by 1).

- [ ] **Step 4: Commit**

```bash
git add app/api/admin/notifications/send-reminders/route.ts
git commit -m "feat: add send-reminders API with deduplication and daily budget enforcement"
```

---

### Task 5: Send ready API route

**Files:**
- Create: `app/api/admin/notifications/send-ready/route.ts`

**Interfaces:**
- Consumes: `sendBrevoEmail`, `buildOrderReady` from `lib/notificationTemplates`, `supabaseAdmin`, `notification_sends`, `notification_batches`
- Body: `{ order_number: string; email: string; customer_name: string; location: string }`
- Produces:
  ```ts
  { success: true }                           // 200
  { error: string; alreadySent: true }        // 409 if already sent
  { error: string }                           // 429 if no capacity, 400 if missing fields
  ```

```ts
export async function POST(req: NextRequest): Promise<NextResponse> { ... }
```

Logic:

1. Destructure and validate body. If `order_number`, `email`, or `location` is missing return 400.

2. Check deduplication: query `notification_sends` where `type = 'ready' AND email = email AND order_number = order_number`. If row found, return 409 `{ error: "Notification already sent for this order.", alreadySent: true }`.

3. Calculate `available`. If `<= 0` return 429.

4. Send: `sendBrevoEmail({ to: email, name: customer_name || '', subject: 'Your Amal Foods order is ready for collection', htmlContent: buildOrderReady({ customerName: customer_name || 'Valued Customer', orderNumber: order_number, location, baseUrl: process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.amalfoods.co.za' }) })`.

5. Insert `notification_sends` row: `{ type: 'ready', email, customer_name, order_number, status: 'sent', batch_id: batchId }`.

6. Insert `notification_batches` row for history: `{ type: 'ready', subject: 'Your Amal Foods order is ready for collection', total_eligible: 1, sent_count: 1, failed_count: 0, status: 'complete' }`. Capture `id` and use as `batch_id` when inserting the `notification_sends` row (do step 6 first, then step 5 with the returned id).

7. Return `{ success: true }`.

- [ ] **Step 1: Implement the route**

- [ ] **Step 2: Verify dedup (Review Focus #2)**

POST twice with identical `order_number + email`. Confirm second call returns 409 `{ alreadySent: true }` and that `notification_sends` has exactly one row for that combination.

- [ ] **Step 3: Commit**

```bash
git add app/api/admin/notifications/send-ready/route.ts
git commit -m "feat: add send-ready API with deduplication and budget check"
```

---

### Task 6: NotificationsPanel component

**Files:**
- Create: `components/dashboard/NotificationsPanel.tsx`

**Interfaces:**
- Consumes: `GET /api/admin/notifications/status`, `GET /api/admin/notifications/history`, `POST /api/admin/notifications/send-reminders`
- Produces: `export default function NotificationsPanel(): JSX.Element`

Internal state:
```ts
type StatusData = {
  available: number; campaigns_today: number; notifications_today: number;
  eligible_count: number;
  active_batch: { id: string; sent_count: number; total_eligible: number; failed_count: number; } | null;
};
type HistoryRow = {
  id: string; type: string; subject: string;
  sent_count: number; failed_count: number; total_eligible: number;
  status: string; created_at: string;
};

const [status, setStatus] = useState<StatusData | null>(null);
const [history, setHistory] = useState<HistoryRow[]>([]);
const [loading, setLoading] = useState(true);
const [sendingReminders, setSendingReminders] = useState(false);
const [confirmOpen, setConfirmOpen] = useState(false);
```

**`loadAll()` function:** fetches both endpoints in parallel, sets both state values, sets `loading = false`.

**`handleSendReminders(batchId?: string)`:**
1. `setSendingReminders(true)`, `setConfirmOpen(false)`
2. POST `/api/admin/notifications/send-reminders` with body `{ batch_id: batchId ?? undefined }`
3. After response, call `loadAll()` to refresh status and history
4. `setSendingReminders(false)`

**UI structure:**

Section header row: `"— Notifications —"` label styled identically to `"— Collection Schedules —"` in `components/CollectionSchedules.tsx` (11px uppercase, `var(--font-heading)`, `text-white/50`). Right side: "Send Reminders" button, same style as the Refresh button in CollectionSchedules.tsx but with a `Send` icon, disabled when `sendingReminders || (status?.available ?? 0) === 0 || (status?.eligible_count ?? 0) === 0`.

**Capacity row** (below header):
```
Sending capacity today   [░░░░████████░░░]  180 / 300 available
```
Bar: `width = ((300 - available) / 300) * 100`%. Colors: `available > 150` → `#B80013` fill; `50-150` → `#eab308`; `< 50` → `#ef4444`. Show sub-text: `${status.notifications_today} notification${s} + ${status.campaigns_today} campaign send${s} used today`.

**Active batch block** (shown only when `status?.active_batch !== null`):

```
Reminder batch in progress
[████████░░░░░░░░] 300 / 900 sent — 600 remaining
[Continue Today's Batch — 180 available]
```
"Continue" button calls `handleSendReminders(status.active_batch.id)`. Disabled when `sendingReminders || status.available === 0`.

**Confirmation modal** (`confirmOpen === true`): bottom-sheet on mobile, centered modal on desktop (same pattern as delete confirm in collections pages). Content: "Send Schedule Reminders", "Will send to `min(eligible_count, available)` customers today. `eligible_count` eligible, `available` slots remaining." Two buttons: Cancel and "Send Now" (calls `handleSendReminders()`).

**History table** (shown below, max 10 rows):
Label `"HISTORY"` (same style as section labels in campaigns page). Table columns: Type (chip: "Reminder" teal, "Ready" blue), Date (`new Date(created_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })`), Sent, Failed, Status badge (in_progress = yellow/Clock icon, complete = green/CheckCircle2 icon). Match the `StatusChip` pattern from the campaigns page.

`useEffect(() => { loadAll(); }, [])`.

- [ ] **Step 1: Implement `NotificationsPanel.tsx`**

- [ ] **Step 2: Temporarily import and render in `/admin/collections/page.tsx`**

Add `<NotificationsPanel />` just below the KPI strip. Start dev server, navigate to `/admin/collections`, confirm panel renders with capacity row, no active batch, and empty history.

- [ ] **Step 3: Verify confirmation flow**

Click "Send Reminders" - confirm modal appears with correct eligible count. Click Cancel - modal closes, no request made. Click "Send Reminders" again, then "Send Now" - confirm spinner appears on button, disappears after response, status refreshes.

- [ ] **Step 4: Commit**

```bash
git add components/dashboard/NotificationsPanel.tsx
git commit -m "feat: add NotificationsPanel with capacity gauge, batch progress, and history"
```

---

### Task 7: Wire into admin collections page

**Files:**
- Modify: `app/admin/collections/page.tsx`

**Interfaces:**
- Consumes: `NotificationsPanel` from `components/dashboard/NotificationsPanel`, `POST /api/admin/notifications/send-ready`
- New state added to page:
  ```ts
  const [orderEmailMap, setOrderEmailMap] = useState<Record<string, string>>({});
  const [orderNameMap, setOrderNameMap] = useState<Record<string, string>>({});
  const [notifiedReadySet, setNotifiedReadySet] = useState<Set<string>>(new Set());
  const [notifyingReady, setNotifyingReady] = useState<Record<string, boolean>>({});
  ```

**Changes to `loadSchedules`:**

After setting `setSchedules(scheduleData)` and building `orderStatusMap`, add two more fetches using the schedule's `order_number` list:

1. Fetch `orders` where `order_number IN (...)`, select `order_number, email, customer_name`. Build `orderEmailMap` and `orderNameMap`.
2. Fetch `notification_sends` where `type = 'ready' AND order_number IN (...)`, select `order_number`. Build `notifiedReadySet` as `new Set(data.map(r => r.order_number))`.

**New handler `handleNotifyReady(s: { order_number: string; location: string })`:**
```ts
async function handleNotifyReady(s: { order_number: string; location: string }) {
  if (notifyingReady[s.order_number]) return;
  setNotifyingReady(prev => ({ ...prev, [s.order_number]: true }));
  const res = await fetch('/api/admin/notifications/send-ready', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      order_number: s.order_number,
      email: orderEmailMap[s.order_number],
      customer_name: orderNameMap[s.order_number] || '',
      location: s.location,
    }),
  });
  const data = await res.json();
  if (res.ok || data.alreadySent) {
    setNotifiedReadySet(prev => new Set([...prev, s.order_number]));
  }
  setNotifyingReady(prev => ({ ...prev, [s.order_number]: false }));
}
```

**Action column in desktop table** - add before the Mark as Collected pill:
```tsx
{notifiedReadySet.has(s.order_number) ? (
  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-blue-500/25 bg-blue-500/[0.08] text-blue-400 text-[10px] font-medium whitespace-nowrap">
    <Mail size={10} /> Ready Sent
  </span>
) : (
  <button
    onClick={() => handleNotifyReady(s)}
    disabled={notifyingReady[s.order_number] || !orderEmailMap[s.order_number]}
    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-blue-500/25 text-blue-400/60 hover:text-blue-400 hover:border-blue-500/50 hover:bg-blue-500/[0.06] text-[10px] font-medium transition cursor-pointer whitespace-nowrap disabled:opacity-30 disabled:cursor-not-allowed"
  >
    {notifyingReady[s.order_number]
      ? <span className="w-2.5 h-2.5 border border-blue-400/50 border-t-blue-400 rounded-full animate-spin"/>
      : <Mail size={10}/>}
    {notifyingReady[s.order_number] ? 'Sending…' : 'Notify Ready'}
  </button>
)}
```

Apply the same pill pattern to mobile cards (action row at bottom of each card).

Add `Mail` to the lucide-react import line.

Add `<NotificationsPanel />` between the KPI strip and the filters row (remove the temporary import from Task 6 step 2 if still there).

- [ ] **Step 1: Add new state variables**

- [ ] **Step 2: Extend `loadSchedules` to fetch email, customerName, and notifiedReady set**

- [ ] **Step 3: Add `handleNotifyReady`**

- [ ] **Step 4: Add `<NotificationsPanel />` to JSX (import the component)**

- [ ] **Step 5: Update desktop table action column with Notify Ready pill**

- [ ] **Step 6: Update mobile card action row with Notify Ready**

- [ ] **Step 7: Add `Mail` to lucide-react imports**

- [ ] **Step 8: End-to-end verification on dev server**

Navigate to `/admin/collections`. Confirm:
- NotificationsPanel shows correct capacity
- Notify Ready appears per row; rows without an email are disabled
- Clicking Notify Ready fires the API, button shows spinner then transitions to "Ready Sent"
- Clicking again does nothing (disabled)
- NotificationsPanel history updates after a ready send

- [ ] **Step 9: Commit**

```bash
git add app/admin/collections/page.tsx
git commit -m "feat: wire notifications panel and notify-ready into admin collections page"
```

---

### Task 8: Wire into manager (dashboard) collections page

**Files:**
- Modify: `app/dashboard/collections/page.tsx`

**Interfaces:**
- Identical changes to Task 7, applied to the manager page (redirects to `/dashboard/login`, `role="manager"`).

- [ ] **Step 1: Add same state variables as Task 7**

- [ ] **Step 2: Extend `loadSchedules` identically to Task 7**

- [ ] **Step 3: Add `handleNotifyReady` identically to Task 7**

- [ ] **Step 4: Add `<NotificationsPanel />` to JSX**

- [ ] **Step 5: Update desktop table action column identically to Task 7**

- [ ] **Step 6: Update mobile card action row identically to Task 7**

- [ ] **Step 7: Add `Mail` to lucide-react imports**

- [ ] **Step 8: Verify on dev server**

Navigate to `/dashboard/collections`. Confirm identical behavior to admin page.

- [ ] **Step 9: Commit**

```bash
git add app/dashboard/collections/page.tsx
git commit -m "feat: wire notifications panel and notify-ready into manager collections page"
```
