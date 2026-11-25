import { describe, expect, it } from 'vitest';
import { migrateProfile, nextTabColor, nextTabTitle, normalizeTabTitle, remapInstanceIds } from './tabs';
import type { ProfileTab, ProfileWidgetInstance } from '../types/profile';

const widget = (instanceId: string, tabId?: string): ProfileWidgetInstance => ({
  instanceId,
  widgetId: instanceId.replace(/-\d+$/, ''),
  tabId,
  layout: { i: instanceId, x: 0, y: 0, w: 2, h: 2 },
  config: {},
});

describe('Migração do perfil para abas', () => {
  it('perfil v1 vira "Aba 1" com a cor de acento atual', () => {
    const result = migrateProfile({ schemaVersion: 1, widgets: [widget('notes-1'), widget('todo-2')] }, 'violet');
    expect(result.migrated).toBe(true);
    expect(result.tabs).toEqual([{ id: 'tab-1', title: 'Aba 1', color: 'violet' }]);
    expect(result.activeTabId).toBe('tab-1');
    expect(result.widgets.map((w) => w.tabId)).toEqual(['tab-1', 'tab-1']);
  });

  it('perfil v2 é mantido; widget sem aba válida vai para a primeira', () => {
    const tabs: ProfileTab[] = [
      { id: 'a', title: 'Trabalho', color: 'sky' },
      { id: 'b', title: 'Pessoal', color: 'rose' },
    ];
    const result = migrateProfile({ schemaVersion: 2, tabs, activeTabId: 'b', widgets: [widget('notes-1', 'b'), widget('todo-2', 'sumiu')] });
    expect(result.migrated).toBe(false);
    expect(result.activeTabId).toBe('b');
    expect(result.widgets.map((w) => w.tabId)).toEqual(['b', 'a']);
  });

  it('corrige abas inválidas: duplicadas, sem nome, cor desconhecida, aba ativa inexistente', () => {
    const result = migrateProfile({
      tabs: [
        { id: 'a', title: '  ', color: 'sky' },
        { id: 'a', title: 'Repetida', color: 'rose' },
        { id: 'c', title: 'X', color: 'roxo' as any },
      ],
      activeTabId: 'zzz',
      widgets: [],
    });
    expect(result.tabs).toEqual([
      { id: 'a', title: 'Aba 1', color: 'sky' },
      { id: 'c', title: 'X', color: 'violet' },
    ]);
    expect(result.activeTabId).toBe('a');
  });
});

describe('Novas abas', () => {
  const tabs: ProfileTab[] = [
    { id: 'a', title: 'Trabalho', color: 'sky' },
    { id: 'b', title: 'Aba 3', color: 'violet' },
  ];

  it('próxima cor livre e próximo nome', () => {
    expect(nextTabColor(tabs)).toBe('emerald');
    expect(nextTabTitle(tabs)).toBe('Aba 4');
    expect(nextTabTitle([])).toBe('Aba 1');
  });

  it('nome sem espaços sobrando e com até 30 caracteres', () => {
    expect(normalizeTabTitle('  Projeto   X  ')).toBe('Projeto X');
    expect(normalizeTabTitle('a'.repeat(50))).toHaveLength(30);
  });
});

describe('Duplicar aba', () => {
  it('troca ids copiados e remove vínculos para fora da cópia', () => {
    const map = new Map([
      ['todo-1', 'todo-9'],
      ['kanban-1', 'kanban-9'],
    ]);
    const items = [
      { id: 'x', text: 'Dentro', link: { instanceId: 'kanban-1', itemId: 'k1' } },
      { id: 'y', text: 'Fora', link: { instanceId: 'kanban-5', itemId: 'k2' } },
    ];
    expect(remapInstanceIds(items, map)).toEqual([
      { id: 'x', text: 'Dentro', link: { instanceId: 'kanban-9', itemId: 'k1' } },
      { id: 'y', text: 'Fora' },
    ]);
    expect(remapInstanceIds({ instanceId: 'todo-1', itemId: 'a', text: 'foco' }, map)).toEqual({ instanceId: 'todo-9', itemId: 'a', text: 'foco' });
  });
});

describe('Menu "Enviar para…" agrupado por aba', () => {
  it('sem outras abas não agrupa; com outras, a da origem vem primeiro', async () => {
    const { groupByTab } = await import('../ui/SendTo');
    const trabalho = { id: 'a', title: 'Trabalho', color: 'sky' };
    const pessoal = { id: 'b', title: 'Pessoal', color: 'violet' };
    const one = [{ instanceId: 'todo-1', widgetId: 'todo', title: 'Lista', accepts: ['text' as const], tab: trabalho, sameTab: true }];
    expect(groupByTab(one)).toEqual([{ key: 'all', sameTab: true, targets: one }]);

    const many = [
      ...one,
      { instanceId: 'notes-1', widgetId: 'notes', title: 'Notas', accepts: ['text' as const], tab: pessoal, sameTab: false },
    ];
    expect(groupByTab(many).map((g) => [g.tab?.title, g.sameTab, g.targets.length])).toEqual([
      ['Trabalho', true, 1],
      ['Pessoal', false, 1],
    ]);
  });
});
