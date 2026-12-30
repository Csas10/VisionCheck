# Arquitetura e Fluxo de Dados — Sentinel AI

## 1. Visão arquitetural

```text
[ Navegador (React + TypeScript) ]
   |-- Webcam local (getUserMedia, controle explícito de start/stop)
   |-- Upload de imagem (validação MIME + <= 5 MB)
   |-- Vídeo curto (extração local de até 4 quadros em canvas, <= 15 MB / 30 s)
   |-- Gestão de ocorrências & relatórios (estado local em localStorage)
   |
   |  HTTP JSON (/api/*) — sem chave de API no navegador
   v
[ Servidor Express (server.ts) ]
   |-- GET  /api/health
   |-- POST /api/gemini/analyze-image         (rate limit + concorrência + validação de schema)
   |-- POST /api/gemini/analyze-video-frames  (até 4 quadros + timestamps explícitos)
   |-- POST /api/gemini/daily-report          (contagens reais + fallback determinístico)
   |
   |  @google/genai (somente servidor, GEMINI_API_KEY via process.env)
   v
[ API Gemini (modelo configurado: gemini-4-hydrogen) ]
```

## 2. Contratos de API no servidor

### `GET /api/health`
Retorna o diagnóstico real do servidor sem expor segredos:
- `geminiConfigurado`: booleano indicando se `GEMINI_API_KEY` válida está presente no processo.
- `modeloConfigurado`: identificador do modelo ativo (`gemini-4-hydrogen`).
- `autenticacaoAtiva`: `false` (explicitado no contrato).
- `persistenciaServidor`: `"memoria_temporaria"`.
- `limites`: limites de bytes, quadros, requisições por minuto e concorrência.
- `usoSessaoServidor`: contadores temporários da sessão do processo e última falha registrada.

### `POST /api/gemini/analyze-image`
- **Entrada**: `{ imageBase64, mimeType, origem, localizacao, nomeArquivo?, horarioCaptura?, resolucaoObservada? }`.
- **Validações**:
  - `mimeType` restrito a `image/jpeg`, `image/png`, `image/webp`.
  - Base64 validado e tamanho decodificado ≤ 5 MB.
  - Rate limit por IP (`12 req/min`) e concorrência máxima (`2` requisições simultâneas).
- **Validação de saída**:
  - Solicita JSON estruturado (`responseMimeType: "application/json"`, `responseSchema`).
  - Verifica presença e tipo de todos os campos obrigatórios (`descricaoObjetiva`, `sinaisObservados`, `evidenciasELimitacoes`, `grauIncerteza`, `explicacaoIncerteza`, `sugestaoAcao`).
  - Rejeita respostas contendo afirmações categóricas proibidas (ex.: `"ambiente seguro"`, `"100% seguro"`, `"sem nenhum risco"`), retornando `estado: "inconclusiva"` sem fabricar campos ausentes.

### `POST /api/gemini/analyze-video-frames`
- **Entrada**: `{ frames: [{ imageBase64, mimeType, timestampSec }], duracaoSec, nomeArquivo, localizacao }`.
- **Limites**: 1 a 4 quadros, até 2 MB por quadro (6 MB no total), duração até 30 s.
- **Método declarado**: análise de quadros isolados com horários explícitos; **não** constitui compreensão contínua de vídeo.

### `POST /api/gemini/daily-report`
- **Entrada**: listas separadas de `analises`, `ocorrencias` (filtrando `modo !== 'demonstracao'`), `falhasConhecidas`, `fontesUtilizadas`, `periodoInicio`, `periodoFim`, `resumoDemonstrativo` e flag `usarIa`.
- **Garantia determinística**: as contagens reais são sempre calculadas deterministicamente no servidor. Se `usarIa === false`, se a chave estiver ausente ou se a IA falhar, o servidor retorna um relatório completo em `modoGeracao: "deterministico"`.

## 3. Fluxo de privacidade e segurança

1. **Segredo isolado no servidor**: `GEMINI_API_KEY` nunca é injetada no bundle Vite (`dist/`) nem no HTML.
2. **Arquivos de ambiente fora do Git**: `.gitignore` bloqueia `.env`, `.env.*` e `*.local`, mantendo apenas `.env.example`.
3. **Sem imagens em logs ou armazenamento durável**: o servidor registra apenas códigos HTTP em erros e nunca grava `imageBase64` em disco ou logs; o cliente armazena apenas metadados textuais no `localStorage`.
4. **Sem perfilamento biométrico**: prompts proíbem identificação de identidade, biometria ou atribuição de intenção criminosa.
5. **Escopo de acesso**: sem autenticação de usuários neste MVP; obrigatório adicionar autenticação e controle de permissões antes de uso multiusuário ou exposição em rede.

## 4. Contratos preparados para evolução futura

### Ingestão de sensores físicos (pendente)
```http
POST /api/sensors/events
Authorization: Bearer <token-do-gateway>
Content-Type: application/json

{
  "sensorId": "porta_entrada_01",
  "tipo": "door",
  "estado": "open",
  "medidoEm": "2026-12-30T12:00:00Z",
  "origem": "mqtt_gateway"
}
```

### Integração de câmeras IP (pendente)
- Navegadores não consomem RTSP diretamente.
- Arquitetura recomendada: servidor de mídia local (MediaMTX ou FFmpeg) conectando-se à câmera IP em rede privada com credenciais protegidas no servidor e expondo stream WebRTC/WHEP ou HLS autenticado apenas a operadores autorizados.
