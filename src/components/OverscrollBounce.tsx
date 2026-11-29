import { type ReactNode, type TouchEvent, type WheelEvent, useEffect, useRef } from 'react';
import { animate } from 'motion/react';

interface OverscrollBounceProps {
  children: ReactNode;
  className?: string;
}

/**
 * Fires a single spring nudge when pulling or scrolling past the top or bottom
 * boundary, and clears `transform` completely when idle so nested Liquid Glass
 * surfaces can composite `backdrop-filter` cleanly through to the ambient layer
 * across Android Chrome, iOS Safari, and Desktop browsers.
 */
export function OverscrollBounce({ children, className = '' }: OverscrollBounceProps) {
  const innerRef = useRef<HTMLDivElement>(null);
  const touchStartYRef = useRef<number | null>(null);
  const cooldownRef = useRef<number>(0);
  const animControlsRef = useRef<ReturnType<typeof animate> | null>(null);

  useEffect(() => {
    return () => {
      animControlsRef.current?.stop();
    };
  }, []);

  const triggerSingleBounce = (direction: 'top' | 'bottom') => {
    const el = innerRef.current;
    if (!el) return;
    const now = Date.now();
    if (now - cooldownRef.current < 480) return;
    cooldownRef.current = now;

    animControlsRef.current?.stop();
    const peak = direction === 'top' ? 14 : -14;
    animControlsRef.current = animate(0, 1, {
      duration: 0.34,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (p) => {
        // Smooth single-arch curve rising to `peak` at p=0.38 and returning to 0
        const normalized = p < 0.38 ? p / 0.38 : Math.max(0, 1 - (p - 0.38) / 0.62);
        const offset = Math.round(peak * Math.sin((normalized * Math.PI) / 2) * 10) / 10;
        if (innerRef.current) {
          innerRef.current.style.transform =
            offset === 0 ? '' : `translate3d(0, ${offset}px, 0)`;
        }
      },
      onComplete: () => {
        if (innerRef.current) {
          innerRef.current.style.transform = '';
        }
      },
    });
  };

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    const docEl = document.documentElement;
    const scrollTop = window.scrollY || docEl.scrollTop;
    const atTop = scrollTop <= 1;
    const atBottom = window.innerHeight + scrollTop >= docEl.scrollHeight - 2;

    if (atTop && e.deltaY < -30) {
      triggerSingleBounce('top');
    } else if (atBottom && e.deltaY > 30) {
      triggerSingleBounce('bottom');
    }
  };

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches[0]) {
      touchStartYRef.current = e.touches[0].clientY;
    }
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const startY = touchStartYRef.current;
    touchStartYRef.current = null;
    if (startY === null || !e.changedTouches[0]) return;

    const deltaY = e.changedTouches[0].clientY - startY;
    const docEl = document.documentElement;
    const scrollTop = window.scrollY || docEl.scrollTop;
    const atTop = scrollTop <= 1;
    const atBottom = window.innerHeight + scrollTop >= docEl.scrollHeight - 2;

    if (atTop && deltaY > 44) {
      triggerSingleBounce('top');
    } else if (atBottom && deltaY < -44) {
      triggerSingleBounce('bottom');
    }
  };

  return (
    <div
      onWheel={handleWheel}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className={`w-full overflow-x-clip ${className}`}
    >
      <div ref={innerRef} className="w-full">
        {children}
      </div>
    </div>
  );
}
