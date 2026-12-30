# Sentinel AI — Protótipo Operacional de Monitoramento Visual e Ocorrências

Aplicação full-stack (React + TypeScript + Express + `@google/genai`) voltada ao apoio operacional na observação de fontes visuais, organização de ocorrências e geração de relatórios auditáveis.

> **Aviso operacional obrigatório:** O Sentinel AI apoia a conferência humana. Ele **não** substitui sistemas certificados de alarme, detecção de incêndio, CFTV profissional ou atendimento de emergência, e **não** confirma ocorrências automaticamente a partir de uma única imagem.

---

## 1. O que está implementado vs. o que é demonstrativo ou pendente

### Funcionalidades reais implementadas
- **Webcam local autorizada (`getUserMedia`)**: início/encerramento sob comando do operador, detecção de permissão negada, contexto inseguro e indisponibilidade, exibição da resolução real reportada pelo navegador, liberação de trilhas ao encerrar/sair e captura manual somente com quadro válido.
- **Envio de imagem local**: validação de formato (`JPEG`, `PNG`, `WebP`) e tamanho (até `5 MB`), pré-visualização local e envio ao servidor somente após ação explícita do operador.
- **Análise de vídeo curto por amostragem de quadros**: aceita `MP4`/`WebM` (até `15 MB` e `30 s`), extrai no navegador até 4 quadros espaçados com horários exatos e permite cancelamento (`AbortController`). Deixa explícito que **não** se trata de monitoramento contínuo de vídeo.
- **Análise visual estruturada no servidor (`POST /api/gemini/analyze-image` e `POST /api/gemini/analyze-video-frames`)**: usa `gemini-4-hydrogen` via `@google/genai` exclusivamente no servidor Express, com schema JSON estrito, rejeição de respostas incompletas ou com afirmação categórica de `"ambiente seguro"`, classificação qualitativa de incerteza (sem percentuais inventados), rate limit (`12 req/min`) e limite de concorrência (`2` análises simultâneas).
- **Gestão de ocorrências**: criação manual ou conversão explícita a partir de uma análise, filtros por estado/origem/busca, atualização de estado (`aberta`, `em_analise`, `resolvida`, `descartada`), observações do operador, linha do tempo e proteção contra duplicações evidentes.
- **Relatórios operacionais (`POST /api/gemini/daily-report`)**: separa contagens reais de dados demonstrativos, oferece geração determinística sem IA e fallback determinístico automático quando a IA estiver indisponível, com exportação em `.md` e `.json`.
- **Diagnóstico, privacidade e controle de dados (`GET /api/health`)**: exibe estado da chave de API (sem expô-la), limites ativos, contadores temporários do servidor, exportação `.json` e exclusão dos dados salvos no navegador.

### Funcionalidades demonstrativas ou pendentes
- **Câmeras adicionais (`CAM-DEMO-02`, `CAM-DEMO-03`, `CAM-DEMO-04`)**: marcadas explicitamente como demonstração sem transmissão nem gravação (câmeras IP RTSP/ONVIF exigem gateway de mídia no servidor).
- **Sensores do ambiente**: três pontos simulados em memória (incluindo um com leitura propositalmente antiga para demonstrar detecção de dado desatualizado) e dois pontos marcados como não configurados/indisponíveis. Não há hardware IoT físico integrado.
- **Persistência durável**: **não implementada**. Os registros ficam apenas no `localStorage` do navegador local e os contadores do servidor ficam em memória temporária.
- **Autenticação, perfis e notificações externas**: **não implementadas** neste MVP (operação local de operador único; sem envio de SMS, e-mail, webhook externo ou acionamento de sirene).

---

## 2. Pré-requisitos e execução

- **Node.js 22+** (testado com `v22.23.5`, que suporta execução direta de `server.ts` em produção via `node server.ts`).
- Chave `GEMINI_API_KEY` configurada somente no servidor (em **Settings > Secrets** no AI Studio ou em `.env` local não versionado).

### Comandos

```bash
# 1. Instalar dependências
npm install

# 2. Verificar tipos TypeScript
npm run lint

# 3. Executar em desenvolvimento (Express + Vite middleware na porta 3000)
npm run dev

# 4. Gerar build de produção do frontend (dist/)
npm run build

# 5. Executar servidor em produção servindo dist/
NODE_ENV=production npm start
```

### Configuração segura da chave de IA
1. Copie `.env.example` para `.env` apenas em ambiente local e preencha `GEMINI_API_KEY`.
2. No AI Studio, configure `GEMINI_API_KEY` pelo painel **Settings > Secrets** (injetada no ambiente do servidor).
3. Nunca versione `.env` ou `.env.local` (ambos estão listados em `.gitignore`) e nunca exponha chaves em variáveis `VITE_*` ou código cliente.
4. O aplicativo não exibe campos de UI para digitar chaves de API.

---

## 3. Procedimento prático de operação (8 etapas)

1. **Iniciar a aplicação**: acesse a interface na porta `3000` (via HTTPS ou `localhost` para habilitar a webcam).
2. **Verificar fontes e diagnóstico**: em **Visão Geral** ou **Privacidade e Sistema**, confirme se `/api/health` responde `Servidor pronto` e quais fontes são reais vs. demonstrativas.
3. **Autorizar a webcam (opcional)**: abra **Câmeras e Análise → Webcam local** e clique em **Iniciar câmera**. Confirme a permissão no navegador e observe a resolução real exibida.
4. **Capturar ou enviar mídia**:
   - Na webcam ativa, informe o ambiente/local e clique em **Capturar quadro e analisar (IA)**; ou
   - Na aba **Enviar imagem**, selecione um arquivo `JPEG`/`PNG`/`WebP` (≤ 5 MB), confira a pré-visualização e clique em **Enviar imagem para análise (IA)**; ou
   - Na aba **Vídeo curto**, selecione um `MP4`/`WebM` (≤ 15 MB e ≤ 30 s), aguarde a amostragem dos quadros e clique em **Analisar quadros amostrados**.
5. **Interpretar a análise estruturada**: leia separadamente a descrição objetiva, os sinais listados como hipóteses, o grau qualitativo de incerteza e as limitações. Faça conferência humana antes de concluir qualquer fato.
6. **Registrar e acompanhar ocorrência**: se o sinal exigir acompanhamento, clique em **Registrar ocorrência a partir desta análise** (ou crie manualmente em **Ocorrências**). Atualize o estado para `Em análise`, registre observações da verificação local e encerre como `Resolvida` ou `Descartada`.
7. **Consultar e exportar relatório**: em **Relatórios**, gere um relatório determinístico (sem IA) ou com resumo assistido por IA e exporte em `.md` ou `.json`.
8. **Encerrar a câmera e a sessão**: clique em **Encerrar câmera** para liberar o hardware imediatamente. Se desejar apagar os dados salvos no navegador, acesse **Privacidade e Sistema → Limpar tudo**.

### Exemplo prático ilustrativo *(dados meramente demonstrativos)*
> **Nota:** o cenário abaixo é uma ilustração demonstrativa do fluxo operacional e não representa um evento real.
1. Operador abre o painel em `https://...` e verifica em **Visão Geral** que `0 ocorrências pendentes` e `Servidor pronto (gemini-4-hydrogen)` aparecem ativos.
2. Operador acessa **Câmeras e Análise → Enviar imagem**, informa local `"Portão lateral"`, seleciona `portao_exemplo.jpg` (320 KB) e confirma **Enviar imagem para análise (IA)**.
3. O servidor valida o arquivo, consulta o modelo e retorna o parecer `anl_demo01` (`estado: concluida`), descrevendo `"Portão metálico parcialmente entreaberto em área externa com iluminação noturna reduzida"`, listando o sinal hipotético `"Porta ou janela aparentemente aberta (requer conferência humana)"` e incerteza `"moderada"` devido à baixa iluminação.
4. O operador clica em **Registrar ocorrência a partir desta análise**, criando `ocr_demo01` com severidade `Média`. Após conferir fisicamente o portão, adiciona a observação `"Portão conferido e trancado no local"` e atualiza o estado para `Resolvida`.
5. Em **Relatórios**, gera o consolidado do turno confirmando `1 análise concluída` e `1 ocorrência resolvida`, mantendo os sensores simulados separados.

---

## 4. Persistência, privacidade e limitações conhecidas

- **Armazenamento atual**: metadados de análises, ocorrências e último relatório ficam apenas no `localStorage` do navegador (temporário por dispositivo/navegador). Recarregar a página preserva os registros locais; limpar os dados do navegador ou abrir em outro equipamento inicia sessão vazia.
- **Imagens**: não são salvas em disco, em banco ou no `localStorage`, nem registradas em logs do servidor.
- **Privacidade**: sem reconhecimento facial, identificação biométrica ou inferência de intenção/identidade de pessoas.
- **Sem autenticação**: não utilize esta versão em rede pública ou compartilhada sem implementar autenticação e controle de permissões.
- **Custos de IA**: não há análise contínua automática; toda chamada exige ação manual e passa por rate limit (`12 req/min`) e limite de concorrência (`2` simultâneas). Não há estimativa financeira garantida no app.

---

## 5. Plano de evolução (próximos passos)

Detalhes completos de contratos e arquitetura estão em [`docs/ARQUITETURA_E_FLUXO.md`](./docs/ARQUITETURA_E_FLUXO.md):
1. **Câmeras IP (RTSP/ONVIF)**: adicionar gateway de mídia no servidor (ex.: MediaMTX / FFmpeg) convertendo RTSP para WebRTC/HLS autenticado, mantendo credenciais RTSP fora do navegador.
2. **Sensores físicos**: habilitar `POST /api/sensors/events` autenticado por token de dispositivo ou ponte MQTT (ex.: Home Assistant) com verificação de heartbeat e detecção real de perda de sinal.
3. **Persistência durável e autenticação**: integrar banco persistente gerenciado (ex.: Firestore ou PostgreSQL) + autenticação de operadores com perfis de acesso e trilha de auditoria no servidor.
4. **Notificações externas**: somente após aprovação explícita, integrar canais configuráveis (e-mail, webhook corporativo ou push) com controle de deduplicação e registro de entrega real.
