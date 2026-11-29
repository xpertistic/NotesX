import { useEffect, useState } from 'react';
import { Mic } from 'lucide-react';
import type { ResolvedThemeTokens } from '../themes';

interface AdaptiveMicButtonProps {
  theme: ResolvedThemeTokens;
  virtualKeyboardHeight?: number;
  isEditorOpen: boolean;
  onPress: () => void;
  label?: string;
}

export function AdaptiveMicButton({
  theme,
  virtualKeyboardHeight = 0,
  isEditorOpen,
  onPress,
  label = 'Rambler Voice Note',
}: AdaptiveMicButtonProps) {
  const [nativeKeyboardHeight, setNativeKeyboardHeight] = useState(0);
  const [isDesktop, setIsDesktop] = useState(
    typeof window !== 'undefined' ? window.innerWidth >= 768 : false
  );

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 768);
    window.addEventListener('resize', onResize);

    const vv = window.visualViewport;
    const updateViewport = () => {
      if (!vv) return;
      const diff = window.innerHeight - vv.height - vv.offsetTop;
      setNativeKeyboardHeight(diff > 100 ? Math.round(diff) : 0);
    };

    if (vv) {
      vv.addEventListener('resize', updateViewport);
      vv.addEventListener('scroll', updateViewport);
      updateViewport();
    }

    return () => {
      window.removeEventListener('resize', onResize);
      if (vv) {
        vv.removeEventListener('resize', updateViewport);
        vv.removeEventListener('scroll', updateViewport);
      }
    };
  }, []);

  const activeKeyboardHeight = Math.max(nativeKeyboardHeight, virtualKeyboardHeight);
  const keyboardOpen = activeKeyboardHeight > 0;
  const isGlass = theme.style === 'liquid-glass';

  const restBottom = isEditorOpen ? 24 : isDesktop ? 28 : 88;
  const targetBottom = activeKeyboardHeight + 14;
  const translateY = keyboardOpen ? Math.min(0, -(targetBottom - restBottom)) : 0;

  return (
    <div
      className={`fixed right-5 md:right-8 z-[60] transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        isEditorOpen ? 'bottom-6' : 'bottom-[88px] md:bottom-7'
      }`}
      style={{
        transform: `translate3d(0, ${translateY}px, 0)`,
      }}
    >
      <button
        type="button"
        onClick={onPress}
        aria-label={label}
        title={keyboardOpen ? 'Dictate into note (above keyboard)' : 'Launch Rambler Mode voice recorder'}
        className={`group relative flex items-center justify-center w-14 h-14 min-w-[56px] min-h-[56px] border border-black cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 active:scale-95 transition-transform duration-150 ${
          isGlass
            ? 'rounded-full liquid-glass-button'
            : 'rounded-[22px] shadow-[0_10px_24px_-6px_rgba(15,23,42,0.32)]'
        }`}
        style={{
          backgroundColor: isGlass ? `${theme.accentColor}BA` : theme.accentColor,
          color: theme.onAccentColor,
          boxShadow: isGlass
            ? undefined
            : `0 10px 26px -6px ${theme.accentColor}55`,
        }}
      >
        <Mic className="w-6 h-6 transition-transform duration-150 group-hover:scale-105" />
      </button>
    </div>
  );
}
