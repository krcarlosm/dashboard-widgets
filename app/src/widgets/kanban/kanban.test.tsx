import { describe, expect, it } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { kanbanWidget } from './index';
import { MemoryStorage, renderWidget } from '../../test/harness';
import { activeTime, applyStatus } from './index';
import { DEFAULT_SCHEDULE, businessMs, formatWorkDuration } from './workTime';

const column = (label: string) => screen.getByText(label, { selector: 'span' }).parentElement!.parentElement!.parentElement as HTMLElement;
const cardsIn = (label: string) =>
  Array.from(column(label).querySelectorAll('[draggable]')).map((card) => card.querySelector('span')?.textContent);

async function seeded(items: { id: string; text: string; status: string }[]) {
  const storage = new MemoryStorage();
  await storage.set('kanban_items', items.map((item) => ({ ...item, createdAt: 1 })));
  return storage;
}

describe('Mini-Kanban', () => {
  it('quadro novo começa com cartões de exemplo nas três colunas', async () => {
    renderWidget(kanbanWidget);
    expect(await screen.findByText('💡 Rascunhar novas ideias')).toBeInTheDocument();
    expect(cardsIn('Em Andamento')).toEqual(['⚡ Desenvolver protótipo']);
    expect(cardsIn('Concluído')).toEqual(['✅ Finalizar documentação']);
  });

  it('adiciona no topo de "À Fazer", limita a 50 caracteres e persiste', async () => {
    const user = userEvent.setup();
    const storage = await seeded([{ id: 'a', text: 'Antigo', status: 'todo' }]);
    const view = renderWidget(kanbanWidget, { storage });
    await screen.findByText('Antigo');
    const input = screen.getByPlaceholderText('Nova tarefa (max 50 caracteres)...');
    await user.type(input, 'x'.repeat(60));
    expect(screen.getByText('50/50')).toBeInTheDocument();
    await user.keyboard('{Enter}');
    await user.type(input, 'Nova{Enter}');
    expect(cardsIn('À Fazer')).toEqual(['Nova', 'x'.repeat(50), 'Antigo']);

    view.reload();
    expect(await screen.findByText('Nova')).toBeInTheDocument();
  });

  it('botões de status movem o cartão entre colunas', async () => {
    const user = userEvent.setup();
    const storage = await seeded([{ id: 'a', text: 'Cartão', status: 'todo' }]);
    renderWidget(kanbanWidget, { storage });
    const card = (await screen.findByText('Cartão')).parentElement!;
    await user.click(within(card).getByTitle('Mudar para: Em Andamento'));
    expect(cardsIn('Em Andamento')).toEqual(['Cartão']);
    await user.click(within(screen.getByText('Cartão').parentElement!).getByTitle('Mudar para: Concluído'));
    expect(cardsIn('Concluído')).toEqual(['Cartão']);
    expect((await storage.get<any[]>('kanban_items'))![0].status).toBe('done');
  });

  it('arrastar para outra coluna muda o status', async () => {
    const storage = await seeded([{ id: 'a', text: 'Arrastável', status: 'todo' }]);
    renderWidget(kanbanWidget, { storage });
    const card = (await screen.findByText('Arrastável')).parentElement!;
    const data: Record<string, string> = {};
    const dataTransfer = { setData: (type: string, value: string) => (data[type] = value), getData: (type: string) => data[type] ?? '' };
    fireEvent.dragStart(card, { dataTransfer });
    fireEvent.dragOver(column('Concluído'), { dataTransfer });
    fireEvent.drop(column('Concluído'), { dataTransfer });
    expect(await screen.findByText('Arrastável')).toBeInTheDocument();
    expect(cardsIn('Concluído')).toEqual(['Arrastável']);
  });

  it('soltar algo que não é cartão não altera o quadro', async () => {
    const storage = await seeded([{ id: 'a', text: 'Fixo', status: 'todo' }]);
    renderWidget(kanbanWidget, { storage });
    await screen.findByText('Fixo');
    const dataTransfer = { getData: () => 'https://link-arrastado.example' };
    fireEvent.drop(column('Concluído'), { dataTransfer });
    expect(cardsIn('À Fazer')).toEqual(['Fixo']);
  });

  it('exclui cartão', async () => {
    const user = userEvent.setup();
    const storage = await seeded([{ id: 'a', text: 'Apagar', status: 'done' }]);
    renderWidget(kanbanWidget, { storage });
    await user.click(await screen.findByRole('button', { name: 'Excluir card' }));
    expect(screen.getByText('Apagar')).toBeInTheDocument(); // primeiro clique só arma
    await user.click(screen.getByRole('button', { name: 'Excluir? (Excluir card)' }));
    expect(screen.queryByText('Apagar')).not.toBeInTheDocument();
    expect(await storage.get('kanban_items')).toEqual([]);
  });
});

describe('Mini-Kanban: tempo ativo em horário útil', () => {
  // 2026-11-23 é segunda-feira.
  const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute).getTime();

  it('conta só dentro do expediente 07:30–17:10, seg–sex', () => {
    expect(businessMs(at(23, 8), at(23, 10), DEFAULT_SCHEDULE)).toBe(2 * 3_600_000);
    // Antes das 07:30 e depois das 17:10 não contam.
    expect(businessMs(at(23, 6), at(23, 18), DEFAULT_SCHEDULE)).toBe((9 * 60 + 40) * 60_000);
    // Sexta 16:10 → segunda 08:30: 1h na sexta + 1h na segunda; fim de semana fora.
    expect(businessMs(at(27, 16, 10), at(30, 8, 30), DEFAULT_SCHEDULE)).toBe(2 * 3_600_000);
    expect(businessMs(at(28, 9), at(29, 15), DEFAULT_SCHEDULE)).toBe(0);
  });

  it('acumula ao sair de "Em andamento" e retoma ao voltar', () => {
    const base = { id: 'a', text: 'x', createdAt: 0 };
    let item = applyStatus({ ...base, status: 'todo' }, 'in_progress', at(23, 8), DEFAULT_SCHEDULE);
    item = applyStatus(item, 'done', at(23, 9), DEFAULT_SCHEDULE);
    expect(item.activeMs).toBe(3_600_000);
    expect(item.activeSince).toBeUndefined();
    item = applyStatus(item, 'in_progress', at(24, 8), DEFAULT_SCHEDULE);
    expect(activeTime(item, at(24, 8, 30), DEFAULT_SCHEDULE)).toBe(90 * 60_000);
    expect(formatWorkDuration(90 * 60_000)).toBe('1h 30min');
  });

  it('mostra o rótulo de tempo no card em andamento', async () => {
    const storage = await seeded([{ id: 'a', text: 'Ativo', status: 'in_progress' }]);
    renderWidget(kanbanWidget, { storage });
    await screen.findByText('Ativo');
    expect(screen.getByTestId('kanban-active-time')).toBeInTheDocument();
    // Card antigo sem início registrado passa a contar a partir de agora.
    expect((await storage.get<any[]>('kanban_items'))![0].activeSince).toEqual(expect.any(Number));
  });
});
