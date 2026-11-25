import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Canvas } from './Canvas';
import { useDashboardStore } from '../store/dashboardStore';
import { db } from '../sdk/storage';
import { helloWorldWidget } from '../widgets/hello-world';

const store = () => useDashboardStore.getState();
const tabNames = () => screen.getAllByRole('tab').map((tab) => tab.textContent);

beforeEach(async () => {
  localStorage.clear();
  await db.kvStore.clear();
  useDashboardStore.setState({
    activeInstances: [],
    registeredWidgets: new Map(),
    tabs: [
      { id: 'a', title: 'Trabalho', color: 'sky' },
      { id: 'b', title: 'Pessoal', color: 'violet' },
    ],
    activeTabId: 'a',
    tabsWithNews: [],
    tabsNotice: false,
    accentColor: 'sky',
  });
  store().registerWidget(helloWorldWidget as any);
});

describe('Barra de abas', () => {
  it('mostra as abas com a quantidade de widgets e troca com clique e Alt+número', async () => {
    store().addWidgetToCanvas('hello-world');
    const user = userEvent.setup();
    render(<Canvas />);

    expect(tabNames()).toEqual(['Trabalho1', 'Pessoal0']);
    expect(screen.getByRole('tab', { name: /Trabalho/ })).toHaveAttribute('aria-selected', 'true');
    const [first, second] = screen.getAllByRole('tabpanel', { hidden: true });
    expect(first).toBeVisible();
    expect(second).not.toBeVisible();

    await user.click(screen.getByRole('tab', { name: /Pessoal/ }));
    expect(store().activeTabId).toBe('b');
    expect(store().accentColor).toBe('violet');
    expect(screen.getByText('"Pessoal" está vazia')).toBeVisible();
    // O widget da outra aba continua montado (só fica oculto).
    expect(document.querySelector('[data-widget-instance-id]')).not.toBeNull();

    fireEvent.keyDown(window, { key: '1', code: 'Digit1', altKey: true });
    expect(store().activeTabId).toBe('a');
    fireEvent.keyDown(window, { key: '9', code: 'Digit9', altKey: true });
    expect(store().activeTabId).toBe('a');
  });

  it('setas movem entre as abas', async () => {
    const user = userEvent.setup();
    render(<Canvas />);
    screen.getByRole('tab', { name: /Trabalho/ }).focus();
    await user.keyboard('{ArrowRight}');
    expect(store().activeTabId).toBe('b');
    expect(screen.getByRole('tab', { name: /Pessoal/ })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(store().activeTabId).toBe('a');
  });

  it('nova aba já abre com o nome em edição; Enter salva, Esc cancela', async () => {
    const user = userEvent.setup();
    render(<Canvas />);
    await user.click(screen.getByRole('button', { name: 'Nova aba' }));
    const input = await screen.findByRole('textbox', { name: 'Nome da aba' });
    await waitFor(() => expect(input).toHaveFocus());
    expect(input).toHaveValue('Aba 3');
    await user.clear(input);
    await user.type(input, 'Estudos{Enter}');
    expect(store().tabs[2].title).toBe('Estudos');
    expect(store().activeTabId).toBe(store().tabs[2].id);

    await user.dblClick(screen.getByRole('tab', { name: /Trabalho/ }));
    const rename = screen.getByRole('textbox', { name: 'Nome da aba' });
    await user.clear(rename);
    await user.type(rename, 'Outro nome{Escape}');
    expect(store().tabs[0].title).toBe('Trabalho');
    expect(screen.queryByRole('textbox', { name: 'Nome da aba' })).toBeNull();
  });

  it('menu da aba: cor, duplicar, mover e excluir com confirmação', async () => {
    store().addWidgetToCanvas('hello-world');
    const user = userEvent.setup();
    render(<Canvas />);

    await user.click(screen.getByRole('button', { name: 'Opções da aba Trabalho' }));
    let menu = screen.getByRole('menu', { name: 'Aba Trabalho' });
    expect(within(menu).getByRole('menuitem', { name: /Mover para a esquerda/ })).toBeDisabled();
    await user.click(within(menu).getByRole('menuitemradio', { name: 'Cor Âmbar' }));
    expect(store().tabs[0].color).toBe('amber');
    expect(store().accentColor).toBe('amber');

    await user.click(within(menu).getByRole('menuitem', { name: /Mover para a direita/ }));
    expect(store().tabs.map((tab) => tab.title)).toEqual(['Pessoal', 'Trabalho']);

    // Clique direito também abre o menu.
    fireEvent.contextMenu(screen.getByRole('tab', { name: /Trabalho/ }));
    menu = screen.getByRole('menu', { name: 'Aba Trabalho' });
    await user.click(within(menu).getByRole('menuitem', { name: /Duplicar aba/ }));
    await waitFor(() => expect(store().tabs.map((tab) => tab.title)).toEqual(['Pessoal', 'Trabalho', 'Trabalho (cópia)']));
    expect(store().activeInstances).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Opções da aba Trabalho (cópia)' }));
    await user.click(screen.getByRole('menuitem', { name: /Excluir aba/ }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Excluir a aba "Trabalho (cópia)"?');
    expect(dialog).toHaveTextContent('Hello World SDK');
    expect(dialog).toHaveTextContent('Dados de widgets removidos');
    await user.click(within(dialog).getByRole('button', { name: 'Excluir aba' }));
    expect(store().tabs.map((tab) => tab.title)).toEqual(['Pessoal', 'Trabalho']);
    expect(store().activeInstances).toHaveLength(1);
  });

  it('a única aba não pode ser excluída', async () => {
    useDashboardStore.setState({ tabs: [{ id: 'a', title: 'Aba 1', color: 'sky' }], activeTabId: 'a' });
    const user = userEvent.setup();
    render(<Canvas />);
    expect(screen.getByText('Canvas Limpo')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Opções da aba Aba 1' }));
    expect(screen.getByRole('menuitem', { name: /Excluir aba/ })).toBeDisabled();
  });

  it('ponto de novidade na aba que recebeu conteúdo', () => {
    render(<Canvas />);
    expect(screen.queryByTestId('tab-news')).toBeNull();
    act(() => useDashboardStore.setState({ tabsWithNews: ['b'] }));
    expect(within(screen.getByRole('tab', { name: /Pessoal/ })).getByRole('img', { name: 'Recebeu conteúdo novo' })).toBeInTheDocument();
  });

  it('aviso de migração: renomear e dispensar', async () => {
    useDashboardStore.setState({ tabsNotice: true, tabs: [{ id: 'a', title: 'Aba 1', color: 'sky' }], activeTabId: 'a' });
    localStorage.setItem('dashboard_tabs_notice', '1');
    const user = userEvent.setup();
    render(<Canvas />);
    const notice = screen.getByTestId('tabs-notice');
    expect(notice).toHaveTextContent('Seu canvas virou a aba "Aba 1"');
    await user.click(within(notice).getByRole('button', { name: 'Renomear aba' }));
    expect(await screen.findByRole('textbox', { name: 'Nome da aba' })).toHaveValue('Aba 1');
    await user.keyboard('{Escape}');
    await user.click(within(notice).getByRole('button', { name: 'Entendi' }));
    expect(screen.queryByTestId('tabs-notice')).toBeNull();
    expect(localStorage.getItem('dashboard_tabs_notice')).toBeNull();
  });
});
