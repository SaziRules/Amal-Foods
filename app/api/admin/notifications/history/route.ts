import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { CORRECTION_CUTOFF_ISO } from "@/lib/correctionCutoff";

type HistoryRow = {
  id: string;
  type: string;
  subject: string;
  sent_count: number;
  failed_count: number;
  total_eligible: number;
  status: string;
  created_at: string;
};

export async function GET() {
  /* Other batch types are listed as-is. The one-off date_correction
     runs are collapsed into a single synthetic row that reflects the
     true number of unique customers corrected, since the raw batches
     include retries and incomplete partial runs. */
  const [otherBatchesRes, correctionSentRes, correctionBatchesRes, schedulesRes] = await Promise.all([
    supabaseAdmin
      .from("notification_batches")
      .select("id, type, subject, sent_count, failed_count, total_eligible, status, created_at")
      .neq("type", "date_correction")
      .order("created_at", { ascending: false })
      .limit(20),

    supabaseAdmin
      .from("notification_sends")
      .select("order_number")
      .eq("type", "date_correction")
      .eq("status", "sent"),

    supabaseAdmin
      .from("notification_batches")
      .select("subject, created_at")
      .eq("type", "date_correction")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),

    supabaseAdmin
      .from("collection_schedules")
      .select("order_number")
      .lt("created_at", CORRECTION_CUTOFF_ISO),
  ]);

  const rows: HistoryRow[] = (otherBatchesRes.data ?? []) as HistoryRow[];

  const correctedOrders = new Set(
    (correctionSentRes.data ?? [])
      .map((r: any) => r.order_number)
      .filter(Boolean)
  );

  if (correctedOrders.size > 0 || correctionBatchesRes.data) {
    const totalBookings = new Set(
      (schedulesRes.data ?? [])
        .map((s: any) => s.order_number)
        .filter(Boolean)
    ).size;

    const pending = Math.max(0, totalBookings - correctedOrders.size);

    rows.push({
      id: "date_correction_summary",
      type: "date_correction",
      subject: correctionBatchesRes.data?.subject ?? "Correction: your Amal Foods collection date",
      sent_count: correctedOrders.size,
      failed_count: 0,
      total_eligible: correctedOrders.size + pending,
      status: pending === 0 ? "complete" : "in_progress",
      created_at: correctionBatchesRes.data?.created_at ?? new Date().toISOString(),
    });
  }

  rows.sort((a, b) => b.created_at.localeCompare(a.created_at));

  return NextResponse.json(rows);
}
