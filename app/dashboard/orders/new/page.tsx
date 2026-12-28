"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search, Plus, Minus, Loader2, Trash2, ChevronUp, ChevronDown,
  ShoppingCart, ArrowLeft, X, SlidersHorizontal,
} from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { client as sanity } from "@/sanity/lib/client";
import { urlFor } from "@/sanity/lib/image";
import DashboardShell from "@/components/dashboard/DashboardShell";
import CustomerDetailsModal from "@/components/CustomerDetailsModal.tsx";

/* ─────────── constants (mirrors /products) ─────────── */

const CATEGORY_LABELS: Record<string, string> = {
  samoosas:              "Samoosas",
  "spring-rolls":        "Spring Rolls",
  pies:                  "Pies",
  "rockets-and-pillows": "Rockets & Pillows",
  "ready-to-heat":       "Ready to Heat",
  haleem:                "Haleem",
  "frozen-meals":        "Frozen Meals",
  parathas:              "Parathas",
  vegetarian:            "Vegetarian",
  vegan:                 "Vegan",
};

const LABEL_DISPLAY: Record<string, string> = {
  new:             "New",
  crumbed:         "Crumbed",
  "ready-to-heat": "Ready to Heat",
  limited:         "Limited",
  seasonal:        "Seasonal",
};

const SORT_OPTIONS = [
  { value: "default",    label: "Featured"           },
  { value: "name-asc",   label: "Name: A → Z"        },
  { value: "name-desc",  label: "Name: Z → A"        },
  { value: "price-asc",  label: "Price: Low to High" },
  { value: "price-desc", label: "Price: High to Low" },
];

/* ─────────── types ─────────── */

type Region = "durban" | "joburg" | "capetown";

type Product = {
  _id: string;
  title: string;
  category: string;
  label: string | null;
  unit: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  image: any;
  pricing?: { durban?: number; joburg?: number };
};

interface OrderItem {
  product_id: string;
  title: string;
  price: number;
  quantity: number;
  unit: string;
}

/* ─────────── helpers ─────────── */

function getPrice(p: Product, region: Region): number | null {
  if (region === "joburg") return p.pricing?.joburg ?? p.pricing?.durban ?? null;
  return p.pricing?.durban ?? p.pricing?.joburg ?? null;
}

function branchToRegion(b: string): Region {
  const v = b.toLowerCase().trim();
  if (v === "joburg" || v === "johannesburg") return "joburg";
  if (v === "capetown" || v === "cape town") return "capetown";
  return "durban";
}

/* ─────────── sidebar sections ─────────── */

function SidebarSection({
  title, defaultOpen = true, children,
}: { title: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-white/[0.06] pb-5 mb-5">
      <button onClick={() => setOpen((v) => !v)} className="w-full flex items-center justify-between mb-3 group cursor-pointer">
        <span className="text-[10px] tracking-[0.3em] uppercase font-bold text-white/50 group-hover:text-white/75 transition-colors">
          {title}
        </span>
        {open ? <ChevronUp size={13} className="text-white/30" /> : <ChevronDown size={13} className="text-white/30" />}
      </button>
      {open && <div>{children}</div>}
    </div>
  );
}

function StaticSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-white/[0.06] pb-5 mb-5">
      <p className="text-[10px] tracking-[0.3em] uppercase font-bold text-white/50 mb-3">{title}</p>
      {children}
    </div>
  );
}

function PriceRangeSlider({
  min, max, value, onChange,
}: {
  min: number; max: number; value: [number, number]; onChange: (v: [number, number]) => void;
}) {
  const [lo, hi] = value;
  const range = max - min;
  const pct = (v: number) => (range > 0 ? ((v - min) / range) * 100 : 0);
  const loZIndex = pct(hi) - pct(lo) < 10 ? 5 : 3;

  return (
    <div className="px-1">
      <div className="relative" style={{ height: 28 }}>
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[3px] rounded-full bg-white/10" />
        <div
          className="absolute top-1/2 -translate-y-1/2 h-[3px] rounded-full bg-[#B80013]"
          style={{ left: `${pct(lo)}%`, right: `${100 - pct(hi)}%` }}
        />
        <input
          type="range" min={min} max={max} step={5} value={lo}
          onChange={(e) => onChange([Math.min(+e.target.value, hi - 5), hi])}
          className="price-range-input" style={{ zIndex: loZIndex }}
        />
        <input
          type="range" min={min} max={max} step={5} value={hi}
          onChange={(e) => onChange([lo, Math.max(+e.target.value, lo + 5)])}
          className="price-range-input" style={{ zIndex: 4 }}
        />
      </div>
      <div className="flex items-center justify-between mt-3">
        <span className="text-[10px] text-white/40 tabular-nums bg-white/[0.06] border border-white/10 rounded px-2.5 py-1">R{lo}</span>
        <div className="flex-1 mx-2 h-px bg-white/10" />
        <span className="text-[10px] text-white/40 tabular-nums bg-white/[0.06] border border-white/10 rounded px-2.5 py-1">R{hi}</span>
      </div>
    </div>
  );
}

interface SidebarProps {
  availableCategories: string[];
  categoryCounts: Record<string, number>;
  selectedCategories: string[];
  toggleCategory: (c: string) => void;
  availableLabels: string[];
  labelCounts: Record<string, number>;
  selectedLabels: string[];
  toggleLabel: (l: string) => void;
  priceInited: boolean;
  priceBounds: [number, number];
  priceRange: [number, number];
  setPriceRange: (v: [number, number]) => void;
  activeFilterCount: number;
  clearAll: () => void;
}

function SidebarFilters({
  availableCategories, categoryCounts, selectedCategories, toggleCategory,
  availableLabels, labelCounts, selectedLabels, toggleLabel,
  priceInited, priceBounds, priceRange, setPriceRange,
  activeFilterCount, clearAll,
}: SidebarProps) {
  return (
    <div>
      {availableCategories.length > 0 && (
        <SidebarSection title="Category">
          <div className="space-y-1">
            {availableCategories.map((cat) => {
              const active = selectedCategories.includes(cat);
              return (
                <div
                  key={cat}
                  onClick={() => toggleCategory(cat)}
                  className="flex items-center justify-between cursor-pointer group py-1.5 rounded-lg px-1 -mx-1 hover:bg-white/[0.04] transition-colors select-none"
                >
                  <div className="flex items-center gap-3">
                    <span className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-colors ${active ? "border-[#B80013] bg-[#B80013]" : "border-white/20 group-hover:border-white/40"}`}>
                      {active && (
                        <svg width="8" height="6" viewBox="0 0 8 6" fill="none">
                          <path d="M1 3l2 2 4-4" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </span>
                    <span className={`text-[11px] tracking-wide transition-colors ${active ? "text-white font-semibold" : "text-white/45 group-hover:text-white/70"}`}>
                      {CATEGORY_LABELS[cat]}
                    </span>
                  </div>
                  <span className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded transition-colors ${active ? "bg-[#B80013]/20 text-[#B80013]" : "bg-white/5 text-white/25"}`}>
                    {categoryCounts[cat] ?? 0}
                  </span>
                </div>
              );
            })}
          </div>
        </SidebarSection>
      )}

      {availableLabels.length > 0 && (
        <StaticSection title="Label">
          <div className="space-y-1">
            {availableLabels.map((lbl) => {
              const active = selectedLabels.includes(lbl);
              return (
                <div
                  key={lbl}
                  onClick={() => toggleLabel(lbl)}
                  className="flex items-center justify-between cursor-pointer group py-1.5 rounded-lg px-1 -mx-1 hover:bg-white/[0.04] transition-colors select-none"
                >
                  <div className="flex items-center gap-3">
                    <span className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-colors ${active ? "border-[#B80013] bg-[#B80013]" : "border-white/20 group-hover:border-white/40"}`}>
                      {active && (
                        <svg width="8" height="6" viewBox="0 0 8 6" fill="none">
                          <path d="M1 3l2 2 4-4" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </span>
                    <span className={`text-[11px] tracking-wide transition-colors ${active ? "text-white font-semibold" : "text-white/45 group-hover:text-white/70"}`}>
                      {LABEL_DISPLAY[lbl] ?? lbl}
                    </span>
                  </div>
                  <span className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded transition-colors ${active ? "bg-[#B80013]/20 text-[#B80013]" : "bg-white/5 text-white/25"}`}>
                    {labelCounts[lbl] ?? 0}
                  </span>
                </div>
              );
            })}
          </div>
        </StaticSection>
      )}

      {priceInited && priceBounds[1] > 0 && (
        <StaticSection title="Price Range">
          <PriceRangeSlider min={priceBounds[0]} max={priceBounds[1]} value={priceRange} onChange={setPriceRange} />
        </StaticSection>
      )}

      {activeFilterCount > 0 && (
        <button
          onClick={clearAll}
          className="w-full mt-2 py-2.5 rounded-full border border-white/15 text-white/45 text-[10px] uppercase tracking-[0.25em] font-bold hover:border-[#B80013] hover:text-[#B80013] transition-all duration-200 cursor-pointer"
        >
          Clear All Filters
        </button>
      )}
    </div>
  );
}

/* ─────────── product card (adapted from /products) ─────────── */

function ProductCard({
  product, region, inCartQty, onAdd, onSubtract,
}: {
  product: Product;
  region: Region;
  inCartQty: number;
  onAdd: () => void;
  onSubtract: () => void;
}) {
  const imgSrc = product.image
    ? urlFor(product.image).width(600).height(450).fit("crop").url()
    : null;
  const catLabel = CATEGORY_LABELS[product.category] ?? product.category;
  const price = getPrice(product, region);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className={`group flex flex-col rounded-[10px] overflow-hidden border transition-colors duration-200 bg-[#111111] ${inCartQty > 0 ? "border-[#B80013]/40" : "border-white/[0.07] hover:border-white/15"}`}
    >
      <div className="relative aspect-[2.4/1] overflow-hidden shrink-0">
        {imgSrc ? (
          <Image
            src={imgSrc} fill alt={product.title}
            className="object-cover group-hover:scale-[1.03] transition-transform duration-500"
            sizes="(max-width: 640px) 100vw, (max-width: 1280px) 33vw, 25vw"
          />
        ) : (
          <div
            className="absolute inset-0 flex items-end justify-end p-2.5"
            style={{ background: "linear-gradient(145deg, #B80013 0%, #960010 55%, #7a000d 100%)" }}
          >
            <span
              className="font-black uppercase leading-none text-black/20 select-none"
              style={{ fontFamily: "var(--font-roboto-condensed)", fontSize: 44 }}
            >
              {product.title.slice(0, 4).toUpperCase()}
            </span>
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/50 to-transparent pointer-events-none" />
        {product.label && (
          <span className="absolute top-2 left-2 text-[8px] font-bold uppercase tracking-[0.12em] bg-white/85 text-[#B80013] px-2 py-[3px] rounded-full">
            {LABEL_DISPLAY[product.label] ?? product.label}
          </span>
        )}
        {inCartQty > 0 && (
          <span className="absolute top-2 right-2 text-[10px] font-bold tabular-nums bg-[#B80013] text-white px-2 py-[2px] rounded-full">
            ×{inCartQty}
          </span>
        )}
      </div>

      <div className="px-3 py-2.5 flex flex-col gap-1.5 flex-1">
        <p className="text-[9px] text-white/35 uppercase tracking-[0.2em]">{catLabel}</p>
        <h3 className="text-white font-semibold text-[13px] leading-tight line-clamp-2">
          {product.title}
        </h3>
        {product.unit && (
          <p className="text-white/30 text-[10px] tracking-wide">{product.unit}</p>
        )}

        <div className="mt-auto pt-2 flex items-center justify-between gap-2">
          {price !== null ? (
            <span
              className="text-[16px] font-bold tabular-nums text-[#B80013] leading-none"
              style={{ fontFamily: "var(--font-heading)" }}
            >
              R{price}
            </span>
          ) : (
            <span className="text-white/25 text-[10px] uppercase tracking-widest">—</span>
          )}

          <div className="flex items-center gap-1 shrink-0">
            {inCartQty === 0 ? (
              <button
                onClick={onAdd}
                disabled={price === null}
                className="h-7 px-3 flex items-center justify-center rounded-[4px] bg-[#B80013] text-white text-[10px] font-medium uppercase tracking-[0.1em] transition hover:enabled:bg-[#a20010] cursor-pointer disabled:cursor-not-allowed disabled:opacity-25"
                style={{ fontFamily: "var(--font-heading)" }}
              >
                Add
              </button>
            ) : (
              <div className="flex items-center border border-white/[0.1] rounded-[4px]">
                <button
                  onClick={onSubtract}
                  disabled={price === null}
                  className="w-7 h-7 flex items-center justify-center text-white/60 hover:text-white transition cursor-pointer"
                >
                  <Minus size={11} />
                </button>
                <span className="text-[12px] font-semibold tabular-nums w-6 text-center leading-none text-white">
                  {inCartQty}
                </span>
                <button
                  onClick={onAdd}
                  disabled={price === null}
                  className="w-7 h-7 flex items-center justify-center text-white/60 hover:text-white transition cursor-pointer"
                >
                  <Plus size={11} />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

/* ─────────── page ─────────── */

export default function NewOrderPage() {
  const router = useRouter();

  /* auth + branch */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [user, setUser] = useState<any>(null);
  const [branch, setBranch] = useState<string | null>(null);

  /* products + filters */
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedLabels, setSelectedLabels]         = useState<string[]>([]);
  const [priceRange, setPriceRange]                 = useState<[number, number]>([0, 0]);
  const [priceInited, setPriceInited]               = useState(false);
  const [sort, setSort]                             = useState("default");
  const [searchQ, setSearchQ]                       = useState("");
  const [mobileFiltersOpen, setMobileFiltersOpen]   = useState(false);

  /* cart (local, independent of CartContext) */
  const [cart, setCart] = useState<OrderItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [showCustomerDetails, setShowCustomerDetails] = useState(false);

  const region: Region = branch ? branchToRegion(branch) : "durban";

  /* ── auth + branch fetch ── */
  useEffect(() => {
    (async () => {
      const { data: { user: u } } = await supabase.auth.getUser();
      if (!u) { router.replace("/dashboard/login"); return; }
      setUser(u);

      const { data: manager } = await supabase
        .from("managers")
        .select("branch")
        .eq("email", u.email)
        .single();

      if (!manager?.branch) {
        // Admin fell into the manager route — bounce them to the admin orders page.
        const { data: profile } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", u.id)
          .maybeSingle();
        if (profile?.role === "owner") { router.replace("/admin/orders"); return; }
        alert("Unable to determine branch for this manager.");
        router.replace("/dashboard/orders");
        return;
      }
      setBranch(manager.branch.trim());
    })();
  }, [router]);

  /* ── products ── */
  useEffect(() => {
    sanity
      .fetch<Product[]>(
        `*[_type == "product" && active == true && category != "internal-stock"]
          { _id, title, category, label, unit, image, pricing }
          | order(category asc, title asc)`
      )
      .then((data) => {
        setProducts(data);
        const prices = data
          .map((p) => getPrice(p, region))
          .filter((p): p is number => p !== null);
        if (prices.length) {
          const maxP = Math.ceil(Math.max(...prices) / 10) * 10;
          setPriceRange([0, maxP]);
          setPriceInited(true);
        }
      })
      .catch((err) => {
        console.error(err);
        alert("Failed to load products. Please try again.");
      })
      .finally(() => setLoadingProducts(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── derived ── */
  const priceBounds = useMemo<[number, number]>(() => {
    const prices = products.map((p) => getPrice(p, region)).filter((p): p is number => p !== null);
    if (!prices.length) return [0, 500];
    return [0, Math.ceil(Math.max(...prices) / 10) * 10];
  }, [products, region]);

  const categoryCounts = useMemo(() => {
    const c: Record<string, number> = {};
    products.forEach((p) => { c[p.category] = (c[p.category] ?? 0) + 1; });
    return c;
  }, [products]);

  const labelCounts = useMemo(() => {
    const c: Record<string, number> = {};
    products.forEach((p) => { if (p.label) c[p.label] = (c[p.label] ?? 0) + 1; });
    return c;
  }, [products]);

  const availableCategories = useMemo(
    () => Object.keys(categoryCounts)
      .filter((c) => CATEGORY_LABELS[c])
      .sort((a, b) => CATEGORY_LABELS[a].localeCompare(CATEGORY_LABELS[b])),
    [categoryCounts]
  );

  const availableLabels = useMemo(() => Object.keys(labelCounts), [labelCounts]);

  const filtered = useMemo(() => {
    let list = [...products];
    if (searchQ) list = list.filter((p) => p.title.toLowerCase().includes(searchQ));
    if (selectedCategories.length) list = list.filter((p) => selectedCategories.includes(p.category));
    if (selectedLabels.length) list = list.filter((p) => p.label !== null && selectedLabels.includes(p.label));
    if (priceInited) {
      list = list.filter((p) => {
        const price = getPrice(p, region);
        return price === null || (price >= priceRange[0] && price <= priceRange[1]);
      });
    }
    switch (sort) {
      case "name-asc":   return [...list].sort((a, b) => a.title.localeCompare(b.title));
      case "name-desc":  return [...list].sort((a, b) => b.title.localeCompare(a.title));
      case "price-asc":  return [...list].sort((a, b) => (getPrice(a, region) ?? 0) - (getPrice(b, region) ?? 0));
      case "price-desc": return [...list].sort((a, b) => (getPrice(b, region) ?? 0) - (getPrice(a, region) ?? 0));
      default:           return list;
    }
  }, [products, searchQ, selectedCategories, selectedLabels, priceRange, priceInited, sort, region]);

  const activeFilterCount =
    selectedCategories.length +
    selectedLabels.length +
    (priceInited && (priceRange[0] > priceBounds[0] || priceRange[1] < priceBounds[1]) ? 1 : 0);

  const toggleCategory = (c: string) =>
    setSelectedCategories((prev) => prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]);
  const toggleLabel = (l: string) =>
    setSelectedLabels((prev) => prev.includes(l) ? prev.filter((x) => x !== l) : [...prev, l]);
  const clearAll = () => {
    setSelectedCategories([]); setSelectedLabels([]);
    if (priceInited) setPriceRange(priceBounds);
    setSort("default");
  };

  const sidebarProps: SidebarProps = {
    availableCategories, categoryCounts, selectedCategories, toggleCategory,
    availableLabels, labelCounts, selectedLabels, toggleLabel,
    priceInited, priceBounds, priceRange, setPriceRange,
    activeFilterCount, clearAll,
  };

  /* ── cart ops ── */
  function addToCart(p: Product) {
    const price = getPrice(p, region);
    if (price === null) return;
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product_id === p._id);
      if (idx !== -1) {
        return prev.map((item, i) =>
          i === idx ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [
        ...prev,
        {
          product_id: p._id,
          title: p.title,
          price,
          quantity: 1,
          unit: p.unit || "",
        },
      ];
    });
  }
  function subtractFromCart(p: Product) {
    setCart((prev) => {
      const item = prev.find((i) => i.product_id === p._id);
      if (!item) return prev;
      if (item.quantity <= 1) return prev.filter((i) => i.product_id !== p._id);
      return prev.map((i) => i.product_id === p._id ? { ...i, quantity: i.quantity - 1 } : i);
    });
  }
  function updateCartQty(id: string, delta: number) {
    setCart((prev) =>
      prev.map((item) =>
        item.product_id === id ? { ...item, quantity: Math.max(1, item.quantity + delta) } : item
      )
    );
  }
  function removeFromCart(id: string) {
    setCart((prev) => prev.filter((i) => i.product_id !== id));
  }

  const total = cart.reduce((s, i) => s + i.price * i.quantity, 0);
  const totalQty = cart.reduce((s, i) => s + i.quantity, 0);

  async function handleLogout() {
    await supabase.auth.signOut();
    router.push("/dashboard/login");
  }

  if (!user || !branch) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0a] text-white text-sm tracking-widest uppercase">
        Loading…
      </div>
    );
  }

  const sortSelectStyle: React.CSSProperties = {
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='rgba(255,255,255,0.3)' stroke-width='1.5' fill='none' stroke-linecap='round'/%3E%3C/svg%3E")`,
    backgroundRepeat: "no-repeat",
    backgroundPosition: "right 12px center",
  };

  /* ── shared cart body ── */
  const cartBody = (
    cart.length === 0 ? (
      <div className="flex flex-col items-center justify-center py-16 text-white/25">
        <ShoppingCart size={24} className="mb-3 opacity-40" />
        <p className="text-[12px]">Cart is empty</p>
      </div>
    ) : (
      <div className="space-y-2">
        {cart.map((item) => (
          <div key={item.product_id} className="bg-[#0a0a0a] border border-white/[0.07] rounded-[8px] p-3">
            <div className="flex items-start justify-between gap-2 mb-2">
              <p className="text-[13px] text-white leading-tight line-clamp-2 flex-1">{item.title}</p>
              <button
                onClick={() => removeFromCart(item.product_id)}
                className="text-white/20 hover:text-white/60 transition mt-0.5 shrink-0 p-1 cursor-pointer"
              >
                <Trash2 size={13} />
              </button>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center border border-white/[0.1] rounded-[4px]">
                <button onClick={() => updateCartQty(item.product_id, -1)} className="w-8 h-8 flex items-center justify-center text-white/40 hover:text-white transition cursor-pointer">
                  <Minus size={11} />
                </button>
                <span className="text-[13px] text-white w-7 text-center">{item.quantity}</span>
                <button onClick={() => updateCartQty(item.product_id, 1)} className="w-8 h-8 flex items-center justify-center text-white/40 hover:text-white transition cursor-pointer">
                  <Plus size={11} />
                </button>
              </div>
              <span className="text-[15px] font-bold text-[#B80013]" style={{ fontFamily: "var(--font-heading)" }}>
                R{(item.price * item.quantity).toFixed(2)}
              </span>
            </div>
          </div>
        ))}
      </div>
    )
  );

  return (
    <DashboardShell
      role="manager"
      userEmail={user?.email || ""}
      pageTitle={`New Order · ${branch}`}
      defaultCollapsed
      onLogout={handleLogout}
      onRefresh={() => window.location.reload()}
      topBarActions={
        <>
          <button
            onClick={() => setMobileFiltersOpen(true)}
            className="lg:hidden flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] border border-white/10 rounded-[8px] text-white/60 hover:text-white hover:border-white/20 transition cursor-pointer"
          >
            <SlidersHorizontal size={13} />
            {activeFilterCount > 0 && <span className="text-[10px]">({activeFilterCount})</span>}
          </button>
          <button
            onClick={() => router.push("/dashboard/orders")}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-[12px] border border-white/10 rounded-[8px] text-white/60 hover:text-white hover:border-white/20 transition cursor-pointer"
          >
            <ArrowLeft size={13} />
            <span className="hidden sm:inline">Back to Orders</span>
          </button>
          <button
            onClick={() => setCartOpen(true)}
            className="relative flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-[12px] border border-white/10 rounded-[8px] text-white/60 hover:text-white hover:border-white/20 transition cursor-pointer"
          >
            <ShoppingCart size={13} />
            <span className="hidden sm:inline">Cart</span>
            {totalQty > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 bg-[#B80013] text-white text-[10px] font-bold rounded-full flex items-center justify-center tabular-nums">
                {totalQty}
              </span>
            )}
          </button>
        </>
      }
    >
      {/* Edge-to-edge layout — desktop uses fixed-height row with independently-scrolling columns */}
      <div className="-m-4 sm:-m-8 flex flex-col lg:flex-row lg:h-[calc(100dvh-56px)]">

        {/* ── LEFT: FILTERS (desktop) ── */}
        <aside className="hidden lg:block w-[240px] shrink-0 border-r border-white/[0.07] bg-[#0d0d0d] overflow-y-auto">
          <div className="px-5 py-5">
            <div className="flex items-center justify-between mb-5">
              <span className="text-[10px] tracking-[0.3em] uppercase font-bold text-white/60">
                Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
              </span>
              {activeFilterCount > 0 && (
                <button onClick={clearAll} className="text-[9px] text-white/30 hover:text-[#B80013] uppercase tracking-widest transition-colors cursor-pointer">
                  Clear
                </button>
              )}
            </div>
            <SidebarFilters {...sidebarProps} />
          </div>
        </aside>

        {/* ── MIDDLE: PRODUCTS ── */}
        <div className="flex-1 min-w-0 flex flex-col lg:overflow-y-auto">

          {/* Toolbar: counts + sort + search */}
          <div className="sticky top-0 z-10 bg-[#0a0a0a]/95 backdrop-blur border-b border-white/[0.07] px-4 sm:px-6 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[11px] text-white/35 uppercase tracking-[0.2em] font-bold">
                {filtered.length} {filtered.length === 1 ? "Product" : "Products"}
              </span>
              <div className="w-full sm:w-auto sm:ml-auto grid grid-cols-2 sm:flex items-center gap-2">
                <span className="hidden sm:inline text-white/30 text-[10px] uppercase tracking-[0.25em] font-bold">Sort by:</span>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  className="w-full sm:w-auto bg-[#1a1a1a] border border-white/15 text-white/55 text-[10px] uppercase tracking-[0.15em] rounded-full px-4 py-2 cursor-pointer hover:border-white/30 transition-colors outline-none appearance-none pr-8"
                  style={sortSelectStyle}
                >
                  {SORT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
                <div className="relative flex items-center">
                  <Search size={11} className="absolute left-3 text-white/30 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value.toLowerCase())}
                    placeholder="Search products"
                    className="w-full sm:w-64 bg-[#1a1a1a] border border-white/15 text-white/55 text-[10px] rounded-full pl-7 pr-6 py-2 outline-none hover:border-white/30 focus:border-white/40 transition-colors placeholder:text-white/25"
                  />
                  {searchQ && (
                    <button onClick={() => setSearchQ("")} className="absolute right-2.5 text-white/30 hover:text-white/70 transition-colors cursor-pointer">
                      <X size={10} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Grid */}
          <div className="flex-1 px-4 sm:px-6 pt-12 pb-10">
            {loadingProducts ? (
              <div className="flex items-center justify-center gap-2 py-24 text-white/25 text-[13px]">
                <Loader2 size={14} className="animate-spin" /> Loading products…
              </div>
            ) : filtered.length === 0 ? (
              <div className="py-24 text-center">
                <p className="text-white/20 text-xs uppercase tracking-[0.4em] mb-6">No products match your filters.</p>
                <button onClick={clearAll} className="px-6 py-2.5 rounded-full border border-white/15 text-white/45 text-[10px] uppercase tracking-[0.2em] hover:border-[#B80013] hover:text-[#B80013] transition-all cursor-pointer">
                  Clear Filters
                </button>
              </div>
            ) : (
              <motion.div layout className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3 sm:gap-4">
                <AnimatePresence mode="popLayout">
                  {filtered.map((product) => {
                    const inCart = cart.find((c) => c.product_id === product._id);
                    return (
                      <ProductCard
                        key={product._id}
                        product={product}
                        region={region}
                        inCartQty={inCart?.quantity ?? 0}
                        onAdd={() => addToCart(product)}
                        onSubtract={() => subtractFromCart(product)}
                      />
                    );
                  })}
                </AnimatePresence>
              </motion.div>
            )}
          </div>
        </div>

      </div>

      {/* ── MOBILE: Filters drawer ── */}
      <AnimatePresence mode="wait">
        {mobileFiltersOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-black/70 z-[60] lg:hidden"
              onClick={() => setMobileFiltersOpen(false)}
            />
            <motion.aside
              initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 280 }}
              className="fixed inset-y-0 left-0 w-[85vw] max-w-[340px] bg-[#111] z-[65] overflow-y-auto lg:hidden"
            >
              <div className="flex items-center justify-between px-6 py-5 border-b border-white/[0.06] sticky top-0 bg-[#111]">
                <span className="text-[10px] uppercase tracking-[0.3em] font-bold text-white/60">
                  Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
                </span>
                <button
                  onClick={() => setMobileFiltersOpen(false)}
                  className="w-8 h-8 flex items-center justify-center rounded-full border border-white/10 text-white/40 hover:text-white/70 cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="px-6 py-6">
                <SidebarFilters {...sidebarProps} />
              </div>
              <div className="px-6 pb-8 sticky bottom-0 bg-[#111] pt-4 border-t border-white/[0.06]">
                <button
                  onClick={() => setMobileFiltersOpen(false)}
                  className="w-full py-3.5 rounded-full bg-[#B80013] text-white text-[11px] font-bold uppercase tracking-[0.2em] hover:bg-[#a20010] transition-colors cursor-pointer"
                >
                  Show {filtered.length} {filtered.length === 1 ? "Product" : "Products"}
                </button>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* ── CART DRAWER (slides from right) ── */}
      <AnimatePresence mode="wait">
        {cartOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-black/60 z-[70]"
              onClick={() => setCartOpen(false)}
            />
            <motion.aside
              initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 280 }}
              className="fixed inset-y-0 right-0 w-1/3 bg-[#111111] border-l border-white/[0.07] z-[75] flex flex-col"
              style={{ boxShadow: "-8px 0 48px rgba(0,0,0,0.6)" }}
            >
              <div className="h-14 px-5 border-b border-white/[0.07] flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3">
                  <ShoppingCart size={14} className="text-white/60" />
                  <span className="text-[13px] tracking-[0.1em] uppercase text-white" style={{ fontFamily: "var(--font-heading)" }}>Cart</span>
                  <span className="text-[11px] text-white/25">{cart.length} {cart.length === 1 ? "item" : "items"}</span>
                </div>
                <button
                  onClick={() => setCartOpen(false)}
                  className="w-8 h-8 flex items-center justify-center rounded-[6px] text-white/40 hover:text-white hover:bg-white/[0.06] transition cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {cartBody}
              </div>

              <div className="border-t border-white/[0.07] shrink-0">
                <div className="flex items-baseline justify-between px-5 py-4">
                  <span className="text-[11px] text-white/25 tracking-[0.1em] uppercase" style={{ fontFamily: "var(--font-heading)" }}>Total</span>
                  <span className="text-[26px] font-bold text-white" style={{ fontFamily: "var(--font-heading)" }}>
                    <span className="text-[14px] text-white/40 mr-0.5">R</span>{total.toFixed(2)}
                  </span>
                </div>
                <div className="flex border-t border-white/[0.07]">
                  <button
                    onClick={() => setCartOpen(false)}
                    className="flex-1 h-[56px] text-[11px] tracking-[0.1em] uppercase text-white/40 hover:text-white border-r border-white/[0.07] transition cursor-pointer"
                    style={{ fontFamily: "var(--font-heading)" }}
                  >
                    Browse More
                  </button>
                  <button
                    onClick={() => { setCartOpen(false); setShowCustomerDetails(true); }}
                    disabled={cart.length === 0}
                    className="flex-1 h-[56px] text-[11px] tracking-[0.1em] uppercase bg-[#B80013] text-white font-medium disabled:opacity-30 disabled:cursor-not-allowed hover:bg-[#a30011] transition cursor-pointer"
                    style={{ fontFamily: "var(--font-heading)" }}
                  >
                    Continue
                  </button>
                </div>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* ── Customer details step ── */}
      {showCustomerDetails && (
        <CustomerDetailsModal
          items={cart}
          branch={branch || ""}
          onClose={() => setShowCustomerDetails(false)}
          onSuccess={() => {
            setShowCustomerDetails(false);
            setCart([]);
            router.push("/dashboard/orders");
          }}
        />
      )}
    </DashboardShell>
  );
}
