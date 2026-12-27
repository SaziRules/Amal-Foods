'use client';

import { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Image from 'next/image';
import Link from 'next/link';
import { MapPin, Clock, ChevronRight, ChevronLeft, Check, CalendarDays } from 'lucide-react';

type LocationId = 'durban' | 'pmb' | 'tongaat' | 'stanger';

interface LocationConfig {
  id: LocationId;
  name: string;
  address: string;
  datesLabel: string;
  hoursLabel: string;
  available: boolean;
}

interface BookedSlot {
  location: string;
  collection_date: string;
  time_slot: string | null;
}

interface OrderPreview {
  order_number: string;
  customer_name: string;
  branch: string;
  total: number;
  items_count: number;
  email: string | null;
  booked_slot: BookedSlot | null;
}

interface Availability {
  limits: Record<string, number>;
  counts: Record<string, Record<string, number>>;
}

function formatBookedDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-ZA', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
}

function toLocalDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const LOCATIONS: LocationConfig[] = [
  {
    id: 'durban',
    name: 'Durban',
    address: '1271 Umgeni Road',
    datesLabel: 'January 11 - 30, 2027',
    hoursLabel: 'Mon-Fri 9am-4:15pm · Sat 9am-1:30pm',
    available: true,
  },
  {
    id: 'pmb',
    name: 'Pietermaritzburg',
    address: 'Address sent via WhatsApp',
    datesLabel: 'January 16 & 23, 2027',
    hoursLabel: 'Around 9:00am',
    available: true,
  },
  {
    id: 'tongaat',
    name: 'Tongaat',
    address: '',
    datesLabel: 'Date to be confirmed',
    hoursLabel: '',
    available: false,
  },
  {
    id: 'stanger',
    name: 'Stanger',
    address: '',
    datesLabel: 'Date to be confirmed',
    hoursLabel: '',
    available: false,
  },
];

function getDurbanDates(): Date[] {
  const dates: Date[] = [];
  for (let day = 11; day <= 30; day++) {
    const d = new Date(2027, 0, day);
    if (d.getDay() !== 0) dates.push(d);
  }
  return dates;
}

function getDurbanSlots(date: Date): string[] {
  return date.getDay() === 6
    ? ['9:00am - 12:00pm', '12:00pm - 1:30pm']
    : ['9:00am - 12:00pm', '12:00pm - 2:00pm', '2:00pm - 4:15pm'];
}

const PMB_DATES = [new Date(2027, 0, 16), new Date(2027, 0, 23)];

function fmt(d: Date) {
  return d.toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' });
}

function StepDot({ n, active, done }: { n: number; active: boolean; done: boolean }) {
  return (
    <div
      className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold border-2 transition-all duration-300 ${
        done
          ? 'bg-[#B80013] border-[#B80013] text-white'
          : active
          ? 'border-[#B80013] text-[#B80013]'
          : 'border-white/15 text-white/25'
      }`}
    >
      {done ? <Check size={10} /> : n}
    </div>
  );
}

function LeftPanel() {
  return (
    <div className="hidden md:block relative flex-[1.1] overflow-hidden">
      <Image
        src="/images/brand/one.JPG"
        alt=""
        fill
        className="object-cover"
        priority
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/50 to-black/15" />
      <div className="absolute inset-0 bg-gradient-to-r from-transparent to-black/30" />
      <div className="absolute bottom-0 left-0 p-12">
        <p className="text-[#B80013] text-[10px] uppercase tracking-[0.4em] font-bold mb-4">
          Ramadan 2027 · Collection
        </p>
        <h2
          className="text-5xl font-extrabold uppercase leading-[1.0] max-w-xs"
          style={{ fontFamily: 'var(--font-roboto-condensed)' }}
        >
          Schedule<br />Your<br />Collection.
        </h2>
        <p className="text-white/45 text-sm mt-4 max-w-xs leading-relaxed">
          Choose your nearest collection point and lock in a date and time slot.
        </p>
      </div>
    </div>
  );
}

export default function SchedulePage() {
  const [step, setStep]               = useState(1);
  const [orderNumber, setOrderNumber] = useState('');
  const [orderPreview, setOrderPreview] = useState<OrderPreview | null>(null);
  const [verifying, setVerifying]     = useState(false);
  const [location, setLocation]       = useState<LocationId | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [submitted, setSubmitted]     = useState(false);
  const [loading, setLoading]         = useState(false);
  const [apiError, setApiError]       = useState<string | null>(null);
  const [availability, setAvailability] = useState<Availability | null>(null);

  const durbanDates = useMemo(() => getDurbanDates(), []);
  const slots       = useMemo(() => (selectedDate ? getDurbanSlots(selectedDate) : []), [selectedDate]);

  useEffect(() => {
    fetch('/api/collection-availability')
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data?.limits) setAvailability(data); })
      .catch(() => {});
  }, []);

  function isDateFull(loc: LocationId, d: Date): boolean {
    if (!availability) return false;
    const limit = availability.limits[loc];
    if (!limit) return false;
    const count = availability.counts[loc]?.[toLocalDateString(d)] ?? 0;
    return count >= limit;
  }

  async function handleNext() {
    // Step 1 — first click verifies the order, second click advances
    if (step === 1) {
      if (!orderPreview) {
        setVerifying(true);
        setApiError(null);
        try {
          const res = await fetch(
            `/api/schedule-collection?order_number=${encodeURIComponent(orderNumber.trim())}`
          );
          const data = await res.json();
          if (!res.ok) {
            setApiError(data.error || 'Order not found. Please check and try again.');
            return;
          }
          setOrderPreview(data as OrderPreview);
        } catch {
          setApiError('Network error. Please check your connection and try again.');
        } finally {
          setVerifying(false);
        }
        return;
      }
      setApiError(null);
      setStep(2);
      return;
    }

    // Step 3 — submit booking
    if (step === 3) {
      setLoading(true);
      setApiError(null);
      try {
        const res = await fetch('/api/schedule-collection', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            order_number:    orderPreview?.order_number ?? orderNumber.trim(),
            location,
            collection_date: toLocalDateString(selectedDate!),
            time_slot:       selectedSlot ?? null,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setApiError(data.error || 'Something went wrong. Please try again.');
          return;
        }
        setSubmitted(true);
      } catch {
        setApiError('Network error. Please check your connection and try again.');
      } finally {
        setLoading(false);
      }
      return;
    }

    setApiError(null);
    setStep(s => s + 1);
  }

  function handleBack() {
    setApiError(null);
    if (step === 2) { setLocation(null); setSelectedDate(null); setSelectedSlot(null); }
    if (step === 3) { setSelectedDate(null); setSelectedSlot(null); }
    setStep(s => s - 1);
  }

  function canProceed() {
    if (step === 1) {
      if (!orderPreview) return orderNumber.trim().length >= 3;
      return !orderPreview.booked_slot;
    }
    if (step === 2) return location !== null;
    if (step === 3) {
      if (location === 'durban') return selectedDate !== null && selectedSlot !== null;
      if (location === 'pmb')    return selectedDate !== null;
    }
    return false;
  }

  const selectedLocation = LOCATIONS.find(l => l.id === location);

  if (submitted && selectedLocation && selectedDate) {
    return (
      <SuccessScreen
        orderNumber={orderPreview?.order_number ?? orderNumber}
        location={selectedLocation}
        date={selectedDate}
        slot={selectedSlot}
        email={orderPreview?.email ?? null}
      />
    );
  }

  const isBusy = loading || verifying;
  const btnLabel = verifying
    ? 'Verifying...'
    : loading
    ? 'Confirming...'
    : step === 3
    ? 'Confirm Booking'
    : orderPreview?.booked_slot
    ? 'Slot Already Booked'
    : orderPreview
    ? 'Continue to Location'
    : 'Continue';

  return (
    <main className="min-h-screen flex bg-[#0d0d0d] text-white">
      <LeftPanel />

      <div className="flex-1 flex flex-col px-8 sm:px-14 md:px-16 lg:px-20 py-12 overflow-y-auto">
        <Link href="/" className="inline-block mb-auto pb-12 shrink-0">
          <Image
            src="/images/logo-dark.png"
            alt="Amal Foods"
            width={130}
            height={45}
            className="h-9 w-auto"
          />
        </Link>

        <div className="max-w-sm w-full mb-auto">
          {/* Mobile-only heading */}
          <div className="md:hidden mb-8">
            <p className="text-[#B80013] text-[10px] uppercase tracking-[0.4em] font-bold mb-3">
              Ramadan 2027 · Collection
            </p>
            <h1
              className="text-4xl font-extrabold uppercase leading-[1.0]"
              style={{ fontFamily: 'var(--font-roboto-condensed)' }}
            >
              Schedule Your<br />
              <span className="text-[#B80013]">Collection.</span>
            </h1>
          </div>

          {/* Step tracker */}
          <div className="flex items-start mb-10">
            {(['Order No.', 'Location', 'Date & Time'] as const).map((label, i) => (
              <div key={i} className="flex items-start flex-1 last:flex-none">
                <div className="flex flex-col items-center gap-1.5">
                  <StepDot n={i + 1} active={step === i + 1} done={step > i + 1} />
                  <span
                    className={`text-[7px] uppercase tracking-[0.25em] font-bold whitespace-nowrap transition-colors ${
                      step === i + 1 ? 'text-white' : step > i + 1 ? 'text-[#B80013]' : 'text-white/20'
                    }`}
                  >
                    {label}
                  </span>
                </div>
                {i < 2 && (
                  <div
                    className={`flex-1 h-px mx-2 mt-3 transition-colors duration-300 ${
                      step > i + 1 ? 'bg-[#B80013]/50' : 'bg-white/10'
                    }`}
                  />
                )}
              </div>
            ))}
          </div>

          {/* Form steps */}
          <AnimatePresence mode="wait">

            {/* Step 1 — Order number + preview */}
            {step === 1 && (
              <motion.div
                key="s1"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -16 }}
                transition={{ duration: 0.22 }}
              >
                <h1
                  className="text-4xl font-extrabold uppercase leading-[1.0] mb-2"
                  style={{ fontFamily: 'var(--font-roboto-condensed)' }}
                >
                  Your Order<br />Number.
                </h1>
                <p className="text-white/35 text-sm mb-8 leading-relaxed">
                  Enter the order number from your confirmation.
                </p>

                <div className="flex flex-col gap-2">
                  <label className="text-[10px] uppercase tracking-[0.3em] text-white/35 font-bold">
                    Order Number
                  </label>
                  <input
                    type="text"
                    value={orderNumber}
                    onChange={e => {
                      setOrderNumber(e.target.value);
                      if (orderPreview) { setOrderPreview(null); setApiError(null); }
                    }}
                    onKeyDown={e => e.key === 'Enter' && canProceed() && !isBusy && handleNext()}
                    placeholder="e.g. Amal26#5790"
                    className="bg-transparent border-b border-white/12 focus:border-[#B80013] pb-3 text-white text-sm placeholder-white/20 outline-none transition-colors duration-200 uppercase tracking-widest"
                    style={{ fontFamily: 'var(--font-roboto-condensed)' }}
                    autoFocus
                  />
                </div>

                {/* Order preview card */}
                <AnimatePresence>
                  {orderPreview && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.2 }}
                      className="mt-6 border border-green-500/25 bg-green-500/[0.06] rounded-2xl p-5"
                    >
                      <p className="flex items-center gap-1.5 text-green-400 text-[9px] uppercase tracking-[0.35em] font-bold mb-4">
                        <span className="w-4 h-4 rounded-full bg-green-500 flex items-center justify-center shrink-0">
                          <Check size={8} />
                        </span>
                        Order Found
                      </p>
                      <p
                        className="font-extrabold text-lg leading-none mb-1 text-white"
                        style={{ fontFamily: 'var(--font-roboto-condensed)' }}
                      >
                        {orderPreview.order_number}
                      </p>
                      <p className="text-white/60 text-sm mb-1">{orderPreview.customer_name}</p>
                      <p className="text-white/30 text-xs">
                        {orderPreview.branch}
                        {' · '}
                        {orderPreview.items_count} item{orderPreview.items_count !== 1 ? 's' : ''}
                        {' · '}
                        R{Number(orderPreview.total).toLocaleString('en-ZA', { minimumFractionDigits: 2 })}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Booked slot card — shown if order already has a booking */}
                <AnimatePresence>
                  {orderPreview?.booked_slot && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.2, delay: 0.1 }}
                      className="mt-3 border border-[#B80013]/30 bg-[#B80013]/[0.06] rounded-2xl p-5"
                    >
                      <p className="text-[#B80013] text-[9px] uppercase tracking-[0.35em] font-bold mb-4">
                        Slot Already Booked
                      </p>
                      <div className="space-y-2.5">
                        <SummaryRow
                          label="Location"
                          value={LOCATIONS.find(l => l.id === orderPreview.booked_slot!.location)?.name ?? orderPreview.booked_slot.location}
                        />
                        <SummaryRow
                          label="Date"
                          value={formatBookedDate(orderPreview.booked_slot.collection_date)}
                        />
                        <SummaryRow
                          label="Time"
                          value={orderPreview.booked_slot.time_slot ?? 'Around 9:00am'}
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            )}

            {/* Step 2 — Location */}
            {step === 2 && (
              <motion.div
                key="s2"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -16 }}
                transition={{ duration: 0.22 }}
              >
                <h1
                  className="text-4xl font-extrabold uppercase leading-[1.0] mb-2"
                  style={{ fontFamily: 'var(--font-roboto-condensed)' }}
                >
                  Choose Your<br />Location.
                </h1>
                <p className="text-white/35 text-sm mb-10 leading-relaxed">
                  Select the collection point closest to you.
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {LOCATIONS.map(loc => (
                    <button
                      key={loc.id}
                      onClick={() => loc.available && setLocation(loc.id)}
                      disabled={!loc.available}
                      className={`text-left p-4 rounded-2xl border transition-all duration-200 ${
                        !loc.available
                          ? 'border-white/5 opacity-30 cursor-not-allowed'
                          : location === loc.id
                          ? 'border-[#B80013] bg-[#B80013]/8'
                          : 'border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-start justify-between mb-2.5">
                        <span
                          className="font-extrabold text-sm uppercase"
                          style={{ fontFamily: 'var(--font-roboto-condensed)' }}
                        >
                          {loc.name}
                        </span>
                        {!loc.available ? (
                          <span className="text-[7px] uppercase tracking-widest text-white/25 border border-white/10 rounded px-1 py-0.5">
                            TBC
                          </span>
                        ) : location === loc.id ? (
                          <div className="w-4 h-4 rounded-full bg-[#B80013] flex items-center justify-center shrink-0">
                            <Check size={8} />
                          </div>
                        ) : null}
                      </div>
                      {loc.address && (
                        <div className="flex items-start gap-1 mb-1.5">
                          <MapPin size={9} className="text-[#B80013] mt-0.5 shrink-0" />
                          <span className="text-white/40 text-[10px] leading-tight">{loc.address}</span>
                        </div>
                      )}
                      <div className="flex items-start gap-1 mb-1">
                        <CalendarDays size={9} className="text-[#B80013] mt-0.5 shrink-0" />
                        <span className="text-white/40 text-[10px] leading-tight">{loc.datesLabel}</span>
                      </div>
                      {loc.hoursLabel && (
                        <div className="flex items-start gap-1">
                          <Clock size={9} className="text-[#B80013] mt-0.5 shrink-0" />
                          <span className="text-white/40 text-[10px] leading-tight">{loc.hoursLabel}</span>
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </motion.div>
            )}

            {/* Step 3 — Durban: date + time slot */}
            {step === 3 && location === 'durban' && (
              <motion.div
                key="s3-durban"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -16 }}
                transition={{ duration: 0.22 }}
                className="space-y-6"
              >
                <div>
                  <h1
                    className="text-4xl font-extrabold uppercase leading-[1.0] mb-2"
                    style={{ fontFamily: 'var(--font-roboto-condensed)' }}
                  >
                    Date &amp;<br />Time Slot.
                  </h1>
                  <p className="text-white/35 text-sm leading-relaxed">
                    Pick your collection date, then choose a time window.
                  </p>
                </div>

                {/* Date grid */}
                <div>
                  <label className="text-[10px] uppercase tracking-[0.3em] text-white/35 font-bold block mb-3">
                    Select Date - January 2027
                  </label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {durbanDates.map((d, i) => {
                      const sel = selectedDate?.toDateString() === d.toDateString();
                      const full = isDateFull('durban', d);
                      return (
                        <button
                          key={i}
                          disabled={full}
                          onClick={() => { if (!full) { setSelectedDate(d); setSelectedSlot(null); } }}
                          className={`flex flex-col items-center py-2.5 rounded-xl border transition-all duration-150 ${
                            full
                              ? 'border-white/5 opacity-40 cursor-not-allowed text-white/30'
                              : sel
                              ? 'border-[#B80013] bg-[#B80013]/12 text-white'
                              : 'border-white/10 hover:border-white/25 text-white/50'
                          }`}
                        >
                          <span className={`text-[7px] uppercase tracking-wide mb-0.5 ${full ? 'text-[#B80013]/60' : sel ? 'text-[#B80013]' : 'text-white/25'}`}>
                            {full ? 'Full' : d.toLocaleDateString('en-ZA', { weekday: 'short' })}
                          </span>
                          <span
                            className="font-extrabold text-sm leading-none"
                            style={{ fontFamily: 'var(--font-roboto-condensed)' }}
                          >
                            {d.getDate()}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Time slots */}
                <AnimatePresence>
                  {selectedDate && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                    >
                      <label className="text-[10px] uppercase tracking-[0.3em] text-white/35 font-bold block mb-3">
                        Select Time Slot
                      </label>
                      <div className="flex flex-col gap-2">
                        {slots.map(slot => (
                          <button
                            key={slot}
                            onClick={() => setSelectedSlot(slot)}
                            className={`flex items-center justify-between px-4 py-3.5 rounded-xl border transition-all duration-150 ${
                              selectedSlot === slot
                                ? 'border-[#B80013] bg-[#B80013]/10'
                                : 'border-white/10 hover:border-white/25'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <Clock size={12} className={selectedSlot === slot ? 'text-[#B80013]' : 'text-white/25'} />
                              <span
                                className="font-bold text-sm"
                                style={{ fontFamily: 'var(--font-roboto-condensed)' }}
                              >
                                {slot}
                              </span>
                            </div>
                            {selectedSlot === slot && <Check size={13} className="text-[#B80013]" />}
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            )}

            {/* Step 3 — PMB: date selection */}
            {step === 3 && location === 'pmb' && (
              <motion.div
                key="s3-pmb"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -16 }}
                transition={{ duration: 0.22 }}
              >
                <h1
                  className="text-4xl font-extrabold uppercase leading-[1.0] mb-2"
                  style={{ fontFamily: 'var(--font-roboto-condensed)' }}
                >
                  Choose Your<br />Date.
                </h1>
                <p className="text-white/35 text-sm mb-2 leading-relaxed">
                  Two collection dates available for PMB.
                </p>
                <p className="text-white/25 text-xs border-l border-[#B80013]/30 pl-3 mb-8 leading-relaxed">
                  Time is around 9:00am depending on driver arrival. Exact address confirmed via WhatsApp.
                </p>
                <div className="grid grid-cols-2 gap-3 mb-6">
                  {PMB_DATES.map((d, i) => {
                    const sel = selectedDate?.toDateString() === d.toDateString();
                    const full = isDateFull('pmb', d);
                    return (
                      <button
                        key={i}
                        disabled={full}
                        onClick={() => { if (!full) setSelectedDate(d); }}
                        className={`flex flex-col items-center py-8 px-3 rounded-2xl border transition-all duration-150 ${
                          full
                            ? 'border-white/5 opacity-40 cursor-not-allowed'
                            : sel
                            ? 'border-[#B80013] bg-[#B80013]/10'
                            : 'border-white/10 hover:border-white/20'
                        }`}
                      >
                        <span className={`text-[9px] uppercase tracking-widest mb-2 ${full ? 'text-[#B80013]/60' : sel ? 'text-[#B80013]' : 'text-white/30'}`}>
                          {full ? 'Fully Booked' : d.toLocaleDateString('en-ZA', { weekday: 'long' })}
                        </span>
                        <span
                          className="font-extrabold text-2xl leading-none"
                          style={{ fontFamily: 'var(--font-roboto-condensed)' }}
                        >
                          Jan {d.getDate()}
                        </span>
                        {sel && !full && <Check size={14} className="text-[#B80013] mt-3" />}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-start gap-2 border border-white/5 rounded-xl p-3.5">
                  <MapPin size={11} className="text-[#B80013]/50 mt-0.5 shrink-0" />
                  <span className="text-white/25 text-xs leading-relaxed">
                    Collection address is sent to clients via WhatsApp before the selected date.
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Navigation */}
          {apiError && (
            <p className="mt-8 text-[#B80013] text-xs leading-relaxed border-l border-[#B80013]/40 pl-3">
              {apiError}
            </p>
          )}
          <div className="flex items-center justify-between mt-6">
            {step > 1 ? (
              <button
                onClick={handleBack}
                disabled={isBusy}
                className="flex items-center gap-2 text-white/30 hover:text-white text-xs font-bold uppercase tracking-wide transition-colors disabled:opacity-30"
              >
                <ChevronLeft size={14} /> Back
              </button>
            ) : (
              <Link
                href="/"
                className="flex items-center gap-2 text-white/30 hover:text-white text-xs font-bold uppercase tracking-wide transition-colors"
              >
                <ChevronLeft size={14} /> Home
              </Link>
            )}
            <button
              onClick={handleNext}
              disabled={!canProceed() || isBusy}
              className="flex items-center gap-2 px-8 py-3.5 bg-[#B80013] hover:bg-[#a20010] text-white rounded-full font-bold uppercase text-[11px] tracking-widest transition-all duration-200 disabled:opacity-25 disabled:cursor-not-allowed"
            >
              {btnLabel}
              {!isBusy && <ChevronRight size={14} />}
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}

function SuccessScreen({
  orderNumber,
  location,
  date,
  slot,
  email,
}: {
  orderNumber: string;
  location: LocationConfig;
  date: Date;
  slot: string | null;
  email: string | null;
}) {
  return (
    <main className="min-h-screen flex bg-[#0d0d0d] text-white">
      <LeftPanel />

      <div className="flex-1 flex flex-col px-8 sm:px-14 md:px-16 lg:px-20 py-12">
        <Link href="/" className="inline-block mb-auto pb-12 shrink-0">
          <Image
            src="/images/logo-dark.png"
            alt="Amal Foods"
            width={130}
            height={45}
            className="h-9 w-auto"
          />
        </Link>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="max-w-sm w-full mb-auto"
        >
          <div className="w-12 h-12 rounded-full bg-[#B80013]/15 border border-[#B80013]/40 flex items-center justify-center mb-8">
            <Check size={22} className="text-[#B80013]" />
          </div>
          <p className="text-[#B80013] text-[10px] uppercase tracking-[0.4em] font-bold mb-3">
            Booking Confirmed
          </p>
          <h1
            className="text-4xl font-extrabold uppercase leading-[1.0] mb-8"
            style={{ fontFamily: 'var(--font-roboto-condensed)' }}
          >
            You&apos;re<br />All Set.
          </h1>

          <div className="space-y-4 border-t border-white/8 pt-6 mb-6">
            <SummaryRow label="Order No." value={orderNumber} />
            <SummaryRow label="Location" value={location.name} />
            {location.address && location.id !== 'pmb' && (
              <SummaryRow label="Address" value={location.address} />
            )}
            <SummaryRow label="Date" value={fmt(date)} />
            {slot && <SummaryRow label="Time Slot" value={slot} />}
            {location.id === 'pmb' && <SummaryRow label="Time" value="Around 9:00am" />}
          </div>

          {location.id === 'pmb' && (
            <p className="text-white/25 text-xs border-l border-[#B80013]/30 pl-3 mb-6 leading-relaxed">
              Your collection point address will be confirmed via WhatsApp before your chosen date.
            </p>
          )}

          {email ? (
            <p className="text-white/25 text-xs border-l border-white/10 pl-3 mb-8 leading-relaxed">
              A confirmation email has been sent to <span className="text-white/50">{email}</span>.
              If it doesn&apos;t arrive, you can check your booking any time by entering your order number
              on the <Link href="/schedule" className="text-[#B80013]/80 hover:text-[#B80013] underline-offset-2 hover:underline">schedule page</Link>.
            </p>
          ) : (
            <p className="text-white/25 text-xs border-l border-white/10 pl-3 mb-8 leading-relaxed">
              Please save your order number — you can check your booking any time by entering it
              on the <Link href="/schedule" className="text-[#B80013]/80 hover:text-[#B80013] underline-offset-2 hover:underline">schedule page</Link>.
            </p>
          )}

          <Link
            href="/"
            className="flex items-center justify-center gap-2 w-full py-4 border border-white/15 text-white/60 rounded-full font-bold uppercase text-[11px] tracking-widest hover:border-white/40 hover:text-white transition-all duration-200"
          >
            Back to Home
          </Link>
        </motion.div>
      </div>
    </main>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between items-baseline gap-4">
      <span className="text-white/30 text-[10px] uppercase tracking-widest shrink-0">{label}</span>
      <span className="font-bold text-sm text-right" style={{ fontFamily: 'var(--font-roboto-condensed)' }}>
        {value}
      </span>
    </div>
  );
}
