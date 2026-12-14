import { expect, test } from '@playwright/test';
import type { Locator, Page, Route } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { TAB, buildAgentFixtures, buildProfile, buildRecords } from './demo-data';

/** Segunda-feira, 14/12/2026, 15:20 (horário de Brasília). */
const NOW = new Date('2026-12-14T15:20:00-03:00');

// Prints do README com o perfil fictício (ver playwright.prints.config.ts).
// Saída: docs/prints (ou a pasta em PRINTS_DIR).

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.env.PRINTS_DIR ?? path.resolve(here, '../../docs/prints');
const AGENT = /127\.0\.0\.1:5399/;

type Fixtures = ReturnType<typeof buildAgentFixtures>;

/** Agente falso: responde no formato da API real, só com dados de demonstração. */
async function mockAgent(page: Page, fx: Fixtures) {
  await page.routeWebSocket(/:5399\/ws/, (ws) => {
    ws.onMessage((raw) => {
      const message = JSON.parse(String(raw));
      if (message.type === 'handshake') ws.send(JSON.stringify({ type: 'handshake:ack' }));
      if (message.type === 'clipboard:status') ws.send(JSON.stringify({ type: 'clipboard:status', payload: { paused: false } }));
    });
  });

  const json = (route: Route, body: unknown) =>
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });

  await page.route(AGENT, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' },
      });
    }
    const url = new URL(request.url());
    const p = url.pathname;
    if (p === '/auth/token') return json(route, { token: 'demo' });
    if (p === '/media/tools') return json(route, fx.mediaTools);
    if (p === '/media/settings') return json(route, fx.mediaSettings);
    if (p === '/media/jobs') return json(route, { items: url.searchParams.get('kind') === 'download' ? fx.downloads : fx.conversions });
    if (p === '/files/top') return json(route, fx.top);
    if (p === '/bau/items') return json(route, fx.bau);
    if (p === '/backups/status') return json(route, fx.backupStatus);
    if (p === '/backups') return json(route, request.method() === 'GET' ? fx.backups : { name: 'manual-demo.json' });
    if (p === '/system/autostart') return json(route, fx.autostart);
    if (p === '/translate/models') return json(route, fx.translateModels);
    if (p === '/translate/settings') return json(route, { baseUrl: fx.translateModels.baseUrl });
    if (p === '/translate') return json(route, fx.translation);
    return json(route, {});
  });
}

/** Grava o perfil (localStorage) e os dados dos widgets (IndexedDB) e recarrega. */
async function seed(page: Page) {
  // 1º o perfil: ao abrir com widgets no canvas, o próprio app cria o banco (Dexie).
  await page.goto('/');
  await page.evaluate((profile) => localStorage.setItem('dashboard_profile_v1', JSON.stringify(profile)), buildProfile(NOW));
  await page.reload();
  await expect(page.getByText('Agent respondendo corretamente')).toBeVisible();
  await page.waitForTimeout(1500);
  // 2º os dados dos widgets, no banco já criado; depois recarrega para que todos leiam.
  await page.evaluate(async (records) => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('DashboardWidgetsDB');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        try {
          const tx = open.result.transaction('kvStore', 'readwrite');
          const store = tx.objectStore('kvStore');
          store.clear();
          records.forEach((record) => store.put(record));
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        } catch (error) {
          reject(error);
        }
      };
    });
  }, buildRecords(NOW));
  await page.reload();
  await expect(page.getByText('Agent respondendo corretamente')).toBeVisible();
}

/** Trava de segurança: o único usuário que pode aparecer nos prints é o fictício. */
async function assertOnlyDemoData(page: Page) {
  const text = await page.locator('body').innerText();
  expect(text, 'caminho de usuário real no print').not.toMatch(/[A-Z]:\\Users\\(?!bia\\)/i);
  expect(text, 'caminho de usuário real no print').not.toMatch(/\/(home|Users)\/(?!bia\/)[^/\s]+\//);
}

async function shot(page: Page, name: string) {
  await page.waitForTimeout(700); // animações e listas do agente
  await assertOnlyDemoData(page);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
}

/** Print de um recorte: a união das caixas dos elementos, com uma margem. */
async function clipShot(page: Page, name: string, targets: Locator[], pad = 16) {
  await page.waitForTimeout(500);
  await assertOnlyDemoData(page);
  const boxes = (await Promise.all(targets.map((target) => target.boundingBox()))).filter((box): box is NonNullable<typeof box> => !!box);
  const viewport = page.viewportSize()!;
  const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
  const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
  const right = Math.min(viewport.width, Math.max(...boxes.map((b) => b.x + b.width)) + pad);
  const bottom = Math.min(viewport.height, Math.max(...boxes.map((b) => b.y + b.height)) + pad);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), clip: { x, y, width: right - x, height: bottom - y } });
}

async function openTab(page: Page, title: string) {
  await page.getByRole('tab', { name: title }).click();
}

/** Card do widget no canvas, pelo título da barra (n = ordem, se houver mais de um na aba). */
const card = (page: Page, title: string, n = 0) => page.locator('.react-grid-item').filter({ visible: true }).filter({ hasText: title }).nth(n);

/** Calculadora de Datas e Regra de Três não guardam os valores: preenche a cada print. */
async function fillCalculators(page: Page) {
  await card(page, 'Calculadora de Datas').locator('input[type="date"]').nth(1).fill('2027-01-29');
  const regra = card(page, 'Regra de Três');
  await regra.getByPlaceholder('A', { exact: true }).fill('8');
  await regra.getByPlaceholder('B', { exact: true }).fill('480');
  await regra.getByPlaceholder('C', { exact: true }).fill('20');
}

/** Troca a aparência gravada no perfil e recarrega. */
async function setAppearance(page: Page, appearance: Record<string, string>, activeTabId: string) {
  await page.evaluate(
    ({ appearance, activeTabId }) => {
      const profile = JSON.parse(localStorage.getItem('dashboard_profile_v1')!);
      profile.appearance = { ...profile.appearance, ...appearance };
      profile.activeTabId = activeTabId;
      localStorage.setItem('dashboard_profile_v1', JSON.stringify(profile));
    },
    { appearance, activeTabId },
  );
  await page.reload();
  await expect(page.getByText('Agent respondendo corretamente')).toBeVisible();
}

test('prints do README', async ({ page }) => {
  fs.mkdirSync(OUT, { recursive: true });
  page.on('pageerror', (error) => console.log(`[erro na página] ${error.stack ?? error.message}`));
  // Relógio fixo: datas e horários dos prints não dependem de quando são gerados.
  await page.clock.setFixedTime(NOW);
  await mockAgent(page, buildAgentFixtures(NOW.getTime()));
  await seed(page);

  // ── Uma aba por propósito ────────────────────────────────────────────────
  await openTab(page, 'Estudos');
  await shot(page, '01-aba-estudos');

  await openTab(page, 'Freelas');
  await fillCalculators(page);
  await shot(page, '02-aba-freelas');

  await openTab(page, 'Canal de Viagens');
  await shot(page, '03-aba-canal');

  await openTab(page, 'Organização');
  await shot(page, '04-aba-organizacao');

  // ── "Enviar para…": um trecho da Caixa de entrada vira card no Kanban de outra aba ──
  const inbox = card(page, 'Anotações Rápidas');
  await inbox.locator('textarea').evaluate((area: HTMLTextAreaElement) => {
    const line = 'Série "1 dia em…" com cidades pequenas do interior';
    const start = area.value.indexOf(line);
    area.focus();
    area.setSelectionRange(start, start + line.length);
  });
  await inbox.getByRole('button', { name: 'Enviar seleção para…' }).click();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  await menu.evaluate((element) => (element.scrollTop = element.scrollHeight)); // mostra os destinos da aba Canal de Viagens
  await clipShot(page, '05-enviar-para-menu', [inbox, menu]);
  await menu.getByRole('menuitem', { name: 'Mini-Kanban' }).nth(1).click(); // o 2º é o da aba Canal de Viagens
  await expect(page.getByLabel('Recebeu conteúdo novo')).toBeVisible();
  await page.waitForTimeout(400);
  await clipShot(page, '06-enviar-para-novidade-na-aba', [page.getByRole('tablist', { name: 'Abas do canvas' })], 10);

  await openTab(page, 'Canal de Viagens');
  await expect(card(page, 'Mini-Kanban')).toContainText('1 dia em');
  await clipShot(page, '07-enviar-para-card-recebido', [card(page, 'Mini-Kanban')], 10);

  // ── Tradutor das Anotações (LM Studio) ───────────────────────────────────
  const roteiro = card(page, 'Anotações Rápidas');
  await roteiro.locator('p', { hasText: 'Quatro dias na Chapada' }).evaluate((paragraph) => {
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await roteiro.getByRole('button', { name: 'Traduzir (seleção ou anotação)' }).click();
  await page.getByRole('menuitem', { name: 'Para inglês (EN)' }).click();
  await expect(roteiro.getByRole('region', { name: 'Tradução' })).toContainText('backpacker budget');
  await page.evaluate(() => window.getSelection()?.removeAllRanges());
  await clipShot(page, '08-tradutor', [roteiro], 10);

  await roteiro.getByRole('button', { name: 'Traduzir (seleção ou anotação)' }).click();
  await page.getByRole('menuitem', { name: /Configurações do tradutor/ }).click();
  await expect(roteiro.getByRole('dialog', { name: 'Configurações do tradutor' })).toContainText('modelo(s) no LM Studio');
  await clipShot(page, '09-tradutor-configuracoes', [roteiro], 10);
  await roteiro.getByRole('dialog', { name: 'Configurações do tradutor' }).getByRole('button', { name: 'Cancelar' }).click();

  // ── Personalização ───────────────────────────────────────────────────────
  const conversor = card(page, 'Conversor de Unidades');
  await conversor.getByTitle('Escolher cor da instância').click();
  await clipShot(page, '10-cor-do-widget', [conversor], 10);
  await page.keyboard.press('Escape');
  await page.mouse.click(1590, 990);

  await page.getByRole('button', { name: 'Opções da aba Canal de Viagens' }).click();
  await expect(page.getByRole('menu')).toBeVisible();
  await clipShot(page, '11-menu-da-aba', [page.getByRole('tablist', { name: 'Abas do canvas' }), page.getByRole('menu')], 10);
  await page.keyboard.press('Escape');

  await page.getByTitle('Meu Perfil').click();
  await shot(page, '12-perfil-aparencia');
  await page.getByRole('button', { name: 'Fechar', exact: true }).click();

  // ── Temas ────────────────────────────────────────────────────────────────
  await setAppearance(page, { theme: 'light', canvasPreset: 'whiteMarble' }, TAB.freelas);
  await fillCalculators(page);
  await shot(page, '13-tema-claro');
  await setAppearance(page, { theme: 'dark', canvasPreset: 'ocean' }, TAB.canal);
  await shot(page, '14-tema-oceano');
  await setAppearance(page, { theme: 'dark', canvasPreset: 'sunset', density: 'compact' }, TAB.estudos);
  await shot(page, '15-tema-por-do-sol-compacto');
});
