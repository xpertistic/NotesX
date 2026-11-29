import { useState } from 'react';
import { FileText } from 'lucide-react';

interface AppBrandIconProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function AppBrandIcon({ size = 'md', className = '' }: AppBrandIconProps) {
  const [imgError, setImgError] = useState(false);

  const dims =
    size === 'sm'
      ? 'w-7 h-7 rounded-[9px]'
      : size === 'lg'
        ? 'w-14 h-14 rounded-[18px]'
        : 'w-9 h-9 rounded-[11px]';

  if (imgError) {
    return (
      <div
        className={`${dims} bg-slate-800 text-white flex items-center justify-center shrink-0 shadow-sm ${className}`}
        aria-label="NotesX Icon"
      >
        <FileText className="w-1/2 h-1/2" />
      </div>
    );
  }

  return (
    <img
      src="/assets/aistudio/1795973183986_2_eb6a66d1.jpg"
      alt="NotesX App Icon"
      referrerPolicy="no-referrer"
      onError={() => setImgError(true)}
      className={`${dims} object-cover shrink-0 shadow-sm ring-1 ring-black/10 dark:ring-white/15 ${className}`}
    />
  );
}
