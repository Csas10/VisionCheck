import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ClipboardList,
  Clock,
  MessageSquarePlus,
  Plus,
  Search,
} from 'lucide-react';
import type {
  Incident,
  IncidentOrigin,
  IncidentSeverity,
  IncidentStatus,
  VisualAnalysisRecord,
} from '../types';

interface IncidentManagerProps {
  incidents: Incident[];
  analyses: VisualAnalysisRecord[];
  duplicateWarning: string | null;
  onDismissDuplicateWarning: () => void;
  onCreateManualIncident: (input: {
    titulo: string;
    descricao: string;
    local: string;
    severidade: IncidentSeverity;
    criterioSeveridade: string;
  }) => { created: boolean; message?: string };
  onUpdateStatus: (incidentId: string, status: IncidentStatus) => void;
  onAddNote: (incidentId: string, text: string) => void;
}

const SEVERITY_CRITERIA: Record<IncidentSeverity, { label: string; criterion: string; colorClass: string }> = {
  baixa: {
    label: 'Baixa',
    criterion: 'Observação rotineira ou limitação técnica sem sinal imediato de risco físico.',
    colorClass: 'text-slate-300',
  },
  media: {
    label: 'Média',
    criterion: 'Sinal visual incomum (ex.: porta aparentemente aberta ou presença inesperada) que requer conferência em breve.',
    colorClass: 'text-amber-400',
  },
  alta: {
    label: 'Alta',
    criterion: 'Sinal potencialmente crítico (ex.: possível fumaça, foco de calor ou obstrução deliberada) exigindo verificação imediata.',
    colorClass: 'text-rose-400',
  },
};

const STATUS_META: Record<IncidentStatus, { label: string; colorClass: string }> = {
  aberta: { label: 'Aberta', colorClass: 'text-rose-400' },
  em_analise: { label: 'Em análise', colorClass: 'text-amber-400' },
  resolvida: { label: 'Resolvida', colorClass: 'text-emerald-400' },
  descartada: { label: 'Descartada', colorClass: 'text-slate-400' },
};

const ORIGIN_LABELS: Record<IncidentOrigin, string> = {
  analise_visual: 'Análise visual',
  sensor_demonstrativo: 'Sensor demonstrativo',
  registro_manual: 'Registro manual',
};

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const IncidentManager: React.FC<IncidentManagerProps> = ({
  incidents,
  analyses,
  duplicateWarning,
  onDismissDuplicateWarning,
  onCreateManualIncident,
  onUpdateStatus,
  onAddNote,
}) => {
  const [statusFilter, setStatusFilter] = useState<'todas' | IncidentStatus>('todas');
  const [originFilter, setOriginFilter] = useState<'todas' | IncidentOrigin>('todas');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(incidents[0]?.id ?? null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Manual creation form state
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [local, setLocal] = useState('');
  const [severidade, setSeveridade] = useState<IncidentSeverity>('media');
  const [formFeedback, setFormFeedback] = useState<string | null>(null);

  // Operator note input
  const [noteText, setNoteText] = useState('');

  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return incidents.filter((item) => {
      if (statusFilter !== 'todas' && item.estado !== statusFilter) return false;
      if (originFilter !== 'todas' && item.origem !== originFilter) return false;
      if (q) {
        const hay = `${item.id} ${item.titulo} ${item.descricao} ${item.local}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [incidents, statusFilter, originFilter, searchQuery]);

  const selectedIncident =
    incidents.find((inc) => inc.id === selectedId) ?? filteredIncidents[0] ?? null;

  const linkedAnalysis = selectedIncident?.analiseId
    ? analyses.find((a) => a.id === selectedIncident.analiseId)
    : undefined;

  const handleSubmitManual = (e: React.FormEvent) => {
    e.preventDefault();
    setFormFeedback(null);

    if (titulo.trim().length < 3) {
      setFormFeedback('Informe um título objetivo com pelo menos 3 caracteres.');
      return;
    }

    const result = onCreateManualIncident({
      titulo: titulo.trim(),
      descricao: descricao.trim() || 'Ocorrência registrada manualmente pelo operador.',
      local: local.trim() || 'Ambiente monitorado',
      severidade,
      criterioSeveridade: SEVERITY_CRITERIA[severidade].criterion,
    });

    if (!result.created) {
      setFormFeedback(result.message || 'Ocorrência duplicada bloqueada.');
      return;
    }

    setTitulo('');
    setDescricao('');
    setLocal('');
    setSeveridade('media');
    setShowCreateForm(false);
  };

  const handleSubmitNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIncident || noteText.trim().length === 0) return;
    onAddNote(selectedIncident.id, noteText.trim());
    setNoteText('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">
            Gerenciamento de ocorrências
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Registre, acompanhe, atualize o estado e documente conferências humanas. Nenhuma notificação externa automática é disparada neste MVP.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowCreateForm((prev) => !prev);
            setFormFeedback(null);
          }}
          className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          {showCreateForm ? 'Fechar formulário' : 'Nova ocorrência manual'}
        </button>
      </div>

      {duplicateWarning && (
        <div className="bg-amber-950/30 border border-amber-800/60 rounded-lg px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{duplicateWarning}</span>
          </div>
          <button
            type="button"
            onClick={onDismissDuplicateWarning}
            className="text-amber-300 hover:text-white font-medium whitespace-nowrap"
          >
            Dispensar
          </button>
        </div>
      )}

      {/* Formulário de criação manual */}
      {showCreateForm && (
        <form
          onSubmit={handleSubmitManual}
          className="bg-slate-900/90 border border-slate-800 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-100">
            Registrar ocorrência manual
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 space-y-1.5">
              <label htmlFor="inc-titulo" className="text-xs text-slate-400">
                Título objetivo *
              </label>
              <input
                id="inc-titulo"
                type="text"
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                maxLength={120}
                placeholder="Ex.: Portão lateral encontrado destravado"
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="inc-local" className="text-xs text-slate-400">
                Local / Ambiente
              </label>
              <input
                id="inc-local"
                type="text"
                value={local}
                onChange={(e) => setLocal(e.target.value)}
                maxLength={80}
                placeholder="Ex.: Garagem, Entrada"
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="inc-desc" className="text-xs text-slate-400">
              Descrição observada
            </label>
            <textarea
              id="inc-desc"
              rows={2}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              maxLength={600}
              placeholder="Descreva o fato observado e o contexto da verificação..."
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="space-y-2">
            <span className="text-xs text-slate-400 block">
              Severidade (critério explícito)
            </span>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(['baixa', 'media', 'alta'] as IncidentSeverity[]).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setSeveridade(level)}
                  className={`text-left p-3 rounded-lg border transition-colors ${
                    severidade === level
                      ? 'bg-blue-950/40 border-blue-500 text-slate-100'
                      : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <p className={`text-xs font-semibold ${SEVERITY_CRITERIA[level].colorClass}`}>
                    {SEVERITY_CRITERIA[level].label}
                  </p>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    {SEVERITY_CRITERIA[level].criterion}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {formFeedback && (
            <p className="text-xs text-amber-300">{formFeedback}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-4 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors"
            >
              Salvar ocorrência
            </button>
          </div>
        </form>
      )}

      {/* Barra de filtros */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-900/90 border border-slate-800 rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
          {(
            [
              ['todas', 'Todas'],
              ['aberta', 'Abertas'],
              ['em_analise', 'Em análise'],
              ['resolvida', 'Resolvidas'],
              ['descartada', 'Descartadas'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === key
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <select
            aria-label="Filtrar por origem"
            value={originFilter}
            onChange={(e) => setOriginFilter(e.target.value as 'todas' | IncidentOrigin)}
            className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
          >
            <option value="todas">Todas as origens</option>
            <option value="analise_visual">Análise visual</option>
            <option value="registro_manual">Registro manual</option>
            <option value="sensor_demonstrativo">Sensor demonstrativo</option>
          </select>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por título, local ou ID..."
              className="w-full sm:w-56 bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Lista + Detalhes */}
      {filteredIncidents.length === 0 ? (
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-10 text-center space-y-2">
          <ClipboardList className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-sm font-medium text-slate-200">
            Nenhuma ocorrência corresponde aos filtros atuais
          </p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Registre uma ocorrência manualmente acima ou crie uma ocorrência a partir de uma análise visual concluída.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Lista à esquerda */}
          <div className="xl:col-span-5 bg-slate-900/90 border border-slate-800 rounded-xl divide-y divide-slate-800 overflow-hidden">
            {filteredIncidents.map((inc) => {
              const isSelected = selectedIncident?.id === inc.id;
              return (
                <button
                  key={inc.id}
                  type="button"
                  onClick={() => setSelectedId(inc.id)}
                  className={`w-full text-left p-4 transition-colors space-y-1.5 ${
                    isSelected ? 'bg-blue-950/35' : 'hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono tabular-nums text-slate-400">{inc.id}</span>
                    <span className={`font-medium ${STATUS_META[inc.estado].colorClass}`}>
                      {STATUS_META[inc.estado].label}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-slate-100 line-clamp-1">
                    {inc.titulo}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                    <span>{inc.local}</span>
                    <span aria-hidden="true">·</span>
                    <span className={SEVERITY_CRITERIA[inc.severidade].colorClass}>
                      Sev. {SEVERITY_CRITERIA[inc.severidade].label}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{ORIGIN_LABELS[inc.origem]}</span>
                    {inc.modo === 'demonstracao' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-400">Demonstração</span>
                      </>
                    )}
                  </div>
                  <p className="text-xs font-mono tabular-nums text-slate-500">
                    Criada em {formatDateTime(inc.horarioCriacao)}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Painel de detalhes à direita */}
          {selectedIncident && (
            <div className="xl:col-span-7 bg-slate-900/90 border border-slate-800 rounded-xl p-6 space-y-6">
              <div className="space-y-2 pb-4 border-b border-slate-800">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400 font-mono tabular-nums">
                  <span>{selectedIncident.id}</span>
                  <span aria-hidden="true">·</span>
                  <span>{ORIGIN_LABELS[selectedIncident.origem]}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {selectedIncident.modo === 'real'
                      ? 'Registro operacional real'
                      : 'Origem demonstrativa'}
                  </span>
                </div>
                <h3 className="text-lg font-semibold text-slate-100">
                  {selectedIncident.titulo}
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {selectedIncident.descricao}
                </p>
              </div>

              {/* Metadados e alteração de estado */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="text-slate-500">Local / Horário de criação</p>
                  <p className="text-slate-200 mt-1">
                    {selectedIncident.local} ·{' '}
                    <span className="font-mono tabular-nums">
                      {formatDateTime(selectedIncident.horarioCriacao)}
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Severidade e critério</p>
                  <p className={`font-medium mt-1 ${SEVERITY_CRITERIA[selectedIncident.severidade].colorClass}`}>
                    {SEVERITY_CRITERIA[selectedIncident.severidade].label}
                  </p>
                  <p className="text-slate-400 mt-0.5">{selectedIncident.criterioSeveridade}</p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-300">
                  Atualizar estado operacional (decisão do operador)
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {(['aberta', 'em_analise', 'resolvida', 'descartada'] as IncidentStatus[]).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => onUpdateStatus(selectedIncident.id, st)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                          selectedIncident.estado === st
                            ? 'bg-blue-600 border-blue-500 text-white'
                            : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        {STATUS_META[st].label}
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Referência à análise visual */}
              {selectedIncident.analiseId && (
                <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-4 text-xs space-y-1">
                  <p className="font-medium text-slate-200">
                    Análise visual vinculada: <span className="font-mono">{selectedIncident.analiseId}</span>
                  </p>
                  {linkedAnalysis ? (
                    <>
                      <p className="text-slate-400">
                        Origem: {linkedAnalysis.origemLabel} · Processada em{' '}
                        <span className="font-mono tabular-nums">
                          {formatDateTime(linkedAnalysis.horarioProcessamento)}
                        </span>
                      </p>
                      <p className="text-slate-300 pt-1">{linkedAnalysis.descricaoObjetiva}</p>
                    </>
                  ) : (
                    <p className="text-slate-500">
                      Os detalhes desta análise foram removidos do histórico local.
                    </p>
                  )}
                </div>
              )}

              {/* Observações do operador */}
              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <MessageSquarePlus className="w-4 h-4 text-blue-400" />
                  Observações do operador ({selectedIncident.observacoes.length})
                </h4>

                <form onSubmit={handleSubmitNote} className="flex gap-2">
                  <input
                    type="text"
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    maxLength={400}
                    placeholder="Registrar verificação feita no local ou observação..."
                    className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={noteText.trim().length === 0}
                    className="px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-100 border border-slate-700 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Adicionar
                  </button>
                </form>

                {selectedIncident.observacoes.length > 0 && (
                  <ul className="space-y-2">
                    {selectedIncident.observacoes.map((note) => (
                      <li
                        key={note.id}
                        className="bg-slate-950/60 border border-slate-800/80 rounded-lg px-3.5 py-2.5 text-xs"
                      >
                        <p className="text-slate-200">{note.texto}</p>
                        <p className="text-slate-500 font-mono tabular-nums mt-1">
                          {formatDateTime(note.horario)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Linha do tempo */}
              <div className="space-y-2.5 pt-2 border-t border-slate-800">
                <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-slate-400" />
                  Linha do tempo da ocorrência
                </h4>
                <ol className="space-y-2 text-xs">
                  {selectedIncident.linhaDoTempo.map((entry) => (
                    <li key={entry.id} className="flex items-start justify-between gap-4">
                      <div>
                        <span className="text-slate-200 font-medium">{entry.acao}: </span>
                        <span className="text-slate-400">{entry.detalhe}</span>
                      </div>
                      <span className="font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDateTime(entry.horario)}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
