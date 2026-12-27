import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

const DAILY_LIMIT = 300;

export async function GET() {
  const today = new Date().toISOString().split("T")[0];
  const todayStart = `${today}T00:00:00.000Z`;

  const [campaignRes, notifRes, activeBatchRes] = await Promise.all([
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

  return NextResponse.json({
    available,
    campaigns_today,
    notifications_today,
    eligible_count,
    active_batch: activeBatchRes.data ?? null,
  });
}
