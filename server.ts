import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();
dotenv.config({ path: '.env.local' });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GEMINI_MODEL = 'gemini-4-hydrogen';
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

let aiClient: GoogleGenAI | null = null;
let aiClientKey: string | undefined;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'PLACEHOLDER_API_KEY') {
    return null;
  }
  if (!aiClient || aiClientKey !== apiKey) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    aiClientKey = apiKey;
  }
  return aiClient;
}

function getErrorStatus(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null) {
    const errObj = error as { status?: unknown; code?: unknown };
    if (typeof errObj.status === 'number') return errObj.status;
    if (typeof errObj.code === 'number') return errObj.code;
  }
  return undefined;
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const status = getErrorStatus(error);
      const isRetryable = status === 429 || status === 500 || status === 503 || status === undefined;
      if (!isRetryable || attempt === maxRetries) {
        throw error;
      }
      const delayMs = 400 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function formatGeminiError(error: unknown, fallbackMessage: string): { status: number; message: string } {
  const status = getErrorStatus(error);
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');

  if (status === 400 || status === 403 || rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('PERMISSION_DENIED')) {
    return {
      status: status ?? 403,
      message: 'Erro de autenticação com o serviço de IA. Verifique a chave de API em Settings > Secrets.',
    };
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Limite de requisições da IA atingido. Tente novamente em instantes.',
    };
  }
  if (status === 503 || rawMessage.includes('UNAVAILABLE')) {
    return {
      status: 503,
      message: 'Serviço de IA temporariamente sobrecarregado. Tente novamente em instantes.',
    };
  }
  return {
    status: status && status >= 400 && status < 600 ? status : 502,
    message: fallbackMessage,
  };
}

interface ReportEventInput {
  type?: unknown;
  time?: unknown;
  message?: unknown;
  location?: unknown;
}

interface ReportSensorInput {
  name?: unknown;
  location?: unknown;
  status?: unknown;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.post('/api/gemini/analyze-snapshot', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(500).json({ error: 'Erro: Chave de API não configurada.' });
      return;
    }

    const { imageBase64, mimeType } = (req.body ?? {}) as {
      imageBase64?: unknown;
      mimeType?: unknown;
    };

    if (typeof imageBase64 !== 'string' || imageBase64.trim().length === 0) {
      res.status(400).json({ error: 'Imagem inválida para análise.' });
      return;
    }

    const resolvedMimeType =
      typeof mimeType === 'string' && ALLOWED_IMAGE_MIME_TYPES.has(mimeType)
        ? mimeType
        : 'image/jpeg';

    try {
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: resolvedMimeType,
                  data: imageBase64,
                },
              },
              {
                text: "Você é um sistema de segurança AI avançado chamado Sentinel. Analise esta imagem de uma câmera de segurança. Identifique se há pessoas, comportamentos suspeitos, ou riscos de segurança (fogo, portas abertas, etc.). Responda em Português de forma direta e técnica. Se estiver seguro, diga 'Ambiente Seguro'.",
              },
            ],
          },
        })
      );

      res.json({ text: response.text || 'Não foi possível analisar a imagem.' });
    } catch (error) {
      console.error('Error analyzing image:', error);
      const formatted = formatGeminiError(error, 'Erro ao conectar com o serviço de IA.');
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/gemini/daily-report', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(500).json({ error: 'Erro: Chave de API não configurada.' });
      return;
    }

    const { events, sensors } = (req.body ?? {}) as {
      events?: unknown;
      sensors?: unknown;
    };

    if (!Array.isArray(events) || !Array.isArray(sensors)) {
      res.status(400).json({ error: 'Dados de eventos ou sensores inválidos.' });
      return;
    }

    const eventSummary = (events as ReportEventInput[])
      .slice(0, 100)
      .map((e) => {
        const type = String(e?.type ?? 'info').toUpperCase();
        const time = String(e?.time ?? '');
        const message = String(e?.message ?? '');
        const location = String(e?.location ?? '');
        return `[${type}] ${time}: ${message} em ${location}`;
      })
      .join('\n');

    const sensorSummary = (sensors as ReportSensorInput[])
      .slice(0, 100)
      .map((s) => {
        const name = String(s?.name ?? '');
        const location = String(s?.location ?? '');
        const status = String(s?.status ?? '');
        return `${name} (${location}): ${status}`;
      })
      .join('\n');

    const prompt = `
    Atue como o Sentinel AI, um gerente de segurança residencial.
    
    Analise os seguintes dados do sistema:
    
    EVENTOS RECENTES:
    ${eventSummary || 'Nenhum evento registrado.'}
    
    STATUS DOS SENSORES:
    ${sensorSummary}
    
    Gere um relatório executivo curto (máximo 150 palavras) em Português resumindo o estado de segurança da casa, destacando anomalias e sugerindo ações se necessário.
  `;

    try {
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: prompt,
        })
      );

      res.json({ text: response.text || 'Relatório indisponível.' });
    } catch (error) {
      console.error('Error generating report:', error);
      const formatted = formatGeminiError(error, 'Erro ao gerar relatório de IA.');
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint não encontrado.' });
  });

  const PORT = Number(process.env.PORT) || 3000;
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sentinel AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
