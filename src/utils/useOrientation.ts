import { useEffect, useState } from 'react';

export type ScreenOrientationFormat = 'portrait' | 'landscape';

function detectOrientation(): ScreenOrientationFormat {
  if (typeof window === 'undefined') return 'portrait';
  if (window.screen?.orientation?.type) {
    return window.screen.orientation.type.startsWith('landscape') ? 'landscape' : 'portrait';
  }
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(orientation: landscape)').matches ? 'landscape' : 'portrait';
  }
  return window.innerWidth > window.innerHeight ? 'landscape' : 'portrait';
}

/**
 * Locks layout arrangement to the current device rotation ('portrait' | 'landscape').
 * Only updates when an actual screen orientation change occurs (not on bounce,
 * soft-keyboard resize, or scroll), keeping windows stable until rotation flips or app closes.
 */
export function useOrientationFormat(): ScreenOrientationFormat {
  const [orientation, setOrientation] = useState<ScreenOrientationFormat>(() =>
    detectOrientation()
  );

  useEffect(() => {
    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(orientation: landscape)')
        : null;

    const syncOnOrientationFlip = () => {
      // Ignore keyboard-induced height squishes when screen orientation API still says portrait
      if (window.screen?.orientation?.type) {
        const next: ScreenOrientationFormat = window.screen.orientation.type.startsWith('landscape')
          ? 'landscape'
          : 'portrait';
        setOrientation((prev) => (prev === next ? prev : next));
        return;
      }
      const next: ScreenOrientationFormat =
        mediaQuery?.matches ?? window.innerWidth > window.innerHeight
          ? 'landscape'
          : 'portrait';
      setOrientation((prev) => (prev === next ? prev : next));
    };

    window.addEventListener('orientationchange', syncOnOrientationFlip);
    window.screen?.orientation?.addEventListener?.('change', syncOnOrientationFlip);
    mediaQuery?.addEventListener?.('change', syncOnOrientationFlip);

    return () => {
      window.removeEventListener('orientationchange', syncOnOrientationFlip);
      window.screen?.orientation?.removeEventListener?.('change', syncOnOrientationFlip);
      mediaQuery?.removeEventListener?.('change', syncOnOrientationFlip);
    };
  }, []);

  return orientation;
}
