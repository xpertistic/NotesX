import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Delete,
  Eye,
  EyeOff,
  Fingerprint,
  ImagePlus,
  KeyRound,
  Lock,
  LockOpen,
  Plus,
  RotateCcw,
  ScanFace,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useDragControls } from 'motion/react';
import type { ResolvedThemeTokens } from '../themes';
import type { LockMethod, NoteItem, SecurityConfig } from '../types';
import { enrollDeviceBiometrics, verifyDeviceBiometrics } from '../utils/biometrics';
import { processDroppedOrPickedImages } from '../utils/images';
import { generateRecoveryCode, hashSecret, SECURITY_QUESTIONS } from '../utils/storage';
import { AmbientBackdrop } from './AmbientBackdrop';
import { formatCardSnippet, formatRelativeTime } from './NotesView';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 5 * 60 * 1000;

interface SecureArchiveViewProps {
  theme: ResolvedThemeTokens;
  securityConfig: SecurityConfig;
  isUnlocked: boolean;
  archivedNotes: NoteItem[];
  archivedCount: number;
  onUnlock: () => void;
  onLock: () => void;
  onUpdateSecurity: (config: SecurityConfig) => void;
  onCreateArchivedNote: () => NoteItem;
  onUpdateArchivedNote: (note: NoteItem) => void;
  onRestoreToNotes: (id: string) => void;
  onDeleteArchivedNote: (id: string) => void;
  onWipeArchive: () => void;
  onOpenSecuritySettings: () => void;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function SecureArchiveView({
  theme,
  securityConfig,
  isUnlocked,
  archivedNotes,
  archivedCount,
  onUnlock,
  onLock,
  onUpdateSecurity,
  onCreateArchivedNote,
  onUpdateArchivedNote,
  onRestoreToNotes,
  onDeleteArchivedNote,
  onWipeArchive,
  onOpenSecuritySettings,
}: SecureArchiveViewProps) {
  const [setupMethod, setSetupMethod] = useState<LockMethod>('pin');
  const [setupSecret, setSetupSecret] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [setupQuestion, setSetupQuestion] = useState<string>(SECURITY_QUESTIONS[0]);
  const [setupAnswer, setSetupAnswer] = useState('');
  const [setupBiometrics, setSetupBiometrics] = useState(false);
  const [isEnrollingBio, setIsEnrollingBio] = useState(false);
  const [enrolledCredId, setEnrolledCredId] = useState<string | undefined>(undefined);
  const [generatedRecovery, setGeneratedRecovery] = useState<string | null>(null);
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  const [unlockInput, setUnlockInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [isVerifyingBio, setIsVerifyingBio] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [newPinAfterRecovery, setNewPinAfterRecovery] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [archiveEditorMode, setArchiveEditorMode] = useState<'new-modal' | 'full-page'>('new-modal');
  const [isDraggingPhoto, setIsDraggingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const archiveDragControls = useDragControls();

  const selectedNote = archivedNotes.find((n) => n.id === selectedNoteId) ?? null;

  const expectedPinLength = Math.max(4, securityConfig.pinLength ?? 4);
  const lockoutUntil = securityConfig.lockoutUntil ?? 0;
  const lockoutRemainingMs = Math.max(0, lockoutUntil - nowMs);
  const isPinLockedOut = lockoutRemainingMs > 0;
  const failedAttempts = isPinLockedOut ? MAX_FAILED_ATTEMPTS : (securityConfig.failedAttempts ?? 0);
  const remainingAttempts = Math.max(0, MAX_FAILED_ATTEMPTS - failedAttempts);
  const isGlass = theme.style === 'liquid-glass';

  // Live 1s countdown & automatic unlock when the 5-minute cooldown expires
  useEffect(() => {
    if (!securityConfig.lockoutUntil) return;
    const tick = () => {
      const current = Date.now();
      setNowMs(current);
      if (current >= (securityConfig.lockoutUntil ?? 0)) {
        onUpdateSecurity({
          ...securityConfig,
          failedAttempts: 0,
          lockoutUntil: undefined,
        });
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [securityConfig, onUpdateSecurity]);

  const handleToggleSetupBiometrics = async () => {
    setGateError(null);
    if (setupBiometrics) {
      setSetupBiometrics(false);
      setEnrolledCredId(undefined);
      return;
    }

    setIsEnrollingBio(true);
    const result = await enrollDeviceBiometrics();
    setIsEnrollingBio(false);

    if (result.enrolled && result.credentialId) {
      setSetupBiometrics(true);
      setEnrolledCredId(result.credentialId);
    } else {
      setSetupBiometrics(false);
      setEnrolledCredId(undefined);
      setGateError(
        result.error ||
          'Biometric registration could not complete. You can still protect the Archive with your PIN or password.'
      );
    }
  };

  const handleFirstTimeSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError(null);

    if (setupMethod === 'pin') {
      if (!/^\d+$/.test(setupSecret)) {
        setGateError('PIN must contain numbers only.');
        return;
      }
      if (setupSecret.length < 4) {
        setGateError('PIN must be at least 4 digits. Please enter 4 or more numbers.');
        return;
      }
    } else if (setupSecret.length < 6) {
      setGateError('Password must be at least 6 characters.');
      return;
    }

    if (setupSecret !== setupConfirm) {
      setGateError('Entries do not match. Please confirm your secret.');
      return;
    }

    const normalizedAnswer = setupAnswer.trim().toLowerCase();
    if (normalizedAnswer.length < 2) {
      setGateError('Please answer the security question (minimum 2 characters).');
      return;
    }

    const recovery = generateRecoveryCode();
    const [secretHash, recoveryCodeHash, securityAnswerHash] = await Promise.all([
      hashSecret(setupSecret),
      hashSecret(recovery.toUpperCase()),
      hashSecret(normalizedAnswer),
    ]);

    onUpdateSecurity({
      isConfigured: true,
      method: setupMethod,
      secretHash,
      pinLength: setupMethod === 'pin' ? setupSecret.length : undefined,
      failedAttempts: 0,
      lockoutUntil: undefined,
      securityQuestion: setupQuestion,
      securityAnswerHash,
      biometricsEnabled: Boolean(setupBiometrics && enrolledCredId),
      webAuthnCredentialId: enrolledCredId,
      recoveryCodeHash,
      autoLockMinutes: 0,
    });
    setGeneratedRecovery(recovery);
    setSetupSecret('');
    setSetupConfirm('');
    setSetupAnswer('');
  };

  const handleVerifySecret = async (candidate: string) => {
    if (isPinLockedOut) return;
    setGateError(null);
    const candidateHash = await hashSecret(candidate);
    if (candidateHash === securityConfig.secretHash) {
      setUnlockInput('');
      if (failedAttempts > 0 || securityConfig.lockoutUntil) {
        onUpdateSecurity({ ...securityConfig, failedAttempts: 0, lockoutUntil: undefined });
      }
      onUnlock();
    } else {
      const nextAttempts = Math.min(MAX_FAILED_ATTEMPTS, failedAttempts + 1);
      if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
        const until = Date.now() + LOCKOUT_DURATION_MS;
        setNowMs(Date.now());
        onUpdateSecurity({
          ...securityConfig,
          failedAttempts: MAX_FAILED_ATTEMPTS,
          lockoutUntil: until,
        });
        setGateError(
          'Maximum 5 wrong attempts reached. PIN area is locked for 5 minutes.'
        );
      } else {
        onUpdateSecurity({
          ...securityConfig,
          failedAttempts: nextAttempts,
          lockoutUntil: undefined,
        });
        const left = MAX_FAILED_ATTEMPTS - nextAttempts;
        setGateError(
          `${securityConfig.method === 'pin' ? 'Incorrect PIN' : 'Incorrect password'}. ${left} ${
            left === 1 ? 'attempt' : 'attempts'
          } remaining.`
        );
      }
      if (securityConfig.method === 'pin') {
        setUnlockInput('');
      }
    }
  };

  const handleKeypadDigit = (digit: string) => {
    if (isPinLockedOut || unlockInput.length >= expectedPinLength) return;
    const next = unlockInput + digit;
    setUnlockInput(next);
    setGateError(null);
    if (next.length === expectedPinLength) {
      void handleVerifySecret(next);
    }
  };

  const handleBiometricUnlock = async () => {
    if (isPinLockedOut) return;
    setIsVerifyingBio(true);
    setGateError(null);
    const res = await verifyDeviceBiometrics(securityConfig.webAuthnCredentialId);
    setIsVerifyingBio(false);
    if (res.verified) {
      setUnlockInput('');
      if (failedAttempts > 0 || securityConfig.lockoutUntil) {
        onUpdateSecurity({ ...securityConfig, failedAttempts: 0, lockoutUntil: undefined });
      }
      onUnlock();
    } else {
      setGateError(res.reason || 'Biometric verification failed. Use your PIN or Password.');
    }
  };

  const handleRecoverWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError(null);
    const normalizedCode = recoveryCodeInput.trim().toUpperCase();
    const codeHash = await hashSecret(normalizedCode);

    if (codeHash !== securityConfig.recoveryCodeHash) {
      setGateError('Invalid recovery code. Check formatting (e.g. XXXX-XXXX-XXXX).');
      return;
    }

    if (securityConfig.method === 'pin') {
      if (!/^\d+$/.test(newPinAfterRecovery) || newPinAfterRecovery.length < 4) {
        setGateError('Enter a new PIN of at least 4 digits.');
        return;
      }
    } else if (newPinAfterRecovery.length < 6) {
      setGateError('Enter a new password of at least 6 characters.');
      return;
    }

    const nextSecretHash = await hashSecret(newPinAfterRecovery);
    onUpdateSecurity({
      ...securityConfig,
      secretHash: nextSecretHash,
      pinLength: securityConfig.method === 'pin' ? newPinAfterRecovery.length : undefined,
      failedAttempts: 0,
      lockoutUntil: undefined,
    });
    setRecoveryMode(false);
    setRecoveryCodeInput('');
    setNewPinAfterRecovery('');
    setUnlockInput('');
    onUnlock();
  };

  const handleAttachImages = async (files: FileList | File[] | null) => {
    if (!files || !selectedNote) return;
    try {
      const existing = selectedNote.images ?? [];
      const added = await processDroppedOrPickedImages(files, existing.length, 6);
      if (added.length > 0) {
        onUpdateArchivedNote({
          ...selectedNote,
          images: [...existing, ...added],
          updatedAt: Date.now(),
        });
      }
    } catch {
      // Ignore unsupported files
    }
  };

  const handleRemoveImage = (imgIdx: number) => {
    if (!selectedNote) return;
    const nextImages = (selectedNote.images ?? []).filter((_, i) => i !== imgIdx);
    onUpdateArchivedNote({
      ...selectedNote,
      images: nextImages,
      updatedAt: Date.now(),
    });
  };

  const handleCloseArchiveEditor = () => {
    if (
      selectedNote &&
      archiveEditorMode === 'new-modal' &&
      !selectedNote.title.trim() &&
      !selectedNote.content.trim() &&
      !(selectedNote.images && selectedNote.images.length > 0)
    ) {
      onDeleteArchivedNote(selectedNote.id);
    }
    setSelectedNoteId(null);
  };

  if (generatedRecovery) {
    return (
      <div className="max-w-lg mx-auto py-3 pb-24 md:pb-10">
        <div
          className={`p-6 sm:p-8 space-y-5 rounded-[30px] ${theme.windowClass}`}
          style={theme.windowStyle}
        >
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center"
            style={{
              backgroundColor: theme.primaryContainer,
              color: theme.onPrimaryContainer,
            }}
          >
            <ShieldCheck className="w-6 h-6" />
          </div>

          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Save Your Recovery Code
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5">
              Keep this code somewhere safe. It lets you recover your Secure Archive if you ever forget your {securityConfig.method === 'pin' ? 'PIN' : 'password'}.
            </p>
          </div>

          <div
            className={`p-4 flex items-center justify-between gap-3 ${theme.secondaryContainerClass}`}
            style={theme.secondaryContainerStyle}
          >
            <code className="font-mono text-base sm:text-lg font-bold tracking-wider text-slate-900 dark:text-white">
              {generatedRecovery}
            </code>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(generatedRecovery);
                setCopiedRecovery(true);
                setTimeout(() => setCopiedRecovery(false), 2000);
              }}
              className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${theme.buttonSecondaryClass}`}
              style={theme.buttonSecondaryStyle}
            >
              {copiedRecovery ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copiedRecovery ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setGeneratedRecovery(null);
              onUnlock();
            }}
            className={`w-full min-h-[48px] text-sm font-semibold cursor-pointer ${theme.buttonPrimaryClass}`}
            style={theme.buttonPrimaryStyle}
          >
            I Saved It — Open Secure Archive
          </button>
        </div>
      </div>
    );
  }

  /* First-time configuration including mandatory 8-choice Security Question */
  if (!securityConfig.isConfigured) {
    return (
      <div className="max-w-lg mx-auto py-2 pb-24 md:pb-10">
        <div
          className={`p-5 sm:p-7 space-y-4 rounded-[30px] ${theme.windowClass}`}
          style={theme.windowStyle}
        >
          <div className="flex items-start gap-3.5">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: theme.primaryContainer,
                color: theme.onPrimaryContainer,
              }}
            >
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                Set Up Secure Archive
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                Configure your PIN (4+ digits) or password, mandatory security question, and optional biometrics.
              </p>
            </div>
          </div>

          <form onSubmit={handleFirstTimeSetup} className="space-y-3">
            <div>
              <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Lock Method
              </span>
              <div
                className={`grid grid-cols-2 gap-1 ${theme.segmentedTrackClass}`}
                style={theme.segmentedTrackStyle}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSetupMethod('pin');
                    setSetupSecret('');
                    setSetupConfirm('');
                    setGateError(null);
                  }}
                  className={`min-h-[36px] min-w-0 px-2 sm:px-3 inline-flex items-center justify-center text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                    setupMethod === 'pin'
                      ? theme.segmentedActiveClass
                      : 'rounded-full border border-black text-slate-600 dark:text-slate-300'
                  }`}
                  style={setupMethod === 'pin' ? theme.segmentedActiveStyle : undefined}
                >
                  <span className="sm:hidden">PIN (4+ digits)</span>
                  <span className="hidden sm:inline">Numeric PIN (4+ digits)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSetupMethod('password');
                    setSetupSecret('');
                    setSetupConfirm('');
                    setGateError(null);
                  }}
                  className={`min-h-[36px] min-w-0 px-2 sm:px-3 inline-flex items-center justify-center text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                    setupMethod === 'password'
                      ? theme.segmentedActiveClass
                      : 'rounded-full border border-black text-slate-600 dark:text-slate-300'
                  }`}
                  style={setupMethod === 'password' ? theme.segmentedActiveStyle : undefined}
                >
                  <span className="sm:hidden">Password</span>
                  <span className="hidden sm:inline">Alphanumeric Password</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {setupMethod === 'pin' ? 'Create PIN (4+)' : 'Create Password (6+)'}
                  </label>
                  {setupMethod === 'pin' && setupSecret.length > 0 && (
                    <span
                      className={`text-[11px] font-medium tabular-nums ${
                        setupSecret.length >= 4 && /^\d+$/.test(setupSecret)
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {setupSecret.length} digits
                    </span>
                  )}
                </div>
                <input
                  type="password"
                  inputMode={setupMethod === 'pin' ? 'numeric' : 'text'}
                  maxLength={setupMethod === 'pin' ? 12 : 48}
                  value={setupSecret}
                  onChange={(e) => {
                    setSetupSecret(e.target.value);
                    setGateError(null);
                  }}
                  placeholder={setupMethod === 'pin' ? '4+ digits' : 'Enter password'}
                  className={`w-full min-h-[42px] px-3.5 rounded-2xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${theme.inputClass}`}
                  style={theme.inputStyle}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Confirm {setupMethod === 'pin' ? 'PIN' : 'Password'}
                </label>
                <input
                  type="password"
                  inputMode={setupMethod === 'pin' ? 'numeric' : 'text'}
                  maxLength={setupMethod === 'pin' ? 12 : 48}
                  value={setupConfirm}
                  onChange={(e) => {
                    setSetupConfirm(e.target.value);
                    setGateError(null);
                  }}
                  placeholder="Re-enter"
                  className={`w-full min-h-[42px] px-3.5 rounded-2xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${theme.inputClass}`}
                  style={theme.inputStyle}
                />
              </div>
            </div>

            {/* Mandatory Security Question (8 choices) */}
            <div
              className={`p-3 space-y-2 ${theme.secondaryContainerClass}`}
              style={theme.secondaryContainerStyle}
            >
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Mandatory Security Question (for Recovery Code generation)
              </label>
              <select
                value={setupQuestion}
                onChange={(e) => setSetupQuestion(e.target.value)}
                className={`w-full min-h-[40px] px-3 rounded-xl text-xs font-medium text-slate-900 dark:text-white focus:outline-none cursor-pointer ${theme.inputClass}`}
                style={theme.inputStyle}
              >
                {SECURITY_QUESTIONS.map((q) => (
                  <option
                    key={q}
                    value={q}
                    className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white"
                  >
                    {q}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={setupAnswer}
                onChange={(e) => {
                  setSetupAnswer(e.target.value);
                  setGateError(null);
                }}
                placeholder="Your answer (required)"
                className={`w-full min-h-[40px] px-3.5 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none ${theme.inputClass}`}
                style={theme.inputStyle}
              />
            </div>

            <div
              className={`p-3 flex items-center justify-between gap-3 ${theme.secondaryContainerClass}`}
              style={theme.secondaryContainerStyle}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Fingerprint className="w-5 h-5 shrink-0" style={{ color: theme.accentColor }} />
                <div className="min-w-0">
                  <span className="block text-xs sm:text-sm font-medium text-slate-900 dark:text-white">
                    Fingerprint / Face Unlock
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    {setupBiometrics && enrolledCredId
                      ? 'Hardware biometric key registered'
                      : 'Register device biometric prompt'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={isEnrollingBio}
                onClick={handleToggleSetupBiometrics}
                className={`min-h-[36px] px-3 text-xs font-semibold shrink-0 cursor-pointer ${
                  setupBiometrics ? theme.buttonPrimaryClass : theme.buttonSecondaryClass
                }`}
                style={setupBiometrics ? theme.buttonPrimaryStyle : theme.buttonSecondaryStyle}
              >
                {isEnrollingBio
                  ? 'Prompting...'
                  : setupBiometrics
                    ? 'Registered'
                    : 'Register'}
              </button>
            </div>

            {gateError && (
              <div
                role="alert"
                className={`p-3 rounded-2xl bg-rose-500/12 border border-rose-500/25 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300 ${
                  isGlass ? 'liquid-glass-surface' : ''
                }`}
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{gateError}</span>
              </div>
            )}

            <button
              type="submit"
              className={`w-full min-h-[46px] text-sm font-semibold cursor-pointer ${theme.buttonPrimaryClass}`}
              style={theme.buttonPrimaryStyle}
            >
              Create Lock & Protect Archive
            </button>
          </form>
        </div>
      </div>
    );
  }

  /* Compact Single-Screen Secure Archive Locked View (5-minute temporary lock on 5 wrong tries) */
  if (!isUnlocked) {
    return (
      <div className="max-w-md mx-auto py-0.5 sm:py-3 pb-20 md:pb-8">
        <div
          className={`p-5 sm:p-6 space-y-3.5 rounded-[30px] ${theme.windowClass}`}
          style={theme.windowStyle}
        >
          <div className="text-center space-y-1.5">
            <div
              className="w-11 h-11 rounded-2xl mx-auto flex items-center justify-center"
              style={{
                backgroundColor: isPinLockedOut
                  ? 'rgba(225, 29, 72, 0.16)'
                  : theme.primaryContainer,
                color: isPinLockedOut ? '#E11D48' : theme.onPrimaryContainer,
              }}
            >
              {isPinLockedOut ? <ShieldAlert className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white leading-tight">
              Secure Archive Locked
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Verify your identity to access {archivedCount} protected {archivedCount === 1 ? 'note' : 'notes'}.
            </p>
          </div>

          {!recoveryMode ? (
            <>
              <div className="flex justify-center">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold tabular-nums border ${
                    isGlass ? 'liquid-glass-surface' : ''
                  } ${
                    isPinLockedOut
                      ? 'bg-rose-500/15 border-rose-500/35 text-rose-700 dark:text-rose-300'
                      : failedAttempts >= 3
                        ? 'bg-amber-500/15 border-amber-500/35 text-amber-700 dark:text-amber-300'
                        : 'border-black/15 dark:border-white/15 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isPinLockedOut && <Clock className="w-3.5 h-3.5" />}
                  <span>
                    {isPinLockedOut
                      ? `Locked for ${formatCountdown(lockoutRemainingMs)} (5/5 wrong tries)`
                      : `Wrong attempts: ${failedAttempts} / ${MAX_FAILED_ATTEMPTS} (${remainingAttempts} left)`}
                  </span>
                </span>
              </div>

              {isPinLockedOut ? (
                <div
                  role="alert"
                  className={`p-4 rounded-2xl bg-rose-500/14 border border-rose-500/30 text-center space-y-2 ${
                    isGlass ? 'liquid-glass-surface' : ''
                  }`}
                >
                  <p className="text-xs font-bold text-rose-700 dark:text-rose-300">
                    PIN Area Temporarily Locked (5 Minutes)
                  </p>
                  <p className="text-[11px] text-rose-600 dark:text-rose-300/90 leading-relaxed">
                    Wait {formatCountdown(lockoutRemainingMs)} to try again, or unlock right away using Recover with Code or Security Settings below.
                  </p>
                </div>
              ) : (
                <>
                  {securityConfig.biometricsEnabled && securityConfig.webAuthnCredentialId && (
                    <button
                      type="button"
                      disabled={isVerifyingBio}
                      onClick={handleBiometricUnlock}
                      className={`w-full min-h-[44px] px-4 py-2 inline-flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer ${theme.buttonPrimaryClass}`}
                      style={theme.buttonPrimaryStyle}
                    >
                      <Fingerprint className="w-4 h-4" />
                      <ScanFace className="w-4 h-4" />
                      <span>
                        {isVerifyingBio ? 'Waiting for Biometric...' : 'Unlock with Biometrics'}
                      </span>
                    </button>
                  )}

                  {securityConfig.method === 'pin' ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-center gap-2.5 py-0.5 flex-wrap">
                        {Array.from({ length: expectedPinLength }).map((_, idx) => (
                          <span
                            key={idx}
                            className={`w-3 h-3 rounded-full border transition-all ${
                              idx < unlockInput.length
                                ? 'scale-110 border-transparent'
                                : 'border-slate-400/75 dark:border-slate-500'
                            }`}
                            style={
                              idx < unlockInput.length
                                ? { backgroundColor: theme.accentColor }
                                : undefined
                            }
                          />
                        ))}
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                          <button
                            key={digit}
                            type="button"
                            onClick={() => handleKeypadDigit(digit)}
                            className={`h-11 sm:h-12 text-base font-semibold tabular-nums cursor-pointer ${theme.buttonSecondaryClass}`}
                            style={theme.buttonSecondaryStyle}
                          >
                            {digit}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setUnlockInput((v) => v.slice(0, -1))}
                          aria-label="Delete digit"
                          className={`h-11 sm:h-12 flex items-center justify-center cursor-pointer ${theme.buttonSecondaryClass}`}
                          style={theme.buttonSecondaryStyle}
                        >
                          <Delete className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleKeypadDigit('0')}
                          className={`h-11 sm:h-12 text-base font-semibold tabular-nums cursor-pointer ${theme.buttonSecondaryClass}`}
                          style={theme.buttonSecondaryStyle}
                        >
                          0
                        </button>
                        <button
                          type="button"
                          disabled={unlockInput.length < 4}
                          onClick={() => handleVerifySecret(unlockInput)}
                          className={`h-11 sm:h-12 text-xs font-semibold flex items-center justify-center disabled:opacity-45 cursor-pointer ${theme.buttonPrimaryClass}`}
                          style={theme.buttonPrimaryStyle}
                        >
                          Unlock
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleVerifySecret(unlockInput);
                      }}
                      className="space-y-2.5"
                    >
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={unlockInput}
                          onChange={(e) => {
                            setUnlockInput(e.target.value);
                            setGateError(null);
                          }}
                          placeholder="Enter archive password"
                          className={`w-full min-h-[44px] pl-4 pr-11 rounded-2xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${theme.inputClass}`}
                          style={theme.inputStyle}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((s) => !s)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[34px] min-h-[34px] rounded-full border border-black flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
                          style={theme.buttonSecondaryStyle}
                        >
                          {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <button
                        type="submit"
                        disabled={!unlockInput}
                        className={`w-full min-h-[44px] text-sm font-semibold disabled:opacity-50 cursor-pointer ${theme.buttonPrimaryClass}`}
                        style={theme.buttonPrimaryStyle}
                      >
                        Unlock with Password
                      </button>
                    </form>
                  )}
                </>
              )}

              {gateError && !isPinLockedOut && (
                <div
                  role="alert"
                  className={`p-2.5 rounded-2xl bg-rose-500/12 border border-rose-500/25 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300 ${
                    isGlass ? 'liquid-glass-surface' : ''
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{gateError}</span>
                </div>
              )}

              <div
                className="flex items-center justify-between pt-2 border-t text-xs"
                style={{ borderColor: theme.dividerColor }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryMode(true);
                    setGateError(null);
                  }}
                  className={`px-3 py-1.5 font-medium inline-flex items-center gap-1.5 min-h-[34px] cursor-pointer ${theme.buttonSecondaryClass}`}
                  style={theme.buttonSecondaryStyle}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Recover with Code</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenSecuritySettings}
                  className={`px-3 py-1.5 font-semibold min-h-[34px] cursor-pointer ${theme.buttonSecondaryClass}`}
                  style={{ ...theme.buttonSecondaryStyle, color: theme.accentColor }}
                >
                  Security Settings
                </button>
              </div>
            </>
          ) : (
            <form onSubmit={handleRecoverWithCode} className="space-y-3.5">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryMode(false);
                    setGateError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 text-xs font-medium cursor-pointer min-h-[36px] ${theme.buttonSecondaryClass}`}
                  style={theme.buttonSecondaryStyle}
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to unlock</span>
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Recovery Code
                </label>
                <input
                  type="text"
                  value={recoveryCodeInput}
                  onChange={(e) => setRecoveryCodeInput(e.target.value)}
                  placeholder="XXXX-XXXX-XXXX"
                  className={`w-full min-h-[42px] px-4 rounded-2xl font-mono text-sm uppercase text-slate-900 dark:text-white focus:outline-none ${theme.inputClass}`}
                  style={theme.inputStyle}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  New {securityConfig.method === 'pin' ? 'PIN (4+ digits)' : 'Password'}
                </label>
                <input
                  type="password"
                  value={newPinAfterRecovery}
                  onChange={(e) => setNewPinAfterRecovery(e.target.value)}
                  placeholder={securityConfig.method === 'pin' ? 'Enter new pin' : 'Enter new password'}
                  className={`w-full min-h-[42px] px-4 rounded-2xl text-sm text-slate-900 dark:text-white focus:outline-none ${theme.inputClass}`}
                  style={theme.inputStyle}
                />
              </div>

              {gateError && (
                <div
                  role="alert"
                  className={`p-3 rounded-2xl bg-rose-500/12 border border-rose-500/25 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300 ${
                    isGlass ? 'liquid-glass-surface' : ''
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{gateError}</span>
                </div>
              )}

              <button
                type="submit"
                className={`w-full min-h-[44px] text-sm font-semibold cursor-pointer ${theme.buttonPrimaryClass}`}
                style={theme.buttonPrimaryStyle}
              >
                Reset Lock & Unlock
              </button>

              <div
                className="pt-2 border-t text-center"
                style={{ borderColor: theme.dividerColor }}
              >
                <button
                  type="button"
                  onClick={() => {
                    onWipeArchive();
                    setRecoveryMode(false);
                    setUnlockInput('');
                  }}
                  className={`px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 min-h-[34px] cursor-pointer ${theme.buttonSecondaryClass}`}
                  style={theme.buttonSecondaryStyle}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset & wipe locked notes if code is lost</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-28 md:pb-10">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleAttachImages(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold mb-1" style={{ color: theme.accentColor }}>
            <LockOpen className="w-3.5 h-3.5" />
            <span>Identity Verified</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Secure Archive
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {archivedNotes.length} protected {archivedNotes.length === 1 ? 'note' : 'notes'} · Automatically locks when app closes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenSecuritySettings}
            className={`min-h-[42px] px-3.5 py-2 text-xs font-medium cursor-pointer ${theme.buttonSecondaryClass}`}
            style={theme.buttonSecondaryStyle}
          >
            Security Settings
          </button>

          {/* Red Lock Now Button with narrow black border */}
          <button
            type="button"
            onClick={onLock}
            className={`min-h-[42px] px-3.5 py-2 inline-flex items-center gap-1.5 text-xs font-semibold text-white border border-black cursor-pointer transition-all active:scale-[0.97] ${
              isGlass
                ? 'rounded-full liquid-glass-button hover:brightness-110'
                : 'rounded-full active:rounded-[14px] bg-rose-600 hover:bg-rose-700'
            }`}
            style={
              isGlass
                ? {
                    backgroundColor: 'rgba(225, 29, 72, 0.88)',
                    boxShadow:
                      'inset 0 1.5px 0 0 rgba(255,255,255,0.48), 0 8px 20px -6px rgba(225,29,72,0.52)',
                  }
                : undefined
            }
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Lock Now</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const created = onCreateArchivedNote();
              setArchiveEditorMode('new-modal');
              setSelectedNoteId(created.id);
            }}
            className={`min-h-[42px] px-4 py-2 inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${theme.buttonPrimaryClass}`}
            style={theme.buttonPrimaryStyle}
          >
            <Plus className="w-4 h-4" />
            <span>New Private Note</span>
          </button>
        </div>
      </div>

      {archivedNotes.length === 0 ? (
        <div
          className={`p-10 text-center ${theme.cardClass} ${theme.cardRadiusClass}`}
          style={theme.cardStyle}
        >
          <p className="text-base font-semibold text-slate-900 dark:text-white">
            Your Secure Archive is empty
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Create a private note here or move any note from your main workspace into the vault.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {archivedNotes.map((note, idx) => {
            const snippet = formatCardSnippet(note.content, 130);
            const firstPhoto = note.images?.[0];
            return (
              <motion.article
                key={note.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: Math.min(idx * 0.03, 0.18) }}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.99 }}
                onClick={() => {
                  setArchiveEditorMode('full-page');
                  setSelectedNoteId(note.id);
                }}
                className={`p-5 cursor-pointer flex flex-col justify-between gap-4 ${theme.cardClass} ${theme.cardRadiusClass}`}
                style={theme.cardStyle}
              >
                <div className="space-y-2.5">
                  {firstPhoto && (
                    <div className="w-full h-28 rounded-2xl overflow-hidden border border-black/15">
                      <img src={firstPhoto} alt={note.title || 'Photo'} className="w-full h-full object-cover" />
                    </div>
                  )}
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white line-clamp-2">
                    {note.title || 'Untitled Protected Note'}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3 overflow-hidden text-ellipsis">
                    {snippet || (firstPhoto ? 'Photo note — tap to open.' : 'Empty private note — tap to open.')}
                  </p>
                </div>

                <div
                  className="pt-2 border-t flex items-center justify-between text-xs text-slate-500 dark:text-slate-400"
                  style={{ borderColor: theme.dividerColor }}
                >
                  <span>Protected · {note.category}</span>
                  <span className="tabular-nums">{formatRelativeTime(note.updatedAt)}</span>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

      {/* Portaled New Private Note Modal & Full-Page Protected Note Window */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {selectedNote && archiveEditorMode === 'new-modal' && (
              <motion.div
                key={`archive-modal-${selectedNote.id}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                onClick={handleCloseArchiveEditor}
                onPointerDown={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
                className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/45 backdrop-blur-sm p-3 sm:p-4 md:p-6"
                role="dialog"
                aria-modal="true"
                aria-label="New protected note"
              >
                <motion.div
                  initial={{ opacity: 0, y: 44, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 48, scale: 0.94 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  drag="y"
                  dragControls={archiveDragControls}
                  dragListener={false}
                  dragConstraints={{ top: 0, bottom: 280 }}
                  dragElastic={{ top: 0.06, bottom: 0.45 }}
                  onDragEnd={(_, info) => {
                    if (info.offset.y > 95 || info.velocity.y > 420) {
                      handleCloseArchiveEditor();
                    }
                  }}
                  onClick={(e) => e.stopPropagation()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingPhoto(true);
                  }}
                  onDragLeave={() => setIsDraggingPhoto(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingPhoto(false);
                    void handleAttachImages(e.dataTransfer.files);
                  }}
                  className={`w-full md:max-w-xl h-[82dvh] md:h-[580px] p-4 sm:p-5 flex flex-col gap-3 rounded-[30px] overflow-hidden ${
                    theme.windowClass
                  } ${isDraggingPhoto ? 'ring-2' : ''}`}
                  style={
                    {
                      ...theme.windowStyle,
                      '--tw-ring-color': theme.accentColor,
                    } as React.CSSProperties
                  }
                >
                  <div
                    onPointerDown={(e) => archiveDragControls.start(e)}
                    className="shrink-0 -mt-1 pb-0.5 flex items-center justify-center cursor-grab active:cursor-grabbing touch-none"
                    title="Drag down or tap outside to close"
                  >
                    <span className="w-10 h-1.5 rounded-full bg-slate-400/55 dark:bg-slate-500/60" />
                  </div>

                  <div className="shrink-0 flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onRestoreToNotes(selectedNote.id);
                          setSelectedNoteId(null);
                        }}
                        className={`h-8 sm:h-9 px-2.5 inline-flex items-center gap-1 text-xs font-medium cursor-pointer ${theme.buttonSecondaryClass}`}
                        style={theme.buttonSecondaryStyle}
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        <span>Move</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        aria-label="Add photo"
                        className={`h-8 sm:h-9 px-2.5 inline-flex items-center gap-1 text-xs font-medium cursor-pointer ${theme.buttonSecondaryClass}`}
                        style={theme.buttonSecondaryStyle}
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Photo</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteArchivedNote(selectedNote.id);
                          setSelectedNoteId(null);
                        }}
                        aria-label="Delete protected note"
                        className={`h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center text-rose-600 dark:text-rose-400 cursor-pointer ${theme.buttonSecondaryClass}`}
                        style={theme.buttonSecondaryStyle}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={handleCloseArchiveEditor}
                        className={`h-8 sm:h-9 px-3 text-xs font-semibold cursor-pointer ${theme.buttonPrimaryClass}`}
                        style={theme.buttonPrimaryStyle}
                      >
                        Done
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={selectedNote.title}
                    onChange={(e) =>
                      onUpdateArchivedNote({
                        ...selectedNote,
                        title: e.target.value,
                        updatedAt: Date.now(),
                      })
                    }
                    placeholder="Protected note title"
                    className={`shrink-0 w-full px-3.5 py-2 rounded-2xl text-lg font-bold text-slate-900 dark:text-white focus:outline-none ${theme.inputClass}`}
                    style={theme.inputStyle}
                  />

                  {selectedNote.images && selectedNote.images.length > 0 && (
                    <div className="shrink-0 flex items-center gap-2 overflow-x-auto pb-1">
                      {selectedNote.images.map((imgSrc, imgIdx) => (
                        <div
                          key={imgIdx}
                          className="relative w-18 h-18 rounded-xl overflow-hidden shrink-0 border border-black/25"
                        >
                          <img src={imgSrc} alt="Attachment" className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() => handleRemoveImage(imgIdx)}
                            aria-label="Remove photo"
                            className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/80 text-white border border-black flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <textarea
                    value={selectedNote.content}
                    onChange={(e) =>
                      onUpdateArchivedNote({
                        ...selectedNote,
                        content: e.target.value,
                        updatedAt: Date.now(),
                      })
                    }
                    placeholder="Write private note... (drag & drop photos or tap Photo above)"
                    className={`flex-1 min-h-0 w-full p-3.5 rounded-2xl text-sm leading-relaxed text-slate-800 dark:text-slate-100 focus:outline-none resize-none overflow-y-auto ${theme.inputClass}`}
                    style={theme.inputStyle}
                  />
                </motion.div>
              </motion.div>
            )}

            {selectedNote && archiveEditorMode === 'full-page' && (
              <motion.div
                key={`archive-full-${selectedNote.id}`}
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                onClick={handleCloseArchiveEditor}
                onPointerDown={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
                className="fixed inset-0 z-50 flex flex-col overflow-hidden"
                style={theme.canvasStyle}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingPhoto(true);
                }}
                onDragLeave={() => setIsDraggingPhoto(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingPhoto(false);
                  void handleAttachImages(e.dataTransfer.files);
                }}
                role="dialog"
                aria-modal="true"
                aria-label="Protected note details"
              >
                <AmbientBackdrop theme={theme} />
                <header
                  onClick={(e) => e.stopPropagation()}
                  className={`relative z-10 px-2.5 sm:px-5 h-14 flex items-center justify-between gap-1.5 border-b shrink-0 ${theme.chromeClass}`}
                  style={theme.chromeStyle}
                >
                  <button
                    type="button"
                    onClick={handleCloseArchiveEditor}
                    aria-label="Back to Secure Archive"
                    className={`h-8 sm:h-9 px-2 sm:px-3 inline-flex items-center gap-1 text-xs font-semibold shrink-0 cursor-pointer ${theme.buttonSecondaryClass}`}
                    style={theme.buttonSecondaryStyle}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Back</span>
                  </button>

                  <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      aria-label="Add photo"
                      className={`h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center cursor-pointer ${theme.buttonSecondaryClass}`}
                      style={theme.buttonSecondaryStyle}
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onRestoreToNotes(selectedNote.id);
                        setSelectedNoteId(null);
                      }}
                      className={`h-8 sm:h-9 px-2.5 inline-flex items-center gap-1 text-xs font-medium cursor-pointer ${theme.buttonSecondaryClass}`}
                      style={theme.buttonSecondaryStyle}
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Move to Notes</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onDeleteArchivedNote(selectedNote.id);
                        setSelectedNoteId(null);
                      }}
                      aria-label="Delete protected note"
                      className={`h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center text-rose-600 dark:text-rose-400 cursor-pointer ${theme.buttonSecondaryClass}`}
                      style={theme.buttonSecondaryStyle}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={handleCloseArchiveEditor}
                      className={`h-8 sm:h-9 px-2.5 sm:px-3.5 inline-flex items-center gap-1 text-xs font-semibold cursor-pointer ${theme.buttonPrimaryClass}`}
                      style={theme.buttonPrimaryStyle}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Done</span>
                    </button>
                  </div>
                </header>

                <div className="relative z-10 flex-1 min-h-0 p-3 sm:p-6 flex flex-col overflow-hidden">
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className={`max-w-3xl w-full mx-auto flex-1 min-h-0 flex flex-col p-4 sm:p-6 gap-3 rounded-[28px] overflow-hidden ${
                      theme.windowClass
                    } ${isDraggingPhoto ? 'ring-2' : ''}`}
                    style={
                      {
                        ...theme.windowStyle,
                        '--tw-ring-color': theme.accentColor,
                      } as React.CSSProperties
                    }
                  >
                    <div
                      className="shrink-0 inline-flex items-center gap-1.5 text-xs font-semibold"
                      style={{ color: theme.accentColor }}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Secure Archive Note</span>
                    </div>

                    <input
                      type="text"
                      value={selectedNote.title}
                      onChange={(e) =>
                        onUpdateArchivedNote({
                          ...selectedNote,
                          title: e.target.value,
                          updatedAt: Date.now(),
                        })
                      }
                      placeholder="Protected note title"
                      className={`shrink-0 w-full px-4 py-2.5 text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 rounded-2xl ${theme.inputClass}`}
                      style={
                        {
                          ...theme.inputStyle,
                          '--tw-ring-color': theme.accentColor,
                        } as React.CSSProperties
                      }
                    />

                    {selectedNote.images && selectedNote.images.length > 0 && (
                      <div className="shrink-0 flex items-center gap-2 overflow-x-auto pb-1">
                        {selectedNote.images.map((imgSrc, imgIdx) => (
                          <div
                            key={imgIdx}
                            className="relative w-20 h-20 rounded-xl overflow-hidden shrink-0 border border-black/25"
                          >
                            <img src={imgSrc} alt="Attachment" className="w-full h-full object-cover" />
                            <button
                              type="button"
                              onClick={() => handleRemoveImage(imgIdx)}
                              aria-label="Remove photo"
                              className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/80 text-white border border-black flex items-center justify-center cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <textarea
                      value={selectedNote.content}
                      onChange={(e) =>
                        onUpdateArchivedNote({
                          ...selectedNote,
                          content: e.target.value,
                          updatedAt: Date.now(),
                        })
                      }
                      placeholder="Write private note..."
                      className={`flex-1 min-h-0 w-full p-4 text-base leading-relaxed text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 resize-none overflow-y-auto rounded-2xl ${theme.inputClass}`}
                      style={
                        {
                          ...theme.inputStyle,
                          '--tw-ring-color': theme.accentColor,
                        } as React.CSSProperties
                      }
                    />

                    <div className="shrink-0 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Protected · {selectedNote.category}</span>
                      <span className="tabular-nums">Edited {formatRelativeTime(selectedNote.updatedAt)}</span>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
