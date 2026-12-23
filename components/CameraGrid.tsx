import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Camera, AlertTriangle, ShieldCheck, Maximize2, Loader2, RefreshCw } from 'lucide-react';
import { analyzeSecuritySnapshot } from '../services/geminiService';
import { CameraFeed } from '../types';

interface CameraGridProps {
  cameras: CameraFeed[];
}

export const CameraGrid: React.FC<CameraGridProps> = ({ cameras }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState(false);

  // Initialize Webcam for the "Main" camera
  useEffect(() => {
    let stream: MediaStream | null = null;

    const startCamera = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setCameraError(false);
      } catch (err) {
        console.error("Error accessing webcam:", err);
        setCameraError(true);
      }
    };

    startCamera();

    return () => {
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  const handleAnalyze = useCallback(async () => {
    if (!videoRef.current || !canvasRef.current) return;

    setIsAnalyzing(true);
    setAnalysisResult(null);

    // Draw current video frame to canvas
    const context = canvasRef.current.getContext('2d');
    if (context) {
      canvasRef.current.width = videoRef.current.videoWidth;
      canvasRef.current.height = videoRef.current.videoHeight;
      context.drawImage(videoRef.current, 0, 0);

      // Get base64
      const base64Image = canvasRef.current.toDataURL('image/jpeg', 0.8).split(',')[1];
      
      const result = await analyzeSecuritySnapshot(base64Image);
      setAnalysisResult(result);
    }
    setIsAnalyzing(false);
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold text-white flex items-center gap-2">
          <Camera className="w-6 h-6 text-blue-400" />
          Monitoramento de Vídeo
        </h2>
        <span className="text-sm text-slate-400 animate-pulse flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-red-500"></span>
          AO VIVO
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Main Feed (Webcam) */}
        <div className="bg-slate-800 rounded-xl overflow-hidden border border-slate-700 shadow-lg relative group">
          <div className="absolute top-4 left-4 bg-black/60 backdrop-blur-sm px-3 py-1 rounded-md text-xs font-mono text-white z-10">
            CAM-01: PORTÃO PRINCIPAL
          </div>
          
          <div className="relative aspect-video bg-black flex items-center justify-center">
            {cameraError ? (
              <div className="text-slate-500 flex flex-col items-center">
                <AlertTriangle className="w-12 h-12 mb-2" />
                <p>Sinal da câmera perdido</p>
              </div>
            ) : (
              <video 
                ref={videoRef} 
                autoPlay 
                playsInline 
                muted 
                className="w-full h-full object-cover"
              />
            )}
            
            {/* Hidden canvas for snapshot */}
            <canvas ref={canvasRef} className="hidden" />
          </div>

          <div className="p-4 bg-slate-800 border-t border-slate-700 flex justify-between items-center">
            <div className="flex gap-2">
               <span className="text-xs text-green-400 flex items-center gap-1 bg-green-400/10 px-2 py-1 rounded">
                 <ShieldCheck className="w-3 h-3" /> Online
               </span>
               <span className="text-xs text-slate-400 flex items-center gap-1 bg-slate-700 px-2 py-1 rounded">
                 1080p HD
               </span>
            </div>
            
            <button 
              onClick={handleAnalyze}
              disabled={isAnalyzing || cameraError}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                isAnalyzing 
                  ? 'bg-blue-600/50 cursor-wait' 
                  : 'bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-900/20'
              }`}
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Analisando...
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  Analisar Ameaças (IA)
                </>
              )}
            </button>
          </div>

          {/* AI Result Overlay */}
          {analysisResult && (
            <div className="bg-slate-900/95 border-t border-blue-500/30 p-4 animate-in fade-in slide-in-from-bottom-4">
              <h3 className="text-blue-400 text-sm font-bold mb-1 flex items-center gap-2">
                <RefreshCw className="w-3 h-3" /> ANÁLISE DO SENTINEL
              </h3>
              <p className="text-slate-200 text-sm leading-relaxed">
                {analysisResult}
              </p>
            </div>
          )}
        </div>

        {/* Placeholder Cameras */}
        {cameras.filter(c => !c.isWebcam).map((cam) => (
          <div key={cam.id} className="bg-slate-800 rounded-xl overflow-hidden border border-slate-700 shadow-lg relative group opacity-80 hover:opacity-100 transition-opacity">
            <div className="absolute top-4 left-4 bg-black/60 backdrop-blur-sm px-3 py-1 rounded-md text-xs font-mono text-white z-10">
              {cam.id}: {cam.name.toUpperCase()}
            </div>
            <div className="absolute top-4 right-4 bg-red-500/20 backdrop-blur-sm p-1.5 rounded-md text-red-500 z-10">
              <AlertTriangle className="w-4 h-4" />
            </div>
            
            <div className="relative aspect-video bg-slate-900">
              <img 
                src={cam.thumbnailUrl} 
                alt={cam.name} 
                className="w-full h-full object-cover grayscale group-hover:grayscale-0 transition-all duration-500"
              />
               <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent opacity-60"></div>
            </div>

            <div className="p-4 flex justify-between items-center absolute bottom-0 w-full">
               <span className="text-xs text-slate-300">{cam.location}</span>
               <button className="text-slate-400 hover:text-white">
                 <Maximize2 className="w-4 h-4" />
               </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};