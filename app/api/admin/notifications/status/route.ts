import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { CORRECTION_CUTOFF_ISO } from "@/lib/correctionCutoff";

const DAILY_LIMIT = 300;

export async function GET() {
  const today = new Date().toISOString().split("T")[0];
  const todayStart = `${today}T00:00:00.000Z`;

  const [campaignRes, notifRes, activeBatchRes, schedulesRes, correctedRes] = await Promise.all([
    supabaseAdmin
      .from("campaign_sends")
      .select("count")
      .eq("date", today)
      .maybeSingle(),

    supabaseAdmin
      .from("notification_sends")
      .select("id", { count: "exact", head: true })
      .eq("status", "sent")
      .gte("sent_at", todayStart),

    supabaseAdmin
      .from("notification_batches")
      .select("id, sent_count, total_eligible, failed_count, status, created_at")
      .eq("status", "in_progress")
      .eq("type", "reminder")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),

    supabaseAdmin
      .from("collection_schedules")
      .select("order_number")
      .lt("created_at", CORRECTION_CUTOFF_ISO),

    supabaseAdmin
      .from("notification_sends")
      .select("order_number")
      .eq("type", "date_correction")
      .eq("status", "sent"),
  ]);

  const campaigns_today = (campaignRes.data as any)?.count ?? 0;
  const notifications_today = notifRes.count ?? 0;
  const available = Math.max(0, DAILY_LIMIT - campaigns_today - notifications_today);

  /* Eligible count: distinct emails in orders not yet reminded */
  const [ordersRes, remindedRes] = await Promise.all([
    supabaseAdmin
      .from("orders")
      .select("email")
      .not("email", "is", null)
      .neq("email", ""),

    supabaseAdmin
      .from("notification_sends")
      .select("email")
      .eq("type", "reminder")
      .eq("status", "sent"),
  ]);

  const remindedSet = new Set((remindedRes.data ?? []).map((r: any) => r.email.toLowerCase()));
  const allEmails = (ordersRes.data ?? []).map((o: any) => o.email?.toLowerCase()).filter(Boolean);
  const uniqueEligible = new Set(allEmails.filter((e: string) => !remindedSet.has(e)));
  const eligible_count = uniqueEligible.size;

  /* Pending date corrections: schedules whose order_number has not yet
     been corrected. Orders without an email can't be emailed and so are
     excluded to avoid showing a number the admin can never clear. */
  const correctedOrders = new Set(
    (correctedRes.data ?? []).map((r: any) => r.order_number).filter(Boolean)
  );
  const uncorrectedOrderNumbers = Array.from(new Set(
    (schedulesRes.data ?? [])
      .map((s: any) => s.order_number)
      .filter((n: string) => n && !correctedOrders.has(n))
  ));
  let pending_corrections = 0;
  if (uncorrectedOrderNumbers.length > 0) {
    const { data: ordersWithEmail } = await supabaseAdmin
      .from("orders")
      .select("order_number")
      .in("order_number", uncorrectedOrderNumbers)
      .not("email", "is", null)
      .neq("email", "");
    pending_corrections = ordersWithEmail?.length ?? 0;
  }

  return NextResponse.json({
    available,
    campaigns_today,
    notifications_today,
    eligible_count,
    pending_corrections,
    active_batch: activeBatchRes.data ?? null,
  });
}
