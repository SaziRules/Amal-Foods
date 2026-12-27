"use client";

import { useEffect, useRef, useState } from "react";
import { Send, Clock, CheckCircle2, Bell, RefreshCw, X, Eye, Monitor, Smartphone, AlertTriangle } from "lucide-react";
import { buildCollectionReminder, buildOrderReady, buildDateCorrection, formatCollectionDate } from "@/lib/notificationTemplates";
import { pickRandomGalleryImage } from "@/lib/galleryImages";

const PREVIEW_BASE_URL = "https://www.amalfoods.co.za";
const REMINDER_SUBJECT = "Your Amal Foods collection slot is ready to book";
const READY_SUBJECT = "Your Amal Foods order is ready for collection";
const CORRECTION_SUBJECT = "Correction: your Amal Foods collection date — ORD-10042";

type ActiveBatch = {
  id: string;
  sent_count: number;
  total_eligible: number;
  failed_count: number;
  status: string;
  created_at: string;
};

type StatusData = {
  available: number;
  campaigns_today: number;
  notifications_today: number;
  eligible_count: number;
  pending_corrections: number;
  active_batch: ActiveBatch | null;
};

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

export default function NotificationsPanel() {
  const [status, setStatus] = useState<StatusData | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [sendingReminders, setSendingReminders] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [lastResult, setLastResult] = useState<{ sent: number; failed: number; remaining: number } | null>(null);

  const [sendingCorrections, setSendingCorrections] = useState(false);
  const [correctionConfirmOpen, setCorrectionConfirmOpen] = useState(false);
  const [correctionResult, setCorrectionResult] = useState<{ sent: number; failed: number; remaining: number } | null>(null);
  const [correctionError, setCorrectionError] = useState<string | null>(null);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewType, setPreviewType] = useState<"reminder" | "ready" | "correction">("reminder");
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!previewOpen || !iframeRef.current) return;
    const heroImage = pickRandomGalleryImage(PREVIEW_BASE_URL);
    const html =
      previewType === "reminder"
        ? buildCollectionReminder({ customerName: "Thabo Nkosi", baseUrl: PREVIEW_BASE_URL, heroImage })
        : previewType === "correction"
        ? buildDateCorrection({
            customerName: "Thabo Nkosi",
            orderNumber: "ORD-10042",
            location: "durban",
            collectionDate: formatCollectionDate("2027-01-16"),
            timeSlot: "12:00pm - 2:00pm",
            baseUrl: PREVIEW_BASE_URL,
            heroImage,
          })
        : buildOrderReady({ customerName: "Thabo Nkosi", orderNumber: "ORD-10042", location: "durban", baseUrl: PREVIEW_BASE_URL, heroImage });
    const frame = iframeRef.current;
    const doc = frame.contentDocument || frame.contentWindow?.document;
    if (!doc) return;
    doc.open();
    doc.write(html);
    doc.close();
    const adjust = () => {
      if (frame.contentDocument?.body) {
        frame.style.height = frame.contentDocument.body.scrollHeight + "px";
      }
    };
    frame.addEventListener("load", adjust);
    setTimeout(adjust, 120);
    return () => frame.removeEventListener("load", adjust);
  }, [previewOpen, previewType]);

  async function loadAll() {
    setLoading(true);
    const [statusRes, historyRes] = await Promise.all([
      fetch("/api/admin/notifications/status").then((r) => r.json()),
      fetch("/api/admin/notifications/history").then((r) => r.json()),
    ]);
    setStatus(statusRes);
    setHistory(Array.isArray(historyRes) ? historyRes : []);
    setLoading(false);
  }

  useEffect(() => { loadAll(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSendReminders(batchId?: string) {
    setSendingReminders(true);
    setConfirmOpen(false);
    setLastResult(null);
    try {
      const res = await fetch("/api/admin/notifications/send-reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(batchId ? { batch_id: batchId } : {}),
      });
      const data = await res.json();
      if (res.ok) {
        setLastResult({ sent: data.sent, failed: data.failed, remaining: data.remaining_eligible });
      }
    } catch {
      /* network error — user will see stale status */
    } finally {
      await loadAll();
      setSendingReminders(false);
    }
  }

  async function handleSendCorrections() {
    setSendingCorrections(true);
    setCorrectionConfirmOpen(false);
    setCorrectionResult(null);
    setCorrectionError(null);
    try {
      const res = await fetch("/api/admin/notifications/send-corrections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setCorrectionResult({ sent: data.sent, failed: data.failed, remaining: data.remaining_corrections });
      } else {
        setCorrectionError(data?.error ?? `Request failed (HTTP ${res.status}).`);
      }
    } catch {
      setCorrectionError("Network error — please check your connection and try again.");
    } finally {
      await loadAll();
      setSendingCorrections(false);
    }
  }

  const TOTAL = 300;
  const usedToday = status ? (TOTAL - status.available) : 0;
  const usedPct = Math.min((usedToday / TOTAL) * 100, 100);
  const barColor = !status
    ? "#B80013"
    : status.available > 150
    ? "#B80013"
    : status.available > 50
    ? "#eab308"
    : "#ef4444";

  const canSend = !sendingReminders && (status?.available ?? 0) > 0 && (status?.eligible_count ?? 0) > 0;
  const willSend = status ? Math.min(status.eligible_count, status.available) : 0;

  const activeBatch = status?.active_batch ?? null;
  const batchPct = activeBatch
    ? Math.min((activeBatch.sent_count / Math.max(activeBatch.total_eligible, 1)) * 100, 100)
    : 0;

  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" });

  const previewSubject =
    previewType === "reminder" ? REMINDER_SUBJECT
    : previewType === "correction" ? CORRECTION_SUBJECT
    : READY_SUBJECT;

  return (
    <div className="mt-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <p
          className="text-[11px] uppercase tracking-[0.12em] text-white/50"
          style={{ fontFamily: "var(--font-heading)" }}
        >
          — Notifications —
        </p>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setPreviewOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] border border-white/10 rounded-[6px] text-white/40 hover:text-white hover:border-white/20 transition cursor-pointer"
          >
            <Eye size={11} /> Preview
          </button>
          <button
            onClick={() => loadAll()}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] border border-white/10 rounded-[6px] text-white/40 hover:text-white hover:border-white/20 transition cursor-pointer"
          >
            <RefreshCw size={11} /> Refresh
          </button>
          {activeBatch ? (
            <button
              onClick={() => handleSendReminders(activeBatch.id)}
              disabled={!canSend}
              className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold bg-[#B80013]/[0.1] border border-[#B80013]/30 text-[#B80013]/80 hover:text-[#B80013] hover:border-[#B80013]/50 hover:bg-[#B80013]/[0.15] rounded-[6px] transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
            >
              {sendingReminders ? (
                <><span className="w-3 h-3 border border-[#B80013]/40 border-t-[#B80013] rounded-full animate-spin" /> Sending…</>
              ) : (
                <><Send size={11} /> Continue Batch</>
              )}
            </button>
          ) : (
            <button
              onClick={() => setConfirmOpen(true)}
              disabled={!canSend}
              className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold bg-[#B80013] hover:bg-[#c8001a] text-white rounded-[6px] transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed active:scale-[0.97]"
            >
              {sendingReminders ? (
                <><span className="w-3 h-3 border border-white/40 border-t-white rounded-full animate-spin" /> Sending…</>
              ) : (
                <><Bell size={11} /> Send Reminders</>
              )}
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="py-6 text-center text-white/25 text-xs uppercase tracking-widest">Loading…</div>
      ) : (
        <>
          {/* Capacity gauge */}
          <div className="bg-[#111111] border border-white/[0.07] rounded-[8px] px-4 py-4 mb-3">
            <div className="flex items-end justify-between mb-2.5">
              <div>
                <p className="text-[10px] uppercase tracking-[0.12em] text-white/35 mb-1" style={{ fontFamily: "var(--font-heading)" }}>
                  Emails remaining today
                </p>
                <p className="text-[26px] font-bold leading-none tabular-nums" style={{ color: barColor, fontFamily: "var(--font-heading)" }}>
                  {status?.available ?? 0}
                  <span className="text-[14px] font-normal text-white/30"> / {TOTAL}</span>
                </p>
              </div>
              <p className="text-[10px] text-white/30 tabular-nums text-right leading-snug">
                {(TOTAL - (status?.available ?? 0)).toLocaleString()} sent today
              </p>
            </div>
            <div className="h-[4px] bg-white/[0.07] rounded-full overflow-hidden mb-2.5">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${usedPct}%`, background: barColor }}
              />
            </div>
            <p className="text-[10px] text-white/30 leading-relaxed">
              Shared across all outbound email: booking confirmations, collection reminders, order-ready notifications, corrections, and campaigns.
            </p>
            <p className="text-[10px] text-white/25 mt-1 tabular-nums">
              {status?.notifications_today ?? 0} notification{status?.notifications_today !== 1 ? "s" : ""} + {status?.campaigns_today ?? 0} campaign send{status?.campaigns_today !== 1 ? "s" : ""}
              {(status?.eligible_count ?? 0) > 0 && (
                <span className="text-white/35"> · {status!.eligible_count} customer{status!.eligible_count !== 1 ? "s" : ""} eligible for reminder</span>
              )}
            </p>
          </div>

          {/* Budget warning banner */}
          {status && status.available === 0 && (
            <div className="bg-red-500/[0.08] border border-red-500/30 rounded-[8px] px-4 py-3 mb-3 flex items-start gap-2.5">
              <AlertTriangle size={14} className="text-red-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-[12px] font-semibold text-red-400">Daily budget exhausted</p>
                <p className="text-[11px] text-red-300/70 mt-0.5 leading-relaxed">
                  New booking confirmations, reminders, and other outbound emails will not be delivered until the daily cap resets (midnight UTC).
                </p>
              </div>
            </div>
          )}
          {status && status.available > 0 && status.available <= 50 && (
            <div className="bg-yellow-500/[0.08] border border-yellow-500/30 rounded-[8px] px-4 py-3 mb-3 flex items-start gap-2.5">
              <AlertTriangle size={14} className="text-yellow-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-[12px] font-semibold text-yellow-400">Budget running low</p>
                <p className="text-[11px] text-yellow-300/70 mt-0.5 leading-relaxed">
                  Only {status.available} email{status.available !== 1 ? "s" : ""} left for today. Hold off on reminders/campaigns so booking confirmations don't get blocked.
                </p>
              </div>
            </div>
          )}

          {/* Date correction (one-off) */}
          {(status?.pending_corrections ?? 0) > 0 && (
            <div className="bg-[#B80013]/[0.06] border border-[#B80013]/25 rounded-[8px] px-4 py-3.5 mb-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertTriangle size={14} className="text-[#B80013] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-white">
                      {status!.pending_corrections.toLocaleString()} booking{status!.pending_corrections !== 1 ? "s" : ""} need a date correction email
                    </p>
                    <p className="text-[11px] text-white/45 mt-0.5">
                      One-off send to customers who received an earlier confirmation with the wrong date.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setCorrectionConfirmOpen(true)}
                  disabled={sendingCorrections || (status?.available ?? 0) <= 0}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold bg-[#B80013] hover:bg-[#c8001a] text-white rounded-[6px] transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed active:scale-[0.97] shrink-0"
                >
                  {sendingCorrections ? (
                    <><span className="w-3 h-3 border border-white/40 border-t-white rounded-full animate-spin" /> Sending…</>
                  ) : (
                    <><Send size={11} /> Send Corrections</>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Correction result banner */}
          {correctionResult && (
            <div className="bg-green-500/[0.06] border border-green-500/20 rounded-[8px] px-4 py-3 mb-3 flex items-center justify-between">
              <p className="text-[12px] text-green-400">
                Correction sent to {correctionResult.sent} customer{correctionResult.sent !== 1 ? "s" : ""}
                {correctionResult.failed > 0 && <span className="text-red-400/70"> · {correctionResult.failed} failed</span>}
                {correctionResult.remaining > 0 && <span className="text-white/30"> · {correctionResult.remaining} remaining</span>}
              </p>
              <button onClick={() => setCorrectionResult(null)} className="text-white/20 hover:text-white/50 transition cursor-pointer">
                <X size={12} />
              </button>
            </div>
          )}

          {/* Correction error banner */}
          {correctionError && (
            <div className="bg-red-500/[0.06] border border-red-500/25 rounded-[8px] px-4 py-3 mb-3 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle size={13} className="text-red-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-red-400">Correction send failed</p>
                  <p className="text-[11px] text-red-300/70 mt-0.5 break-words">{correctionError}</p>
                </div>
              </div>
              <button onClick={() => setCorrectionError(null)} className="text-white/20 hover:text-white/50 transition cursor-pointer shrink-0">
                <X size={12} />
              </button>
            </div>
          )}

          {/* Active batch progress */}
          {activeBatch && (
            <div className="bg-[#111111] border border-white/[0.07] rounded-[8px] px-4 py-3.5 mb-3">
              <div className="flex items-center justify-between mb-2">
                <p className="text-[10px] uppercase tracking-[0.12em] text-yellow-400/60" style={{ fontFamily: "var(--font-heading)" }}>
                  Reminder batch in progress
                </p>
                <p className="text-[11px] text-white/40 tabular-nums">
                  {activeBatch.sent_count.toLocaleString()} / {activeBatch.total_eligible.toLocaleString()} sent
                </p>
              </div>
              <div className="h-[4px] bg-white/[0.07] rounded-full overflow-hidden mb-2">
                <div
                  className="h-full bg-yellow-500/60 rounded-full transition-all duration-500"
                  style={{ width: `${batchPct}%` }}
                />
              </div>
              <p className="text-[10px] text-white/25">
                {(activeBatch.total_eligible - activeBatch.sent_count).toLocaleString()} remaining
                {(status?.available ?? 0) > 0 && ` · ${status!.available} available today`}
              </p>
            </div>
          )}

          {/* Last send result */}
          {lastResult && (
            <div className="bg-green-500/[0.06] border border-green-500/20 rounded-[8px] px-4 py-3 mb-3 flex items-center justify-between">
              <p className="text-[12px] text-green-400">
                Sent to {lastResult.sent} customer{lastResult.sent !== 1 ? "s" : ""}
                {lastResult.failed > 0 && <span className="text-red-400/70"> · {lastResult.failed} failed</span>}
                {lastResult.remaining > 0 && <span className="text-white/30"> · {lastResult.remaining} remaining</span>}
              </p>
              <button onClick={() => setLastResult(null)} className="text-white/20 hover:text-white/50 transition cursor-pointer">
                <X size={12} />
              </button>
            </div>
          )}

          {/* History */}
          {history.length > 0 && (
            <div className="border border-white/[0.07] rounded-[8px] overflow-hidden">
              <div className="bg-[#111111] border-b border-white/[0.07] px-4 py-2.5">
                <p className="text-[9px] uppercase tracking-[0.18em] text-white/25" style={{ fontFamily: "var(--font-heading)" }}>
                  History
                </p>
              </div>
              <table className="w-full border-collapse">
                <tbody>
                  {history.slice(0, 10).map((row) => (
                    <tr key={row.id} className="border-b border-white/[0.04] last:border-0 hover:bg-white/[0.01]">
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                            row.type === "reminder"
                              ? "bg-teal-500/[0.08] border-teal-500/20 text-teal-400/80"
                              : row.type === "date_correction"
                              ? "bg-[#B80013]/[0.1] border-[#B80013]/30 text-[#B80013]"
                              : "bg-blue-500/[0.08] border-blue-500/20 text-blue-400/80"
                          }`}
                        >
                          {row.type === "reminder"
                            ? <Bell size={9} />
                            : row.type === "date_correction"
                            ? <AlertTriangle size={9} />
                            : <Send size={9} />}
                          {row.type === "reminder"
                            ? "Reminder"
                            : row.type === "date_correction"
                            ? "Correction"
                            : "Ready"}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-[11px] text-white/35 whitespace-nowrap">{fmtDate(row.created_at)}</td>
                      <td className="px-4 py-2.5 text-[11px] text-white/50 tabular-nums">{row.sent_count} sent</td>
                      <td className="px-4 py-2.5 text-[11px] text-white/25 tabular-nums">
                        {row.failed_count > 0 && <span className="text-red-400/50">{row.failed_count} failed</span>}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] border ${
                            row.status === "complete"
                              ? "bg-green-500/[0.08] border-green-500/20 text-green-400/70"
                              : "bg-yellow-500/[0.08] border-yellow-500/20 text-yellow-400/70"
                          }`}
                        >
                          {row.status === "complete" ? <CheckCircle2 size={9} /> : <Clock size={9} />}
                          {row.status === "complete" ? "Complete" : "In progress"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* Confirmation modal */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-6"
          onClick={() => setConfirmOpen(false)}
        >
          <div
            className="bg-[#111111] border border-white/[0.1] rounded-t-[20px] sm:rounded-[14px] w-full sm:max-w-sm p-6 sm:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-8 h-1 bg-white/20 rounded-full mx-auto mb-5" />
            <p
              className="text-[11px] uppercase tracking-[0.12em] text-[#B80013] mb-3"
              style={{ fontFamily: "var(--font-heading)" }}
            >
              Send Schedule Reminders
            </p>
            <p className="text-[14px] font-semibold text-white mb-1">
              {willSend.toLocaleString()} email{willSend !== 1 ? "s" : ""} will be sent
            </p>
            <p className="text-[13px] text-white/40 mb-6">
              {status?.eligible_count.toLocaleString()} customers eligible · {status?.available} slots available today.
              {(status?.eligible_count ?? 0) > (status?.available ?? 0) && (
                <span className="block mt-1 text-yellow-400/60">
                  Remaining {((status?.eligible_count ?? 0) - (status?.available ?? 0)).toLocaleString()} will be sent on subsequent days.
                </span>
              )}
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setConfirmOpen(false)}
                className="flex-1 h-10 border border-white/[0.07] text-[13px] text-white/60 hover:text-white rounded-[8px] transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => handleSendReminders()}
                className="flex-1 h-10 bg-[#B80013] hover:bg-[#c8001a] text-[13px] font-semibold text-white rounded-[8px] transition cursor-pointer"
              >
                Send Now
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Correction confirmation modal */}
      {correctionConfirmOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-6"
          onClick={() => setCorrectionConfirmOpen(false)}
        >
          <div
            className="bg-[#111111] border border-white/[0.1] rounded-t-[20px] sm:rounded-[14px] w-full sm:max-w-sm p-6 sm:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-8 h-1 bg-white/20 rounded-full mx-auto mb-5" />
            <p
              className="text-[11px] uppercase tracking-[0.12em] text-[#B80013] mb-3"
              style={{ fontFamily: "var(--font-heading)" }}
            >
              Send Date Corrections
            </p>
            <p className="text-[14px] font-semibold text-white mb-1">
              {Math.min(status?.pending_corrections ?? 0, status?.available ?? 0).toLocaleString()} correction email{(status?.pending_corrections ?? 0) !== 1 ? "s" : ""} will be sent
            </p>
            <p className="text-[13px] text-white/40 mb-6">
              {status?.pending_corrections.toLocaleString()} booking{(status?.pending_corrections ?? 0) !== 1 ? "s" : ""} pending · {status?.available} slots available today.
              {(status?.pending_corrections ?? 0) > (status?.available ?? 0) && (
                <span className="block mt-1 text-yellow-400/60">
                  Remaining {((status?.pending_corrections ?? 0) - (status?.available ?? 0)).toLocaleString()} can be sent tomorrow.
                </span>
              )}
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setCorrectionConfirmOpen(false)}
                className="flex-1 h-10 border border-white/[0.07] text-[13px] text-white/60 hover:text-white rounded-[8px] transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleSendCorrections}
                className="flex-1 h-10 bg-[#B80013] hover:bg-[#c8001a] text-[13px] font-semibold text-white rounded-[8px] transition cursor-pointer"
              >
                Send Now
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Email preview modal */}
      {previewOpen && (
        <div className="fixed inset-0 z-[80] bg-black/90 flex flex-col">
          {/* Top bar */}
          <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-white/[0.07] bg-[#0f0f0f] flex-shrink-0">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setPreviewOpen(false)}
                className="text-white/40 hover:text-white transition cursor-pointer"
              >
                <X size={16} />
              </button>
              <p className="text-[13px] font-semibold text-white">Email Preview</p>
            </div>

            {/* Type tabs */}
            <div className="flex gap-1 p-1 bg-white/[0.05] rounded-[8px]">
              <button
                onClick={() => setPreviewType("reminder")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[5px] text-[11px] font-medium transition cursor-pointer ${
                  previewType === "reminder" ? "bg-[#B80013] text-white" : "text-white/40 hover:text-white"
                }`}
              >
                <Bell size={10} /> Reminder
              </button>
              <button
                onClick={() => setPreviewType("ready")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[5px] text-[11px] font-medium transition cursor-pointer ${
                  previewType === "ready" ? "bg-[#B80013] text-white" : "text-white/40 hover:text-white"
                }`}
              >
                <Send size={10} /> Order Ready
              </button>
              <button
                onClick={() => setPreviewType("correction")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[5px] text-[11px] font-medium transition cursor-pointer ${
                  previewType === "correction" ? "bg-[#B80013] text-white" : "text-white/40 hover:text-white"
                }`}
              >
                <AlertTriangle size={10} /> Correction
              </button>
            </div>

            {/* Device toggle */}
            <div className="flex gap-1 p-1 bg-white/[0.05] rounded-[8px]">
              <button
                onClick={() => setPreviewDevice("desktop")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[5px] text-[11px] font-medium transition cursor-pointer ${
                  previewDevice === "desktop" ? "bg-white/[0.1] text-white" : "text-white/40 hover:text-white"
                }`}
              >
                <Monitor size={11} /> Desktop
              </button>
              <button
                onClick={() => setPreviewDevice("mobile")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[5px] text-[11px] font-medium transition cursor-pointer ${
                  previewDevice === "mobile" ? "bg-white/[0.1] text-white" : "text-white/40 hover:text-white"
                }`}
              >
                <Smartphone size={11} /> Mobile
              </button>
            </div>
          </div>

          {/* Scroll area */}
          <div className="flex-1 overflow-auto bg-[#1a1a1a] flex justify-center py-10 px-4">
            <div
              className="w-full transition-all duration-300"
              style={{ maxWidth: previewDevice === "desktop" ? 620 : 400 }}
            >
              {/* Fake email chrome */}
              <div className="bg-[#111] border border-white/[0.08] border-b-0 rounded-t-[10px] px-5 py-3.5 space-y-1.5">
                <div className="flex gap-3 text-[11px]">
                  <span className="text-white/25 w-14 flex-shrink-0">From</span>
                  <span className="text-white/55">Amal Foods &lt;admin@amalfoods.co.za&gt;</span>
                </div>
                <div className="flex gap-3 text-[11px]">
                  <span className="text-white/25 w-14 flex-shrink-0">Subject</span>
                  <span className="text-white/80 font-medium">{previewSubject}</span>
                </div>
              </div>
              {/* Iframe */}
              <iframe
                ref={iframeRef}
                className="w-full border-0 block"
                style={{ minHeight: 500 }}
                title="Email preview"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
