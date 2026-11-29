export type DesignStyle = 'm3e' | 'liquid-glass';
export type AppearanceMode = 'light' | 'dark';
export type PaletteId =
  | 'blue'
  | 'emerald'
  | 'purple'
  | 'coral'
  | 'graphite'
  | 'amber'
  | 'rose';

export type TabId = 'notes' | 'rambler' | 'archive' | 'settings';
export type NotesLayout = 'grid' | 'list';

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  category: string;
  tags: string[];
  images?: string[];
  pinned: boolean;
  archived: boolean;
  updatedAt: number;
  deletedAt?: number;
  source?: 'manual' | 'rambler';
}

export interface RambleSummary {
  id: string;
  transcript: string;
  title: string;
  readyToSend: string;
  actionItems: string[];
  tags: string[];
  createdAt: number;
  durationSec: number;
}

export type LockMethod = 'pin' | 'password';

export interface SecurityConfig {
  isConfigured: boolean;
  method: LockMethod;
  secretHash: string;
  pinLength?: number;
  failedAttempts?: number;
  lockoutUntil?: number;
  securityQuestion?: string;
  securityAnswerHash?: string;
  biometricsEnabled: boolean;
  webAuthnCredentialId?: string;
  recoveryCodeHash: string;
  autoLockMinutes: number;
}

export interface AppSettings {
  designStyle: DesignStyle;
  appearance: AppearanceMode;
  palette: PaletteId;
  notesLayout: NotesLayout;
  swipeToDeleteNotes: boolean;
}
