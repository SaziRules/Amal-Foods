import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendBrevoEmail } from "@/lib/brevo";
import { buildOrderReady } from "@/lib/notificationTemplates";
import { pickRandomGalleryImage } from "@/lib/galleryImages";

const DAILY_LIMIT = 300;
const SUBJECT = "Your Amal Foods order is ready for collection";
const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.amalfoods.co.za";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const { order_number, email, customer_name, location } = body as {
    order_number?: string;
    email?: string;
    customer_name?: string;
    location?: string;
  };

  if (!order_number || !email || !location) {
    return NextResponse.json({ error: "Missing required fields: order_number, email, location." }, { status: 400 });
  }

  /* Deduplication check */
  const { data: existing } = await supabaseAdmin
    .from("notification_sends")
    .select("id")
    .eq("type", "ready")
    .eq("email", email.toLowerCase())
    .eq("order_number", order_number)
    .maybeSingle();

  if (existing) {
    return NextResponse.json({ error: "Notification already sent for this order.", alreadySent: true }, { status: 409 });
  }

  /* Budget check */
  const today = new Date().toISOString().split("T")[0];
  const todayStart = `${today}T00:00:00.000Z`;
  const [campaignRes, notifRes] = await Promise.all([
    supabaseAdmin.from("campaign_sends").select("count").eq("date", today).maybeSingle(),
    supabaseAdmin.from("notification_sends").select("id", { count: "exact", head: true }).eq("status", "sent").gte("sent_at", todayStart),
  ]);
  const campaigns = (campaignRes.data as any)?.count ?? 0;
  const notifications = notifRes.count ?? 0;
  const available = Math.max(0, DAILY_LIMIT - campaigns - notifications);

  if (available <= 0) {
    return NextResponse.json({ error: "Daily email budget reached. Try again tomorrow." }, { status: 429 });
  }

  /* Send email */
  try {
    await sendBrevoEmail({
      to: email,
      name: customer_name || "",
      subject: SUBJECT,
      htmlContent: buildOrderReady({
        customerName: customer_name || "Valued Customer",
        orderNumber: order_number,
        location,
        baseUrl: BASE_URL,
        heroImage: pickRandomGalleryImage(BASE_URL),
      }),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message ?? "Failed to send email." }, { status: 500 });
  }

  /* Create batch history entry first, then notification_sends record */
  const { data: newBatch } = await supabaseAdmin
    .from("notification_batches")
    .insert({
      type: "ready",
      subject: SUBJECT,
      total_eligible: 1,
      sent_count: 1,
      failed_count: 0,
      status: "complete",
    })
    .select("id")
    .single();

  await supabaseAdmin.from("notification_sends").insert({
    batch_id: newBatch?.id ?? null,
    type: "ready",
    email: email.toLowerCase(),
    customer_name: customer_name || null,
    order_number,
    status: "sent",
  });

  return NextResponse.json({ success: true });
}
