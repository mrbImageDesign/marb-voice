/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * MARB Voice — Server
 * Express + Vite middleware + Gemini Native Audio (TTS) + Gemini text generation
 *
 * Reconstruido 3 may 2026 tras pérdida del archivo original en historial git.
 */

import 'dotenv/config';
import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

if (!GEMINI_API_KEY) {
  console.error('❌ GEMINI_API_KEY no está definida en .env');
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

const app = express();
app.use(express.json({ limit: '10mb' }));

// ----------------------------------------------------------------------
// Helper: build instructional prefix for Gemini Native Audio
// ----------------------------------------------------------------------
function buildSpeakInstruction(opts: {
  text: string;
  accent: string;
  style: string;
  speed: number;
  pitch: number;
  emotion: number;
}): string {
  const speedDesc =
    opts.speed < 0.9 ? 'slowly and deliberately' :
    opts.speed > 1.1 ? 'with energetic faster pace' :
    'at natural pace';

  const pitchDesc =
    opts.pitch < -1 ? 'with a deep grave voice' :
    opts.pitch > 1 ? 'with a brighter higher voice' :
    'with natural pitch';

  const emotionDesc =
    opts.emotion < 0.3 ? 'in a calm restrained tone' :
    opts.emotion > 0.7 ? 'with strong emotional energy' :
    'with measured natural emotion';

  return `Read the following text in ${opts.accent} accent, with a ${opts.style.toLowerCase()} delivery, ${speedDesc}, ${pitchDesc}, ${emotionDesc}. Text: ${opts.text}`;
}

// ----------------------------------------------------------------------
// Helper: build dialog instruction for two-voice mode
// ----------------------------------------------------------------------
function buildDialogInstruction(opts: {
  text: string;
  accent: string;
  style: string;
}): string {
  return `Read the following dialogue in ${opts.accent} accent, with a ${opts.style.toLowerCase()} delivery. Each speaker uses their assigned voice. Text: ${opts.text}`;
}

// ----------------------------------------------------------------------
// Endpoint: POST /generate
// Genera audio TTS con Gemini Native Audio
// ----------------------------------------------------------------------
app.post('/generate', async (req: Request, res: Response) => {
  try {
    const {
      text,
      voice,
      voice2,
      accent = 'Colombiano neutro',
      style = 'Natural',
      speed = 1.0,
      pitch = 0,
      emotion = 0.5,
      dialogMode = false,
    } = req.body as {
      text: string;
      voice: string;
      voice2?: string;
      accent?: string;
      style?: string;
      speed?: number;
      pitch?: number;
      emotion?: number;
      dialogMode?: boolean;
    };

    if (!text || !text.trim()) {
      return res.status(400).json({ error: 'Texto vacío' });
    }

    // Map UI voice id to Gemini prebuilt voice name
    const voiceMap: Record<string, string> = {
      'hombre-1': 'Fenrir',
      'hombre-2': 'Charon',
      'hombre-3': 'Puck',
      'hombre-4': 'Orus',
      'hombre-5': 'Achird',
      'mujer-1': 'Kore',
      'mujer-2': 'Zephyr',
      'mujer-3': 'Leda',
      'mujer-4': 'Aoede',
      'mujer-5': 'Sulafat',
    };

    const voiceName = voiceMap[voice] || 'Kore';
    const voiceName2 = voice2 ? (voiceMap[voice2] || 'Fenrir') : undefined;

    // Build prompt with instruction prefix
    const promptText = dialogMode
      ? buildDialogInstruction({ text, accent, style })
      : buildSpeakInstruction({ text, accent, style, speed, pitch, emotion });

    // Call Gemini Native Audio TTS
    const speechConfig: any = dialogMode && voiceName2
      ? {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: [
              { speaker: 'Speaker1', voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
              { speaker: 'Speaker2', voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceName2 } } },
            ],
          },
        }
      : {
          voiceConfig: { prebuiltVoiceConfig: { voiceName } },
        };

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-preview-tts',
      contents: [{ parts: [{ text: promptText }] }],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig,
      } as any,
    });

    // Extract audio data (PCM base64) from response
    const audioPart = response.candidates?.[0]?.content?.parts?.find(
      (p: any) => p.inlineData?.mimeType?.startsWith('audio/')
    );

    if (!audioPart || !(audioPart as any).inlineData?.data) {
      console.error('Respuesta Gemini sin audio:', JSON.stringify(response, null, 2).substring(0, 500));
      return res.status(500).json({ error: 'No se generó audio. Verifica el modelo TTS y la cuota.' });
    }

    const audioBase64 = (audioPart as any).inlineData.data;
    return res.json({ audio: audioBase64 });

  } catch (err: any) {
    console.error('Error en /generate:', err);
    return res.status(500).json({
      error: err?.message || 'Error desconocido al generar audio',
    });
  }
});

// ----------------------------------------------------------------------
// Endpoint: POST /api/generate-script
// Genera guion publicitario con Gemini text
// ----------------------------------------------------------------------
app.post('/api/generate-script', async (req: Request, res: Response) => {
  try {
    const {
      product = '',
      audience = '',
      duration = '30s',
      style = 'Persuasivo ventas',
      description = '',
      mode = 'mono',
    } = req.body as {
      product?: string;
      audience?: string;
      duration?: string;
      style?: string;
      description?: string;
      mode?: 'mono' | 'dialog';
    };

    if (!product && !description) {
      return res.status(400).json({ error: 'Necesitas producto o descripción' });
    }

    const prompt = mode === 'dialog'
      ? `Escribe un guion publicitario en formato DIÁLOGO entre dos personas (Speaker1 y Speaker2) para un anuncio de aproximadamente ${duration}.
Producto: ${product}
${audience ? `Público objetivo: ${audience}` : ''}
Estilo: ${style}
${description ? `Detalles adicionales: ${description}` : ''}

Genera SOLO el guion, sin introducciones ni cierres adicionales. Formato:
Speaker1: [texto]
Speaker2: [texto]
Speaker1: [texto]
...

Que sea natural, conversacional, persuasivo y termine con un CTA claro.`
      : `Escribe un guion publicitario en formato MONÓLOGO para un anuncio de aproximadamente ${duration}.
Producto: ${product}
${audience ? `Público objetivo: ${audience}` : ''}
Estilo: ${style}
${description ? `Detalles adicionales: ${description}` : ''}

Genera SOLO el guion, sin introducciones ni cierres adicionales, sin acotaciones, solo el texto que se va a leer. Que tenga un hook potente al inicio, desarrollo claro, y cierre con CTA. Usa pausas naturales con puntuación.`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [{ parts: [{ text: prompt }] }],
    });

    const script = response.text?.trim() || '';

    if (!script) {
      return res.status(500).json({ error: 'No se generó guion' });
    }

    return res.json({ script });

  } catch (err: any) {
    console.error('Error en /api/generate-script:', err);
    return res.status(500).json({
      error: err?.message || 'Error desconocido al generar guion',
    });
  }
});

// ----------------------------------------------------------------------
// Vite middleware (sirve frontend en development)
// ----------------------------------------------------------------------
const vite = await createViteServer({
  root: __dirname,
  server: { middlewareMode: true },
  appType: 'spa',
});

app.use(vite.middlewares);

// ----------------------------------------------------------------------
// Start server
// ----------------------------------------------------------------------
app.listen(PORT, () => {
  console.log(`✅ MARB Voice corriendo en http://localhost:${PORT}`);
  console.log(`   Endpoints disponibles:`);
  console.log(`   - POST /generate            → TTS Gemini Native Audio`);
  console.log(`   - POST /api/generate-script → Guion publicitario Gemini`);
});
