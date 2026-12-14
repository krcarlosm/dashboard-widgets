// ─────────────────────────────────────────────────────────────────────────────
// Perfil de demonstração usado nos prints do README.
//
// Tudo aqui é fictício: a "Bia" estuda Ciência de Dados, faz freelas de design
// e tem um canal de viagens no YouTube ("Mochila Sem Pressa"). Nenhum dado vem
// do computador de quem gera os prints. O perfil e os dados dos widgets seguem
// o mesmo formato do backup completo (`dashboard-backup`, escopo canvas-and-data).
// ─────────────────────────────────────────────────────────────────────────────

export const TAB = {
  estudos: 'tab-estudos',
  freelas: 'tab-freelas',
  canal: 'tab-canal',
  organizacao: 'tab-organizacao',
} as const;

const W = {
  // Estudos
  resumo: 'demo-notes-resumo',
  plano: 'demo-todo-plano',
  foco: 'demo-pomodoro-foco',
  ruido: 'demo-noise',
  snippets: 'demo-snippets',
  // Freelas
  projetos: 'demo-kanban-projetos',
  entregas: 'demo-todo-entregas',
  conversor: 'demo-file-converter',
  prazo: 'demo-date-calculator',
  orcamento: 'demo-rule-of-three',
  // Canal
  roteiro: 'demo-notes-roteiro',
  pipeline: 'demo-kanban-pipeline',
  downloader: 'demo-media-downloader',
  unidades: 'demo-unit-converter',
  checklist: 'demo-todo-checklist',
  // Organização
  bau: 'demo-memory-bau',
  top10: 'demo-edited-files',
  inbox: 'demo-notes-inbox',
  pessoal: 'demo-todo-pessoal',
} as const;
export const WIDGET = W;

const iso = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const widget = (instanceId: string, widgetId: string, tabId: string, x: number, y: number, w: number, h: number, extra: Record<string, unknown> = {}) => ({
  instanceId,
  widgetId,
  tabId,
  isLocked: false,
  layout: { i: instanceId, x, y, w, h },
  config: {},
  ...extra,
});

export function buildProfile(now = new Date()) {
  const stamp = now.toISOString();
  return {
    schemaVersion: 2,
    name: 'Perfil de demonstração',
    createdAt: stamp,
    updatedAt: stamp,
    appearance: { theme: 'dark', density: 'comfortable', accentColor: 'violet', canvasPreset: 'midnight' },
    tabs: [
      { id: TAB.estudos, title: 'Estudos', color: 'violet' },
      { id: TAB.freelas, title: 'Freelas', color: 'emerald' },
      { id: TAB.canal, title: 'Canal de Viagens', color: 'amber' },
      { id: TAB.organizacao, title: 'Organização', color: 'sky' },
    ],
    activeTabId: TAB.estudos,
    widgets: [
      // ── Estudos: curso de Ciência de Dados ──────────────────────────────
      widget(W.resumo, 'notes', TAB.estudos, 0, 0, 5, 6, { colorPreset: 'violet' }),
      widget(W.plano, 'todo', TAB.estudos, 5, 0, 4, 6, { config: { customTitle: 'Plano de estudos' } }),
      widget(W.foco, 'pomodoro', TAB.estudos, 9, 0, 3, 3, { colorPreset: 'indigo', config: { customTitle: 'Foco' } }),
      widget(W.ruido, 'noise', TAB.estudos, 9, 3, 3, 3),
      widget(W.snippets, 'snippets', TAB.estudos, 0, 6, 12, 4, {}),

      // ── Freelas: design para pequenos negócios ──────────────────────────
      widget(W.projetos, 'kanban', TAB.freelas, 0, 0, 7, 5, { colorPreset: 'emerald' }),
      widget(W.entregas, 'todo', TAB.freelas, 7, 0, 5, 5, { config: { customTitle: 'Entregas da semana' } }),
      widget(W.conversor, 'file-converter', TAB.freelas, 0, 5, 5, 6),
      widget(W.prazo, 'date-calculator', TAB.freelas, 5, 5, 3, 6, {}),
      widget(W.orcamento, 'rule-of-three', TAB.freelas, 8, 5, 4, 4, { colorPreset: 'teal' }),

      // ── Canal de Viagens: "Mochila Sem Pressa" ──────────────────────────
      widget(W.roteiro, 'notes', TAB.canal, 0, 0, 5, 6, { colorPreset: 'amber' }),
      widget(W.pipeline, 'kanban', TAB.canal, 5, 0, 7, 4, {}),
      widget(W.downloader, 'media-downloader', TAB.canal, 5, 4, 4, 7),
      widget(W.unidades, 'unit-converter', TAB.canal, 9, 4, 3, 4, { colorPreset: 'orange' }),
      widget(W.checklist, 'todo', TAB.canal, 0, 6, 5, 5, { config: { customTitle: 'Checklist de gravação' } }),

      // ── Organização: caixa de entrada e arquivos ────────────────────────
      widget(W.bau, 'memory-bau', TAB.organizacao, 0, 0, 5, 6),
      widget(W.top10, 'edited-files', TAB.organizacao, 5, 0, 7, 6, { colorPreset: 'sky' }),
      widget(W.inbox, 'notes', TAB.organizacao, 0, 6, 6, 4, {}),
      widget(W.pessoal, 'todo', TAB.organizacao, 6, 6, 6, 4, { colorPreset: 'rose', config: { customTitle: 'Pessoal' } }),
    ],
  };
}

const RESUMO = `## Aula 7 — Limpeza de dados com pandas

**Ideia central:** dado sujo vira análise errada. Antes de qualquer gráfico:

1. \`df.info()\` para ver tipos e valores ausentes
2. \`df.isna().sum()\` por coluna
3. Decidir: **remover**, **preencher** ou **marcar**

| Situação | Estratégia |
|---|---|
| Poucas linhas vazias | \`dropna()\` |
| Coluna numérica | mediana com \`fillna()\` |
| Categoria | \`"desconhecido"\` |

> Dúvida para o fórum: quando usar \`interpolate()\` em séries temporais?

- [x] Rever o notebook da aula
- [ ] Refazer o exercício 3 com o dataset de voos`;

const ROTEIRO = `## Ep. 14 — Chapada Diamantina em 4 dias

**Gancho (0:00–0:15):** amanhecer no Morro do Pai Inácio, sem fala, só o som do vento.

### Blocos
1. Chegada em Lençóis e custo do transfer
2. Trilha da Cachoeira da Fumaça (6 km ida e volta)
3. Poço Azul: horário certo para a luz entrar na água
4. Quanto gastei: hospedagem, guias e comida

### Descrição para o YouTube (traduzir para EN)
Quatro dias na Chapada Diamantina com orçamento de mochileira: trilhas, poços de água azul e quanto custou cada parte da viagem.

*Lembrar:* citar o guia local nos créditos.`;

const INBOX = `Ideias soltas da semana:

- Série "1 dia em…" com cidades pequenas do interior
- Perguntar à turma do curso sobre um projeto em dupla
- Comprar cartão de memória extra antes da próxima viagem
- Testar legenda automática em inglês no Ep. 14`;

export function buildRecords(now = new Date()) {
  const today = iso(now);
  const yesterday = iso(new Date(now.getTime() - 86_400_000));
  const t = now.getTime();
  const min = 60_000;
  const hour = 60 * min;
  const day = 24 * hour;

  const data: Record<string, Record<string, unknown>> = {
    [W.resumo]: { content: RESUMO, contentFormat: 'markdown', mode: 'markdown', updatedAt: t - 25 * min },
    [W.plano]: {
      lastOpenedDate: today,
      items: [
        { id: 'p1', text: 'Assistir aula 8: agrupamentos (groupby)', done: false, date: today, createdAt: t - 3 * hour, focusSeconds: 50 * 60 },
        { id: 'p2', text: 'Refazer o exercício 3 com o dataset de voos', done: false, date: today, createdAt: t - 3 * hour },
        { id: 'p3', text: 'Postar dúvida sobre interpolate() no fórum', done: false, date: today, createdAt: t - 2 * hour },
        { id: 'p4', text: 'Revisar o notebook da aula 7', done: true, date: today, createdAt: t - 5 * hour, focusSeconds: 25 * 60 },
        { id: 'p5', text: 'Flashcards de estatística (15 min)', done: true, date: today, createdAt: t - 6 * hour },
      ],
    },
    [W.foco]: {
      mode: 'pomodoro',
      phase: 'focus',
      completedCycles: 2,
      remainingSeconds: 17 * 60 + 42,
      config: { focusMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15, cyclesUntilLongBreak: 4, customTitle: 'Foco' },
      focusTask: { instanceId: W.plano, itemId: 'p1', text: 'Assistir aula 8: agrupamentos (groupby)' },
    },
    [W.ruido]: { noiseType: 'brown', volume: 35, isTimerEnabled: true, selectedMinutes: 30, visualizer: 'lines' },
    [W.snippets]: {
      snippets: [
        { id: 's1', title: 'Valores ausentes por coluna', language: 'python', category: 'Python', favorite: true, createdAt: t - 2 * day, content: 'faltantes = df.isna().sum().sort_values(ascending=False)\nprint(faltantes[faltantes > 0])' },
        { id: 's2', title: 'Média por grupo', language: 'python', category: 'Python', favorite: false, createdAt: t - day, content: "df.groupby('companhia')['atraso_min'].mean().round(1)" },
        { id: 's3', title: 'Top 5 destinos', language: 'sql', category: 'SQL', favorite: true, createdAt: t - 3 * day, content: 'SELECT destino, COUNT(*) AS voos\nFROM voos\nGROUP BY destino\nORDER BY voos DESC\nLIMIT 5;' },
        { id: 's5', title: 'Histograma rápido', language: 'python', category: 'Python', favorite: false, createdAt: t - 4 * day, content: "df['atraso_min'].plot.hist(bins=30, title='Atrasos (min)')" },
        { id: 's6', title: 'Tags padrão dos vídeos', language: 'text', category: 'Text', favorite: false, createdAt: t - 8 * day, content: 'mochilão, viagem barata, trilhas, Brasil, roteiro de viagem' },
        { id: 's4', title: 'Criar ambiente do curso', language: 'bash', category: 'Bash', favorite: false, createdAt: t - 6 * day, content: 'python -m venv .venv\n.venv\\Scripts\\activate\npip install pandas matplotlib jupyter' },
      ],
    },

    [W.projetos]: {
      kanban_items: [
        { id: 'k1', text: 'Identidade visual · Padaria Trigo Bom', status: 'in_progress', createdAt: t - 4 * day, activeMs: 6 * hour, activeSince: t - 40 * min },
        { id: 'k2', text: 'Cardápio digital · Café Esquina', status: 'in_progress', createdAt: t - 3 * day, link: { instanceId: W.entregas, itemId: 'e2' } },
        { id: 'k3', text: 'Posts de dezembro · Studio Pilates Leve', status: 'todo', createdAt: t - 2 * day },
        { id: 'k4', text: 'Orçamento · loja de plantas', status: 'todo', createdAt: t - day },
        { id: 'k5', text: 'Logo · Oficina Bike & Cia', status: 'done', createdAt: t - 9 * day, activeMs: 9 * hour },
      ],
      work_schedule: { start: '18:30', end: '22:30', days: [1, 2, 3, 4, 6] },
    },
    [W.entregas]: {
      lastOpenedDate: today,
      items: [
        { id: 'e1', text: 'Enviar 3 opções de logo para a Padaria Trigo Bom', done: false, date: today, createdAt: t - 2 * hour },
        { id: 'e2', text: 'Cardápio digital · Café Esquina', done: false, date: today, createdAt: t - 3 * day, link: { instanceId: W.projetos, itemId: 'k2' } },
        { id: 'e3', text: 'Emitir nota do projeto da Oficina Bike & Cia', done: false, date: today, createdAt: t - hour },
        { id: 'e4', text: 'Exportar mockups em WEBP', done: true, date: today, createdAt: t - 4 * hour },
      ],
    },
    [W.conversor]: { options: { mode: 'both', level: 'medium', resolution: '1080p', targets: { image: 'webp', video: 'mp4', audio: 'mp3' } } },

    [W.roteiro]: {
      content: ROTEIRO,
      contentFormat: 'markdown',
      mode: 'markdown',
      updatedAt: t - 12 * min,
      translator: {
        model: 'google/gemma-4-e4b',
        systemPrompt:
          'You are a translator for a Brazilian travel channel on YouTube.\nTranslate between Brazilian Portuguese and English.\n- Keep a friendly, conversational tone.\n- Do not translate place names (Chapada Diamantina, Lençóis, Poço Azul).\n- Preserve Markdown, line breaks and numbers.',
        glossary: 'mochileira = backpacker\ntrilha = trail\npoço = natural pool\ncachoeira = waterfall',
      },
    },
    [W.pipeline]: {
      kanban_items: [
        { id: 'v1', text: 'Ep. 14 · Chapada Diamantina: roteiro e decupagem', status: 'in_progress', createdAt: t - 2 * day },
        { id: 'v2', text: 'Short · 3 erros na primeira trilha', status: 'in_progress', createdAt: t - day },
        { id: 'v3', text: 'Ep. 15 · Ilha do Mel fora de temporada', status: 'todo', createdAt: t - 5 * day },
        { id: 'v4', text: 'Thumbnail do Ep. 14 (testar 2 versões)', status: 'todo', createdAt: t - 6 * hour },
        { id: 'v5', text: 'Ep. 13 · Lençóis Maranhenses', status: 'done', createdAt: t - 12 * day },
      ],
    },
    [W.downloader]: {
      options: { mode: 'video', videoFormat: 'mp4', audioFormat: 'mp3', quality: '1080', audioQuality: 'best', subtitles: true, subLangs: 'pt,en' },
      showAdvanced: false,
    },
    [W.unidades]: { state: { category: 'temperature', fromUnit: 'F', toUnit: 'C', inputValue: '86' } },
    [W.checklist]: {
      lastOpenedDate: today,
      items: [
        { id: 'c1', text: 'Carregar baterias da câmera e do drone', done: true, date: today, createdAt: t - 5 * hour },
        { id: 'c2', text: 'Formatar cartões de memória', done: true, date: today, createdAt: t - 5 * hour },
        { id: 'c3', text: 'Conferir previsão do tempo para a trilha', done: false, date: today, createdAt: t - 4 * hour },
        { id: 'c4', text: 'Baixar mapas offline da região', done: false, date: today, createdAt: t - 4 * hour },
        { id: 'c5', text: 'Gravar takes de abertura em 4K', done: false, date: today, createdAt: t - 3 * hour },
      ],
    },

    [W.inbox]: { content: INBOX, contentFormat: 'markdown', mode: 'plain', updatedAt: t - 3 * hour },
    [W.pessoal]: {
      lastOpenedDate: today,
      items: [
        { id: 'x1', text: 'Renovar o passaporte', done: false, date: today, createdAt: t - day },
        { id: 'x2', text: 'Academia às 7h', done: true, date: today, createdAt: t - 10 * hour },
        { id: 'x3', text: 'Pagar a fatura do cartão', done: false, date: today, createdAt: t - 2 * hour },
        { id: 'x4', text: 'Ligar para a vó no domingo', done: false, date: yesterday, createdAt: t - day },
      ],
    },
  };

  return Object.entries(data).flatMap(([instanceId, values]) =>
    Object.entries(values).map(([key, value]) => ({ id: `${instanceId}:${key}`, instanceId, key, value, updatedAt: t })),
  );
}

// ── Respostas do agente falso (mesmo formato da API real) ───────────────────

export function buildAgentFixtures(now = Date.now()) {
  const min = 60_000;
  const hour = 60 * min;
  const day = 24 * hour;
  const sec = (ms: number) => ms / 1000;
  const home = 'C:\\Users\\bia\\Documents';

  const mediaTools = {
    ffmpeg: { available: true, path: 'ffmpeg', version: '7.1' },
    ffprobe: { available: true },
    jsRuntime: { name: 'deno', path: 'deno' },
    ytdlp: { available: true, version: '2026.11.30' },
    hints: { ffmpeg: 'winget install Gyan.FFmpeg', jsRuntime: 'winget install DenoLand.Deno' },
    platform: 'win32',
    formats: {
      image: { inputs: ['png', 'jpg', 'jpeg', 'webp', 'heic', 'bmp', 'tiff'], targets: ['webp', 'jpg', 'png', 'avif'] },
      video: { inputs: ['mp4', 'mov', 'mkv', 'avi', 'webm'], targets: ['mp4', 'webm', 'mkv', 'gif'] },
      audio: { inputs: ['mp3', 'wav', 'm4a', 'flac', 'ogg'], targets: ['mp3', 'm4a', 'wav', 'opus'] },
    },
  };

  const job = (partial: Record<string, unknown>) => ({
    progress: null,
    stage: '',
    speed: null,
    eta: null,
    item: null,
    outputs: [],
    error: null,
    finishedAt: null,
    ...partial,
  });

  const downloads = [
    job({
      id: 'd1', kind: 'download', status: 'running', progress: 62, stage: 'Baixando vídeo', speed: 4.2 * 1024 * 1024, eta: 38,
      title: 'Mochila Sem Pressa · Ep. 13 Lençóis Maranhenses (backup do canal)', summary: 'Vídeo · MP4 · 1080p · legendas pt, en', createdAt: sec(now - 2 * min),
    }),
    job({
      id: 'd2', kind: 'download', status: 'done', title: 'Trilha sonora livre de direitos · Manhã na Serra', summary: 'Áudio · MP3 · melhor qualidade',
      outputs: [{ path: `${home}\\Canal\\Downloads\\Manha na Serra.mp3`, name: 'Manha na Serra.mp3', size: 7_340_032 }],
      createdAt: sec(now - 50 * min), finishedAt: sec(now - 49 * min),
    }),
    job({
      id: 'd3', kind: 'download', status: 'done', title: 'Playlist · Shorts de 2026 (backup do canal)', summary: 'Playlist · 12 vídeos · MP4 · 720p',
      outputs: Array.from({ length: 12 }, (_, i) => ({ path: `${home}\\Canal\\Downloads\\Short ${i + 1}.mp4`, name: `Short ${i + 1}.mp4`, size: 18_000_000 + i * 900_000 })),
      createdAt: sec(now - 3 * hour), finishedAt: sec(now - 3 * hour + 6 * min),
    }),
    job({
      id: 'd4', kind: 'download', status: 'error', title: 'Live · Pôr do sol no Pai Inácio', summary: 'Vídeo · MP4 · 1080p',
      error: 'A transmissão ainda está ao vivo. Tente de novo quando terminar.', createdAt: sec(now - day), finishedAt: sec(now - day + min),
    }),
  ];

  const conversions = [
    job({
      id: 'c1', kind: 'convert', status: 'processing', stage: 'Comprimindo', title: 'teaser_cafe_esquina.mov', summary: 'MOV → MP4 · 1080p · compressão média',
      createdAt: sec(now - 3 * min),
    }),
    job({
      id: 'c2', kind: 'convert', status: 'done', title: 'mockups_cardapio (6 imagens)', summary: 'PNG → WEBP · compressão média',
      outputs: Array.from({ length: 6 }, (_, i) => ({ path: `${home}\\Freelas\\Cafe Esquina\\mockup_${i + 1}.webp`, name: `mockup_${i + 1}.webp`, size: 240_000 + i * 31_000 })),
      createdAt: sec(now - 4 * hour), finishedAt: sec(now - 4 * hour + 20_000),
    }),
    job({
      id: 'c3', kind: 'convert', status: 'done', title: 'logo_trigo_bom_v3.png', summary: 'PNG → WEBP',
      outputs: [{ path: `${home}\\Freelas\\Trigo Bom\\logo_trigo_bom_v3.webp`, name: 'logo_trigo_bom_v3.webp', size: 86_000 }],
      createdAt: sec(now - day), finishedAt: sec(now - day + 3000),
    }),
    job({
      id: 'c4', kind: 'convert', status: 'done', title: 'locucao_ep14.wav', summary: 'WAV → MP3',
      outputs: [{ path: `${home}\\Canal\\Ep14\\locucao_ep14.mp3`, name: 'locucao_ep14.mp3', size: 4_900_000 }],
      createdAt: sec(now - 2 * day), finishedAt: sec(now - 2 * day + 9000),
    }),
  ];

  const topFile = (name: string, folder: string, opened: number, edited: number, agoMs: number) => ({
    path: `${folder}\\${name}`,
    name,
    folder,
    opened,
    edited,
    total: opened + edited,
    lastOpened: now - agoMs,
    lastEdited: edited ? now - agoMs - 5 * min : null,
    lastAccess: now - agoMs,
  });
  const topFiles = [
    topFile('aula07_limpeza.ipynb', `${home}\\Curso Dados\\Notebooks`, 9, 14, 30 * min),
    topFile('roteiro_ep14_chapada.docx', `${home}\\Canal\\Ep14`, 7, 11, 15 * min),
    topFile('proposta_trigo_bom.pdf', `${home}\\Freelas\\Trigo Bom`, 8, 3, 2 * hour),
    topFile('orcamento_viagem_2027.xlsx', `${home}\\Viagens`, 6, 4, 5 * hour),
    topFile('cardapio_cafe_esquina.fig', `${home}\\Freelas\\Cafe Esquina`, 4, 5, 3 * hour),
    topFile('voos_2025.csv', `${home}\\Curso Dados\\Datasets`, 8, 0, day),
    topFile('decupagem_ep14.xlsx', `${home}\\Canal\\Ep14`, 3, 4, 7 * hour),
    topFile('contrato_freela_modelo.docx', `${home}\\Freelas\\Modelos`, 3, 1, 2 * day),
    topFile('roteiro_short_trilha.txt', `${home}\\Canal\\Shorts`, 2, 2, 2 * day),
    topFile('notas_estatistica.md', `${home}\\Curso Dados`, 3, 0, 3 * day),
  ];

  const bauItem = (id: string, preview: string, agoMs: number) => ({
    id, kind: 'text', source: 'clipboard', timestamp: now - agoMs, size: preview.length, preview, chars: preview.length,
  });
  const bauItems = [
    bauItem('b1', "df.groupby('companhia')['atraso_min'].mean()", 4 * min),
    bauItem('b2', 'https://www.example.com/trilhas/cachoeira-da-fumaca', 22 * min),
    bauItem('b3', 'Oi! Segue o cardápio revisado com as fotos novas. Qualquer ajuste me avise 😊', 55 * min),
    bauItem('b4', '#F2B544 · #2E4A3F · #FBF7EF', 2 * hour),
    bauItem('b5', 'Quatro dias na Chapada Diamantina com orçamento de mochileira', 3 * hour),
    bauItem('b6', 'Pix do freela: chave enviada por e-mail ao cliente', 6 * hour),
    bauItem('b7', 'SELECT destino, COUNT(*) AS voos FROM voos GROUP BY destino', day + 2 * hour),
  ];

  return {
    mediaTools,
    mediaSettings: { downloadDir: `${home}\\Canal\\Downloads`, convertDir: `${home}\\Convertidos`, defaultDir: `${home}\\Downloads` },
    downloads,
    conversions,
    top: { items: topFiles, windowDays: 7, folders: [`${home}\\Curso Dados`, `${home}\\Freelas`, `${home}\\Canal`] },
    bau: { items: bauItems, counts: { text: 24, image: 6 }, retentionHours: 72, retentionOptions: [24, 48, 72] },
    backupStatus: {
      enabled: true, time: '21:00', directory: `${home}\\Dashboard\\backups`, keepAuto: 14,
      lastAuto: new Date(now - day + 5 * hour + 40 * min).toISOString(), lastManual: new Date(now - 3 * day).toISOString(), lastSlot: new Date(now - day + 5 * hour + 40 * min).toISOString(), due: false,
    },
    backups: {
      items: [
        { name: 'auto-2026-12-13.json', kind: 'auto', createdAt: new Date(now - day).toISOString(), size: 182_000 },
        { name: 'manual-2026-12-11.json', kind: 'manual', createdAt: new Date(now - 3 * day).toISOString(), size: 176_000 },
      ],
    },
    autostart: { supported: true, enabled: true, path: null },
    translateModels: {
      baseUrl: 'http://127.0.0.1:1234',
      items: [
        { id: 'google/gemma-4-e4b', loaded: true },
        { id: 'qwen/qwen3.5-9b', loaded: false },
        { id: 'mistralai/mistral-small-3.2', loaded: false },
      ],
    },
    translation: {
      target: 'en',
      model: 'google/gemma-4-e4b',
      seconds: 3.8,
      translation: 'Four days in Chapada Diamantina on a backpacker budget: trails, natural pools with blue water and how much each part of the trip cost.',
    },
  };
}
