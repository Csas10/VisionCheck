import React from 'react';
import { Sensor } from '../types';
import { motion } from 'framer-motion'; // Using mock implementation if not available, but standard practice is just CSS or library. I'll stick to Tailwind transitions for simplicity.
import { DoorOpen, DoorClosed, Wind, Thermometer, Activity, Zap, Wifi } from 'lucide-react';

interface SensorDashboardProps {
  sensors: Sensor[];
  onToggleSensor: (id: string) => void;
}

const SensorIcon = ({ type, status }: { type: Sensor['type'], status: Sensor['status'] }) => {
  const color = status === 'alert' ? 'text-red-500' : status === 'active' ? 'text-blue-400' : 'text-slate-500';
  
  switch (type) {
    case 'door': return status === 'alert' ? <DoorOpen className={`w-8 h-8 ${color}`} /> : <DoorClosed className={`w-8 h-8 ${color}`} />;
    case 'window': return <Wind className={`w-8 h-8 ${color}`} />;
    case 'temperature': return <Thermometer className={`w-8 h-8 ${color}`} />;
    case 'motion': return <Activity className={`w-8 h-8 ${color}`} />;
    case 'smoke': return <Zap className={`w-8 h-8 ${color}`} />;
    default: return <Wifi className={`w-8 h-8 ${color}`} />;
  }
};

export const SensorDashboard: React.FC<SensorDashboardProps> = ({ sensors, onToggleSensor }) => {
  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold text-white flex items-center gap-2">
        <Activity className="w-6 h-6 text-emerald-400" />
        Status dos Sensores IoT
      </h2>
      
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
        {sensors.map((sensor) => (
          <div 
            key={sensor.id}
            onClick={() => onToggleSensor(sensor.id)}
            className={`
              relative p-6 rounded-xl border cursor-pointer transition-all duration-300
              flex flex-col items-center justify-center gap-4 text-center group
              ${sensor.status === 'alert' 
                ? 'bg-red-950/30 border-red-500/50 hover:bg-red-900/40' 
                : sensor.status === 'active'
                  ? 'bg-slate-800 border-emerald-500/30 hover:border-emerald-400'
                  : 'bg-slate-900/50 border-slate-700 hover:border-slate-600 grayscale opacity-70'}
            `}
          >
            {/* Connection Indicator */}
            <div className={`absolute top-3 right-3 w-2 h-2 rounded-full ${sensor.status === 'offline' ? 'bg-slate-600' : 'bg-green-500 animate-pulse'}`}></div>

            <div className={`
              p-4 rounded-full bg-slate-900/50 shadow-inner
              group-hover:scale-110 transition-transform duration-300
            `}>
              <SensorIcon type={sensor.type} status={sensor.status} />
            </div>

            <div>
              <h3 className="font-semibold text-slate-200">{sensor.name}</h3>
              <p className="text-xs text-slate-400 mt-1 uppercase tracking-wider">{sensor.location}</p>
            </div>

            <div className="flex items-center gap-2 text-xs">
               <span className={`px-2 py-0.5 rounded-full ${
                 sensor.status === 'alert' ? 'bg-red-500/20 text-red-400' :
                 sensor.status === 'active' ? 'bg-emerald-500/20 text-emerald-400' :
                 'bg-slate-700 text-slate-400'
               }`}>
                 {sensor.status === 'alert' ? 'ALERTA' : sensor.status === 'active' ? 'ATIVO' : 'INATIVO'}
               </span>
               {sensor.value && <span className="text-white font-mono">{sensor.value}</span>}
            </div>
            
            <p className="text-[10px] text-slate-500 absolute bottom-2">
               Atualizado: {sensor.lastUpdate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};