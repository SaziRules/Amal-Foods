"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search, Loader2, CheckCircle, Check, MapPin, Clock,
  CalendarDays, AlertTriangle, ArrowLeft, Pencil,
} from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import DashboardShell from "@/components/dashboard/DashboardShell";

/* ─────────── types ─────────── */

type LocationId = "durban" | "pmb" | "tongaat" | "stanger";

interface OrderPreview {
  order_number:  string;
  customer_name: string;
  branch:        string;
  total:         number;
  items_count:   number;
  email:         string | null;
  booked_slot: {
    location:        string;
    collection_date: string;
    time_slot:       string | null;
  } | null;
}

interface Availability {
  limits: Record<string, number>;
  counts: Record<string, Record<string, number>>;
}

interface LocationConfig {
  id:       LocationId;
  name:     string;
  address:  string;
}

/* ─────────── config ─────────── */

const LOCATIONS: LocationConfig[] = [
  { id: "durban",  name: "Durban",         address: "1271 Umgeni Road, Stamford Hill" },
  { id: "pmb",     name: "Pietermaritzburg", address: "Address confirmed via WhatsApp" },
  { id: "tongaat", name: "Tongaat",        address: "To be confirmed" },
  { id: "stanger", name: "Stanger",        address: "To be confirmed" },
];

/* Full date range manager can book into (Jan 1 – Feb 28 2027) */
function getAllDates(): Date[] {
  const dates: Date[] = [];
  const start = new Date(2027, 0, 1);
  const end   = new Date(2027, 1, 28);
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    dates.push(new Date(d));
  }
  return dates;
}

function getTimeSlots(location: LocationId, date: Date): string[] {
  if (location === "durban") {
    return date.getDay() === 6
      ? ["9:00am - 12:00pm", "12:00pm - 1:30pm"]
      : ["9:00am - 12:00pm", "12:00pm - 2:00pm", "2:00pm - 4:15pm"];
  }
  if (location === "pmb") return ["Around 9:00am"];
  return [];
}

function toLocalDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatLongDate(d: Date): string {
  return d.toLocaleDateString("en-ZA", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
}

/* ─────────── screen ─────────── */

type Role = "manager" | "admin";

interface BookCollectionScreenProps {
  role: Role;
}

const ROLE_CONFIG: Record<Role, {
  loginPath:       string;
  collectionsPath: string;
  branchRequired:  boolean;
}> = {
  manager: { loginPath: "/dashboard/login", collectionsPath: "/dashboard/collections", branchRequired: true  },
  admin:   { loginPath: "/admin/login",     collectionsPath: "/admin/collections",     branchRequired: false },
};

export default function BookCollectionScreen({ role }: BookCollectionScreenProps) {
  const router = useRouter();
  const cfg = ROLE_CONFIG[role];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [user, setUser] = useState<any>(null);
  const [branch, setBranch] = useState<string | null>(null);

  const [orderNumber, setOrderNumber]   = useState("");
  const [orderPreview, setOrderPreview] = useState<OrderPreview | null>(null);
  const [verifying, setVerifying]       = useState(false);
  const [lookupError, setLookupError]   = useState<string | null>(null);

  const [location, setLocation]         = useState<LocationId | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);

  const [availability, setAvailability] = useState<Availability | null>(null);
  const [submitting, setSubmitting]     = useState(false);
  const [submitError, setSubmitError]   = useState<string | null>(null);
  const [submitted, setSubmitted]       = useState<null | {
    orderNumber: string;
    location:    LocationId;
    date:        Date;
    slot:        string | null;
  }>(null);

  /* ── auth + (optional) branch ── */
  useEffect(() => {
    (async () => {
      const { data: { user: u } } = await supabase.auth.getUser();
      if (!u) { router.replace(cfg.loginPath); return; }
      setUser(u);

      if (!cfg.branchRequired) {
        setBranch("");
        return;
      }

      const { data: manager } = await supabase
        .from("managers")
        .select("branch")
        .eq("email", u.email)
        .single();
      setBranch(manager?.branch?.trim() || "—");
    })();
  }, [router, cfg.loginPath, cfg.branchRequired]);

  /* ── availability counts ── */
  async function refreshAvailability() {
    try {
      const res = await fetch("/api/collection-availability");
      if (res.ok) {
        const data = await res.json();
        if (data?.limits) setAvailability(data);
      }
    } catch {}
  }
  useEffect(() => { refreshAvailability(); }, []);

  /* ── lookup order ── */
  async function verifyOrder() {
    const raw = orderNumber.trim();
    if (!raw) return;
    setVerifying(true);
    setLookupError(null);
    try {
      const res = await fetch(`/api/schedule-collection?order_number=${encodeURIComponent(raw)}`);
      const data = await res.json();
      if (!res.ok) {
        setLookupError(data.error || "Order not found.");
        setOrderPreview(null);
        return;
      }
      setOrderPreview(data);
      if (data.booked_slot) {
        setLocation(data.booked_slot.location as LocationId);
      }
    } catch {
      setLookupError("Network error. Try again.");
    } finally {
      setVerifying(false);
    }
  }

  function resetOrder() {
    setOrderPreview(null);
    setLookupError(null);
    setLocation(null);
    setSelectedDate(null);
    setSelectedSlot(null);
    setSubmitError(null);
  }

  /* ── submit ── */
  async function submitBooking() {
    if (!orderPreview || !location || !selectedDate) return;
    const needsSlot = location === "durban";
    if (needsSlot && !selectedSlot) return;

    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/schedule-collection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_number:    orderPreview.order_number,
          location,
          collection_date: toLocalDateString(selectedDate),
          time_slot:       selectedSlot ?? null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || "Failed to book slot.");
        return;
      }
      setSubmitted({
        orderNumber: orderPreview.order_number,
        location,
        date:        selectedDate,
        slot:        selectedSlot,
      });
      refreshAvailability();
    } catch {
      setSubmitError("Network error. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  /* ── derived ── */
  const dates = useMemo(() => getAllDates(), []);
  const slots = useMemo(
    () => (location && selectedDate ? getTimeSlots(location, selectedDate) : []),
    [location, selectedDate]
  );
  const limits = availability?.limits ?? {};
  const counts = availability?.counts ?? {};

  function dateCount(loc: LocationId | null, d: Date) {
    if (!loc) return 0;
    return counts[loc]?.[toLocalDateString(d)] ?? 0;
  }
  function dateLimit(loc: LocationId | null) {
    if (!loc) return null;
    return limits[loc] ?? null;
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    router.push(cfg.loginPath);
  }

  if (!user || branch === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0a] text-white text-sm tracking-widest uppercase">
        Loading…
      </div>
    );
  }

  const canSubmit = !!(orderPreview && !orderPreview.booked_slot && location && selectedDate && (location !== "durban" || selectedSlot));

  /* ── success state ── */
  if (submitted) {
    const locName = LOCATIONS.find((l) => l.id === submitted.location)?.name ?? submitted.location;
    return (
      <DashboardShell
        role={role}
        userEmail={user.email || ""}
        pageTitle={branch ? `Book Collection · ${branch}` : "Book Collection"}
        onLogout={handleLogout}
        onRefresh={() => window.location.reload()}
      >
        <div className="max-w-2xl mx-auto py-10">
          <div className="bg-[#111111] border border-white/[0.07] rounded-[12px] p-8 text-center">
            <div className="flex justify-center mb-5">
              <CheckCircle size={44} className="text-green-500" />
            </div>
            <p
              className="text-[22px] font-bold text-white tracking-[0.06em] uppercase mb-1"
              style={{ fontFamily: "var(--font-heading)" }}
            >
              Slot Booked
            </p>
            <p className="text-[13px] text-white/40 mb-8">Collection booking confirmed on behalf of the customer.</p>

            <div className="space-y-3 text-left">
              {[
                ["Order",     submitted.orderNumber],
                ["Location",  locName],
                ["Date",      formatLongDate(submitted.date)],
                ...(submitted.slot ? [["Time Slot", submitted.slot]] : []),
              ].map(([label, value]) => (
                <div key={label as string} className="flex justify-between items-center border-b border-white/[0.07] pb-3">
                  <span className="text-[11px] text-white/25 uppercase tracking-[0.1em]" style={{ fontFamily: "var(--font-heading)" }}>
                    {label}
                  </span>
                  <span className="text-[13px] text-white">{value}</span>
                </div>
              ))}
            </div>

            <div className="flex gap-3 mt-8">
              <button
                onClick={() => {
                  setSubmitted(null);
                  setOrderNumber("");
                  resetOrder();
                }}
                className="flex-1 h-[48px] text-[11px] tracking-[0.1em] uppercase border border-white/15 text-white/70 hover:text-white hover:border-white/30 rounded-[8px] transition cursor-pointer"
                style={{ fontFamily: "var(--font-heading)" }}
              >
                Book Another
              </button>
              <button
                onClick={() => router.push(cfg.collectionsPath)}
                className="flex-1 h-[48px] text-[11px] tracking-[0.1em] uppercase bg-[#B80013] text-white hover:bg-[#a30011] rounded-[8px] transition cursor-pointer"
                style={{ fontFamily: "var(--font-heading)" }}
              >
                View Collections
              </button>
            </div>
          </div>
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      role={role}
      userEmail={user.email || ""}
      pageTitle={branch ? `Book Collection · ${branch}` : "Book Collection"}
      onLogout={handleLogout}
      onRefresh={refreshAvailability}
      topBarActions={
        <button
          onClick={() => router.push(cfg.collectionsPath)}
          className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-[12px] border border-white/10 rounded-[8px] text-white/60 hover:text-white hover:border-white/20 transition cursor-pointer"
        >
          <ArrowLeft size={13} />
          <span className="hidden sm:inline">Back to Collections</span>
        </button>
      }
    >
      <div className="max-w-5xl mx-auto space-y-6">

        {/* ── Step 1: Order lookup ── */}
        <section className="bg-[#111111] border border-white/[0.07] rounded-[12px] overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="w-6 h-6 rounded-full bg-[#B80013]/15 text-[#B80013] text-[11px] font-bold flex items-center justify-center" style={{ fontFamily: "var(--font-heading)" }}>1</span>
              <span className="text-[12px] tracking-[0.1em] uppercase text-white" style={{ fontFamily: "var(--font-heading)" }}>Order</span>
            </div>
            {orderPreview && (
              <button
                onClick={resetOrder}
                className="flex items-center gap-1.5 text-[11px] text-white/40 hover:text-white transition cursor-pointer"
              >
                <Pencil size={11} /> Change
              </button>
            )}
          </div>

          <div className="p-5">
            {!orderPreview ? (
              <>
                <label className="block text-[10px] uppercase tracking-[0.2em] text-white/40 mb-2" style={{ fontFamily: "var(--font-heading)" }}>
                  Enter Order Number
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
                    <input
                      type="text"
                      autoFocus
                      value={orderNumber}
                      onChange={(e) => { setOrderNumber(e.target.value); setLookupError(null); }}
                      onKeyDown={(e) => { if (e.key === "Enter") verifyOrder(); }}
                      placeholder="e.g. AF-26-00123"
                      className="w-full bg-[#0a0a0a] border border-white/[0.08] rounded-[8px] pl-9 pr-3 py-2.5 text-[13px] text-white placeholder-white/25 focus:outline-none focus:border-[#B80013]/60 uppercase tracking-wide"
                    />
                  </div>
                  <button
                    onClick={verifyOrder}
                    disabled={verifying || !orderNumber.trim()}
                    className="h-[42px] px-5 bg-[#B80013] text-white text-[11px] tracking-[0.1em] uppercase font-medium rounded-[8px] disabled:opacity-30 disabled:cursor-not-allowed hover:bg-[#a30011] transition cursor-pointer flex items-center justify-center gap-2"
                    style={{ fontFamily: "var(--font-heading)" }}
                  >
                    {verifying ? <Loader2 size={13} className="animate-spin" /> : null}
                    Verify
                  </button>
                </div>
                {lookupError && (
                  <p className="mt-3 flex items-center gap-2 text-[12px] text-red-400">
                    <AlertTriangle size={12} /> {lookupError}
                  </p>
                )}
              </>
            ) : (
              <OrderPreviewCard order={orderPreview} />
            )}
          </div>
        </section>

        {/* ── Step 2: Location ── */}
        {orderPreview && !orderPreview.booked_slot && (
          <section className="bg-[#111111] border border-white/[0.07] rounded-[12px] overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.07] flex items-center gap-3">
              <span className="w-6 h-6 rounded-full bg-[#B80013]/15 text-[#B80013] text-[11px] font-bold flex items-center justify-center" style={{ fontFamily: "var(--font-heading)" }}>2</span>
              <span className="text-[12px] tracking-[0.1em] uppercase text-white" style={{ fontFamily: "var(--font-heading)" }}>Location</span>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {LOCATIONS.map((loc) => {
                const active = location === loc.id;
                return (
                  <button
                    key={loc.id}
                    onClick={() => { setLocation(loc.id); setSelectedDate(null); setSelectedSlot(null); }}
                    className={`relative text-left p-4 rounded-[8px] border transition cursor-pointer
                      ${active ? "border-[#B80013] bg-[#B80013]/10" : "border-white/[0.07] bg-[#0a0a0a] hover:border-white/15"}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className={`text-[13px] font-semibold ${active ? "text-white" : "text-white/85"}`}>
                          {loc.name}
                        </p>
                        <p className="text-[11px] text-white/40 flex items-center gap-1.5 mt-1">
                          <MapPin size={10} /> {loc.address}
                        </p>
                      </div>
                      {active && (
                        <span className="w-5 h-5 bg-[#B80013] rounded-full flex items-center justify-center shrink-0">
                          <Check size={11} />
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* ── Step 3: Date ── */}
        {orderPreview && !orderPreview.booked_slot && location && (
          <section className="bg-[#111111] border border-white/[0.07] rounded-[12px] overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-6 h-6 rounded-full bg-[#B80013]/15 text-[#B80013] text-[11px] font-bold flex items-center justify-center" style={{ fontFamily: "var(--font-heading)" }}>3</span>
                <span className="text-[12px] tracking-[0.1em] uppercase text-white" style={{ fontFamily: "var(--font-heading)" }}>Date</span>
              </div>
              <span className="text-[10px] text-white/30 uppercase tracking-[0.1em]" style={{ fontFamily: "var(--font-heading)" }}>
                {dates.length} dates
              </span>
            </div>
            <div className="p-5">
              <DateGrid
                dates={dates}
                selected={selectedDate}
                onSelect={(d) => { setSelectedDate(d); setSelectedSlot(null); }}
                countFn={(d) => dateCount(location, d)}
                limit={dateLimit(location)}
              />
            </div>
          </section>
        )}

        {/* ── Step 4: Time Slot (durban only) ── */}
        {orderPreview && !orderPreview.booked_slot && location && selectedDate && slots.length > 0 && (
          <section className="bg-[#111111] border border-white/[0.07] rounded-[12px] overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.07] flex items-center gap-3">
              <span className="w-6 h-6 rounded-full bg-[#B80013]/15 text-[#B80013] text-[11px] font-bold flex items-center justify-center" style={{ fontFamily: "var(--font-heading)" }}>4</span>
              <span className="text-[12px] tracking-[0.1em] uppercase text-white" style={{ fontFamily: "var(--font-heading)" }}>Time Slot</span>
            </div>
            <div className="p-5 flex flex-wrap gap-2">
              {slots.map((s) => {
                const active = selectedSlot === s;
                return (
                  <button
                    key={s}
                    onClick={() => setSelectedSlot(s)}
                    className={`flex items-center gap-2 h-10 px-4 rounded-full border text-[12px] transition cursor-pointer
                      ${active ? "border-[#B80013] bg-[#B80013]/10 text-white" : "border-white/[0.1] text-white/60 hover:border-white/25 hover:text-white"}`}
                  >
                    <Clock size={12} /> {s}
                    {active && <Check size={12} className="text-[#B80013]" />}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* ── Submit ── */}
        {orderPreview && (
          <div className="sticky bottom-0 -mx-4 sm:-mx-8 px-4 sm:px-8 py-4 bg-[#0a0a0a]/95 backdrop-blur border-t border-white/[0.07]">
            <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
              {submitError && (
                <p className="flex items-center gap-2 text-[12px] text-red-400 mr-auto">
                  <AlertTriangle size={12} /> {submitError}
                </p>
              )}
              {orderPreview.booked_slot ? (
                <p className="flex items-center gap-2 text-[12px] text-amber-300/80 mr-auto">
                  <AlertTriangle size={12} /> Order already scheduled — resolve from the collections dashboard.
                </p>
              ) : null}
              <button
                onClick={submitBooking}
                disabled={!canSubmit || submitting}
                className="ml-auto h-[48px] px-8 bg-[#B80013] text-white text-[11px] tracking-[0.1em] uppercase font-medium rounded-[8px] disabled:opacity-30 disabled:cursor-not-allowed hover:bg-[#a30011] transition cursor-pointer flex items-center gap-2"
                style={{ fontFamily: "var(--font-heading)" }}
              >
                {submitting ? <Loader2 size={13} className="animate-spin" /> : <CalendarDays size={13} />}
                Book Collection
              </button>
            </div>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}

/* ─────────── sub components ─────────── */

function OrderPreviewCard({ order }: { order: OrderPreview }) {
  const alreadyBooked = order.booked_slot;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <PreviewStat label="Order"    value={order.order_number} />
        <PreviewStat label="Customer" value={order.customer_name} />
        <PreviewStat label="Branch"   value={order.branch} />
        <PreviewStat label="Total"    value={`R${Number(order.total).toFixed(2)}`} />
      </div>
      {alreadyBooked && (
        <div className="flex items-start gap-2.5 bg-amber-500/[0.08] border border-amber-500/20 text-amber-200/90 rounded-[8px] px-3.5 py-3">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <div className="text-[12px] leading-relaxed">
            Already scheduled: <strong>{alreadyBooked.location}</strong> · {alreadyBooked.collection_date}
            {alreadyBooked.time_slot ? ` · ${alreadyBooked.time_slot}` : ""}
          </div>
        </div>
      )}
    </div>
  );
}

function PreviewStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-[#0a0a0a] border border-white/[0.07] rounded-[8px] px-3 py-2.5">
      <p className="text-[9px] uppercase tracking-[0.2em] text-white/30 mb-1" style={{ fontFamily: "var(--font-heading)" }}>{label}</p>
      <p className="text-[13px] text-white font-medium truncate">{value}</p>
    </div>
  );
}

function DateGrid({
  dates, selected, onSelect, countFn, limit,
}: {
  dates: Date[];
  selected: Date | null;
  onSelect: (d: Date) => void;
  countFn: (d: Date) => number;
  limit: number | null;
}) {
  // Group dates by month label
  const groups: { label: string; items: Date[] }[] = [];
  dates.forEach((d) => {
    const label = d.toLocaleDateString("en-ZA", { month: "long", year: "numeric" });
    const grp = groups.find((g) => g.label === label);
    if (grp) grp.items.push(d); else groups.push({ label, items: [d] });
  });

  return (
    <div className="space-y-5">
      {groups.map((group) => (
        <div key={group.label}>
          <p className="text-[10px] uppercase tracking-[0.25em] text-white/35 mb-3" style={{ fontFamily: "var(--font-heading)" }}>
            {group.label}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7 gap-2">
            {group.items.map((d) => {
              const count = countFn(d);
              const full = limit !== null && count >= limit;
              const active = selected && toLocalDateString(d) === toLocalDateString(selected);
              const utilization = limit ? count / limit : 0;
              const bar =
                utilization >= 1 ? "bg-red-500/70" :
                utilization >= 0.7 ? "bg-amber-400/70" :
                "bg-green-500/60";

              return (
                <button
                  key={d.toISOString()}
                  onClick={() => onSelect(d)}
                  className={`relative text-left p-2.5 rounded-[8px] border transition cursor-pointer
                    ${active ? "border-[#B80013] bg-[#B80013]/10"
                            : full ? "border-red-500/20 bg-red-500/[0.04] hover:border-red-500/40"
                                   : "border-white/[0.07] bg-[#0a0a0a] hover:border-white/15"}`}
                >
                  <p className={`text-[9px] uppercase tracking-[0.15em] mb-0.5 ${active ? "text-[#B80013]" : "text-white/30"}`} style={{ fontFamily: "var(--font-heading)" }}>
                    {d.toLocaleDateString("en-ZA", { weekday: "short" })}
                  </p>
                  <p className={`text-[20px] font-bold leading-none ${active ? "text-white" : "text-white/85"}`} style={{ fontFamily: "var(--font-heading)" }}>
                    {d.getDate()}
                  </p>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-[9px] tabular-nums text-white/40">
                      {limit !== null ? `${count}/${limit}` : count > 0 ? `${count} booked` : "—"}
                    </span>
                    {full && <span className="text-[8px] text-red-400 uppercase tracking-wide">Full</span>}
                  </div>
                  {limit !== null && (
                    <div className="mt-1 h-[2px] bg-white/[0.06] rounded-full overflow-hidden">
                      <div className={`h-full ${bar}`} style={{ width: `${Math.min(100, Math.round(utilization * 100))}%` }} />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
