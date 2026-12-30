import React from 'react';
import {
  ClipboardList,
  FileText,
  LayoutDashboard,
  Radio,
  Shield,
  SlidersHorizontal,
  Video,
  X,
} from 'lucide-react';
import type { ViewState } from '../types';

interface SidebarProps {
  currentView: ViewState;
  onChangeView: (view: ViewState) => void;
  isMobileOpen: boolean;
  closeMobile: () => void;
  openIncidentsCount: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentView,
  onChangeView,
  isMobileOpen,
  closeMobile,
  openIncidentsCount,
}) => {
  const menuItems: { id: ViewState; label: string; icon: React.ComponentType<{ className?: string }>; count?: number }[] = [
    { id: 'dashboard', label: 'Visão Geral', icon: LayoutDashboard },
    { id: 'cameras', label: 'Câmeras e Análise', icon: Video },
    { id: 'incidents', label: 'Ocorrências', icon: ClipboardList, count: openIncidentsCount },
    { id: 'sensors', label: 'Sensores', icon: Radio },
    { id: 'reports', label: 'Relatórios', icon: FileText },
    { id: 'settings', label: 'Privacidade e Sistema', icon: SlidersHorizontal },
  ];

  return (
    <>
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-40 md:hidden"
          onClick={closeMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed top-0 left-0 z-50 h-screen w-64 bg-slate-950 border-r border-slate-800/90 transform transition-transform duration-200 ease-out ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full'
        } md:translate-x-0`}
      >
        <div className="h-full flex flex-col">
          <div className="h-16 flex items-center justify-between px-5 border-b border-slate-800/90">
            <div className="flex items-center gap-2.5">
              <Shield className="w-6 h-6 text-blue-500 shrink-0" />
              <span className="font-display text-base font-bold text-slate-100 tracking-tight whitespace-nowrap">
                Sentinel AI
              </span>
            </div>
            <button
              type="button"
              onClick={closeMobile}
              className="md:hidden p-1.5 text-slate-400 hover:text-slate-100"
              aria-label="Fechar menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Navegação principal">
            {menuItems.map((item) => {
              const active = currentView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onChangeView(item.id);
                    closeMobile();
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-600/15 text-blue-400 border border-blue-500/25'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <item.icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="text-xs font-mono tabular-nums text-amber-400">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-slate-800/90 space-y-1 text-xs">
            <p className="font-medium text-slate-300">Operação local (MVP)</p>
            <p className="text-slate-500">Sem autenticação · Dados no navegador</p>
          </div>
        </div>
      </aside>
    </>
  );
};