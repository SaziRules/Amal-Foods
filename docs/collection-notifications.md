# Collection Notifications

Built 27 December 2026. Covers the full email notification system for the Ramadan 2027 collection workflow: bulk schedule reminders to all customers, per-order "ready for collection" notifications, the admin/manager UI panel, and the schedule page booked-slot display.

---

## Overview

Two notification types:

| Type | Trigger | Audience | Dedup rule |
|---|---|---|---|
| **Reminder** | Manual bulk send from admin/manager panel | Every customer with an order who hasn't been reminded yet | Once per email address, lifetime |
| **Order Ready** | Per-row button on the collections table | The customer for that specific order | Once per email + order number, lifetime |

Both share the same **300 emails/day** budget with campaigns. The budget is computed live: `300 − campaigns_today − notifications_today`.

---

## Database

Migration file: `database/migrations/003_notification_tables.sql`

```sql
create table notification_batches (
  id            uuid primary key default gen_random_uuid(),
  type          text not null check (type in ('reminder', 'ready')),
  subject       text not null,
  total_eligible int not null default 0,
  sent_count    int not null default 0,
  failed_count  int not null default 0,
  status        text not null default 'in_progress'
                  check (status in ('in_progress', 'complete')),
  created_by    text,
  created_at    timestamptz not null default now()
);

create table notification_sends (
  id            uuid primary key default gen_random_uuid(),
  batch_id      uuid references notification_batches(id) on delete set null,
  type          text not null check (type in ('reminder', 'ready')),
  email         text not null,
  customer_name text,
  order_number  text,
  status        text not null default 'sent' check (status in ('sent', 'failed')),
  sent_at       timestamptz not null default now()
);

create index notification_sends_type_email_idx        on notification_sends(type, email);
create index notification_sends_type_email_order_idx  on notification_sends(type, email, order_number);
create index notification_sends_sent_at_idx           on notification_sends(sent_at);
```

**`notification_batches`** — one row per send operation. Reminder sends that span multiple days share the same batch (`id` is passed back as `batch_id` on subsequent calls). Ready notifications each create their own completed batch row (for history display).

**`notification_sends`** — one row per individual email attempt. `status` is `sent` or `failed`. The dedup logic only excludes `status = 'sent'` rows so failed sends can be retried.

---

## API Routes

All routes live under `app/api/admin/notifications/`. They use `supabaseAdmin` (service role) and are consistent with the existing campaigns API pattern — no auth middleware, called only from behind the Supabase session on admin/manager pages.

### `GET /api/admin/notifications/status`

Returns the current budget and eligibility snapshot.

```ts
// Response shape
{
  available: number,          // remaining sends today
  campaigns_today: number,    // campaign emails sent today
  notifications_today: number,// notification emails sent today
  eligible_count: number,     // customers not yet reminded (distinct emails)
  active_batch: {             // null if no in-progress reminder batch
    id: string,
    sent_count: number,
    total_eligible: number,
    failed_count: number,
    status: string,
    created_at: string,
  } | null,
}
```

Eligible count is computed in JS by set-differencing all order emails against `notification_sends(type='reminder', status='sent')`.

### `GET /api/admin/notifications/history`

Returns the last 20 `notification_batches` rows ordered by `created_at desc`. Used to populate the history table in the panel.

### `POST /api/admin/notifications/send-reminders`

Bulk sends the schedule reminder email to all eligible customers, up to today's available capacity.

```ts
// Request body
{ batch_id?: string }   // omit on first call; pass on subsequent days to continue the same batch

// Response
{
  sent: number,
  failed: number,
  batch_id: string,       // persist this and pass it on the next day's call
  remaining_eligible: number,  // 0 means batch is complete
}
```

**Flow:**
1. Compute `available` — 429 if zero.
2. Build eligible list: all distinct order emails not in `notification_sends(type='reminder', status='sent')`.
3. If no eligible: return early with `sent: 0` (no batch created).
4. Create a new `notification_batches` row OR reuse the provided `batch_id`.
5. Send in parallel chunks of 10 via `Promise.allSettled`.
6. Bulk-insert all `notification_sends` rows.
7. Re-query remaining eligible; mark batch `complete` if 0.

Each customer gets a different random gallery hero image. `export const maxDuration = 60` is set to allow up to 300 sends per call within Vercel's timeout.

### `POST /api/admin/notifications/send-ready`

Sends the "order ready for collection" email for a single order.

```ts
// Request body
{
  order_number: string,
  email: string,
  customer_name?: string,
  location: string,   // 'durban' | 'pmb' | 'tongaat' | 'stanger'
}

// Responses
200: { success: true }
400: { error: "Missing required fields: order_number, email, location." }
409: { error: "...", alreadySent: true }   // dedup hit
429: { error: "Daily email budget reached." }
500: { error: string }
```

**Dedup check:** queries `notification_sends` where `type='ready' AND email=lower(email) AND order_number=order_number`. The `alreadySent: true` flag lets the frontend update the UI without showing an error.

---

## Email Templates

**File:** `lib/notificationTemplates.ts`

Both templates share the same dark editorial style (Montserrat, `#0a0a0a` background) used across the brand.

```ts
buildCollectionReminder({
  customerName: string,
  baseUrl: string,
  heroImage?: string,   // defaults to P64A3074.JPG via /_next/image
}): string

buildOrderReady({
  customerName: string,
  orderNumber: string,
  location: string,
  baseUrl: string,
  heroImage?: string,   // defaults to P64A3148.JPG via /_next/image
}): string
```

**Template structure:**
1. Header — logo on `#0f0f0f`
2. Label strip — `#B80013` (Reminder) or `#166534` (Order Ready)
3. Hero image — 280px tall, `object-fit: cover`
4. Content — headline, body copy, CTA button → `/schedule`
5. Footer — location line

**Order Ready** additionally shows an order detail table (order number + branch name) above the CTA.

Location display names (`lib/notificationTemplates.ts`):
```ts
{ durban: "Durban", pmb: "Pietermaritzburg", tongaat: "Tongaat", stanger: "Stanger" }
```

---

## Gallery Hero Images

**File:** `lib/galleryImages.ts`

91 images from `/public/images/gallery/`. Raw camera files average 5.9 MB (max 19.7 MB). All hero image URLs are routed through Next.js Image Optimization:

```ts
export function pickRandomGalleryImage(baseUrl: string): string {
  const idx = Math.floor(Math.random() * GALLERY_IMAGES.length);
  const path = encodeURIComponent(`/images/gallery/${GALLERY_IMAGES[idx]}`);
  return `${baseUrl}/_next/image?url=${path}&w=640&q=75`;
}
```

This produces ~50–120 KB JPEG images (email clients don't send `Accept: image/avif` so Next.js falls back to JPEG). The `next.config.ts` cache TTL is 1 year — each of the 91 images is processed once then served from cache.

**Important:** `NEXT_PUBLIC_SITE_URL` must be the production URL (`https://www.amalfoods.co.za`) for hero images to load in email clients. If it's `http://localhost:3000`, images will appear broken.

---

## Notifications Panel

**File:** `components/dashboard/NotificationsPanel.tsx`

Self-contained `"use client"` component. Included in both admin (`app/admin/collections/page.tsx`) and manager (`app/dashboard/collections/page.tsx`) pages, below the KPI strip.

### Sections

**Sending capacity gauge**
- Bar fills as today's budget is used: `(300 - available) / 300`
- Colour: red `#B80013` when plenty of capacity, amber when low, bright red when critical (< 50 remaining)
- Sub-line shows the breakdown: "X notifications + Y campaign sends used today · Z customers eligible"

**Active batch block** (visible only when a reminder batch is `in_progress`)
- Yellow progress bar: `sent_count / total_eligible`
- Shows remaining count and today's available slots
- "Continue Batch" button passes the existing `batch_id` to the route

**Send Reminders button**
- Disabled when no capacity or no eligible customers
- Opens a confirmation modal showing exact email count and multi-day warning if eligible > available
- On confirm: POSTs to `send-reminders`, disables itself, refreshes status after completion
- Shows a dismissable green result banner: "Sent to N customers · X failed · Y remaining"

**Email Preview modal**
- "Preview" button in the panel header
- Full-screen overlay with fake email chrome (From, Subject)
- Tab toggle: Reminder / Order Ready
- Device toggle: Desktop (620px) / Mobile (400px)
- Iframe rendered live from the template functions — picks a fresh random gallery image on each open/tab switch
- Same HTML that gets sent to customers

**History table**
- Last 10 `notification_batches` rows
- Type chip (teal = Reminder, blue = Ready), date, sent count, failed count, status badge

---

## Collections Pages — Notify Ready Button

**Files:** `app/admin/collections/page.tsx`, `app/dashboard/collections/page.tsx`

Both pages were updated identically.

**On load**, `loadSchedules` now also fetches:
- `email` and `customer_name` from `orders` for each visible order (stored in `orderEmailMap` / `orderNameMap`)
- All `notification_sends(type='ready')` for the order numbers currently in view (stored in `notifiedReadySet: Set<string>`)

This means the "Ready Sent" state persists correctly when navigating back to the page within the same session.

**Per-row action** (desktop table + mobile cards), before the "Mark as Collected" button:

- **Not yet notified:** "Notify Ready" button (blue outline). Calls `handleNotifyReady(schedule)` which POSTs to `send-ready`. On `res.ok` or `data.alreadySent`, adds the order number to `notifiedReadySet`.
- **Already notified or `alreadySent`:** "Ready Sent" pill (blue filled, no click).
- **No email on order:** button is disabled.
- **Sending in progress:** spinner + "Sending…" label.

---

## Schedule Page — Booked Slot Display

**Files:** `app/schedule/page.tsx`, `app/api/schedule-collection/route.ts`

When a customer enters their order number on `/schedule`, the `GET /api/schedule-collection` route now also queries `collection_schedules` for an existing booking.

If a booking exists, the response includes:
```ts
booked_slot: {
  location: string,         // e.g. 'durban'
  collection_date: string,  // e.g. '2027-01-15'
  time_slot: string | null, // null for PMB
} | null
```

The schedule page shows a branded red-tinted "Slot Already Booked" card below the green "Order Found" card, with the location name, formatted date, and time slot. The Continue button changes to "Slot Already Booked" and is disabled — the customer cannot create a duplicate booking.

---

## Budget Management

The 300/day limit is shared between campaigns and notifications. It is computed on every API call — there is no stored counter that needs resetting. The calculation:

```ts
const campaigns_today    = campaign_sends.count WHERE date = today
const notifications_today = notification_sends.count WHERE status='sent' AND sent_at >= today_midnight_UTC
const available = Math.max(0, 300 - campaigns_today - notifications_today)
```

The `campaign_sends` table stores one row per date with a running count. `notification_sends` are counted by `sent_at` timestamp each time.

---

## Sending a Multi-Day Reminder Batch

If you have more eligible customers than the daily budget, the batch continues automatically over subsequent days:

1. **Day 1:** Click "Send Reminders" → confirm. The panel sends up to 300. If `remaining_eligible > 0`, the batch shows as "In Progress".
2. **Day 2:** The panel shows the "Continue Batch" button. Click it. The route re-queries eligible (dedup table auto-excludes already-sent), sends another up to 300.
3. Repeat until `remaining_eligible === 0` and the batch status flips to "Complete".

The `batch_id` is stored client-side in the panel (passed back from the API) and in the `notification_batches` table. If you close the browser between days, the active batch is re-discovered from `notification_batches(status='in_progress', type='reminder')` on panel mount.

---

## Files Touched

| File | Purpose |
|---|---|
| `database/migrations/003_notification_tables.sql` | Creates `notification_batches` and `notification_sends` tables + indexes |
| `lib/notificationTemplates.ts` | `buildCollectionReminder` and `buildOrderReady` email HTML functions |
| `lib/galleryImages.ts` | 91-image gallery array + `pickRandomGalleryImage(baseUrl)` |
| `app/api/admin/notifications/status/route.ts` | GET — budget snapshot + eligible count + active batch |
| `app/api/admin/notifications/history/route.ts` | GET — last 20 batches |
| `app/api/admin/notifications/send-reminders/route.ts` | POST — bulk reminder send |
| `app/api/admin/notifications/send-ready/route.ts` | POST — per-order ready notification |
| `components/dashboard/NotificationsPanel.tsx` | Admin/manager notifications UI panel + preview modal |
| `app/admin/collections/page.tsx` | Added NotificationsPanel + per-row Notify Ready button |
| `app/dashboard/collections/page.tsx` | Same as admin collections page |
| `app/api/schedule-collection/route.ts` | GET now returns `booked_slot` from `collection_schedules` |
| `app/schedule/page.tsx` | Shows booked slot card and disables booking if already scheduled |
