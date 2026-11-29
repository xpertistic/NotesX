import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Lock,
  Mic,
  Settings as SettingsIcon,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AdaptiveMicButton } from './components/AdaptiveMicButton';
import { AmbientBackdrop } from './components/AmbientBackdrop';
import { AppBrandIcon } from './components/AppBrandIcon';
import { NotesView } from './components/NotesView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OverscrollBounce } from './components/OverscrollBounce';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RamblerView } from './components/RamblerView';
import { SecureArchiveView } from './components/SecureArchiveView';
import { type SettingsSectionId, SettingsView } from './components/SettingsView';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { resolveThemeTokens } from './themes';
import type {
  AppSettings,
  NoteItem,
  RambleSummary,
  SecurityConfig,
  TabId,
} from './types';
import {
  DEFAULT_SECURITY,
  getArchiveNoteCount,
  loadArchiveNotes,
  loadDeletedNotes,
  loadPublicNotes,
  loadRambleHistory,
  loadSecurityConfig,
  loadSettings,
  saveArchiveNotes,
  saveDeletedNotes,
  savePublicNotes,
  saveRambleHistory,
  saveSecurityConfig,
  saveSettings,
} from './utils/storage';
import { getVoiceQueue } from './utils/offlineVoiceQueue';
import { useOrientationFormat } from './utils/useOrientation';

const NAV_ITEMS: { id: TabId; label: string; shortLabel: string; icon: typeof FileText }[] = [
  { id: 'notes', label: 'Notes', shortLabel: 'Notes', icon: FileText },
  { id: 'rambler', label: 'Rambler Mode', shortLabel: 'Rambler', icon: Mic },
  { id: 'archive', label: 'Secure Archive', shortLabel: 'Archive', icon: Lock },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: SettingsIcon },
];

export default function App() {
  const orientation = useOrientationFormat();
  const [activeTab, setActiveTab] = useState<TabId>('notes');
  const [tabDirection, setTabDirection] = useState<number>(1);
  const [settingsSection, setSettingsSection] = useState<SettingsSectionId>('themes');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [notes, setNotes] = useState<NoteItem[]>(() => loadPublicNotes());
  const [deletedNotes, setDeletedNotes] = useState<NoteItem[]>(() => loadDeletedNotes());
  const [rambleHistory, setRambleHistory] = useState<RambleSummary[]>(() => loadRambleHistory());
  const [securityConfig, setSecurityConfig] = useState<SecurityConfig>(() => loadSecurityConfig());

  const [archiveUnlocked, setArchiveUnlocked] = useState(false);
  const [archivedNotes, setArchivedNotes] = useState<NoteItem[]>([]);
  const [archivedCount, setArchivedCount] = useState<number>(() => getArchiveNoteCount());

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [desktopMenuOpen, setDesktopMenuOpen] = useState(true);
  const [sweepIndex, setSweepIndex] = useState<number | null>(null);
  const [pendingVoiceCount, setPendingVoiceCount] = useState<number>(0);
  const isOnline = useOnlineStatus();

  const swipeStartRef = useRef<{ x: number; y: number; time: number; zone: 'nav' | 'body' } | null>(
    null
  );
  const sweepTimersRef = useRef<number[]>([]);

  const theme = useMemo(
    () => resolveThemeTokens(settings.designStyle, settings.appearance, settings.palette),
    [settings.designStyle, settings.appearance, settings.palette]
  );

  useEffect(() => {
    const root = document.documentElement;
    if (settings.appearance === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.appearance]);

  useEffect(() => {
    void getVoiceQueue()
      .then((items) => setPendingVoiceCount(items.length))
      .catch(() => {});

    return () => {
      sweepTimersRef.current.forEach((t) => window.clearTimeout(t));
      sweepTimersRef.current = [];
    };
  }, []);

  // Automatically lock Secure Archive whenever the app is closed or hidden/backgrounded
  useEffect(() => {
    const lockImmediately = () => {
      setArchiveUnlocked(false);
      setArchivedNotes([]);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        lockImmediately();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', lockImmediately);
    window.addEventListener('beforeunload', lockImmediately);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', lockImmediately);
      window.removeEventListener('beforeunload', lockImmediately);
    };
  }, []);

  // Sequential color-wave transition across all navigation buttons along the path (fromIdx -> toIdx)
  const triggerNavSweepAndNavigate = (targetTab: TabId, nextSettingsSection?: SettingsSectionId) => {
    sweepTimersRef.current.forEach((t) => window.clearTimeout(t));
    sweepTimersRef.current = [];

    if (targetTab === 'settings') {
      setSettingsSection(nextSettingsSection ?? 'themes');
    }

    const fromIdx = NAV_ITEMS.findIndex((i) => i.id === activeTab);
    const toIdx = NAV_ITEMS.findIndex((i) => i.id === targetTab);

    if (fromIdx !== -1 && toIdx !== -1 && fromIdx !== toIdx) {
      setTabDirection(toIdx > fromIdx ? 1 : -1);
    }
    setActiveTab(targetTab);

    if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) {
      setSweepIndex(null);
      return;
    }

    const stepDir = toIdx > fromIdx ? 1 : -1;
    const pathIndices: number[] = [];
    for (let i = fromIdx; stepDir > 0 ? i <= toIdx : i >= toIdx; i += stepDir) {
      pathIndices.push(i);
    }

    const stepMs = 75;
    pathIndices.forEach((navIdx, seqIdx) => {
      const id = window.setTimeout(() => {
        setSweepIndex(navIdx);
      }, seqIdx * stepMs);
      sweepTimersRef.current.push(id);
    });

    const clearId = window.setTimeout(() => {
      setSweepIndex(null);
    }, pathIndices.length * stepMs + 110);
    sweepTimersRef.current.push(clearId);
  };

  const stepMenuByOffset = (delta: 1 | -1) => {
    const currentIdx = NAV_ITEMS.findIndex((i) => i.id === activeTab);
    const nextIdx = Math.max(0, Math.min(NAV_ITEMS.length - 1, currentIdx + delta));
    if (nextIdx !== currentIdx) {
      triggerNavSweepAndNavigate(NAV_ITEMS[nextIdx].id);
    }
  };

  const beginSwipeTracking = (
    clientX: number,
    clientY: number,
    target: EventTarget | null,
    zone: 'nav' | 'body'
  ) => {
    if (editingNoteId) return;
    if (target instanceof HTMLElement) {
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'CANVAS') {
        return;
      }
    }
    swipeStartRef.current = { x: clientX, y: clientY, time: Date.now(), zone };
  };

  const finishSwipeTracking = (clientX: number, clientY: number) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || editingNoteId) return;

    const deltaX = clientX - start.x;
    const deltaY = clientY - start.y;
    const elapsed = Date.now() - start.time;
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;

    if (elapsed > 800) return;
    if (start.zone === 'body' && window.getSelection()?.toString().trim()) return;
    const threshold = start.zone === 'nav' ? 36 : 64;
    if (Math.abs(deltaX) < threshold || Math.abs(deltaX) <= Math.abs(deltaY) * 1.25) return;

    // Swiping horizontally on the navigation bar cycles cleanly across all 4 menus:
    // Swipe left -> next menu (e.g. Rambler -> Archive); Swipe right -> previous menu (e.g. Archive -> Rambler)
    if (start.zone === 'nav') {
      if (isDesktop) {
        if (deltaX < 0) {
          setDesktopMenuOpen(false);
        } else {
          setDesktopMenuOpen(true);
        }
      } else {
        stepMenuByOffset(deltaX < 0 ? 1 : -1);
      }
      return;
    }

    if (isDesktop) {
      // Tablet/PC workspace swipe toggles slideable drawer
      if (deltaX > 0) {
        setDesktopMenuOpen(true);
      } else {
        setDesktopMenuOpen(false);
      }
    } else {
      // Mobile Android workspace swipe moves between the 4 menus (swipe left = forward, swipe right = back)
      stepMenuByOffset(deltaX < 0 ? 1 : -1);
    }
  };

  const handleUpdateSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleUpdateSecurity = (next: SecurityConfig) => {
    setSecurityConfig(next);
    saveSecurityConfig(next);
  };

  const handleUnlockArchive = () => {
    const loaded = loadArchiveNotes();
    setArchivedNotes(loaded);
    setArchivedCount(loaded.length);
    setArchiveUnlocked(true);
  };

  const handleLockArchive = () => {
    setArchiveUnlocked(false);
    setArchivedNotes([]);
  };

  const handleCreateNote = (): NoteItem => {
    const created: NoteItem = {
      id: `note-${Date.now()}`,
      title: '',
      content: '',
      category: 'Personal',
      tags: [],
      images: [],
      pinned: false,
      archived: false,
      updatedAt: Date.now(),
      source: 'manual',
    };
    const next = [created, ...notes];
    setNotes(next);
    savePublicNotes(next);
    return created;
  };

  const handleUpdateNote = (updated: NoteItem) => {
    const next = notes.map((n) => (n.id === updated.id ? updated : n));
    setNotes(next);
    savePublicNotes(next);
  };

  const handleDeleteNote = (id: string, silentDiscardEmpty = false) => {
    const target = notes.find((n) => n.id === id);
    const next = notes.filter((n) => n.id !== id);
    setNotes(next);
    savePublicNotes(next);

    if (target && !silentDiscardEmpty) {
      const trashed: NoteItem = {
        ...target,
        deletedAt: Date.now(),
      };
      const nextDeleted = [trashed, ...deletedNotes];
      setDeletedNotes(nextDeleted);
      saveDeletedNotes(nextDeleted);
    }
  };

  const handleRestoreDeletedNote = (id: string) => {
    const target = deletedNotes.find((n) => n.id === id);
    if (!target) return;
    const nextDeleted = deletedNotes.filter((n) => n.id !== id);
    setDeletedNotes(nextDeleted);
    saveDeletedNotes(nextDeleted);

    const { deletedAt: _removedDeletedAt, ...restoredFields } = target;
    const restored: NoteItem = {
      ...restoredFields,
      archived: false,
    };
    const nextNotes = [restored, ...notes];
    setNotes(nextNotes);
    savePublicNotes(nextNotes);
  };

  const handlePermanentlyDeleteNote = (id: string) => {
    const nextDeleted = deletedNotes.filter((n) => n.id !== id);
    setDeletedNotes(nextDeleted);
    saveDeletedNotes(nextDeleted);
  };

  const handleArchiveNote = (id: string) => {
    const target = notes.find((n) => n.id === id);
    if (!target) return;
    const remaining = notes.filter((n) => n.id !== id);
    setNotes(remaining);
    savePublicNotes(remaining);

    const moved: NoteItem = { ...target, archived: true, updatedAt: Date.now() };
    const existingArchive = loadArchiveNotes();
    const nextArchive = [moved, ...existingArchive];
    saveArchiveNotes(nextArchive);
    setArchivedCount(nextArchive.length);
    if (archiveUnlocked) {
      setArchivedNotes(nextArchive);
    }
  };

  const handleCreateArchivedNote = (): NoteItem => {
    const created: NoteItem = {
      id: `archive-${Date.now()}`,
      title: '',
      content: '',
      category: 'Security',
      tags: ['private'],
      images: [],
      pinned: false,
      archived: true,
      updatedAt: Date.now(),
      source: 'manual',
    };
    const nextArchive = [created, ...archivedNotes];
    setArchivedNotes(nextArchive);
    setArchivedCount(nextArchive.length);
    saveArchiveNotes(nextArchive);
    return created;
  };

  const handleUpdateArchivedNote = (updated: NoteItem) => {
    const nextArchive = archivedNotes.map((n) => (n.id === updated.id ? updated : n));
    setArchivedNotes(nextArchive);
    saveArchiveNotes(nextArchive);
  };

  const handleRestoreToNotes = (id: string) => {
    const target = archivedNotes.find((n) => n.id === id);
    if (!target) return;
    const nextArchive = archivedNotes.filter((n) => n.id !== id);
    setArchivedNotes(nextArchive);
    setArchivedCount(nextArchive.length);
    saveArchiveNotes(nextArchive);

    const restored: NoteItem = { ...target, archived: false, updatedAt: Date.now() };
    const nextNotes = [restored, ...notes];
    setNotes(nextNotes);
    savePublicNotes(nextNotes);
  };

  const handleDeleteArchivedNote = (id: string) => {
    const nextArchive = archivedNotes.filter((n) => n.id !== id);
    setArchivedNotes(nextArchive);
    setArchivedCount(nextArchive.length);
    saveArchiveNotes(nextArchive);
  };

  const handleWipeArchiveAndResetLock = () => {
    saveArchiveNotes([]);
    setArchivedNotes([]);
    setArchivedCount(0);
    setArchiveUnlocked(false);
    handleUpdateSecurity(DEFAULT_SECURITY);
  };

  const handleAddRambleHistory = (summary: RambleSummary) => {
    const next = [summary, ...rambleHistory].slice(0, 15);
    setRambleHistory(next);
    saveRambleHistory(next);
  };

  const handleDeleteRambleHistory = (id: string) => {
    const next = rambleHistory.filter((item) => item.id !== id);
    setRambleHistory(next);
    saveRambleHistory(next);
  };

  const handleSaveRambleAsNote = (
    draft: Omit<NoteItem, 'id' | 'updatedAt'>,
    toArchive: boolean
  ) => {
    const newNote: NoteItem = {
      ...draft,
      id: `${toArchive ? 'archive' : 'note'}-${Date.now()}`,
      updatedAt: Date.now(),
      archived: toArchive,
    };

    if (toArchive) {
      const existingArchive = loadArchiveNotes();
      const nextArchive = [newNote, ...existingArchive];
      saveArchiveNotes(nextArchive);
      setArchivedCount(nextArchive.length);
      if (archiveUnlocked) {
        setArchivedNotes(nextArchive);
      }
    } else {
      const nextNotes = [newNote, ...notes];
      setNotes(nextNotes);
      savePublicNotes(nextNotes);
    }
  };

  const handleAppendToEditingNote = (text: string) => {
    if (!editingNoteId) return;
    const target = notes.find((n) => n.id === editingNoteId);
    if (!target) return;
    const separator = target.content.trim() ? '\n\n' : '';
    handleUpdateNote({
      ...target,
      content: `${target.content}${separator}${text}`,
      updatedAt: Date.now(),
    });
    triggerNavSweepAndNavigate('notes');
  };

  const openSecuritySettings = () => {
    triggerNavSweepAndNavigate('settings', 'security');
  };

  const isGlass = theme.style === 'liquid-glass';
  const isCompactArchiveGate = activeTab === 'archive' && !archiveUnlocked;
  const showMobileBottomNav = !(activeTab === 'notes' && Boolean(editingNoteId));

  const getNavBtnAppearance = (idx: number, active: boolean) => {
    if (sweepIndex === idx) {
      return {
        className: theme.navButtonSweepClass,
        style: theme.navButtonSweepStyle,
      };
    }
    if (active) {
      return {
        className: theme.navButtonActiveClass,
        style: theme.navButtonActiveStyle,
      };
    }
    return {
      className: theme.navButtonIdleClass,
      style: theme.navButtonIdleStyle,
    };
  };

  return (
    <div
      data-orientation={orientation}
      className="relative min-h-screen flex flex-col md:flex-row overflow-x-clip text-slate-900 dark:text-slate-100 transition-colors duration-300"
      style={theme.canvasStyle}
      onTouchStart={(e) => {
        if (e.touches[0]) {
          beginSwipeTracking(e.touches[0].clientX, e.touches[0].clientY, e.target, 'body');
        }
      }}
      onTouchEnd={(e) => {
        if (e.changedTouches[0]) {
          finishSwipeTracking(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
        }
      }}
      onPointerDown={(e) => {
        if (e.pointerType !== 'touch') {
          beginSwipeTracking(e.clientX, e.clientY, e.target, 'body');
        }
      }}
      onPointerUp={(e) => {
        if (e.pointerType !== 'touch') {
          finishSwipeTracking(e.clientX, e.clientY);
        }
      }}
    >
      <AmbientBackdrop theme={theme} />

      {/* Permanent App Logo Anchor for Tablet & PC (toggles slideable menu) */}
      <motion.button
        type="button"
        onClick={() => setDesktopMenuOpen((open) => !open)}
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.91 }}
        transition={{ type: 'spring', stiffness: 420, damping: 26 }}
        aria-expanded={desktopMenuOpen}
        aria-controls="desktop-slide-menu"
        aria-label={desktopMenuOpen ? 'Collapse navigation menu' : 'Expand navigation menu'}
        title={desktopMenuOpen ? 'Tap logo or swipe left to hide menu' : 'Tap logo or swipe right to show menu'}
        className={`hidden md:flex fixed top-7 left-7 z-30 w-10 h-10 rounded-[14px] border border-black items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${
          !desktopMenuOpen
            ? isGlass
              ? 'liquid-glass-window'
              : 'shadow-md'
            : ''
        }`}
        style={!desktopMenuOpen ? theme.chromeStyle : undefined}
      >
        <AppBrandIcon size="md" />
      </motion.button>

      {/* Tablet & PC Slideable Navigation Drawer */}
      <motion.aside
        id="desktop-slide-menu"
        initial={false}
        animate={{
          x: desktopMenuOpen ? 0 : -310,
          opacity: desktopMenuOpen ? 1 : 0,
        }}
        transition={{ type: 'spring', stiffness: 360, damping: 32 }}
        aria-hidden={!desktopMenuOpen}
        onTouchStart={(e) => {
          e.stopPropagation();
          if (e.touches[0]) {
            beginSwipeTracking(e.touches[0].clientX, e.touches[0].clientY, e.target, 'nav');
          }
        }}
        onTouchEnd={(e) => {
          e.stopPropagation();
          if (e.changedTouches[0]) {
            finishSwipeTracking(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
          }
        }}
        className={`hidden md:flex fixed top-3 bottom-3 left-3 z-20 w-[264px] flex-col justify-between p-4 rounded-[30px] border ${
          theme.chromeClass
        } ${desktopMenuOpen ? 'pointer-events-auto' : 'pointer-events-none'}`}
        style={theme.chromeStyle}
      >
        <div className="space-y-6">
          <div className="h-10 pl-12 flex items-center">
            <span className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              NotesX
            </span>
          </div>

          <nav className="space-y-2" aria-label="Primary navigation">
            {NAV_ITEMS.map((item, idx) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const btnAppearance = getNavBtnAppearance(idx, active);
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  whileHover={{ x: 2 }}
                  whileTap={{ scale: 0.96 }}
                  animate={sweepIndex === idx ? { scale: 1.03, x: 4 } : { scale: 1, x: 0 }}
                  transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                  onClick={() => triggerNavSweepAndNavigate(item.id)}
                  className={`w-full min-h-[46px] px-4 py-2.5 flex items-center justify-between gap-3 text-sm font-semibold cursor-pointer ${btnAppearance.className}`}
                  style={btnAppearance.style}
                >
                  <span className="flex items-center gap-3 whitespace-nowrap">
                    <Icon className="w-[18px] h-[18px]" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'archive' && !archiveUnlocked && (
                    <span className="text-[11px] opacity-80 tabular-nums">{archivedCount}</span>
                  )}
                </motion.button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer: Offline Status, PWA Install & Settings Shortcut */}
        <div className="space-y-2.5">
          {(!isOnline || pendingVoiceCount > 0) && (
            <div className="flex items-center">
              <OfflineIndicator
                isOnline={isOnline}
                pendingCount={pendingVoiceCount}
                theme={theme}
              />
            </div>
          )}

          <PWAInstallButton theme={theme} variant="compact" />

          <motion.button
            type="button"
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => triggerNavSweepAndNavigate('settings', 'themes')}
            className={`w-full p-3.5 text-left cursor-pointer ${theme.navButtonIdleClass}`}
            style={theme.navButtonIdleStyle}
          >
            <span className="block text-xs font-semibold">
              {isGlass ? 'Liquid Glass' : 'M3E Expressive'} · {theme.palette.name}
            </span>
            <span className="block text-[11px] opacity-75 mt-0.5">
              {settings.appearance === 'dark' ? 'Dark' : 'Light'} · Open Theme Studio
            </span>
          </motion.button>
        </div>
      </motion.aside>

      {/* Mobile Phone Sticky Top Header (hidden on Secure Archive lock screen so the entire lock card fits cleanly with zero scroll) */}
      {!isCompactArchiveGate && (
        <header
          className={`md:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between gap-2 ${
            isGlass
              ? 'mx-3 mt-2 rounded-full liquid-glass-window border border-white/65 dark:border-white/20'
              : `border-b ${theme.chromeClass}`
          }`}
          style={theme.chromeStyle}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AppBrandIcon size="sm" />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              NotesX
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <OfflineIndicator
              isOnline={isOnline}
              pendingCount={pendingVoiceCount}
              theme={theme}
            />
            <PWAInstallButton theme={theme} variant="compact" />
          </div>
        </header>
      )}

      {/* Main Content Workspace with Single Overscroll Bounce & Directional Tab Animation */}
      <main
        className={`relative z-10 flex-1 min-w-0 transition-[padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          desktopMenuOpen ? 'md:pl-[284px]' : 'md:pl-16'
        }`}
      >
        <OverscrollBounce>
          <div
            className={`max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 ${
              isCompactArchiveGate ? 'py-2 sm:py-6' : 'py-5 sm:py-8'
            }`}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, x: tabDirection * 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -tabDirection * 20 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              >
                {activeTab === 'notes' && (
                  <NotesView
                    notes={notes}
                    theme={theme}
                    layout={settings.notesLayout}
                    orientation={orientation}
                    swipeToDeleteEnabled={settings.swipeToDeleteNotes}
                    onLayoutChange={(notesLayout) =>
                      handleUpdateSettings({ ...settings, notesLayout })
                    }
                    onCreateNote={handleCreateNote}
                    onUpdateNote={handleUpdateNote}
                    onDeleteNote={handleDeleteNote}
                    onArchiveNote={handleArchiveNote}
                    editingNoteId={editingNoteId}
                    onOpenEditor={setEditingNoteId}
                  />
                )}

                {activeTab === 'rambler' && (
                  <RamblerView
                    theme={theme}
                    history={rambleHistory}
                    onAddHistory={handleAddRambleHistory}
                    onDeleteHistory={handleDeleteRambleHistory}
                    onSaveAsNote={handleSaveRambleAsNote}
                    activeEditingNoteId={editingNoteId}
                    onAppendToEditingNote={handleAppendToEditingNote}
                    onPendingQueueCountChange={setPendingVoiceCount}
                  />
                )}

                {activeTab === 'archive' && (
                  <SecureArchiveView
                    theme={theme}
                    securityConfig={securityConfig}
                    isUnlocked={archiveUnlocked}
                    archivedNotes={archivedNotes}
                    archivedCount={archivedCount}
                    onUnlock={handleUnlockArchive}
                    onLock={handleLockArchive}
                    onUpdateSecurity={handleUpdateSecurity}
                    onCreateArchivedNote={handleCreateArchivedNote}
                    onUpdateArchivedNote={handleUpdateArchivedNote}
                    onRestoreToNotes={handleRestoreToNotes}
                    onDeleteArchivedNote={handleDeleteArchivedNote}
                    onWipeArchive={handleWipeArchiveAndResetLock}
                    onOpenSecuritySettings={openSecuritySettings}
                  />
                )}

                {activeTab === 'settings' && (
                  <SettingsView
                    settings={settings}
                    theme={theme}
                    securityConfig={securityConfig}
                    deletedNotes={deletedNotes}
                    initialSection={settingsSection}
                    onUpdateSettings={handleUpdateSettings}
                    onUpdateSecurity={handleUpdateSecurity}
                    onRestoreDeletedNote={handleRestoreDeletedNote}
                    onPermanentlyDeleteNote={handlePermanentlyDeleteNote}
                    onResetArchiveAndLock={handleWipeArchiveAndResetLock}
                    onNavigateToArchive={() => triggerNavSweepAndNavigate('archive')}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </OverscrollBounce>
      </main>

      {/* Adaptive Bubble-Shaped Mic Button (Notes screen & Note Editor) */}
      {activeTab === 'notes' && (
        <AdaptiveMicButton
          theme={theme}
          isEditorOpen={Boolean(editingNoteId)}
          onPress={() => {
            setEditingNoteId(null);
            triggerNavSweepAndNavigate('rambler');
          }}
          label={
            editingNoteId
              ? 'Open Rambler Mode to dictate for this note'
              : 'Launch Rambler Mode voice recorder'
          }
        />
      )}

      {/* Mobile Phone Fixed Bottom Navigation Dock with Swipe Left/Right Between All 4 Menus & Sweep Animation */}
      {showMobileBottomNav && (
        <nav
          aria-label="Mobile navigation"
          onTouchStart={(e) => {
            e.stopPropagation();
            if (e.touches[0]) {
              beginSwipeTracking(e.touches[0].clientX, e.touches[0].clientY, e.target, 'nav');
            }
          }}
          onTouchEnd={(e) => {
            e.stopPropagation();
            if (e.changedTouches[0]) {
              finishSwipeTracking(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
            }
          }}
          onPointerDown={(e) => {
            if (e.pointerType !== 'touch') {
              e.stopPropagation();
              beginSwipeTracking(e.clientX, e.clientY, e.target, 'nav');
            }
          }}
          onPointerUp={(e) => {
            if (e.pointerType !== 'touch') {
              e.stopPropagation();
              finishSwipeTracking(e.clientX, e.clientY);
            }
          }}
          className={`md:hidden fixed z-40 h-16 grid grid-cols-4 items-center ${
            isGlass
              ? 'bottom-2.5 inset-x-3 rounded-full liquid-glass-window border border-white/75 dark:border-white/22 px-1.5'
              : `bottom-0 inset-x-0 border-t px-1.5 ${theme.chromeClass}`
          }`}
          style={theme.chromeStyle}
        >
          {NAV_ITEMS.map((item, idx) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const btnAppearance = getNavBtnAppearance(idx, active);
            return (
              <motion.button
                key={item.id}
                type="button"
                whileTap={{ scale: 0.92 }}
                animate={sweepIndex === idx ? { scale: 1.05, y: -2 } : { scale: 1, y: 0 }}
                transition={{ type: 'spring', stiffness: 480, damping: 26 }}
                onClick={() => triggerNavSweepAndNavigate(item.id)}
                className={`h-12 mx-1 flex flex-col items-center justify-center gap-0.5 cursor-pointer ${btnAppearance.className}`}
                style={btnAppearance.style}
              >
                <Icon className="w-[20px] h-[20px]" />
                <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">
                  {item.shortLabel}
                </span>
              </motion.button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
