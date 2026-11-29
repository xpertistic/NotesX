import type { AppSettings, NoteItem, RambleSummary, SecurityConfig } from '../types';

const NOTES_KEY = 'notesx_notes_v2';
const DELETED_NOTES_KEY = 'notesx_deleted_notes_v2';
const ARCHIVE_KEY = 'notesx_secure_archive_v2';
const SETTINGS_KEY = 'notesx_settings_v2';
const SECURITY_KEY = 'notesx_security_v2';
const RAMBLES_KEY = 'notesx_rambles_v2';

export const DEFAULT_SETTINGS: AppSettings = {
  designStyle: 'm3e',
  appearance: 'light',
  palette: 'blue',
  notesLayout: 'grid',
  swipeToDeleteNotes: true,
};

export const SECURITY_QUESTIONS: string[] = [
  'What was the name of your first pet?',
  'What city were you born in?',
  'What was the name of your elementary school?',
  "What is your mother's maiden name?",
  'What was the make of your first car or bike?',
  'What is the title of your favorite childhood book?',
  'What street did you grow up on?',
  'What was your childhood nickname?',
];

export const DEFAULT_SECURITY: SecurityConfig = {
  isConfigured: false,
  method: 'pin',
  secretHash: '',
  pinLength: 4,
  failedAttempts: 0,
  lockoutUntil: undefined,
  securityQuestion: SECURITY_QUESTIONS[0],
  securityAnswerHash: '',
  biometricsEnabled: false,
  recoveryCodeHash: '',
  autoLockMinutes: 0,
};

export async function hashSecret(value: string): Promise<string> {
  const normalized = value.trim();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(`notesx::salt::${normalized}`);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    h ^= normalized.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fb_${(h >>> 0).toString(16)}`;
}

export function generateRecoveryCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const chars: string[] = [];
  const randomValues = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(randomValues);
  } else {
    for (let i = 0; i < 12; i++) {
      randomValues[i] = Math.floor(Math.random() * 256);
    }
  }
  for (let i = 0; i < 12; i++) {
    chars.push(alphabet[randomValues[i] % alphabet.length]);
  }
  return `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`;
}

function encodeArchivePayload(items: NoteItem[]): string {
  const json = JSON.stringify(items);
  const bytes = new TextEncoder().encode(json);
  const key = 'NotesXSecureVault2026';
  const xored = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    xored[i] = bytes[i] ^ key.charCodeAt(i % key.length);
  }
  let binary = '';
  for (let i = 0; i < xored.length; i++) {
    binary += String.fromCharCode(xored[i]);
  }
  return btoa(binary);
}

function decodeArchivePayload(encoded: string): NoteItem[] {
  try {
    const binary = atob(encoded);
    const key = 'NotesXSecureVault2026';
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i) ^ key.charCodeAt(i % key.length);
    }
    const json = new TextDecoder().decode(out);
    const parsed = JSON.parse(json) as NoteItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function loadPublicNotes(): NoteItem[] {
  try {
    // Clean up legacy v1 seed keys if present
    localStorage.removeItem('notesx_notes_v1');
    const raw = localStorage.getItem(NOTES_KEY);
    if (!raw) {
      localStorage.setItem(NOTES_KEY, JSON.stringify([]));
      return [];
    }
    const parsed = JSON.parse(raw) as NoteItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePublicNotes(notes: NoteItem[]): void {
  localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
}

export function loadDeletedNotes(): NoteItem[] {
  try {
    const raw = localStorage.getItem(DELETED_NOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as NoteItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveDeletedNotes(notes: NoteItem[]): void {
  localStorage.setItem(DELETED_NOTES_KEY, JSON.stringify(notes));
}

export function loadArchiveNotes(): NoteItem[] {
  try {
    localStorage.removeItem('notesx_secure_archive_v1');
    const raw = localStorage.getItem(ARCHIVE_KEY);
    if (!raw) {
      localStorage.setItem(ARCHIVE_KEY, encodeArchivePayload([]));
      return [];
    }
    return decodeArchivePayload(raw);
  } catch {
    return [];
  }
}

export function saveArchiveNotes(notes: NoteItem[]): void {
  localStorage.setItem(ARCHIVE_KEY, encodeArchivePayload(notes));
}

export function getArchiveNoteCount(): number {
  return loadArchiveNotes().length;
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadSecurityConfig(): SecurityConfig {
  try {
    const raw = localStorage.getItem(SECURITY_KEY);
    if (!raw) return DEFAULT_SECURITY;
    return { ...DEFAULT_SECURITY, ...(JSON.parse(raw) as Partial<SecurityConfig>) };
  } catch {
    return DEFAULT_SECURITY;
  }
}

export function saveSecurityConfig(config: SecurityConfig): void {
  localStorage.setItem(SECURITY_KEY, JSON.stringify(config));
}

export function loadRambleHistory(): RambleSummary[] {
  try {
    const raw = localStorage.getItem(RAMBLES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RambleSummary[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveRambleHistory(items: RambleSummary[]): void {
  localStorage.setItem(RAMBLES_KEY, JSON.stringify(items.slice(0, 15)));
}
