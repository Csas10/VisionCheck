import React, { useState, useEffect, useCallback } from 'react';
import { Sidebar } from './components/Sidebar';
import { CameraGrid } from './components/CameraGrid';
import { SensorDashboard } from './components/SensorDashboard';
import { Sensor, SecurityEvent, ViewState, CameraFeed } from './types';
import { generateDailyReport } from './services/geminiService';
import { Menu, Bell, Search, User, ShieldAlert, CheckCircle2, AlertTriangle, Cpu, Settings } from 'lucide-react';

const App: React.FC = () => {
  const [currentView, setCurrentView] = useState<ViewState>('dashboard');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [aiReport, setAiReport] = useState<string>('');

  // --- MOCK DATA ---
  const [sensors, setSensors] = useState<Sensor[]>([
    { id: 's1', name: 'Porta Principal', type: 'door', status: 'active', lastUpdate: new Date(), location: 'Entrada' },
    { id: 's2', name: 'Janela Sala', type: 'window', status: 'active', lastUpdate: new Date(), location: 'Sala de Estar' },
    { id: 's3', name: 'Sensor Movimento', type: 'motion', status: 'alert', lastUpdate: new Date(), location: 'Jardim' },
    { id: 's4', name: 'Detector Fumaça', type: 'smoke', status: 'active', lastUpdate: new Date(), location: 'Cozinha' },
    { id: 's5', name: 'Termostato', type: 'temperature', status: 'active', value: '24°C', lastUpdate: new Date(), location: 'Corredor' },
    { id: 's6', name: 'Garagem', type: 'door', status: 'active', lastUpdate: new Date(), location: 'Garagem' },
  ]);

  const [events, setEvents] = useState<SecurityEvent[]>([
    { id: 'e1', timestamp: new Date(Date.now() - 1000 * 60 * 5), type: 'warning', message: 'Movimento detectado', location: 'Jardim', read: false },
    { id: 'e2', timestamp: new Date(Date.now() - 1000 * 60 * 60), type: 'info', message: 'Sistema armado', location: 'Central', read: true },
    { id: 'e3', timestamp: new Date(Date.now() - 1000 * 60 * 120), type: 'info', message: 'Porta fechada', location: 'Entrada', read: true },
  ]);

  const cameras: CameraFeed[] = [
    { id: 'cam1', name: 'Portão Principal', status: 'online', location: 'Entrada', isWebcam: true },
    { id: 'cam2', name: 'Fundos', status: 'online', location: 'Quintal', isWebcam: false, thumbnailUrl: 'https://picsum.photos/600/400?random=1' },
    { id: 'cam3', name: 'Garagem', status: 'recording', location: 'Interno', isWebcam: false, thumbnailUrl: 'https://picsum.photos/600/400?random=2' },
    { id: 'cam4', name: 'Sala', status: 'online', location: 'Interno', isWebcam: false, thumbnailUrl: 'https://picsum.photos/600/400?random=3' },
  ];

  // --- HANDLERS ---
  const handleToggleSensor = (id: string) => {
    setSensors(prev => prev.map(s => {
      if (s.id === id) {
        // Simple toggle logic for demo
        const newStatus = s.status === 'alert' ? 'active' : s.status === 'active' ? 'inactive' : 'alert';
        
        // Add event log if becoming alert
        if (newStatus === 'alert') {
            const newEvent: SecurityEvent = {
                id: Date.now().toString(),
                timestamp: new Date(),
                type: 'critical',
                message: `Alerta disparado: ${s.name}`,
                location: s.location,
                read: false
            };
            setEvents(prevE => [newEvent, ...prevE]);
        }
        
        return { ...s, status: newStatus, lastUpdate: new Date() };
      }
      return s;
    }));
  };

  const handleGenerateReport = async () => {
    setGeneratingReport(true);
    const report = await generateDailyReport(events, sensors);
    setAiReport(report);
    setGeneratingReport(false);
  };

  const activeAlertsCount = sensors.filter(s => s.status === 'alert').length;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 font-sans flex">
      <Sidebar 
        currentView={currentView} 
        onChangeView={setCurrentView} 
        isMobileOpen={isMobileMenuOpen}
        closeMobile={() => setIsMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col md:ml-64 transition-all duration-300">
        {/* Header */}
        <header className="h-16 bg-slate-900/50 backdrop-blur-md border-b border-slate-800 sticky top-0 z-30 px-6 flex items-center justify-between">
            <button 
                onClick={() => setIsMobileMenuOpen(true)}
                className="md:hidden text-slate-400 hover:text-white"
            >
                <Menu />
            </button>

            <div className="flex-1 max-w-xl mx-4 hidden md:block">
                <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                    <input 
                        type="text" 
                        placeholder="Buscar log, câmera ou sensor..." 
                        className="w-full bg-slate-800 border-none rounded-full py-2 pl-10 pr-4 text-sm text-white focus:ring-2 focus:ring-blue-500"
                    />
                </div>
            </div>

            <div className="flex items-center gap-4">
                <button className="relative text-slate-400 hover:text-white transition-colors">
                    <Bell className="w-5 h-5" />
                    {activeAlertsCount > 0 && (
                        <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 rounded-full text-[10px] flex items-center justify-center text-white font-bold">
                            {activeAlertsCount}
                        </span>
                    )}
                </button>
            </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 p-6 overflow-y-auto">
            
            {/* ALERT BANNER */}
            {activeAlertsCount > 0 && (
                <div className="mb-6 bg-red-500/10 border border-red-500/50 rounded-lg p-4 flex items-center justify-between animate-pulse">
                    <div className="flex items-center gap-3">
                        <ShieldAlert className="w-6 h-6 text-red-500" />
                        <div>
                            <h3 className="text-red-400 font-bold">ALERTA DE SEGURANÇA ATIVO</h3>
                            <p className="text-sm text-red-300">Detectamos {activeAlertsCount} anomalias no sistema.</p>
                        </div>
                    </div>
                    <button 
                        onClick={() => setCurrentView('sensors')}
                        className="px-4 py-2 bg-red-500 text-white rounded-md text-sm font-bold hover:bg-red-600"
                    >
                        Verificar
                    </button>
                </div>
            )}

            {currentView === 'dashboard' && (
                <div className="space-y-8">
                    {/* Stats Row */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <div className="bg-slate-800 p-6 rounded-xl border border-slate-700 shadow-lg flex items-center justify-between">
                            <div>
                                <p className="text-slate-400 text-sm mb-1">Status do Sistema</p>
                                <h3 className={`text-xl font-bold ${activeAlertsCount > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                                    {activeAlertsCount > 0 ? 'ATENÇÃO REQUERIDA' : 'PROTEGIDO'}
                                </h3>
                            </div>
                            <div className={`p-3 rounded-lg ${activeAlertsCount > 0 ? 'bg-red-500/20' : 'bg-emerald-500/20'}`}>
                                {activeAlertsCount > 0 ? <AlertTriangle className="text-red-500" /> : <CheckCircle2 className="text-emerald-500" />}
                            </div>
                        </div>

                        <div className="bg-slate-800 p-6 rounded-xl border border-slate-700 shadow-lg flex items-center justify-between">
                            <div>
                                <p className="text-slate-400 text-sm mb-1">Dispositivos Online</p>
                                <h3 className="text-xl font-bold text-white">{sensors.length + cameras.length} / {sensors.length + cameras.length}</h3>
                            </div>
                            <div className="p-3 rounded-lg bg-blue-500/20">
                                <Cpu className="text-blue-500" />
                            </div>
                        </div>
                    </div>

                    {/* Quick Camera View */}
                    <CameraGrid cameras={cameras} />

                    {/* Recent Events Log */}
                    <div className="bg-slate-800 rounded-xl border border-slate-700 overflow-hidden">
                        <div className="p-4 border-b border-slate-700 flex justify-between items-center">
                            <h3 className="font-bold text-white">Últimos Eventos</h3>
                            <button 
                                onClick={() => setCurrentView('ai-report')} 
                                className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1"
                            >
                                <Cpu className="w-3 h-3" /> Gerar Relatório Completo
                            </button>
                        </div>
                        <div className="divide-y divide-slate-700">
                            {events.slice(0, 5).map(event => (
                                <div key={event.id} className="p-4 hover:bg-slate-700/50 transition-colors flex items-start gap-4">
                                    <div className={`mt-1 w-2 h-2 rounded-full ${
                                        event.type === 'critical' ? 'bg-red-500' : 
                                        event.type === 'warning' ? 'bg-amber-500' : 'bg-blue-500'
                                    }`}></div>
                                    <div className="flex-1">
                                        <p className="text-sm text-slate-200">{event.message}</p>
                                        <p className="text-xs text-slate-500 mt-1">{event.location} • {event.timestamp.toLocaleTimeString()}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {currentView === 'cameras' && <CameraGrid cameras={cameras} />}
            
            {currentView === 'sensors' && (
                <SensorDashboard sensors={sensors} onToggleSensor={handleToggleSensor} />
            )}

            {currentView === 'ai-report' && (
                <div className="max-w-3xl mx-auto space-y-6">
                    <div className="flex items-center justify-between">
                        <h2 className="text-2xl font-bold text-white">Inteligência de Segurança</h2>
                        <button 
                            onClick={handleGenerateReport}
                            disabled={generatingReport}
                            className="bg-blue-600 hover:bg-blue-500 text-white px-6 py-2 rounded-lg font-medium transition-colors flex items-center gap-2 disabled:opacity-50"
                        >
                            {generatingReport ? 'Analisando dados...' : 'Gerar Relatório Diário'}
                        </button>
                    </div>

                    <div className="bg-slate-800 p-8 rounded-2xl border border-slate-700 shadow-xl min-h-[300px]">
                        {aiReport ? (
                            <div className="prose prose-invert">
                                <h3 className="text-emerald-400 font-mono mb-4 text-lg">RELATÓRIO EXECUTIVO SENTINEL</h3>
                                <p className="whitespace-pre-line leading-relaxed text-slate-300">{aiReport}</p>
                                <div className="mt-8 pt-4 border-t border-slate-700 text-xs text-slate-500 flex justify-between">
                                    <span>ID: {Date.now().toString().slice(-8)}</span>
                                    <span>Gerado via Gemini 2.5 Flash</span>
                                </div>
                            </div>
                        ) : (
                            <div className="h-full flex flex-col items-center justify-center text-slate-500 space-y-4 py-12">
                                <Cpu className="w-16 h-16 opacity-20" />
                                <p>Nenhum relatório gerado hoje.</p>
                                <p className="text-sm">Clique no botão acima para consolidar os logs de segurança.</p>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {currentView === 'settings' && (
                <div className="flex flex-col items-center justify-center h-full text-slate-500">
                   <Settings className="w-16 h-16 mb-4 opacity-20" />
                   <h2 className="text-xl font-bold text-slate-400">Configurações</h2>
                   <p className="text-sm">Painel de administração (Simulado)</p>
                </div>
            )}

        </main>
      </div>
    </div>
  );
};

export default App;