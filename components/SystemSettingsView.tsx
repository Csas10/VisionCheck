import React, { useState } from 'react';
import {
  AlertTriangle,
  Download,
  Lock,
  RefreshCw,
  Server,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { Incident, SystemHealth, VisualAnalysisRecord } from '../types';

interface SystemSettingsViewProps {
  systemHealth: SystemHealth | null;
  healthLoading: boolean;
  onRefreshHealth: () => void;
  analysesCount: number;
  incidentsCount: number;
  analyses: VisualAnalysisRecord[];
  incidents: Incident[];
  onClearAnalyses: () => void;
  onClearIncidents: () => void;
  onResetAllLocalData: () => void;
}

export const SystemSettingsView: React.FC<SystemSettingsViewProps> = ({
  systemHealth,
  healthLoading,
  onRefreshHealth,
  analysesCount,
  incidentsCount,
  analyses,
  incidents,
  onClearAnalyses,
  onClearIncidents,
  onResetAllLocalData,
}) => {
  const [pendingConfirm, setPendingConfirm] = useState<'analyses' | 'incidents' | 'all' | null>(
    null
  );
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const handleExportSessionJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      storageMode: 'navegador_local_temporario',
      aviso: 'Nenhuma imagem bruta é incluída nesta exportação; apenas metadados de análises e ocorrências.',
      analises: analyses,
      ocorrencias: incidents,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sentinel-sessao-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setStatusNotice('Arquivo JSON da sessão exportado.');
  };

  const executeConfirmedDelete = () => {
    if (pendingConfirm === 'analyses') {
      onClearAnalyses();
      setStatusNotice('Histórico local de análises removido.');
    } else if (pendingConfirm === 'incidents') {
      onClearIncidents();
      setStatusNotice('Ocorrências locais removidas.');
    } else if (pendingConfirm === 'all') {
      onResetAllLocalData();
      setStatusNotice('Todos os dados locais do navegador foram limpos.');
    }
    setPendingConfirm(null);
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">
            Privacidade, limites e diagnóstico do sistema
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Transparência sobre armazenamento de dados, controles de uso da IA no servidor e requisitos antes de qualquer uso público.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefreshHealth}
          disabled={healthLoading}
          className="px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
          Atualizar diagnóstico
        </button>
      </div>

      {/* Diagnóstico real do servidor */}
      <section className="bg-slate-900/90 border border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <Server className="w-4 h-4 text-blue-400" />
          Estado verificado do servidor Express (/api/health)
        </div>

        {!systemHealth ? (
          <p className="text-xs text-amber-300">
            {healthLoading
              ? 'Consultando servidor local...'
              : 'Não foi possível obter resposta de /api/health.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div className="p-3.5 bg-slate-950/70 border border-slate-800/80 rounded-lg space-y-1">
              <p className="text-slate-500">Chave de IA no servidor</p>
              <p
                className={`font-semibold ${
                  systemHealth.geminiConfigurado ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {systemHealth.geminiConfigurado
                  ? 'Configurada (somente servidor)'
                  : 'Não configurada'}
              </p>
              <p className="text-slate-500 font-mono">
                Modelo: {systemHealth.modeloConfigurado}
              </p>
            </div>

            <div className="p-3.5 bg-slate-950/70 border border-slate-800/80 rounded-lg space-y-1">
              <p className="text-slate-500">Limites de proteção e custo</p>
              <p className="text-slate-200 font-mono tabular-nums">
                {systemHealth.limites.maxRequestsPerMinute} req/min · máx.{' '}
                {systemHealth.limites.maxConcurrentAnalyses} simultâneas
              </p>
              <p className="text-slate-500 font-mono tabular-nums">
                Imagem até {(systemHealth.limites.maxImageBytes / (1024 * 1024)).toFixed(0)} MB ·
                Vídeo até {systemHealth.limites.maxVideoFrames} quadros
              </p>
            </div>

            <div className="p-3.5 bg-slate-950/70 border border-slate-800/80 rounded-lg space-y-1">
              <p className="text-slate-500">Uso desde o início do processo</p>
              <p className="text-slate-200 font-mono tabular-nums">
                {systemHealth.usoSessaoServidor.analisesExecutadas} análise(s) ·{' '}
                {systemHealth.usoSessaoServidor.relatoriosIaExecutados} relatório(s) IA
              </p>
              <p className="text-slate-500 font-mono tabular-nums">
                Janela atual (60s): {systemHealth.usoSessaoServidor.requisicoesNaJanelaAtual}{' '}
                requisição(ões)
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Persistência e ciclo de vida dos dados */}
      <section className="bg-slate-900/90 border border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          Persistência, privacidade e controle dos seus dados
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-slate-300 leading-relaxed">
          <div className="space-y-2">
            <p className="font-semibold text-slate-100">Armazenamento atual (temporário/local)</p>
            <p className="text-slate-400">
              Não há banco de dados remoto configurado neste MVP. O histórico de análises ({analysesCount}) e as ocorrências ({incidentsCount}) são mantidos apenas no <span className="font-mono text-slate-300">localStorage</span> deste navegador e serão perdidos se os dados do navegador forem limpos ou ao abrir em outro dispositivo.
            </p>
            <p className="text-slate-400">
              Os contadores do servidor permanecem apenas em memória temporária e são zerados quando o processo Express reinicia.
            </p>
          </div>

          <div className="space-y-2">
            <p className="font-semibold text-slate-100">Tratamento de imagens e privacidade</p>
            <ul className="space-y-1 text-slate-400 list-disc pl-4">
              <li>Imagens capturadas ou enviadas não são gravadas em disco nem no <span className="font-mono">localStorage</span>.</li>
              <li>Logs do servidor não registram conteúdo de imagens nem credenciais.</li>
              <li>O sistema não executa reconhecimento facial, identificação biométrica ou perfilamento de pessoas.</li>
              <li>Não há análise contínua automática; toda chamada externa à IA depende de ação explícita do operador.</li>
            </ul>
          </div>
        </div>

        {statusNotice && (
          <p className="text-xs text-emerald-400 pt-1">{statusNotice}</p>
        )}

        {pendingConfirm && (
          <div className="bg-rose-950/35 border border-rose-800/60 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
            <p className="text-rose-200">
              {pendingConfirm === 'analyses' &&
                'Confirmar exclusão definitiva do histórico local de análises?'}
              {pendingConfirm === 'incidents' &&
                'Confirmar exclusão definitiva de todas as ocorrências salvas neste navegador?'}
              {pendingConfirm === 'all' &&
                'Confirmar limpeza completa de análises, ocorrências e relatórios locais?'}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-md"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={executeConfirmedDelete}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-md font-medium"
              >
                Confirmar exclusão
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={handleExportSessionJson}
            className="px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar dados locais (.json)
          </button>

          <button
            type="button"
            onClick={() => setPendingConfirm('analyses')}
            disabled={analysesCount === 0}
            className="px-3.5 py-2 text-xs font-medium bg-slate-950 hover:bg-slate-800 disabled:opacity-40 text-slate-300 border border-slate-800 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Limpar análises ({analysesCount})
          </button>

          <button
            type="button"
            onClick={() => setPendingConfirm('incidents')}
            disabled={incidentsCount === 0}
            className="px-3.5 py-2 text-xs font-medium bg-slate-950 hover:bg-slate-800 disabled:opacity-40 text-slate-300 border border-slate-800 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Limpar ocorrências ({incidentsCount})
          </button>

          <button
            type="button"
            onClick={() => setPendingConfirm('all')}
            className="px-3.5 py-2 text-xs font-medium bg-rose-950/40 hover:bg-rose-950/70 text-rose-300 border border-rose-900/60 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Limpar tudo
          </button>
        </div>
      </section>

      {/* Aviso explícito de autenticação e escopo de uso */}
      <section className="bg-amber-950/20 border border-amber-800/50 rounded-xl p-5 flex items-start gap-3 text-xs">
        <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1.5 text-amber-100/90 leading-relaxed">
          <p className="font-semibold text-amber-200 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            Autenticação e controle de acesso não implementados neste MVP
          </p>
          <p className="text-amber-200/80">
            Esta versão opera em modo local de operador único, sem login, papéis de usuário ou controle de permissões. Antes de disponibilizar o sistema em rede compartilhada ou utilizá-lo com dados reais de terceiros, é obrigatório implementar autenticação de usuários, autorização no servidor e persistência auditável.
          </p>
        </div>
      </section>
    </div>
  );
};
