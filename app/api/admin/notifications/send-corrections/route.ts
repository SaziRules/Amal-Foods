import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendBrevoEmail } from "@/lib/brevo";
import { buildDateCorrection, formatCollectionDate } from "@/lib/notificationTemplates";
import { pickRandomGalleryImage } from "@/lib/galleryImages";
import { CORRECTION_CUTOFF_ISO } from "@/lib/correctionCutoff";

export const maxDuration = 60;

const DAILY_LIMIT = 300;
const BATCH_SIZE = 10;
const SUBJECT_PREFIX = "Correction: your Amal Foods collection date";
const BATCH_SUBJECT = SUBJECT_PREFIX;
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

type EligibleBooking = {
  order_number: string;
  email: string;
  customer_name: string;
  location: string;
  collection_date: string;
  time_slot: string | null;
};

async function buildEligible(): Promise<EligibleBooking[]> {
  const [schedulesRes, correctedRes] = await Promise.all([
    supabaseAdmin
      .from("collection_schedules")
      .select("order_number, location, collection_date, time_slot")
      .lt("created_at", CORRECTION_CUTOFF_ISO),
    supabaseAdmin
      .from("notification_sends")
      .select("order_number")
      .eq("type", "date_correction")
      .eq("status", "sent"),
  ]);

  const schedules = (schedulesRes.data ?? []) as Array<{
    order_number: string;
    location: string;
    collection_date: string;
    time_slot: string | null;
  }>;
  const correctedOrders = new Set(
    (correctedRes.data ?? []).map((r: any) => r.order_number).filter(Boolean)
  );

  const uncorrected = schedules.filter(s => !correctedOrders.has(s.order_number));
  if (uncorrected.length === 0) return [];

  const orderNumbers = Array.from(new Set(uncorrected.map(s => s.order_number)));
  const { data: ordersData } = await supabaseAdmin
    .from("orders")
    .select("order_number, email, customer_name")
    .in("order_number", orderNumbers);

  const orderInfo = new Map<string, { email: string; customer_name: string }>();
  (ordersData ?? []).forEach((o: any) => {
    const email = (o.email ?? "").trim();
    if (!email) return;
    orderInfo.set(o.order_number, { email, customer_name: o.customer_name ?? "" });
  });

  const eligible: EligibleBooking[] = [];
  for (const s of uncorrected) {
    const info = orderInfo.get(s.order_number);
    if (!info) continue;
    eligible.push({
      order_number: s.order_number,
      email: info.email,
      customer_name: info.customer_name,
      location: s.location,
      collection_date: s.collection_date,
      time_slot: s.time_slot,
    });
  }
  return eligible;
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

  const eligibleAll = await buildEligible();
  if (eligibleAll.length === 0) {
    return NextResponse.json({ sent: 0, failed: 0, batch_id: batch_id ?? null, remaining_corrections: 0 });
  }

  const toSend = eligibleAll.slice(0, available);

  /* Create or reuse batch record */
  let activeBatchId = batch_id;
  if (!activeBatchId) {
    const { data: newBatch, error: batchErr } = await supabaseAdmin
      .from("notification_batches")
      .insert({
        type: "date_correction",
        subject: BATCH_SUBJECT,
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
          subject: `${SUBJECT_PREFIX} — ${r.order_number}`,
          htmlContent: buildDateCorrection({
            customerName: r.customer_name || "Valued Customer",
            orderNumber: r.order_number,
            location: r.location,
            collectionDate: formatCollectionDate(r.collection_date),
            timeSlot: r.time_slot || "Around 9:00am",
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
        type: "date_correction",
        email: chunk[idx].email.toLowerCase(),
        customer_name: chunk[idx].customer_name || null,
        order_number: chunk[idx].order_number,
        status,
      });
    });
  }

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

  const remainingAfter = await buildEligible();
  const remaining_corrections = remainingAfter.length;

  const newStatus = remaining_corrections === 0 ? "complete" : "in_progress";
  await supabaseAdmin
    .from("notification_batches")
    .update({ sent_count: newSentTotal, failed_count: newFailedTotal, status: newStatus })
    .eq("id", activeBatchId!);

  return NextResponse.json({ sent, failed, batch_id: activeBatchId, remaining_corrections });
}
