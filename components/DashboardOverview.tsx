import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  ClipboardList,
  FileText,
  Radio,
  Server,
} from 'lucide-react';
import type {
  CameraSource,
  Incident,
  Sensor,
  SystemHealth,
  ViewState,
  VisualAnalysisRecord,
  WebcamRuntimeStatus,
} from '../types';

interface DashboardOverviewProps {
  cameras: CameraSource[];
  webcamStatus: WebcamRuntimeStatus;
  analyses: VisualAnalysisRecord[];
  incidents: Incident[];
  sensors: Sensor[];
  systemHealth: SystemHealth | null;
  healthLoading: boolean;
  onNavigate: (view: ViewState) => void;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Nenhum registro';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Nenhum registro';
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  cameras,
  webcamStatus,
  analyses,
  incidents,
  sensors,
  systemHealth,
  healthLoading,
  onNavigate,
}) => {
  const realIncidents = incidents.filter((i) => i.modo === 'real');
  const openIncidents = realIncidents.filter((i) => i.estado === 'aberta');
  const inReviewIncidents = realIncidents.filter((i) => i.estado === 'em_analise');
  const pendingIncidents = [...openIncidents, ...inReviewIncidents];

  const latestAnalysis = analyses[0] ?? null;
  const demoCamerasCount = cameras.filter((c) => c.kind === 'demonstracao_nao_conectada').length;
  const demoSensors = sensors.filter((s) => s.integrationState === 'demonstrativo');
  const unconfiguredSensors = sensors.filter((s) => s.integrationState !== 'demonstrativo');
  const staleSensors = sensors.filter((s) => {
    if (!s.lastUpdate) return true;
    return Date.now() - new Date(s.lastUpdate).getTime() > s.staleAfterMinutes * 60 * 1000;
  });

  const activeFailures: string[] = [];
  if (!healthLoading && !systemHealth) {
    activeFailures.push('Não foi possível consultar o status do servidor Express (/api/health).');
  } else if (systemHealth && !systemHealth.geminiConfigurado) {
    activeFailures.push('Chave GEMINI_API_KEY não configurada no servidor (análise por IA indisponível).');
  }
  if (
    webcamStatus.state === 'permissao_negada' ||
    webcamStatus.state === 'indisponivel' ||
    webcamStatus.state === 'contexto_inseguro'
  ) {
    activeFailures.push(webcamStatus.errorMessage || 'Webcam local indisponível.');
  }
  if (systemHealth?.usoSessaoServidor.ultimaFalha) {
    activeFailures.push(
      `Última falha registrada no servidor (${formatDateTime(systemHealth.usoSessaoServidor.ultimaFalha.horario)}): ${systemHealth.usoSessaoServidor.ultimaFalha.mensagem}`
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">
            Painel operacional do ambiente
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Indicadores calculados exclusivamente a partir do estado observado nesta sessão. O sistema apoia a conferência humana e não substitui centrais certificadas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('cameras')}
            className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            Abrir monitoramento visual
          </button>
          <button
            type="button"
            onClick={() => onNavigate('incidents')}
            className="px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <ClipboardList className="w-3.5 h-3.5" />
            Registrar ocorrência
          </button>
        </div>
      </div>

      {/* Faixa de atenção para falhas reais de câmera ou serviço */}
      {activeFailures.length > 0 && (
        <div className="bg-amber-950/30 border border-amber-800/60 rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            Falhas ou indisponibilidades detectadas
          </div>
          <ul className="space-y-1 text-xs text-amber-200/90 list-disc pl-5">
            {activeFailures.map((failure, idx) => (
              <li key={idx}>{failure}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Grade de 4 indicadores reais (sem contadores fixos) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-2">
          <p className="text-xs text-slate-400">Fontes visuais reais</p>
          <p className="text-lg font-semibold text-slate-100">
            {webcamStatus.state === 'disponivel' ? 'Webcam ativa' : 'Sob demanda'}
          </p>
          <p className="text-xs text-slate-400 leading-relaxed">
            {webcamStatus.state === 'disponivel'
              ? `Resolução real: ${webcamStatus.resolution ?? 'detectando'} · Upload de imagem e vídeo curto disponíveis.`
              : 'Webcam parada · Upload de imagem e vídeo curto disponíveis.'}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums pt-1">
            {demoCamerasCount} câmera(s) demonstrativa(s) não conectada(s)
          </p>
        </div>

        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-2">
          <p className="text-xs text-slate-400">Última análise visual</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-slate-100">
            {latestAnalysis ? formatDateTime(latestAnalysis.horarioProcessamento) : 'Nenhuma'}
          </p>
          <p className="text-xs text-slate-400 truncate">
            {latestAnalysis
              ? `${latestAnalysis.origemLabel} · ${latestAnalysis.estado}`
              : 'Execute uma captura ou envie imagem para iniciar.'}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums pt-1">
            Total na sessão: {analyses.length} análise(s)
          </p>
        </div>

        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-2">
          <p className="text-xs text-slate-400">Ocorrências pendentes (reais)</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-slate-100">
            {pendingIncidents.length}
          </p>
          <p className="text-xs text-slate-400 font-mono tabular-nums">
            {openIncidents.length} aberta(s) · {inReviewIncidents.length} em análise
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums pt-1">
            Total registradas: {realIncidents.length}
          </p>
        </div>

        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-2">
          <p className="text-xs text-slate-400">Serviço de IA e telemetria</p>
          <p className="text-lg font-semibold text-slate-100">
            {healthLoading
              ? 'Verificando...'
              : systemHealth?.geminiConfigurado
                ? 'Servidor pronto'
                : 'IA indisponível'}
          </p>
          <p className="text-xs text-slate-400 font-mono">
            {systemHealth ? `Modelo: ${systemHealth.modeloConfigurado}` : 'Sem resposta de /api/health'}
          </p>
          <p className="text-xs text-amber-400/90 font-mono tabular-nums pt-1">
            {demoSensors.length} sensor(es) simulado(s) · {staleSensors.length} sem leitura recente
          </p>
        </div>
      </div>

      {/* Colunas principais: Pendências operacionais + Últimas análises */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-slate-900/90 border border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Ocorrências que exigem acompanhamento
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Apenas ocorrências reais abertas ou em análise.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('incidents')}
              className="text-xs text-blue-400 hover:text-blue-300 font-medium flex items-center gap-1 whitespace-nowrap"
            >
              Ver todas
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {pendingIncidents.length === 0 ? (
            <div className="py-8 text-center border-t border-slate-800/80 space-y-1.5">
              <p className="text-xs font-medium text-slate-300">
                Nenhuma ocorrência aberta ou em análise
              </p>
              <p className="text-xs text-slate-500">
                Ocorrências criadas manualmente ou a partir de análises visuais aparecerão aqui.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-800 border-t border-slate-800">
              {pendingIncidents.slice(0, 5).map((inc) => (
                <div key={inc.id} className="py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">{inc.titulo}</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {inc.local} · Severidade {inc.severidade} · {inc.estado.replace('_', ' ')}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {formatDateTime(inc.horarioCriacao)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-slate-900/90 border border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Análises visuais recentes
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Histórico local das execuções manuais via servidor.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('cameras')}
              className="text-xs text-blue-400 hover:text-blue-300 font-medium flex items-center gap-1 whitespace-nowrap"
            >
              Nova análise
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {analyses.length === 0 ? (
            <div className="py-8 text-center border-t border-slate-800/80 space-y-1.5">
              <p className="text-xs font-medium text-slate-300">
                Nenhuma análise visual executada ainda
              </p>
              <p className="text-xs text-slate-500">
                Acesse &ldquo;Câmeras e Análise&rdquo; para autorizar a webcam ou enviar uma imagem local.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-800 border-t border-slate-800">
              {analyses.slice(0, 5).map((anl) => (
                <div key={anl.id} className="py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {anl.origemLabel}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5 truncate">
                      {anl.localizacao} · {anl.estado} · {anl.sinaisObservados.length} sinal(is)
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {formatDateTime(anl.horarioProcessamento)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Transparência operacional: o que é demonstrativo e ações rápidas */}
      <section className="bg-slate-900/70 border border-slate-800 rounded-xl p-6 grid grid-cols-1 md:grid-cols-3 gap-6 text-xs">
        <div className="space-y-2">
          <p className="font-semibold text-slate-200 flex items-center gap-1.5">
            <Radio className="w-4 h-4 text-amber-400" />
            Dados demonstrativos e desatualizados
          </p>
          <p className="text-slate-400 leading-relaxed">
            {demoSensors.length} sensor(es) estão em modo simulado e {unconfiguredSensors.length} ponto(s) físicos não possuem integração configurada. {demoCamerasCount} câmera(s) adicionais são apenas demonstrativas.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('sensors')}
            className="text-blue-400 hover:text-blue-300 font-medium inline-flex items-center gap-1"
          >
            Inspecionar sensores
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="space-y-2">
          <p className="font-semibold text-slate-200 flex items-center gap-1.5">
            <FileText className="w-4 h-4 text-blue-400" />
            Relatórios auditáveis
          </p>
          <p className="text-slate-400 leading-relaxed">
            Gere relatórios determinísticos (sem chamada externa) ou com resumo assistido por IA, sempre separando registros reais de itens demonstrativos.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="text-blue-400 hover:text-blue-300 font-medium inline-flex items-center gap-1"
          >
            Abrir relatórios
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="space-y-2">
          <p className="font-semibold text-slate-200 flex items-center gap-1.5">
            <Server className="w-4 h-4 text-slate-400" />
            Persistência e privacidade
          </p>
          <p className="text-slate-400 leading-relaxed">
            Os registros desta sessão ficam salvos apenas no navegador local (sem banco remoto ou login). Nenhuma imagem é armazenada em disco.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="text-blue-400 hover:text-blue-300 font-medium inline-flex items-center gap-1"
          >
            Ver privacidade e limites
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>
    </div>
  );
};
