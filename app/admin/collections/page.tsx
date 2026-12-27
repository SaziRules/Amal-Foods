"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { useRouter } from "next/navigation";
import DashboardShell from "@/components/dashboard/DashboardShell";
import {
  Search, MapPin, Download, Trash2, X, Clock, CalendarDays, CheckCircle2, Mail,
} from "lucide-react";
import NotificationsPanel from "@/components/dashboard/NotificationsPanel";

const LOCATION_LABELS: Record<string, string> = {
  durban: "Durban",
  pmb: "PMB",
  tongaat: "Tongaat",
  stanger: "Stanger",
};
const LOCATION_LIMITS: Record<string, number> = { durban: 50, pmb: 55 };
const ALL_LOCATIONS = ["durban", "pmb", "tongaat", "stanger"];
const PAGE_SIZE = 20;

function fmtDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-ZA", {
    weekday: "short", day: "numeric", month: "short",
  });
}

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-ZA", {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });
}

function LocationBadge({ loc }: { loc: string }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-white/[0.06] text-white/50 border border-white/[0.08] whitespace-nowrap">
      <MapPin size={9} />
      {LOCATION_LABELS[loc] ?? loc}
    </span>
  );
}

export default function CollectionsPage() {
  const router = useRouter();
  const [user, setUser]               = useState<any>(null);
  const [schedules, setSchedules]     = useState<any[]>([]);
  const [loading, setLoading]         = useState(true);
  const [search, setSearch]           = useState("");
  const [locationFilter, setLocationFilter] = useState("all");
  const [dateFilter, setDateFilter]   = useState("");
  const [page, setPage]               = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<any>(null);
  const [deleting, setDeleting]       = useState(false);
  const [orderStatusMap, setOrderStatusMap] = useState<Record<string, string>>({});
  const [orderEmailMap, setOrderEmailMap]   = useState<Record<string, string>>({});
  const [orderNameMap, setOrderNameMap]     = useState<Record<string, string>>({});
  const [notifiedReadySet, setNotifiedReadySet] = useState<Set<string>>(new Set());
  const [notifyingReady, setNotifyingReady] = useState<Record<string, boolean>>({});

  const today = new Date().toISOString().split("T")[0];

  const loadSchedules = async () => {
    setLoading(true);
    const { data } = await supabase
      .from("collection_schedules")
      .select("*")
      .order("collection_date", { ascending: true })
      .order("created_at", { ascending: true });
    const scheduleData = data || [];
    setSchedules(scheduleData);

    if (scheduleData.length > 0) {
      const orderNumbers = scheduleData.map((s: any) => s.order_number);
      const [orderData, notifiedData] = await Promise.all([
        supabase
          .from("orders")
          .select("order_number, status, email, customer_name")
          .in("order_number", orderNumbers),
        supabase
          .from("notification_sends")
          .select("order_number")
          .eq("type", "ready")
          .in("order_number", orderNumbers),
      ]);
      if (orderData.data) {
        const statusMap: Record<string, string> = {};
        const emailMap: Record<string, string> = {};
        const nameMap: Record<string, string> = {};
        orderData.data.forEach((o: any) => {
          statusMap[o.order_number] = o.status;
          if (o.email) emailMap[o.order_number] = o.email;
          if (o.customer_name) nameMap[o.order_number] = o.customer_name;
        });
        setOrderStatusMap(statusMap);
        setOrderEmailMap(emailMap);
        setOrderNameMap(nameMap);
      }
      if (notifiedData.data) {
        setNotifiedReadySet(new Set(notifiedData.data.map((r: any) => r.order_number)));
      }
    }

    setLoading(false);
  };

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) { router.push("/admin/login"); return; }
      setUser(data.user);
      loadSchedules();
    });
  }, [router]); // eslint-disable-line react-hooks/exhaustive-deps

  // KPIs
  const totalBookings = schedules.length;
  const todayBookings = schedules.filter(s => s.collection_date === today).length;
  const locationCounts = ALL_LOCATIONS.reduce<Record<string, number>>((acc, loc) => {
    acc[loc] = schedules.filter(s => s.location === loc).length;
    return acc;
  }, {});

  // Filters
  const filtered = schedules.filter(s => {
    const mq = !search || s.order_number.toLowerCase().includes(search.toLowerCase());
    const ml = locationFilter === "all" || s.location === locationFilter;
    const md = !dateFilter || s.collection_date === dateFilter;
    return mq && ml && md;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  useEffect(() => { setPage(1); }, [search, locationFilter, dateFilter]);
  useEffect(() => { if (page > totalPages) setPage(totalPages); }, [page, totalPages]);
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Export CSV
  const exportCSV = () => {
    const headers = ["Order Number", "Location", "Collection Date", "Time Slot", "Booked At"];
    const rows = filtered.map(s => [
      s.order_number,
      LOCATION_LABELS[s.location] ?? s.location,
      s.collection_date,
      s.time_slot || "Around 9:00am",
      new Date(s.created_at).toLocaleString("en-ZA"),
    ]);
    const csv = [headers, ...rows]
      .map(r => r.map(c => `"${c}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `collections-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await fetch(`/api/admin/collections/${deleteTarget.id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Failed to cancel booking. Please try again.");
      setDeleting(false);
      return;
    }
    setSchedules(prev => prev.filter(s => s.id !== deleteTarget.id));
    setDeleteTarget(null);
    setDeleting(false);
  };

  const handleMarkCollected = async (orderNumber: string) => {
    await supabase.from("orders").update({ status: "collected" }).eq("order_number", orderNumber);
    setOrderStatusMap(prev => ({ ...prev, [orderNumber]: "collected" }));
  };

  const handleNotifyReady = async (s: { order_number: string; location: string }) => {
    if (notifyingReady[s.order_number]) return;
    setNotifyingReady(prev => ({ ...prev, [s.order_number]: true }));
    try {
      const res = await fetch("/api/admin/notifications/send-ready", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_number: s.order_number,
          email: orderEmailMap[s.order_number],
          customer_name: orderNameMap[s.order_number] || "",
          location: s.location,
        }),
      });
      const data = await res.json();
      if (res.ok || data.alreadySent) {
        setNotifiedReadySet(prev => new Set([...prev, s.order_number]));
      }
    } catch { /* network error — user can retry */ }
    setNotifyingReady(prev => ({ ...prev, [s.order_number]: false }));
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push("/admin/login");
  };

  if (!user) return (
    <div className="flex min-h-screen items-center justify-center bg-[#0a0a0a] text-white text-sm tracking-widest uppercase">
      Loading…
    </div>
  );

  const durbanPct = Math.round(((locationCounts.durban ?? 0) / 50) * 100);
  const pmbPct    = Math.round(((locationCounts.pmb ?? 0) / 55) * 100);

  return (
    <DashboardShell
      role="admin"
      userEmail={user.email || ""}
      pageTitle="Collections"
      onLogout={handleLogout}
      onRefresh={loadSchedules}
      topBarActions={
        <button
          onClick={exportCSV}
          className="flex items-center gap-2 h-8 px-4 border border-white/[0.1] text-white/60 hover:text-white hover:border-white/[0.2] text-[12px] rounded-[8px] transition cursor-pointer active:scale-[0.97]"
        >
          <Download size={12} /> Export CSV
        </button>
      }
    >
      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 border border-white/[0.07] rounded-[8px] overflow-hidden mb-6">
        {/* Total */}
        <div className="px-5 py-4 border-r border-b sm:border-b-0 border-white/[0.07]">
          <div className="flex items-start justify-between mb-1.5">
            <p className="text-[26px] font-bold text-white leading-none" style={{ fontFamily: "var(--font-heading)" }}>
              {totalBookings}
            </p>
            <CalendarDays size={13} className="text-white/20 mt-1 shrink-0" />
          </div>
          <p className="text-[10px] uppercase tracking-[0.1em] text-white/40" style={{ fontFamily: "var(--font-heading)" }}>Total Bookings</p>
          <p className="text-[10px] text-white/20 mt-0.5">all locations</p>
        </div>

        {/* Today */}
        <div className="px-5 py-4 border-b sm:border-b-0 sm:border-r border-white/[0.07]">
          <div className="flex items-start justify-between mb-1.5">
            <p className="text-[26px] font-bold text-white leading-none" style={{ fontFamily: "var(--font-heading)" }}>
              {todayBookings}
            </p>
            <Clock size={13} className="text-white/20 mt-1 shrink-0" />
          </div>
          <p className="text-[10px] uppercase tracking-[0.1em] text-white/40" style={{ fontFamily: "var(--font-heading)" }}>Today</p>
          <p className="text-[10px] text-white/20 mt-0.5">{fmtDate(today)}</p>
        </div>

        {/* Durban */}
        <div className="px-5 py-4 border-r border-white/[0.07]">
          <p className="text-[26px] font-bold text-white leading-none mb-1" style={{ fontFamily: "var(--font-heading)" }}>
            {locationCounts.durban ?? 0}
            <span className="text-[14px] font-normal text-white/30">/50</span>
          </p>
          <p className="text-[10px] uppercase tracking-[0.1em] text-white/40 mb-2" style={{ fontFamily: "var(--font-heading)" }}>Durban</p>
          <div className="h-[3px] bg-white/[0.07] rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.min(durbanPct, 100)}%`,
                background: durbanPct >= 90 ? "#ef4444" : durbanPct >= 70 ? "#eab308" : "#B80013",
              }}
            />
          </div>
          <p className="text-[9px] text-white/25 uppercase tracking-widest mt-1">{durbanPct}% capacity</p>
        </div>

        {/* PMB */}
        <div className="px-5 py-4">
          <p className="text-[26px] font-bold text-white leading-none mb-1" style={{ fontFamily: "var(--font-heading)" }}>
            {locationCounts.pmb ?? 0}
            <span className="text-[14px] font-normal text-white/30">/55</span>
          </p>
          <p className="text-[10px] uppercase tracking-[0.1em] text-white/40 mb-2" style={{ fontFamily: "var(--font-heading)" }}>PMB</p>
          <div className="h-[3px] bg-white/[0.07] rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.min(pmbPct, 100)}%`,
                background: pmbPct >= 90 ? "#ef4444" : pmbPct >= 70 ? "#eab308" : "#B80013",
              }}
            />
          </div>
          <p className="text-[9px] text-white/25 uppercase tracking-widest mt-1">{pmbPct}% capacity</p>
        </div>
      </div>

      {/* Notifications panel */}
      <NotificationsPanel />

      {/* Filters */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mt-10 mb-6">
        <div className="relative flex-1 min-w-0">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
          <input
            type="text"
            placeholder="Search order number…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full h-9 bg-white/[0.04] border border-white/[0.07] focus:border-[#B80013] rounded-[8px] outline-none text-[13px] text-white/70 placeholder-white/25 pl-9 pr-3 transition-colors"
          />
        </div>
        <div className="flex items-center bg-white/[0.04] border border-white/[0.07] rounded-[8px] p-1 gap-0.5 self-start overflow-x-auto [&::-webkit-scrollbar]:hidden shrink-0">
          {["all", ...ALL_LOCATIONS].map(loc => (
            <button
              key={loc}
              onClick={() => setLocationFilter(loc)}
              className={`px-3 py-1.5 text-[11px] rounded-[6px] transition whitespace-nowrap cursor-pointer ${
                locationFilter === loc ? "bg-[#1a1a1a] text-white font-medium" : "text-white/40 hover:text-white/70"
              }`}
            >
              {loc === "all"
                ? `All · ${schedules.length}`
                : `${LOCATION_LABELS[loc]} · ${locationCounts[loc] ?? 0}`}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <input
            type="date"
            value={dateFilter}
            onChange={e => setDateFilter(e.target.value)}
            className="h-9 bg-white/[0.04] border border-white/[0.07] focus:border-[#B80013] rounded-[8px] outline-none text-[13px] text-white/50 px-3 transition-colors [color-scheme:dark]"
          />
          {dateFilter && (
            <button
              onClick={() => setDateFilter("")}
              className="flex items-center gap-1 text-[11px] text-white/40 hover:text-white transition cursor-pointer"
            >
              <X size={11} /> Clear
            </button>
          )}
        </div>
      </div>

      {/* Desktop table */}
      <div className="hidden md:block border border-white/[0.07] rounded-[8px] mb-4">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-white/[0.07] bg-[#111111]">
              {["#", "Order Number", "Location", "Date", "Time Slot", "Booked At", ""].map((h, i) => (
                <th
                  key={i}
                  className={`px-4 py-3 text-[10px] uppercase tracking-[0.1em] text-white/30 font-medium ${
                    i === 0 ? "text-center w-10" : i === 6 ? "text-center w-10" : "text-left"
                  }`}
                  style={{ fontFamily: "var(--font-heading)" }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paginated.map((s, i) => (
              <tr key={s.id} className="border-b border-white/[0.04] hover:bg-white/[0.015] transition last:border-0">
                <td className="px-4 py-3.5 text-center text-[11px] text-white/25 tabular-nums w-10">
                  {(page - 1) * PAGE_SIZE + i + 1}
                </td>
                <td className="px-4 py-3.5">
                  <span className="font-bold text-[13px] text-white" style={{ fontFamily: "var(--font-heading)" }}>
                    {s.order_number}
                  </span>
                </td>
                <td className="px-4 py-3.5">
                  <LocationBadge loc={s.location} />
                </td>
                <td className="px-4 py-3.5 text-[12px] text-white/60 whitespace-nowrap">
                  {fmtDate(s.collection_date)}
                </td>
                <td className="px-4 py-3.5">
                  {s.time_slot ? (
                    <span className="flex items-center gap-1.5 text-[12px] text-white/50">
                      <Clock size={10} className="text-[#B80013]" />
                      {s.time_slot}
                    </span>
                  ) : (
                    <span className="text-[11px] text-white/25">Around 9:00am</span>
                  )}
                </td>
                <td className="px-4 py-3.5 text-[11px] text-white/30 whitespace-nowrap">
                  {fmtDateTime(s.created_at)}
                </td>
                <td className="px-4 py-3.5">
                  <div className="flex items-center justify-end gap-2">
                    {/* Notify Ready */}
                    {notifiedReadySet.has(s.order_number) ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-blue-500/25 bg-blue-500/[0.08] text-blue-400 text-[10px] font-medium whitespace-nowrap">
                        <Mail size={10} /> Ready Sent
                      </span>
                    ) : (
                      <button
                        onClick={() => handleNotifyReady(s)}
                        disabled={notifyingReady[s.order_number] || !orderEmailMap[s.order_number]}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-blue-500/25 text-blue-400/60 hover:text-blue-400 hover:border-blue-500/50 hover:bg-blue-500/[0.06] text-[10px] font-medium transition cursor-pointer whitespace-nowrap disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        {notifyingReady[s.order_number]
                          ? <span className="w-2.5 h-2.5 border border-blue-400/50 border-t-blue-400 rounded-full animate-spin" />
                          : <Mail size={10} />}
                        {notifyingReady[s.order_number] ? "Sending…" : "Notify Ready"}
                      </button>
                    )}
                    {/* Mark as Collected */}
                    {orderStatusMap[s.order_number] === "collected" ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-teal-500/25 bg-teal-500/[0.08] text-teal-400 text-[10px] font-medium whitespace-nowrap">
                        <CheckCircle2 size={10} /> Collected
                      </span>
                    ) : (
                      <button
                        onClick={() => handleMarkCollected(s.order_number)}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-teal-500/25 text-teal-400/60 hover:text-teal-400 hover:border-teal-500/50 hover:bg-teal-500/[0.06] text-[10px] font-medium transition cursor-pointer whitespace-nowrap"
                      >
                        <CheckCircle2 size={10} /> Mark as Collected
                      </button>
                    )}
                    <button
                      onClick={() => setDeleteTarget(s)}
                      className="w-7 h-7 flex items-center justify-center rounded-[6px] text-white/20 hover:text-red-400 hover:bg-red-500/[0.08] transition cursor-pointer shrink-0"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {loading && (
          <div className="py-20 text-center text-white/25 text-xs uppercase tracking-widest">
            Loading…
          </div>
        )}
        {!loading && filtered.length === 0 && (
          <div className="py-20 text-center">
            <p className="text-white/30 text-[14px] font-medium mb-1">
              {schedules.length === 0 ? "No bookings yet" : "No bookings match your filters"}
            </p>
            <p className="text-white/18 text-[12px]">
              {schedules.length === 0 ? "Bookings will appear here once customers schedule collection." : "Try adjusting your filters."}
            </p>
          </div>
        )}
      </div>

      {/* Mobile cards */}
      <div className="md:hidden space-y-3 mb-4">
        {loading && (
          <div className="py-16 text-center text-white/25 text-xs uppercase tracking-widest">
            Loading…
          </div>
        )}
        {!loading && paginated.map((s) => (
          <div key={s.id} className="bg-[#111111] border border-white/[0.07] rounded-[12px] overflow-hidden">
            <div className="px-4 pt-4 pb-3">
              <div className="flex items-start justify-between gap-2 mb-2">
                <span className="font-bold text-[15px] text-white leading-snug" style={{ fontFamily: "var(--font-heading)" }}>
                  {s.order_number}
                </span>
                <LocationBadge loc={s.location} />
              </div>
              <div className="flex items-center gap-4 text-[12px] text-white/45">
                <span className="whitespace-nowrap">{fmtDate(s.collection_date)}</span>
                {s.time_slot ? (
                  <span className="flex items-center gap-1 whitespace-nowrap">
                    <Clock size={10} className="text-[#B80013]" />
                    {s.time_slot}
                  </span>
                ) : (
                  <span className="text-white/25">Around 9:00am</span>
                )}
              </div>
            </div>
            <div className="border-t border-white/[0.05] px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-[11px] text-white/25 shrink-0">{fmtDateTime(s.created_at)}</span>
              <div className="flex items-center gap-2 flex-wrap justify-end">
                {/* Notify Ready */}
                {notifiedReadySet.has(s.order_number) ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-blue-500/25 bg-blue-500/[0.08] text-blue-400 text-[10px] font-medium">
                    <Mail size={9} /> Ready Sent
                  </span>
                ) : (
                  <button
                    onClick={() => handleNotifyReady(s)}
                    disabled={notifyingReady[s.order_number] || !orderEmailMap[s.order_number]}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-blue-500/25 text-blue-400/60 hover:text-blue-400 hover:border-blue-500/50 hover:bg-blue-500/[0.06] text-[10px] font-medium transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    {notifyingReady[s.order_number]
                      ? <span className="w-2.5 h-2.5 border border-blue-400/50 border-t-blue-400 rounded-full animate-spin" />
                      : <Mail size={9} />}
                    {notifyingReady[s.order_number] ? "Sending…" : "Notify Ready"}
                  </button>
                )}
                {/* Mark as Collected */}
                {orderStatusMap[s.order_number] === "collected" ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-teal-500/25 bg-teal-500/[0.08] text-teal-400 text-[10px] font-medium">
                    <CheckCircle2 size={9} /> Collected
                  </span>
                ) : (
                  <button
                    onClick={() => handleMarkCollected(s.order_number)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-teal-500/25 text-teal-400/60 hover:text-teal-400 hover:border-teal-500/50 hover:bg-teal-500/[0.06] text-[10px] font-medium transition cursor-pointer"
                  >
                    <CheckCircle2 size={9} /> Mark as Collected
                  </button>
                )}
                <button
                  onClick={() => setDeleteTarget(s)}
                  className="p-1.5 text-white/25 hover:text-red-400 transition cursor-pointer"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          </div>
        ))}
        {!loading && filtered.length === 0 && (
          <div className="py-16 text-center">
            <p className="text-white/30 text-[14px] font-medium">
              {schedules.length === 0 ? "No bookings yet" : "No bookings match your filters"}
            </p>
          </div>
        )}
      </div>

      {/* Pagination */}
      {filtered.length > PAGE_SIZE && (
        <div className="flex items-center justify-between gap-4 pt-2 pb-2">
          <p className="text-[11px] text-white/35 tabular-nums">
            {(page - 1) * PAGE_SIZE + 1}
            {"–"}
            {Math.min(page * PAGE_SIZE, filtered.length)}
            {" of "}
            {filtered.length.toLocaleString()}
          </p>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="h-8 px-3 text-[11px] uppercase tracking-[0.1em] text-white/60 hover:text-white border border-white/[0.07] hover:border-white/[0.2] rounded-[6px] transition disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              style={{ fontFamily: "var(--font-heading)" }}
            >
              Prev
            </button>
            <div className="flex items-center gap-1 px-2">
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter(n => n === 1 || n === totalPages || Math.abs(n - page) <= 1)
                .reduce<(number | "…")[]>((acc, n, i, arr) => {
                  if (i > 0 && typeof arr[i - 1] === "number" && n - (arr[i - 1] as number) > 1) acc.push("…");
                  acc.push(n);
                  return acc;
                }, [])
                .map((n, i) =>
                  n === "…" ? (
                    <span key={`gap-${i}`} className="w-7 text-center text-[11px] text-white/25">…</span>
                  ) : (
                    <button
                      key={n}
                      onClick={() => setPage(n as number)}
                      className={`w-7 h-7 text-[11px] rounded-[6px] tabular-nums transition cursor-pointer ${
                        n === page
                          ? "bg-[#B80013] text-white font-semibold"
                          : "text-white/50 hover:text-white hover:bg-white/[0.06]"
                      }`}
                    >
                      {n}
                    </button>
                  )
                )}
            </div>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="h-8 px-3 text-[11px] uppercase tracking-[0.1em] text-white/60 hover:text-white border border-white/[0.07] hover:border-white/[0.2] rounded-[6px] transition disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              style={{ fontFamily: "var(--font-heading)" }}
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Delete / Cancel Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[70] bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="bg-[#111111] border border-white/[0.1] rounded-t-[20px] sm:rounded-[14px] w-full sm:max-w-sm p-6 sm:p-8">
            <div className="sm:hidden w-8 h-1 bg-white/20 rounded-full mx-auto mb-5" />
            <p
              className="text-[11px] uppercase tracking-[0.12em] text-[#B80013] mb-3"
              style={{ fontFamily: "var(--font-heading)" }}
            >
              Cancel Booking?
            </p>
            <p className="text-[15px] font-bold text-white mb-1" style={{ fontFamily: "var(--font-heading)" }}>
              {deleteTarget.order_number}
            </p>
            <p className="text-[13px] text-white/40 mb-7 leading-relaxed">
              {LOCATION_LABELS[deleteTarget.location] ?? deleteTarget.location}
              {" - "}
              {fmtDate(deleteTarget.collection_date)}
              {deleteTarget.time_slot ? ` - ${deleteTarget.time_slot}` : ""}
              <br />
              This cannot be undone.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteTarget(null)}
                className="flex-1 h-10 border border-white/[0.07] text-[13px] text-white/60 hover:text-white rounded-[8px] transition cursor-pointer"
              >
                Keep
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="flex-1 h-10 bg-red-700 hover:bg-red-800 disabled:opacity-50 text-[13px] font-semibold text-white rounded-[8px] transition cursor-pointer"
              >
                {deleting ? "Cancelling…" : "Cancel Booking"}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
