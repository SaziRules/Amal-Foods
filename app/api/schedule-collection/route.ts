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

const LOCATION_DISPLAY: Record<string, string> = {
  durban:   "Durban — 1271 Umgeni Road, Stamford Hill",
  pmb:      "Pietermaritzburg",
  tongaat:  "Tongaat",
  stanger:  "Stanger",
};

function formatDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-ZA", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
}

/* ── GET — order lookup for preview ───────────────────────────────────── */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const rawOrderNumber = url.searchParams.get("order_number");

    if (!rawOrderNumber) {
      return NextResponse.json({ error: "Missing order_number" }, { status: 400 });
    }

    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select("order_number, customer_name, branch, total, items, email")
      .ilike("order_number", rawOrderNumber.trim())
      .maybeSingle();

    if (error) throw error;

    if (!order) {
      return NextResponse.json(
        { error: "Order number not found. Please check and try again." },
        { status: 404 }
      );
    }

    const { data: existingBooking } = await supabaseAdmin
      .from("collection_schedules")
      .select("location, collection_date, time_slot")
      .eq("order_number", order.order_number)
      .maybeSingle();

    return NextResponse.json({
      order_number:  order.order_number,
      customer_name: order.customer_name,
      branch:        order.branch,
      total:         order.total,
      items_count:   Array.isArray(order.items) ? order.items.length : 0,
      email:         order.email || null,
      booked_slot:   existingBooking
        ? { location: existingBooking.location, collection_date: existingBooking.collection_date, time_slot: existingBooking.time_slot ?? null }
        : null,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to look up order.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/* ── POST — create booking + send confirmation email ─────────────────── */
export async function POST(req: Request) {
  try {
    const { order_number, location, collection_date, time_slot } = await req.json();

    if (!order_number || !location || !collection_date) {
      return NextResponse.json({ error: "Missing required fields." }, { status: 400 });
    }

    // Validate order exists (case-insensitive) — fetch name + email for confirmation
    const { data: order, error: orderErr } = await supabaseAdmin
      .from("orders")
      .select("id, order_number, customer_name, email")
      .ilike("order_number", order_number.trim())
      .maybeSingle();

    if (orderErr) throw orderErr;

    if (!order) {
      return NextResponse.json(
        { error: "Order number not found. Please check and try again." },
        { status: 404 }
      );
    }

    const canonicalOrderNumber = order.order_number;

    // Prevent double-booking the same order
    const { data: existing } = await supabaseAdmin
      .from("collection_schedules")
      .select("id")
      .eq("order_number", canonicalOrderNumber)
      .maybeSingle();

    if (existing) {
      return NextResponse.json(
        { error: "This order has already been scheduled for collection." },
        { status: 409 }
      );
    }

    // Check daily capacity
    const limit = DAILY_LIMITS[location];
    if (limit) {
      const { count, error: countErr } = await supabaseAdmin
        .from("collection_schedules")
        .select("id", { count: "exact", head: true })
        .eq("location", location)
        .eq("collection_date", collection_date);

      if (countErr) throw countErr;

      if ((count ?? 0) >= limit) {
        return NextResponse.json(
          { error: "This date is fully booked. Please choose a different date." },
          { status: 409 }
        );
      }
    }

    // Insert booking
    const { data: booking, error: insertErr } = await supabaseAdmin
      .from("collection_schedules")
      .insert([{
        order_number:    canonicalOrderNumber,
        location,
        collection_date,
        time_slot:       time_slot ?? null,
      }])
      .select()
      .single();

    if (insertErr) throw insertErr;

    // Confirmation email — awaited so we can log the outcome. The
    // notification_sends row keeps the admin budget gauge accurate.
    if (order.email) {
      const customerName    = order.customer_name || "Customer";
      const dateDisplay     = formatDate(collection_date);
      const timeDisplay     = time_slot || "Around 9:00am";
      const locationDisplay = LOCATION_DISPLAY[location] ?? location;

      const pmbNote = location === "pmb"
        ? `<p style="margin:0 0 20px;line-height:1.6;color:#555;border-left:3px solid #B80013;padding-left:12px;font-size:13px;">
            Your collection address in Pietermaritzburg will be confirmed via WhatsApp before your chosen date.
           </p>`
        : "";

      let sendStatus: "sent" | "failed" = "failed";
      try {
        const brevoRes = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: {
            "accept":        "application/json",
            "api-key":       process.env.BREVO_API_KEY!,
            "content-type":  "application/json",
          },
          body: JSON.stringify({
            sender:  { name: "Amal Foods", email: "admin@amalfoods.co.za" },
            to:      [{ email: order.email, name: customerName }],
            cc:      [{ email: "orders@amalfoods.co.za" }],
            replyTo: { email: "orders@amalfoods.co.za" },
            subject: `Collection Booking Confirmed — ${canonicalOrderNumber}`,
            htmlContent: `
<div style="font-family:Arial,Helvetica,sans-serif;background-color:#f5f5f5;padding:30px 0;color:#333;">
  <div style="max-width:600px;margin:0 auto;background:#fff;overflow:hidden;box-shadow:0 3px 15px rgba(0,0,0,0.08);">

    <div style="background-color:#111;padding:25px 30px;text-align:center;">
      <img src="https://amalfoods.co.za/images/logo-dark.png" alt="Amal Foods" style="width:160px;max-width:100%;" />
    </div>

    <div style="padding:35px 30px;color:#333;">
      <h2 style="margin:0 0 15px;color:#B80013;font-size:18px;letter-spacing:1px;">COLLECTION BOOKING CONFIRMED</h2>

      <p style="margin:0 0 15px;line-height:1.6;">
        Dear <strong>${customerName}</strong>,
      </p>

      <p style="margin:0 0 20px;line-height:1.6;">
        Your collection slot has been successfully booked. Please keep this email and present your order number when you arrive.
      </p>

      <div style="background:#fafafa;border:1px solid #eee;border-radius:8px;padding:20px 25px;margin:0 0 25px;">
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          <tr><td style="padding:7px 0;color:#888;width:140px;vertical-align:top;">Order Number</td><td style="padding:7px 0;font-weight:bold;color:#111;">${canonicalOrderNumber}</td></tr>
          <tr><td style="padding:7px 0;color:#888;vertical-align:top;">Collection Point</td><td style="padding:7px 0;color:#111;">${locationDisplay}</td></tr>
          <tr><td style="padding:7px 0;color:#888;vertical-align:top;">Date</td><td style="padding:7px 0;color:#111;">${dateDisplay}</td></tr>
          <tr><td style="padding:7px 0;color:#888;vertical-align:top;">Time Slot</td><td style="padding:7px 0;color:#111;">${timeDisplay}</td></tr>
        </table>
      </div>

      ${pmbNote}

      <h3 style="margin:0 0 10px;color:#111;font-size:15px;">What to Bring</h3>
      <p style="margin:0 0 20px;line-height:1.6;color:#555;">
        Please bring your <strong>order number</strong> and <strong>proof of payment</strong> when collecting.
        Our team will have your order ready and waiting for you.
      </p>

      <a href="https://amalfoods.co.za"
        style="display:inline-block;background-color:#B80013;color:#fff;text-decoration:none;padding:12px 25px;border-radius:30px;font-weight:bold;font-size:14px;">
        Visit Our Website
      </a>
    </div>

    <div style="background:#000;color:#ccc;font-size:12px;text-align:center;padding:25px;line-height:1.6;">
      <p style="margin:0 0 6px;">1271 Umgeni Rd, Stamford Hill, Durban, 4025</p>
      <p style="margin:0 0 6px;">031 303 7786</p>
      <p style="margin:0 0 12px;"><a href="mailto:info@amalfoods.co.za" style="color:#B80013;text-decoration:none;">info@amalfoods.co.za</a></p>
      <p style="margin:0;color:#999;">© ${new Date().getFullYear()} Amal Foods. All rights reserved.<br/>Crafted with care to make every meal a little more special.</p>
    </div>
  </div>
</div>`,
          }),
        });
        sendStatus = brevoRes.ok ? "sent" : "failed";
        if (!brevoRes.ok) {
          const errBody = await brevoRes.json().catch(() => ({}));
          console.error("Collection confirmation Brevo error:", brevoRes.status, errBody);
        }
      } catch (err) {
        console.error("Collection confirmation email failed:", err);
      }

      await supabaseAdmin.from("notification_sends").insert({
        type: "booking_confirmation",
        email: order.email.toLowerCase(),
        customer_name: order.customer_name ?? null,
        order_number: canonicalOrderNumber,
        status: sendStatus,
      });
    }

    return NextResponse.json({ booking });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to schedule collection.";
    console.error("schedule-collection failed:", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
