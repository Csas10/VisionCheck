import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  DoorClosed,
  DoorOpen,
  Info,
  Thermometer,
  WifiOff,
  Wind,
  Zap,
} from 'lucide-react';
import type { Sensor } from '../types';

interface SensorDashboardProps {
  sensors: Sensor[];
  onSimulateDemoSensor: (id: string) => void;
}

const SensorIcon: React.FC<{ type: Sensor['type']; status: Sensor['status'] }> = ({
  type,
  status,
}) => {
  const colorClass =
    status === 'alerta_demo'
      ? 'text-amber-400'
      : status === 'normal_demo'
        ? 'text-blue-400'
        : 'text-slate-500';

  switch (type) {
    case 'door':
      return status === 'alerta_demo' ? (
        <DoorOpen className={`w-5 h-5 ${colorClass}`} />
      ) : (
        <DoorClosed className={`w-5 h-5 ${colorClass}`} />
      );
    case 'window':
      return <Wind className={`w-5 h-5 ${colorClass}`} />;
    case 'temperature':
      return <Thermometer className={`w-5 h-5 ${colorClass}`} />;
    case 'motion':
      return <Activity className={`w-5 h-5 ${colorClass}`} />;
    case 'smoke':
      return <Zap className={`w-5 h-5 ${colorClass}`} />;
    default:
      return <WifiOff className={`w-5 h-5 ${colorClass}`} />;
  }
};

function isSensorStale(sensor: Sensor): boolean {
  if (!sensor.lastUpdate) return true;
  const elapsedMs = Date.now() - new Date(sensor.lastUpdate).getTime();
  return elapsedMs > sensor.staleAfterMinutes * 60 * 1000;
}

function formatLastUpdate(iso: string | null): string {
  if (!iso) return 'Sem leitura recebida';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Sem leitura recebida';
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const STATUS_LABEL: Record<Sensor['status'], { text: string; colorClass: string }> = {
  normal_demo: { text: 'Normal (simulado)', colorClass: 'text-blue-400' },
  alerta_demo: { text: 'Alerta simulado', colorClass: 'text-amber-400' },
  inativo_demo: { text: 'Inativo (simulado)', colorClass: 'text-slate-400' },
  nao_configurado: { text: 'Fonte não configurada', colorClass: 'text-slate-400' },
  indisponivel: { text: 'Indisponível / Sem sinal', colorClass: 'text-rose-400' },
};

const INTEGRATION_LABEL: Record<Sensor['integrationState'], string> = {
  demonstrativo: 'Sensor demonstrativo (simulado)',
  nao_configurado: 'Integração física não configurada',
  indisponivel: 'Sensor físico indisponível',
};

export const SensorDashboard: React.FC<SensorDashboardProps> = ({
  sensors,
  onSimulateDemoSensor,
}) => {
  const [selectedSensorId, setSelectedSensorId] = useState<string>(sensors[0]?.id ?? '');
  const selectedSensor = sensors.find((s) => s.id === selectedSensorId) ?? sensors[0];

  const demoSensors = sensors.filter((s) => s.integrationState === 'demonstrativo');
  const unconfiguredOrUnavailable = sensors.filter(
    (s) => s.integrationState !== 'demonstrativo'
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-100">
          Sensores e telemetria do ambiente
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          Separação rigorosa entre pontos demonstrativos (simulados em memória) e integrações físicas pendentes.
        </p>
      </div>

      {/* Aviso transparente obrigatório */}
      <div className="bg-amber-950/25 border border-amber-800/50 rounded-xl p-4 flex items-start gap-3 text-xs text-amber-200">
        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold">
            Nenhum sensor físico real está integrado neste ambiente
          </p>
          <p className="text-amber-200/80 leading-relaxed">
            Os dados demonstrativos abaixo não representam o estado real do imóvel e são excluídos das contagens reais de ocorrências nos relatórios. Clicar em um cartão inspeciona seus metadados e não aciona nenhum dispositivo físico.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-6">
          {/* Bloco 1: Sensores demonstrativos */}
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <h3 className="text-sm font-semibold text-slate-200">
                Sensores em modo demonstrativo (dados simulados)
              </h3>
              <span className="font-mono tabular-nums text-slate-400">
                {demoSensors.length} ponto(s)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {demoSensors.map((sensor) => {
                const stale = isSensorStale(sensor);
                const isSelected = selectedSensor?.id === sensor.id;
                return (
                  <div
                    key={sensor.id}
                    onClick={() => setSelectedSensorId(sensor.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedSensorId(sensor.id);
                      }
                    }}
                    className={`p-4 rounded-xl border transition-colors cursor-pointer space-y-3 ${
                      isSelected
                        ? 'bg-slate-900 border-blue-500/70'
                        : 'bg-slate-900/75 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                          <SensorIcon type={sensor.type} status={sensor.status} />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-100">{sensor.name}</p>
                          <p className="text-xs text-slate-400">{sensor.location}</p>
                        </div>
                      </div>
                      {sensor.value && (
                        <span className="font-mono tabular-nums text-sm text-slate-200">
                          {sensor.value}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <span className="text-amber-400 font-medium">Demonstrativo</span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className={STATUS_LABEL[sensor.status].colorClass}>
                        {STATUS_LABEL[sensor.status].text}
                      </span>
                      {stale && (
                        <>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span className="text-rose-400">Dado desatualizado</span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-xs">
                      <span className="font-mono tabular-nums text-slate-500">
                        {formatLastUpdate(sensor.lastUpdate)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSimulateDemoSensor(sensor.id);
                        }}
                        className="text-blue-400 hover:text-blue-300 font-medium whitespace-nowrap"
                      >
                        Alternar simulação
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bloco 2: Sensores não configurados / indisponíveis */}
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <h3 className="text-sm font-semibold text-slate-200">
                Pontos físicos sem integração ou indisponíveis
              </h3>
              <span className="font-mono tabular-nums text-slate-400">
                {unconfiguredOrUnavailable.length} ponto(s)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {unconfiguredOrUnavailable.map((sensor) => {
                const isSelected = selectedSensor?.id === sensor.id;
                return (
                  <div
                    key={sensor.id}
                    onClick={() => setSelectedSensorId(sensor.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedSensorId(sensor.id);
                      }
                    }}
                    className={`p-4 rounded-xl border transition-colors cursor-pointer space-y-2.5 ${
                      isSelected
                        ? 'bg-slate-900 border-blue-500/70'
                        : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                        <SensorIcon type={sensor.type} status={sensor.status} />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-200">{sensor.name}</p>
                        <p className="text-xs text-slate-400">{sensor.location}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <span className={STATUS_LABEL[sensor.status].colorClass}>
                        {STATUS_LABEL[sensor.status].text}
                      </span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="text-slate-500 font-mono tabular-nums">
                        {formatLastUpdate(sensor.lastUpdate)}
                      </span>
                    </div>

                    <p className="text-xs text-slate-500">{sensor.integrationNote}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Painel lateral: Detalhes do ponto selecionado + contrato futuro */}
        <div className="xl:col-span-4 space-y-4">
          {selectedSensor && (
            <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-3 text-xs">
              <p className="text-slate-500">Detalhes do ponto selecionado</p>
              <div>
                <p className="text-sm font-semibold text-slate-100">{selectedSensor.name}</p>
                <p className="text-slate-400 mt-0.5">
                  ID: <span className="font-mono">{selectedSensor.id}</span> · {selectedSensor.location}
                </p>
              </div>
              <div className="space-y-1.5 pt-2 border-t border-slate-800">
                <p className="text-slate-300">
                  <span className="text-slate-500">Classificação: </span>
                  {INTEGRATION_LABEL[selectedSensor.integrationState]}
                </p>
                <p className="text-slate-300">
                  <span className="text-slate-500">Estado atual: </span>
                  {STATUS_LABEL[selectedSensor.status].text}
                </p>
                <p className="text-slate-300">
                  <span className="text-slate-500">Última atualização: </span>
                  <span className="font-mono tabular-nums">
                    {formatLastUpdate(selectedSensor.lastUpdate)}
                  </span>
                </p>
                <p className="text-slate-300">
                  <span className="text-slate-500">Limite de validade da leitura: </span>
                  <span className="font-mono tabular-nums">
                    {selectedSensor.staleAfterMinutes} min
                  </span>
                </p>
                <p className="text-slate-400 pt-1 leading-relaxed">
                  {selectedSensor.integrationNote}
                </p>
              </div>
            </div>
          )}

          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-3 text-xs">
            <div className="flex items-center gap-2 text-slate-200 font-semibold">
              <Info className="w-4 h-4 text-blue-400" />
              Contrato previsto para integração física futura
            </div>
            <p className="text-slate-400 leading-relaxed">
              Para integrar sensores físicos (ex.: MQTT via Home Assistant ou webhook autenticado no servidor Express), espera-se o envio autenticado ao backend no formato:
            </p>
            <pre className="bg-slate-950 border border-slate-800 rounded-lg p-3 font-mono text-[11px] text-slate-300 overflow-x-auto">
{`POST /api/sensors/events
Authorization: Bearer <token-dispositivo>
{
  "sensorId": "porta_entrada_01",
  "tipo": "door",
  "estado": "open",
  "medidoEm": "2026-12-30T12:00:00Z",
  "origem": "mqtt_gateway"
}`}
            </pre>
            <p className="text-slate-500">
              Este endpoint ainda não está habilitado porque não há hardware físico ou broker autenticado conectado neste ambiente.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};