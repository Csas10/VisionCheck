import { SecurityEvent, Sensor } from '../types';

interface GeminiApiResponse {
  text?: string;
  error?: string;
}

export const analyzeSecuritySnapshot = async (imageBase64: string): Promise<string> => {
  try {
    const response = await fetch('/api/gemini/analyze-snapshot', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        imageBase64,
        mimeType: 'image/jpeg',
      }),
    });

    const data: GeminiApiResponse = await response.json().catch(() => ({}));

    if (!response.ok) {
      return data.error || 'Erro ao conectar com o serviço de IA.';
    }

    return data.text || 'Não foi possível analisar a imagem.';
  } catch (error) {
    console.error('Error analyzing image:', error);
    return 'Erro ao conectar com o serviço de IA.';
  }
};

export const generateDailyReport = async (events: SecurityEvent[], sensors: Sensor[]): Promise<string> => {
  try {
    const response = await fetch('/api/gemini/daily-report', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        events: events.map((e) => ({
          type: e.type,
          time: e.timestamp instanceof Date ? e.timestamp.toLocaleTimeString() : String(e.timestamp),
          message: e.message,
          location: e.location,
        })),
        sensors: sensors.map((s) => ({
          name: s.name,
          location: s.location,
          status: s.status,
        })),
      }),
    });

    const data: GeminiApiResponse = await response.json().catch(() => ({}));

    if (!response.ok) {
      return data.error || 'Erro ao gerar relatório de IA.';
    }

    return data.text || 'Relatório indisponível.';
  } catch (error) {
    console.error('Error generating report:', error);
    return 'Erro ao gerar relatório de IA.';
  }
};