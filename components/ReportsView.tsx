import React, { useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileText,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { generateOperationalReport } from '../services/geminiService';
import type {
  Incident,
  OperationalReport,
  Sensor,
  VisualAnalysisRecord,
} from '../types';

interface ReportsViewProps {
  analyses: VisualAnalysisRecord[];
  incidents: Incident[];
  sensors: Sensor[];
  demoCamerasCount: number;
  knownFailures: string[];
  activeSources: string[];
  sessionStartedAt: string;
  latestReport: OperationalReport | null;
  onReportGenerated: (report: OperationalReport) => void;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildMarkdownExport(report: OperationalReport): string {
  return [
    `# Relatório Operacional — Sentinel AI (${report.id})`,
    '',
    `- **Gerado em:** ${formatDateTime(report.geradoEm)}`,
    `- **Modo de geração:** ${report.modoGeracao === 'ia_com_dados_reais' ? `IA (${report.modeloUtilizado})` : 'Determinístico (sem síntese IA)'}`,
    `- **Período consultado:** ${formatDateTime(report.periodoInicio)} até ${formatDateTime(report.periodoFim)}`,
    `- **Fontes utilizadas:** ${report.fontesUtilizadas.join(', ')}`,
    '',
    '## Resumo executivo',
    report.resumoExecutivo,
    '',
    '## Contagens reais registradas',
    `- Total de análises visuais: ${report.contagensReais.totalAnalises} (${report.contagensReais.analisesConcluidas} concluídas, ${report.contagensReais.analisesInconclusivasOuFalhas} inconclusivas/falhas)`,
    `- Ocorrências abertas: ${report.contagensReais.ocorrenciasAbertas}`,
    `- Ocorrências em análise: ${report.contagensReais.ocorrenciasEmAnalise}`,
    `- Ocorrências resolvidas: ${report.contagensReais.ocorrenciasResolvidas}`,
    `- Ocorrências descartadas: ${report.contagensReais.ocorrenciasDescartadas}`,
    '',
    '## Dados demonstrativos (separados)',
    `- Sensores simulados: ${report.dadosDemonstrativosSeparados.sensoresDemonstrativos} (${report.dadosDemonstrativosSeparados.sensoresEmAlertaDemo} em alerta simulado)`,
    `- Sensores sem integração física: ${report.dadosDemonstrativosSeparados.sensoresSemIntegracao}`,
    `- Câmeras demonstrativas não conectadas: ${report.dadosDemonstrativosSeparados.camerasDemonstrativas}`,
    `- Aviso: ${report.dadosDemonstrativosSeparados.aviso}`,
    '',
    '## Pendências de revisão humana',
    ...(report.pendenciasRevisaoHumana.length > 0
      ? report.pendenciasRevisaoHumana.map((p) => `- ${p}`)
      : ['- Nenhuma ocorrência aberta ou em análise no período.']),
    '',
    '## Falhas ou indisponibilidades conhecidas',
    ...(report.falhasConhecidas.length > 0
      ? report.falhasConhecidas.map((f) => `- ${f}`)
      : ['- Nenhuma falha registrada.']),
    '',
    '## Limitações declaradas',
    ...report.limitacoes.map((l) => `- ${l}`),
  ].join('\n');
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  analyses,
  incidents,
  sensors,
  demoCamerasCount,
  knownFailures,
  activeSources,
  sessionStartedAt,
  latestReport,
  onReportGenerated,
}) => {
  const [loadingMode, setLoadingMode] = useState<'ia' | 'deterministico' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async (usarIa: boolean) => {
    setError(null);
    setLoadingMode(usarIa ? 'ia' : 'deterministico');

    const result = await generateOperationalReport({
      analises: analyses,
      ocorrencias: incidents,
      sensores: sensors,
      camerasDemonstrativas: demoCamerasCount,
      falhasConhecidas: knownFailures,
      fontesUtilizadas: activeSources,
      periodoInicio: sessionStartedAt,
      periodoFim: new Date().toISOString(),
      usarIa,
    });

    if (result.report) {
      onReportGenerated(result.report);
    } else {
      setError(result.error || 'Falha ao gerar o relatório.');
    }
    setLoadingMode(null);
  };

  const handleDownload = (format: 'md' | 'json') => {
    if (!latestReport) return;
    const content =
      format === 'md'
        ? buildMarkdownExport(latestReport)
        : JSON.stringify(latestReport, null, 2);
    const blob = new Blob([content], {
      type: format === 'md' ? 'text/markdown;charset=utf-8' : 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sentinel-relatorio-${latestReport.id}.${format}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const realIncidentsCount = incidents.filter((i) => i.modo === 'real').length;

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">
            Relatórios operacionais
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Consolidam apenas análises e ocorrências efetivamente registradas, mantendo dados demonstrativos separados e oferecendo geração determinística caso a IA esteja indisponível.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleGenerate(false)}
            disabled={loadingMode !== null}
            className="px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            {loadingMode === 'deterministico' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileText className="w-3.5 h-3.5" />
            )}
            Relatório determinístico (sem IA)
          </button>

          <button
            type="button"
            onClick={() => handleGenerate(true)}
            disabled={loadingMode !== null}
            className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            {loadingMode === 'ia' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            Gerar resumo com IA
          </button>
        </div>
      </div>

      {/* Resumo dos dados de entrada antes de gerar */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-slate-900/90 border border-slate-800 rounded-xl p-5 text-xs">
        <div>
          <p className="text-slate-500">Análises reais disponíveis</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-slate-100 mt-1">
            {analyses.length}
          </p>
        </div>
        <div>
          <p className="text-slate-500">Ocorrências reais</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-slate-100 mt-1">
            {realIncidentsCount}
          </p>
        </div>
        <div>
          <p className="text-slate-500">Falhas conhecidas</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-amber-400 mt-1">
            {knownFailures.length}
          </p>
        </div>
        <div>
          <p className="text-slate-500">Sensores simulados (isolados)</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-slate-400 mt-1">
            {sensors.filter((s) => s.integrationState === 'demonstrativo').length}
          </p>
        </div>
      </div>

      {error && (
        <div className="bg-rose-950/35 border border-rose-800/60 rounded-lg px-4 py-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!latestReport ? (
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-10 text-center space-y-2">
          <FileText className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-sm font-medium text-slate-200">
            Nenhum relatório gerado nesta sessão
          </p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Escolha &ldquo;Relatório determinístico&rdquo; para consolidar os dados sem chamada externa ou &ldquo;Gerar resumo com IA&rdquo; para redigir o resumo executivo via servidor Gemini (com fallback determinístico automático).
          </p>
        </div>
      ) : (
        <article className="bg-slate-900/90 border border-slate-800 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-800">
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Relatório operacional · <span className="font-mono">{latestReport.id}</span>
              </h3>
              <p className="text-xs text-slate-400 font-mono tabular-nums mt-1">
                Gerado em {formatDateTime(latestReport.geradoEm)} ·{' '}
                {latestReport.modoGeracao === 'ia_com_dados_reais'
                  ? `Síntese IA (${latestReport.modeloUtilizado})`
                  : 'Modo determinístico (sem IA)'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleDownload('md')}
                className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Exportar .md
              </button>
              <button
                type="button"
                onClick={() => handleDownload('json')}
                className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Exportar .json
              </button>
            </div>
          </div>

          {latestReport.erroIa && (
            <div className="bg-amber-950/30 border border-amber-800/50 rounded-lg px-4 py-3 text-xs text-amber-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{latestReport.erroIa}</span>
            </div>
          )}

          {/* Resumo executivo */}
          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-slate-200">Resumo executivo</h4>
            <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line">
              {latestReport.resumoExecutivo}
            </p>
          </div>

          {/* Dados de origem auditáveis */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-800 text-xs">
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-slate-200">
                Dados reais consolidados (base auditável)
              </h4>
              <p className="text-slate-400 font-mono tabular-nums">
                Período: {formatDateTime(latestReport.periodoInicio)} até{' '}
                {formatDateTime(latestReport.periodoFim)}
              </p>
              <ul className="space-y-1 text-slate-300 font-mono tabular-nums">
                <li>
                  Análises visuais: {latestReport.contagensReais.totalAnalises} (
                  {latestReport.contagensReais.analisesConcluidas} concluídas /{' '}
                  {latestReport.contagensReais.analisesInconclusivasOuFalhas} inconclusivas ou falhas)
                </li>
                <li>Ocorrências abertas: {latestReport.contagensReais.ocorrenciasAbertas}</li>
                <li>Ocorrências em análise: {latestReport.contagensReais.ocorrenciasEmAnalise}</li>
                <li>Ocorrências resolvidas: {latestReport.contagensReais.ocorrenciasResolvidas}</li>
                <li>Ocorrências descartadas: {latestReport.contagensReais.ocorrenciasDescartadas}</li>
              </ul>
              <p className="text-slate-400 pt-1">
                <span className="text-slate-500">Fontes utilizadas: </span>
                {latestReport.fontesUtilizadas.join(' · ')}
              </p>
            </div>

            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-slate-200">
                Dados demonstrativos (separados dos registros reais)
              </h4>
              <ul className="space-y-1 text-slate-400 font-mono tabular-nums">
                <li>
                  Sensores demonstrativos: {latestReport.dadosDemonstrativosSeparados.sensoresDemonstrativos} (
                  {latestReport.dadosDemonstrativosSeparados.sensoresEmAlertaDemo} em alerta simulado)
                </li>
                <li>
                  Sensores sem integração: {latestReport.dadosDemonstrativosSeparados.sensoresSemIntegracao}
                </li>
                <li>
                  Câmeras demonstrativas não conectadas:{' '}
                  {latestReport.dadosDemonstrativosSeparados.camerasDemonstrativas}
                </li>
              </ul>
              <p className="text-amber-300/80 leading-relaxed pt-1">
                {latestReport.dadosDemonstrativosSeparados.aviso}
              </p>
            </div>
          </div>

          {/* Pendências, falhas e limitações */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-slate-800 text-xs">
            <div className="space-y-2">
              <h4 className="font-semibold text-slate-200">Pendências para revisão humana</h4>
              {latestReport.pendenciasRevisaoHumana.length === 0 ? (
                <p className="text-slate-500">Nenhuma ocorrência aberta ou em análise.</p>
              ) : (
                <ul className="space-y-1 text-slate-300 list-disc pl-4">
                  {latestReport.pendenciasRevisaoHumana.map((p, idx) => (
                    <li key={idx}>{p}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2">
              <h4 className="font-semibold text-slate-200">Falhas e indisponibilidades</h4>
              {latestReport.falhasConhecidas.length === 0 ? (
                <p className="text-slate-500">Nenhuma falha registrada na sessão.</p>
              ) : (
                <ul className="space-y-1 text-amber-300/90 list-disc pl-4">
                  {latestReport.falhasConhecidas.map((f, idx) => (
                    <li key={idx}>{f}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2">
              <h4 className="font-semibold text-slate-200">Limitações declaradas</h4>
              <ul className="space-y-1 text-slate-400 list-disc pl-4">
                {latestReport.limitacoes.map((l, idx) => (
                  <li key={idx}>{l}</li>
                ))}
              </ul>
            </div>
          </div>
        </article>
      )}
    </div>
  );
};
