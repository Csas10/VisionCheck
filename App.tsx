import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { DashboardOverview } from './components/DashboardOverview';
import { CameraGrid } from './components/CameraGrid';
import { IncidentManager } from './components/IncidentManager';
import { SensorDashboard } from './components/SensorDashboard';
import { ReportsView } from './components/ReportsView';
import { SystemSettingsView } from './components/SystemSettingsView';
import { fetchSystemHealth } from './services/geminiService';
import type {
  CameraSource,
  Incident,
  IncidentSeverity,
  IncidentStatus,
  OperationalReport,
  Sensor,
  SystemHealth,
  ViewState,
  VisualAnalysisRecord,
  WebcamRuntimeStatus,
} from './types';

const STORAGE_KEYS = {
  analyses: 'sentinel_ai_analyses_v2',
  incidents: 'sentinel_ai_incidents_v2',
  report: 'sentinel_ai_latest_report_v2',
};

const INITIAL_CAMERAS: CameraSource[] = [
  {
    id: 'CAM-LOCAL',
    name: 'Webcam do dispositivo',
    location: 'Ponto local autorizado',
    kind: 'webcam_local',
    observacao: 'Fonte real acessada via getUserMedia mediante permissão explícita do usuário.',
  },
  {
    id: 'CAM-DEMO-02',
    name: 'Área externa — Fundos',
    location: 'Quintal',
    kind: 'demonstracao_nao_conectada',
    protocoloPrevisto: 'RTSP / ONVIF (gateway pendente)',
    observacao: 'Ponto demonstrativo sem câmera física conectada. Não há transmissão ou gravação ativa.',
  },
  {
    id: 'CAM-DEMO-03',
    name: 'Acesso — Garagem',
    location: 'Garagem',
    kind: 'demonstracao_nao_conectada',
    protocoloPrevisto: 'RTSP / WebRTC (gateway pendente)',
    observacao: 'Ponto demonstrativo sem integração real. Requer media proxy no servidor para câmeras IP.',
  },
  {
    id: 'CAM-DEMO-04',
    name: 'Ambiente interno — Sala',
    location: 'Sala de estar',
    kind: 'demonstracao_nao_conectada',
    protocoloPrevisto: 'RTSP / HLS (gateway pendente)',
    observacao: 'Ponto demonstrativo ilustrativo. Nenhuma credencial ou endereço privado está configurado.',
  },
];

function createInitialSensors(): Sensor[] {
  const now = Date.now();
  return [
    {
      id: 'sim-porta-entrada',
      name: 'Sensor de Porta Principal',
      type: 'door',
      integrationState: 'demonstrativo',
      status: 'normal_demo',
      lastUpdate: new Date(now - 2 * 60 * 1000).toISOString(),
      staleAfterMinutes: 15,
      location: 'Entrada',
      integrationNote: 'Estado simulado em memória para demonstração de interface. Não reflete hardware físico.',
    },
    {
      id: 'sim-movimento-jardim',
      name: 'Sensor de Movimento',
      type: 'motion',
      integrationState: 'demonstrativo',
      status: 'alerta_demo',
      lastUpdate: new Date(now - 25 * 60 * 1000).toISOString(),
      staleAfterMinutes: 15,
      location: 'Jardim',
      integrationNote: 'Leitura simulada com horário propositalmente antigo (>15 min) para demonstrar detecção de dado desatualizado.',
    },
    {
      id: 'sim-termostato-corredor',
      name: 'Termostato Ambiente',
      type: 'temperature',
      integrationState: 'demonstrativo',
      status: 'normal_demo',
      value: '24°C',
      lastUpdate: new Date(now - 4 * 60 * 1000).toISOString(),
      staleAfterMinutes: 30,
      location: 'Corredor',
      integrationNote: 'Temperatura demonstrativa fixa. Nenhuma telemetria real conectada.',
    },
    {
      id: 'hw-fumaca-cozinha',
      name: 'Detector de Fumaça',
      type: 'smoke',
      integrationState: 'nao_configurado',
      status: 'nao_configurado',
      lastUpdate: null,
      staleAfterMinutes: 10,
      location: 'Cozinha',
      integrationNote: 'Fonte física não configurada. O Sentinel AI não substitui detectores de incêndio certificados.',
    },
    {
      id: 'hw-janela-sala',
      name: 'Contato Magnético — Janela',
      type: 'window',
      integrationState: 'indisponivel',
      status: 'indisponivel',
      lastUpdate: null,
      staleAfterMinutes: 15,
      location: 'Sala de estar',
      integrationNote: 'Sem gateway MQTT/Zigbee conectado neste ambiente.',
    },
  ];
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const VIEW_TITLES: Record<ViewState, string> = {
  dashboard: 'Visão Geral',
  cameras: 'Câmeras e Análise Visual',
  incidents: 'Ocorrências Operacionais',
  sensors: 'Sensores do Ambiente',
  reports: 'Relatórios',
  settings: 'Privacidade e Sistema',
};

const App: React.FC = () => {
  const [currentView, setCurrentView] = useState<ViewState>('dashboard');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [sessionStartedAt] = useState<string>(() => new Date().toISOString());

  const [analyses, setAnalyses] = useState<VisualAnalysisRecord[]>(() =>
    readLocalJson<VisualAnalysisRecord[]>(STORAGE_KEYS.analyses, [])
  );
  const [incidents, setIncidents] = useState<Incident[]>(() =>
    readLocalJson<Incident[]>(STORAGE_KEYS.incidents, [])
  );
  const [latestReport, setLatestReport] = useState<OperationalReport | null>(() =>
    readLocalJson<OperationalReport | null>(STORAGE_KEYS.report, null)
  );
  const [sensors, setSensors] = useState<Sensor[]>(() => createInitialSensors());

  const [webcamStatus, setWebcamStatus] = useState<WebcamRuntimeStatus>({
    state: 'inativa',
    resolution: null,
    deviceLabel: null,
    errorMessage: null,
    lastActiveAt: null,
  });

  const [systemHealth, setSystemHealth] = useState<SystemHealth | null>(null);
  const [healthLoading, setHealthLoading] = useState<boolean>(true);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  const refreshHealth = useCallback(async () => {
    setHealthLoading(true);
    const health = await fetchSystemHealth();
    setSystemHealth(health);
    setHealthLoading(false);
  }, []);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.analyses, JSON.stringify(analyses.slice(0, 50)));
    } catch {
      // Storage indisponível (ex.: aba privada restrita)
    }
  }, [analyses]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.incidents, JSON.stringify(incidents.slice(0, 100)));
    } catch {
      // Storage indisponível
    }
  }, [incidents]);

  useEffect(() => {
    try {
      if (latestReport) {
        window.localStorage.setItem(STORAGE_KEYS.report, JSON.stringify(latestReport));
      } else {
        window.localStorage.removeItem(STORAGE_KEYS.report);
      }
    } catch {
      // Storage indisponível
    }
  }, [latestReport]);

  const handleNewAnalysis = useCallback(
    (record: VisualAnalysisRecord) => {
      setAnalyses((prev) => [record, ...prev].slice(0, 50));
      void refreshHealth();
    },
    [refreshHealth]
  );

  const handleCreateIncidentFromAnalysis = useCallback(
    (analysis: VisualAnalysisRecord) => {
      const existing = incidents.find((inc) => inc.analiseId === analysis.id);
      if (existing) {
        setDuplicateWarning(
          `A análise ${analysis.id} já está vinculada à ocorrência ${existing.id}. Evitada duplicação.`
        );
        setCurrentView('incidents');
        return;
      }

      const now = new Date().toISOString();
      const hasCriticalSignal = analysis.sinaisObservados.some(
        (s) => s.categoria === 'possivel_fumaca_ou_fogo'
      );
      const hasAttentionSignal = analysis.sinaisObservados.some((s) => s.requerConferencia);

      const severidade: IncidentSeverity = hasCriticalSignal
        ? 'alta'
        : hasAttentionSignal
          ? 'media'
          : 'baixa';

      const criterioSeveridade = hasCriticalSignal
        ? 'Sinal visual de possível fumaça ou foco de calor identificado na análise (requer verificação imediata).'
        : hasAttentionSignal
          ? 'Um ou mais sinais visuais marcados para conferência humana.'
          : 'Registro preventivo iniciado pelo operador a partir de análise visual sem sinal crítico destacado.';

      const primarySignalTitle = analysis.sinaisObservados[0]?.titulo;
      const titulo = primarySignalTitle
        ? `Conferência visual: ${primarySignalTitle}`
        : `Conferência de análise (${analysis.origemLabel})`;

      const newIncident: Incident = {
        id: `ocr_${Date.now().toString(36).slice(-6)}`,
        titulo: titulo.slice(0, 120),
        descricao: analysis.descricaoObjetiva,
        origem: 'analise_visual',
        modo: 'real',
        local: analysis.localizacao,
        horarioCriacao: now,
        horarioAtualizacao: now,
        severidade,
        criterioSeveridade,
        estado: 'aberta',
        observacoes: [],
        analiseId: analysis.id,
        assinaturaDeduplicacao: `analysis:${analysis.id}`,
        linhaDoTempo: [
          {
            id: `tl_${Date.now()}`,
            horario: now,
            acao: 'Ocorrência criada',
            detalhe: `Convertida manualmente pelo operador a partir da análise ${analysis.id}.`,
          },
        ],
      };

      setIncidents((prev) => [newIncident, ...prev]);
      setDuplicateWarning(null);
      setCurrentView('incidents');
    },
    [incidents]
  );

  const handleCreateManualIncident = useCallback(
    (input: {
      titulo: string;
      descricao: string;
      local: string;
      severidade: IncidentSeverity;
      criterioSeveridade: string;
    }): { created: boolean; message?: string } => {
      const normalizedSignature = `manual:${input.titulo.trim().toLowerCase()}|${input.local
        .trim()
        .toLowerCase()}`;
      const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;

      const duplicate = incidents.find(
        (inc) =>
          inc.assinaturaDeduplicacao === normalizedSignature &&
          (inc.estado === 'aberta' || inc.estado === 'em_analise') &&
          new Date(inc.horarioCriacao).getTime() >= fiveMinutesAgo
      );

      if (duplicate) {
        return {
          created: false,
          message: `Já existe uma ocorrência aberta com o mesmo título e local criada nos últimos 5 minutos (${duplicate.id}). Atualize o registro existente para evitar duplicação.`,
        };
      }

      const now = new Date().toISOString();
      const newIncident: Incident = {
        id: `ocr_${Date.now().toString(36).slice(-6)}`,
        titulo: input.titulo,
        descricao: input.descricao,
        origem: 'registro_manual',
        modo: 'real',
        local: input.local,
        horarioCriacao: now,
        horarioAtualizacao: now,
        severidade: input.severidade,
        criterioSeveridade: input.criterioSeveridade,
        estado: 'aberta',
        observacoes: [],
        assinaturaDeduplicacao: normalizedSignature,
        linhaDoTempo: [
          {
            id: `tl_${Date.now()}`,
            horario: now,
            acao: 'Ocorrência registrada',
            detalhe: 'Criada manualmente pelo operador.',
          },
        ],
      };

      setIncidents((prev) => [newIncident, ...prev]);
      return { created: true };
    },
    [incidents]
  );

  const handleUpdateIncidentStatus = useCallback(
    (incidentId: string, nextStatus: IncidentStatus) => {
      const now = new Date().toISOString();
      setIncidents((prev) =>
        prev.map((inc) => {
          if (inc.id !== incidentId || inc.estado === nextStatus) return inc;
          return {
            ...inc,
            estado: nextStatus,
            horarioAtualizacao: now,
            linhaDoTempo: [
              ...inc.linhaDoTempo,
              {
                id: `tl_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                horario: now,
                acao: 'Estado atualizado',
                detalhe: `Alterado de "${inc.estado.replace('_', ' ')}" para "${nextStatus.replace('_', ' ')}".`,
              },
            ],
          };
        })
      );
    },
    []
  );

  const handleAddIncidentNote = useCallback((incidentId: string, text: string) => {
    const now = new Date().toISOString();
    setIncidents((prev) =>
      prev.map((inc) => {
        if (inc.id !== incidentId) return inc;
        return {
          ...inc,
          horarioAtualizacao: now,
          observacoes: [
            ...inc.observacoes,
            {
              id: `obs_${Date.now()}`,
              horario: now,
              texto: text,
            },
          ],
          linhaDoTempo: [
            ...inc.linhaDoTempo,
            {
              id: `tl_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              horario: now,
              acao: 'Observação registrada',
              detalhe: text.slice(0, 140),
            },
          ],
        };
      })
    );
  }, []);

  const handleSimulateDemoSensor = useCallback((id: string) => {
    setSensors((prev) =>
      prev.map((sensor) => {
        if (sensor.id !== id || sensor.integrationState !== 'demonstrativo') return sensor;
        const nextStatus =
          sensor.status === 'normal_demo'
            ? 'alerta_demo'
            : sensor.status === 'alerta_demo'
              ? 'inativo_demo'
              : 'normal_demo';
        return {
          ...sensor,
          status: nextStatus,
          lastUpdate: new Date().toISOString(),
        };
      })
    );
  }, []);

  const openIncidentsCount = useMemo(
    () =>
      incidents.filter(
        (inc) => inc.modo === 'real' && (inc.estado === 'aberta' || inc.estado === 'em_analise')
      ).length,
    [incidents]
  );

  const knownFailures = useMemo(() => {
    const list: string[] = [];
    if (systemHealth && !systemHealth.geminiConfigurado) {
      list.push('Chave GEMINI_API_KEY ausente no servidor.');
    }
    if (webcamStatus.errorMessage) {
      list.push(`Webcam: ${webcamStatus.errorMessage}`);
    }
    if (systemHealth?.usoSessaoServidor.ultimaFalha) {
      list.push(`Servidor IA: ${systemHealth.usoSessaoServidor.ultimaFalha.mensagem}`);
    }
    return list;
  }, [systemHealth, webcamStatus.errorMessage]);

  const activeSources = useMemo(() => {
    const sources: string[] = [];
    if (webcamStatus.state === 'disponivel') {
      sources.push(`Webcam local (${webcamStatus.resolution ?? 'resolução detectada'})`);
    }
    if (analyses.some((a) => a.origem === 'imagem_enviada')) {
      sources.push('Imagens locais enviadas pelo operador');
    }
    if (analyses.some((a) => a.origem === 'video_amostrado')) {
      sources.push('Vídeos curtos (quadros amostrados)');
    }
    if (incidents.some((i) => i.origem === 'registro_manual')) {
      sources.push('Registros manuais do operador');
    }
    return sources;
  }, [webcamStatus.state, webcamStatus.resolution, analyses, incidents]);

  return (
    <div className="min-h-screen bg-[#0b1120] text-slate-100 flex">
      <Sidebar
        currentView={currentView}
        onChangeView={setCurrentView}
        isMobileOpen={isMobileMenuOpen}
        closeMobile={() => setIsMobileMenuOpen(false)}
        openIncidentsCount={openIncidentsCount}
      />

      <div className="flex-1 flex flex-col md:ml-64 min-w-0">
        <header className="h-14 bg-[#0b1120]/90 backdrop-blur-md border-b border-slate-800/90 sticky top-0 z-30 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              className="md:hidden p-1.5 text-slate-400 hover:text-slate-100"
              aria-label="Abrir menu de navegação"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">Sentinel AI</span>
              <span className="text-slate-700 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-semibold text-slate-100 truncate">
                {VIEW_TITLES[currentView]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setCurrentView(currentView === 'cameras' ? 'incidents' : 'cameras')}
              className="px-3.5 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors whitespace-nowrap"
            >
              {currentView === 'cameras' ? 'Ver ocorrências' : 'Analisar mídia'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {currentView === 'dashboard' && (
            <DashboardOverview
              cameras={INITIAL_CAMERAS}
              webcamStatus={webcamStatus}
              analyses={analyses}
              incidents={incidents}
              sensors={sensors}
              systemHealth={systemHealth}
              healthLoading={healthLoading}
              onNavigate={setCurrentView}
            />
          )}

          {currentView === 'cameras' && (
            <CameraGrid
              cameras={INITIAL_CAMERAS}
              analyses={analyses}
              incidents={incidents}
              webcamStatus={webcamStatus}
              onWebcamStatusChange={setWebcamStatus}
              onNewAnalysis={handleNewAnalysis}
              onCreateIncidentFromAnalysis={handleCreateIncidentFromAnalysis}
              onNavigateToIncidents={() => setCurrentView('incidents')}
            />
          )}

          {currentView === 'incidents' && (
            <IncidentManager
              incidents={incidents}
              analyses={analyses}
              duplicateWarning={duplicateWarning}
              onDismissDuplicateWarning={() => setDuplicateWarning(null)}
              onCreateManualIncident={handleCreateManualIncident}
              onUpdateStatus={handleUpdateIncidentStatus}
              onAddNote={handleAddIncidentNote}
            />
          )}

          {currentView === 'sensors' && (
            <SensorDashboard
              sensors={sensors}
              onSimulateDemoSensor={handleSimulateDemoSensor}
            />
          )}

          {currentView === 'reports' && (
            <ReportsView
              analyses={analyses}
              incidents={incidents}
              sensors={sensors}
              demoCamerasCount={
                INITIAL_CAMERAS.filter((c) => c.kind === 'demonstracao_nao_conectada').length
              }
              knownFailures={knownFailures}
              activeSources={activeSources}
              sessionStartedAt={sessionStartedAt}
              latestReport={latestReport}
              onReportGenerated={(report) => {
                setLatestReport(report);
                void refreshHealth();
              }}
            />
          )}

          {currentView === 'settings' && (
            <SystemSettingsView
              systemHealth={systemHealth}
              healthLoading={healthLoading}
              onRefreshHealth={() => void refreshHealth()}
              analysesCount={analyses.length}
              incidentsCount={incidents.length}
              analyses={analyses}
              incidents={incidents}
              onClearAnalyses={() => setAnalyses([])}
              onClearIncidents={() => setIncidents([])}
              onResetAllLocalData={() => {
                setAnalyses([]);
                setIncidents([]);
                setLatestReport(null);
                setSensors(createInitialSensors());
              }}
            />
          )}
        </main>
      </div>
    </div>
  );
};

export default App;