import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const DAILY_LIMITS: Record<string, number> = {
  durban: 50,
  pmb:    55,
};

export async function GET() {
  try {
    const { data, error } = await supabaseAdmin
      .from("collection_schedules")
      .select("location, collection_date");

    if (error) throw error;

    const counts: Record<string, Record<string, number>> = {};
    (data ?? []).forEach((row: { location: string; collection_date: string }) => {
      if (!counts[row.location]) counts[row.location] = {};
      counts[row.location][row.collection_date] =
        (counts[row.location][row.collection_date] ?? 0) + 1;
    });

    return NextResponse.json({ limits: DAILY_LIMITS, counts });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load availability.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
