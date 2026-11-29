import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Captions,
  Check,
  ChevronDown,
  ChevronUp,
  CloudOff,
  Copy,
  FileAudio,
  Lock,
  Mail,
  MessageSquare,
  Mic,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type { ResolvedThemeTokens } from '../themes';
import type { NoteItem, RambleSummary } from '../types';
import {
  enqueueVoiceCapture,
  getVoiceQueue,
  type OfflineVoiceQueueItem,
  removeVoiceQueueItem,
  updateVoiceQueueItem,
} from '../utils/offlineVoiceQueue';
import { formatRelativeTime } from './NotesView';

interface RamblerViewProps {
  theme: ResolvedThemeTokens;
  history: RambleSummary[];
  onAddHistory: (summary: RambleSummary) => void;
  onDeleteHistory: (id: string) => void;
  onSaveAsNote: (note: Omit<NoteItem, 'id' | 'updatedAt'>, toArchive: boolean) => void;
  activeEditingNoteId: string | null;
  onAppendToEditingNote?: (text: string) => void;
  onPendingQueueCountChange?: (count: number) => void;
}

type VoiceMode = 'summarize' | 'transcribe';
type CaptionEngine = 'none' | 'live-ws' | 'on-device';

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  0: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: ArrayLike<BrowserSpeechRecognitionResult>;
}

interface BrowserSpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: Event) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type BrowserSpeechRecognitionCtor = new () => BrowserSpeechRecognition;

const TONES = [
  { id: 'clear and concise', label: 'Concise' },
  { id: 'action-oriented with clear next steps', label: 'Actionable' },
  { id: 'warm and conversational for a teammate', label: 'Friendly' },
  { id: 'executive summary brief', label: 'Executive' },
] as const;

function float32To16kPcmBase64(input: Float32Array, inputSampleRate: number): string {
  const targetRate = 16000;
  let samples: Float32Array;

  if (inputSampleRate === targetRate) {
    samples = input;
  } else {
    const ratio = inputSampleRate / targetRate;
    const outputLength = Math.max(1, Math.floor(input.length / ratio));
    samples = new Float32Array(outputLength);
    for (let i = 0; i < outputLength; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      let count = 0;
      for (let j = start; j < end; j++) {
        sum += input[j];
        count++;
      }
      samples[i] = count > 0 ? sum / count : input[Math.min(input.length - 1, start)];
    }
  }

  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function blobToBase64DataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

function getSpeechRecognitionCtor(): BrowserSpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    SpeechRecognition?: BrowserSpeechRecognitionCtor;
    webkitSpeechRecognition?: BrowserSpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function buildOfflineSummary(
  transcript: string,
  durationSec: number,
  mode: VoiceMode
): RambleSummary {
  const clean = transcript.trim();
  const words = clean.split(/\s+/).filter(Boolean);
  const snippetTitle =
    words.length > 0
      ? `${words.slice(0, 5).join(' ')}${words.length > 5 ? '…' : ''}`
      : mode === 'transcribe'
        ? 'Offline Transcript'
        : 'Offline Voice Note';

  return {
    id: `ramble-offline-${Date.now()}`,
    transcript: clean,
    title: mode === 'transcribe' ? 'Offline Transcript' : snippetTitle,
    readyToSend: clean,
    actionItems: [],
    tags: ['offline', 'voice'],
    createdAt: Date.now(),
    durationSec,
  };
}

export function RamblerView({
  theme,
  history,
  onAddHistory,
  onDeleteHistory,
  onSaveAsNote,
  activeEditingNoteId,
  onAppendToEditingNote,
  onPendingQueueCountChange,
}: RamblerViewProps) {
  const isOnline = useOnlineStatus();
  const [voiceMode, setVoiceMode] = useState<VoiceMode>('summarize');
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [selectedTone, setSelectedTone] = useState<string>(TONES[0].id);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [offlineBannerMsg, setOfflineBannerMsg] = useState<string | null>(null);
  const [activeResult, setActiveResult] = useState<RambleSummary | null>(history[0] ?? null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);
  const [shareSheetItem, setShareSheetItem] = useState<RambleSummary | null>(null);

  // Live streaming caption state
  const [liveFinalCaption, setLiveFinalCaption] = useState('');
  const [liveInterimCaption, setLiveInterimCaption] = useState('');
  const [captionEngine, setCaptionEngine] = useState<CaptionEngine>('none');

  // Offline voice queue state (IndexedDB)
  const [voiceQueue, setVoiceQueue] = useState<OfflineVoiceQueueItem[]>([]);
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const captionScrollRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const isRecordingRef = useRef<boolean>(false);
  const liveFinalRef = useRef<string>('');
  const liveInterimRef = useRef<string>('');
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const syncingRef = useRef<boolean>(false);

  const refreshQueue = useCallback(async () => {
    try {
      const items = await getVoiceQueue();
      setVoiceQueue(items);
      onPendingQueueCountChange?.(items.length);
    } catch {
      // Ignore IndexedDB unavailable edge cases
    }
  }, [onPendingQueueCountChange]);

  useEffect(() => {
    void refreshQueue();
  }, [refreshQueue]);

  useEffect(() => {
    if (captionScrollRef.current) {
      captionScrollRef.current.scrollTop = captionScrollRef.current.scrollHeight;
    }
  }, [liveFinalCaption, liveInterimCaption]);

  const stopLiveSpeechRecognition = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore recognition stop errors
      }
      recognitionRef.current = null;
    }
  };

  const startOnDeviceSpeechRecognition = () => {
    if (recognitionRef.current || !isRecordingRef.current) return;
    const RecognitionCtor = getSpeechRecognitionCtor();
    if (!RecognitionCtor) return;

    try {
      const recognition = new RecognitionCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = typeof navigator !== 'undefined' ? navigator.language || 'en-US' : 'en-US';

      const baseCommitted = liveFinalRef.current;

      recognition.onresult = (event) => {
        let sessionFinal = '';
        let sessionInterim = '';
        for (let i = 0; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript ?? '';
          if (event.results[i].isFinal) {
            sessionFinal += `${piece} `;
          } else {
            sessionInterim += piece;
          }
        }
        const combinedFinal = [baseCommitted, sessionFinal.trim()]
          .filter(Boolean)
          .join(' ')
          .trim();
        liveFinalRef.current = combinedFinal;
        liveInterimRef.current = sessionInterim.trim();
        setLiveFinalCaption(combinedFinal);
        setLiveInterimCaption(sessionInterim.trim());
      };

      recognition.onerror = () => {
        // Keep audio recording cleanly even if browser STT cannot run
      };

      recognition.onend = () => {
        if (isRecordingRef.current && recognitionRef.current === recognition) {
          try {
            recognition.start();
          } catch {
            // Stop retrying if mic locked
          }
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
      setCaptionEngine('on-device');
    } catch {
      // Browser does not allow SpeechRecognition concurrently
    }
  };

  const cleanupAudio = () => {
    isRecordingRef.current = false;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.onaudioprocess = null;
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }
    if (silentGainRef.current) {
      try {
        silentGainRef.current.disconnect();
      } catch {
        // Ignore
      }
      silentGainRef.current = null;
    }
    if (wsRef.current) {
      try {
        if (
          wsRef.current.readyState === WebSocket.OPEN ||
          wsRef.current.readyState === WebSocket.CONNECTING
        ) {
          wsRef.current.close();
        }
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
    stopLiveSpeechRecognition();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
  };

  useEffect(() => {
    return () => cleanupAudio();
  }, []);

  useEffect(() => {
    if (isRecording) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    ctx.clearRect(0, 0, rect.width, rect.height);
    const barCount = 44;
    const gap = 4;
    const barWidth = Math.max(3, (rect.width - gap * (barCount - 1)) / barCount);
    const midY = rect.height / 2;

    ctx.fillStyle = theme.appearance === 'dark' ? 'rgba(255,255,255,0.20)' : 'rgba(15,23,42,0.16)';
    for (let i = 0; i < barCount; i++) {
      const h = 6 + Math.sin(i * 0.45) * 3;
      const x = i * (barWidth + gap);
      ctx.beginPath();
      ctx.roundRect(x, midY - h / 2, barWidth, h, 999);
      ctx.fill();
    }
  }, [isRecording, theme.appearance, theme.accentColor]);

  const drawLiveWaveform = () => {
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const render = () => {
      analyser.getByteFrequencyData(dataArray);
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (canvas.width !== Math.round(rect.width * dpr)) {
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      const barCount = 44;
      const gap = 4;
      const barWidth = Math.max(3, (rect.width - gap * (barCount - 1)) / barCount);
      const midY = rect.height / 2;

      for (let i = 0; i < barCount; i++) {
        const binIndex = Math.floor((i / barCount) * (bufferLength * 0.65));
        const val = dataArray[binIndex] / 255;
        const barHeight = Math.max(6, val * (rect.height - 10));
        const x = i * (barWidth + gap);

        ctx.fillStyle = theme.accentColor;
        ctx.globalAlpha = 0.45 + val * 0.55;
        ctx.beginPath();
        ctx.roundRect(x, midY - barHeight / 2, barWidth, barHeight, 999);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      rafRef.current = requestAnimationFrame(render);
    };

    rafRef.current = requestAnimationFrame(render);
  };

  const formatTimer = (ms: number) => {
    const totalTenths = Math.floor(ms / 100);
    const tenths = totalTenths % 10;
    const totalSec = Math.floor(totalTenths / 10);
    const secs = totalSec % 60;
    const mins = Math.floor(totalSec / 60);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
  };

  const handleStartRecording = async () => {
    setErrorMsg(null);
    setOfflineBannerMsg(null);
    liveFinalRef.current = '';
    liveInterimRef.current = '';
    setLiveFinalCaption('');
    setLiveInterimCaption('');
    setCaptionEngine('none');

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg('Microphone recording is unavailable in this browser context.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);
      analyserRef.current = analyser;

      const preferredTypes = ['audio/webm', 'audio/mp4', 'audio/ogg'];
      const supportedMime = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const durationSec = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        const capturedLiveTranscript = [liveFinalRef.current, liveInterimRef.current]
          .filter(Boolean)
          .join(' ')
          .trim();

        cleanupAudio();
        void processAudioBlob(blob, durationSec, capturedLiveTranscript);
      };

      mediaRecorderRef.current = recorder;
      startTimeRef.current = Date.now();
      setElapsedMs(0);
      isRecordingRef.current = true;
      setIsRecording(true);
      recorder.start(250);

      timerRef.current = window.setInterval(() => {
        setElapsedMs(Date.now() - startTimeRef.current);
      }, 100);

      drawLiveWaveform();

      // Start live caption stream: Gemini Live WebSocket when online, or instant on-device STT offline
      if (navigator.onLine) {
        try {
          const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
          const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live-transcribe`);
          wsRef.current = ws;

          const processor = audioCtx.createScriptProcessor(4096, 1, 1);
          const silentGain = audioCtx.createGain();
          silentGain.gain.value = 0;
          processorRef.current = processor;
          silentGainRef.current = silentGain;
          source.connect(processor);
          processor.connect(silentGain);
          silentGain.connect(audioCtx.destination);

          processor.onaudioprocess = (e) => {
            if (!isRecordingRef.current) return;
            if (ws.readyState !== WebSocket.OPEN) return;
            const channelData = e.inputBuffer.getChannelData(0);
            const pcmBase64 = float32To16kPcmBase64(channelData, audioCtx.sampleRate);
            ws.send(JSON.stringify({ audio: pcmBase64 }));
          };

          ws.onmessage = (event) => {
            try {
              const msg = JSON.parse(String(event.data)) as {
                ready?: boolean;
                interimTranscript?: string;
                transcript?: string;
                fallback?: boolean;
              };
              if (msg.ready) {
                setCaptionEngine('live-ws');
              }
              if (msg.fallback) {
                startOnDeviceSpeechRecognition();
                return;
              }
              if (typeof msg.interimTranscript === 'string') {
                liveInterimRef.current = msg.interimTranscript;
                setLiveInterimCaption(msg.interimTranscript);
              }
              if (typeof msg.transcript === 'string' && msg.transcript.trim()) {
                const nextFinal = `${liveFinalRef.current} ${msg.transcript.trim()}`.trim();
                liveFinalRef.current = nextFinal;
                liveInterimRef.current = '';
                setLiveFinalCaption(nextFinal);
                setLiveInterimCaption('');
              }
            } catch {
              // Ignore malformed WS packets
            }
          };

          ws.onerror = () => {
            if (isRecordingRef.current) {
              startOnDeviceSpeechRecognition();
            }
          };
        } catch {
          startOnDeviceSpeechRecognition();
        }
      } else {
        startOnDeviceSpeechRecognition();
      }
    } catch (err) {
      cleanupAudio();
      setIsRecording(false);
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone access was denied. Please grant microphone permission to record.'
          : 'Could not start microphone capture.';
      setErrorMsg(msg);
    }
  };

  const handleStopRecording = () => {
    isRecordingRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      setIsRecording(false);
      mediaRecorderRef.current.stop();
    }
  };

  const queueOfflineRecording = async (
    blob: Blob,
    durationSec: number,
    offlineTranscript: string
  ) => {
    const queueItem: OfflineVoiceQueueItem = {
      id: `vq-${Date.now()}`,
      audioBlob: blob,
      mimeType: blob.type || 'audio/webm',
      durationSec,
      tone: selectedTone,
      mode: voiceMode,
      offlineTranscript,
      createdAt: Date.now(),
      syncStatus: 'pending',
    };

    await enqueueVoiceCapture(queueItem);
    await refreshQueue();

    if (offlineTranscript.trim()) {
      const localResult = buildOfflineSummary(offlineTranscript, durationSec, voiceMode);
      onAddHistory(localResult);
      setActiveResult(localResult);
      setShowTranscript(false);
      setOfflineBannerMsg(
        'Captured with instant on-device speech-to-text. Audio is queued in IndexedDB and will upgrade via AI when back online.'
      );
    } else {
      setOfflineBannerMsg(
        'Audio saved to your Offline Voice Queue. NotesX will transcribe and summarize it automatically as soon as your connection returns.'
      );
    }
  };

  const runServerVoiceRequest = async (
    audioBase64: string,
    mimeType: string,
    mode: VoiceMode,
    tone: string,
    durationSec: number,
    fallbackTranscript?: string
  ): Promise<RambleSummary> => {
    if (mode === 'transcribe') {
      const response = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioBase64, mimeType }),
      });
      const data = (await response.json()) as {
        error?: string;
        transcript?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || 'Failed to transcribe audio.');
      }

      const transcriptText = data.transcript || fallbackTranscript || '';
      return {
        id: `ramble-${Date.now()}`,
        transcript: transcriptText,
        title: 'Audio Transcript',
        readyToSend: transcriptText,
        actionItems: [],
        tags: ['transcript', 'voice'],
        createdAt: Date.now(),
        durationSec,
      };
    }

    const response = await fetch('/api/rambler/summarize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64,
        mimeType,
        transcript: fallbackTranscript || undefined,
        tone,
      }),
    });

    const data = (await response.json()) as {
      error?: string;
      transcript?: string;
      title?: string;
      readyToSend?: string;
      actionItems?: string[];
      tags?: string[];
    };

    if (!response.ok) {
      throw new Error(data.error || 'Failed to summarize audio.');
    }

    return {
      id: `ramble-${Date.now()}`,
      transcript: data.transcript || fallbackTranscript || '',
      title: data.title || 'Voice Summary',
      readyToSend: data.readyToSend || fallbackTranscript || '',
      actionItems: data.actionItems || [],
      tags: data.tags || ['voice'],
      createdAt: Date.now(),
      durationSec,
    };
  };

  const processAudioBlob = async (
    blob: Blob,
    durationSec: number,
    capturedLiveTranscript: string
  ) => {
    if (blob.size < 400 && !capturedLiveTranscript.trim()) {
      setErrorMsg('Recording was too short. Hold for at least a second while speaking.');
      return;
    }

    if (!navigator.onLine) {
      setIsProcessing(true);
      try {
        await queueOfflineRecording(blob, durationSec, capturedLiveTranscript);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to save offline recording.');
      } finally {
        setIsProcessing(false);
      }
      return;
    }

    setIsProcessing(true);
    setErrorMsg(null);
    try {
      const base64 = await blobToBase64DataUrl(blob);
      const result = await runServerVoiceRequest(
        base64,
        blob.type || 'audio/webm',
        voiceMode,
        selectedTone,
        durationSec,
        capturedLiveTranscript
      );
      onAddHistory(result);
      setActiveResult(result);
      setShowTranscript(false);
    } catch (err) {
      // If connection dropped mid-request, preserve the audio safely in IndexedDB queue
      if (!navigator.onLine || (err instanceof TypeError && err.message.includes('fetch'))) {
        try {
          await queueOfflineRecording(blob, durationSec, capturedLiveTranscript);
        } catch {
          setErrorMsg('Connection lost and offline queue could not store audio.');
        }
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to process recording.');
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const syncSingleQueueItem = useCallback(
    async (item: OfflineVoiceQueueItem) => {
      await updateVoiceQueueItem(item.id, { syncStatus: 'syncing', errorMsg: undefined });
      await refreshQueue();

      try {
        const base64 = await blobToBase64DataUrl(item.audioBlob);
        const syncedResult = await runServerVoiceRequest(
          base64,
          item.mimeType,
          item.mode,
          item.tone,
          item.durationSec,
          item.offlineTranscript
        );
        await removeVoiceQueueItem(item.id);
        onAddHistory(syncedResult);
        setActiveResult(syncedResult);
        setShowTranscript(false);
        setOfflineBannerMsg('Offline voice recording synced with full AI summary.');
      } catch (err) {
        await updateVoiceQueueItem(item.id, {
          syncStatus: 'error',
          errorMsg: err instanceof Error ? err.message : 'Sync failed',
        });
      } finally {
        await refreshQueue();
      }
    },
    [onAddHistory, refreshQueue]
  );

  const handleSyncAllQueued = useCallback(async () => {
    if (!navigator.onLine || syncingRef.current) return;
    const current = await getVoiceQueue();
    if (current.length === 0) return;

    syncingRef.current = true;
    setIsSyncingQueue(true);
    try {
      for (const item of current) {
        if (!navigator.onLine) break;
        await syncSingleQueueItem(item);
      }
    } finally {
      syncingRef.current = false;
      setIsSyncingQueue(false);
      await refreshQueue();
    }
  }, [refreshQueue, syncSingleQueueItem]);

  // Auto-sync queued recordings when internet connectivity returns
  useEffect(() => {
    if (isOnline && voiceQueue.some((q) => q.syncStatus === 'pending') && !syncingRef.current) {
      void handleSyncAllQueued();
    }
  }, [isOnline, voiceQueue, handleSyncAllQueued]);

  const handleRemoveQueuedItem = async (id: string) => {
    await removeVoiceQueueItem(id);
    await refreshQueue();
  };

  const handleCopy = async (item: RambleSummary) => {
    try {
      await navigator.clipboard.writeText(item.readyToSend);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setErrorMsg('Clipboard access blocked. Please select and copy the text manually.');
    }
  };

  const handleShare = async (item: RambleSummary) => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: item.title,
          text: item.readyToSend,
        });
        return;
      } catch {
        // Fallback to share sheet
      }
    }
    setShareSheetItem(item);
  };

  const handleSave = (item: RambleSummary, toArchive: boolean) => {
    const actionBlock =
      item.actionItems.length > 0
        ? `\n\nAction Items:\n${item.actionItems.map((a) => `• ${a}`).join('\n')}`
        : '';
    onSaveAsNote(
      {
        title: item.title,
        content: `${item.readyToSend}${actionBlock}`,
        category: toArchive ? 'Security' : 'Voice',
        tags: item.tags,
        pinned: false,
        archived: toArchive,
        source: 'rambler',
      },
      toArchive
    );
    setSavedNotice(toArchive ? 'Saved to Secure Archive' : 'Saved to Notes');
    window.setTimeout(() => setSavedNotice(null), 2500);
  };

  const hasLiveCaptionText =
    liveFinalCaption.trim().length > 0 || liveInterimCaption.trim().length > 0;

  return (
    <div className="space-y-6 pb-28 md:pb-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white text-balance">
            Rambler & Audio Transcribe
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Live streaming captions while speaking — online AI summaries or instant on-device offline speech-to-text.
          </p>
        </div>

        {!isOnline && (
          <div
            className={`px-3 py-1.5 rounded-full border border-black inline-flex items-center gap-1.5 text-xs font-semibold ${
              theme.style === 'liquid-glass' ? 'liquid-glass-surface' : ''
            }`}
            style={{
              backgroundColor:
                theme.appearance === 'dark'
                  ? 'rgba(245, 158, 11, 0.22)'
                  : 'rgba(254, 243, 199, 0.92)',
              color: theme.appearance === 'dark' ? '#FDE68A' : '#92400E',
            }}
          >
            <CloudOff className="w-3.5 h-3.5" />
            <span>Offline · On-Device Voice Ready</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section
          className={`lg:col-span-5 p-6 space-y-5 ${theme.cardClass} ${theme.cardRadiusClass}`}
          style={theme.cardStyle}
        >
          {/* Mode Switcher */}
          <div
            className={`grid grid-cols-2 gap-1 ${theme.segmentedTrackClass}`}
            style={theme.segmentedTrackStyle}
            role="tablist"
            aria-label="Voice capture mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={voiceMode === 'summarize'}
              disabled={isRecording || isProcessing}
              onClick={() => setVoiceMode('summarize')}
              className={`min-h-[38px] min-w-0 px-2 sm:px-3 py-1.5 inline-flex items-center justify-center text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-all cursor-pointer disabled:opacity-60 ${
                voiceMode === 'summarize'
                  ? theme.segmentedActiveClass
                  : 'rounded-full border border-black text-slate-600 dark:text-slate-300'
              }`}
              style={voiceMode === 'summarize' ? theme.segmentedActiveStyle : undefined}
            >
              <span className="sm:hidden">Summarize</span>
              <span className="hidden sm:inline">Ramble &amp; Summarize</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={voiceMode === 'transcribe'}
              disabled={isRecording || isProcessing}
              onClick={() => setVoiceMode('transcribe')}
              className={`min-h-[38px] min-w-0 px-2 sm:px-3 py-1.5 inline-flex items-center justify-center text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-all cursor-pointer disabled:opacity-60 ${
                voiceMode === 'transcribe'
                  ? theme.segmentedActiveClass
                  : 'rounded-full border border-black text-slate-600 dark:text-slate-300'
              }`}
              style={voiceMode === 'transcribe' ? theme.segmentedActiveStyle : undefined}
            >
              <span className="sm:hidden">Transcribe</span>
              <span className="hidden sm:inline">Transcribe Audio</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              {voiceMode === 'transcribe' ? 'Direct Microphone Transcription' : 'Continuous Audio Capture'}
            </span>
            <span className="font-mono tabular-nums text-sm font-semibold text-slate-700 dark:text-slate-200">
              {formatTimer(elapsedMs)}
            </span>
          </div>

          {voiceMode === 'summarize' && (
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Output Style
              </span>
              <div
                className={`grid grid-cols-2 sm:grid-cols-4 overflow-hidden rounded-[20px] sm:rounded-full border border-black ${
                  theme.style === 'liquid-glass' ? 'liquid-glass-surface' : ''
                }`}
                style={theme.segmentedTrackStyle}
                role="radiogroup"
                aria-label="Output style"
              >
                {TONES.map((tone, idx) => {
                  const active = selectedTone === tone.id;
                  const borderClasses = [
                    idx % 2 === 0 ? 'border-r' : '',
                    idx < 2 ? 'border-b sm:border-b-0' : '',
                    idx < 3 ? 'sm:border-r' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');
                  return (
                    <button
                      key={tone.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={isRecording || isProcessing}
                      onClick={() => setSelectedTone(tone.id)}
                      className={`min-h-[40px] px-2.5 py-2 text-xs font-semibold whitespace-nowrap transition-all cursor-pointer disabled:opacity-60 active:scale-[0.97] border-black ${borderClasses}`}
                      style={
                        active
                          ? theme.segmentedActiveStyle
                          : {
                              color:
                                theme.appearance === 'dark' ? '#CBD5E1' : '#334155',
                            }
                      }
                    >
                      {tone.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Waveform Container */}
          <div
            className={`w-full h-24 px-3 flex items-center justify-center ${theme.secondaryContainerClass}`}
            style={theme.secondaryContainerStyle}
          >
            <canvas
              ref={canvasRef}
              className="w-full h-20"
              aria-label="Audio waveform visualization"
            />
          </div>

          {/* Live Streaming Captions Ribbon */}
          {(isRecording || hasLiveCaptionText) && (
            <div
              className={`p-3.5 space-y-2 ${theme.secondaryContainerClass}`}
              style={theme.secondaryContainerStyle}
              aria-live="polite"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                <span className="inline-flex items-center gap-1.5 text-slate-800 dark:text-slate-100">
                  {isRecording && (
                    <span
                      className="w-2 h-2 rounded-full animate-pulse"
                      style={{ backgroundColor: theme.accentColor }}
                    />
                  )}
                  <Captions className="w-3.5 h-3.5" style={{ color: theme.accentColor }} />
                  <span>
                    {captionEngine === 'live-ws'
                      ? 'Live Neural Captions'
                      : captionEngine === 'on-device'
                        ? 'Instant On-Device Speech-to-Text'
                        : isRecording
                          ? 'Connecting Live Captions…'
                          : 'Captured Live Transcript'}
                  </span>
                </span>
              </div>
              <div
                ref={captionScrollRef}
                className="max-h-28 overflow-y-auto text-xs sm:text-sm leading-relaxed text-slate-900 dark:text-slate-100"
              >
                {hasLiveCaptionText ? (
                  <p>
                    <span>{liveFinalCaption}</span>
                    {liveInterimCaption && (
                      <span
                        className="ml-1 italic opacity-75"
                        style={{ color: theme.accentColor }}
                      >
                        {liveInterimCaption}
                      </span>
                    )}
                  </p>
                ) : (
                  <p className="text-slate-500 dark:text-slate-400 italic">
                    Speak naturally — live captions will stream here word-by-word…
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Record / Stop Action */}
          <div className="flex flex-col items-center gap-3 pt-1">
            {!isRecording ? (
              <button
                type="button"
                disabled={isProcessing}
                onClick={handleStartRecording}
                className={`w-full min-h-[52px] px-5 py-3 inline-flex items-center justify-center gap-2.5 text-sm font-semibold cursor-pointer disabled:opacity-60 ${theme.buttonPrimaryClass}`}
                style={theme.buttonPrimaryStyle}
              >
                <Mic className="w-5 h-5" />
                <span>
                  {isProcessing
                    ? !isOnline
                      ? 'Saving Offline Capture...'
                      : voiceMode === 'transcribe'
                        ? 'Transcribing Audio...'
                        : 'Summarizing with AI...'
                    : voiceMode === 'transcribe'
                      ? 'Record to Transcribe'
                      : 'Start Rambler'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopRecording}
                className={`w-full min-h-[52px] px-5 py-3 inline-flex items-center justify-center gap-2.5 text-sm font-semibold bg-rose-600/90 hover:bg-rose-600 text-white border border-black cursor-pointer active:scale-[0.98] transition-all ${
                  theme.style === 'liquid-glass'
                    ? 'rounded-full liquid-glass-button'
                    : 'rounded-full active:rounded-[14px]'
                }`}
              >
                <Square className="w-4 h-4 fill-current" />
                <span>
                  {!isOnline
                    ? 'Finish Offline Capture'
                    : voiceMode === 'transcribe'
                      ? 'Finish & Transcribe'
                      : 'Finish & Summarize'}
                </span>
              </button>
            )}

            <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
              {isRecording
                ? !isOnline
                  ? 'Listening offline with on-device speech-to-text. Tap Finish when done.'
                  : 'Streaming live captions continuously. Tap Finish when done.'
                : isProcessing
                  ? 'Processing your spoken audio...'
                  : !isOnline
                    ? 'Offline mode active — recordings transcribe locally now and sync AI summaries later.'
                    : voiceMode === 'transcribe'
                      ? 'Speak into your microphone for live captions and word-for-word transcription.'
                      : 'Tap to capture voice notes with live streaming captions and smart AI summaries.'}
            </p>
          </div>

          {offlineBannerMsg && (
            <div
              role="status"
              className={`p-3.5 rounded-2xl border flex items-start gap-2.5 text-xs ${
                theme.style === 'liquid-glass' ? 'liquid-glass-surface' : ''
              }`}
              style={{
                backgroundColor: theme.primaryContainer,
                color: theme.onPrimaryContainer,
                borderColor: theme.dividerColor,
              }}
            >
              <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{offlineBannerMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className={`p-3.5 rounded-2xl bg-rose-500/12 border border-rose-500/25 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300 ${
                theme.style === 'liquid-glass' ? 'liquid-glass-surface' : ''
              }`}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
        </section>

        {/* Right Column: Result, Offline Queue & Save Actions */}
        <section className="lg:col-span-7 space-y-4">
          {voiceQueue.length > 0 && (
            <div
              className={`p-5 space-y-3 ${theme.cardClass} ${theme.cardRadiusClass}`}
              style={theme.cardStyle}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CloudOff className="w-4 h-4" style={{ color: theme.accentColor }} />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Offline Voice Queue ({voiceQueue.length})
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={!isOnline || isSyncingQueue}
                  onClick={() => void handleSyncAllQueued()}
                  className={`min-h-[34px] px-3 inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50 ${theme.buttonPrimaryClass}`}
                  style={theme.buttonPrimaryStyle}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncingQueue ? 'animate-spin' : ''}`} />
                  <span>{isOnline ? (isSyncingQueue ? 'Syncing...' : 'Sync AI Summaries') : 'Waiting for Network'}</span>
                </button>
              </div>

              <div className="divide-y divide-black/6 dark:divide-white/8">
                {voiceQueue.map((item) => (
                  <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {item.offlineTranscript
                          ? item.offlineTranscript
                          : `Audio recording (${item.durationSec}s)`}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {formatRelativeTime(item.createdAt)} · {item.durationSec}s ·{' '}
                        {item.syncStatus === 'syncing'
                          ? 'Syncing with AI...'
                          : item.syncStatus === 'error'
                            ? item.errorMsg || 'Retry sync'
                            : 'Queued in IndexedDB'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={!isOnline || item.syncStatus === 'syncing'}
                        onClick={() => void syncSingleQueueItem(item)}
                        aria-label="Sync recording now"
                        className={`min-w-[36px] min-h-[36px] px-2.5 inline-flex items-center justify-center gap-1 text-xs font-semibold cursor-pointer disabled:opacity-45 ${theme.buttonSecondaryClass}`}
                        style={theme.buttonSecondaryStyle}
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${item.syncStatus === 'syncing' ? 'animate-spin' : ''}`}
                        />
                        <span>Sync</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemoveQueuedItem(item.id)}
                        aria-label="Remove queued recording"
                        className={`min-w-[36px] min-h-[36px] flex items-center justify-center text-rose-500 cursor-pointer ${theme.buttonSecondaryClass}`}
                        style={theme.buttonSecondaryStyle}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeResult ? (
            <div
              className={`p-6 space-y-5 ${theme.cardClass} ${theme.cardRadiusClass}`}
              style={theme.cardStyle}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {activeResult.tags.includes('offline')
                        ? 'Offline Instant STT'
                        : activeResult.title === 'Audio Transcript'
                          ? 'Transcribed Audio'
                          : 'Ready to Send'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{activeResult.durationSec}s audio</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeTime(activeResult.createdAt)}</span>
                  </div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                    {activeResult.title}
                  </h2>
                </div>

                {savedNotice && (
                  <span
                    className="inline-flex items-center gap-1.5 text-xs font-semibold"
                    style={{ color: theme.accentColor }}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{savedNotice}</span>
                  </span>
                )}
              </div>

              <div
                className={`p-4 text-[15px] leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap ${theme.secondaryContainerClass}`}
                style={theme.secondaryContainerStyle}
              >
                {activeResult.readyToSend}
              </div>

              {/* Save / Copy / Share Actions */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSave(activeResult, false)}
                  className={`min-h-[44px] px-5 py-2 inline-flex items-center gap-2 text-xs font-semibold cursor-pointer ${theme.buttonPrimaryClass}`}
                  style={theme.buttonPrimaryStyle}
                >
                  <Save className="w-4 h-4" />
                  <span>Save Note</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCopy(activeResult)}
                  className={`min-h-[44px] px-4 py-2 inline-flex items-center gap-2 text-xs font-semibold cursor-pointer ${theme.buttonSecondaryClass}`}
                  style={theme.buttonSecondaryStyle}
                >
                  {copiedId === activeResult.id ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copy Text</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleShare(activeResult)}
                  className={`min-h-[44px] px-4 py-2 inline-flex items-center gap-2 text-xs font-semibold cursor-pointer ${theme.buttonSecondaryClass}`}
                  style={theme.buttonSecondaryStyle}
                >
                  <Send className="w-4 h-4" />
                  <span>Send / Share</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSave(activeResult, true)}
                  className={`min-h-[44px] px-3.5 py-2 inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ${theme.buttonSecondaryClass}`}
                  style={theme.buttonSecondaryStyle}
                >
                  <Lock className="w-4 h-4" />
                  <span>Save to Archive</span>
                </button>

                {activeEditingNoteId && onAppendToEditingNote && (
                  <button
                    type="button"
                    onClick={() => onAppendToEditingNote(activeResult.readyToSend)}
                    className={`min-h-[44px] px-3.5 py-2 inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ${theme.buttonSecondaryClass}`}
                    style={theme.buttonSecondaryStyle}
                  >
                    <span>Insert into Open Note</span>
                  </button>
                )}
              </div>

              {activeResult.actionItems.length > 0 && (
                <div
                  className={`p-4 space-y-2 ${theme.secondaryContainerClass}`}
                  style={theme.secondaryContainerStyle}
                >
                  <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Key Action Items
                  </h3>
                  <ul className="space-y-1.5">
                    {activeResult.actionItems.map((item, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200"
                      >
                        <span
                          className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: theme.accentColor }}
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {activeResult.transcript && activeResult.transcript !== activeResult.readyToSend && (
                <div
                  className={`px-4 py-2.5 ${theme.secondaryContainerClass}`}
                  style={theme.secondaryContainerStyle}
                >
                  <button
                    type="button"
                    onClick={() => setShowTranscript((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer min-h-[34px] ${theme.buttonSecondaryClass}`}
                    style={theme.buttonSecondaryStyle}
                  >
                    {showTranscript ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                    <span>{showTranscript ? 'Hide raw transcript' : 'View raw spoken transcript'}</span>
                  </button>
                  {showTranscript && (
                    <p className="mt-2 pb-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {activeResult.transcript}
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div
              className={`p-8 text-center space-y-2 ${theme.cardClass} ${theme.cardRadiusClass}`}
              style={theme.cardStyle}
            >
              <div
                className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
                style={{
                  backgroundColor: theme.primaryContainer,
                  color: theme.onPrimaryContainer,
                }}
              >
                <FileAudio className="w-6 h-6" />
              </div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Your transcribed or summarized text appears here
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Tap Start Rambler or Record to Transcribe to capture spoken thoughts with real-time live captions, even offline.
              </p>
            </div>
          )}

          {history.length > 0 && (
            <div
              className={`p-5 space-y-3 ${theme.cardClass} ${theme.cardRadiusClass}`}
              style={theme.cardStyle}
            >
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Recent Voice Captures
              </h3>
              <div className="divide-y divide-black/6 dark:divide-white/8">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => setActiveResult(item)}
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {formatRelativeTime(item.createdAt)} · {item.durationSec}s · {item.readyToSend}
                      </p>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopy(item)}
                        aria-label="Copy summary"
                        className={`min-w-[38px] min-h-[38px] flex items-center justify-center cursor-pointer ${theme.buttonSecondaryClass}`}
                        style={theme.buttonSecondaryStyle}
                      >
                        {copiedId === item.id ? (
                          <Check className="w-4 h-4 text-emerald-500" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteHistory(item.id);
                          if (activeResult?.id === item.id) {
                            setActiveResult(null);
                          }
                        }}
                        aria-label="Delete summary"
                        className={`min-w-[38px] min-h-[38px] flex items-center justify-center text-rose-500 cursor-pointer ${theme.buttonSecondaryClass}`}
                        style={theme.buttonSecondaryStyle}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Portaled Share Sheet Modal Window */}
      {typeof document !== 'undefined' &&
        shareSheetItem &&
        createPortal(
          <div
            onClick={() => setShareSheetItem(null)}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Share summary"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-md p-6 space-y-4 rounded-[30px] ${theme.windowClass}`}
              style={theme.windowStyle}
            >
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Send &quot;{shareSheetItem.title}&quot;
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Choose how to export your text
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    void handleCopy(shareSheetItem);
                    setShareSheetItem(null);
                  }}
                  className={`p-3 flex flex-col items-center gap-1.5 text-xs font-medium cursor-pointer ${theme.buttonSecondaryClass}`}
                  style={theme.buttonSecondaryStyle}
                >
                  <Copy className="w-5 h-5" />
                  <span>Copy</span>
                </button>
                <a
                  href={`mailto:?subject=${encodeURIComponent(shareSheetItem.title)}&body=${encodeURIComponent(shareSheetItem.readyToSend)}`}
                  onClick={() => setShareSheetItem(null)}
                  className={`p-3 flex flex-col items-center gap-1.5 text-xs font-medium ${theme.buttonSecondaryClass}`}
                  style={theme.buttonSecondaryStyle}
                >
                  <Mail className="w-5 h-5" />
                  <span>Email</span>
                </a>
                <a
                  href={`sms:?&body=${encodeURIComponent(shareSheetItem.readyToSend)}`}
                  onClick={() => setShareSheetItem(null)}
                  className={`p-3 flex flex-col items-center gap-1.5 text-xs font-medium ${theme.buttonSecondaryClass}`}
                  style={theme.buttonSecondaryStyle}
                >
                  <MessageSquare className="w-5 h-5" />
                  <span>Message</span>
                </a>
              </div>

              <button
                type="button"
                onClick={() => setShareSheetItem(null)}
                className={`w-full min-h-[42px] text-xs font-semibold cursor-pointer ${theme.buttonPrimaryClass}`}
                style={theme.buttonPrimaryStyle}
              >
                Close
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
