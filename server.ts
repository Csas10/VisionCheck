import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import type {
  AnalysisStatus,
  OperationalReport,
  SampledFrameMeta,
  SignalCategory,
  UncertaintyLevel,
  VisualAnalysisRecord,
  VisualSignal,
} from './types.ts';

dotenv.config();
dotenv.config({ path: '.env.local' });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GEMINI_MODEL = 'gemini-4-hydrogen';
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_VIDEO_FRAME_BYTES = 2 * 1024 * 1024; // 2 MB por quadro
const MAX_VIDEO_FRAMES = 4;
const MAX_VIDEO_DURATION_SEC = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_MINUTE = 12;
const MAX_CONCURRENT_ANALYSES = 2;

const ALLOWED_SIGNAL_CATEGORIES = new Set<SignalCategory>([
  'presenca_humana',
  'abertura_aparente',
  'possivel_fumaca_ou_fogo',
  'obstrucao_ou_baixa_visibilidade',
  'alteracao_visual',
  'outro',
]);

const ALLOWED_UNCERTAINTY_LEVELS = new Set<UncertaintyLevel>([
  'baixa_incerteza_visual',
  'moderada',
  'alta_incerteza',
  'nao_determinavel',
]);

const CATEGORICAL_SAFETY_PATTERNS = [
  /\bambiente\s+seguro\b/i,
  /\blocal\s+seguro\b/i,
  /\b100%\s*seguro\b/i,
  /\btotalmente\s+seguro\b/i,
  /\bgarantidamente\s+seguro\b/i,
  /\bsem\s+nenhum\s+risco\b/i,
];

let aiClient: GoogleGenAI | null = null;
let aiClientKey: string | undefined;

// Contadores temporários em memória no processo do servidor (não constituem persistência durável)
const rateLimitBuckets = new Map<string, number[]>();
let activeAnalysesCount = 0;
let totalAnalysesExecuted = 0;
let totalAiReportsExecuted = 0;
let lastServerFailure: { horario: string; mensagem: string } | null = null;

function isGeminiConfigured(): boolean {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return Boolean(apiKey && apiKey !== 'PLACEHOLDER_API_KEY');
}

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

function recordServerFailure(mensagem: string): void {
  lastServerFailure = {
    horario: new Date().toISOString(),
    mensagem,
  };
}

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'local';
}

function checkRateLimit(clientKey: string): { allowed: boolean; count: number; retryAfterSec: number } {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const timestamps = (rateLimitBuckets.get(clientKey) ?? []).filter((ts) => ts > windowStart);

  if (timestamps.length >= MAX_REQUESTS_PER_MINUTE) {
    const oldest = timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    rateLimitBuckets.set(clientKey, timestamps);
    return { allowed: false, count: timestamps.length, retryAfterSec };
  }

  timestamps.push(now);
  rateLimitBuckets.set(clientKey, timestamps);
  return { allowed: true, count: timestamps.length, retryAfterSec: 0 };
}

function countWindowRequests(): number {
  const windowStart = Date.now() - RATE_LIMIT_WINDOW_MS;
  let total = 0;
  for (const [key, timestamps] of rateLimitBuckets.entries()) {
    const active = timestamps.filter((ts) => ts > windowStart);
    if (active.length === 0) {
      rateLimitBuckets.delete(key);
    } else {
      rateLimitBuckets.set(key, active);
      total += active.length;
    }
  }
  return total;
}

function getErrorStatus(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null) {
    const errObj = error as { status?: unknown; code?: unknown };
    if (typeof errObj.status === 'number') return errObj.status;
    if (typeof errObj.code === 'number') return errObj.code;
  }
  return undefined;
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const status = getErrorStatus(error);
      const isRetryable = status === 500 || status === 503;
      if (!isRetryable || attempt === maxRetries) {
        throw error;
      }
      const delayMs = 500 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function formatGeminiError(error: unknown, fallbackMessage: string): { status: number; message: string; analysisStatus: AnalysisStatus } {
  const status = getErrorStatus(error);
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');

  if (status === 400 || status === 403 || rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('PERMISSION_DENIED')) {
    return {
      status: status ?? 403,
      message: 'Falha de autenticação com o provedor de IA. Verifique a chave configurada em Settings > Secrets.',
      analysisStatus: 'indisponivel',
    };
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Limite de requisições da IA atingido no provedor externo. Aguarde antes de tentar novamente.',
      analysisStatus: 'indisponivel',
    };
  }
  if (status === 503 || rawMessage.includes('UNAVAILABLE')) {
    return {
      status: 503,
      message: 'Serviço de IA temporariamente indisponível ou sobrecarregado. Tente novamente em instantes.',
      analysisStatus: 'indisponivel',
    };
  }
  if (status === 404 || rawMessage.includes('NOT_FOUND')) {
    return {
      status: 502,
      message: `O modelo configurado (${GEMINI_MODEL}) não respondeu como disponível no provedor.`,
      analysisStatus: 'indisponivel',
    };
  }
  return {
    status: status && status >= 400 && status < 600 ? status : 502,
    message: fallbackMessage,
    analysisStatus: 'falhou',
  };
}

function sanitizeText(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen);
}

function estimateBase64Bytes(base64: string): number {
  const clean = base64.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length === 0) {
    return -1;
  }
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.floor((clean.length * 3) / 4) - padding;
}

function containsCategoricalSafetyClaim(text: string): boolean {
  return CATEGORICAL_SAFETY_PATTERNS.some((pattern) => pattern.test(text));
}

const visualAnalysisResponseSchema = {
  type: Type.OBJECT,
  properties: {
    descricaoObjetiva: {
      type: Type.STRING,
      description: 'Descrição estritamente factual e objetiva apenas do que está visível na imagem, em português do Brasil.',
    },
    sinaisObservados: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          categoria: {
            type: Type.STRING,
            description: 'Uma das categorias: presenca_humana, abertura_aparente, possivel_fumaca_ou_fogo, obstrucao_ou_baixa_visibilidade, alteracao_visual, outro.',
          },
          titulo: {
            type: Type.STRING,
            description: 'Título curto usando linguagem cautelosa (ex.: Possível presença humana, Porta aparentemente aberta).',
          },
          observacao: {
            type: Type.STRING,
            description: 'Explicação cautelosa do sinal como hipótese visual, sem inferir intenção ou identidade.',
          },
          evidenciaVisivel: {
            type: Type.STRING,
            description: 'Elemento concreto na imagem que sustenta a hipótese.',
          },
          requerConferencia: {
            type: Type.BOOLEAN,
            description: 'Indica se o sinal merece conferência humana.',
          },
        },
        required: ['categoria', 'titulo', 'observacao', 'evidenciaVisivel', 'requerConferencia'],
      },
    },
    evidenciasELimitacoes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Limitações da captura (ex.: ângulo restrito, baixa iluminação, desfoque, quadro isolado sem contexto temporal).',
    },
    grauIncerteza: {
      type: Type.STRING,
      description: 'Um dos valores: baixa_incerteza_visual, moderada, alta_incerteza, nao_determinavel.',
    },
    explicacaoIncerteza: {
      type: Type.STRING,
      description: 'Explicação em linguagem natural do motivo do grau de incerteza, sem inventar percentuais numéricos.',
    },
    sugestaoAcao: {
      type: Type.STRING,
      description: 'Sugestão prática de conferência humana para o operador.',
    },
  },
  required: [
    'descricaoObjetiva',
    'sinaisObservados',
    'evidenciasELimitacoes',
    'grauIncerteza',
    'explicacaoIncerteza',
    'sugestaoAcao',
  ],
};

function buildVisualPrompt(isVideoSampled: boolean, frameLabels: string[]): string {
  const modeGuidance = isVideoSampled
    ? `Você recebeu ${frameLabels.length} quadros isolados amostrados de um vídeo curto nos instantes: ${frameLabels.join(', ')}. Descreva apenas o que é visível nesses quadros e eventuais diferenças aparentes entre eles. Deixe explícito nas limitações que eventos ocorridos entre os quadros não podem ser observados.`
    : 'Você recebeu uma única imagem estática capturada ou enviada manualmente. Descreva apenas o que é visível neste quadro isolado.';

  return [
    'Você é o módulo de apoio à observação visual do Sentinel AI.',
    modeGuidance,
    'Regras obrigatórias:',
    '1. Responda exclusivamente em português do Brasil, seguindo o schema JSON solicitado.',
    '2. Diferencie claramente fatos visíveis de hipóteses. Use termos como "possível", "aparente" e "requer verificação".',
    '3. NUNCA conclua que o ambiente está "seguro", "ambiente seguro", "totalmente seguro" ou "sem risco". Uma imagem limitada não prova segurança do ambiente.',
    '4. NUNCA deduza intenção criminosa, comportamento suspeito, identidade, idade, gênero, histórico ou estado emocional de pessoas.',
    '5. NUNCA invente percentuais ou pontuações numéricas de confiança. Use apenas o grau qualitativo do schema.',
    '6. Inclua limitações concretas da imagem (enquadramento, iluminação, foco, oclusões, ausência de áudio ou continuidade temporal).',
    '7. Se a imagem estiver escura, obstruída ou ilegível, registre o sinal de obstrucao_ou_baixa_visibilidade e classifique a incerteza como alta_incerteza ou nao_determinavel.',
    '8. Sempre oriente conferência humana proporcional à evidência disponível.',
  ].join('\n');
}

function buildValidatedAnalysisRecord(params: {
  rawText: string | undefined;
  origem: VisualAnalysisRecord['origem'];
  origemLabel: string;
  localizacao: string;
  horarioCaptura: string | null;
  metodoAnalise: string;
  resolucaoObservada?: string;
  quadrosAmostrados?: SampledFrameMeta[];
}): VisualAnalysisRecord {
  const id = `anl_${crypto.randomUUID().slice(0, 8)}`;
  const horarioProcessamento = new Date().toISOString();

  const makeInconclusive = (motivo: string): VisualAnalysisRecord => ({
    id,
    origem: params.origem,
    origemLabel: params.origemLabel,
    modo: 'real',
    localizacao: params.localizacao,
    horarioCaptura: params.horarioCaptura,
    horarioProcessamento,
    estado: 'inconclusiva',
    modeloUtilizado: GEMINI_MODEL,
    descricaoObjetiva: 'A resposta do serviço de IA veio incompleta ou fora do formato validado pelo servidor.',
    sinaisObservados: [],
    evidenciasELimitacoes: [
      motivo,
      'Nenhuma informação ausente foi preenchida automaticamente pelo servidor.',
    ],
    grauIncerteza: 'nao_determinavel',
    explicacaoIncerteza: 'Não foi possível validar estruturalmente o retorno do modelo.',
    sugestaoAcao: 'Faça conferência visual direta da imagem e, se necessário, execute uma nova tentativa de análise.',
    verificacaoHumanaNecessaria: true,
    metodoAnalise: params.metodoAnalise,
    resolucaoObservada: params.resolucaoObservada,
    quadrosAmostrados: params.quadrosAmostrados,
    erroDetalhe: motivo,
  });

  if (!params.rawText || params.rawText.trim().length === 0) {
    return makeInconclusive('Resposta vazia retornada pelo modelo.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(params.rawText);
  } catch {
    return makeInconclusive('Retorno do modelo não pôde ser interpretado como JSON válido.');
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return makeInconclusive('Estrutura raiz da resposta do modelo inválida.');
  }

  const obj = parsed as Record<string, unknown>;
  const descricaoObjetiva = sanitizeText(obj.descricaoObjetiva, 1200);
  const explicacaoIncerteza = sanitizeText(obj.explicacaoIncerteza, 600);
  const sugestaoAcao = sanitizeText(obj.sugestaoAcao, 600);
  const grauIncertezaRaw = typeof obj.grauIncerteza === 'string' ? obj.grauIncerteza.trim() : '';

  if (
    !descricaoObjetiva ||
    !explicacaoIncerteza ||
    !sugestaoAcao ||
    !ALLOWED_UNCERTAINTY_LEVELS.has(grauIncertezaRaw as UncertaintyLevel) ||
    !Array.isArray(obj.sinaisObservados) ||
    !Array.isArray(obj.evidenciasELimitacoes)
  ) {
    return makeInconclusive('Campos obrigatórios ausentes ou com tipo inválido na resposta do modelo.');
  }

  if (
    containsCategoricalSafetyClaim(descricaoObjetiva) ||
    containsCategoricalSafetyClaim(sugestaoAcao)
  ) {
    return makeInconclusive(
      'Resposta rejeitada pela política de validação por conter afirmação categórica de segurança não sustentada por imagem isolada.'
    );
  }

  const sinaisObservados: VisualSignal[] = [];
  for (const item of obj.sinaisObservados.slice(0, 12)) {
    if (typeof item !== 'object' || item === null) {
      return makeInconclusive('Item inválido na lista de sinais observados.');
    }
    const sig = item as Record<string, unknown>;
    const categoria = typeof sig.categoria === 'string' ? sig.categoria.trim() : '';
    const titulo = sanitizeText(sig.titulo, 160);
    const observacao = sanitizeText(sig.observacao, 500);
    const evidenciaVisivel = sanitizeText(sig.evidenciaVisivel, 400);
    const requerConferencia = typeof sig.requerConferencia === 'boolean' ? sig.requerConferencia : null;

    if (
      !ALLOWED_SIGNAL_CATEGORIES.has(categoria as SignalCategory) ||
      !titulo ||
      !observacao ||
      !evidenciaVisivel ||
      requerConferencia === null
    ) {
      return makeInconclusive('Sinal visual retornado com campos incompletos ou categoria inválida.');
    }

    sinaisObservados.push({
      categoria: categoria as SignalCategory,
      titulo,
      observacao,
      evidenciaVisivel,
      requerConferencia,
    });
  }

  const evidenciasELimitacoes = obj.evidenciasELimitacoes
    .map((entry) => sanitizeText(entry, 350))
    .filter((entry) => entry.length > 0)
    .slice(0, 10);

  if (evidenciasELimitacoes.length === 0) {
    evidenciasELimitacoes.push(
      'Análise baseada apenas no enquadramento visível; áreas fora do campo de visão não podem ser avaliadas.'
    );
  }

  return {
    id,
    origem: params.origem,
    origemLabel: params.origemLabel,
    modo: 'real',
    localizacao: params.localizacao,
    horarioCaptura: params.horarioCaptura,
    horarioProcessamento,
    estado: 'concluida',
    modeloUtilizado: GEMINI_MODEL,
    descricaoObjetiva,
    sinaisObservados,
    evidenciasELimitacoes,
    grauIncerteza: grauIncertezaRaw as UncertaintyLevel,
    explicacaoIncerteza,
    sugestaoAcao,
    verificacaoHumanaNecessaria: true,
    metodoAnalise: params.metodoAnalise,
    resolucaoObservada: params.resolucaoObservada,
    quadrosAmostrados: params.quadrosAmostrados,
  };
}

interface ReportAnalysisSummaryInput {
  id?: unknown;
  origemLabel?: unknown;
  horarioProcessamento?: unknown;
  estado?: unknown;
  localizacao?: unknown;
  descricaoObjetiva?: unknown;
  sinaisCount?: unknown;
}

interface ReportIncidentSummaryInput {
  id?: unknown;
  titulo?: unknown;
  origem?: unknown;
  modo?: unknown;
  local?: unknown;
  severidade?: unknown;
  estado?: unknown;
  horarioCriacao?: unknown;
}

interface ReportDemoSummaryInput {
  sensoresDemonstrativos?: unknown;
  sensoresEmAlertaDemo?: unknown;
  sensoresSemIntegracao?: unknown;
  camerasDemonstrativas?: unknown;
}

function buildDeterministicSummary(params: {
  contagens: OperationalReport['contagensReais'];
  demo: OperationalReport['dadosDemonstrativosSeparados'];
  falhas: string[];
  pendencias: string[];
}): string {
  const { contagens, demo, falhas, pendencias } = params;
  const parts: string[] = [];

  parts.push(
    `Foram registradas ${contagens.totalAnalises} análise(s) visual(is) nesta sessão (${contagens.analisesConcluidas} concluída(s) e ${contagens.analisesInconclusivasOuFalhas} inconclusiva(s)/com falha).`
  );
  parts.push(
    `Quanto às ocorrências operacionais reais: ${contagens.ocorrenciasAbertas} aberta(s), ${contagens.ocorrenciasEmAnalise} em análise, ${contagens.ocorrenciasResolvidas} resolvida(s) e ${contagens.ocorrenciasDescartadas} descartada(s).`
  );

  if (pendencias.length > 0) {
    parts.push(`Pendências que exigem conferência humana: ${pendencias.slice(0, 3).join('; ')}.`);
  } else {
    parts.push('Não há ocorrências abertas ou em análise registradas no momento, mantendo-se necessária a observação direta do ambiente.');
  }

  if (falhas.length > 0) {
    parts.push(`Indisponibilidades ou falhas conhecidas: ${falhas.slice(0, 3).join('; ')}.`);
  }

  parts.push(
    `Dados demonstrativos (separados dos registros reais): ${demo.sensoresDemonstrativos} sensor(es) simulado(s) (${demo.sensoresEmAlertaDemo} em alerta simulado), ${demo.sensoresSemIntegracao} ponto(s) sem integração real e ${demo.camerasDemonstrativas} câmera(s) demonstrativa(s) não conectada(s).`
  );

  return parts.join(' ');
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      geminiConfigurado: isGeminiConfigured(),
      modeloConfigurado: GEMINI_MODEL,
      autenticacaoAtiva: false,
      persistenciaServidor: 'memoria_temporaria',
      limites: {
        maxImageBytes: MAX_IMAGE_BYTES,
        maxVideoFrameBytes: MAX_VIDEO_FRAME_BYTES,
        maxVideoFrames: MAX_VIDEO_FRAMES,
        maxRequestsPerMinute: MAX_REQUESTS_PER_MINUTE,
        maxConcurrentAnalyses: MAX_CONCURRENT_ANALYSES,
      },
      usoSessaoServidor: {
        analisesExecutadas: totalAnalysesExecuted,
        relatoriosIaExecutados: totalAiReportsExecuted,
        requisicoesNaJanelaAtual: countWindowRequests(),
        analisesEmAndamento: activeAnalysesCount,
        ultimaFalha: lastServerFailure,
      },
    });
  });

  app.post('/api/gemini/analyze-image', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : '';
    const origemRaw = typeof body.origem === 'string' ? body.origem.trim() : 'imagem_enviada';
    const origem: VisualAnalysisRecord['origem'] = origemRaw === 'webcam' ? 'webcam' : 'imagem_enviada';
    const localizacao = sanitizeText(body.localizacao, 100, 'Ambiente monitorado');
    const nomeArquivo = sanitizeText(body.nomeArquivo, 120);
    const horarioCaptura =
      typeof body.horarioCaptura === 'string' && !Number.isNaN(Date.parse(body.horarioCaptura))
        ? body.horarioCaptura
        : null;
    const resolucaoObservada = sanitizeText(body.resolucaoObservada, 40) || undefined;

    if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
      res.status(400).json({
        error: 'Formato de imagem não suportado. Utilize JPEG, PNG ou WebP.',
      });
      return;
    }

    const estimatedBytes = estimateBase64Bytes(imageBase64);
    if (estimatedBytes <= 0) {
      res.status(400).json({ error: 'Conteúdo de imagem inválido ou vazio.' });
      return;
    }
    if (estimatedBytes > MAX_IMAGE_BYTES) {
      res.status(413).json({
        error: 'A imagem excede o limite máximo permitido de 5 MB.',
      });
      return;
    }

    const rateCheck = checkRateLimit(getClientKey(req));
    if (!rateCheck.allowed) {
      res.setHeader('Retry-After', String(rateCheck.retryAfterSec));
      res.status(429).json({
        error: `Limite de frequência atingido (${MAX_REQUESTS_PER_MINUTE} requisições/min). Aguarde ${rateCheck.retryAfterSec}s.`,
      });
      return;
    }

    if (activeAnalysesCount >= MAX_CONCURRENT_ANALYSES) {
      res.status(429).json({
        error: 'Já existem análises simultâneas em andamento no servidor. Aguarde a conclusão antes de enviar outra.',
      });
      return;
    }

    const ai = getGeminiClient();
    const origemLabel =
      origem === 'webcam'
        ? 'Webcam local (captura manual)'
        : nomeArquivo
          ? `Imagem enviada (${nomeArquivo})`
          : 'Imagem enviada';
    const metodoAnalise =
      origem === 'webcam'
        ? 'Análise manual de quadro único capturado da webcam local (sem monitoramento contínuo).'
        : 'Análise manual de imagem estática enviada pelo usuário.';

    if (!ai) {
      const msg = 'Chave GEMINI_API_KEY não configurada no servidor.';
      recordServerFailure(msg);
      res.status(503).json({
        error: msg,
        analysis: {
          id: `anl_${crypto.randomUUID().slice(0, 8)}`,
          origem,
          origemLabel,
          modo: 'real',
          localizacao,
          horarioCaptura,
          horarioProcessamento: new Date().toISOString(),
          estado: 'indisponivel',
          modeloUtilizado: GEMINI_MODEL,
          descricaoObjetiva: 'Serviço de IA indisponível porque a chave de API não está configurada no servidor.',
          sinaisObservados: [],
          evidenciasELimitacoes: [msg],
          grauIncerteza: 'nao_determinavel',
          explicacaoIncerteza: 'Nenhuma inferência foi executada.',
          sugestaoAcao: 'Configure GEMINI_API_KEY em Settings > Secrets e tente novamente.',
          verificacaoHumanaNecessaria: true,
          metodoAnalise,
          resolucaoObservada,
          erroDetalhe: msg,
        } satisfies VisualAnalysisRecord,
      });
      return;
    }

    activeAnalysesCount += 1;
    try {
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: imageBase64,
                },
              },
              {
                text: buildVisualPrompt(false, []),
              },
            ],
          },
          config: {
            responseMimeType: 'application/json',
            responseSchema: visualAnalysisResponseSchema,
          },
        })
      );

      totalAnalysesExecuted += 1;
      const analysis = buildValidatedAnalysisRecord({
        rawText: response.text,
        origem,
        origemLabel,
        localizacao,
        horarioCaptura,
        metodoAnalise,
        resolucaoObservada,
      });

      res.json({ analysis });
    } catch (error) {
      const formatted = formatGeminiError(error, 'Falha ao processar a análise visual no servidor.');
      console.error('[Sentinel AI] Erro na análise de imagem (sem payload de imagem):', formatted.status);
      recordServerFailure(formatted.message);

      const failedRecord: VisualAnalysisRecord = {
        id: `anl_${crypto.randomUUID().slice(0, 8)}`,
        origem,
        origemLabel,
        modo: 'real',
        localizacao,
        horarioCaptura,
        horarioProcessamento: new Date().toISOString(),
        estado: formatted.analysisStatus,
        modeloUtilizado: GEMINI_MODEL,
        descricaoObjetiva: 'Não foi possível concluir a análise visual desta imagem.',
        sinaisObservados: [],
        evidenciasELimitacoes: [formatted.message],
        grauIncerteza: 'nao_determinavel',
        explicacaoIncerteza: 'A chamada ao provedor de IA não foi concluída.',
        sugestaoAcao: 'Realize conferência manual da imagem e tente novamente mais tarde.',
        verificacaoHumanaNecessaria: true,
        metodoAnalise,
        resolucaoObservada,
        erroDetalhe: formatted.message,
      };

      res.status(formatted.status).json({ error: formatted.message, analysis: failedRecord });
    } finally {
      activeAnalysesCount = Math.max(0, activeAnalysesCount - 1);
    }
  });

  app.post('/api/gemini/analyze-video-frames', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const framesRaw = body.frames;
    const duracaoSec = typeof body.duracaoSec === 'number' && Number.isFinite(body.duracaoSec) ? body.duracaoSec : 0;
    const nomeArquivo = sanitizeText(body.nomeArquivo, 120, 'vídeo enviado');
    const localizacao = sanitizeText(body.localizacao, 100, 'Ambiente monitorado');

    if (!Array.isArray(framesRaw) || framesRaw.length === 0 || framesRaw.length > MAX_VIDEO_FRAMES) {
      res.status(400).json({
        error: `Envie entre 1 e ${MAX_VIDEO_FRAMES} quadros amostrados para análise.`,
      });
      return;
    }

    if (duracaoSec <= 0 || duracaoSec > MAX_VIDEO_DURATION_SEC) {
      res.status(400).json({
        error: `A duração do vídeo deve estar entre 1s e ${MAX_VIDEO_DURATION_SEC}s.`,
      });
      return;
    }

    const validatedFrames: { imageBase64: string; mimeType: string; meta: SampledFrameMeta }[] = [];
    let totalBytes = 0;

    for (let i = 0; i < framesRaw.length; i++) {
      const item = framesRaw[i] as Record<string, unknown> | null;
      if (!item || typeof item !== 'object') {
        res.status(400).json({ error: 'Formato inválido na lista de quadros.' });
        return;
      }
      const imageBase64 = typeof item.imageBase64 === 'string' ? item.imageBase64.trim() : '';
      const mimeType = typeof item.mimeType === 'string' ? item.mimeType.trim() : 'image/jpeg';
      const timestampSec =
        typeof item.timestampSec === 'number' && Number.isFinite(item.timestampSec) && item.timestampSec >= 0
          ? Number(item.timestampSec.toFixed(1))
          : 0;

      if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
        res.status(400).json({ error: 'Formato de quadro inválido.' });
        return;
      }

      const bytes = estimateBase64Bytes(imageBase64);
      if (bytes <= 0 || bytes > MAX_VIDEO_FRAME_BYTES) {
        res.status(413).json({
          error: 'Um ou mais quadros amostrados excedem o limite de 2 MB ou estão inválidos.',
        });
        return;
      }
      totalBytes += bytes;
      validatedFrames.push({
        imageBase64,
        mimeType,
        meta: {
          index: i + 1,
          timestampSec,
          label: `${timestampSec.toFixed(1)}s`,
        },
      });
    }

    if (totalBytes > 6 * 1024 * 1024) {
      res.status(413).json({ error: 'O conjunto de quadros amostrados excede o limite de 6 MB.' });
      return;
    }

    const rateCheck = checkRateLimit(getClientKey(req));
    if (!rateCheck.allowed) {
      res.setHeader('Retry-After', String(rateCheck.retryAfterSec));
      res.status(429).json({
        error: `Limite de frequência atingido (${MAX_REQUESTS_PER_MINUTE} requisições/min). Aguarde ${rateCheck.retryAfterSec}s.`,
      });
      return;
    }

    if (activeAnalysesCount >= MAX_CONCURRENT_ANALYSES) {
      res.status(429).json({
        error: 'Já existem análises simultâneas em andamento no servidor. Aguarde antes de enviar outra.',
      });
      return;
    }

    const quadrosAmostrados = validatedFrames.map((f) => f.meta);
    const frameLabels = quadrosAmostrados.map((q) => `Quadro ${q.index} (${q.label})`);
    const origemLabel = `Vídeo enviado (${nomeArquivo} · ${quadrosAmostrados.length} quadros de ${duracaoSec.toFixed(1)}s)`;
    const metodoAnalise = `Amostragem de ${quadrosAmostrados.length} quadros isolados (${quadrosAmostrados.map((q) => q.label).join(', ')}). Não realiza processamento contínuo do vídeo; eventos entre os quadros podem não aparecer.`;

    const ai = getGeminiClient();
    if (!ai) {
      const msg = 'Chave GEMINI_API_KEY não configurada no servidor.';
      recordServerFailure(msg);
      res.status(503).json({ error: msg });
      return;
    }

    activeAnalysesCount += 1;
    try {
      const parts = [
        ...validatedFrames.flatMap((frame) => [
          { text: `Quadro amostrado ${frame.meta.index} no instante ${frame.meta.label}:` },
          {
            inlineData: {
              mimeType: frame.mimeType,
              data: frame.imageBase64,
            },
          },
        ]),
        { text: buildVisualPrompt(true, frameLabels) },
      ];

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: { parts },
          config: {
            responseMimeType: 'application/json',
            responseSchema: visualAnalysisResponseSchema,
          },
        })
      );

      totalAnalysesExecuted += 1;
      const analysis = buildValidatedAnalysisRecord({
        rawText: response.text,
        origem: 'video_amostrado',
        origemLabel,
        localizacao,
        horarioCaptura: null,
        metodoAnalise,
        quadrosAmostrados,
      });

      res.json({ analysis });
    } catch (error) {
      const formatted = formatGeminiError(error, 'Falha ao analisar os quadros amostrados do vídeo.');
      console.error('[Sentinel AI] Erro na análise de quadros de vídeo (sem mídia nos logs):', formatted.status);
      recordServerFailure(formatted.message);
      res.status(formatted.status).json({ error: formatted.message });
    } finally {
      activeAnalysesCount = Math.max(0, activeAnalysesCount - 1);
    }
  });

  app.post('/api/gemini/daily-report', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const preferAi = body.usarIa !== false;
    const analisesRaw = Array.isArray(body.analises) ? (body.analises as ReportAnalysisSummaryInput[]) : [];
    const ocorrenciasRaw = Array.isArray(body.ocorrencias) ? (body.ocorrencias as ReportIncidentSummaryInput[]) : [];
    const falhasRaw = Array.isArray(body.falhasConhecidas) ? body.falhasConhecidas : [];
    const fontesRaw = Array.isArray(body.fontesUtilizadas) ? body.fontesUtilizadas : [];
    const demoRaw = (typeof body.resumoDemonstrativo === 'object' && body.resumoDemonstrativo !== null
      ? body.resumoDemonstrativo
      : {}) as ReportDemoSummaryInput;

    const nowIso = new Date().toISOString();
    const periodoInicio =
      typeof body.periodoInicio === 'string' && !Number.isNaN(Date.parse(body.periodoInicio))
        ? body.periodoInicio
        : nowIso;
    const periodoFim =
      typeof body.periodoFim === 'string' && !Number.isNaN(Date.parse(body.periodoFim))
        ? body.periodoFim
        : nowIso;

    const analises = analisesRaw.slice(0, 100);
    const ocorrenciasReais = ocorrenciasRaw
      .slice(0, 100)
      .filter((o) => o?.modo !== 'demonstracao');

    const contagensReais = {
      totalAnalises: analises.length,
      analisesConcluidas: analises.filter((a) => a?.estado === 'concluida').length,
      analisesInconclusivasOuFalhas: analises.filter((a) => a?.estado !== 'concluida').length,
      ocorrenciasAbertas: ocorrenciasReais.filter((o) => o?.estado === 'aberta').length,
      ocorrenciasEmAnalise: ocorrenciasReais.filter((o) => o?.estado === 'em_analise').length,
      ocorrenciasResolvidas: ocorrenciasReais.filter((o) => o?.estado === 'resolvida').length,
      ocorrenciasDescartadas: ocorrenciasReais.filter((o) => o?.estado === 'descartada').length,
    };

    const dadosDemonstrativosSeparados = {
      sensoresDemonstrativos:
        typeof demoRaw.sensoresDemonstrativos === 'number' ? Math.max(0, Math.floor(demoRaw.sensoresDemonstrativos)) : 0,
      sensoresEmAlertaDemo:
        typeof demoRaw.sensoresEmAlertaDemo === 'number' ? Math.max(0, Math.floor(demoRaw.sensoresEmAlertaDemo)) : 0,
      sensoresSemIntegracao:
        typeof demoRaw.sensoresSemIntegracao === 'number' ? Math.max(0, Math.floor(demoRaw.sensoresSemIntegracao)) : 0,
      camerasDemonstrativas:
        typeof demoRaw.camerasDemonstrativas === 'number' ? Math.max(0, Math.floor(demoRaw.camerasDemonstrativas)) : 0,
      aviso: 'Sensores e câmeras demonstrativos não representam medições físicas do ambiente e foram excluídos das contagens reais.',
    };

    const falhasConhecidas = falhasRaw
      .map((f) => sanitizeText(f, 240))
      .filter((f) => f.length > 0)
      .slice(0, 20);

    const fontesUtilizadas = fontesRaw
      .map((f) => sanitizeText(f, 120))
      .filter((f) => f.length > 0)
      .slice(0, 15);

    const pendenciasRevisaoHumana = ocorrenciasReais
      .filter((o) => o?.estado === 'aberta' || o?.estado === 'em_analise')
      .map((o) => `${sanitizeText(o?.titulo, 100, 'Ocorrência sem título')} (${sanitizeText(o?.local, 60, 'local não informado')} · ${sanitizeText(o?.estado, 20)})`)
      .slice(0, 20);

    const limitacoes = [
      'As análises visuais cobrem apenas quadros capturados ou enviados manualmente; não há monitoramento contínuo de vídeo.',
      'Os registros permanecem armazenados apenas localmente no navegador desta sessão (sem banco de dados remoto configurado).',
      'Sinais visuais são hipóteses para conferência humana e não substituem sistemas certificados de alarme ou emergência.',
    ];

    const reportBase: Omit<OperationalReport, 'modoGeracao' | 'modeloUtilizado' | 'resumoExecutivo' | 'erroIa'> = {
      id: `rel_${crypto.randomUUID().slice(0, 8)}`,
      geradoEm: nowIso,
      periodoInicio,
      periodoFim,
      fontesUtilizadas: fontesUtilizadas.length > 0 ? fontesUtilizadas : ['Sessão operacional local (sem fontes externas integradas)'],
      contagensReais,
      dadosDemonstrativosSeparados,
      falhasConhecidas,
      limitacoes,
      pendenciasRevisaoHumana,
    };

    const deterministicSummary = buildDeterministicSummary({
      contagens: contagensReais,
      demo: dadosDemonstrativosSeparados,
      falhas: falhasConhecidas,
      pendencias: pendenciasRevisaoHumana,
    });

    if (!preferAi) {
      res.json({
        report: {
          ...reportBase,
          modoGeracao: 'deterministico',
          modeloUtilizado: null,
          resumoExecutivo: deterministicSummary,
        } satisfies OperationalReport,
      });
      return;
    }

    const rateCheck = checkRateLimit(getClientKey(req));
    if (!rateCheck.allowed) {
      res.json({
        report: {
          ...reportBase,
          modoGeracao: 'deterministico',
          modeloUtilizado: null,
          resumoExecutivo: deterministicSummary,
          erroIa: `Limite de frequência da IA atingido. Relatório gerado de forma determinística com os dados reais.`,
        } satisfies OperationalReport,
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      const msg = 'GEMINI_API_KEY não configurada no servidor. Relatório gerado em modo determinístico.';
      recordServerFailure(msg);
      res.json({
        report: {
          ...reportBase,
          modoGeracao: 'deterministico',
          modeloUtilizado: null,
          resumoExecutivo: deterministicSummary,
          erroIa: msg,
        } satisfies OperationalReport,
      });
      return;
    }

    const ocorrenciasLinhas = ocorrenciasReais
      .slice(0, 30)
      .map(
        (o) =>
          `- [${sanitizeText(o.estado, 20)} | sev:${sanitizeText(o.severidade, 10)}] ${sanitizeText(o.titulo, 120)} em ${sanitizeText(o.local, 80)} (origem: ${sanitizeText(o.origem, 30)})`
      )
      .join('\n');

    const analisesLinhas = analises
      .slice(0, 20)
      .map(
        (a) =>
          `- [${sanitizeText(a.estado, 20)}] ${sanitizeText(a.origemLabel, 100)} (${sanitizeText(a.localizacao, 60)}): ${sanitizeText(a.descricaoObjetiva, 180)}`
      )
      .join('\n');

    const prompt = [
      'Você é o redator de relatórios operacionais do Sentinel AI.',
      'Redija um resumo executivo objetivo (máximo 160 palavras) em português do Brasil baseado EXCLUSIVAMENTE nos dados fornecidos abaixo.',
      'Regras estritas:',
      '- NÃO invente eventos, sensores, câmeras ou horários que não estejam listados.',
      '- NÃO misture dados demonstrativos com registros reais.',
      '- NÃO afirme categoricamente que o ambiente está "seguro" ou "livre de riscos".',
      '- Destaque pendências de revisão humana e eventuais falhas/indisponibilidades conhecidas.',
      '',
      `PERÍODO: ${periodoInicio} até ${periodoFim}`,
      `CONTAGENS REAIS: ${JSON.stringify(contagensReais)}`,
      `OCORRÊNCIAS REAIS REGISTRADAS:\n${ocorrenciasLinhas || 'Nenhuma ocorrência real registrada.'}`,
      `ANÁLISES VISUAIS EXECUTADAS:\n${analisesLinhas || 'Nenhuma análise visual executada.'}`,
      `FALHAS CONHECIDAS:\n${falhasConhecidas.join('\n') || 'Nenhuma falha registrada.'}`,
      `DADOS DEMONSTRATIVOS (SEPARADOS): ${JSON.stringify(dadosDemonstrativosSeparados)}`,
    ].join('\n');

    try {
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: prompt,
        })
      );

      totalAiReportsExecuted += 1;
      const text = sanitizeText(response.text, 2000);
      if (!text || containsCategoricalSafetyClaim(text)) {
        res.json({
          report: {
            ...reportBase,
            modoGeracao: 'deterministico',
            modeloUtilizado: GEMINI_MODEL,
            resumoExecutivo: deterministicSummary,
            erroIa: 'O texto gerado pela IA não passou na validação de cautela operacional; aplicado resumo determinístico.',
          } satisfies OperationalReport,
        });
        return;
      }

      res.json({
        report: {
          ...reportBase,
          modoGeracao: 'ia_com_dados_reais',
          modeloUtilizado: GEMINI_MODEL,
          resumoExecutivo: text,
        } satisfies OperationalReport,
      });
    } catch (error) {
      const formatted = formatGeminiError(error, 'Falha ao gerar resumo via IA.');
      console.error('[Sentinel AI] Erro no relatório IA, usando fallback determinístico:', formatted.status);
      recordServerFailure(formatted.message);
      res.json({
        report: {
          ...reportBase,
          modoGeracao: 'deterministico',
          modeloUtilizado: null,
          resumoExecutivo: deterministicSummary,
          erroIa: `${formatted.message} Exibindo relatório determinístico baseado nos dados registrados.`,
        } satisfies OperationalReport,
      });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint de API não encontrado.' });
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
