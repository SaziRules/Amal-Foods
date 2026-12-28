'use client';

import { useEffect, useState, useRef } from 'react';
import { motion } from 'framer-motion';
import Image from 'next/image';
import confetti from 'canvas-confetti';

const ORDER_DATE = new Date('2026-10-01T00:00:00');
const CLOSE_DATE = new Date('2026-11-16T00:00:00');
const NEXT_ORDER_DATE = new Date('2027-10-15T00:00:00');

function KenBurns({
  children,
  duration = 14,
  delay = 0,
  dx = 0,
  dy = 0,
}: {
  children: React.ReactNode;
  duration?: number;
  delay?: number;
  dx?: number;
  dy?: number;
}) {
  return (
    <motion.div
      className="absolute inset-0"
      animate={{ scale: [1, 1.08, 1], x: [0, dx, 0], y: [0, dy, 0] }}
      transition={{ duration, repeat: Infinity, ease: 'easeInOut', delay }}
    >
      {children}
    </motion.div>
  );
}

const TICKER =
  'SAMOOSAS  ·  PARATHAS  ·  SPRING ROLLS  ·  PIES  ·  PASTRIES  ·  MADE FRESH DAILY  ·  DURBAN BORN  ·  ';

export default function HomeHero() {
  const [timeLeft, setTimeLeft] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  const [phase, setPhase] = useState<'pre' | 'open' | 'closed'>('pre');
  const didConfetti = useRef(false);

  useEffect(() => {
    if (phase !== 'closed' || didConfetti.current) return;
    didConfetti.current = true;
    const end = Date.now() + 4500;
    (function frame() {
      confetti({
        particleCount: 12,
        angle: 60,
        spread: 40,
        startVelocity: 75,
        origin: { x: 0, y: 0.65 },
        colors: ['#B80013', '#ffffff', '#333333'],
      });
      confetti({
        particleCount: 12,
        angle: 120,
        spread: 40,
        startVelocity: 75,
        origin: { x: 1, y: 0.65 },
        colors: ['#B80013', '#ffffff', '#333333'],
      });
      if (Date.now() < end) requestAnimationFrame(frame);
    })();
  }, [phase]);

  useEffect(() => {
    function tick() {
      const now = Date.now();
      if (now < ORDER_DATE.getTime()) {
        const dist = ORDER_DATE.getTime() - now;
        setPhase('pre');
        setTimeLeft({
          days:    Math.floor(dist / 86400000),
          hours:   Math.floor((dist / 3600000) % 24),
          minutes: Math.floor((dist / 60000) % 60),
          seconds: Math.floor((dist / 1000) % 60),
        });
      } else if (now < CLOSE_DATE.getTime()) {
        const dist = CLOSE_DATE.getTime() - now;
        setPhase('open');
        setTimeLeft({
          days:    Math.floor(dist / 86400000),
          hours:   Math.floor((dist / 3600000) % 24),
          minutes: Math.floor((dist / 60000) % 60),
          seconds: Math.floor((dist / 1000) % 60),
        });
      } else {
        const dist = NEXT_ORDER_DATE.getTime() - now;
        setPhase('closed');
        setTimeLeft({
          days:    Math.floor(dist / 86400000),
          hours:   Math.floor((dist / 3600000) % 24),
          minutes: Math.floor((dist / 60000) % 60),
          seconds: Math.floor((dist / 1000) % 60),
        });
      }
    }
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <section className="relative h-dvh md:h-screen overflow-hidden bg-[#0b0b0b] text-white flex flex-col">
      <style>{`
        @media (max-width: 1535px) {
          [data-hero-panel-2] {
            transform: rotateY(7deg) translateY(0) !important;
          }
        }
      `}</style>
      {/* Content + visual layer — takes all available space above the ticker */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row relative overflow-hidden">
      {/* LEFT CONTENT */}
      <div className="flex-1 flex flex-col justify-end md:justify-center pt-32 pb-20 md:pt-24 md:pb-4 2xl:py-0 relative z-10">
        <motion.div
          initial={{ opacity: 0, x: -50 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 1 }}
          className="w-full max-w-[900px] pt-10 md:pt-0 2xl:pt-10"
        >
          {phase === 'closed' ? (
            /* ── SEASON CLOSED: collection scheduling messaging ── */
            <>
              <div className="px-6 sm:px-12 lg:px-10 xl:px-14 2xl:px-24">
                <div className="flex items-center gap-3 mb-4 2xl:mb-6">
                  <span className="w-6 h-px bg-[#B80013]" />
                  <p className="text-[#B80013] text-xs uppercase tracking-[0.4em] font-bold">
                    Collection Open · January 2027
                  </p>
                </div>
                <h1
                  className="uppercase font-extrabold leading-[1.0] text-[2.6rem] sm:text-[3.5rem] md:text-[2.8rem] lg:text-[3.4rem] xl:text-[3.9rem] 2xl:text-[5rem]"
                  style={{ fontFamily: 'var(--font-roboto-condensed)', letterSpacing: '1px' }}
                >
                  <span className="block whitespace-nowrap">Orders Ready.</span>
                  <span className="block whitespace-nowrap text-[#B80013]">Schedule Now.</span>
                </h1>
                <p className="mt-4 2xl:mt-6 border-l border-[#B80013]/35 pl-4 text-white/65 text-[0.9rem] md:text-[0.95rem] 2xl:text-[1rem] leading-relaxed max-w-xl">
                  Ordering is closed for this season. Book your collection slot now and choose a date and time that works for you.
                </p>

                <p className="text-white/35 text-[10px] uppercase tracking-[0.3em] font-bold mt-5 2xl:mt-8 mb-3">
                  Next season opens in
                </p>
                <div className="flex items-stretch gap-2">
                  {[
                    { label: 'Days',    value: timeLeft.days    },
                    { label: 'Hours',   value: timeLeft.hours   },
                    { label: 'Minutes', value: timeLeft.minutes },
                    { label: 'Seconds', value: timeLeft.seconds },
                  ].map((u, i) => (
                    <div
                      key={i}
                      className="flex flex-col items-center justify-center gap-1 px-3 py-2 2xl:px-4 2xl:py-3 rounded-2xl border border-white/10 bg-black/40 backdrop-blur-sm min-w-[60px] sm:min-w-[72px]"
                    >
                      <div
                        className="text-2xl sm:text-3xl 2xl:text-4xl font-extrabold text-white leading-none tabular-nums"
                        style={{ fontFamily: 'var(--font-roboto-condensed)' }}
                      >
                        {String(u.value).padStart(2, '0')}
                      </div>
                      <div className="text-[#B80013] text-[8px] uppercase tracking-[0.35em] font-bold">
                        {u.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-5 2xl:mt-8 flex flex-col gap-3 px-6 sm:px-12 lg:px-10 xl:px-14 2xl:px-24 md:flex-row md:gap-3 2xl:md:gap-4">
                <a href="/schedule" className="block w-full md:w-auto text-center px-6 lg:px-7 2xl:px-10 py-3 2xl:py-3.5 bg-[#B80013] text-white rounded-full font-bold uppercase text-sm tracking-wide hover:bg-[#a20010] transition-all duration-200 whitespace-nowrap">
                  Schedule Collection
                </a>
                <a href="/customer/dashboard" className="block w-full md:w-auto text-center px-6 lg:px-7 2xl:px-10 py-3 2xl:py-3.5 border border-white/25 text-white/80 rounded-full font-bold uppercase text-sm tracking-wide hover:border-white/60 hover:text-white transition-all duration-200 whitespace-nowrap">
                  Track Orders
                </a>
              </div>
            </>
          ) : (
            /* ── PRE-LAUNCH & ORDERS OPEN: countdown messaging ── */
            <>
              <div className="px-6 sm:px-12 lg:px-10 xl:px-14 2xl:px-24">
                <div className="flex items-center gap-3 mb-4 2xl:mb-6">
                  <span className="w-6 h-px bg-[#B80013]" />
                  <p className="text-[#B80013] text-xs uppercase tracking-[0.4em] font-bold">
                    {phase === 'open' ? 'Orders Close · 15 November 2026' : 'Orders Opening · 1 October 2026'}
                  </p>
                </div>

                <h1
                  className="uppercase font-extrabold leading-[1.0] text-[2.6rem] sm:text-[3.5rem] md:text-[2.8rem] lg:text-[3.4rem] xl:text-[3.9rem] 2xl:text-[5rem]"
                  style={{ fontFamily: 'var(--font-roboto-condensed)', letterSpacing: '1px' }}
                >
                  {phase === 'open' ? (
                    <>
                      <span className="block whitespace-nowrap">Ramadaan Orders</span>
                      <span className="block text-[#B80013]">Are Open Now.</span>
                      <span className="block whitespace-nowrap">Don&apos;t Miss Out.</span>
                    </>
                  ) : (
                    <>
                      The Wait Is
                      <span className="block text-[#B80013]">Almost Over.</span>
                      <span className="block whitespace-nowrap">Orders Open Soon.</span>
                    </>
                  )}
                </h1>

                {/* Countdown */}
                <p className="text-white/35 text-[10px] uppercase tracking-[0.3em] font-bold mt-5 2xl:mt-8 mb-3">
                  {phase === 'open' ? 'Orders close in' : 'Orders open in'}
                </p>
                <div className="flex items-stretch gap-2">
                  {[
                    { label: 'Days',    value: timeLeft.days    },
                    { label: 'Hours',   value: timeLeft.hours   },
                    { label: 'Minutes', value: timeLeft.minutes },
                    { label: 'Seconds', value: timeLeft.seconds },
                  ].map((u, i) => (
                    <div
                      key={i}
                      className="flex flex-col items-center justify-center gap-1 px-3 py-2 2xl:px-4 2xl:py-3 rounded-2xl border border-white/10 bg-black/40 backdrop-blur-sm min-w-[60px] sm:min-w-[72px]"
                    >
                      <div
                        className="text-2xl sm:text-3xl 2xl:text-4xl font-extrabold text-white leading-none tabular-nums"
                        style={{ fontFamily: 'var(--font-roboto-condensed)' }}
                      >
                        {String(u.value).padStart(2, '0')}
                      </div>
                      <div className="text-[#B80013] text-[8px] uppercase tracking-[0.35em] font-bold">
                        {u.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-5 2xl:mt-8 flex flex-col gap-3 px-6 sm:px-12 lg:px-10 xl:px-14 2xl:px-24 md:flex-row md:gap-3 2xl:md:gap-4">
                <a href="/products" className="block w-full md:w-auto text-center px-6 lg:px-7 2xl:px-10 py-3 2xl:py-3.5 bg-[#B80013] text-white rounded-full font-bold uppercase text-sm tracking-wide hover:bg-[#a20010] transition-all duration-200 whitespace-nowrap">
                  {phase === 'open' ? 'Order Now' : 'Explore Range'}
                </a>
                <a href="/about" className="block w-full md:w-auto text-center px-6 lg:px-7 2xl:px-10 py-3 2xl:py-3.5 border border-white/25 text-white/90 rounded-full font-bold uppercase text-sm tracking-wide hover:border-white/60 hover:text-white transition-all duration-200 whitespace-nowrap">
                  Our Story
                </a>
              </div>
            </>
          )}
        </motion.div>
      </div>

      {/* RIGHT VISUAL COLLAGE */}
      <div
        className="hidden md:flex flex-[1.25] gap-3 h-full p-4 pr-1 2xl:pr-4 overflow-hidden"
        style={{ perspective: '2000px' }}
      >
        {/* PANEL 1 — angled left */}
        <motion.div
          className="flex-1 flex flex-col gap-3 h-full"
          style={{ transform: 'rotateY(-7deg)', transformOrigin: 'right center' }}
          initial={{ opacity: 0, x: 40 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.9, delay: 0.1 }}
        >
          <div className="relative flex-[5] rounded-2xl overflow-hidden">
            <video
              src="/videos/hero1.mp4"
              autoPlay
              muted
              loop
              playsInline
              className="absolute inset-0 object-cover w-full h-full"
            />
            <div className="absolute inset-0 bg-black/10 z-10" />
          </div>

          <div className="relative flex-[3] rounded-2xl overflow-hidden">
            <KenBurns duration={13} dy={-10}>
              <Image src="/images/brand/one.JPG" alt="Amal Foods samoosas golden and crispy" fill sizes="25vw" className="object-cover" priority />
            </KenBurns>
            <div className="absolute inset-0 bg-gradient-to-b from-black/30 to-transparent z-10" />
          </div>

          <div className="relative flex-[3] rounded-2xl overflow-hidden">
            <KenBurns duration={16} dy={10} delay={4}>
              <Image src="/images/brand/two.JPG" alt="Amal Foods freshly made pastries" fill sizes="25vw" className="object-cover" priority />
            </KenBurns>
            <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent z-10" />
          </div>
        </motion.div>

        {/* PANEL 2 — angled right, staggered down */}
        <motion.div
          data-hero-panel-2
          className="flex-1 flex flex-col gap-3"
          style={{
            transform: 'rotateY(7deg) translateY(14%)',
            transformOrigin: 'left center',
            height: '100%',
          }}
          initial={{ opacity: 0, x: 60 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.9, delay: 0.25 }}
        >
          <div className="hidden 2xl:block relative 2xl:flex-[3] rounded-2xl overflow-hidden">
            <KenBurns duration={15} dx={-10} delay={2}>
              <Image src="/images/brand/three.JPG" alt="Amal Foods handcrafted spring rolls" fill sizes="25vw" className="object-cover" />
            </KenBurns>
            <div className="absolute inset-0 bg-gradient-to-b from-black/30 to-transparent z-10" />
          </div>

          <div className="relative flex-[3] rounded-2xl overflow-hidden">
            <KenBurns duration={12} dx={10} delay={6}>
              <Image src="/images/brand/four.JPG" alt="Amal Foods parathas soft and flaky" fill sizes="25vw" className="object-cover" />
            </KenBurns>
            <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent z-10" />
          </div>

          <div className="relative flex-[5] rounded-2xl overflow-hidden">
            <video
              src="/videos/hero3.mp4"
              autoPlay
              muted
              loop
              playsInline
              className="absolute inset-0 object-cover w-full h-full"
            />
            <div className="absolute inset-0 bg-black/10 z-10" />
          </div>
        </motion.div>
      </div>

      {/* Mobile background image */}
      <div className="absolute inset-0 md:hidden" style={{ minHeight: '100dvh' }}>
        <Image
          src="/images/brand/one.JPG"
          alt="Amal Foods samoosas golden and crispy"
          fill
          sizes="(max-width: 768px) 100vw, 1px"
          className="object-cover object-center"
          priority
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0b0b0b] via-[#0b0b0b]/75 to-black/50" />
      </div>

      {/* Background glow — sits under the right collage */}
      <div className="absolute bottom-0 right-0 w-[600px] h-[600px] bg-[#B80013]/20 blur-[220px] rounded-full pointer-events-none translate-x-1/4 translate-y-1/4" />

      </div>
      {/* Ticker strip — flex child, always at section bottom = viewport bottom */}
      <div className="relative z-20 bg-[#B80013] py-2.5 overflow-hidden shrink-0">
        <div className="animate-ticker">
          <span className="text-white text-[10px] font-bold uppercase tracking-[0.35em]">
            {TICKER}
          </span>
          <span className="text-white text-[10px] font-bold uppercase tracking-[0.35em]">
            {TICKER}
          </span>
        </div>
      </div>
    </section>
  );
}
