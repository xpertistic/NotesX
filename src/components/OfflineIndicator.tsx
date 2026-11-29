import { CloudOff, RefreshCw } from 'lucide-react';
import type { ResolvedThemeTokens } from '../themes';

interface OfflineIndicatorProps {
  isOnline: boolean;
  pendingCount?: number;
  theme: ResolvedThemeTokens;
}

export function OfflineIndicator({
  isOnline,
  pendingCount = 0,
  theme,
}: OfflineIndicatorProps) {
  if (isOnline && pendingCount === 0) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-black text-[11px] font-semibold shrink-0 ${
        theme.style === 'liquid-glass' ? 'liquid-glass-surface' : ''
      }`}
      style={{
        backgroundColor: !isOnline
          ? theme.appearance === 'dark'
            ? 'rgba(245, 158, 11, 0.22)'
            : 'rgba(254, 243, 199, 0.92)'
          : theme.primaryContainer,
        color: !isOnline
          ? theme.appearance === 'dark'
            ? '#FDE68A'
            : '#92400E'
          : theme.onPrimaryContainer,
      }}
    >
      {!isOnline ? (
        <>
          <CloudOff className="w-3.5 h-3.5 shrink-0" />
          <span className="whitespace-nowrap">
            Offline Mode{pendingCount > 0 ? ` · ${pendingCount} queued` : ''}
          </span>
        </>
      ) : (
        <>
          <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
          <span className="whitespace-nowrap">Syncing {pendingCount} voice note{pendingCount === 1 ? '' : 's'}</span>
        </>
      )}
    </div>
  );
}
