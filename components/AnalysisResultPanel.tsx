import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPlus,
  Eye,
  HelpCircle,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import type { AnalysisStatus, Incident, UncertaintyLevel, VisualAnalysisRecord } from '../types';

interface AnalysisResultPanelProps {
  analysis: VisualAnalysisRecord | null;
  history: VisualAnalysisRecord[];
  incidents: Incident[];
  onSelectAnalysis: (analysis: VisualAnalysisRecord) => void;
  onCreateIncidentFromAnalysis: (analysis: VisualAnalysisRecord) => void;
  onRetry?: () => void;
  canRetry?: boolean;
  onNavigateToIncidents: () => void;
}

const STATUS_LABELS: Record<AnalysisStatus, { label: string; colorClass: string }> = {
  concluida: { label: 'Concluída', colorClass: 'text-emerald-400' },
  inconclusiva: { label: 'Inconclusiva', colorClass: 'text-amber-400' },
  indisponivel: { label: 'Serviço indisponível', colorClass: 'text-amber-400' },
  falhou: { label: 'Falhou', colorClass: 'text-rose-400' },
};

const UNCERTAINTY_LABELS: Record<UncertaintyLevel, string> = {
  baixa_incerteza_visual: 'Baixa incerteza visual (no enquadramento visível)',
  moderada: 'Incerteza moderada',
  alta_incerteza: 'Alta incerteza visual',
  nao_determinavel: 'Não determinável',
};

const CATEGORY_LABELS: Record<string, string> = {
  presenca_humana: 'Presença humana aparente',
  abertura_aparente: 'Porta ou janela aparentemente aberta',
  possivel_fumaca_ou_fogo: 'Possível fumaça ou foco de calor',
  obstrucao_ou_baixa_visibilidade: 'Obstrução ou baixa visibilidade',
  alteracao_visual: 'Alteração visual observada',
  outro: 'Outro sinal visual',
};

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Não informado';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Não informado';
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const AnalysisResultPanel: React.FC<AnalysisResultPanelProps> = ({
  analysis,
  history,
  incidents,
  onSelectAnalysis,
  onCreateIncidentFromAnalysis,
  onRetry,
  canRetry,
  onNavigateToIncidents,
}) => {
  const linkedIncident = analysis
    ? incidents.find((inc) => inc.analiseId === analysis.id)
    : undefined;

  return (
    <section className="space-y-6">
      <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-800">
          <div>
            <h3 className="text-lg font-semibold text-slate-100">
              Resultado da análise visual
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Separação explícita entre captura, observação do modelo, hipóteses e ocorrência operacional.
            </p>
          </div>
          {analysis && (
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-400">
              <span>{analysis.id}</span>
              <span aria-hidden="true">·</span>
              <span className={STATUS_LABELS[analysis.estado].colorClass}>
                {STATUS_LABELS[analysis.estado].label}
              </span>
              <span aria-hidden="true">·</span>
              <span>{analysis.modo === 'real' ? 'Modo real' : 'Demonstração'}</span>
            </div>
          )}
        </div>

        {!analysis ? (
          <div className="py-10 text-center space-y-2">
            <Eye className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm font-medium text-slate-300">
              Nenhuma análise executada nesta seleção
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Capture um quadro da webcam autorizada, envie uma imagem local ou analise quadros amostrados de um vídeo curto para visualizar o parecer estruturado.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Etapa 1 e 2: Metadados da captura e do processamento */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pb-5 border-b border-slate-800/80 text-xs">
              <div>
                <p className="text-slate-500">1. Origem da mídia</p>
                <p className="text-slate-200 font-medium mt-1">{analysis.origemLabel}</p>
                <p className="text-slate-400 mt-0.5">Local: {analysis.localizacao}</p>
              </div>
              <div>
                <p className="text-slate-500">Horário da captura</p>
                <p className="text-slate-200 font-mono tabular-nums mt-1">
                  {formatDateTime(analysis.horarioCaptura)}
                </p>
                {analysis.resolucaoObservada && (
                  <p className="text-slate-400 font-mono tabular-nums mt-0.5">
                    Resolução observada: {analysis.resolucaoObservada}
                  </p>
                )}
              </div>
              <div>
                <p className="text-slate-500">2. Processamento no servidor</p>
                <p className="text-slate-200 font-mono tabular-nums mt-1">
                  {formatDateTime(analysis.horarioProcessamento)}
                </p>
                <p className="text-slate-400 font-mono mt-0.5">
                  Modelo: {analysis.modeloUtilizado ?? 'Não executado'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Grau de incerteza</p>
                <p className="text-slate-200 font-medium mt-1">
                  {UNCERTAINTY_LABELS[analysis.grauIncerteza]}
                </p>
                <p className="text-slate-400 mt-0.5">{analysis.explicacaoIncerteza}</p>
              </div>
            </div>

            {/* Método utilizado */}
            <div className="text-xs text-slate-400 bg-slate-950/60 border border-slate-800/80 rounded-lg px-4 py-3">
              <span className="text-slate-300 font-medium">Método executado: </span>
              {analysis.metodoAnalise}
              {analysis.quadrosAmostrados && analysis.quadrosAmostrados.length > 0 && (
                <span className="block font-mono tabular-nums text-slate-500 mt-1">
                  Instantes amostrados:{' '}
                  {analysis.quadrosAmostrados.map((q) => `#${q.index} (${q.label})`).join(' · ')}
                </span>
              )}
            </div>

            {/* Erro ou aviso de inconclusiva */}
            {analysis.estado !== 'concluida' && (
              <div className="bg-amber-950/30 border border-amber-800/60 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-sm">
                    <p className="font-medium text-amber-200">
                      Análise {STATUS_LABELS[analysis.estado].label.toLowerCase()}
                    </p>
                    <p className="text-xs text-amber-300/80 mt-1">
                      {analysis.erroDetalhe || analysis.descricaoObjetiva}
                    </p>
                  </div>
                </div>
                {onRetry && canRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="px-4 py-2 text-xs font-medium bg-amber-600 hover:bg-amber-500 text-white rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Tentar novamente
                  </button>
                )}
              </div>
            )}

            {/* Descrição objetiva */}
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-slate-200">
                Descrição objetiva do que está visível
              </h4>
              <p className="text-sm text-slate-300 leading-relaxed">
                {analysis.descricaoObjetiva}
              </p>
            </div>

            {/* Etapa 3: Sinais observados (hipóteses) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-200">
                  3. Sinais visuais observados (hipóteses para conferência)
                </h4>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {analysis.sinaisObservados.length} sinal(is)
                </span>
              </div>

              {analysis.sinaisObservados.length === 0 ? (
                <p className="text-xs text-slate-400 py-3 border-y border-slate-800/80">
                  Nenhum sinal específico destacado neste enquadramento. Isso não comprova ausência de riscos fora do campo visível ou em instantes não capturados.
                </p>
              ) : (
                <div className="divide-y divide-slate-800 border-y border-slate-800">
                  {analysis.sinaisObservados.map((signal, idx) => (
                    <div key={`${analysis.id}-sig-${idx}`} className="py-3.5 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <span className="font-semibold text-slate-100">{signal.titulo}</span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="text-slate-400">
                          {CATEGORY_LABELS[signal.categoria] || signal.categoria}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span
                          className={
                            signal.requerConferencia ? 'text-amber-400 font-medium' : 'text-slate-400'
                          }
                        >
                          {signal.requerConferencia
                            ? 'Requer conferência humana'
                            : 'Observação informativa'}
                        </span>
                      </div>
                      <p className="text-sm text-slate-300">{signal.observacao}</p>
                      <p className="text-xs text-slate-400">
                        <span className="text-slate-500">Evidência visível: </span>
                        {signal.evidenciaVisivel}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Evidências e limitações */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1">
              <div className="space-y-2">
                <h4 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 text-slate-400" />
                  Limitações observadas
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-400 list-disc pl-4">
                  {analysis.evidenciasELimitacoes.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2">
                <h4 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-blue-400" />
                  Sugestão para o operador
                </h4>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {analysis.sugestaoAcao}
                </p>
                <p className="text-xs text-amber-300/90 pt-1">
                  Verificação humana obrigatória: uma análise visual não confirma uma ocorrência real nem substitui conferência direta ou sistemas certificados.
                </p>
              </div>
            </div>

            {/* Etapa 4 e 5: Encaminhamento explícito para ocorrência */}
            <div className="pt-4 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="text-xs text-slate-400">
                <span className="text-slate-200 font-medium">4. Ocorrência operacional: </span>
                {linkedIncident ? (
                  <span>
                    Já vinculada à ocorrência{' '}
                    <span className="font-mono text-slate-200">{linkedIncident.id}</span> (estado:{' '}
                    {linkedIncident.estado.replace('_', ' ')}).
                  </span>
                ) : (
                  <span>
                    Esta análise ainda não gerou uma ocorrência. Somente o operador decide registrar.
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {linkedIncident ? (
                  <button
                    type="button"
                    onClick={onNavigateToIncidents}
                    className="px-4 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg border border-slate-700 transition-colors flex items-center gap-2 whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    Abrir ocorrência vinculada
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onCreateIncidentFromAnalysis(analysis)}
                    className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap"
                  >
                    <ClipboardPlus className="w-4 h-4" />
                    Registrar ocorrência a partir desta análise
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Histórico de análises na sessão */}
      {history.length > 0 && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-200">
              Histórico de análises nesta sessão
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              {history.length} registro(s) · Metadados sem armazenamento de imagem
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-4 font-medium">Horário</th>
                  <th className="py-2 pr-4 font-medium">Origem</th>
                  <th className="py-2 pr-4 font-medium">Local</th>
                  <th className="py-2 pr-4 font-medium">Estado</th>
                  <th className="py-2 pr-4 font-medium text-right">Sinais</th>
                  <th className="py-2 text-right font-medium">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {history.map((item) => {
                  const isSelected = analysis?.id === item.id;
                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors ${
                        isSelected ? 'bg-blue-950/30' : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {formatDateTime(item.horarioProcessamento)}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-200 max-w-[220px] truncate">
                        {item.origemLabel}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-400 whitespace-nowrap">
                        {item.localizacao}
                      </td>
                      <td className={`py-2.5 pr-4 whitespace-nowrap ${STATUS_LABELS[item.estado].colorClass}`}>
                        {STATUS_LABELS[item.estado].label}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-slate-300">
                        {item.sinaisObservados.length}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectAnalysis(item)}
                          className="text-blue-400 hover:text-blue-300 font-medium"
                        >
                          {isSelected ? 'Selecionada' : 'Inspecionar'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};
