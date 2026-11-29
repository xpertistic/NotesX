import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ImagePlus,
  Keyboard,
  LayoutGrid,
  List,
  Lock,
  Mic,
  Pin,
  Plus,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useDragControls } from 'motion/react';
import type { ResolvedThemeTokens } from '../themes';
import type { NoteItem, NotesLayout } from '../types';
import { processDroppedOrPickedImages } from '../utils/images';
import type { ScreenOrientationFormat } from '../utils/useOrientation';
import { AmbientBackdrop } from './AmbientBackdrop';

interface NotesViewProps {
  notes: NoteItem[];
  theme: ResolvedThemeTokens;
  layout: NotesLayout;
  orientation: ScreenOrientationFormat;
  swipeToDeleteEnabled: boolean;
  onLayoutChange: (layout: NotesLayout) => void;
  onCreateNote: () => NoteItem;
  onUpdateNote: (note: NoteItem) => void;
  onDeleteNote: (id: string, silentDiscardEmpty?: boolean) => void;
  onArchiveNote: (id: string) => void;
  editingNoteId: string | null;
  onOpenEditor: (id: string | null) => void;
}

const CATEGORIES = ['All', 'Work', 'Ideas', 'Personal', 'Voice'] as const;

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatCardSnippet(content: string, maxChars: number): string {
  const normalized = content.replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, maxChars).trimEnd()}...`;
}

export function NotesView({
  notes,
  theme,
  layout,
  orientation,
  swipeToDeleteEnabled,
  onLayoutChange,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onArchiveNote,
  editingNoteId,
  onOpenEditor,
}: NotesViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [catSweepIdx, setCatSweepIdx] = useState<number | null>(null);
  const [editorMode, setEditorMode] = useState<'new-modal' | 'full-page'>('new-modal');
  const [focusedField, setFocusedField] = useState<'title' | 'content'>('content');
  const [tagDraft, setTagDraft] = useState('');
  const [isDraggingPhoto, setIsDraggingPhoto] = useState(false);

  const [isDictating, setIsDictating] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [dictateError, setDictateError] = useState<string | null>(null);
  const dictRecorderRef = useRef<MediaRecorder | null>(null);
  const dictStreamRef = useRef<MediaStream | null>(null);
  const dictChunksRef = useRef<Blob[]>([]);
  const catSweepTimersRef = useRef<number[]>([]);
  const swipeExitDirRef = useRef<Record<string, number>>({});
  const justDraggedRef = useRef(false);

  const titleRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const modalDragControls = useDragControls();

  const editingNote = useMemo(
    () => notes.find((n) => n.id === editingNoteId) ?? null,
    [notes, editingNoteId]
  );

  const pinnedCount = useMemo(() => notes.filter((n) => n.pinned).length, [notes]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...notes]
      .filter((note) => {
        if (pinnedOnly && !note.pinned) {
          return false;
        }
        if (selectedCategory !== 'All' && note.category !== selectedCategory) {
          return false;
        }
        if (!q) return true;
        return (
          note.title.toLowerCase().includes(q) ||
          note.content.toLowerCase().includes(q) ||
          note.category.toLowerCase().includes(q) ||
          note.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt - a.updatedAt;
      });
  }, [notes, searchQuery, selectedCategory, pinnedOnly]);

  const handleCategorySelect = (category: string, targetIdx: number) => {
    catSweepTimersRef.current.forEach((t) => window.clearTimeout(t));
    catSweepTimersRef.current = [];

    const fromIdx = CATEGORIES.indexOf(selectedCategory as (typeof CATEGORIES)[number]);
    setSelectedCategory(category);

    if (fromIdx === -1 || fromIdx === targetIdx) {
      setCatSweepIdx(null);
      return;
    }

    const step = targetIdx > fromIdx ? 1 : -1;
    const seq: number[] = [];
    for (let i = fromIdx; step > 0 ? i <= targetIdx : i >= targetIdx; i += step) {
      seq.push(i);
    }

    seq.forEach((idx, order) => {
      const id = window.setTimeout(() => setCatSweepIdx(idx), order * 55);
      catSweepTimersRef.current.push(id);
    });

    const clearId = window.setTimeout(() => setCatSweepIdx(null), seq.length * 55 + 90);
    catSweepTimersRef.current.push(clearId);
  };

  const stopDictationStream = () => {
    if (dictStreamRef.current) {
      dictStreamRef.current.getTracks().forEach((t) => t.stop());
      dictStreamRef.current = null;
    }
  };

  const handleToggleDictation = async () => {
    if (!editingNote) return;
    setDictateError(null);

    if (isDictating) {
      if (dictRecorderRef.current && dictRecorderRef.current.state !== 'inactive') {
        setIsDictating(false);
        dictRecorderRef.current.stop();
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setDictateError('Microphone dictation is unavailable in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      dictStreamRef.current = stream;

      const preferredTypes = ['audio/webm', 'audio/mp4', 'audio/ogg'];
      const supportedMime = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      dictChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) dictChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const blob = new Blob(dictChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        stopDictationStream();
        if (blob.size < 350) {
          setDictateError('Recording was too short to transcribe.');
          return;
        }

        setIsTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
            reader.readAsDataURL(blob);
          });

          const response = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: base64,
              mimeType: blob.type || 'audio/webm',
            }),
          });
          const data = (await response.json()) as { transcript?: string; error?: string };
          if (!response.ok) {
            throw new Error(data.error || 'Transcription failed.');
          }
          if (data.transcript) {
            const sep = editingNote.content.trim() ? '\n\n' : '';
            onUpdateNote({
              ...editingNote,
              content: `${editingNote.content}${sep}${data.transcript}`,
              updatedAt: Date.now(),
            });
          }
        } catch (err) {
          setDictateError(err instanceof Error ? err.message : 'Unable to transcribe audio.');
        } finally {
          setIsTranscribing(false);
        }
      };

      dictRecorderRef.current = recorder;
      setIsDictating(true);
      recorder.start(250);
    } catch {
      stopDictationStream();
      setIsDictating(false);
      setDictateError('Microphone permission denied or unavailable.');
    }
  };

  const handleAttachImages = async (files: FileList | File[] | null) => {
    if (!files || !editingNote) return;
    try {
      const existing = editingNote.images ?? [];
      const added = await processDroppedOrPickedImages(files, existing.length, 6);
      if (added.length > 0) {
        onUpdateNote({
          ...editingNote,
          images: [...existing, ...added],
          updatedAt: Date.now(),
        });
      }
    } catch (err) {
      setDictateError(err instanceof Error ? err.message : 'Could not attach selected photo.');
    }
  };

  const handleRemoveImage = (imgIdx: number) => {
    if (!editingNote) return;
    const nextImages = (editingNote.images ?? []).filter((_, i) => i !== imgIdx);
    onUpdateNote({
      ...editingNote,
      images: nextImages,
      updatedAt: Date.now(),
    });
  };

  const handleStartNewNote = () => {
    const created = onCreateNote();
    setTagDraft(created.tags.join(', '));
    setDictateError(null);
    setEditorMode('new-modal');
    onOpenEditor(created.id);
  };

  const handleSelectExistingNote = (note: NoteItem) => {
    setTagDraft(note.tags.join(', '));
    setDictateError(null);
    setEditorMode('full-page');
    onOpenEditor(note.id);
  };

  const handleCloseEditor = () => {
    if (isDictating && dictRecorderRef.current && dictRecorderRef.current.state !== 'inactive') {
      dictRecorderRef.current.stop();
      setIsDictating(false);
    }
    stopDictationStream();
    if (
      editingNote &&
      editorMode === 'new-modal' &&
      !editingNote.title.trim() &&
      !editingNote.content.trim() &&
      !(editingNote.images && editingNote.images.length > 0)
    ) {
      onDeleteNote(editingNote.id, true);
    }
    onOpenEditor(null);
  };

  const closeEditorRef = useRef(handleCloseEditor);
  closeEditorRef.current = handleCloseEditor;

  useEffect(() => {
    if (!editingNoteId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeEditorRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingNoteId]);

  const handleOpenSystemKeyboard = () => {
    const target =
      focusedField === 'title' && titleRef.current ? titleRef.current : contentRef.current;
    if (!target) return;
    target.focus({ preventScroll: false });
    const endPos = target.value.length;
    try {
      target.setSelectionRange(endPos, endPos);
    } catch {
      // Ignore if input type does not support selection range
    }
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const navWithVk = navigator as Navigator & {
      virtualKeyboard?: { show?: () => void };
    };
    navWithVk.virtualKeyboard?.show?.();
  };

  const handleTagsChange = (raw: string) => {
    setTagDraft(raw);
    if (!editingNote) return;
    const parsedTags = raw
      .split(',')
      .map((t) => t.trim().replace(/^#/, '').toLowerCase())
      .filter(Boolean)
      .slice(0, 5);
    onUpdateNote({
      ...editingNote,
      tags: parsedTags,
      updatedAt: Date.now(),
    });
  };

  const isGlass = theme.style === 'liquid-glass';

  return (
    <div className="space-y-6 pb-28 md:pb-10">
      {/* Hidden native OS Photo Picker (Android/iOS/Windows/macOS gallery & files) */}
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

      {/* Header & Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white text-balance">
            Your Notes
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {notes.length} {notes.length === 1 ? 'note' : 'notes'} · Tap to edit or capture a voice ramble
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div
            className={`inline-flex flex-nowrap items-center gap-1 shrink-0 ${theme.segmentedTrackClass}`}
            style={theme.segmentedTrackStyle}
            role="group"
            aria-label="Note layout view"
          >
            <button
              type="button"
              aria-pressed={layout === 'grid'}
              onClick={() => onLayoutChange('grid')}
              aria-label="Grid view"
              className={`min-h-[38px] px-3 flex items-center justify-center gap-1.5 text-xs font-semibold transition-all cursor-pointer ${
                layout === 'grid'
                  ? theme.segmentedActiveClass
                  : 'rounded-full border border-black text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
              style={layout === 'grid' ? theme.segmentedActiveStyle : undefined}
            >
              <LayoutGrid className="w-4 h-4" />
              <span className="hidden sm:inline">Grid</span>
            </button>
            <button
              type="button"
              aria-pressed={layout === 'list'}
              onClick={() => onLayoutChange('list')}
              aria-label="List view"
              className={`min-h-[38px] px-3 flex items-center justify-center gap-1.5 text-xs font-semibold transition-all cursor-pointer ${
                layout === 'list'
                  ? theme.segmentedActiveClass
                  : 'rounded-full border border-black text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
              style={layout === 'list' ? theme.segmentedActiveStyle : undefined}
            >
              <List className="w-4 h-4" />
              <span className="hidden sm:inline">List</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleStartNewNote}
            className={`min-h-[44px] px-5 py-2 inline-flex items-center gap-2 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer ${theme.buttonPrimaryClass}`}
            style={theme.buttonPrimaryStyle}
          >
            <Plus className="w-4 h-4" />
            <span>New Note</span>
          </button>
        </div>
      </div>

      {/* Search & Pinned Bubble + Genre/Category Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search notes, tags, or ideas..."
            className={`w-full min-h-[44px] pl-11 pr-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 ${theme.inputRadiusClass} ${theme.inputClass}`}
            style={
              {
                ...theme.inputStyle,
                '--tw-ring-color': theme.accentColor,
              } as React.CSSProperties
            }
          />
        </div>

        <div className="flex items-center gap-2.5 overflow-x-auto max-w-full pb-0.5">
          {/* Separate Pinned Notes Bubble on the left of the Genre window */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.93 }}
            onClick={() => setPinnedOnly((p) => !p)}
            aria-pressed={pinnedOnly}
            title="Show pinned notes only"
            className={`min-h-[44px] px-3.5 py-1.5 inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              pinnedOnly
                ? theme.navButtonActiveClass
                : theme.buttonSecondaryClass
            }`}
            style={pinnedOnly ? theme.navButtonActiveStyle : theme.buttonSecondaryStyle}
          >
            <Pin className="w-3.5 h-3.5" fill={pinnedOnly ? 'currentColor' : 'none'} />
            <span>Pinned</span>
            {pinnedCount > 0 && (
              <span className="text-[11px] opacity-80 tabular-nums">({pinnedCount})</span>
            )}
          </motion.button>

          {/* Genre / Category Filter Bar */}
          <div
            className={`inline-flex flex-nowrap items-center gap-1 shrink-0 ${theme.segmentedTrackClass}`}
            style={theme.segmentedTrackStyle}
            role="tablist"
            aria-label="Filter notes by category"
          >
            {CATEGORIES.map((category, idx) => {
              const active = selectedCategory === category;
              const swept = catSweepIdx === idx;
              return (
                <motion.button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  whileTap={{ scale: 0.94 }}
                  animate={swept ? { scale: 1.04 } : { scale: 1 }}
                  onClick={() => handleCategorySelect(category, idx)}
                  className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    swept
                      ? theme.navButtonSweepClass
                      : active
                        ? theme.segmentedActiveClass
                        : 'rounded-full border border-black text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  style={
                    swept
                      ? theme.navButtonSweepStyle
                      : active
                        ? theme.segmentedActiveStyle
                        : undefined
                  }
                >
                  {category}
                </motion.button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Notes Grid or Compact Horizontal List */}
      {filteredNotes.length === 0 ? (
        <div
          className={`${theme.cardClass} ${theme.cardRadiusClass} p-10 text-center space-y-3`}
          style={theme.cardStyle}
        >
          <p className="text-base font-bold text-slate-900 dark:text-white">
            {pinnedOnly && notes.length > 0
              ? 'No pinned notes yet'
              : notes.length === 0
                ? 'No notes yet'
                : 'No matching notes found'}
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            {pinnedOnly && notes.length > 0
              ? 'Tap the pin icon on any note card to keep it handy here.'
              : notes.length === 0
                ? 'Tap New Note to start writing, attach photos, or tap the mic button to record.'
                : 'Try clearing your search filter or create a fresh note.'}
          </p>
          {notes.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('All');
                setPinnedOnly(false);
              }}
              className={`min-h-[40px] px-4 py-2 text-xs font-semibold cursor-pointer ${theme.buttonSecondaryClass}`}
              style={theme.buttonSecondaryStyle}
            >
              Reset filters
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStartNewNote}
              className={`min-h-[42px] px-5 py-2 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${theme.buttonPrimaryClass}`}
              style={theme.buttonPrimaryStyle}
            >
              <Plus className="w-4 h-4" />
              <span>Create your first note</span>
            </button>
          )}
        </div>
      ) : layout === 'grid' ? (
        <div
          className={`grid gap-4 ${
            orientation === 'landscape' ? 'grid-cols-2 lg:grid-cols-3' : 'grid-cols-1'
          }`}
        >
          <AnimatePresence mode="popLayout">
            {filteredNotes.map((note, idx) => {
              const snippet = formatCardSnippet(note.content, 130);
              const firstPhoto = note.images?.[0];
              const exitDir = swipeExitDirRef.current[note.id] ?? 0;
              return (
                <motion.article
                  key={note.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0, scale: 1, x: 0 }}
                  exit={{
                    opacity: 0,
                    scale: 0.78,
                    x: exitDir !== 0 ? exitDir * 220 : 0,
                    filter: 'blur(8px)',
                    transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
                  }}
                  transition={{ duration: 0.2, delay: Math.min(idx * 0.025, 0.16) }}
                  drag={swipeToDeleteEnabled ? 'x' : false}
                  dragDirectionLock
                  dragConstraints={{ left: 0, right: 0 }}
                  dragElastic={0.48}
                  whileDrag={{ scale: 0.97, opacity: 0.86 }}
                  onTouchStart={(e) => {
                    if (swipeToDeleteEnabled) e.stopPropagation();
                  }}
                  onPointerDown={(e) => {
                    if (swipeToDeleteEnabled) e.stopPropagation();
                  }}
                  onDragStart={() => {
                    justDraggedRef.current = true;
                  }}
                  onDragEnd={(_, info) => {
                    const swipedEnough =
                      Math.abs(info.offset.x) > 85 || Math.abs(info.velocity.x) > 460;
                    if (swipeToDeleteEnabled && swipedEnough) {
                      swipeExitDirRef.current[note.id] = info.offset.x >= 0 ? 1 : -1;
                      onDeleteNote(note.id);
                    }
                    window.setTimeout(() => {
                      justDraggedRef.current = false;
                    }, 80);
                  }}
                  whileTap={swipeToDeleteEnabled ? undefined : { scale: 0.99 }}
                  onClick={() => {
                    if (justDraggedRef.current) return;
                    handleSelectExistingNote(note);
                  }}
                  className={`group relative cursor-pointer p-5 flex flex-col justify-between gap-3.5 select-none touch-pan-y ${theme.cardClass} ${theme.cardRadiusClass}`}
                  style={theme.cardStyle}
                >
                  <div className="space-y-2.5">
                    {firstPhoto && (
                      <div className="w-full h-28 rounded-2xl overflow-hidden border border-black/15">
                        <img
                          src={firstPhoto}
                          alt={note.title || 'Attached photo'}
                          className="w-full h-full object-cover pointer-events-none"
                        />
                      </div>
                    )}

                    <div className="flex items-start justify-between gap-3">
                      <h2 className="text-base font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                        {note.title || 'Untitled Note'}
                      </h2>
                      <button
                        type="button"
                        aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateNote({
                            ...note,
                            pinned: !note.pinned,
                            updatedAt: Date.now(),
                          });
                        }}
                        className={`min-w-[34px] min-h-[34px] -mt-1 -mr-1 flex items-center justify-center cursor-pointer rounded-full border border-black ${
                          note.pinned
                            ? `opacity-100 ${theme.buttonSecondaryClass}`
                            : 'opacity-65 group-hover:opacity-100 text-slate-600 dark:text-slate-300'
                        }`}
                        style={
                          note.pinned
                            ? { ...theme.buttonSecondaryStyle, color: theme.accentColor }
                            : theme.buttonSecondaryStyle
                        }
                      >
                        <Pin className="w-3.5 h-3.5" fill={note.pinned ? 'currentColor' : 'none'} />
                      </button>
                    </div>

                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3 overflow-hidden text-ellipsis">
                      {snippet || (firstPhoto ? 'Photo note — tap to open.' : 'Empty note — tap to open.')}
                    </p>
                  </div>

                  <div
                    className="pt-2 border-t flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400"
                    style={{ borderColor: theme.dividerColor }}
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {note.category}
                      </span>
                      {note.images && note.images.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {note.images.length} {note.images.length === 1 ? 'photo' : 'photos'}
                          </span>
                        </>
                      )}
                      {note.tags.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">
                            {note.tags.map((t) => `#${t}`).join(' ')}
                          </span>
                        </>
                      )}
                    </div>
                    <span className="tabular-nums whitespace-nowrap shrink-0">
                      {formatRelativeTime(note.updatedAt)}
                    </span>
                  </div>
                </motion.article>
              );
            })}
          </AnimatePresence>
        </div>
      ) : (
        /* Distinct Compact Horizontal List View */
        <div className="flex flex-col gap-2.5">
          <AnimatePresence mode="popLayout">
            {filteredNotes.map((note, idx) => {
              const snippet = formatCardSnippet(note.content, 90);
              const firstPhoto = note.images?.[0];
              const exitDir = swipeExitDirRef.current[note.id] ?? 0;
              return (
                <motion.article
                  key={note.id}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{
                    opacity: 0,
                    scale: 0.82,
                    x: exitDir !== 0 ? exitDir * 220 : 0,
                    filter: 'blur(8px)',
                    transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
                  }}
                  transition={{ duration: 0.18, delay: Math.min(idx * 0.02, 0.14) }}
                  drag={swipeToDeleteEnabled ? 'x' : false}
                  dragDirectionLock
                  dragConstraints={{ left: 0, right: 0 }}
                  dragElastic={0.48}
                  whileDrag={{ scale: 0.98, opacity: 0.86 }}
                  onTouchStart={(e) => {
                    if (swipeToDeleteEnabled) e.stopPropagation();
                  }}
                  onPointerDown={(e) => {
                    if (swipeToDeleteEnabled) e.stopPropagation();
                  }}
                  onDragStart={() => {
                    justDraggedRef.current = true;
                  }}
                  onDragEnd={(_, info) => {
                    const swipedEnough =
                      Math.abs(info.offset.x) > 85 || Math.abs(info.velocity.x) > 460;
                    if (swipeToDeleteEnabled && swipedEnough) {
                      swipeExitDirRef.current[note.id] = info.offset.x >= 0 ? 1 : -1;
                      onDeleteNote(note.id);
                    }
                    window.setTimeout(() => {
                      justDraggedRef.current = false;
                    }, 80);
                  }}
                  onClick={() => {
                    if (justDraggedRef.current) return;
                    handleSelectExistingNote(note);
                  }}
                  className={`group cursor-pointer px-4 py-3.5 flex items-center justify-between gap-3.5 rounded-[22px] select-none touch-pan-y ${theme.cardClass}`}
                  style={theme.cardStyle}
                >
                  {firstPhoto && (
                    <img
                      src={firstPhoto}
                      alt={note.title || 'Photo'}
                      className="w-11 h-11 rounded-xl object-cover shrink-0 border border-black/20 pointer-events-none"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                        {note.title || 'Untitled Note'}
                      </h2>
                      <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0 hidden sm:inline">
                        · {note.category}
                        {note.tags.length > 0 ? ` · ${note.tags.map((t) => `#${t}`).join(' ')}` : ''}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 truncate mt-0.5">
                      {snippet || 'Empty note — tap to open.'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {formatRelativeTime(note.updatedAt)}
                    </span>
                    <button
                      type="button"
                      aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateNote({
                          ...note,
                          pinned: !note.pinned,
                          updatedAt: Date.now(),
                        });
                      }}
                      className={`min-w-[34px] min-h-[34px] flex items-center justify-center cursor-pointer rounded-full border border-black ${theme.buttonSecondaryClass}`}
                      style={
                        note.pinned
                          ? { ...theme.buttonSecondaryStyle, color: theme.accentColor }
                          : theme.buttonSecondaryStyle
                      }
                    >
                      <Pin className="w-3.5 h-3.5" fill={note.pinned ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                </motion.article>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      {/* Portaled New Note Modal & Full-Page Note Editor (immune to ancestor transforms, supports tap-outside & swipe-down gesture close) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {editingNote && editorMode === 'new-modal' && (
              <motion.div
                key={`note-modal-${editingNote.id}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                onClick={handleCloseEditor}
                onPointerDown={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
                className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/45 backdrop-blur-sm p-3 sm:p-4 md:p-6"
                role="dialog"
                aria-modal="true"
                aria-label="New note"
              >
                <motion.div
                  initial={{ opacity: 0, y: 44, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 48, scale: 0.94 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  drag="y"
                  dragControls={modalDragControls}
                  dragListener={false}
                  dragConstraints={{ top: 0, bottom: 280 }}
                  dragElastic={{ top: 0.06, bottom: 0.45 }}
                  onDragEnd={(_, info) => {
                    if (info.offset.y > 95 || info.velocity.y > 420) {
                      handleCloseEditor();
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
                  className={`w-full md:max-w-2xl h-[82dvh] md:h-[620px] flex flex-col overflow-hidden rounded-[30px] ${
                    theme.windowClass
                  } ${isDraggingPhoto ? 'ring-2 ring-offset-2' : ''}`}
                  style={
                    {
                      ...theme.windowStyle,
                      '--tw-ring-color': theme.accentColor,
                    } as React.CSSProperties
                  }
                >
                  {/* Interactive Gesture Drag Pill */}
                  <div
                    onPointerDown={(e) => modalDragControls.start(e)}
                    className="shrink-0 pt-2.5 pb-1 flex items-center justify-center cursor-grab active:cursor-grabbing touch-none"
                    title="Drag down or tap outside to close"
                  >
                    <span className="w-10 h-1.5 rounded-full bg-slate-400/55 dark:bg-slate-500/60" />
                  </div>

                  {/* Compact Centered Top Action Bar */}
                  <div
                    onPointerDown={(e) => {
                      if (!(e.target instanceof HTMLButtonElement) && !(e.target as HTMLElement).closest('button')) {
                        modalDragControls.start(e);
                      }
                    }}
                    className="shrink-0 flex items-center justify-between gap-1.5 px-3 sm:px-5 py-2 border-b"
                    style={{ borderColor: theme.dividerColor }}
                  >
                    <div className="flex items-center gap-1 sm:gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateNote({
                            ...editingNote,
                            pinned: !editingNote.pinned,
                            updatedAt: Date.now(),
                          })
                        }
                        aria-label={editingNote.pinned ? 'Unpin note' : 'Pin note'}
                        className={`h-8 sm:h-9 px-2 sm:px-2.5 inline-flex items-center justify-center gap-1 text-xs font-medium cursor-pointer ${theme.buttonSecondaryClass}`}
                        style={{
                          ...theme.buttonSecondaryStyle,
                          ...(editingNote.pinned ? { color: theme.accentColor } : {}),
                        }}
                      >
                        <Pin className="w-3.5 h-3.5" fill={editingNote.pinned ? 'currentColor' : 'none'} />
                        <span className="hidden sm:inline">{editingNote.pinned ? 'Pinned' : 'Pin'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        title="Add photo from gallery or files"
                        aria-label="Add photo"
                        className={`h-8 sm:h-9 px-2 sm:px-2.5 inline-flex items-center justify-center gap-1 text-xs font-medium cursor-pointer ${theme.buttonSecondaryClass}`}
                        style={theme.buttonSecondaryStyle}
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Photo</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onArchiveNote(editingNote.id);
                          onOpenEditor(null);
                        }}
                        title="Move to Secure Archive"
                        aria-label="Move to Archive"
                        className={`h-8 sm:h-9 px-2 sm:px-2.5 inline-flex items-center justify-center gap-1 text-xs font-medium cursor-pointer ${theme.buttonSecondaryClass}`}
                        style={theme.buttonSecondaryStyle}
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Archive</span>
                      </button>

                      <button
                        type="button"
                        disabled={isTranscribing}
                        onClick={handleToggleDictation}
                        aria-label={isDictating ? 'Stop dictation' : 'Dictate'}
                        className={`h-8 sm:h-9 px-2 sm:px-2.5 inline-flex items-center justify-center gap-1 text-xs font-semibold cursor-pointer ${
                          isDictating
                            ? 'rounded-full border border-black bg-rose-600 text-white'
                            : theme.buttonSecondaryClass
                        }`}
                        style={isDictating ? undefined : theme.buttonSecondaryStyle}
                      >
                        {isDictating ? (
                          <Square className="w-3 h-3 fill-current" />
                        ) : (
                          <Mic className="w-3.5 h-3.5" />
                        )}
                        <span className="hidden sm:inline">
                          {isDictating ? 'Stop' : isTranscribing ? 'Transcribing...' : 'Dictate'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleOpenSystemKeyboard}
                        title="Open device keyboard"
                        aria-label="Open device keyboard"
                        className={`h-8 sm:h-9 px-2 sm:px-2.5 inline-flex items-center justify-center gap-1 text-xs font-medium cursor-pointer ${theme.buttonSecondaryClass}`}
                        style={theme.buttonSecondaryStyle}
                      >
                        <Keyboard className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteNote(editingNote.id);
                          onOpenEditor(null);
                        }}
                        aria-label="Delete note"
                        className={`h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center text-rose-600 dark:text-rose-400 cursor-pointer ${theme.buttonSecondaryClass}`}
                        style={theme.buttonSecondaryStyle}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={handleCloseEditor}
                        className={`h-8 sm:h-9 px-2.5 sm:px-3.5 inline-flex items-center gap-1 text-xs font-semibold cursor-pointer ${theme.buttonPrimaryClass}`}
                        style={theme.buttonPrimaryStyle}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Done</span>
                      </button>
                    </div>
                  </div>

                  {/* Fixed Outer Container — ONLY description textarea scrolls if content exceeds height */}
                  <div className="flex-1 min-h-0 flex flex-col px-4 sm:px-5 py-3.5 gap-3 overflow-hidden">
                    {dictateError && (
                      <div
                        role="alert"
                        className={`shrink-0 p-2.5 rounded-2xl bg-rose-500/12 border border-rose-500/25 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300 ${
                          isGlass ? 'liquid-glass-surface' : ''
                        }`}
                      >
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{dictateError}</span>
                      </div>
                    )}

                    <input
                      ref={titleRef}
                      type="text"
                      value={editingNote.title}
                      onFocus={() => setFocusedField('title')}
                      onChange={(e) =>
                        onUpdateNote({
                          ...editingNote,
                          title: e.target.value,
                          updatedAt: Date.now(),
                        })
                      }
                      placeholder="Note title"
                      className={`shrink-0 w-full px-3.5 py-2 text-lg sm:text-xl font-bold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 rounded-2xl ${theme.inputClass}`}
                      style={
                        {
                          ...theme.inputStyle,
                          '--tw-ring-color': theme.accentColor,
                        } as React.CSSProperties
                      }
                    />

                    {/* Photo Gallery & Drag/Drop Strip */}
                    {editingNote.images && editingNote.images.length > 0 ? (
                      <div className="shrink-0 flex items-center gap-2 overflow-x-auto pb-1">
                        {editingNote.images.map((imgSrc, imgIdx) => (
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
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className={`w-20 h-20 rounded-xl shrink-0 flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer ${theme.buttonSecondaryClass}`}
                          style={theme.buttonSecondaryStyle}
                        >
                          <ImagePlus className="w-4 h-4" />
                          <span>Add</span>
                        </button>
                      </div>
                    ) : (
                      <div
                        onClick={() => fileInputRef.current?.click()}
                        className={`shrink-0 px-3 py-2 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer ${theme.secondaryContainerClass}`}
                        style={theme.secondaryContainerStyle}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {isDraggingPhoto
                              ? 'Drop photo to attach...'
                              : 'Drag & drop photos or tap to open Gallery / Files'}
                          </span>
                        </span>
                      </div>
                    )}

                    {/* Scrollable Description Box ONLY when text exceeds available space */}
                    <textarea
                      ref={contentRef}
                      value={editingNote.content}
                      onFocus={() => setFocusedField('content')}
                      onChange={(e) =>
                        onUpdateNote({
                          ...editingNote,
                          content: e.target.value,
                          updatedAt: Date.now(),
                        })
                      }
                      placeholder="Start typing your note or tap Dictate to transcribe speech..."
                      className={`flex-1 min-h-0 w-full p-3.5 text-[15px] leading-relaxed text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 resize-none overflow-y-auto rounded-2xl ${theme.inputClass}`}
                      style={
                        {
                          ...theme.inputStyle,
                          '--tw-ring-color': theme.accentColor,
                        } as React.CSSProperties
                      }
                    />

                    <div className="shrink-0 flex flex-wrap items-center gap-2.5 text-xs pr-14 md:pr-0">
                      <label className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                        <span>Genre</span>
                        <select
                          value={editingNote.category}
                          onChange={(e) =>
                            onUpdateNote({
                              ...editingNote,
                              category: e.target.value,
                              updatedAt: Date.now(),
                            })
                          }
                          className={`px-2.5 py-1 font-medium text-slate-900 dark:text-white focus:outline-none cursor-pointer rounded-full ${theme.inputClass}`}
                          style={theme.inputStyle}
                        >
                          {CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                            <option
                              key={cat}
                              value={cat}
                              className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white"
                            >
                              {cat}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex-1 min-w-[140px] inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                        <span>Tags</span>
                        <input
                          type="text"
                          value={tagDraft}
                          onChange={(e) => handleTagsChange(e.target.value)}
                          placeholder="roadmap, ideas"
                          className={`w-full px-3 py-1 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none ${theme.inputRadiusClass} ${theme.inputClass}`}
                          style={theme.inputStyle}
                        />
                      </label>
                    </div>
                  </div>
                </motion.div>
              </motion.div>
            )}

            {editingNote && editorMode === 'full-page' && (
              <motion.div
                key={`note-full-${editingNote.id}`}
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                onClick={handleCloseEditor}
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
                aria-label="Note details"
              >
                <AmbientBackdrop theme={theme} />

                {/* Compact Centered Header — all buttons fit cleanly inside narrow phones without clipping Done */}
                <header
                  onClick={(e) => e.stopPropagation()}
                  className={`relative z-10 px-2.5 sm:px-5 h-14 flex items-center justify-between gap-1.5 border-b shrink-0 ${theme.chromeClass}`}
                  style={theme.chromeStyle}
                >
                  <button
                    type="button"
                    onClick={handleCloseEditor}
                    aria-label="Back to notes"
                    className={`h-8 sm:h-9 px-2 sm:px-3 inline-flex items-center justify-center gap-1 text-xs font-semibold shrink-0 cursor-pointer ${theme.buttonSecondaryClass}`}
                    style={theme.buttonSecondaryStyle}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Back</span>
                  </button>

                  <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateNote({
                          ...editingNote,
                          pinned: !editingNote.pinned,
                          updatedAt: Date.now(),
                        })
                      }
                      aria-label={editingNote.pinned ? 'Unpin note' : 'Pin note'}
                      className={`h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center cursor-pointer ${theme.buttonSecondaryClass}`}
                      style={{
                        ...theme.buttonSecondaryStyle,
                        ...(editingNote.pinned ? { color: theme.accentColor } : {}),
                      }}
                    >
                      <Pin className="w-3.5 h-3.5" fill={editingNote.pinned ? 'currentColor' : 'none'} />
                    </button>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      title="Add photo"
                      aria-label="Add photo"
                      className={`h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center cursor-pointer ${theme.buttonSecondaryClass}`}
                      style={theme.buttonSecondaryStyle}
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onArchiveNote(editingNote.id);
                        onOpenEditor(null);
                      }}
                      title="Move to Secure Archive"
                      aria-label="Move to Secure Archive"
                      className={`h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center cursor-pointer ${theme.buttonSecondaryClass}`}
                      style={theme.buttonSecondaryStyle}
                    >
                      <Lock className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      disabled={isTranscribing}
                      onClick={handleToggleDictation}
                      aria-label={isDictating ? 'Stop dictation' : 'Dictate'}
                      className={`h-8 sm:h-9 px-2 sm:px-2.5 flex items-center justify-center gap-1 text-xs font-semibold cursor-pointer ${
                        isDictating
                          ? 'rounded-full border border-black bg-rose-600 text-white'
                          : theme.buttonSecondaryClass
                      }`}
                      style={isDictating ? undefined : theme.buttonSecondaryStyle}
                    >
                      {isDictating ? (
                        <Square className="w-3 h-3 fill-current" />
                      ) : (
                        <Mic className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleOpenSystemKeyboard}
                      title="Open device keyboard"
                      aria-label="Open device keyboard"
                      className={`h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center cursor-pointer ${theme.buttonSecondaryClass}`}
                      style={theme.buttonSecondaryStyle}
                    >
                      <Keyboard className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onDeleteNote(editingNote.id);
                        onOpenEditor(null);
                      }}
                      aria-label="Delete note"
                      className={`h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center text-rose-600 dark:text-rose-400 cursor-pointer ${theme.buttonSecondaryClass}`}
                      style={theme.buttonSecondaryStyle}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={handleCloseEditor}
                      className={`h-8 sm:h-9 px-2.5 sm:px-3.5 inline-flex items-center gap-1 text-xs font-semibold cursor-pointer ${theme.buttonPrimaryClass}`}
                      style={theme.buttonPrimaryStyle}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Done</span>
                    </button>
                  </div>
                </header>

                {/* Outer area closes editor on click/tap outside card */}
                <div className="relative z-10 flex-1 min-h-0 p-3 sm:p-6 flex flex-col overflow-hidden">
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className={`max-w-3xl w-full mx-auto flex-1 min-h-0 flex flex-col p-4 sm:p-6 gap-3 rounded-[28px] overflow-hidden ${
                      theme.windowClass
                    } ${isDraggingPhoto ? 'ring-2 ring-offset-2' : ''}`}
                    style={
                      {
                        ...theme.windowStyle,
                        '--tw-ring-color': theme.accentColor,
                      } as React.CSSProperties
                    }
                  >
                    {dictateError && (
                      <div
                        role="alert"
                        className={`shrink-0 p-2.5 rounded-2xl bg-rose-500/12 border border-rose-500/25 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300 ${
                          isGlass ? 'liquid-glass-surface' : ''
                        }`}
                      >
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{dictateError}</span>
                      </div>
                    )}

                    <input
                      ref={titleRef}
                      type="text"
                      value={editingNote.title}
                      onFocus={() => setFocusedField('title')}
                      onChange={(e) =>
                        onUpdateNote({
                          ...editingNote,
                          title: e.target.value,
                          updatedAt: Date.now(),
                        })
                      }
                      placeholder="Note title"
                      className={`shrink-0 w-full px-4 py-2.5 text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 rounded-2xl ${theme.inputClass}`}
                      style={
                        {
                          ...theme.inputStyle,
                          '--tw-ring-color': theme.accentColor,
                        } as React.CSSProperties
                      }
                    />

                    {editingNote.images && editingNote.images.length > 0 && (
                      <div className="shrink-0 flex items-center gap-2 overflow-x-auto pb-1">
                        {editingNote.images.map((imgSrc, imgIdx) => (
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
                      ref={contentRef}
                      value={editingNote.content}
                      onFocus={() => setFocusedField('content')}
                      onChange={(e) =>
                        onUpdateNote({
                          ...editingNote,
                          content: e.target.value,
                          updatedAt: Date.now(),
                        })
                      }
                      placeholder="Start writing your note..."
                      className={`flex-1 min-h-0 w-full p-4 text-base leading-relaxed text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 resize-none overflow-y-auto rounded-2xl ${theme.inputClass}`}
                      style={
                        {
                          ...theme.inputStyle,
                          '--tw-ring-color': theme.accentColor,
                        } as React.CSSProperties
                      }
                    />

                    <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 text-xs pr-16 md:pr-0">
                      <div className="flex flex-wrap items-center gap-2 flex-1">
                        <label className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                          <span>Genre</span>
                          <select
                            value={editingNote.category}
                            onChange={(e) =>
                              onUpdateNote({
                                ...editingNote,
                                category: e.target.value,
                                updatedAt: Date.now(),
                              })
                            }
                            className={`px-2.5 py-1 font-medium text-slate-900 dark:text-white focus:outline-none cursor-pointer rounded-full ${theme.inputClass}`}
                            style={theme.inputStyle}
                          >
                            {CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                              <option
                                key={cat}
                                value={cat}
                                className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white"
                              >
                                {cat}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="flex-1 min-w-[130px] inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                          <span>Tags</span>
                          <input
                            type="text"
                            value={tagDraft}
                            onChange={(e) => handleTagsChange(e.target.value)}
                            placeholder="roadmap, ideas"
                            className={`w-full px-3 py-1 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none ${theme.inputRadiusClass} ${theme.inputClass}`}
                            style={theme.inputStyle}
                          />
                        </label>
                      </div>

                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        Edited {formatRelativeTime(editingNote.updatedAt)}
                      </span>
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
