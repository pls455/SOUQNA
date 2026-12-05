import { Pause, Play } from 'lucide-react';
import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

interface SnapCarouselProps {
  children: ReactNode;
  /** Width of the centered slide in % of the carousel (neighbours peek in the remaining space). */
  itemWidthPct?: number;
  /** Milliseconds between automatic advances. */
  intervalMs?: number;
  /** Idle time after the last touch/drag before auto-advance resumes. */
  resumeAfterMs?: number;
  /** Called when a slide becomes the centered one (including the first one on mount). */
  onActive?: (index: number) => void;
  label?: string;
  testId?: string;
}

/**
 * Center-snapping carousel: one slide fully visible in the middle, neighbours peeking on both sides
 * (slightly smaller). Works in RTL (scroll positions are read from real layout, not signed scrollLeft).
 * Auto-advances, stops while the user touches/drags/hovers, resumes after a short idle, pauses when
 * the tab is hidden or the carousel is off screen, and never auto-advances for reduced-motion users.
 * A single slide is shown static at full width.
 */
export function SnapCarousel({
  children,
  itemWidthPct = 66,
  intervalMs = 3800,
  resumeAfterMs = 4500,
  onActive,
  label,
  testId,
}: SnapCarouselProps) {
  const slides = Children.toArray(children);
  const count = slides.length;
  const single = count <= 1;
  const widthPct = single ? 100 : itemWidthPct;
  const ref = useRef<HTMLDivElement>(null);
  const lastTouch = useRef(0);
  const visible = useRef(true);
  const activeRef = useRef(0);
  const onActiveRef = useRef(onActive);
  onActiveRef.current = onActive;
  const hovering = useRef(false);
  const focused = useRef(false);
  const userPausedRef = useRef(false);
  const [active, setActive] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // Real-layout delta between the slide's center and the box's center, added to the current scroll position.
  const centerOf = (el: HTMLElement, box: HTMLElement) => {
    const b = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return box.scrollLeft + (r.left + r.width / 2 - (b.left + box.clientWidth / 2));
  };

  const goTo = useCallback((index: number, smooth: boolean) => {
    const box = ref.current;
    const el = box?.children[index + (single ? 0 : 1)] as HTMLElement | undefined;
    if (!box || !el) return;
    box.scrollTo({ left: centerOf(el, box), behavior: smooth ? 'smooth' : 'instant' });
  }, [single]);

  // Scale/fade by distance from center, and track which slide is centered.
  const update = useCallback(() => {
    const box = ref.current;
    if (!box) return;
    const mid = box.getBoundingClientRect().left + box.clientWidth / 2;
    let best = 0;
    let bestDist = Infinity;
    (single ? Array.from(box.children) : Array.from(box.children).slice(1, -1)).forEach((node, i) => {
      const el = node as HTMLElement;
      const r = el.getBoundingClientRect();
      const d = Math.abs(r.left + r.width / 2 - mid);
      const t = Math.min(d / (box.clientWidth * 0.5), 1);
      el.style.transform = `scale(${(1 - t * 0.12).toFixed(3)})`;
      el.style.opacity = (1 - t * 0.35).toFixed(3);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    if (best !== activeRef.current) {
      activeRef.current = best;
      setActive(best);
      onActiveRef.current?.(best);
    }
  }, [single]);

  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    goTo(0, false);
    update();
    onActiveRef.current?.(0);
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    box.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(raf);
      box.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [goTo, update, count]);

  useEffect(() => {
    const box = ref.current;
    if (!box || single) return;
    const touch = () => {
      lastTouch.current = Date.now();
    };
    const events = ['touchstart', 'touchmove', 'pointerdown', 'wheel', 'mouseenter', 'mousemove', 'keydown'] as const;
    events.forEach((e) => box.addEventListener(e, touch, { passive: true }));
    const io = new IntersectionObserver(([entry]) => {
      visible.current = Boolean(entry?.isIntersecting);
    }, { threshold: 0.4 });
    io.observe(box);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const timer = window.setInterval(() => {
      if (reduced.matches || document.hidden || !visible.current) return;
      if (userPausedRef.current || hovering.current || focused.current) return;
      if (Date.now() - lastTouch.current < resumeAfterMs) return;
      goTo((activeRef.current + 1) % count, true);
    }, intervalMs);
    return () => {
      window.clearInterval(timer);
      io.disconnect();
      events.forEach((e) => box.removeEventListener(e, touch));
    };
  }, [single, count, intervalMs, resumeAfterMs, goTo]);

  const pad = (100 - widthPct) / 2;

  return (
    <div
      className="space-y-2"
      data-testid={testId}
      aria-roledescription="carousel"
      aria-label={label}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') hovering.current = true;
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') {
          hovering.current = false;
          lastTouch.current = Date.now();
        }
      }}
      onFocus={(e) => {
        // Only keyboard focus pauses; a tap on a phone must not freeze the carousel.
        if ((e.target as HTMLElement).matches(':focus-visible')) focused.current = true;
      }}
      onBlur={() => {
        focused.current = false;
        lastTouch.current = Date.now();
      }}
    >
      <div
        ref={ref}
        data-testid={testId ? `${testId}-track` : undefined}
        className="flex gap-3 overflow-x-auto snap-x snap-mandatory py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ scrollbarWidth: 'none' }}
      >
        {/* spacers (not padding) so the first and last slide can also reach the center in RTL */}
        {!single && <div aria-hidden="true" className="shrink-0" style={{ width: `calc(${pad}% - 12px)` }} />}
        {slides.map((slide, i) => (
          <div
            key={i}
            className="snap-center shrink-0 transition-[transform,opacity] duration-200"
            style={{ width: `${widthPct}%` }}
          >
            {slide}
          </div>
        ))}
        {!single && <div aria-hidden="true" className="shrink-0" style={{ width: `calc(${pad}% - 12px)` }} />}
      </div>
      {!single && (
        <div className="relative flex justify-center items-center gap-1.5" data-testid={testId ? `${testId}-dots` : undefined}>
          {slides.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`الانتقال إلى ${i + 1}`}
              onClick={() => {
                lastTouch.current = Date.now();
                goTo(i, true);
              }}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${i === active ? 'w-5 bg-[#153D35]' : 'w-1.5 bg-[#153D35]/30'}`}
            />
          ))}
          {!reduced && (
            <button
              type="button"
              data-testid={testId ? `${testId}-toggle` : undefined}
              aria-pressed={userPaused}
              aria-label={userPaused ? 'تشغيل التمرير التلقائي' : 'إيقاف التمرير التلقائي'}
              onClick={() => {
                const next = !userPausedRef.current;
                userPausedRef.current = next;
                setUserPaused(next);
                lastTouch.current = Date.now();
              }}
              className="absolute end-1 w-7 h-7 rounded-full bg-white/90 border border-[#E4E7E2] text-[#153D35] flex items-center justify-center cursor-pointer"
            >
              {userPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
