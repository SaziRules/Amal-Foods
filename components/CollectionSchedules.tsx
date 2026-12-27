"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { RefreshCw } from "lucide-react";

const LOCATION_LABELS: Record<string, string> = {
  durban:   "Durban",
  pmb:      "PMB",
  tongaat:  "Tongaat",
  stanger:  "Stanger",
};

const LOCATION_LIMITS: Record<string, number> = {
  durban: 50,
  pmb:    55,
};

const ALL_LOCATIONS = ["durban", "pmb", "tongaat", "stanger"];

export default function CollectionSchedules({
  locationFilter,
}: {
  locationFilter?: string;
}) {
  const [schedules, setSchedules] = useState<{ location: string }[]>([]);
  const [loading, setLoading] = useState(true);

  async function fetchSchedules() {
    setLoading(true);
    let query = supabase
      .from("collection_schedules")
      .select("location");

    if (locationFilter) query = query.eq("location", locationFilter);

    const { data } = await query;
    setSchedules(data || []);
    setLoading(false);
  }

  useEffect(() => { fetchSchedules(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const visibleLocations = locationFilter ? [locationFilter] : ALL_LOCATIONS;

  const counts = visibleLocations.reduce<Record<string, number>>((acc, loc) => {
    acc[loc] = schedules.filter((s) => s.location === loc).length;
    return acc;
  }, {});

  return (
    <div className="mt-10">
      <div className="flex items-center justify-between mb-5">
        <p className="text-[11px] uppercase tracking-[0.12em] text-white/50" style={{ fontFamily: "var(--font-heading)" }}>
          — Collection Schedules —
        </p>
        <button
          onClick={fetchSchedules}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] border border-white/10 rounded-[6px] text-white/40 hover:text-white hover:border-white/20 transition"
        >
          <RefreshCw size={11} /> Refresh
        </button>
      </div>

      {loading ? (
        <div className="py-6 text-center text-white/25 text-xs uppercase tracking-widest">
          Loading…
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {visibleLocations.map((loc) => {
            const limit = LOCATION_LIMITS[loc];
            const count = counts[loc] ?? 0;
            const pct = limit ? Math.round((count / limit) * 100) : null;
            return (
              <div
                key={loc}
                className="bg-[#111111] border border-white/[0.07] rounded-[8px] px-4 py-4"
              >
                <p className="text-[10px] uppercase tracking-[0.15em] text-white/35 mb-1" style={{ fontFamily: "var(--font-heading)" }}>
                  {LOCATION_LABELS[loc] ?? loc}
                </p>
                <p className="text-[28px] font-bold leading-none text-white mb-1" style={{ fontFamily: "var(--font-heading)" }}>
                  {count}
                </p>
                {limit && (
                  <>
                    <div className="h-[3px] bg-white/[0.07] rounded-full overflow-hidden mt-2 mb-1">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.min(pct ?? 0, 100)}%`,
                          background: (pct ?? 0) >= 90 ? "#ef4444" : (pct ?? 0) >= 70 ? "#eab308" : "#B80013",
                        }}
                      />
                    </div>
                    <p className="text-[9px] text-white/25 uppercase tracking-widest">
                      {count}/{limit} slots
                    </p>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
