import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { notesWidget } from './index';
import { escapeHtml, htmlToMarkdown, markdownToHtml, migrateLegacyContent } from './markdown';
import { FakeAgentClient, MemoryStorage, renderWidget } from '../../test/harness';

const LEGACY_PLACEHOLDER = 'Escreva em modo visual rico (cole imagens, negrito, etc)...';

describe('Anotações — conversão Markdown', () => {
  it('Markdown → HTML sanitizado (sem scripts nem handlers)', () => {
    const html = markdownToHtml('# Título\n\n**negrito**\n\n<img src=x onerror="alert(1)"><script>alert(2)</script>');
    expect(html).toContain('<h1>Título</h1>');
    expect(html).toContain('<strong>negrito</strong>');
    expect(html).not.toMatch(/onerror|<script/);
  });

  it('HTML → Markdown preserva listas, links e tabelas', () => {
    expect(htmlToMarkdown('<ul><li>um</li><li>dois</li></ul>')).toBe('-   um\n-   dois');
    expect(htmlToMarkdown('<a href="https://ex.com">link</a> <em>it</em>')).toBe('[link](https://ex.com) *it*');
    expect(htmlToMarkdown('<table><tr><th>A</th></tr><tr><td>1</td></tr></table>')).toContain('| A |');
  });

  it('ida e volta mantém o texto', () => {
    const markdown = '## Reunião\n\n-   item **importante**\n-   outro';
    expect(htmlToMarkdown(markdownToHtml(markdown))).toBe(markdown);
  });

  it('escapa HTML de texto colado', () => {
    expect(escapeHtml('<b>"x" & y</b>')).toBe('&lt;b&gt;&quot;x&quot; &amp; y&lt;/b&gt;');
  });

  it('migra notas antigas: remove o placeholder e converte HTML', () => {
    expect(migrateLegacyContent(`${LEGACY_PLACEHOLDER}<em></em>`)).toEqual({ content: '', changed: true });
    expect(migrateLegacyContent('<p>Olá <strong>mundo</strong></p>')).toEqual({ content: 'Olá **mundo**', changed: true });
    expect(migrateLegacyContent('texto puro')).toEqual({ content: 'texto puro', changed: false });
  });
});

describe('Anotações — widget', () => {
  const textarea = () => screen.getByPlaceholderText('Escreva suas anotações aqui...');

  it('salva automaticamente e restaura após recarregar', async () => {
    const user = userEvent.setup();
    const view = renderWidget(notesWidget);
    await user.type(await screen.findByPlaceholderText('Escreva suas anotações aqui...'), 'Lembrar do backup');
    await waitFor(() => expect(view.storage.data.get('content')).toBe('Lembrar do backup'), { timeout: 2000 });
    expect(screen.getByText(/Salvo às/)).toBeInTheDocument();
    expect(screen.getByText('17 caracteres')).toBeInTheDocument();

    view.reload();
    await waitFor(() => expect(textarea()).toHaveValue('Lembrar do backup'));
  });

  it('desmontar com gravação pendente não perde texto', async () => {
    const view = renderWidget(notesWidget);
    fireEvent.change(await screen.findByPlaceholderText('Escreva suas anotações aqui...'), { target: { value: 'último' } });
    view.unmount();
    await waitFor(() => expect(view.storage.data.get('content')).toBe('último'));
  });

  it('modo Markdown renderiza o conteúdo e guarda o modo escolhido', async () => {
    const user = userEvent.setup();
    const storage = new MemoryStorage();
    await storage.set('content', '# Plano\n\n- [x] feito');
    await storage.set('contentFormat', 'markdown');
    renderWidget(notesWidget, { storage });
    await user.click(await screen.findByTitle('Markdown'));
    expect(screen.getByRole('heading', { name: 'Plano' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toBeChecked();
    expect(storage.data.get('mode')).toBe('markdown');
  });

  it('modo Rich mostra o Markdown formatado e salva edições como Markdown', async () => {
    const user = userEvent.setup();
    const storage = new MemoryStorage();
    await storage.set('content', 'Texto **forte**');
    await storage.set('contentFormat', 'markdown');
    renderWidget(notesWidget, { storage });
    await user.click(await screen.findByTitle('Rich'));
    const editor = document.querySelector('.notes-rich') as HTMLDivElement;
    await waitFor(() => expect(editor.innerHTML).toContain('<strong>forte</strong>'));

    editor.innerHTML = '<p>Texto <strong>forte</strong> e <em>itálico</em></p>';
    fireEvent.input(editor);
    fireEvent.blur(editor);
    await waitFor(() => expect(storage.data.get('content')).toBe('Texto **forte** e *itálico*'));
    // O placeholder do Rich é só visual (CSS), nunca vira conteúdo.
    expect(storage.data.get('content')).not.toContain(LEGACY_PLACEHOLDER);
  });

  it('migra nota antiga ao abrir e guarda o original', async () => {
    const storage = new MemoryStorage();
    await storage.set('content', `<p>Antiga</p>${LEGACY_PLACEHOLDER}`);
    renderWidget(notesWidget, { storage });
    await waitFor(() => expect(textarea()).toHaveValue('Antiga'));
    expect(storage.data.get('contentLegacy')).toBe(`<p>Antiga</p>${LEGACY_PLACEHOLDER}`);
    expect(storage.data.get('contentFormat')).toBe('markdown');
  });

  it('Apagar pede confirmação (segundo clique)', async () => {
    const user = userEvent.setup();
    const storage = new MemoryStorage();
    await storage.set('content', 'algo');
    await storage.set('contentFormat', 'markdown');
    renderWidget(notesWidget, { storage });
    await waitFor(() => expect(textarea()).toHaveValue('algo'));
    await user.click(screen.getByTitle('Apagar anotação'));
    expect(textarea()).toHaveValue('algo');
    await user.click(screen.getByTitle('Clique novamente para apagar a anotação'));
    expect(textarea()).toHaveValue('');
    await waitFor(() => expect(storage.data.get('content')).toBe(''));
  });

  it('copia o conteúdo em Markdown', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    const storage = new MemoryStorage();
    await storage.set('content', '**oi**');
    await storage.set('contentFormat', 'markdown');
    renderWidget(notesWidget, { storage });
    await waitFor(() => expect(textarea()).toHaveValue('**oi**'));
    await user.click(screen.getByTitle(/Copiar/));
    expect(writeText).toHaveBeenCalledWith('**oi**');
  });

  it('em largura estreita o rodapé mostra só ícones', async () => {
    renderWidget(notesWidget, { width: 300 });
    await screen.findByPlaceholderText('Escreva suas anotações aqui...');
    expect(screen.queryByText('Texto')).not.toBeInTheDocument();
    expect(screen.getByTitle('0 caracteres')).toHaveTextContent('0');
  });
});

describe('Anotações — tradutor (LM Studio via agente)', () => {
  async function setup(content: string) {
    const storage = new MemoryStorage();
    await storage.set('content', content);
    await storage.set('contentFormat', 'markdown');
    const agent = new FakeAgentClient(true).route('POST', '/translate', ({ body }: any) => {
      const payload = JSON.parse(body);
      return { translation: `EN:${payload.text}`, target: 'en', model: payload.model, seconds: 3 };
    });
    const view = renderWidget(notesWidget, { storage, agent });
    await screen.findByDisplayValue(content);
    return { storage, agent, view };
  }

  it('traduz a anotação com prompt, glossário e modelo padrão e insere no fim', async () => {
    const user = userEvent.setup();
    const { storage, agent } = await setup('O prazo da planilha mudou.');
    await user.click(screen.getByRole('button', { name: 'Traduzir (seleção ou anotação)' }));
    await user.click(screen.getByRole('menuitem', { name: 'Para inglês (EN)' }));
    expect(await screen.findByText('EN:O prazo da planilha mudou.')).toBeInTheDocument();

    const sent = agent.requests.find((request) => request.path === '/translate')!.body;
    expect(sent.target).toBe('en');
    expect(sent.model).toBe('google/gemma-4-e4b');
    expect(sent.systemPrompt).toMatch(/Keep the tone and register of the original text/);
    expect(sent.glossary).toContainEqual({ source: 'prazo', target: 'deadline' });
    expect(sent.glossary).toContainEqual({ source: 'reunião de alinhamento', target: 'alignment meeting' });

    await user.click(screen.getByRole('button', { name: 'Inserir no fim da anotação' }));
    await waitFor(async () => expect(await storage.get('content')).toBe('O prazo da planilha mudou.\n\nEN:O prazo da planilha mudou.'));
  });

  it('traduz só o trecho selecionado e substitui no lugar', async () => {
    const user = userEvent.setup();
    const { storage } = await setup('Início. Trecho alvo. Fim.');
    const area = screen.getByLabelText('Texto da anotação') as HTMLTextAreaElement;
    area.setSelectionRange(8, 20);
    await user.click(screen.getByRole('button', { name: 'Traduzir (seleção ou anotação)' }));
    await user.click(screen.getByRole('menuitem', { name: 'Detectar o idioma' }));
    await screen.findByText('EN:Trecho alvo.');
    await user.click(screen.getByRole('button', { name: 'Substituir o trecho selecionado' }));
    await waitFor(async () => expect(await storage.get('content')).toBe('Início. EN:Trecho alvo. Fim.'));
  });

  it('explica quando o agente está desligado', async () => {
    const user = userEvent.setup();
    const { agent } = await setup('Texto');
    agent.disconnect();
    await user.click(screen.getByRole('button', { name: 'Traduzir (seleção ou anotação)' }));
    await user.click(screen.getByRole('menuitem', { name: 'Para inglês (EN)' }));
    expect(await screen.findByText('Inicie o agente local para traduzir.')).toBeInTheDocument();
  });
});

describe('Anotações — tradutor: avisos e modelos', () => {
  it('agente antigo (404) pede para reiniciar o agente', async () => {
    const user = userEvent.setup();
    const storage = new MemoryStorage();
    await storage.set('content', 'Texto');
    await storage.set('contentFormat', 'markdown');
    const agent = new FakeAgentClient(true).route('POST', '/translate', () => {
      throw new Error('Not Found');
    });
    renderWidget(notesWidget, { storage, agent });
    await screen.findByDisplayValue('Texto');
    await user.click(screen.getByRole('button', { name: 'Traduzir (seleção ou anotação)' }));
    await user.click(screen.getByRole('menuitem', { name: 'Para inglês (EN)' }));
    expect(await screen.findByText(/Reinicie o agente para ativar o tradutor/)).toBeInTheDocument();
  });

  const modelValues = async () =>
    Array.from(((await screen.findByLabelText('Modelo')) as HTMLSelectElement).options).map((option) => option.textContent);

  async function openSettings(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: 'Traduzir (seleção ou anotação)' }));
    await user.click(screen.getByRole('menuitem', { name: /Configurações do tradutor/ }));
  }

  it('atualiza a lista de modelos ao abrir e guarda para a próxima vez', async () => {
    const user = userEvent.setup();
    const agent = new FakeAgentClient(true)
      .route('GET', '/translate/models', { items: [{ id: 'modelo-a', loaded: true }, { id: 'modelo-b', loaded: false }], baseUrl: 'http://127.0.0.1:1234' })
      .route('GET', '/translate/settings', { baseUrl: 'http://127.0.0.1:1234' });
    const view = renderWidget(notesWidget, { agent });
    await waitFor(() => expect(agent.requests.some((request) => request.path === '/translate/models')).toBe(true));
    await waitFor(async () => expect((await view.storage.get<any>('translator_models'))?.items).toHaveLength(2));

    await user.click(screen.getByRole('button', { name: 'Traduzir (seleção ou anotação)' }));
    await user.click(screen.getByRole('menuitem', { name: /Configurações do tradutor/ }));
    // O padrão (gemma) não está instalado: aparece marcado e com aviso.
    expect(await modelValues()).toEqual(['google/gemma-4-e4b (não instalado)', 'modelo-a (carregado)', 'modelo-b']);
    expect(screen.getByText(/não está mais instalado no LM Studio/)).toBeInTheDocument();
  });

  it('botão de atualizar tira da lista os modelos excluídos', async () => {
    const user = userEvent.setup();
    const storage = new MemoryStorage();
    await storage.set('translator', { model: 'modelo-a' });
    let installed = [{ id: 'modelo-a', loaded: true }, { id: 'modelo-velho', loaded: false }];
    const agent = new FakeAgentClient(true)
      .route('GET', '/translate/models', () => ({ items: installed, baseUrl: 'http://127.0.0.1:1234' }))
      .route('GET', '/translate/settings', { baseUrl: 'http://127.0.0.1:1234' });
    renderWidget(notesWidget, { storage, agent });
    await openSettings(user);
    await waitFor(async () => expect(await modelValues()).toEqual(['modelo-a (carregado)', 'modelo-velho']));

    installed = [{ id: 'modelo-a', loaded: true }];
    await user.click(screen.getByRole('button', { name: 'Atualizar lista de modelos' }));
    await waitFor(async () => expect(await modelValues()).toEqual(['modelo-a (carregado)']));
    expect(screen.getByRole('status')).toHaveTextContent(/1 modelo\(s\) no LM Studio/);
  });

  it('LM Studio fechado: mantém a última lista e avisa', async () => {
    const user = userEvent.setup();
    const storage = new MemoryStorage();
    await storage.set('translator', { model: 'modelo-a' });
    await storage.set('translator_models', { items: [{ id: 'modelo-a', loaded: null }], checkedAt: 1 });
    const agent = new FakeAgentClient(true)
      .route('GET', '/translate/models', () => {
        throw new Error('O LM Studio não está respondendo');
      })
      .route('GET', '/translate/settings', { baseUrl: 'http://127.0.0.1:1234' });
    renderWidget(notesWidget, { storage, agent });
    await openSettings(user);
    expect(await modelValues()).toEqual(['modelo-a']);
    expect(await screen.findByText('O LM Studio não está respondendo')).toBeInTheDocument();
  });
});
