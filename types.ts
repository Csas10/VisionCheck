export type DataOrigin = 'real' | 'demonstracao';

export type VisualSourceType = 'webcam' | 'imagem_enviada' | 'video_amostrado';

export type AnalysisStatus = 'concluida' | 'inconclusiva' | 'indisponivel' | 'falhou';

export type UncertaintyLevel =
  | 'baixa_incerteza_visual'
  | 'moderada'
  | 'alta_incerteza'
  | 'nao_determinavel';

export type SignalCategory =
  | 'presenca_humana'
  | 'abertura_aparente'
  | 'possivel_fumaca_ou_fogo'
  | 'obstrucao_ou_baixa_visibilidade'
  | 'alteracao_visual'
  | 'outro';

export interface VisualSignal {
  categoria: SignalCategory;
  titulo: string;
  observacao: string;
  evidenciaVisivel: string;
  requerConferencia: boolean;
}

export interface SampledFrameMeta {
  index: number;
  timestampSec: number;
  label: string;
}

export interface VisualAnalysisRecord {
  id: string;
  origem: VisualSourceType;
  origemLabel: string;
  modo: DataOrigin;
  localizacao: string;
  horarioCaptura: string | null;
  horarioProcessamento: string;
  estado: AnalysisStatus;
  modeloUtilizado: string | null;
  descricaoObjetiva: string;
  sinaisObservados: VisualSignal[];
  evidenciasELimitacoes: string[];
  grauIncerteza: UncertaintyLevel;
  explicacaoIncerteza: string;
  sugestaoAcao: string;
  verificacaoHumanaNecessaria: true;
  metodoAnalise: string;
  quadrosAmostrados?: SampledFrameMeta[];
  resolucaoObservada?: string;
  erroDetalhe?: string;
}

export type IncidentOrigin =
  | 'analise_visual'
  | 'sensor_demonstrativo'
  | 'registro_manual';

export type IncidentSeverity = 'baixa' | 'media' | 'alta';

export type IncidentStatus = 'aberta' | 'em_analise' | 'resolvida' | 'descartada';

export interface IncidentNote {
  id: string;
  horario: string;
  texto: string;
}

export interface IncidentTimelineEntry {
  id: string;
  horario: string;
  acao: string;
  detalhe: string;
}

export interface Incident {
  id: string;
  titulo: string;
  descricao: string;
  origem: IncidentOrigin;
  modo: DataOrigin;
  local: string;
  horarioCriacao: string;
  horarioAtualizacao: string;
  severidade: IncidentSeverity;
  criterioSeveridade: string;
  estado: IncidentStatus;
  observacoes: IncidentNote[];
  analiseId?: string;
  assinaturaDeduplicacao?: string;
  linhaDoTempo: IncidentTimelineEntry[];
}

export type SensorIntegrationState = 'demonstrativo' | 'nao_configurado' | 'indisponivel';

export type SensorStatus =
  | 'normal_demo'
  | 'alerta_demo'
  | 'inativo_demo'
  | 'nao_configurado'
  | 'indisponivel';

export interface Sensor {
  id: string;
  name: string;
  type: 'door' | 'window' | 'motion' | 'temperature' | 'smoke';
  integrationState: SensorIntegrationState;
  status: SensorStatus;
  value?: string;
  lastUpdate: string | null;
  staleAfterMinutes: number;
  location: string;
  integrationNote: string;
}

export interface CameraSource {
  id: string;
  name: string;
  location: string;
  kind: 'webcam_local' | 'demonstracao_nao_conectada';
  protocoloPrevisto?: string;
  observacao: string;
}

export type WebcamState =
  | 'inativa'
  | 'iniciando'
  | 'disponivel'
  | 'permissao_negada'
  | 'indisponivel'
  | 'contexto_inseguro';

export interface WebcamRuntimeStatus {
  state: WebcamState;
  resolution: string | null;
  deviceLabel: string | null;
  errorMessage: string | null;
  lastActiveAt: string | null;
}

export interface OperationalReport {
  id: string;
  geradoEm: string;
  modoGeracao: 'ia_com_dados_reais' | 'deterministico';
  modeloUtilizado: string | null;
  periodoInicio: string;
  periodoFim: string;
  fontesUtilizadas: string[];
  resumoExecutivo: string;
  contagensReais: {
    totalAnalises: number;
    analisesConcluidas: number;
    analisesInconclusivasOuFalhas: number;
    ocorrenciasAbertas: number;
    ocorrenciasEmAnalise: number;
    ocorrenciasResolvidas: number;
    ocorrenciasDescartadas: number;
  };
  dadosDemonstrativosSeparados: {
    sensoresDemonstrativos: number;
    sensoresEmAlertaDemo: number;
    sensoresSemIntegracao: number;
    camerasDemonstrativas: number;
    aviso: string;
  };
  falhasConhecidas: string[];
  limitacoes: string[];
  pendenciasRevisaoHumana: string[];
  erroIa?: string;
}

export interface SystemHealth {
  status: 'ok';
  timestamp: string;
  geminiConfigurado: boolean;
  modeloConfigurado: string;
  autenticacaoAtiva: boolean;
  persistenciaServidor: 'memoria_temporaria';
  limites: {
    maxImageBytes: number;
    maxVideoFrameBytes: number;
    maxVideoFrames: number;
    maxRequestsPerMinute: number;
    maxConcurrentAnalyses: number;
  };
  usoSessaoServidor: {
    analisesExecutadas: number;
    relatoriosIaExecutados: number;
    requisicoesNaJanelaAtual: number;
    analisesEmAndamento: number;
    ultimaFalha: { horario: string; mensagem: string } | null;
  };
}

export type ViewState =
  | 'dashboard'
  | 'cameras'
  | 'incidents'
  | 'sensors'
  | 'reports'
  | 'settings';