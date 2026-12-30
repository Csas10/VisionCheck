import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  Film,
  Info,
  Loader2,
  Play,
  Square,
  Upload,
  Video,
  XCircle,
} from 'lucide-react';
import { analyzeImage, analyzeVideoFrames } from '../services/geminiService';
import type {
  CameraSource,
  Incident,
  VisualAnalysisRecord,
  WebcamRuntimeStatus,
} from '../types';
import { AnalysisResultPanel } from './AnalysisResultPanel';

interface CameraGridProps {
  cameras: CameraSource[];
  analyses: VisualAnalysisRecord[];
  incidents: Incident[];
  webcamStatus: WebcamRuntimeStatus;
  onWebcamStatusChange: (status: WebcamRuntimeStatus) => void;
  onNewAnalysis: (record: VisualAnalysisRecord) => void;
  onCreateIncidentFromAnalysis: (analysis: VisualAnalysisRecord) => void;
  onNavigateToIncidents: () => void;
}

type InputTab = 'webcam' | 'upload_image' | 'upload_video';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_VIDEO_BYTES = 15 * 1024 * 1024;
const MAX_VIDEO_DURATION_SEC = 30;
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm'];
const VIDEO_SAMPLE_FRACTIONS = [0.15, 0.4, 0.65, 0.88];

interface SampledPreviewFrame {
  timestampSec: number;
  dataUrl: string;
  imageBase64: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const CameraGrid: React.FC<CameraGridProps> = ({
  cameras,
  analyses,
  incidents,
  webcamStatus,
  onWebcamStatusChange,
  onNewAnalysis,
  onCreateIncidentFromAnalysis,
  onNavigateToIncidents,
}) => {
  const [activeTab, setActiveTab] = useState<InputTab>('webcam');
  const [selectedAnalysis, setSelectedAnalysis] = useState<VisualAnalysisRecord | null>(
    analyses[0] ?? null
  );
  const [locationInput, setLocationInput] = useState<string>('Entrada principal');

  // Webcam refs & state
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [lastCaptureMeta, setLastCaptureMeta] = useState<{
    horario: string;
    resolucao: string;
  } | null>(null);

  // Upload image state
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(null);
  const [uploadedBase64, setUploadedBase64] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Upload short video state
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoDurationSec, setVideoDurationSec] = useState<number | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [isSamplingVideo, setIsSamplingVideo] = useState(false);
  const [sampledFrames, setSampledFrames] = useState<SampledPreviewFrame[]>([]);

  // Keep selected analysis synced when history is cleared externally
  useEffect(() => {
    if (analyses.length === 0) {
      setSelectedAnalysis(null);
    } else if (selectedAnalysis && !analyses.some((a) => a.id === selectedAnalysis.id)) {
      setSelectedAnalysis(analyses[0]);
    }
  }, [analyses, selectedAnalysis]);

  const stopWebcamTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    onWebcamStatusChange({
      state: 'inativa',
      resolution: null,
      deviceLabel: null,
      errorMessage: null,
      lastActiveAt: webcamStatus.lastActiveAt,
    });
  }, [onWebcamStatusChange, webcamStatus.lastActiveAt]);

  // Libera trilhas de vídeo e ObjectURLs ao desmontar
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (uploadedPreviewUrl) {
        URL.revokeObjectURL(uploadedPreviewUrl);
      }
    };
  }, [uploadedPreviewUrl]);

  const handleStartWebcam = async () => {
    setAnalysisError(null);

    if (!window.isSecureContext) {
      onWebcamStatusChange({
        state: 'contexto_inseguro',
        resolution: null,
        deviceLabel: null,
        errorMessage:
          'O navegador bloqueia acesso à webcam fora de um contexto seguro (HTTPS ou localhost).',
        lastActiveAt: null,
      });
      return;
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      onWebcamStatusChange({
        state: 'indisponivel',
        resolution: null,
        deviceLabel: null,
        errorMessage: 'API getUserMedia indisponível neste navegador ou dispositivo.',
        lastActiveAt: null,
      });
      return;
    }

    onWebcamStatusChange({
      state: 'iniciando',
      resolution: null,
      deviceLabel: null,
      errorMessage: null,
      lastActiveAt: null,
    });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
      streamRef.current = stream;

      const videoTrack = stream.getVideoTracks()[0];
      const trackSettings = videoTrack?.getSettings();
      const initialRes =
        trackSettings?.width && trackSettings?.height
          ? `${trackSettings.width}×${trackSettings.height}`
          : null;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }

      if (videoTrack) {
        videoTrack.onended = () => {
          streamRef.current = null;
          onWebcamStatusChange({
            state: 'indisponivel',
            resolution: null,
            deviceLabel: null,
            errorMessage: 'A trilha da câmera foi interrompida pelo sistema ou dispositivo.',
            lastActiveAt: new Date().toISOString(),
          });
        };
      }

      onWebcamStatusChange({
        state: 'disponivel',
        resolution: initialRes,
        deviceLabel: videoTrack?.label || 'Câmera local autorizada',
        errorMessage: null,
        lastActiveAt: new Date().toISOString(),
      });
    } catch (err) {
      const errorName = err instanceof DOMException ? err.name : '';
      if (errorName === 'NotAllowedError' || errorName === 'PermissionDeniedError') {
        onWebcamStatusChange({
          state: 'permissao_negada',
          resolution: null,
          deviceLabel: null,
          errorMessage:
            'Permissão negada pelo usuário ou navegador. Autorize o acesso à câmera nas configurações do navegador para continuar.',
          lastActiveAt: null,
        });
      } else {
        onWebcamStatusChange({
          state: 'indisponivel',
          resolution: null,
          deviceLabel: null,
          errorMessage:
            'Nenhuma câmera acessível foi encontrada ou o dispositivo está ocupado por outro aplicativo.',
          lastActiveAt: null,
        });
      }
    }
  };

  const handleVideoLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;
    const realResolution = `${video.videoWidth}×${video.videoHeight}`;
    if (webcamStatus.state === 'disponivel' && webcamStatus.resolution !== realResolution) {
      onWebcamStatusChange({
        ...webcamStatus,
        resolution: realResolution,
      });
    }
  };

  const handleCancelOngoing = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsAnalyzing(false);
  };

  const handleCaptureAndAnalyzeWebcam = useCallback(async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const track = streamRef.current?.getVideoTracks()[0];

    if (
      !video ||
      !canvas ||
      !track ||
      track.readyState !== 'live' ||
      video.readyState < 2 ||
      video.videoWidth === 0 ||
      video.videoHeight === 0
    ) {
      setAnalysisError('Nenhum quadro válido está disponível na webcam para captura.');
      return;
    }

    const context = canvas.getContext('2d');
    if (!context) {
      setAnalysisError('Não foi possível preparar o quadro para captura no navegador.');
      return;
    }

    setAnalysisError(null);
    setIsAnalyzing(true);

    const width = video.videoWidth;
    const height = video.videoHeight;
    canvas.width = width;
    canvas.height = height;
    context.drawImage(video, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    const base64Image = dataUrl.split(',')[1] || '';
    const captureTime = new Date().toISOString();
    const resolucao = `${width}×${height}`;
    setLastCaptureMeta({ horario: captureTime, resolucao });

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const result = await analyzeImage({
      imageBase64: base64Image,
      mimeType: 'image/jpeg',
      origem: 'webcam',
      localizacao: locationInput.trim() || 'Webcam local',
      horarioCaptura: captureTime,
      resolucaoObservada: resolucao,
      signal: controller.signal,
    });

    if (result.analysis) {
      onNewAnalysis(result.analysis);
      setSelectedAnalysis(result.analysis);
    }
    if (result.error) {
      setAnalysisError(result.error);
    }
    setIsAnalyzing(false);
  }, [locationInput, onNewAnalysis]);

  const handleImageFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    setAnalysisError(null);

    const file = event.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setUploadedFile(null);
      setUploadedBase64(null);
      if (uploadedPreviewUrl) URL.revokeObjectURL(uploadedPreviewUrl);
      setUploadedPreviewUrl(null);
      setUploadError('Tipo de arquivo não suportado. Envie apenas imagens JPEG, PNG ou WebP.');
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      setUploadedFile(null);
      setUploadedBase64(null);
      if (uploadedPreviewUrl) URL.revokeObjectURL(uploadedPreviewUrl);
      setUploadedPreviewUrl(null);
      setUploadError(
        `Arquivo acima do limite de 5 MB (${formatBytes(file.size)}). Escolha uma imagem menor.`
      );
      return;
    }

    if (uploadedPreviewUrl) {
      URL.revokeObjectURL(uploadedPreviewUrl);
    }
    const preview = URL.createObjectURL(file);
    setUploadedFile(file);
    setUploadedPreviewUrl(preview);

    const reader = new FileReader();
    reader.onload = () => {
      const resultStr = typeof reader.result === 'string' ? reader.result : '';
      const base64 = resultStr.split(',')[1] || '';
      setUploadedBase64(base64);
    };
    reader.onerror = () => {
      setUploadError('Falha ao ler o arquivo selecionado no navegador.');
      setUploadedBase64(null);
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyzeUploadedImage = async () => {
    if (!uploadedFile || !uploadedBase64) {
      setUploadError('Selecione uma imagem válida antes de solicitar a análise.');
      return;
    }

    setAnalysisError(null);
    setIsAnalyzing(true);
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const result = await analyzeImage({
      imageBase64: uploadedBase64,
      mimeType: uploadedFile.type,
      origem: 'imagem_enviada',
      nomeArquivo: uploadedFile.name,
      localizacao: locationInput.trim() || 'Imagem enviada pelo operador',
      horarioCaptura: uploadedFile.lastModified
        ? new Date(uploadedFile.lastModified).toISOString()
        : null,
      signal: controller.signal,
    });

    if (result.analysis) {
      onNewAnalysis(result.analysis);
      setSelectedAnalysis(result.analysis);
    }
    if (result.error) {
      setAnalysisError(result.error);
    }
    setIsAnalyzing(false);
  };

  const extractSampledFramesFromVideo = async (file: File): Promise<void> => {
    setVideoError(null);
    setSampledFrames([]);
    setVideoDurationSec(null);
    setIsSamplingVideo(true);

    const objectUrl = URL.createObjectURL(file);
    const tempVideo = document.createElement('video');
    tempVideo.muted = true;
    tempVideo.playsInline = true;
    tempVideo.preload = 'auto';
    tempVideo.src = objectUrl;

    try {
      await new Promise<void>((resolve, reject) => {
        tempVideo.onloadedmetadata = () => resolve();
        tempVideo.onerror = () => reject(new Error('Não foi possível decodificar o vídeo neste navegador.'));
      });

      const duration = tempVideo.duration;
      if (!Number.isFinite(duration) || duration <= 0) {
        throw new Error('Não foi possível determinar a duração do vídeo.');
      }
      if (duration > MAX_VIDEO_DURATION_SEC) {
        throw new Error(
          `Vídeo acima do limite de ${MAX_VIDEO_DURATION_SEC} segundos (${duration.toFixed(1)}s). Envie um trecho mais curto.`
        );
      }

      setVideoDurationSec(duration);

      const targetTimes =
        duration < 2
          ? [Number((duration / 2).toFixed(1))]
          : VIDEO_SAMPLE_FRACTIONS.map((f) => Number((duration * f).toFixed(1)));

      const canvas = document.createElement('canvas');
      const maxWidth = 960;
      const scale = tempVideo.videoWidth > maxWidth ? maxWidth / tempVideo.videoWidth : 1;
      canvas.width = Math.max(1, Math.round(tempVideo.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(tempVideo.videoHeight * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Contexto gráfico indisponível para amostragem de quadros.');
      }

      const extracted: SampledPreviewFrame[] = [];
      for (const t of targetTimes) {
        await new Promise<void>((resolve, reject) => {
          const handleSeeked = () => {
            tempVideo.removeEventListener('seeked', handleSeeked);
            tempVideo.removeEventListener('error', handleErr);
            resolve();
          };
          const handleErr = () => {
            tempVideo.removeEventListener('seeked', handleSeeked);
            tempVideo.removeEventListener('error', handleErr);
            reject(new Error(`Falha ao extrair o quadro em ${t}s.`));
          };
          tempVideo.addEventListener('seeked', handleSeeked);
          tempVideo.addEventListener('error', handleErr);
          tempVideo.currentTime = Math.min(Math.max(0, t), Math.max(0, duration - 0.1));
        });

        ctx.drawImage(tempVideo, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        const base64 = dataUrl.split(',')[1] || '';
        extracted.push({
          timestampSec: t,
          dataUrl,
          imageBase64: base64,
        });
      }

      setSampledFrames(extracted);
    } catch (err) {
      setVideoFile(null);
      setSampledFrames([]);
      setVideoError(err instanceof Error ? err.message : 'Erro ao preparar o vídeo.');
    } finally {
      URL.revokeObjectURL(objectUrl);
      setIsSamplingVideo(false);
    }
  };

  const handleVideoFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    setVideoError(null);
    setAnalysisError(null);
    const file = event.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_VIDEO_TYPES.includes(file.type)) {
      setVideoFile(null);
      setSampledFrames([]);
      setVideoError('Formato de vídeo não suportado. Utilize MP4 ou WebM.');
      return;
    }

    if (file.size > MAX_VIDEO_BYTES) {
      setVideoFile(null);
      setSampledFrames([]);
      setVideoError(
        `Vídeo acima do limite de 15 MB (${formatBytes(file.size)}). Escolha um arquivo menor.`
      );
      return;
    }

    setVideoFile(file);
    void extractSampledFramesFromVideo(file);
  };

  const handleAnalyzeSampledVideo = async () => {
    if (!videoFile || !videoDurationSec || sampledFrames.length === 0) {
      setVideoError('Selecione um vídeo curto válido e aguarde a amostragem dos quadros.');
      return;
    }

    setAnalysisError(null);
    setIsAnalyzing(true);
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const result = await analyzeVideoFrames({
      frames: sampledFrames.map((f) => ({
        imageBase64: f.imageBase64,
        mimeType: 'image/jpeg',
        timestampSec: f.timestampSec,
      })),
      duracaoSec: videoDurationSec,
      nomeArquivo: videoFile.name,
      localizacao: locationInput.trim() || 'Vídeo curto enviado',
      signal: controller.signal,
    });

    if (result.analysis) {
      onNewAnalysis(result.analysis);
      setSelectedAnalysis(result.analysis);
    }
    if (result.error) {
      setAnalysisError(result.error);
    }
    setIsAnalyzing(false);
  };

  const webcamStateText: Record<WebcamRuntimeStatus['state'], string> = {
    inativa: 'Câmera parada (aguardando autorização do operador)',
    iniciando: 'Solicitando acesso à câmera...',
    disponivel: 'Câmera local ativa',
    permissao_negada: 'Permissão negada',
    indisponivel: 'Câmera indisponível',
    contexto_inseguro: 'Contexto inseguro (requer HTTPS ou localhost)',
  };

  const demoCameras = cameras.filter((c) => c.kind === 'demonstracao_nao_conectada');

  return (
    <div className="space-y-8">
      {/* Cabeçalho e seletor de fonte real */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">
            Fontes visuais e análise sob demanda
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            A análise de IA é executada exclusivamente por solicitação manual do operador e enviada ao servidor local.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setActiveTab('webcam')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'webcam'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            Webcam local
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('upload_image')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'upload_image'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            Enviar imagem
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('upload_video')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'upload_video'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            Vídeo curto
          </button>
        </div>
      </div>

      {/* Área principal da fonte selecionada */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-xl overflow-hidden">
        {/* Barra de contexto da localização e privacidade */}
        <div className="px-6 py-4 border-b border-slate-800 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <label htmlFor="local-input" className="text-xs text-slate-400 whitespace-nowrap">
              Ambiente / Local:
            </label>
            <input
              id="local-input"
              type="text"
              value={locationInput}
              onChange={(e) => setLocationInput(e.target.value)}
              maxLength={80}
              placeholder="Ex.: Entrada principal, Corredor..."
              className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>
          <p className="text-xs text-slate-400 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            Envio externo ao provedor Gemini somente após clique explícito. Imagens não são gravadas em disco.
          </p>
        </div>

        {/* TAB 1: WEBCAM LOCAL */}
        {activeTab === 'webcam' && (
          <div className="p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-400">
                <span className="font-medium text-slate-200">Fonte real: Webcam do navegador</span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    webcamStatus.state === 'disponivel'
                      ? 'text-emerald-400 font-medium'
                      : webcamStatus.state === 'permissao_negada' ||
                          webcamStatus.state === 'indisponivel' ||
                          webcamStatus.state === 'contexto_inseguro'
                        ? 'text-amber-400 font-medium'
                        : 'text-slate-400'
                  }
                >
                  {webcamStateText[webcamStatus.state]}
                </span>
                {webcamStatus.resolution && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-300">
                      Resolução real: {webcamStatus.resolution}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                {webcamStatus.state === 'disponivel' ? (
                  <button
                    type="button"
                    onClick={stopWebcamTracks}
                    className="px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Square className="w-3.5 h-3.5 text-rose-400" />
                    Encerrar câmera
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStartWebcam}
                    disabled={webcamStatus.state === 'iniciando'}
                    className="px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {webcamStatus.state === 'iniciando' ? 'Iniciando...' : 'Iniciar câmera'}
                  </button>
                )}
              </div>
            </div>

            <div className="relative aspect-video bg-slate-950 border border-slate-800 rounded-lg overflow-hidden flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                onLoadedMetadata={handleVideoLoadedMetadata}
                className={`w-full h-full object-contain ${
                  webcamStatus.state === 'disponivel' ? 'block' : 'hidden'
                }`}
              />

              {webcamStatus.state !== 'disponivel' && (
                <div className="p-6 text-center max-w-md space-y-2">
                  <CameraOff className="w-10 h-10 text-slate-600 mx-auto" />
                  <p className="text-sm font-medium text-slate-200">
                    {webcamStateText[webcamStatus.state]}
                  </p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {webcamStatus.errorMessage ||
                      'Clique em "Iniciar câmera" para solicitar permissão do navegador. O acesso exige contexto seguro (HTTPS ou localhost).'}
                  </p>
                </div>
              )}

              <canvas ref={canvasRef} className="hidden" />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
              <div className="text-xs text-slate-400">
                {lastCaptureMeta ? (
                  <span className="font-mono tabular-nums">
                    Última captura manual: {new Date(lastCaptureMeta.horario).toLocaleTimeString('pt-BR')} ·{' '}
                    {lastCaptureMeta.resolucao}
                  </span>
                ) : (
                  <span>
                    A câmera não envia quadros automaticamente. Somente a captura manual dispara a análise.
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isAnalyzing && (
                  <button
                    type="button"
                    onClick={handleCancelOngoing}
                    className="px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Cancelar
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCaptureAndAnalyzeWebcam}
                  disabled={webcamStatus.state !== 'disponivel' || isAnalyzing}
                  className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-white rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Analisando quadro...
                    </>
                  ) : (
                    <>
                      <Camera className="w-4 h-4" />
                      Capturar quadro e analisar (IA)
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: ENVIAR IMAGEM LOCAL */}
        {activeTab === 'upload_image' && (
          <div className="p-6 space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Selecionar imagem local para conferência
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Formatos aceitos: JPEG, PNG ou WebP · Tamanho máximo: 5 MB.
                  </p>
                </div>

                <label className="block border border-dashed border-slate-700 hover:border-blue-500/70 rounded-lg p-6 text-center cursor-pointer transition-colors bg-slate-950/60">
                  <Upload className="w-6 h-6 text-slate-400 mx-auto mb-2" />
                  <span className="text-xs font-medium text-slate-200 block">
                    {uploadedFile ? uploadedFile.name : 'Clique para escolher uma imagem do dispositivo'}
                  </span>
                  <span className="text-xs text-slate-500 mt-1 block">
                    {uploadedFile
                      ? `${uploadedFile.type} · ${formatBytes(uploadedFile.size)}`
                      : 'A imagem só será enviada ao servidor após confirmação abaixo.'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleImageFileSelect}
                    className="sr-only"
                  />
                </label>

                {uploadError && (
                  <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-800/60 rounded-lg px-3.5 py-2.5 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{uploadError}</span>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAnalyzeUploadedImage}
                    disabled={!uploadedBase64 || isAnalyzing}
                    className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-white rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap"
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Enviando para análise...
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4" />
                        Enviar imagem para análise (IA)
                      </>
                    )}
                  </button>
                  {isAnalyzing && (
                    <button
                      type="button"
                      onClick={handleCancelOngoing}
                      className="px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg transition-colors"
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              </div>

              <div className="aspect-video bg-slate-950 border border-slate-800 rounded-lg overflow-hidden flex items-center justify-center">
                {uploadedPreviewUrl ? (
                  <img
                    src={uploadedPreviewUrl}
                    alt="Pré-visualização da imagem selecionada"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <p className="text-xs text-slate-500 px-4 text-center">
                    Pré-visualização local aparecerá aqui antes do envio.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: VÍDEO CURTO (AMOSTRAGEM DE QUADROS) */}
        {activeTab === 'upload_video' && (
          <div className="p-6 space-y-5">
            <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-4 text-xs text-slate-300 space-y-1">
              <p className="font-medium text-slate-100">
                Método explícito: amostragem de até 4 quadros isolados (não é monitoramento contínuo)
              </p>
              <p className="text-slate-400">
                Formatos: MP4 ou WebM · Máximo: 15 MB e 30 segundos. O navegador extrai até 4 quadros espaçados com seus horários exatos e envia somente esses quadros para análise. Eventos que ocorram entre os quadros amostrados podem não ser detectados.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <label className="flex-1 border border-dashed border-slate-700 hover:border-blue-500/70 rounded-lg p-4 text-center cursor-pointer transition-colors bg-slate-950/60">
                <Film className="w-5 h-5 text-slate-400 mx-auto mb-1.5" />
                <span className="text-xs font-medium text-slate-200 block">
                  {videoFile
                    ? `${videoFile.name} (${formatBytes(videoFile.size)}${videoDurationSec ? ` · ${videoDurationSec.toFixed(1)}s` : ''})`
                    : 'Selecionar vídeo curto (MP4 / WebM · até 30s e 15 MB)'}
                </span>
                <input
                  type="file"
                  accept="video/mp4,video/webm"
                  onChange={handleVideoFileSelect}
                  className="sr-only"
                />
              </label>

              <div className="flex items-center gap-2 shrink-0">
                {isAnalyzing && (
                  <button
                    type="button"
                    onClick={handleCancelOngoing}
                    className="px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Cancelar
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAnalyzeSampledVideo}
                  disabled={sampledFrames.length === 0 || isSamplingVideo || isAnalyzing}
                  className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-white rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Analisando quadros...
                    </>
                  ) : (
                    <>
                      <Film className="w-4 h-4" />
                      Analisar {sampledFrames.length || 0} quadro(s) amostrados
                    </>
                  )}
                </button>
              </div>
            </div>

            {isSamplingVideo && (
              <p className="text-xs text-slate-400 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Extraindo quadros amostrados localmente no navegador...
              </p>
            )}

            {videoError && (
              <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-800/60 rounded-lg px-3.5 py-2.5 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{videoError}</span>
              </div>
            )}

            {sampledFrames.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {sampledFrames.map((frame, index) => (
                  <div
                    key={`${frame.timestampSec}-${index}`}
                    className="bg-slate-950 border border-slate-800 rounded-lg overflow-hidden"
                  >
                    <img
                      src={frame.dataUrl}
                      alt={`Quadro amostrado ${index + 1} em ${frame.timestampSec}s`}
                      className="w-full aspect-video object-cover"
                    />
                    <div className="px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-400 flex justify-between">
                      <span>Quadro #{index + 1}</span>
                      <span>{frame.timestampSec.toFixed(1)}s</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {analysisError && (
          <div className="px-6 pb-5">
            <div className="text-xs text-amber-200 bg-amber-950/30 border border-amber-800/60 rounded-lg px-4 py-3 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{analysisError}</span>
            </div>
          </div>
        )}
      </div>

      {/* Resultado estruturado da análise e histórico */}
      <AnalysisResultPanel
        analysis={selectedAnalysis}
        history={analyses}
        incidents={incidents}
        onSelectAnalysis={setSelectedAnalysis}
        onCreateIncidentFromAnalysis={onCreateIncidentFromAnalysis}
        onRetry={
          activeTab === 'webcam'
            ? handleCaptureAndAnalyzeWebcam
            : activeTab === 'upload_image'
              ? handleAnalyzeUploadedImage
              : handleAnalyzeSampledVideo
        }
        canRetry={
          (activeTab === 'webcam' && webcamStatus.state === 'disponivel') ||
          (activeTab === 'upload_image' && Boolean(uploadedBase64)) ||
          (activeTab === 'upload_video' && sampledFrames.length > 0)
        }
        onNavigateToIncidents={onNavigateToIncidents}
      />

      {/* Outras câmeras: claramente identificadas como demonstração / integração pendente */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              Câmeras cadastradas (integração pendente · modo demonstração)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Estes pontos não possuem transmissão ativa nem gravação. Câmeras IP (RTSP/ONVIF) exigem gateway de mídia no servidor e não são consumidas diretamente pelo navegador.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {demoCameras.map((cam) => (
            <div
              key={cam.id}
              className="bg-slate-900/70 border border-slate-800 rounded-xl p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-200">{cam.name}</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {cam.id} · {cam.location}
                  </p>
                </div>
                <Video className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
              </div>

              <div className="aspect-video bg-slate-950 border border-slate-800/80 rounded-lg flex flex-col items-center justify-center p-4 text-center space-y-1.5">
                <CameraOff className="w-6 h-6 text-slate-600" />
                <p className="text-xs font-medium text-slate-300">
                  Demonstração · Sem transmissão real
                </p>
                <p className="text-xs text-slate-500">
                  {cam.protocoloPrevisto || 'Integração não configurada'}
                </p>
              </div>

              <p className="text-xs text-slate-400 leading-relaxed">{cam.observacao}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};