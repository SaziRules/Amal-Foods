import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendBrevoEmail } from "@/lib/brevo";
import { buildCollectionReminder } from "@/lib/notificationTemplates";
import { pickRandomGalleryImage } from "@/lib/galleryImages";

export const maxDuration = 60;

const DAILY_LIMIT = 300;
const BATCH_SIZE = 10;
const SUBJECT = "Your Amal Foods collection slot is ready to book";
const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.amalfoods.co.za";

async function getAvailable(today: string): Promise<number> {
  const todayStart = `${today}T00:00:00.000Z`;
  const [campaignRes, notifRes] = await Promise.all([
    supabaseAdmin.from("campaign_sends").select("count").eq("date", today).maybeSingle(),
    supabaseAdmin.from("notification_sends").select("id", { count: "exact", head: true }).eq("status", "sent").gte("sent_at", todayStart),
  ]);
  const campaigns = (campaignRes.data as any)?.count ?? 0;
  const notifications = notifRes.count ?? 0;
  return Math.max(0, DAILY_LIMIT - campaigns - notifications);
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const batch_id: string | undefined = body.batch_id ?? undefined;

  const today = new Date().toISOString().split("T")[0];
  const available = await getAvailable(today);

  if (available <= 0) {
    return NextResponse.json(
      { error: "Daily email budget reached. Try again tomorrow." },
      { status: 429 }
    );
  }

  /* Build eligible list: all distinct order emails not yet reminded */
  const [ordersRes, remindedRes] = await Promise.all([
    supabaseAdmin.from("orders").select("email, customer_name").not("email", "is", null).neq("email", ""),
    supabaseAdmin.from("notification_sends").select("email").eq("type", "reminder").eq("status", "sent"),
  ]);

  const remindedSet = new Set((remindedRes.data ?? []).map((r: any) => r.email.toLowerCase()));

  /* Deduplicate by email, keeping first occurrence */
  const seenEmails = new Set<string>();
  const eligibleAll: { email: string; customer_name: string }[] = [];
  for (const o of (ordersRes.data ?? [])) {
    const email = o.email?.trim().toLowerCase();
    if (!email || seenEmails.has(email) || remindedSet.has(email)) continue;
    seenEmails.add(email);
    eligibleAll.push({ email: o.email.trim(), customer_name: o.customer_name || "" });
  }

  if (eligibleAll.length === 0) {
    return NextResponse.json({ sent: 0, failed: 0, batch_id: batch_id ?? null, remaining_eligible: 0 });
  }

  const toSend = eligibleAll.slice(0, available);

  /* Create or reuse batch record */
  let activeBatchId = batch_id;
  if (!activeBatchId) {
    const { data: newBatch, error: batchErr } = await supabaseAdmin
      .from("notification_batches")
      .insert({
        type: "reminder",
        subject: SUBJECT,
        total_eligible: eligibleAll.length,
        sent_count: 0,
        failed_count: 0,
        status: "in_progress",
      })
      .select("id")
      .single();
    if (batchErr || !newBatch) {
      return NextResponse.json({ error: "Failed to create batch record." }, { status: 500 });
    }
    activeBatchId = newBatch.id;
  }

  /* Send in parallel batches of BATCH_SIZE */
  let sent = 0;
  let failed = 0;
  const sendRows: any[] = [];

  for (let i = 0; i < toSend.length; i += BATCH_SIZE) {
    const chunk = toSend.slice(i, i + BATCH_SIZE);
    const settled = await Promise.allSettled(
      chunk.map((r) =>
        sendBrevoEmail({
          to: r.email,
          name: r.customer_name,
          subject: SUBJECT,
          htmlContent: buildCollectionReminder({
            customerName: r.customer_name || "Valued Customer",
            baseUrl: BASE_URL,
            heroImage: pickRandomGalleryImage(BASE_URL),
          }),
        })
      )
    );
    settled.forEach((result, idx) => {
      const status = result.status === "fulfilled" ? "sent" : "failed";
      if (status === "sent") sent++; else failed++;
      sendRows.push({
        batch_id: activeBatchId,
        type: "reminder",
        email: chunk[idx].email,
        customer_name: chunk[idx].customer_name || null,
        order_number: null,
        status,
      });
    });
  }

  /* Bulk insert send records */
  if (sendRows.length > 0) {
    await supabaseAdmin.from("notification_sends").insert(sendRows);
  }

  /* Update batch counts and determine completion */
  const { data: currentBatch } = await supabaseAdmin
    .from("notification_batches")
    .select("sent_count, failed_count")
    .eq("id", activeBatchId!)
    .single();

  const newSentTotal = (currentBatch?.sent_count ?? 0) + sent;
  const newFailedTotal = (currentBatch?.failed_count ?? 0) + failed;

  /* Re-query remaining eligible after this send */
  const [freshOrdersRes, freshRemindedRes] = await Promise.all([
    supabaseAdmin.from("orders").select("email").not("email", "is", null).neq("email", ""),
    supabaseAdmin.from("notification_sends").select("email").eq("type", "reminder"),
  ]);
  const freshReminded = new Set((freshRemindedRes.data ?? []).map((r: any) => r.email.toLowerCase()));
  const freshSeen = new Set<string>();
  let remaining_eligible = 0;
  for (const o of (freshOrdersRes.data ?? [])) {
    const e = o.email?.trim().toLowerCase();
    if (!e || freshSeen.has(e) || freshReminded.has(e)) continue;
    freshSeen.add(e);
    remaining_eligible++;
  }

  const newStatus = remaining_eligible === 0 ? "complete" : "in_progress";
  await supabaseAdmin
    .from("notification_batches")
    .update({ sent_count: newSentTotal, failed_count: newFailedTotal, status: newStatus })
    .eq("id", activeBatchId!);

  return NextResponse.json({ sent, failed, batch_id: activeBatchId, remaining_eligible });
}
