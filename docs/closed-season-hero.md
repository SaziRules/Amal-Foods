# Closed-Season Hero Behaviour (Products Page)

## What this is

While the ordering season is **closed** (i.e. `phase === 'closed'` on the products page), two things behave differently than during the open/pre phases:

1. **Region-selection modal is skipped.** Visitors land straight on the gratitude hero without being asked whether they're ordering from Durban, Joburg, or Cape Town.
2. **Hero takes the full viewport** (`h-dvh min-h-dvh`) on both desktop and mobile, instead of the usual `h-[60vh]`.

The intent: during the closed season there is nothing to order, so the region selector is noise. We want visitors to immediately see the thank-you message and brand moment. When orders reopen, the modal should return automatically.

## How the toggle works

`phase` is derived from the current date in `app/products/page.tsx`:

```ts
const ORDER_DATE = new Date('2026-10-01T00:00:00'); // orders open
const CLOSE_DATE = new Date('2026-11-16T00:00:00'); // orders close

// in tick():
if (now < ORDER_DATE)      setPhase('pre');
else if (now < CLOSE_DATE) setPhase('open');
else                       setPhase('closed');
```

The modal and hero height are gated on `phase`:

```tsx
// Modal: hidden when closed
{region === null && phase !== 'closed' && <RegionModal onSelect={setRegion} />}

// Blur on background content: skipped when closed
style={region === null && phase !== 'closed' ? { filter: 'blur(8px)', ... } : {}}

// Hero height: full viewport when closed, otherwise 60vh
<section className={`relative flex items-end overflow-hidden ${
  phase === 'closed' ? 'h-dvh min-h-dvh' : 'h-[60vh]'
}`}>
```

## How to restore the modal when orders reopen

**You don't have to change any component code.** The modal returns automatically the moment `phase` leaves `'closed'`. That happens when `Date.now() < CLOSE_DATE`.

To reopen the season, update the two date constants near the top of `app/products/page.tsx` (and the matching pair in `components/HomeHero.tsx`):

```ts
const ORDER_DATE = new Date('2027-02-01T00:00:00'); // new open date
const CLOSE_DATE = new Date('2027-03-20T00:00:00'); // new close date
```

Once the clock passes `ORDER_DATE` (or sits between `ORDER_DATE` and `CLOSE_DATE`), `phase` becomes `'pre'` or `'open'`:

- The region modal appears on first load of `/products` again
- The hero reverts to `h-[60vh]`
- The confetti burst on the home + products closed hero stops firing
- The gratitude copy swaps back out for the original pre/open copy

No conditional code needs to be removed. The gratitude + confetti + full-viewport hero stay in the file, dormant, waiting for the next close.

## Files touched

| File | What changed |
|---|---|
| `app/products/page.tsx` | Modal + blur gated on `phase !== 'closed'`; hero height conditional on `phase`; closed-state copy, CTAs, and zero-countdown added; confetti burst on mount |
| `components/HomeHero.tsx` | Closed-state copy, CTAs, and zero-countdown added; confetti burst on mount |

## Related

- Confetti implementation mirrors `app/thank-you/page.tsx` (same 1.4s burst, same brand colours: `#B80013`, `#ffffff`, `#333333`)
- The `RegionModal` component is unchanged — only its render guard moved
