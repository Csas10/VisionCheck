export interface Sensor {
  id: string;
  name: string;
  type: 'door' | 'window' | 'motion' | 'temperature' | 'smoke';
  status: 'active' | 'inactive' | 'alert' | 'offline';
  value?: string | number;
  lastUpdate: Date;
  location: string;
}

export interface SecurityEvent {
  id: string;
  timestamp: Date;
  type: 'info' | 'warning' | 'critical';
  message: string;
  location: string;
  read: boolean;
}

export interface CameraFeed {
  id: string;
  name: string;
  status: 'online' | 'offline' | 'recording';
  location: string;
  isWebcam: boolean;
  thumbnailUrl?: string;
}

export type ViewState = 'dashboard' | 'cameras' | 'sensors' | 'settings' | 'ai-report';