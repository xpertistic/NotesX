import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, type LiveServerMessage, Modality, Type } from '@google/genai';
import { type WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '25mb' }));
app.use((_req, res, next) => {
  res.setHeader(
    'Permissions-Policy',
    'publickey-credentials-create=*, publickey-credentials-get=*'
  );
  next();
});

function getGeminiClient(apiVersion?: string): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function normalizeAudioMimeType(raw?: string): string {
  const base = (raw || 'audio/webm').split(';')[0].trim().toLowerCase();
  if (
    base === 'audio/webm' ||
    base === 'audio/mp4' ||
    base === 'audio/mpeg' ||
    base === 'audio/mp3' ||
    base === 'audio/wav' ||
    base === 'audio/ogg' ||
    base === 'audio/aac' ||
    base === 'audio/flac'
  ) {
    return base;
  }
  return 'audio/webm';
}

function isNotFoundOrUnsupportedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('NOT_FOUND') ||
    msg.includes('404') ||
    msg.includes('is not found for API version') ||
    msg.includes('not supported for generateContent')
  );
}

function isTransientOverloadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;
  return (
    status === 503 ||
    status === 429 ||
    status === 502 ||
    status === 504 ||
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('temporarily unavailable') ||
    msg.includes('RESOURCE_EXHAUSTED')
  );
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function generateWithFallbackAndRetry(
  attempts: { apiVersion?: string; model: string }[],
  runCall: (ai: GoogleGenAI, model: string) => Promise<string | undefined>
): Promise<string> {
  let lastError: unknown;

  for (const attempt of attempts) {
    const maxRetriesForModel = 2;
    for (let retry = 0; retry <= maxRetriesForModel; retry++) {
      try {
        const ai = getGeminiClient(attempt.apiVersion);
        const result = await runCall(ai, attempt.model);
        return (result ?? '').trim();
      } catch (err) {
        lastError = err;
        if (isNotFoundOrUnsupportedError(err)) {
          break; // Try next model/API version immediately
        }
        if (isTransientOverloadError(err)) {
          if (retry < maxRetriesForModel) {
            await sleep(500 * Math.pow(2, retry));
            continue;
          }
          break; // Exhausted retries on this model, try fallback model
        }
        throw err;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('AI request failed across available models.');
}

async function transcribeAudioWithGemini(
  audioBase64: string,
  rawMimeType?: string
): Promise<string> {
  const cleanBase64 = audioBase64.includes(',') ? audioBase64.split(',')[1] : audioBase64;
  const mimeType = normalizeAudioMimeType(rawMimeType);

  const audioPart = {
    inlineData: {
      mimeType,
      data: cleanBase64,
    },
  };
  const promptPart = {
    text: 'Transcribe this audio accurately word-for-word. Return only the spoken transcript text without commentary.',
  };

  // @google/genai defaults to v1, while gemini-3.5-transcribe is served on v1beta; fall back across free-tier models on 404/503 spikes.
  const attempts: { apiVersion?: string; model: string }[] = [
    { apiVersion: 'v1beta', model: 'gemini-3.5-transcribe' },
    { apiVersion: 'v1alpha', model: 'gemini-3.5-transcribe' },
    { apiVersion: 'v1beta', model: 'gemini-4-hydrogen' },
    { apiVersion: 'v1beta', model: 'gemini-3.1-flash-lite' },
  ];

  return generateWithFallbackAndRetry(attempts, async (ai, model) => {
    const response = await ai.models.generateContent({
      model,
      contents: { parts: [audioPart, promptPart] },
    });
    return response.text;
  });
}

function handleGeminiRouteError(res: express.Response, err: unknown, fallbackMsg: string) {
  const message = err instanceof Error ? err.message : fallbackMsg;
  console.error('Gemini API error:', err);
  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
    res.status(403).json({
      error: 'Gemini API key error. Please check your GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }
  if (message.includes('RESOURCE_EXHAUSTED')) {
    res.status(429).json({
      error: 'Gemini API rate limit reached. Please wait a moment and try again.',
    });
    return;
  }
  if (isTransientOverloadError(err)) {
    res.status(503).json({
      error: 'Voice AI is temporarily busy due to high demand. Please tap Finish/Try Again in a few seconds.',
    });
    return;
  }
  res.status(500).json({ error: message });
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/transcribe', async (req, res) => {
  try {
    const body = req.body as {
      audioBase64?: string;
      mimeType?: string;
    };

    const audioBase64 = typeof body?.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    if (!audioBase64) {
      res.status(400).json({ error: 'Please record audio before transcribing.' });
      return;
    }

    const transcript = await transcribeAudioWithGemini(audioBase64, body.mimeType);
    if (!transcript) {
      res.status(422).json({
        error: 'No speech was detected in the recording. Try speaking closer to the microphone.',
      });
      return;
    }

    res.json({ transcript });
  } catch (err) {
    handleGeminiRouteError(res, err, 'Failed to transcribe audio.');
  }
});

app.post('/api/rambler/summarize', async (req, res) => {
  try {
    const body = req.body as {
      audioBase64?: string;
      mimeType?: string;
      transcript?: string;
      tone?: string;
    };

    const audioBase64 = typeof body?.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    let transcript = typeof body?.transcript === 'string' ? body.transcript.trim() : '';
    const tone = typeof body?.tone === 'string' && body.tone ? body.tone : 'clear and concise';

    if (!audioBase64 && !transcript) {
      res.status(400).json({ error: 'Please provide recorded audio or a spoken transcript to summarize.' });
      return;
    }

    if (audioBase64) {
      const transcribedText = await transcribeAudioWithGemini(audioBase64, body.mimeType);
      if (transcribedText) {
        transcript = transcribedText;
      }
    }

    if (!transcript) {
      res.status(422).json({
        error: 'No speech was detected in the recording. Try speaking closer to the microphone or entering text directly.',
      });
      return;
    }

    const rawJson = await generateWithFallbackAndRetry(
      [
        { apiVersion: 'v1beta', model: 'gemini-4-hydrogen' },
        { apiVersion: 'v1beta', model: 'gemini-3.1-flash-lite' },
      ],
      async (ai, model) => {
        const summarizeResponse = await ai.models.generateContent({
          model,
          contents: `Transform the following rambled spoken note into concise, actionable, ready-to-send text.\n\nDesired tone: ${tone}\n\nSpoken transcript:\n"""\n${transcript}\n"""`,
          config: {
            systemInstruction:
              'You are NotesX Rambler Mode, an expert editor that turns unstructured, rambled voice thoughts into clean, structured, ready-to-send communication. Remove filler words, keep every concrete detail, date, name, and commitment intact, and produce crisp actionable output.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: {
                  type: Type.STRING,
                  description: 'Short, descriptive 3 to 6 word title for the note.',
                },
                readyToSend: {
                  type: Type.STRING,
                  description:
                    'Polished, concise, ready-to-send text suitable for copying directly into a message, email, or clean note.',
                },
                actionItems: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: '2 to 4 concrete next steps or key takeaways extracted from the ramble.',
                },
                tags: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: '1 to 3 single-word lowercase category tags without # symbol.',
                },
              },
              required: ['title', 'readyToSend', 'actionItems', 'tags'],
            },
          },
        });
        return summarizeResponse.text ?? '{}';
      }
    );

    const parsed = JSON.parse(rawJson || '{}') as {
      title?: string;
      readyToSend?: string;
      actionItems?: string[];
      tags?: string[];
    };

    res.json({
      transcript,
      title: parsed.title || 'Voice Summary',
      readyToSend: parsed.readyToSend || transcript,
      actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems : [],
      tags: Array.isArray(parsed.tags) ? parsed.tags.slice(0, 3) : ['voice'],
    });
  } catch (err) {
    handleGeminiRouteError(res, err, 'Failed to summarize voice note.');
  }
});

type LiveSession = Awaited<ReturnType<GoogleGenAI['live']['connect']>>;

function attachLiveTranscriptionServer(httpServer: http.Server) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws/live-transcribe' });

  wss.on('connection', (clientWs: WebSocket) => {
    let closedByClient = false;
    let sessionEnded = false;
    let activeSession: LiveSession | null = null;

    const sendSafe = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const connectLiveSession = async (): Promise<LiveSession | null> => {
      const apiVersions = ['v1beta', 'v1alpha'];
      let lastError: unknown;

      for (const apiVersion of apiVersions) {
        if (closedByClient) return null;
        try {
          const ai = getGeminiClient(apiVersion);
          const session = await ai.live.connect({
            model: 'gemini-3.5-transcribe-live',
            config: {
              responseModalities: [Modality.TEXT],
              inputAudioTranscription: {
                languageCodes: [],
              },
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                const interimText = (
                  content as
                    | (typeof content & { interimInputTranscription?: { text?: string } })
                    | undefined
                )?.interimInputTranscription?.text;

                if (interimText) {
                  sendSafe({ interimTranscript: interimText });
                }
                if (content?.inputTranscription?.text) {
                  sendSafe({ transcript: content.inputTranscription.text });
                }
              },
              onerror: (err: unknown) => {
                sessionEnded = true;
                activeSession = null;
                console.warn('Gemini Live stream error:', err);
                sendSafe({ fallback: true, error: 'Live caption stream interrupted.' });
              },
              onclose: () => {
                sessionEnded = true;
                activeSession = null;
                if (!closedByClient) {
                  sendSafe({ status: 'closed' });
                }
              },
            },
          });

          if (closedByClient) {
            session.close();
            return null;
          }

          activeSession = session;
          sendSafe({ ready: true });
          return session;
        } catch (err) {
          lastError = err;
        }
      }

      sessionEnded = true;
      console.warn('Could not open Gemini Live transcription session:', lastError);
      sendSafe({ fallback: true, error: 'Live neural captions unavailable; switched to local voice captions.' });
      return null;
    };

    const sessionPromise = connectLiveSession();

    clientWs.on('message', (rawData) => {
      if (closedByClient || sessionEnded) return;
      let audioBase64 = '';
      try {
        const parsed = JSON.parse(rawData.toString()) as { audio?: string };
        if (typeof parsed.audio === 'string' && parsed.audio.length > 0) {
          audioBase64 = parsed.audio;
        }
      } catch {
        return;
      }

      if (!audioBase64) return;

      void sessionPromise.then((session) => {
        if (!session || closedByClient || sessionEnded) return;
        try {
          session.sendRealtimeInput({
            audio: { data: audioBase64, mimeType: 'audio/pcm;rate=16000' },
          });
        } catch (err) {
          sessionEnded = true;
          console.warn('Failed forwarding PCM chunk to Live API:', err);
        }
      });
    });

    clientWs.on('close', () => {
      closedByClient = true;
      sessionEnded = true;
      if (activeSession) {
        try {
          activeSession.close();
        } catch {
          // Ignore close cleanup errors
        }
        activeSession = null;
      }
      void sessionPromise.then((session) => {
        if (session) {
          try {
            session.close();
          } catch {
            // Ignore close cleanup errors
          }
        }
      });
    });
  });
}

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const httpServer = http.createServer(app);
  attachLiveTranscriptionServer(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`NotesX server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
