import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { execFileSync } from 'child_process';
import fs from 'fs';
import http from 'http';
import type { AddressInfo } from 'net';
import path from 'path';

// Cada teste roda num perfil novo do Firefox (localStorage e IndexedDB vazios),
// contra o agente isolado definido em playwright.config.ts.

const backupsDir = () => path.join(process.env.DASHBOARD_E2E_DIR!, 'backups');
const backupFiles = (prefix: string) => (fs.existsSync(backupsDir()) ? fs.readdirSync(backupsDir()).filter((name) => name.startsWith(prefix)) : []);

async function addWidget(page: Page, name: string) {
  const card = page
    .locator('div')
    .filter({ has: page.getByText(name, { exact: true }) })
    .filter({ has: page.getByTitle('Adicionar nesta aba') })
    .last();
  await card.getByTitle('Adicionar nesta aba').click();
}

async function openApp(page: Page) {
  await page.goto('/');
  await expect(page.getByText('Agent respondendo corretamente')).toBeVisible();
}

test('abre com o agente conectado e mostra a versão do app', async ({ page }) => {
  await openApp(page);
  await expect(page.getByText(/^Widgets Locais v\d+\.\d+\.\d+$/)).toBeVisible();
});

test('anotações persistem após recarregar', async ({ page }) => {
  await openApp(page);
  await addWidget(page, 'Anotações Rápidas');
  await page.getByPlaceholder('Escreva suas anotações aqui...').fill('Ligar para o fornecedor às 15h');
  await expect(page.getByTitle(/^Salvo às/)).toBeVisible(); // no tamanho padrão o rodapé é compacto
  await page.reload();
  await expect(page.getByPlaceholder('Escreva suas anotações aqui...')).toHaveValue('Ligar para o fornecedor às 15h');
});

test('tarefas: adicionar, concluir e manter após recarregar', async ({ page }) => {
  await openApp(page);
  await addWidget(page, 'Lista de Tarefas');
  const input = page.getByPlaceholder('Adicionar nova tarefa...');
  await input.fill('Revisar contrato');
  await input.press('Enter');
  await input.fill('Enviar relatório');
  await input.press('Enter');
  await page.getByRole('checkbox', { name: 'Concluir "Revisar contrato"' }).click();
  await expect(page.getByText('1 / 2 concluídas')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Reabrir "Revisar contrato"' })).toBeVisible();
  await expect(page.getByText('1 / 2 concluídas')).toBeVisible();
});

test('tema claro é aplicado e lembrado', async ({ page }) => {
  await openApp(page);
  await page.getByTitle('Meu Perfil').click();
  await page.getByRole('button', { name: 'Claro' }).click();
  await page.getByRole('button', { name: 'Fechar' }).click();
  const background = () => page.locator('#root > div').first().evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await background()).toBe('rgb(248, 250, 252)');
  await page.reload();
  expect(await background()).toBe('rgb(248, 250, 252)');
});

test('Reset Global pede confirmação e salva backup antes de apagar', async ({ page }) => {
  await openApp(page);
  await addWidget(page, 'Anotações Rápidas');
  await page.getByPlaceholder('Escreva suas anotações aqui...').fill('não pode sumir sem aviso');
  await expect(page.getByTitle(/^Salvo às/)).toBeVisible(); // no tamanho padrão o rodapé é compacto
  const manualBefore = backupFiles('manual-').length;

  await page.getByRole('button', { name: /Reset Global/ }).click();
  await page.getByRole('alertdialog', { name: 'Reset Global' }).getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByPlaceholder('Escreva suas anotações aqui...')).toHaveValue('não pode sumir sem aviso');

  await page.getByRole('button', { name: /Reset Global/ }).click();
  await page.getByRole('alertdialog', { name: 'Reset Global' }).getByRole('button', { name: 'Apagar tudo' }).click();
  await expect(page.getByPlaceholder('Escreva suas anotações aqui...')).toHaveCount(0);
  expect(backupFiles('manual-').length).toBe(manualBefore + 1);
});

test('backup automático é feito ao abrir quando está pendente', async ({ page }) => {
  await openApp(page);
  await addWidget(page, 'Hello World SDK'); // cria o perfil
  // Testes anteriores já podem ter feito o backup do horário: volta ao estado "pendente".
  backupFiles('auto-').forEach((name) => fs.unlinkSync(path.join(backupsDir(), name)));
  await page.reload();
  await expect.poll(() => backupFiles('auto-').length, { timeout: 10_000 }).toBe(1);

  await page.getByTitle('Meu Perfil').click();
  await expect(page.getByText(/Último automático: \d{2}\/\d{2}/)).toBeVisible();
  await expect(page.getByText(/Falha no último backup/)).toHaveCount(0);
});

test('Baú e Top 10 funcionam com o agente', async ({ page }) => {
  await openApp(page);
  await addWidget(page, 'Baú de Lembranças');
  await addWidget(page, 'Top 10 Arquivos da Semana');
  await expect(page.getByPlaceholder('Buscar nos textos copiados...')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editados' })).toBeVisible();
  await expect(page.getByText(/não está disponível/)).toHaveCount(0);
});

test('sem agente, os widgets que dependem dele avisam', async ({ page }) => {
  await page.routeWebSocket(/:5299\//, (ws) => ws.close());
  await page.route(/127\.0\.0\.1:5299/, (route) => route.abort());
  await page.goto('/');
  await addWidget(page, 'Baú de Lembranças');
  await addWidget(page, 'Top 10 Arquivos da Semana');
  await expect(page.getByText(/O Agent não está disponível\. Inicie o serviço local para ver o Baú/)).toBeVisible();
  await expect(page.getByText(/ver os arquivos da semana/)).toBeVisible();
  // Widgets locais continuam funcionando normalmente.
  await addWidget(page, 'Regra de Três');
  await page.getByPlaceholder('A', { exact: true }).fill('2');
  await page.getByPlaceholder('B', { exact: true }).fill('10');
  await page.getByPlaceholder('C', { exact: true }).fill('5');
  await expect(page.getByTitle('Clique para copiar')).toHaveText('25');
});

test('seletores não transbordam em widgets estreitos', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openApp(page);
  for (const name of ['Gerador de Ruído', 'Timer Multiferramenta', 'Anotações Rápidas', 'Lista de Tarefas']) await addWidget(page, name);
  await page.waitForTimeout(500);
  const overflowing = await page.locator('[role="group"]').evaluateAll((groups) =>
    groups
      // Transborda na largura ou foi achatado na altura (botões com menos de 18 px).
      .filter((group) => group.scrollWidth > group.clientWidth + 1 || group.getBoundingClientRect().height < 18)
      .map((group) => group.getAttribute('aria-label')),
  );
  expect(overflowing).toEqual([]);
  // Rótulo escondido continua acessível pelo nome do botão.
  await expect(page.getByRole('radio', { name: 'Rosa' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Crono' })).toBeVisible();
});

test('barra lateral compacta mantém o logo inteiro', async ({ page }) => {
  await openApp(page);
  await page.getByTitle('Modo compacto').click();
  const logo = page.getByTitle('Recolher sidebar').locator('xpath=preceding-sibling::div[1]');
  await expect(logo).toBeVisible();
  const box = await logo.boundingBox();
  expect(Math.round(box!.width)).toBe(30);
  expect(Math.round(box!.height)).toBe(30);
});

test('card clicado fica por cima dos vizinhos', async ({ page }) => {
  await openApp(page);
  await addWidget(page, 'Regra de Três');
  await addWidget(page, 'Calculadora de Datas');
  const items = page.locator('[data-widget-instance-id]');
  await items.nth(0).click({ position: { x: 40, y: 60 } });
  await expect(items.nth(0)).toHaveCSS('z-index', '20');
  await expect(items.nth(1)).toHaveCSS('z-index', '1');
  await items.nth(1).click({ position: { x: 40, y: 60 } });
  await expect(items.nth(1)).toHaveCSS('z-index', '20');
  await expect(items.nth(0)).toHaveCSS('z-index', '1');
});

// ── Conversor e Downloader (Fase 7) ──────────────────────────────────────────

const mediaDir = () => path.join(process.env.DASHBOARD_E2E_DIR!, 'media');
const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

test('conversor: envia uma imagem ao agente e salva o resultado', async ({ page }) => {
  await openApp(page);
  await addWidget(page, 'Conversor de Arquivos');
  await page.getByLabel('Arquivo para converter').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: PNG_1PX });
  await page.getByLabel('Formato de saída').selectOption('jpg');
  await page.getByRole('button', { name: 'Converter arquivo' }).click();
  const job = page.getByTestId('media-job').filter({ hasText: 'foto_convertido.jpg' });
  await expect(job).toContainText('Concluído');
  expect(fs.readFileSync(path.join(mediaDir(), 'foto_convertido.jpg')).subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
});

test('downloader: pré-visualiza e baixa o áudio de um vídeo (servidor local)', async ({ page }) => {
  test.skip(!hasFfmpeg, 'ffmpeg não instalado');
  test.setTimeout(120_000);
  const siteDir = path.join(process.env.DASHBOARD_E2E_DIR!, 'site');
  fs.mkdirSync(siteDir, { recursive: true });
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=15:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', path.join(siteDir, 'palestra.mp4')]);
  const server = http.createServer((request, response) => {
    const file = path.join(siteDir, path.basename(request.url ?? ''));
    if (!fs.existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': fs.statSync(file).size });
    fs.createReadStream(file).pipe(response);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/palestra.mp4`;
    await openApp(page);
    await addWidget(page, 'Downloader de Vídeos');
    await page.getByLabel('Link do vídeo').fill(url);
    await expect(page.getByTestId('download-preview')).toContainText('palestra', { timeout: 30_000 });
    // No tamanho padrão os rótulos cabem: o seletor não pode cair para só ícones.
    await expect(page.getByRole('button', { name: 'Vídeo + áudio' })).toHaveText('Vídeo + áudio');
    await page.getByRole('button', { name: 'Só áudio' }).click();
    await page.getByRole('button', { name: /^Baixar/ }).click();
    const job = page.getByTestId('media-job').filter({ hasText: 'palestra.mp3' });
    await expect(job).toContainText('Concluído', { timeout: 60_000 });
    expect(fs.existsSync(path.join(mediaDir(), 'palestra.mp3'))).toBe(true);
  } finally {
    server.close();
  }
});

test('enviar para: tarefa vinculada entre Lista de Tarefas e Kanban', async ({ page }) => {
  await openApp(page);
  await addWidget(page, 'Lista de Tarefas');
  await addWidget(page, 'Mini-Kanban');
  await page.getByLabel('Nova tarefa', { exact: true }).fill('Fechar orçamento');
  await page.getByLabel('Nova tarefa', { exact: true }).press('Enter');
  await page.getByRole('button', { name: 'Enviar tarefa para…' }).click();
  await page.getByRole('menuitem', { name: 'Mini-Kanban' }).click();
  await expect(page.getByText('Enviado para Mini-Kanban.')).toBeVisible();

  const card = page.getByTestId('kanban-card').filter({ hasText: 'Fechar orçamento' });
  await card.getByRole('button', { name: 'Mudar para: Concluído' }).click();
  await expect(page.getByRole('checkbox', { name: 'Reabrir "Fechar orçamento"' })).toHaveAttribute('aria-checked', 'true');

  // O vínculo sobrevive ao recarregar: reabrir na lista tira o card do "Concluído".
  await page.reload();
  await page.getByRole('checkbox', { name: 'Reabrir "Fechar orçamento"' }).click();
  await expect(page.getByTestId('kanban-card').filter({ hasText: 'Fechar orçamento' }).getByRole('button', { name: 'Mudar para: À Fazer' })).toHaveAttribute('aria-pressed', 'true');
});

test('arquivo gerado pelo Conversor entra no Top 10 e vai para as Anotações', async ({ page }) => {
  await openApp(page);
  await addWidget(page, 'Top 10 Arquivos da Semana');
  await addWidget(page, 'Conversor de Arquivos');
  await addWidget(page, 'Anotações Rápidas');
  await page.getByLabel('Arquivo para converter').setInputFiles({ name: 'grafico.png', mimeType: 'image/png', buffer: PNG_1PX });
  await page.getByLabel('Formato de saída').selectOption('webp');
  await page.getByRole('button', { name: 'Converter arquivo' }).click();
  await expect(page.getByTestId('media-job').filter({ hasText: 'grafico_convertido.webp' })).toContainText('Concluído');

  // O agente avisa o Top 10 em até ~5 s.
  const topLink = page.getByRole('link', { name: 'grafico_convertido.webp' });
  await expect(topLink).toBeVisible({ timeout: 15_000 });

  await page.getByTestId('top-file').filter({ has: topLink }).getByRole('button', { name: 'Enviar arquivo para…' }).click();
  await page.getByRole('menuitem', { name: 'Anotações Rápidas' }).click();
  await expect(page.getByPlaceholder('Escreva suas anotações aqui...')).toHaveValue(/\[📄 grafico_convertido\.webp\]\(<file:\/\/\/.+grafico_convertido\.webp>\)/);
});

test('abas: criar, renomear, widgets separados, Alt+número e manter após recarregar', async ({ page }) => {
  await openApp(page);
  await addWidget(page, 'Timer Multiferramenta');
  await page.getByTitle('Iniciar').click();

  await page.getByRole('button', { name: 'Nova aba' }).click();
  const name = page.getByRole('textbox', { name: 'Nome da aba' });
  await name.fill('Pessoal');
  await name.press('Enter');
  await expect(page.getByRole('tab', { name: /Pessoal/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('"Pessoal" está vazia')).toBeVisible();
  await addWidget(page, 'Anotações Rápidas');
  await expect(page.getByPlaceholder('Escreva suas anotações aqui...')).toBeVisible();
  await expect(page.getByText(/^2[45]:\d\d$/)).toBeHidden();

  // O timer da outra aba continua correndo enquanto ela está oculta.
  await page.waitForTimeout(2500);
  await page.keyboard.press('Alt+1');
  await expect(page.getByRole('tab', { name: /Aba 1/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText(/^24:5\d$/)).toBeVisible();
  await expect(page.getByPlaceholder('Escreva suas anotações aqui...')).toBeHidden();

  await page.reload();
  await expect(page.getByRole('tab')).toHaveText([/Aba 1\s*1/, /Pessoal\s*1/]);
  await page.keyboard.press('Alt+2');
  await expect(page.getByPlaceholder('Escreva suas anotações aqui...')).toBeVisible();
});

test('abas: perfil antigo vira "Aba 1" com backup manual antes', async ({ page }) => {
  await openApp(page);
  const before = backupFiles('manual-').length;
  await page.evaluate(() => {
    localStorage.setItem(
      'dashboard_profile_v1',
      JSON.stringify({
        schemaVersion: 1,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        appearance: { theme: 'dark', density: 'comfortable', accentColor: 'violet', canvasPreset: 'default' },
        widgets: [{ instanceId: 'todo-1', widgetId: 'todo', layout: { i: 'todo-1', x: 0, y: 0, w: 4, h: 6 }, config: {} }],
      }),
    );
  });
  await page.reload();
  const notice = page.getByTestId('tabs-notice');
  await expect(notice).toContainText('Seu canvas virou a aba "Aba 1"');
  await expect(page.getByRole('tab', { name: /Aba 1/ })).toBeVisible();
  await expect(page.getByPlaceholder('Adicionar nova tarefa...')).toBeVisible();
  await expect(notice).toContainText('cópia de segurança foi salva na pasta de backups');
  await expect.poll(() => backupFiles('manual-').length).toBe(before + 1);
  const newest = backupFiles('manual-').sort().pop()!;
  const backup = JSON.parse(fs.readFileSync(path.join(backupsDir(), newest), 'utf-8'));
  expect(backup.profile.schemaVersion).toBe(1);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('dashboard_profile_v1')!).schemaVersion)).toBe(2);

  await notice.getByRole('button', { name: 'Entendi' }).click();
  await page.reload();
  await expect(page.getByRole('tab', { name: /Aba 1/ })).toBeVisible();
  await expect(page.getByTestId('tabs-notice')).toHaveCount(0);
});

test('abas: "Enviar para…" leva conteúdo para widget de outra aba', async ({ page }) => {
  await openApp(page);
  await addWidget(page, 'Lista de Tarefas');
  await page.getByRole('button', { name: 'Nova aba' }).click();
  await page.getByRole('textbox', { name: 'Nome da aba' }).press('Enter');
  await addWidget(page, 'Anotações Rápidas');
  const notes = page.getByPlaceholder('Escreva suas anotações aqui...');
  await notes.fill('Revisar orçamento');
  await expect(page.getByTitle(/^Salvo às/)).toBeVisible();
  await notes.selectText();
  await page.getByRole('button', { name: 'Enviar seleção para…' }).click();
  const menu = page.getByRole('menu');
  await expect(menu).toContainText('Aba 1');
  await menu.getByRole('menuitem', { name: 'Lista de Tarefas' }).click();
  await expect(page.getByText('Enviado para Lista de Tarefas (aba Aba 1).')).toBeVisible();
  await expect(page.getByRole('tab', { name: /Aba 1/ }).getByRole('img', { name: 'Recebeu conteúdo novo' })).toBeVisible();
  await page.getByRole('tab', { name: /Aba 1/ }).click();
  await expect(page.getByRole('tabpanel').getByText('Revisar orçamento', { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Recebeu conteúdo novo' })).toHaveCount(0);
});
