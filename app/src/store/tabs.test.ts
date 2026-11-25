import { beforeEach, describe, expect, it } from 'vitest';
import { buildActionTargets, instancesOfTab, useDashboardStore } from './dashboardStore';
import { db, PROFILE_STORAGE_KEY } from '../sdk/storage';
import { ActionBus, INBOX_KEY, sentNotice } from '../sdk/actions';
import { PRE_TABS_PROFILE_KEY, TABS_NOTICE_KEY } from '../sdk/tabs';
import { runPreTabsBackup, PRE_TABS_BACKUP_DONE_KEY } from '../sdk/autoBackup';
import { FakeAgentClient } from '../test/harness';
import { notesWidget } from '../widgets/notes';
import { todoWidget } from '../widgets/todo';
import { kanbanWidget } from '../widgets/kanban';

const store = () => useDashboardStore.getState();
const saved = () => JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY)!);
const tabIds = () => store().tabs.map((tab) => tab.id);

beforeEach(async () => {
  localStorage.clear();
  await db.kvStore.clear();
  useDashboardStore.setState({
    activeInstances: [],
    registeredWidgets: new Map(),
    tabs: [{ id: 'tab-1', title: 'Aba 1', color: 'sky' }],
    activeTabId: 'tab-1',
    tabsWithNews: [],
    tabsNotice: false,
    accentColor: 'sky',
  });
  [notesWidget, todoWidget, kanbanWidget].forEach((widget) => store().registerWidget(widget as any));
});

describe('Abas: criar, renomear, cor e ordem', () => {
  it('nova aba vem vazia, ativa, com nome e cor livres; widgets entram na aba aberta', () => {
    store().addWidgetToCanvas('notes');
    const id = store().addTab()!;
    expect(store().tabs[1]).toMatchObject({ id, title: 'Aba 2', color: 'violet' });
    expect(store().activeTabId).toBe(id);
    expect(store().accentColor).toBe('violet');

    store().addWidgetToCanvas('todo');
    const [notes, todo] = store().activeInstances;
    expect(notes.tabId).toBe('tab-1');
    expect(todo.tabId).toBe(id);
    // Cada aba tem a própria grade: o primeiro widget da aba nova começa no canto.
    expect(todo.layout).toMatchObject({ x: 0, y: 0 });
    expect(saved()).toMatchObject({ schemaVersion: 2, activeTabId: id, tabs: [{ id: 'tab-1' }, { id }] });
  });

  it('renomeia (sem nome vazio), troca a cor e a cor da aba aberta vira o destaque', () => {
    store().renameTab('tab-1', '  Trabalho  ');
    store().renameTab('tab-1', '   ');
    expect(store().tabs[0].title).toBe('Trabalho');

    store().setTabColor('tab-1', 'rose');
    expect(store().accentColor).toBe('rose');
    store().setAppearance({ accentColor: 'amber' });
    expect(store().tabs[0].color).toBe('amber');

    const other = store().addTab()!;
    store().setTabColor('tab-1', 'indigo');
    expect(store().accentColor).not.toBe('indigo');
    store().setActiveTab('tab-1');
    expect(store().accentColor).toBe('indigo');
    expect(other).toBeTruthy();
  });

  it('move abas e limita a ordem às pontas', () => {
    const b = store().addTab()!;
    const c = store().addTab()!;
    store().moveTab(c, 0);
    expect(tabIds()).toEqual([c, 'tab-1', b]);
    store().moveTab('tab-1', 99);
    expect(tabIds()).toEqual([c, b, 'tab-1']);
  });

  it('Reorganizar mexe só na aba aberta', () => {
    store().addWidgetToCanvas('notes');
    const first = store().activeInstances[0];
    store().updateLayout([{ i: first.instanceId, x: 6, y: 9, w: 4, h: 5 }]);
    store().addTab();
    store().addWidgetToCanvas('todo');
    const second = store().activeInstances[1];
    store().updateLayout([{ i: second.instanceId, x: 7, y: 7, w: 4, h: 5 }]);
    store().reorganizeLayouts();
    expect(store().activeInstances[0].layout).toMatchObject({ x: 6, y: 9 });
    expect(store().activeInstances[1].layout).toMatchObject({ x: 0, y: 0 });
  });
});

describe('Abas: excluir e duplicar', () => {
  it('excluir remove os widgets do canvas mas mantém os dados; a única aba não pode ser excluída', async () => {
    store().deleteTab('tab-1');
    expect(tabIds()).toEqual(['tab-1']);

    const b = store().addTab()!;
    store().addWidgetToCanvas('notes');
    const notes = store().activeInstances[0];
    await db.kvStore.put({ id: `${notes.instanceId}:content`, instanceId: notes.instanceId, key: 'content', value: 'guardado', updatedAt: 1 });

    store().deleteTab(b);
    expect(tabIds()).toEqual(['tab-1']);
    expect(store().activeTabId).toBe('tab-1');
    expect(store().activeInstances).toEqual([]);
    expect(await db.kvStore.get(`${notes.instanceId}:content`)).toMatchObject({ value: 'guardado' });
  });

  it('duplicar copia widgets, layout e dados, com vínculos só dentro da cópia', async () => {
    store().renameTab('tab-1', 'Trabalho');
    store().addWidgetToCanvas('todo');
    store().addWidgetToCanvas('kanban');
    const [todo, kanban] = store().activeInstances;
    store().updateWidgetConfig(todo.instanceId, { customTitle: 'Tarefas' });
    await db.kvStore.bulkPut([
      {
        id: `${todo.instanceId}:items`,
        instanceId: todo.instanceId,
        key: 'items',
        value: [
          { id: 'a', text: 'Vinculada', link: { instanceId: kanban.instanceId, itemId: 'k1' } },
          { id: 'b', text: 'Para fora', link: { instanceId: 'kanban-outra-aba', itemId: 'k9' } },
        ],
        updatedAt: 1,
      },
      { id: `${todo.instanceId}:${INBOX_KEY}`, instanceId: todo.instanceId, key: INBOX_KEY, value: [{}], updatedAt: 1 },
    ]);

    const copyId = (await store().duplicateTab('tab-1'))!;
    expect(store().tabs.map((tab) => tab.title)).toEqual(['Trabalho', 'Trabalho (cópia)']);
    expect(store().activeTabId).toBe(copyId);

    const copies = instancesOfTab(store().activeInstances, copyId);
    expect(copies.map((item) => item.widgetId)).toEqual(['todo', 'kanban']);
    expect(copies[0].layout).toMatchObject({ x: todo.layout.x, y: todo.layout.y, i: copies[0].instanceId });
    expect(copies[0].config.customTitle).toBe('Tarefas');
    expect(copies.every((item) => item.instanceId !== todo.instanceId && item.instanceId !== kanban.instanceId)).toBe(true);

    const items = (await db.kvStore.get(`${copies[0].instanceId}:items`))!.value;
    expect(items).toEqual([
      { id: 'a', text: 'Vinculada', link: { instanceId: copies[1].instanceId, itemId: 'k1' } },
      { id: 'b', text: 'Para fora' },
    ]);
    expect(await db.kvStore.get(`${copies[0].instanceId}:${INBOX_KEY}`)).toBeUndefined();
    // O original continua igual.
    expect((await db.kvStore.get(`${todo.instanceId}:items`))!.value[0].link.instanceId).toBe(kanban.instanceId);
  });
});

describe('Abas e "Enviar para…"', () => {
  it('destinos de todas as abas, os da mesma aba primeiro; aviso diz a aba', () => {
    store().renameTab('tab-1', 'Trabalho');
    store().addWidgetToCanvas('todo');
    const todo = store().activeInstances[0];
    const pessoal = store().addTab()!;
    store().renameTab(pessoal, 'Pessoal');
    store().addWidgetToCanvas('notes');
    store().addWidgetToCanvas('kanban');
    const [, notes, kanban] = store().activeInstances;

    const bus = new ActionBus();
    bus.setTargetsProvider(() => buildActionTargets(store()));
    bus.setTabResolver((id) => store().activeInstances.find((item) => item.instanceId === id)?.tabId);

    const targets = bus.targets(notes.instanceId, 'text');
    expect(targets.map((t) => [t.instanceId, t.sameTab, t.tab?.title])).toEqual([
      [kanban.instanceId, true, 'Pessoal'],
      [todo.instanceId, false, 'Trabalho'],
    ]);
    expect(sentNotice(targets[1], false)).toBe('Enviado para Lista de Tarefas (aba Trabalho).');
    expect(sentNotice(targets[0], false)).toBe('Enviado para Mini-Kanban.');
  });

  it('aba que recebe conteúdo ganha "novidade" (não para sincronização), que some ao abrir', async () => {
    store().addWidgetToCanvas('todo');
    const todo = store().activeInstances[0];
    const other = store().addTab()!;
    store().addWidgetToCanvas('notes');
    const notes = store().activeInstances[1];

    const bus = new ActionBus();
    bus.setDeliveryListener((id) => store().markTabNews(id));
    await bus.send(notes.instanceId, todo.instanceId, { kind: 'task:update', itemId: 'x', done: true });
    expect(store().tabsWithNews).toEqual([]);
    await bus.send(notes.instanceId, todo.instanceId, { kind: 'text', text: 'oi' });
    expect(store().tabsWithNews).toEqual(['tab-1']);
    // Conteúdo para a própria aba aberta não marca nada.
    await bus.send(todo.instanceId, notes.instanceId, { kind: 'text', text: 'oi' });
    expect(store().tabsWithNews).toEqual(['tab-1']);

    store().setActiveTab('tab-1');
    expect(store().tabsWithNews).toEqual([]);
    expect(other).toBeTruthy();
  });
});

describe('Migração do perfil v1', () => {
  const v1 = {
    schemaVersion: 1,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    appearance: { theme: 'light', density: 'comfortable', accentColor: 'emerald', canvasPreset: 'default' },
    widgets: [{ instanceId: 'notes-1', widgetId: 'notes', layout: { i: 'notes-1', x: 2, y: 3, w: 4, h: 4 }, config: {} }],
  };

  it('vira "Aba 1" sem mexer no layout, guarda o v1 e mostra o aviso', () => {
    const raw = JSON.stringify(v1);
    localStorage.setItem(PROFILE_STORAGE_KEY, raw);
    store().loadProfile();

    expect(store().tabs).toEqual([{ id: 'tab-1', title: 'Aba 1', color: 'emerald' }]);
    expect(store().activeInstances[0]).toMatchObject({ tabId: 'tab-1', layout: { x: 2, y: 3 } });
    expect(store().accentColor).toBe('emerald');
    expect(store().tabsNotice).toBe(true);
    expect(localStorage.getItem(PRE_TABS_PROFILE_KEY)).toBe(raw);
    expect(saved()).toMatchObject({ schemaVersion: 2, tabs: [{ id: 'tab-1' }], widgets: [{ tabId: 'tab-1' }] });

    // Abrir de novo não regrava a cópia nem repete a migração.
    store().dismissTabsNotice();
    store().loadProfile();
    expect(store().tabsNotice).toBe(false);
    expect(localStorage.getItem(TABS_NOTICE_KEY)).toBeNull();
    expect(localStorage.getItem(PRE_TABS_PROFILE_KEY)).toBe(raw);
  });

  it('a cópia do v1 vira backup manual quando o agente conecta', async () => {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(v1));
    store().loadProfile();
    await db.kvStore.put({ id: 'notes-1:content', instanceId: 'notes-1', key: 'content', value: 'texto', updatedAt: 1 });

    const offline = new FakeAgentClient(false);
    expect(await runPreTabsBackup(offline)).toBe(false);

    const agent = new FakeAgentClient(true).route('POST', /^\/backups/, { name: 'manual-dashboard-backup-x.json' });
    expect(await runPreTabsBackup(agent)).toBe(true);
    const request = agent.requests.find((item) => item.path.startsWith('/backups'))!;
    expect(request.path).toBe('/backups?kind=manual');
    const body = typeof request.body === 'string' ? JSON.parse(request.body) : request.body;
    expect(body).toMatchObject({ format: 'dashboard-backup', scope: 'canvas-and-data', profile: { schemaVersion: 1 } });
    expect(body.records).toHaveLength(1);
    expect(localStorage.getItem(PRE_TABS_PROFILE_KEY)).toBeNull();
    expect(localStorage.getItem(PRE_TABS_BACKUP_DONE_KEY)).toBe('manual-dashboard-backup-x.json');
    // Só uma vez.
    expect(await runPreTabsBackup(agent)).toBe(false);
  });

  it('dashboard novo começa com uma aba e sem aviso', () => {
    store().loadProfile();
    expect(store().tabs).toHaveLength(1);
    expect(store().tabsNotice).toBe(false);
    expect(localStorage.getItem(PRE_TABS_PROFILE_KEY)).toBeNull();
  });
});
