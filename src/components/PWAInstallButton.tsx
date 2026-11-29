import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { ResolvedThemeTokens } from '../themes';

interface PWAInstallButtonProps {
  theme: ResolvedThemeTokens;
  variant?: 'compact' | 'full';
}

export function PWAInstallButton({ theme, variant = 'compact' }: PWAInstallButtonProps) {
  const { canInstall, hasNativePrompt, isIOS, isInstalled, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    if (variant === 'full') {
      return (
        <div
          className={`w-full min-h-[46px] px-4 text-xs font-semibold flex items-center justify-between ${theme.secondaryContainerClass}`}
          style={theme.secondaryContainerStyle}
        >
          <span className="inline-flex items-center gap-2 text-slate-800 dark:text-slate-100">
            <Check className="w-4 h-4 text-emerald-500" />
            <span>Installed as App</span>
          </span>
          <span className="text-[11px] opacity-75">Standalone Mode</span>
        </div>
      );
    }
    return null;
  }

  if (variant === 'compact' && !canInstall) {
    return null;
  }

  const handleClick = async () => {
    if (hasNativePrompt) {
      const result = await install();
      if (result.outcome === 'unsupported') {
        setShowGuideModal(true);
      }
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          className={`min-h-[36px] px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer shrink-0 ${theme.buttonPrimaryClass}`}
          style={theme.buttonPrimaryStyle}
          aria-label="Install NotesX app"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Install</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          className={`w-full min-h-[46px] px-4 text-xs font-semibold flex items-center justify-between cursor-pointer ${theme.buttonPrimaryClass}`}
          style={theme.buttonPrimaryStyle}
        >
          <span className="inline-flex items-center gap-2">
            <Smartphone className="w-4 h-4" />
            <span>
              {hasNativePrompt
                ? 'Install NotesX on Device'
                : isIOS
                  ? 'Add NotesX to Home Screen'
                  : 'How to Install NotesX App'}
            </span>
          </span>
          <Download className="w-4 h-4" />
        </button>
      )}

      {typeof document !== 'undefined' &&
        showGuideModal &&
        createPortal(
          <div
            onClick={() => setShowGuideModal(false)}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Install NotesX on your device"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-md p-6 space-y-4 rounded-[28px] ${theme.windowClass}`}
              style={theme.windowStyle}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Install NotesX App
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Run NotesX fullscreen offline with home-screen access.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  aria-label="Close install instructions"
                  className={`w-8 h-8 flex items-center justify-center cursor-pointer ${theme.buttonSecondaryClass}`}
                  style={theme.buttonSecondaryStyle}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isIOS ? (
                <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-200">
                  <li
                    className={`p-3 flex items-center gap-2.5 ${theme.secondaryContainerClass}`}
                    style={theme.secondaryContainerStyle}
                  >
                    <Share className="w-4 h-4 shrink-0" style={{ color: theme.accentColor }} />
                    <span>
                      1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
                    </span>
                  </li>
                  <li
                    className={`p-3 flex items-center gap-2.5 ${theme.secondaryContainerClass}`}
                    style={theme.secondaryContainerStyle}
                  >
                    <PlusSquare className="w-4 h-4 shrink-0" style={{ color: theme.accentColor }} />
                    <span>
                      2. Scroll down and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
                    </span>
                  </li>
                </ol>
              ) : (
                <div
                  className={`p-3.5 text-xs text-slate-700 dark:text-slate-200 leading-relaxed ${theme.secondaryContainerClass}`}
                  style={theme.secondaryContainerStyle}
                >
                  Open your browser menu (⋮ in Android Chrome or the install icon in the address bar) and choose{' '}
                  <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className={`w-full min-h-[42px] text-xs font-semibold cursor-pointer ${theme.buttonPrimaryClass}`}
                style={theme.buttonPrimaryStyle}
              >
                Got It
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
