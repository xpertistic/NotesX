import type React from 'react';
import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Fingerprint,
  Hand,
  KeyRound,
  Moon,
  Palette,
  Pin,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sun,
  Trash2,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { PALETTES, type ResolvedThemeTokens } from '../themes';
import type {
  AppearanceMode,
  AppSettings,
  DesignStyle,
  LockMethod,
  NoteItem,
  PaletteId,
  SecurityConfig,
} from '../types';
import { enrollDeviceBiometrics } from '../utils/biometrics';
import { generateRecoveryCode, hashSecret, SECURITY_QUESTIONS } from '../utils/storage';
import { formatCardSnippet, formatRelativeTime } from './NotesView';

export type SettingsSectionId = 'themes' | 'security' | 'features';

interface SettingsViewProps {
  settings: AppSettings;
  theme: ResolvedThemeTokens;
  securityConfig: SecurityConfig;
  deletedNotes: NoteItem[];
  initialSection?: SettingsSectionId;
  onUpdateSettings: (next: AppSettings) => void;
  onUpdateSecurity: (next: SecurityConfig) => void;
  onRestoreDeletedNote: (id: string) => void;
  onPermanentlyDeleteNote: (id: string) => void;
  onResetArchiveAndLock: () => void;
  onNavigateToArchive: () => void;
}

export function SettingsView({
  settings,
  theme,
  securityConfig,
  deletedNotes,
  initialSection = 'themes',
  onUpdateSettings,
  onUpdateSecurity,
  onRestoreDeletedNote,
  onPermanentlyDeleteNote,
  onResetArchiveAndLock,
  onNavigateToArchive,
}: SettingsViewProps) {
  const [activeSection, setActiveSection] = useState<SettingsSectionId>(initialSection);
  const [showDeletedNotes, setShowDeletedNotes] = useState(false);
  const [selectedDeletedId, setSelectedDeletedId] = useState<string | null>(null);

  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  const [currentSecret, setCurrentSecret] = useState('');
  const [newMethod, setNewMethod] = useState<LockMethod>(securityConfig.method);
  const [newSecret, setNewSecret] = useState('');
  const [confirmNewSecret, setConfirmNewSecret] = useState('');
  const [selectedQuestion, setSelectedQuestion] = useState<string>(
    securityConfig.securityQuestion || SECURITY_QUESTIONS[0]
  );
  const [questionAnswer, setQuestionAnswer] = useState('');
  const [secFeedback, setSecFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [recoveryAnswerVerify, setRecoveryAnswerVerify] = useState('');
  const [recoveryGateError, setRecoveryGateError] = useState<string | null>(null);
  const [regeneratedCode, setRegeneratedCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [isEnrollingBio, setIsEnrollingBio] = useState(false);

  const setStyle = (designStyle: DesignStyle) =>
    onUpdateSettings({ ...settings, designStyle });

  const setAppearance = (appearance: AppearanceMode) =>
    onUpdateSettings({ ...settings, appearance });

  const setPalette = (palette: PaletteId) =>
    onUpdateSettings({ ...settings, palette });

  const handleToggleBiometrics = async () => {
    setSecFeedback(null);
    if (!securityConfig.isConfigured) {
      setSecFeedback({ type: 'err', text: 'Configure a PIN or password first.' });
      return;
    }

    if (!securityConfig.biometricsEnabled || !securityConfig.webAuthnCredentialId) {
      setIsEnrollingBio(true);
      const bio = await enrollDeviceBiometrics();
      setIsEnrollingBio(false);
      if (!bio.enrolled || !bio.credentialId) {
        setSecFeedback({
          type: 'err',
          text:
            bio.error ||
            'Device biometric hardware could not be enrolled in this browser.',
        });
        return;
      }
      onUpdateSecurity({
        ...securityConfig,
        biometricsEnabled: true,
        webAuthnCredentialId: bio.credentialId,
      });
      setSecFeedback({
        type: 'ok',
        text: 'Hardware biometric passkey registered for Secure Archive.',
      });
    } else {
      onUpdateSecurity({
        ...securityConfig,
        biometricsEnabled: false,
        webAuthnCredentialId: undefined,
      });
      setSecFeedback({ type: 'ok', text: 'Biometric unlock disabled.' });
    }
  };

  const handleUpdateCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecFeedback(null);

    if (securityConfig.isConfigured) {
      const currentHash = await hashSecret(currentSecret);
      if (
        currentHash !== securityConfig.secretHash &&
        currentHash !== securityConfig.recoveryCodeHash
      ) {
        setSecFeedback({
          type: 'err',
          text: 'Current PIN/password or recovery code does not match.',
        });
        return;
      }
    }

    if (newMethod === 'pin') {
      if (!/^\d+$/.test(newSecret) || newSecret.length < 4) {
        setSecFeedback({ type: 'err', text: 'New PIN must be at least 4 digits.' });
        return;
      }
    } else if (newSecret.length < 6) {
      setSecFeedback({ type: 'err', text: 'New password must be at least 6 characters.' });
      return;
    }

    if (newSecret !== confirmNewSecret) {
      setSecFeedback({ type: 'err', text: 'New credentials do not match.' });
      return;
    }

    const normalizedAnswer = questionAnswer.trim().toLowerCase();
    if (normalizedAnswer.length < 2) {
      setSecFeedback({
        type: 'err',
        text: 'Please choose a security question and enter an answer (min 2 characters).',
      });
      return;
    }

    const [secretHash, securityAnswerHash] = await Promise.all([
      hashSecret(newSecret),
      hashSecret(normalizedAnswer),
    ]);

    let recoveryCodeHash = securityConfig.recoveryCodeHash;
    let freshCode: string | null = null;
    if (!recoveryCodeHash) {
      freshCode = generateRecoveryCode();
      recoveryCodeHash = await hashSecret(freshCode);
    }

    onUpdateSecurity({
      ...securityConfig,
      isConfigured: true,
      method: newMethod,
      secretHash,
      pinLength: newMethod === 'pin' ? newSecret.length : undefined,
      failedAttempts: 0,
      lockoutUntil: undefined,
      securityQuestion: selectedQuestion,
      securityAnswerHash,
      recoveryCodeHash,
    });

    setCurrentSecret('');
    setNewSecret('');
    setConfirmNewSecret('');
    setQuestionAnswer('');
    if (freshCode) {
      setRegeneratedCode(freshCode);
    }
    setSecFeedback({ type: 'ok', text: 'Secure Archive lock credentials & security question saved.' });
  };

  const handleRegenerateRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryGateError(null);
    setSecFeedback(null);

    if (!securityConfig.isConfigured || !securityConfig.securityAnswerHash) {
      setRecoveryGateError('Set up a PIN/password and security question first.');
      return;
    }

    const normalized = recoveryAnswerVerify.trim().toLowerCase();
    if (!normalized) {
      setRecoveryGateError('Answer your security question to generate a new recovery code.');
      return;
    }

    const answerHash = await hashSecret(normalized);
    if (answerHash !== securityConfig.securityAnswerHash) {
      setRecoveryGateError('Incorrect answer to the security question. Access denied.');
      return;
    }

    const code = generateRecoveryCode();
    const recoveryCodeHash = await hashSecret(code);
    onUpdateSecurity({
      ...securityConfig,
      recoveryCodeHash,
    });
    setRegeneratedCode(code);
    setRecoveryAnswerVerify('');
    setSecFeedback({
      type: 'ok',
      text: 'Security question verified. New recovery code generated.',
    });
  };

  const isGlass = theme.style === 'liquid-glass';

  return (
    <div className="space-y-6 pb-28 md:pb-10">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Settings
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Customize the hybrid M3E / Liquid Glass theme engine and Secure Archive protection.
          </p>
        </div>

        <div
          className={`grid grid-cols-3 gap-1 w-full sm:w-fit lg:w-auto lg:shrink-0 items-center ${theme.segmentedTrackClass}`}
          style={theme.segmentedTrackStyle}
          role="tablist"
          aria-label="Settings sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'themes'}
            onClick={() => setActiveSection('themes')}
            className={`min-h-[38px] min-w-0 px-2.5 sm:px-4 py-1.5 inline-flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
              activeSection === 'themes'
                ? theme.segmentedActiveClass
                : 'rounded-full border border-black text-slate-600 dark:text-slate-300'
            }`}
            style={activeSection === 'themes' ? theme.segmentedActiveStyle : undefined}
          >
            <Palette className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate">Themes</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'security'}
            onClick={() => setActiveSection('security')}
            className={`min-h-[38px] min-w-0 px-2.5 sm:px-4 py-1.5 inline-flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
              activeSection === 'security'
                ? theme.segmentedActiveClass
                : 'rounded-full border border-black text-slate-600 dark:text-slate-300'
            }`}
            style={activeSection === 'security' ? theme.segmentedActiveStyle : undefined}
          >
            <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate">Security</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'features'}
            onClick={() => {
              setActiveSection('features');
              setShowDeletedNotes(false);
              setSelectedDeletedId(null);
            }}
            className={`min-h-[38px] min-w-0 px-2.5 sm:px-4 py-1.5 inline-flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
              activeSection === 'features'
                ? theme.segmentedActiveClass
                : 'rounded-full border border-black text-slate-600 dark:text-slate-300'
            }`}
            style={activeSection === 'features' ? theme.segmentedActiveStyle : undefined}
          >
            <Sliders className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate">Features</span>
          </button>
        </div>
      </div>

      {activeSection === 'themes' ? (
        <div className="space-y-5">
          {/* Design System & Appearance */}
          <section
            className={`p-6 space-y-4 ${theme.cardClass} ${theme.cardRadiusClass}`}
            style={theme.cardStyle}
          >
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Design System Style
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Switch immediately between Google Pixel Material 3 Expressive and iOS Liquid Glass.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={() => setStyle('m3e')}
                className={`p-4 text-left transition-all cursor-pointer ${
                  settings.designStyle === 'm3e'
                    ? `${theme.buttonPrimaryClass} rounded-[24px] ring-2 ring-offset-2`
                    : `${theme.buttonSecondaryClass} rounded-[24px] opacity-90 hover:opacity-100`
                }`}
                style={
                  settings.designStyle === 'm3e'
                    ? ({
                        ...theme.buttonPrimaryStyle,
                        borderRadius: '24px',
                        '--tw-ring-color': theme.accentColor,
                      } as React.CSSProperties)
                    : { ...theme.buttonSecondaryStyle, borderRadius: '24px' }
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold">M3E Expressive</span>
                  {settings.designStyle === 'm3e' && <Check className="w-4 h-4 shrink-0" />}
                </div>
                <p className="text-xs opacity-85 mt-1 leading-relaxed">
                  Material 3 elevated surface layers inspired by Now Playing, with tonal containers and morphing pills.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setStyle('liquid-glass')}
                className={`p-4 text-left transition-all cursor-pointer ${
                  settings.designStyle === 'liquid-glass'
                    ? 'rounded-[24px] liquid-glass-button border border-black ring-2 ring-offset-2'
                    : `${theme.buttonSecondaryClass} rounded-[24px] opacity-90 hover:opacity-100`
                }`}
                style={
                  settings.designStyle === 'liquid-glass'
                    ? ({
                        ...theme.buttonPrimaryStyle,
                        borderRadius: '24px',
                        '--tw-ring-color': theme.accentColor,
                      } as React.CSSProperties)
                    : { ...theme.buttonSecondaryStyle, borderRadius: '24px' }
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold">Liquid Glass</span>
                  {settings.designStyle === 'liquid-glass' && <Check className="w-4 h-4 shrink-0" />}
                </div>
                <p className="text-xs opacity-90 mt-1 leading-relaxed">
                  Uniform glassmorphism across windows, nav bars, inputs, and buttons with ambient blur & glossy depth.
                </p>
              </button>
            </div>

            {/* Light / Dark Appearance Toggle */}
            <div
              className="pt-3 border-t flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
              style={{ borderColor: theme.dividerColor }}
            >
              <div className="min-w-0">
                <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                  Surface Appearance
                </span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  Adaptive daylight or low-light canvas
                </span>
              </div>
              <div
                className={`inline-grid grid-cols-2 gap-1 shrink-0 ${theme.segmentedTrackClass}`}
                style={theme.segmentedTrackStyle}
              >
                <button
                  type="button"
                  onClick={() => setAppearance('light')}
                  className={`min-h-[36px] px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    settings.appearance === 'light'
                      ? theme.segmentedActiveClass
                      : 'rounded-full border border-black text-slate-600 dark:text-slate-300'
                  }`}
                  style={settings.appearance === 'light' ? theme.segmentedActiveStyle : undefined}
                >
                  <Sun className="w-3.5 h-3.5 shrink-0" />
                  <span>Light</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAppearance('dark')}
                  className={`min-h-[36px] px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    settings.appearance === 'dark'
                      ? theme.segmentedActiveClass
                      : 'rounded-full border border-black text-slate-600 dark:text-slate-300'
                  }`}
                  style={settings.appearance === 'dark' ? theme.segmentedActiveStyle : undefined}
                >
                  <Moon className="w-3.5 h-3.5 shrink-0" />
                  <span>Dark</span>
                </button>
              </div>
            </div>
          </section>

          {/* 7 Color Palettes */}
          <section
            className={`p-6 space-y-4 ${theme.cardClass} ${theme.cardRadiusClass}`}
            style={theme.cardStyle}
          >
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Color Palettes
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Colors tint your navigation bars, buttons, and soft card highlights.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {PALETTES.map((pal) => {
                const selected = settings.palette === pal.id;
                return (
                  <button
                    key={pal.id}
                    type="button"
                    onClick={() => setPalette(pal.id)}
                    className={`px-4 py-3.5 text-left flex items-center gap-3 transition-all cursor-pointer min-h-[64px] rounded-[22px] border border-black ${
                      isGlass
                        ? 'liquid-glass-surface'
                        : theme.buttonSecondaryClass
                    } ${selected ? 'ring-2' : 'opacity-90 hover:opacity-100'}`}
                    style={
                      {
                        ...theme.buttonSecondaryStyle,
                        borderRadius: '22px',
                        ...(selected ? { '--tw-ring-color': pal.swatchHex } : {}),
                      } as React.CSSProperties
                    }
                  >
                    <span
                      className="w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-white shadow-xs"
                      style={{ backgroundColor: pal.swatchHex }}
                    >
                      {selected && <Check className="w-4 h-4" />}
                    </span>
                    <div className="flex-1">
                      <span className="block text-sm font-bold text-slate-900 dark:text-white leading-tight whitespace-normal">
                        {pal.name}
                      </span>
                      <span className="block text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-snug whitespace-normal">
                        {pal.subtitle}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      ) : activeSection === 'security' ? (
        /* Security Settings Panel */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section
            className={`lg:col-span-7 p-6 space-y-5 ${theme.cardClass} ${theme.cardRadiusClass}`}
            style={theme.cardStyle}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {securityConfig.isConfigured
                    ? 'Change PIN or Password'
                    : 'Configure Secure Archive Lock'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {securityConfig.isConfigured
                    ? 'Verify with your current credential or recovery code to update your lock and security question.'
                    : 'Set up a PIN (4+ digits) or password and choose a mandatory security question.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onNavigateToArchive}
                className={`px-3 py-1.5 text-xs font-semibold shrink-0 cursor-pointer ${theme.buttonSecondaryClass}`}
                style={{ ...theme.buttonSecondaryStyle, color: theme.accentColor }}
              >
                Open Archive
              </button>
            </div>

            <form onSubmit={handleUpdateCredentials} className="space-y-4">
              {securityConfig.isConfigured && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Current {securityConfig.method === 'pin' ? 'PIN' : 'Password'} or Recovery Code
                  </label>
                  <input
                    type="password"
                    value={currentSecret}
                    onChange={(e) => setCurrentSecret(e.target.value)}
                    placeholder="Enter current credential"
                    className={`w-full min-h-[44px] px-4 rounded-2xl text-sm text-slate-900 dark:text-white focus:outline-none ${theme.inputClass}`}
                    style={theme.inputStyle}
                  />
                </div>
              )}

              <div>
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Lock Pattern
                </span>
                <div
                  className={`grid grid-cols-2 gap-1 ${theme.segmentedTrackClass}`}
                  style={theme.segmentedTrackStyle}
                >
                  <button
                    type="button"
                    onClick={() => setNewMethod('pin')}
                    className={`min-h-[38px] min-w-0 px-2 sm:px-3 inline-flex items-center justify-center text-[11px] sm:text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      newMethod === 'pin'
                        ? theme.segmentedActiveClass
                        : 'rounded-full border border-black text-slate-600 dark:text-slate-300'
                    }`}
                    style={newMethod === 'pin' ? theme.segmentedActiveStyle : undefined}
                  >
                    <span className="sm:hidden">PIN (4+ digits)</span>
                    <span className="hidden sm:inline">Numeric PIN (4+ digits)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewMethod('password')}
                    className={`min-h-[38px] min-w-0 px-2 sm:px-3 inline-flex items-center justify-center text-[11px] sm:text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      newMethod === 'password'
                        ? theme.segmentedActiveClass
                        : 'rounded-full border border-black text-slate-600 dark:text-slate-300'
                    }`}
                    style={newMethod === 'password' ? theme.segmentedActiveStyle : undefined}
                  >
                    Password
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    New {newMethod === 'pin' ? 'PIN' : 'Password'}
                  </label>
                  <input
                    type="password"
                    inputMode={newMethod === 'pin' ? 'numeric' : 'text'}
                    maxLength={newMethod === 'pin' ? 12 : 48}
                    value={newSecret}
                    onChange={(e) => setNewSecret(e.target.value)}
                    placeholder={newMethod === 'pin' ? '4+ digits' : 'Min 6 chars'}
                    className={`w-full min-h-[44px] px-4 rounded-2xl text-sm text-slate-900 dark:text-white focus:outline-none ${theme.inputClass}`}
                    style={theme.inputStyle}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Confirm New {newMethod === 'pin' ? 'PIN' : 'Password'}
                  </label>
                  <input
                    type="password"
                    inputMode={newMethod === 'pin' ? 'numeric' : 'text'}
                    maxLength={newMethod === 'pin' ? 12 : 48}
                    value={confirmNewSecret}
                    onChange={(e) => setConfirmNewSecret(e.target.value)}
                    placeholder="Re-enter"
                    className={`w-full min-h-[44px] px-4 rounded-2xl text-sm text-slate-900 dark:text-white focus:outline-none ${theme.inputClass}`}
                    style={theme.inputStyle}
                  />
                </div>
              </div>

              {/* Mandatory 8-Choice Security Question */}
              <div
                className={`p-4 space-y-2.5 ${theme.secondaryContainerClass}`}
                style={theme.secondaryContainerStyle}
              >
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Security Question (Mandatory)
                </label>
                <select
                  value={selectedQuestion}
                  onChange={(e) => setSelectedQuestion(e.target.value)}
                  className={`w-full min-h-[42px] px-3.5 rounded-xl text-xs font-medium text-slate-900 dark:text-white focus:outline-none cursor-pointer ${theme.inputClass}`}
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
                  value={questionAnswer}
                  onChange={(e) => setQuestionAnswer(e.target.value)}
                  placeholder="Enter your security answer (required)"
                  className={`w-full min-h-[42px] px-3.5 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none ${theme.inputClass}`}
                  style={theme.inputStyle}
                />
              </div>

              {secFeedback && (
                <div
                  role="status"
                  className={`p-3 rounded-2xl border flex items-center gap-2 text-xs ${
                    isGlass ? 'liquid-glass-surface' : ''
                  } ${
                    secFeedback.type === 'ok'
                      ? 'bg-emerald-500/12 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/12 border-rose-500/25 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {secFeedback.type === 'ok' ? (
                    <Check className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{secFeedback.text}</span>
                </div>
              )}

              <button
                type="submit"
                className={`min-h-[46px] px-5 text-sm font-semibold cursor-pointer ${theme.buttonPrimaryClass}`}
                style={theme.buttonPrimaryStyle}
              >
                {securityConfig.isConfigured ? 'Update Lock Credentials' : 'Enable Lock'}
              </button>
            </form>
          </section>

          <div className="lg:col-span-5 space-y-5">
            {/* Biometric Preferences */}
            <section
              className={`p-6 space-y-4 ${theme.cardClass} ${theme.cardRadiusClass}`}
              style={theme.cardStyle}
            >
              <div className="flex items-start gap-3">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: theme.primaryContainer,
                    color: theme.onPrimaryContainer,
                  }}
                >
                  <Fingerprint className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Biometric Unlock
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Register Fingerprint or Facial Recognition via device WebAuthn authenticator.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isEnrollingBio}
                onClick={handleToggleBiometrics}
                className={`w-full min-h-[44px] px-4 text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer disabled:opacity-60 ${theme.buttonSecondaryClass}`}
                style={theme.buttonSecondaryStyle}
              >
                <span>
                  {isEnrollingBio
                    ? 'Waiting for Biometric Prompt...'
                    : securityConfig.biometricsEnabled && securityConfig.webAuthnCredentialId
                      ? 'Hardware Biometrics Registered'
                      : 'Register Fingerprint / Face Unlock'}
                </span>
                <span
                  className="px-2.5 py-0.5 rounded-full text-[11px] shrink-0"
                  style={
                    securityConfig.biometricsEnabled && securityConfig.webAuthnCredentialId
                      ? { backgroundColor: theme.primaryContainer, color: theme.onPrimaryContainer }
                      : undefined
                  }
                >
                  {isEnrollingBio
                    ? '...'
                    : securityConfig.biometricsEnabled && securityConfig.webAuthnCredentialId
                      ? 'On'
                      : 'Off'}
                </span>
              </button>
            </section>

            {/* Translucent Red Recovery & Reset Window (Security Question Gated) */}
            <section
              className={`p-6 space-y-4 border border-rose-500/45 ${theme.cardRadiusClass} ${
                isGlass ? 'liquid-glass-surface liquid-glass-highlight' : 'shadow-sm'
              }`}
              style={{
                backgroundColor:
                  theme.appearance === 'dark'
                    ? 'rgba(225, 29, 72, 0.22)'
                    : 'rgba(225, 29, 72, 0.14)',
              }}
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-rose-600/20 text-rose-700 dark:text-rose-200 border border-rose-500/35">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-rose-950 dark:text-rose-100">
                    Recovery & Reset
                  </h2>
                  <p className="text-xs text-rose-800/90 dark:text-rose-200/85 mt-0.5">
                    Answer your security question to generate a new recovery key or reset the Secure Archive.
                  </p>
                </div>
              </div>

              {regeneratedCode && (
                <div
                  className={`p-3 flex items-center justify-between gap-2 ${theme.secondaryContainerClass}`}
                  style={theme.secondaryContainerStyle}
                >
                  <code className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                    {regeneratedCode}
                  </code>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(regeneratedCode);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 2000);
                    }}
                    className={`px-2.5 py-1 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${theme.buttonSecondaryClass}`}
                    style={{ ...theme.buttonSecondaryStyle, color: theme.accentColor }}
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              )}

              <form onSubmit={handleRegenerateRecovery} className="space-y-2.5">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-rose-950 dark:text-rose-100">
                    {securityConfig.securityQuestion || SECURITY_QUESTIONS[0]}
                  </label>
                  <input
                    type="text"
                    value={recoveryAnswerVerify}
                    onChange={(e) => {
                      setRecoveryAnswerVerify(e.target.value);
                      setRecoveryGateError(null);
                    }}
                    placeholder="Answer security question to unlock regeneration"
                    className={`w-full min-h-[42px] px-3.5 rounded-2xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none ${theme.inputClass}`}
                    style={theme.inputStyle}
                  />
                </div>

                {recoveryGateError && (
                  <div
                    role="alert"
                    className="p-2.5 rounded-xl bg-rose-600/20 border border-rose-500/40 flex items-center gap-2 text-xs text-rose-900 dark:text-rose-100"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{recoveryGateError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!securityConfig.isConfigured}
                  className={`w-full min-h-[42px] px-4 text-xs font-semibold disabled:opacity-50 cursor-pointer ${theme.buttonSecondaryClass}`}
                  style={theme.buttonSecondaryStyle}
                >
                  Verify & Regenerate Recovery Code
                </button>
              </form>

              <button
                type="button"
                onClick={() => {
                  onResetArchiveAndLock();
                  setRecoveryGateError(null);
                  setSecFeedback({
                    type: 'ok',
                    text: 'Secure Archive lock reset. Configure a new lock in Secure Archive.',
                  });
                }}
                className="w-full min-h-[42px] px-4 rounded-full border border-black bg-rose-600 hover:bg-rose-700 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-[0.97]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Lock & Wipe Protected Notes</span>
              </button>
            </section>
          </div>
        </div>
      ) : (
        /* Features Section: Swipe-to-Delete Gesture Toggle & Deleted Notes Recovery */
        <div className="space-y-5">
          {!showDeletedNotes ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
              {/* Gesture Feature Toggle */}
              <section
                className={`p-6 space-y-4 ${theme.cardClass} ${theme.cardRadiusClass}`}
                style={theme.cardStyle}
              >
                <div className="flex items-start gap-3">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: theme.primaryContainer,
                      color: theme.onPrimaryContainer,
                    }}
                  >
                    <Hand className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      Swipe Left or Right to Delete Notes
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Only active on the Notes screen. Swipe any note card left or right to remove it with a vanish animation. Removed notes move to Deleted Notes so you can still restore them.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  aria-pressed={settings.swipeToDeleteNotes}
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      swipeToDeleteNotes: !settings.swipeToDeleteNotes,
                    })
                  }
                  className={`w-full min-h-[46px] px-4 text-xs font-semibold flex items-center justify-between cursor-pointer ${
                    settings.swipeToDeleteNotes
                      ? theme.buttonPrimaryClass
                      : theme.buttonSecondaryClass
                  }`}
                  style={
                    settings.swipeToDeleteNotes
                      ? theme.buttonPrimaryStyle
                      : theme.buttonSecondaryStyle
                  }
                >
                  <span>
                    {settings.swipeToDeleteNotes
                      ? 'Swipe-to-Delete Gesture Enabled'
                      : 'Swipe-to-Delete Gesture Disabled'}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full border border-black/40 text-[11px] font-bold">
                    {settings.swipeToDeleteNotes ? 'ON' : 'OFF'}
                  </span>
                </button>
              </section>

              {/* Deleted Notes Recovery Entry Button */}
              <section
                className={`p-6 space-y-4 ${theme.cardClass} ${theme.cardRadiusClass}`}
                style={theme.cardStyle}
              >
                <div className="flex items-start gap-3">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: theme.primaryContainer,
                      color: theme.onPrimaryContainer,
                    }}
                  >
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      Deleted Notes
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Access recently deleted notes to restore them back to Notes with their original genre and pinned state, or wipe them permanently.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setShowDeletedNotes(true);
                    setSelectedDeletedId(null);
                  }}
                  className={`w-full min-h-[46px] px-4 text-xs font-semibold flex items-center justify-between cursor-pointer ${theme.buttonSecondaryClass}`}
                  style={theme.buttonSecondaryStyle}
                >
                  <span className="inline-flex items-center gap-2">
                    <Trash2 className="w-4 h-4" />
                    <span>Open Deleted Notes</span>
                  </span>
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums"
                    style={{
                      backgroundColor: theme.primaryContainer,
                      color: theme.onPrimaryContainer,
                    }}
                  >
                    {deletedNotes.length}
                  </span>
                </button>
              </section>

              {/* Android PWA Install & Offline Ready Card */}
              <section
                className={`p-6 space-y-4 lg:col-span-2 ${theme.cardClass} ${theme.cardRadiusClass}`}
                style={theme.cardStyle}
              >
                <div className="flex items-start gap-3">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: theme.primaryContainer,
                      color: theme.onPrimaryContainer,
                    }}
                  >
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      Android App Install &amp; Offline Engine
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Install NotesX to your Android home screen for full standalone offline access. Notes, Secure Archive, and on-device Rambler speech-to-text work without signal, while recorded voice audio queues safely in IndexedDB until AI sync resumes.
                    </p>
                  </div>
                </div>

                <PWAInstallButton theme={theme} variant="full" />
              </section>
            </div>
          ) : (
            /* Deleted Notes Browser & Two-Option Recovery View */
            <section
              className={`p-5 sm:p-6 space-y-4 ${theme.windowClass} rounded-[28px]`}
              style={theme.windowStyle}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowDeletedNotes(false);
                      setSelectedDeletedId(null);
                    }}
                    className={`min-h-[38px] px-3 inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${theme.buttonSecondaryClass}`}
                    style={theme.buttonSecondaryStyle}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Features</span>
                  </button>
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      Deleted Notes ({deletedNotes.length})
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Click any deleted note to Restore or Delete Permanently.
                    </p>
                  </div>
                </div>
              </div>

              {deletedNotes.length === 0 ? (
                <div
                  className={`p-8 text-center ${theme.secondaryContainerClass}`}
                  style={theme.secondaryContainerStyle}
                >
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    No deleted notes
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Notes removed via swipe or delete appear here until restored or permanently wiped.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {deletedNotes.map((note) => {
                    const isSelected = selectedDeletedId === note.id;
                    const snippet = formatCardSnippet(note.content, 110);
                    return (
                      <div
                        key={note.id}
                        onClick={() =>
                          setSelectedDeletedId(isSelected ? null : note.id)
                        }
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedDeletedId(isSelected ? null : note.id);
                          }
                        }}
                        className={`p-4 space-y-3 cursor-pointer ${theme.cardClass} rounded-[22px] ${
                          isSelected ? 'ring-2' : ''
                        }`}
                        style={
                          {
                            ...theme.cardStyle,
                            ...(isSelected ? { '--tw-ring-color': theme.accentColor } : {}),
                          } as React.CSSProperties
                        }
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                {note.title || 'Untitled Note'}
                              </h3>
                              {note.pinned && (
                                <span
                                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                                  style={{
                                    backgroundColor: theme.primaryContainer,
                                    color: theme.onPrimaryContainer,
                                  }}
                                >
                                  <Pin className="w-2.5 h-2.5" fill="currentColor" />
                                  <span>Pinned</span>
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              Genre: {note.category} · Deleted{' '}
                              {formatRelativeTime(note.deletedAt ?? note.updatedAt)}
                            </span>
                          </div>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                          {snippet || (note.images?.length ? `${note.images.length} attached photo(s)` : 'Empty note')}
                        </p>

                        {isSelected && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="pt-2.5 border-t grid grid-cols-2 gap-2"
                            style={{ borderColor: theme.dividerColor }}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onRestoreDeletedNote(note.id);
                                setSelectedDeletedId(null);
                              }}
                              className={`min-h-[38px] px-2 sm:px-3 inline-flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap cursor-pointer ${theme.buttonPrimaryClass}`}
                              style={theme.buttonPrimaryStyle}
                            >
                              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                              <span>Restore</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                onPermanentlyDeleteNote(note.id);
                                setSelectedDeletedId(null);
                              }}
                              className="min-h-[38px] px-2 sm:px-3 rounded-full border border-black bg-rose-600 hover:bg-rose-700 text-white inline-flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap cursor-pointer transition-all active:scale-[0.97]"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Delete Permanently</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
