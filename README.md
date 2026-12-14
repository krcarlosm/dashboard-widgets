# Dashboard Modular de Widgets Locais


O **Dashboard Modular de Widgets** é uma plataforma de produtividade pessoal desenvolvida em **React + TypeScript + Vite** no frontend e **Python (FastAPI + WebSockets)** no agente backend. 

O projeto consiste em um dashboard customizável, onde o usuário pode adicionar widgets/aplicativos arrastáveis, redimensionáveis e personalizáveis. A proposta é criar um ambiente simples e útil para organização diária, com foco em execução local, privacidade e integração com um agente de apoio em Python.

<img width="2000" height="1071" alt="image" src="https://github.com/user-attachments/assets/9e15cdb1-fed0-4cee-83e9-6013cfb3deff" />

---

## 🚀 Visão Geral e Recursos Principais

- **Canvas Modular Responsivo:** Layout flexível com persistência local via `IndexedDB` e `localStorage`.
- **Coleção de Widgets Integrados:** Notas Rápidas, Pomodoro Multiferramenta, Lista de Tarefas, Gerador de Ruído, Snippets, Conversores de Unidades, Calculadora de Datas, Regra de Três, Memória Baú, Top 10 Arquivos da Semana, Conversor de Arquivos, Downloader de Vídeos e muito mais.
- **Widgets que conversam entre si ("Enviar para…"):** mande um trecho das Anotações para a Lista de Tarefas ou o Kanban, um item do Baú para Anotações, Snippets, Tarefas ou o Downloader, um arquivo do Top 10 para as Anotações, um vídeo baixado para o Conversor. Tarefas enviadas entre a Lista de Tarefas e o Kanban ficam **vinculadas** (concluir, editar ou excluir de um lado reflete no outro), e o Timer registra o tempo de foco na tarefa escolhida. O menu lista widgets de todas as abas, agrupados por aba; a aba que recebe algo ganha um ponto de novidade.
- **Agente Local em Python:** Comunicação bidirecional via WebSocket para recursos do sistema operacional (captura de tela, área de transferência, indexação de arquivos, conversão de mídia com ffmpeg e downloads com yt-dlp). O Agente Python serve apenas para os widgets (aplicativos) que dependem de recursos do sistema operacional. Caso não queira usá-los, não precisa iniciá-lo.
- **Abas no canvas:** organize os widgets em abas (ex.: Trabalho, Pessoal, Estudos), cada uma com nome, cor de destaque e combinação própria de widgets e layout. A barra de abas fica fixa no topo do canvas; troque com clique ou **Alt+1…9**, renomeie com duplo clique, arraste para reordenar e use o menu **⋯** (ou clique direito) para mudar a cor, duplicar, mover ou excluir. Widgets de abas ocultas continuam funcionando (timer, ruído, downloads).
- **Temas e Personalização:** Suporte a modo Claro/Escuro, densidade de grid (Confortável/Compacto) e cores de acento personalizadas por instância de widget - quando você usa múltiplas instâncias do widget `Lista de Tarefas`, por exemplo, você pode mudar a cor de cada lista, ou ainda, mudar o título da lista, para que assim você possa localizar facilmente lista de tarefas distintas.

## 💾 Onde as informações ficam armazenadas

O dashboard utiliza dois mecanismos de persistência no navegador. Nenhum desses dados é enviado para um servidor externo pelo frontend.

### Perfil e composição do canvas

O perfil do dashboard é salvo no `localStorage` do navegador, na chave `dashboard_profile_v1`. Esse registro contém o manifesto do canvas, incluindo:

- as abas (`tabs`: id, nome e cor de destaque) e a aba aberta (`activeTabId`);
- quais widgets estão ativos, a identificação de cada instância (`instanceId`) e a aba em que ela está (`tabId`);
- o tipo de cada widget (`widgetId`);
- a posição no grid (`x` e `y`), o tamanho (`w` e `h`) e o identificador usado pelo `react-grid-layout` (`i`);
- o estado de bloqueio, a cor individual e as configurações leves de cada instância;
- aparência global, como tema, densidade, cor de acento e plano de fundo do canvas;
- versão do schema (`schemaVersion`: 2 desde as abas) e datas de criação e atualização do perfil.

**Migração para abas.** Um perfil antigo (schema 1, canvas único) é convertido automaticamente ao abrir: todo o canvas vira a aba "Aba 1", com a cor de acento que estava em uso e sem mudar o layout. Antes de regravar o perfil, uma cópia dele fica em `dashboard_profile_v1_pre_abas` e, assim que o agente responde, vira um **backup manual** completo na pasta de backups (a cópia local é apagada depois disso). Um aviso no topo do canvas explica a mudança até ser dispensado.

Em resumo, o `localStorage` define a composição do canvas: quais blocos aparecem, onde ficam e qual é o seu tamanho. O grid possui 12 colunas; a altura é calculada conforme as linhas ocupadas pelos widgets.

### Conteúdo dos widgets

Os dados maiores ou específicos de cada widget são armazenados em um banco IndexedDB chamado `DashboardWidgetsDB`, usando a tabela `kvStore`. O armazenamento é isolado por instância: cada registro usa o formato `${instanceId}:${key}`. Assim, duas instâncias do mesmo widget não misturam seus conteúdos.

Atualmente, os principais dados ficam nestas chaves:

| Widget | Chaves armazenadas | Conteúdo |
| --- | --- | --- |
| Notas Rápidas | `content`, `contentFormat`, `updatedAt`, `mode` | Texto da anotação (Markdown), horário da última gravação e modo de edição |
| Lista de Tarefas | `items`, `lastOpenedDate` | Tarefas, status, datas, vínculo com o Kanban, tempo de foco e controle da última abertura |
| Kanban | `kanban_items` | Cartões, texto, status da coluna, data de criação, vínculo com a Lista de Tarefas e tempo de foco |
| Timer Multiferramenta | `config`, `mode`, `phase`, `remainingSeconds`, `completedCycles`, `countdown*`, `focusTask` | Configuração, estado do timer e a tarefa em foco |
| Gerador de Ruído | `noiseType`, `volume`, `isTimerEnabled`, `selectedMinutes`, `customMinutes` | Último ruído, volume e tempo escolhido |
| Conversor de Unidades | `state` | Categoria, unidades e valor da última conversão |
| Snippets | `snippets` | Título, conteúdo, linguagem, categoria, favoritos e data de criação |
| Conversor de Arquivos | `options` | Modo, nível de compactação, resolução e último formato escolhido por tipo |
| Downloader de Vídeos | `options`, `showAdvanced` | Preferências do modo simples e avançado (o trecho não é salvo) |

Mensagens do "Enviar para…" destinadas a um widget que ainda não terminou de abrir ficam em `${instanceId}:__inbox` e são entregues (e apagadas) assim que ele abre.

O conteúdo desses widgets não fica dentro do manifesto do `localStorage`. Essa separação permite que o layout seja alterado sem regravar listas, notas ou históricos inteiros. Outros widgets que utilizam `context.storage` seguem o mesmo modelo de armazenamento isolado; widgets legados que usam `localStorage` diretamente podem ter uma chave própria documentada no respectivo código.

### Backup e recuperação

**Backup automático diário.** Com o agente ativo, o dashboard faz um backup completo (canvas + dados) todos os dias no horário configurado no menu de perfil (padrão **16:30**). Se o navegador ou o agente estiverem fechados nesse horário, o backup é feito assim que o dashboard voltar a ficar aberto com o agente conectado — inclusive no dia seguinte. O app verifica ao abrir, a cada minuto e quando o agente reconecta; com várias abas abertas, o agente garante um único backup por horário. Apenas os **10 backups automáticos** mais recentes são mantidos.

**Backup manual.** O menu de perfil oferece duas opções:

- **Somente Canvas**: salva o perfil, layout, aparência e configurações dos widgets.
- **Canvas + Anotações**: inclui também todos os registros do IndexedDB, incluindo registros antigos que ficaram órfãos após a recriação de uma instância.

Os arquivos ficam em:

| Sistema | Pasta |
|---|---|
| Windows | `C:\Users\<usuário>\Documents\Dashboard Backups` |
| Linux | `<pasta Documentos do XDG>/Dashboard Backups` (ou `~/Dashboard Backups`) |

A variável `DASHBOARD_BACKUP_DIR` substitui a pasta padrão. Nomes:

- `auto-dashboard-backup-AAAA-MM-DD_HH-MM-SS.json` — automáticos (rodízio de 10).
- `manual-dashboard-backup-AAAA-MM-DD_HH-MM-SS.json` — manuais, nunca apagados. Arquivos antigos sem prefixo também contam como manuais.

Se o agente não estiver disponível, o backup manual usa o download do navegador como fallback.

**Abas nos backups.** Backups e restaurações incluem as abas, a aba aberta e a aba de cada widget. Um backup antigo (sem abas) pode ser restaurado normalmente: ele é migrado para "Aba 1" ao abrir.

**Dados de widgets removidos.** Excluir uma aba tira os widgets dela do canvas, mas os dados continuam nesta lista. Remover um widget do canvas não apaga o que ele guardou no IndexedDB, para que um widget removido por engano possa voltar. O menu de perfil lista esses dados em **Dados de widgets removidos**: **Restaurar** devolve o widget ao canvas com os dados; **Apagar** (ou **Apagar todos**) remove de vez, com confirmação.

**Restauração.** A lista **Backups salvos** mostra os arquivos da pasta; **Restaurar** grava antes um backup manual do estado atual (ponto de segurança) e então substitui o canvas e os dados. **Importar arquivo** restaura um JSON de qualquer local. Ambos pedem confirmação.

**Início automático do agente (opcional).** A opção *Iniciar o agente junto com o sistema*, desligada por padrão, cria um atalho na pasta Inicializar do usuário (Windows, executado com `pythonw.exe` sem janela; log em `~/.dashboard-agent/agent.log`) ou um arquivo `~/.config/autostart/dashboard-agent.desktop` (Linux). Não usa Agendador de Tarefas nem privilégios de administrador; desmarcar remove o atalho.

---

## 📁 Estrutura do Projeto

```
.
├── app/                        # Aplicativo Frontend (React + TypeScript + Vite)
│   ├── src/
│   │   ├── components/         # Canvas, Sidebar, Header, Modais e Containers
│   │   ├── sdk/                # SDK de Desenvolvimento de Widgets e Comunicação AgentClient
│   │   ├── store/              # Zustand Store (Estado do Canvas e Perfil)
│   │   ├── types/              # Definições de Tipos Globais
│   │   └── widgets/            # Módulos de Widgets Individuais
│   ├── package.json
│   └── vite.config.ts
├── agent/                      # Agente Local Python (FastAPI + WebSockets)
│   ├── src/                    # Endpoints, Indexadores e Serviços SO
│   ├── requirements.txt
│   └── pyproject.toml
├── docs/
│   └── discussions/            # Histórico de planejamento, especificações e relatórios
└── README.md                   # Documentação consolidada do repositório
```

---

## 💻 Requisitos de Ambiente

- **Node.js**: `>= 18.x`
- **npm**: `>= 9.x`
- **Python**: `>= 3.10`
- **OS**: Windows 10/11 ou Linux
- **Opcionais (Conversor e Downloader):** [ffmpeg](https://ffmpeg.org) para vídeo/áudio e um runtime JavaScript ([Deno](https://deno.com) ou Node.js) para todos os formatos do YouTube no yt-dlp.

| | Windows | Linux (Debian/Ubuntu) |
|---|---|---|
| ffmpeg | `winget install Gyan.FFmpeg` | `sudo apt install ffmpeg` |
| Deno | `winget install DenoLand.Deno` | `curl -fsSL https://deno.land/install.sh | sh` |

O yt-dlp em si já vem no `requirements.txt` do agente. Os widgets avisam (com o comando para copiar) quando falta alguma dessas ferramentas.

---

## ⚙️ Como Executar

### Início rápido

Depois da primeira instalação (passos 1 e 2 abaixo), um único script inicia o agente e o frontend:

```bash
# Windows (PowerShell)
./start-dashboard.ps1

# Linux
./start-dashboard.sh
```

O agente é iniciado em segundo plano somente se o ambiente `agent/.venv` existir. Sem ele, apenas o frontend é iniciado. Ao encerrar o frontend (`Ctrl+C`), o agente iniciado pelo script também é encerrado.

> 💡 **Sugestão: iniciar e encerrar o dashboard com um clique (Windows)**
>
> No uso do dia a dia, é mais prático não depender de um terminal aberto. Uma opção é criar dois scripts na raiz do projeto: um que inicia tudo em segundo plano e outro que encerra. Depois, basta criar atalhos para eles.

**`iniciar-dashboard.ps1`**: fecha uma versão que tenha ficado aberta (para que uma atualização do agente sempre entre em vigor), inicia o frontend e o agente sem janelas, espera as portas responderem e abre o navegador.

```powershell
$raiz = $PSScriptRoot
& "$raiz\encerrar-dashboard.ps1"

Start-Process cmd.exe "/c cd /d `"$raiz\app`" && npm run dev" -WindowStyle Hidden
Start-Process cmd.exe "/c cd /d `"$raiz\agent`" && .venv\Scripts\python.exe -m src.main" -WindowStyle Hidden

# Espera o agente (5137) e o frontend (5173) responderem, até 30 s.
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    $portas = (Get-NetTCPConnection -LocalPort 5137, 5173 -State Listen -ErrorAction SilentlyContinue).LocalPort | Sort-Object -Unique
    if (@($portas).Count -ge 2) { break }
}
Start-Process "http://localhost:5173"
```

**`encerrar-dashboard.ps1`**: encerra quem estiver ouvindo nas portas do dashboard, junto com os processos filhos (ffmpeg, yt-dlp).

```powershell
Get-NetTCPConnection -LocalPort 5137, 5173 -State Listen -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique |
    ForEach-Object { taskkill /PID $_ /T /F | Out-Null }
```

Encerrar pela porta é mais confiável do que pelo nome do processo: o `python.exe` do `.venv` apenas repassa a execução para outro processo (por exemplo, `python3.12.exe`), que é quem realmente ocupa a porta 5137. Atenção: o script encerra qualquer programa que esteja usando essas portas, mesmo que não seja o dashboard.

**Atalhos:** clique com o botão direito na Área de Trabalho → *Novo* → *Atalho* e use como destino (ajuste o caminho do projeto):

```
powershell.exe -ExecutionPolicy Bypass -WindowStyle Hidden -File "C:\caminho\do\projeto\iniciar-dashboard.ps1"
```

Repita para `encerrar-dashboard.ps1`. Se quiser que o dashboard abra junto com o Windows, coloque o atalho de iniciar na pasta de inicialização (`Win + R` → `shell:startup`).

### 1. Iniciar o Frontend (`/app`)

Abra o diretório do projeto e abra o terminal. Execute os seguintes comandos:
```bash
cd app
npm install
npm run dev
```
Acesse a aplicação em `http://localhost:3000` (ou `http://localhost:5173`).

### 2. Iniciar o Agente Python (`/agent`)

Em um novo terminal, dentro do diretório do projeto, execute:
```bash
cd agent
python -m venv .venv

# No Windows (PowerShell):
.venv\Scripts\Activate.ps1

# No Linux/macOS:
source .venv/bin/activate

pip install -r requirements.txt
python -m src.main
```
O servidor do agente estará ativo em `ws://127.0.0.1:5137/ws` (HTTP em `http://127.0.0.1:5137`). Para recarregar o agente automaticamente ao editar o código, defina `DASHBOARD_AGENT_DEV=1` antes de iniciá-lo.

Como explicado anteriormente, o Agente Python serve apenas para que os widgets que dependam de recursos do sistema operacional, possam realizar sua função. Como por exemplo, o `Bau de Lembranças`, que atua como uma **área de transferência** (Win + V, do windows) e precisa ter acesso ao conteúdo que você copiou recentemente.

### Baú de Lembranças

- Textos e imagens copiados, além das capturas de tela, ficam em `~/.dashboard-agent/bau` (no Windows, `C:\Users\<usuário>\.dashboard-agent\bau`).
- Os itens são apagados automaticamente após **72 horas** da criação. O prazo pode ser alterado para 24 ou 48 horas nas configurações do widget.
- Conteúdo marcado como privado por gerenciadores de senha não é registrado.
- Clicar em um item o coloca de volta na área de transferência.
- No Linux, o Baú depende de `wl-clipboard` (Wayland) ou `xclip` (X11). A captura de tela no Wayland usa `grim`, `gnome-screenshot` ou `spectacle`.

### Top 10 Arquivos da Semana

- Lista os 10 arquivos mais acessados nos **últimos 7 dias**, somando aberturas e edições. As etiquetas **Aberto** e **Editado** indicam o que aconteceu com cada um, e os filtros mostram só um dos tipos.
- **Aberturas** vêm dos arquivos recentes do próprio sistema, lidos a cada 2 minutos: a pasta *Recent* no Windows e `~/.local/share/recently-used.xbel` no Linux.
- **Edições** são detectadas quando a data de modificação de um arquivo da lista muda. Para registrar também arquivos que você não abre pelo Explorer, adicione **pastas monitoradas** nas configurações do widget. Gravações seguidas em 5 minutos (salvamento automático) contam como uma edição.
- Clicar no nome abre o arquivo no aplicativo padrão; o ícone de pasta o mostra no Explorer/gerenciador de arquivos. O agente só abre arquivos do próprio histórico, e scripts/executáveis (`.exe`, `.ps1`, `.bat`…) são apenas mostrados na pasta.
- Ficam de fora temporários e arquivos de bloqueio (`~$*`, `*.tmp`, `.~lock*`), pastas, pastas ocultas e de ferramentas (`.git`, `node_modules`, `*.egg-info`) e os arquivos do próprio agente (Baú e backups).
- Arquivos gerados pelo **Conversor** e pelo **Downloader** entram na lista como abertos assim que a tarefa termina. O ícone de envio de cada linha manda o arquivo para as Anotações (como link que abre o arquivo) ou para o Conversor.
- O histórico fica em `~/.dashboard-agent/file_activity.db` e é mantido por 30 dias. O arquivo antigo `edits_index.db` não é mais usado e pode ser apagado.

### Conversor de Arquivos

- Converte e compacta **imagens** (PNG, JPG, WebP, BMP, GIF, TIFF, ICO — com Pillow), **vídeos** (MP4, MKV, WebM, MOV, AVI, MPEG) e **áudios** (MP3, M4A, AAC, OGG, Opus, WAV, FLAC — com ffmpeg). De vídeo para um formato de áudio, extrai a trilha.
- Modos **Converter**, **Compactar** (mantém o formato) e **Ambos**; níveis de compactação e resolução máxima para vídeo (nunca aumenta a resolução).
- O arquivo vai ao agente por HTTP em pedaços (sem base64, até 20 GB), com progresso do envio e botão para cancelar. A conversão entra numa fila com progresso, tempo restante e cancelamento.
- O resultado é salvo em `~/Downloads/Dashboard` (configurável na engrenagem do widget) como `nome_convertido.ext` ou `nome_compactado.ext`, sem sobrescrever arquivos existentes. Arquivos intermediários ficam em `~/.dashboard-agent/media-tmp` e são apagados ao terminar ou cancelar.
- Também converte, sem novo envio, arquivos que já estão no computador: os gerados pelo Downloader/Conversor e os que aparecem no Top 10 (pelo "Enviar para…"). Executáveis e scripts são recusados.
- Sem o agente, imagens ainda podem ser convertidas para PNG, JPG ou WebP no próprio navegador.

### Downloader de Vídeos

- Cole um link (YouTube, Vimeo, Instagram e [outros sites suportados pelo yt-dlp](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md)): o widget mostra título, canal, duração, miniatura e as qualidades disponíveis.
- **Modo simples:** vídeo + áudio, só áudio ou só vídeo; formato (MP4, MKV, WebM / MP3, M4A, Opus, WAV, FLAC) e qualidade.
- **Opções avançadas:** playlist inteira, legendas (do autor ou automáticas, por idioma), miniatura e metadados no arquivo, capítulos, remoção de patrocínios (SponsorBlock), limite de velocidade, modelo de nome do arquivo e download de um trecho (início/fim).
- Fila com progresso, velocidade, tempo restante, item da playlist e cancelamento. Destino padrão `~/Downloads/Dashboard` (`DASHBOARD_MEDIA_DIR` muda o padrão das duas pastas). O botão **Atualizar yt-dlp** atualiza o pacote no ambiente do agente; vale já no próximo download.
- Segurança: o navegador nunca envia argumentos de linha de comando ao yt-dlp — o agente monta o comando a partir de uma lista fechada de opções, aceita apenas links `http(s)` e só abre/mostra arquivos gerados pelas próprias tarefas.
- Uso pessoal: respeite os termos de uso de cada site e os direitos autorais do conteúdo.

### Segurança do agente

O agente aceita conexões apenas de `127.0.0.1` e das origens do dashboard (`ALLOWED_ORIGINS`). Todo comando via WebSocket e toda rota HTTP de dados exigem o token local salvo em `~/.dashboard-agent/auth.token`; sem o handshake, nenhuma informação da área de transferência é enviada ao cliente.

Para usar o agente sem monitorar a área de transferência (o Baú continua recebendo capturas de tela), inicie-o com `DASHBOARD_AGENT_CLIPBOARD=0`.

---

## 🧪 Testes

Nenhum teste lê ou altera a área de transferência real, a pasta Inicializar ou os dados do dia a dia: o agente de teste usa pastas temporárias e portas próprias.

| Suíte | Comando | O que cobre |
|---|---|---|
| Agente (pytest) | `cd agent` → `pip install -r requirements-dev.txt` → `python -m pytest` | Segurança (token, origem, WebSocket), Baú, backups, autostart, Top 10 (Windows e Linux), Conversor e Downloader (fila, cancelamento, opções validadas; download real em servidor local) |
| App (Vitest + Testing Library) | `cd app` → `npm test` | Cada widget, store do dashboard, abas (migração, duplicar, excluir, barra de abas), storage, backup e restauração, barramento "Enviar para…" e fluxos entre widgets (`src/test/integration.test.tsx`) |
| E2E (Playwright) | `cd app` → `npx playwright install firefox` (uma vez) → `npm run test:e2e` | Fluxos principais no motor Firefox, com agente isolado, incluindo abas (atalhos, migração com backup, envio entre abas), tarefas vinculadas e arquivo do Conversor → Top 10 → Anotações. O agente de teste não lê os arquivos recentes reais do usuário |

Em máquinas que bloqueiam os navegadores não assinados do Playwright (comum em ambientes com políticas de segurança restritas), rode o E2E no Microsoft Edge instalado: `npm run test:e2e:edge`. O roteiro visual opcional `EXPLORE=1 npx playwright test explore` gera capturas de todos os widgets em `app/test-results/explore/`.

---

## 📜 Contrato de Componentes e Guia para Novos Widgets

Se você deseja criar um novo widget para a plataforma, deve seguir estritamente as regras e o contrato definido em `app/src/sdk/types.ts`.

### 1. Estrutura do Contrato (`WidgetDefinition`)

Cada widget precisa exportar um objeto do tipo `WidgetDefinition<TConfig>`, composto por:
1. **`manifest`**: Metadados, dimensões no grid e ícone.
2. **`component`**: Componente React funcional recebendo `props.context`.
3. **`lifecycle`** *(opcional)*: Métodos de ciclo de vida (`init`, `destroy`, `onResize`).

```typescript
import React from 'react';
import { WidgetDefinition, WidgetComponentProps } from '../../sdk/types';
import { Sparkles } from 'lucide-react';

// 1. Definição do Tipo de Configuração
interface MeuWidgetConfig {
  tituloCustomizado: string;
}

// 2. Componente React
const MeuWidgetComponent: React.FC<WidgetComponentProps<MeuWidgetConfig>> = ({ context }) => {
  const { config, updateConfig, storage, agentClient } = context;

  return (
    <div className="p-3 flex flex-col gap-2 h-full">
      <h3 className="font-semibold">{config.tituloCustomizado || 'Meu Widget'}</h3>
      <button 
        onClick={() => updateConfig({ tituloCustomizado: 'Novo Título' })}
        className="px-2 py-1 bg-sky-500 text-white rounded hover:bg-sky-600"
      >
        Alterar Configuração
      </button>
    </div>
  );
};

// 3. Exportação do Widget cumprindo o Contrato
export const meuWidget: WidgetDefinition<MeuWidgetConfig> = {
  manifest: {
    id: 'meu-widget',
    name: 'Meu Novo Widget',
    version: '1.0.0',
    description: 'Descrição sucinta do que o widget faz.',
    icon: 'Sparkles', // Nome do ícone da biblioteca Lucide React
    defaultSize: { w: 4, h: 4 }, // Tamanho padrão (colunas x linhas do grid)
    minSize: { w: 2, h: 2 },
    maxSize: { w: 12, h: 8 },
    requiresAgent: false, // Define se precisa do agente Python rodando
    accepts: ['text'], // Opcional: tipos que o widget recebe pelo "Enviar para…"
  },
  component: MeuWidgetComponent,
};
```

---

### 2. Regras e Boas Práticas para Desenvolvedores

1. **Uso Obrigatório de `WidgetContext`**:
   - **`context.config` / `context.updateConfig`**: Utilize para estados de configuração leves mantidos no perfil.
   - **`context.storage`**: Utilize o armazenamento assíncrono isolado (`storage.get`, `storage.set`) para persitência de dados volumosos (listas, notas, histórico do widget).
   - **`context.actions`**: integração com outros widgets. `actions.targets(kind)` lista quem recebe um tipo (`text`, `task`, `file`, `url`) e `actions.send(instanceId, mensagem)` envia; para receber, declare `manifest.accepts` e use `useActionReceiver(actions, handler, isLoaded)` de `sdk/actions.ts`. O botão pronto `SendToButton` (`app/src/ui/SendTo.tsx`) monta o menu "Enviar para…".
   - **`context.agentClient`**: Utilize para inscrever-se (`agentClient.subscribe(event, callback)`) ou enviar comandos (`agentClient.send(...)`) ao agente Python.
2. **Dimensionamento e Layout Responsivo**:
   - Respeite os limites configurados em `minSize` e `maxSize`.
   - O widget deve ocupar `100%` da altura e largura do container fornecido (`h-full w-full overflow-auto`).
3. **Design system — tokens e componentes** (`app/src/theme/tokens.ts` e `app/src/ui/`):
   - **Nunca use cores fixas** (`#334155`, `rgba(51, 65, 85, …)`): elas somem ou viram blocos cinza no tema claro. Use os tokens:
     - Superfícies: `--app-surface`, `--app-surface-muted`, `--app-surface-elevated`, `--app-input`; bordas: `--app-border`.
     - Texto: `--app-text`, `--app-muted`; texto sobre fundo de acento: `--app-on-accent`.
     - Semânticas: `--app-success`, `--app-warning`, `--app-danger` (e `-soft` para fundos).
     - Escalas: `--radius-sm…xl`, `--space-1…4`, `--font-xs…xl`.
   - **Dentro do widget, o acento é `--widget-accent`** (e `-strong`, `-soft`, `-border`): segue a cor escolhida para a instância e, sem cor escolhida, a do app.
   - Para transparência de uma cor, use `alpha(cor, %)` de `tokens.ts` — concatenar `${cor}30` só funciona com hex.
   - **Prefira os componentes prontos** de `app/src/ui`: `Button`, `IconButton` (exige `label` — vira tooltip e texto do leitor de tela), `ConfirmButton` (ações destrutivas em dois cliques), `Input`, `Select`, `TextArea`, `FieldLabel` (associa rótulo e campo), `SegmentedControl` (abas e filtros), `Toolbar`/`Spacer`, `Badge`, `ListItem`, `EmptyState`, `Banner`, `AgentOfflineBanner` e `confirmDialog()` (no lugar de `window.confirm`).
   - **Densidade compacta** reduz o widget inteiro (CSS `zoom` 0,85) e a grade usa linhas mais baixas na mesma proporção; não é preciso tratar a densidade dentro do widget. Para layouts estreitos, use `context.dimensions.width`.
4. **Registro do Widget no Dashboard**:
   - Para registrar seu widget, importe-o em `app/src/App.tsx` e chame `registerWidget(meuWidget)`.

---

## 📸 Prints do Projeto

> Todos os prints usam um **perfil fictício**: a "Bia" estuda Ciência de Dados, faz freelas de design e tem um canal de viagens no YouTube. Nomes, tarefas, arquivos e históricos foram inventados. O agente também é simulado: nenhum dado da área de transferência, dos arquivos recentes ou das pastas de quem gera os prints aparece nas imagens. Para gerar os prints de novo, rode `npm run prints` em `app/` (usa o Microsoft Edge instalado). As imagens são salvas em `docs/prints/`.

### Uma aba para cada propósito

O canvas pode ter várias abas, cada uma com nome, cor de destaque e widgets próprios. Para trocar de aba, clique nela ou use `Alt+1` a `Alt+9`.

**Estudos:** resumo da aula em Markdown, plano de estudos com o tempo de foco de cada tarefa, Pomodoro preso a uma tarefa, ruído marrom para concentração e snippets do curso.

![Aba Estudos](docs/prints/01-aba-estudos.png)

**Freelas:** Kanban dos clientes com o tempo gasto em cada projeto, entregas da semana (o "Cardápio digital" está vinculado ao card do Kanban), conversões de imagens e vídeos, prazo do projeto e orçamento por hora.

![Aba Freelas](docs/prints/02-aba-freelas.png)

**Canal de Viagens:** roteiro do episódio, pipeline de vídeos, histórico do Downloader de Vídeos, checklist de gravação e conversão de °F para °C.

![Aba Canal de Viagens](docs/prints/03-aba-canal.png)

**Organização:** Baú de Lembranças (histórico da área de transferência), Top 10 Arquivos da Semana, caixa de entrada de ideias e tarefas pessoais.

![Aba Organização](docs/prints/04-aba-organizacao.png)

### Enviar conteúdo entre widgets

Um trecho de uma anotação pode ir para qualquer widget que aceite texto, inclusive em outra aba. O menu agrupa os destinos por aba, começando pela aba atual.

![Menu "Enviar para…"](docs/prints/05-enviar-para-menu.png)

A aba que recebeu o conteúdo ganha um ponto de "novidade" até ser aberta. Nos prints abaixo, a ideia da Caixa de entrada virou um card no Kanban da aba Canal de Viagens.

![Ponto de novidade na aba](docs/prints/06-enviar-para-novidade-na-aba.png)

![Card recebido no Kanban](docs/prints/07-enviar-para-card-recebido.png)

### Tradutor das Anotações (LM Studio)

Para traduzir entre português e inglês, selecione um trecho (ou a anotação inteira) e escolha o idioma. A tradução pode ser copiada, inserida no fim da anotação ou substituir o trecho original.

| Tradução de um trecho | Configurações do tradutor |
|---|---|
| ![Tradução de um trecho](docs/prints/08-tradutor.png) | ![Configurações do tradutor](docs/prints/09-tradutor-configuracoes.png) |

Modelo, prompt de sistema e glossário ficam salvos em cada anotação (e entram nos backups). Nos prints, o prompt e o glossário foram adaptados ao canal de viagens.

> ⚠️ **O tradutor foi feito para o [LM Studio](https://lmstudio.ai/)** rodando no próprio computador (servidor local, padrão `http://127.0.0.1:1234`). Assim, o texto nunca sai da máquina. Só ele foi testado.
>
> Para usar outro provedor, é preciso alterar o código:
>
> - **Servidores locais compatíveis com a API da OpenAI** (por exemplo Ollama ou llama.cpp): o agente já usa `/v1/chat/completions` e, se `/api/v0/models` (exclusivo do LM Studio) falhar, lista os modelos por `/v1/models`. Pode bastar trocar o endereço nas configurações do tradutor, mas isso não foi testado. As mensagens de erro e os textos da tela continuam falando em "LM Studio".
> - **Provedores na nuvem** (OpenAI, Anthropic, Google etc.):
>   1. `validate_base_url` em `agent/src/translate/service.py` só aceita endereços locais (`127.0.0.1`, `localhost`, `::1`), então a regra precisa mudar.
>   2. `_request` não envia chave de API. É preciso incluir o cabeçalho de autenticação e guardar a chave no agente, fora do perfil e dos backups.
>   3. Se a API não for compatível com a da OpenAI, a montagem da requisição e a leitura da resposta também mudam.
>   4. Nesse caso, o texto passa a sair do computador.

### Personalização

Cada widget pode ter uma das 10 cores próprias. O menu da aba permite renomear, trocar a cor de destaque, duplicar, mover e excluir a aba.

| Cor do widget | Menu da aba |
|---|---|
| ![Cor do widget](docs/prints/10-cor-do-widget.png) | ![Menu da aba](docs/prints/11-menu-da-aba.png) |

Em **Meu Perfil** ficam o tema (escuro ou claro), a densidade (confortável ou compacta), o tema do canvas, a cor de destaque da aba atual e o backup automático diário.

![Meu Perfil](docs/prints/12-perfil-aparencia.png)

### Temas

| Claro (Mármore branco) | Oceano | Pôr do sol, densidade compacta |
|---|---|---|
| ![Tema claro](docs/prints/13-tema-claro.png) | ![Tema Oceano](docs/prints/14-tema-oceano.png) | ![Tema Pôr do sol compacto](docs/prints/15-tema-por-do-sol-compacto.png) |

## 🛠️ Licença

Este projeto é disponibilizado sob a licença MIT.
