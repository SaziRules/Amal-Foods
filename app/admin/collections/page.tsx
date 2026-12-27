"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";
import DashboardShell from "@/components/dashboard/DashboardShell";
import {
  Search, Download, Trash2, Clock, CalendarDays, CheckCircle2, Mail, Phone, User,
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

function toLocalISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getLocationDates(loc: string): string[] {
  if (loc === "durban") {
    const dates: string[] = [];
    for (let day = 11; day <= 30; day++) {
      const d = new Date(2027, 0, day);
      if (d.getDay() !== 0) dates.push(toLocalISO(d));
    }
    return dates;
  }
  if (loc === "pmb") return ["2027-01-16", "2027-01-23"];
  return [];
}

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-ZA", {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });
}

export default function CollectionsPage() {
  const router = useRouter();
  const [user, setUser]               = useState<any>(null);
  const [schedules, setSchedules]     = useState<any[]>([]);
  const [loading, setLoading]         = useState(true);
  const [search, setSearch]           = useState("");
  const [locationFilter, setLocationFilter] = useState("durban");
  const [dateFilter, setDateFilter]   = useState<string>(() => getLocationDates("durban")[0] ?? "");
  const [page, setPage]               = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<any>(null);
  const [deleting, setDeleting]       = useState(false);
  const [orderStatusMap, setOrderStatusMap] = useState<Record<string, string>>({});
  const [orderEmailMap, setOrderEmailMap]   = useState<Record<string, string>>({});
  const [orderNameMap, setOrderNameMap]     = useState<Record<string, string>>({});
  const [orderPhoneMap, setOrderPhoneMap]   = useState<Record<string, string>>({});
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
          .select("order_number, status, email, customer_name, cell_number, phone_number")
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
        const phoneMap: Record<string, string> = {};
        orderData.data.forEach((o: any) => {
          statusMap[o.order_number] = o.status;
          if (o.email) emailMap[o.order_number] = o.email;
          if (o.customer_name) nameMap[o.order_number] = o.customer_name;
          const phone = o.cell_number || o.phone_number;
          if (phone) phoneMap[o.order_number] = phone;
        });
        setOrderStatusMap(statusMap);
        setOrderEmailMap(emailMap);
        setOrderNameMap(nameMap);
        setOrderPhoneMap(phoneMap);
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

  const locationCounts = ALL_LOCATIONS.reduce<Record<string, number>>((acc, loc) => {
    acc[loc] = schedules.filter(s => s.location === loc).length;
    return acc;
  }, {});

  const currentDates = getLocationDates(locationFilter);

  // List is always scoped to the selected location + selected date.
  const filtered = schedules.filter(s => {
    const mq = !search || s.order_number.toLowerCase().includes(search.toLowerCase());
    return mq && s.location === locationFilter && s.collection_date === dateFilter;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  useEffect(() => { setPage(1); }, [search, locationFilter, dateFilter]);
  useEffect(() => { if (page > totalPages) setPage(totalPages); }, [page, totalPages]);
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Export Excel — one sheet per location, same columns as the on-screen list.
  const exportExcel = () => {
    const wb = XLSX.utils.book_new();

    ALL_LOCATIONS.forEach(loc => {
      const rows = schedules
        .filter(s => s.location === loc)
        .sort((a, b) =>
          a.collection_date.localeCompare(b.collection_date) ||
          (a.time_slot ?? "").localeCompare(b.time_slot ?? "") ||
          a.created_at.localeCompare(b.created_at)
        )
        .map((s, i) => ({
          "#":              i + 1,
          "Order Number":   s.order_number,
          "Customer Name":  orderNameMap[s.order_number] || "",
          "Phone":          orderPhoneMap[s.order_number] || "",
          "Date":           s.collection_date,
          "Time Slot":      s.time_slot || "Around 9:00am",
          "Booked At":      new Date(s.created_at).toLocaleString("en-ZA"),
        }));

      const ws = rows.length > 0
        ? XLSX.utils.json_to_sheet(rows)
        : XLSX.utils.aoa_to_sheet([["No bookings yet"]]);

      XLSX.utils.book_append_sheet(wb, ws, LOCATION_LABELS[loc] ?? loc);
    });

    XLSX.writeFile(wb, `collections-${today}.xlsx`);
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

  return (
    <DashboardShell
      role="admin"
      userEmail={user.email || ""}
      pageTitle="Collections"
      onLogout={handleLogout}
      onRefresh={loadSchedules}
      topBarActions={
        <button
          onClick={exportExcel}
          className="flex items-center gap-2 h-8 px-4 border border-white/[0.1] text-white/60 hover:text-white hover:border-white/[0.2] text-[12px] rounded-[8px] transition cursor-pointer active:scale-[0.97]"
        >
          <Download size={12} /> Export Excel
        </button>
      }
    >
      {/* Location tabs */}
      <div className="flex items-center border-b border-white/[0.07] mb-6 overflow-x-auto [&::-webkit-scrollbar]:hidden">
        {ALL_LOCATIONS.map(loc => {
          const active = locationFilter === loc;
          return (
            <button
              key={loc}
              onClick={() => {
                setLocationFilter(loc);
                setDateFilter(getLocationDates(loc)[0] ?? "");
                setSearch("");
              }}
              className={`flex items-center gap-2 px-5 py-3 text-[12px] whitespace-nowrap border-b-2 transition -mb-px cursor-pointer ${
                active
                  ? "border-[#B80013] text-white font-medium"
                  : "border-transparent text-white/40 hover:text-white/70"
              }`}
              style={{ fontFamily: "var(--font-heading)" }}
            >
              {LOCATION_LABELS[loc]}
              <span className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded-full ${
                active ? "bg-[#B80013]/20 text-[#B80013]" : "bg-white/[0.06] text-white/35"
              }`}>
                {locationCounts[loc] ?? 0}
              </span>
            </button>
          );
        })}
      </div>

      {/* Calendar grid for the selected location */}
      {currentDates.length > 0 ? (
        <div className="mb-8">
          <div className="flex items-center justify-between mb-3">
            <p className="text-[10px] uppercase tracking-[0.12em] text-white/35 font-medium" style={{ fontFamily: "var(--font-heading)" }}>
              Select Date — {LOCATION_LABELS[locationFilter]}
            </p>
            <p className="text-[10px] uppercase tracking-[0.12em] text-white/25">
              {currentDates.length} date{currentDates.length !== 1 ? "s" : ""}
            </p>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-9 gap-2">
            {currentDates.map(iso => {
              const count = schedules.filter(s => s.location === locationFilter && s.collection_date === iso).length;
              const limit = LOCATION_LIMITS[locationFilter] ?? 0;
              const pct = limit > 0 ? Math.round((count / limit) * 100) : 0;
              const selected = dateFilter === iso;
              const isToday = iso === today;
              const [y, m, d] = iso.split("-").map(Number);
              const dateObj = new Date(y, m - 1, d);
              const barColor = pct >= 100 ? "#ef4444" : pct >= 90 ? "#f97316" : pct >= 70 ? "#eab308" : "#B80013";
              return (
                <button
                  key={iso}
                  onClick={() => setDateFilter(iso)}
                  className={`relative p-3 rounded-[10px] border transition text-left cursor-pointer ${
                    selected
                      ? "border-[#B80013] bg-[#B80013]/[0.08]"
                      : "border-white/[0.07] bg-white/[0.02] hover:border-white/[0.2]"
                  }`}
                >
                  {isToday && (
                    <span className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-[#B80013]" />
                  )}
                  <p className={`text-[9px] uppercase tracking-[0.1em] mb-1 ${selected ? "text-[#B80013]" : "text-white/35"}`}>
                    {dateObj.toLocaleDateString("en-ZA", { weekday: "short" })}
                  </p>
                  <p className="text-[22px] font-bold text-white leading-none mb-2" style={{ fontFamily: "var(--font-heading)" }}>
                    {dateObj.getDate()}
                    <span className="text-[10px] font-normal text-white/30 ml-1">
                      {dateObj.toLocaleDateString("en-ZA", { month: "short" })}
                    </span>
                  </p>
                  {limit > 0 ? (
                    <>
                      <div className="flex items-baseline gap-1 mb-1.5">
                        <span className="text-[13px] font-bold text-white tabular-nums">{count}</span>
                        <span className="text-[9px] text-white/35 tabular-nums">/{limit}</span>
                      </div>
                      <div className="h-[2px] bg-white/[0.06] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(pct, 100)}%`, background: barColor }}
                        />
                      </div>
                    </>
                  ) : (
                    <p className="text-[11px] text-white/35 tabular-nums">{count} booked</p>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="border border-white/[0.07] rounded-[8px] p-12 text-center mb-8">
          <CalendarDays size={22} className="text-white/20 mx-auto mb-3" />
          <p className="text-white/40 text-[14px] font-medium mb-1">No dates configured</p>
          <p className="text-white/20 text-[12px]">
            Collection dates for {LOCATION_LABELS[locationFilter]} are still to be confirmed.
          </p>
        </div>
      )}

      {/* Notifications panel */}
      <NotificationsPanel />

      {/* Search (scoped to the selected location + date) */}
      {currentDates.length > 0 && (
        <div className="mt-10 mb-6">
          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
            <input
              type="text"
              placeholder={`Search order number on ${fmtDate(dateFilter)}…`}
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full h-9 bg-white/[0.04] border border-white/[0.07] focus:border-[#B80013] rounded-[8px] outline-none text-[13px] text-white/70 placeholder-white/25 pl-9 pr-3 transition-colors"
            />
          </div>
        </div>
      )}

      {/* Desktop table */}
      <div className="hidden md:block border border-white/[0.07] rounded-[8px] mb-4">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-white/[0.07] bg-[#111111]">
              {["#", "Order Number", "Customer Name", "Phone", "Date", "Time Slot", "Booked At", ""].map((h, i) => (
                <th
                  key={i}
                  className={`px-4 py-3 text-[10px] uppercase tracking-[0.1em] text-white/30 font-medium ${
                    i === 0 ? "text-center w-10" : i === 7 ? "text-center w-10" : "text-left"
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
                <td className="px-4 py-3.5 text-[12px] text-white/70 whitespace-nowrap">
                  {orderNameMap[s.order_number] || <span className="text-white/20">—</span>}
                </td>
                <td className="px-4 py-3.5 text-[12px] text-white/60 whitespace-nowrap tabular-nums">
                  {orderPhoneMap[s.order_number] || <span className="text-white/20">—</span>}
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
              <span className="block font-bold text-[15px] text-white leading-snug mb-2" style={{ fontFamily: "var(--font-heading)" }}>
                {s.order_number}
              </span>
              <div className="flex flex-col gap-1 mb-3 text-[12px] text-white/55">
                <span className="flex items-center gap-1.5 whitespace-nowrap">
                  <User size={10} className="text-white/30" />
                  {orderNameMap[s.order_number] || <span className="text-white/25">No name</span>}
                </span>
                <span className="flex items-center gap-1.5 whitespace-nowrap tabular-nums">
                  <Phone size={10} className="text-white/30" />
                  {orderPhoneMap[s.order_number] || <span className="text-white/25">No phone</span>}
                </span>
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
