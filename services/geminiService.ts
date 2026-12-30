import type {
  Incident,
  OperationalReport,
  Sensor,
  SystemHealth,
  VisualAnalysisRecord,
} from '../types';

export interface AnalyzeImageRequest {
  imageBase64: string;
  mimeType: string;
  origem: 'webcam' | 'imagem_enviada';
  localizacao: string;
  nomeArquivo?: string;
  horarioCaptura?: string | null;
  resolucaoObservada?: string;
  signal?: AbortSignal;
}

export interface AnalyzeImageResult {
  analysis: VisualAnalysisRecord | null;
  error: string | null;
}

export interface VideoFramePayload {
  imageBase64: string;
  mimeType: string;
  timestampSec: number;
}

export interface AnalyzeVideoFramesRequest {
  frames: VideoFramePayload[];
  duracaoSec: number;
  nomeArquivo: string;
  localizacao: string;
  signal?: AbortSignal;
}

export interface GenerateReportParams {
  analises: VisualAnalysisRecord[];
  ocorrencias: Incident[];
  sensores: Sensor[];
  camerasDemonstrativas: number;
  falhasConhecidas: string[];
  fontesUtilizadas: string[];
  periodoInicio: string;
  periodoFim: string;
  usarIa: boolean;
}

export async function fetchSystemHealth(): Promise<SystemHealth | null> {
  try {
    const response = await fetch('/api/health');
    if (!response.ok) return null;
    return (await response.json()) as SystemHealth;
  } catch {
    return null;
  }
}

export async function analyzeImage(params: AnalyzeImageRequest): Promise<AnalyzeImageResult> {
  try {
    const response = await fetch('/api/gemini/analyze-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: params.signal,
      body: JSON.stringify({
        imageBase64: params.imageBase64,
        mimeType: params.mimeType,
        origem: params.origem,
        localizacao: params.localizacao,
        nomeArquivo: params.nomeArquivo,
        horarioCaptura: params.horarioCaptura ?? null,
        resolucaoObservada: params.resolucaoObservada,
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      analysis?: VisualAnalysisRecord;
      error?: string;
    };

    if (!response.ok) {
      return {
        analysis: data.analysis ?? null,
        error: data.error || 'Falha ao comunicar com o servidor de análise.',
      };
    }

    return {
      analysis: data.analysis ?? null,
      error: data.analysis ? null : 'Resposta vazia recebida do servidor.',
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return { analysis: null, error: 'Análise cancelada pelo operador.' };
    }
    return {
      analysis: null,
      error: 'Não foi possível conectar ao servidor local de análise.',
    };
  }
}

export async function analyzeVideoFrames(
  params: AnalyzeVideoFramesRequest
): Promise<AnalyzeImageResult> {
  try {
    const response = await fetch('/api/gemini/analyze-video-frames', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: params.signal,
      body: JSON.stringify({
        frames: params.frames,
        duracaoSec: params.duracaoSec,
        nomeArquivo: params.nomeArquivo,
        localizacao: params.localizacao,
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      analysis?: VisualAnalysisRecord;
      error?: string;
    };

    if (!response.ok) {
      return {
        analysis: data.analysis ?? null,
        error: data.error || 'Falha ao analisar os quadros amostrados do vídeo.',
      };
    }

    return {
      analysis: data.analysis ?? null,
      error: data.analysis ? null : 'Resposta vazia recebida do servidor.',
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return { analysis: null, error: 'Análise de vídeo cancelada pelo operador.' };
    }
    return {
      analysis: null,
      error: 'Não foi possível conectar ao servidor local de análise.',
    };
  }
}

export async function generateOperationalReport(
  params: GenerateReportParams
): Promise<{ report: OperationalReport | null; error: string | null }> {
  try {
    const sensoresDemo = params.sensores.filter((s) => s.integrationState === 'demonstrativo');
    const sensoresSemIntegracao = params.sensores.filter(
      (s) => s.integrationState !== 'demonstrativo'
    );

    const response = await fetch('/api/gemini/daily-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        usarIa: params.usarIa,
        periodoInicio: params.periodoInicio,
        periodoFim: params.periodoFim,
        fontesUtilizadas: params.fontesUtilizadas,
        falhasConhecidas: params.falhasConhecidas,
        analises: params.analises.map((a) => ({
          id: a.id,
          origemLabel: a.origemLabel,
          horarioProcessamento: a.horarioProcessamento,
          estado: a.estado,
          localizacao: a.localizacao,
          descricaoObjetiva: a.descricaoObjetiva,
          sinaisCount: a.sinaisObservados.length,
        })),
        ocorrencias: params.ocorrencias.map((o) => ({
          id: o.id,
          titulo: o.titulo,
          origem: o.origem,
          modo: o.modo,
          local: o.local,
          severidade: o.severidade,
          estado: o.estado,
          horarioCriacao: o.horarioCriacao,
        })),
        resumoDemonstrativo: {
          sensoresDemonstrativos: sensoresDemo.length,
          sensoresEmAlertaDemo: sensoresDemo.filter((s) => s.status === 'alerta_demo').length,
          sensoresSemIntegracao: sensoresSemIntegracao.length,
          camerasDemonstrativas: params.camerasDemonstrativas,
        },
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      report?: OperationalReport;
      error?: string;
    };

    if (!response.ok || !data.report) {
      return {
        report: null,
        error: data.error || 'Não foi possível gerar o relatório operacional.',
      };
    }

    return { report: data.report, error: null };
  } catch {
    return {
      report: null,
      error: 'Falha de comunicação com o servidor ao gerar o relatório.',
    };
  }
}