import React, { useEffect, useRef, useState } from 'react';
import { WidgetDefinition, WidgetComponentProps } from '../../sdk/types';
import { Plus, Trash2, CheckCircle2, Clock, CircleDot, Link2, Pencil, Timer, Hourglass, Settings } from 'lucide-react';
import { Button, ConfirmButton, IconButton, Input, Toolbar } from '../../ui';
import { MenuPopover } from '../../ui/MenuPopover';
import { DEFAULT_SCHEDULE, WEEKDAY_LABELS, businessMs, describeSchedule, formatWorkDuration, isValidSchedule, type WorkSchedule } from './workTime';
import { SendToButton } from '../../ui/SendTo';
import { alpha } from '../../theme/tokens';
import {
  formatFocus,
  newItemId,
  textToTasks,
  useActionReceiver,
  useActionResponder,
  type ActionTarget,
  type SharedTask,
  type TaskLink,
  type WidgetMessage,
} from '../../sdk/actions';

export type KanbanStatus = 'todo' | 'in_progress' | 'done';

export interface KanbanItem {
  id: string;
  text: string;
  status: KanbanStatus;
  createdAt: number;
  /** Tarefa vinculada em outro widget (Todo/Kanban): concluir em um conclui no outro. */
  link?: TaskLink;
  /** Tempo de foco registrado pelo Pomodoro. */
  focusSeconds?: number;
  /** Tempo útil já acumulado em "Em andamento" (ms), de passagens anteriores. */
  activeMs?: number;
  /** Quando entrou em "Em andamento" pela última vez (só enquanto está lá). */
  activeSince?: number;
}

/** Aplica a mudança de status acumulando o tempo útil passado em "Em andamento". */
export function applyStatus(item: KanbanItem, status: KanbanStatus, now: number, schedule: WorkSchedule): KanbanItem {
  if (item.status === status) return item;
  if (status === 'in_progress') return { ...item, status, activeSince: now };
  if (item.status === 'in_progress') {
    const elapsed = item.activeSince ? businessMs(item.activeSince, now, schedule) : 0;
    return { ...item, status, activeMs: (item.activeMs ?? 0) + elapsed, activeSince: undefined };
  }
  return { ...item, status };
}

/** Tempo útil total do card até `now`. */
export function activeTime(item: KanbanItem, now: number, schedule: WorkSchedule): number {
  const running = item.status === 'in_progress' && item.activeSince ? businessMs(item.activeSince, now, schedule) : 0;
  return (item.activeMs ?? 0) + running;
}

/** Ícone de progresso: 1, 2 ou 3 barras preenchidas (na cor do texto do botão). */
function ProgressBars({ level }: { level: 1 | 2 | 3 }) {
  return (
    <svg width="12" height="11" viewBox="0 0 12 11" aria-hidden focusable="false" style={{ display: 'block' }}>
      {[0, 1, 2].map((index) => (
        <rect key={index} x={index * 4.5} y={7 - index * 3} width="3" height={4 + index * 3} rx="0.8" fill="currentColor" fillOpacity={index < level ? 1 : 0.25} />
      ))}
    </svg>
  );
}

const timeInputStyle: React.CSSProperties = {
  background: 'var(--app-input)',
  border: '1px solid var(--app-border)',
  borderRadius: '4px',
  color: 'var(--app-text)',
  padding: '2px 4px',
  fontSize: '11px',
  fontFamily: 'inherit',
};

const MAX_CHAR_COUNT = 50;
// Textos recebidos ou editados podem ser maiores que os digitados no campo rápido.
const MAX_EDIT_CHARS = 200;

const KanbanWidget: React.FC<WidgetComponentProps> = ({ context }) => {
  const [items, setItems] = useState<KanbanItem[]>([]);
  const itemsRef = useRef<KanbanItem[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [newTaskText, setNewTaskText] = useState<string>('');
  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [schedule, setSchedule] = useState<WorkSchedule>(DEFAULT_SCHEDULE);
  const scheduleRef = useRef<WorkSchedule>(DEFAULT_SCHEDULE);
  const [scheduleDraft, setScheduleDraft] = useState<WorkSchedule>(DEFAULT_SCHEDULE);
  const [showSchedule, setShowSchedule] = useState(false);
  const scheduleButtonRef = useRef<HTMLButtonElement>(null);
  const [now, setNow] = useState(() => Date.now());

  // Load items from storage
  useEffect(() => {
    async function loadData() {
      const saved = await context.storage.get<KanbanItem[]>('kanban_items', [
        { id: '1', text: '💡 Rascunhar novas ideias', status: 'todo', createdAt: Date.now() },
        { id: '2', text: '⚡ Desenvolver protótipo', status: 'in_progress', createdAt: Date.now() - 1000, activeSince: Date.now() },
        { id: '3', text: '✅ Finalizar documentação', status: 'done', createdAt: Date.now() - 2000 },
      ]);
      const savedSchedule = await context.storage.get<WorkSchedule>('work_schedule');
      if (savedSchedule && isValidSchedule(savedSchedule)) {
        scheduleRef.current = savedSchedule;
        setSchedule(savedSchedule);
      }
      // Cards que já estavam em andamento antes desta versão começam a contar agora.
      const loadedAt = Date.now();
      let migrated = false;
      const list = (saved || []).map((item) => {
        if (item.status !== 'in_progress' || item.activeSince) return item;
        migrated = true;
        return { ...item, activeSince: loadedAt };
      });
      itemsRef.current = list;
      setItems(list);
      if (migrated) await context.storage.set('kanban_items', list);
      setIsLoaded(true);
    }
    loadData();
  }, [context.storage]);

  // Atualiza o tempo dos cards em andamento a cada 30 s.
  const hasRunning = items.some((item) => item.status === 'in_progress');
  useEffect(() => {
    if (!hasRunning) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [hasRunning]);

  const saveSchedule = async (next: WorkSchedule) => {
    if (!isValidSchedule(next)) return;
    scheduleRef.current = next;
    setSchedule(next);
    setShowSchedule(false);
    await context.storage.set('work_schedule', next);
  };

  const saveItems = async (newList: KanbanItem[]) => {
    itemsRef.current = newList;
    setItems(newList);
    await context.storage.set('kanban_items', newList);
  };

  const notifyLinked = (item: KanbanItem, message: WidgetMessage) => {
    if (item.link) void context.actions.send(item.link.instanceId, message).catch(() => {});
  };

  const createItem = (text: string, extra: Partial<KanbanItem> = {}): KanbanItem => ({
    id: newItemId('kanban'),
    text: text.slice(0, MAX_EDIT_CHARS),
    status: 'todo',
    createdAt: Date.now(),
    ...extra,
  });

  // ── Integração ("Enviar para…", tarefas vinculadas, Pomodoro) ─────────────
  useActionReceiver(
    context.actions,
    async (message) => {
      const current = itemsRef.current;
      switch (message.kind) {
        case 'text': {
          const created = textToTasks(message.text).map((text) => createItem(text));
          if (created.length) await saveItems([...created, ...current]);
          break;
        }
        case 'task':
          if (current.some((item) => item.id === message.id)) break;
          await saveItems([createItem(message.text, { id: message.id, status: message.done ? 'done' : 'todo', link: message.link }), ...current]);
          break;
        case 'task:update':
          await saveItems(
            current.map((item) => {
              if (item.id !== message.itemId) return item;
              // Reaberta no outro widget: sai de "Concluído"; o "Em andamento" é preservado.
              const status: KanbanStatus = message.done === true ? 'done' : message.done === false && item.status === 'done' ? 'todo' : item.status;
              const moved = applyStatus(item, status, Date.now(), scheduleRef.current);
              return { ...moved, ...(message.text ? { text: message.text.slice(0, MAX_EDIT_CHARS) } : {}) };
            }),
          );
          break;
        case 'task:unlink':
          await saveItems(current.map((item) => (item.id === message.itemId ? { ...item, link: undefined } : item)));
          break;
        case 'task:time':
          await saveItems(current.map((item) => (item.id === message.itemId ? { ...item, focusSeconds: (item.focusSeconds ?? 0) + message.seconds } : item)));
          break;
      }
    },
    isLoaded,
  );

  useActionResponder(
    context.actions,
    (query) =>
      query.type === 'tasks:list'
        ? itemsRef.current.map<SharedTask>((item) => ({ id: item.id, text: item.text, done: item.status === 'done', focusSeconds: item.focusSeconds }))
        : null,
    isLoaded,
  );

  const buildSend = async (item: KanbanItem, target: ActionTarget): Promise<WidgetMessage[]> => {
    const current = itemsRef.current.find((entry) => entry.id === item.id) ?? item;
    if (!target.accepts.includes('task') || current.link) return [{ kind: 'text', text: current.text }];
    const remoteId = newItemId(target.widgetId);
    await saveItems(itemsRef.current.map((entry) => (entry.id === item.id ? { ...entry, link: { instanceId: target.instanceId, itemId: remoteId } } : entry)));
    return [{ kind: 'task', text: current.text, id: remoteId, done: current.status === 'done', link: { instanceId: context.instanceId, itemId: item.id } }];
  };

  const saveEdit = async () => {
    if (!editing) return;
    const text = editing.text.trim().slice(0, MAX_EDIT_CHARS);
    const original = items.find((item) => item.id === editing.id);
    setEditing(null);
    if (!text || !original || text === original.text) return;
    await saveItems(items.map((item) => (item.id === original.id ? { ...item, text } : item)));
    notifyLinked(original, { kind: 'task:update', itemId: original.link?.itemId ?? '', text });
  };

  const addItem = async () => {
    const trimmed = newTaskText.trim().substring(0, MAX_CHAR_COUNT);
    if (!trimmed) return;

    const newItem: KanbanItem = {
      id: `kanban-${Date.now()}`,
      text: trimmed,
      status: 'todo',
      createdAt: Date.now(),
    };

    await saveItems([newItem, ...items]);
    setNewTaskText('');
  };

  const removeItem = async (id: string) => {
    const removed = items.find((item) => item.id === id);
    await saveItems(items.filter((item) => item.id !== id));
    if (removed?.link) notifyLinked(removed, { kind: 'task:unlink', itemId: removed.link.itemId });
  };

  const setItemStatus = async (id: string, newStatus: KanbanStatus) => {
    const original = items.find((item) => item.id === id);
    const changedAt = Date.now();
    const updated = items.map((item) => (item.id === id ? applyStatus(item, newStatus, changedAt, scheduleRef.current) : item));
    await saveItems(updated);
    // Só entrar ou sair de "Concluído" importa para a tarefa vinculada.
    if (original?.link && (original.status === 'done') !== (newStatus === 'done')) {
      notifyLinked(original, { kind: 'task:update', itemId: original.link.itemId, done: newStatus === 'done' });
    }
  };

  // Drag & Drop handlers
  const handleDragStart = (e: React.DragEvent, id: string) => {
    setDraggedItemId(id);
    e.dataTransfer.setData('text/plain', id);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = async (e: React.DragEvent, targetStatus: KanbanStatus) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain') || draggedItemId;
    if (id) {
      await setItemStatus(id, targetStatus);
    }
    setDraggedItemId(null);
  };

  const columns: { id: KanbanStatus; label: string; icon: React.ReactNode; color: string; badgeBg: string }[] = [
    { id: 'todo', label: 'À Fazer', icon: <CircleDot size={12} color="var(--widget-accent)" />, color: 'var(--app-muted)', badgeBg: 'var(--app-surface-elevated)' },
    { id: 'in_progress', label: 'Em Andamento', icon: <Clock size={12} color="var(--widget-accent)" />, color: 'var(--widget-accent)', badgeBg: 'var(--widget-accent-soft)' },
    { id: 'done', label: 'Concluído', icon: <CheckCircle2 size={12} color="var(--app-success)" />, color: 'var(--app-success)', badgeBg: 'var(--app-success-soft)' },
  ];

  const statusIcons: Record<KanbanStatus, { level: 1 | 2 | 3; title: string; color: string }> = {
    todo: { level: 1, title: 'À Fazer', color: 'var(--app-muted)' },
    in_progress: { level: 2, title: 'Em Andamento', color: 'var(--widget-accent)' },
    done: { level: 3, title: 'Concluído', color: 'var(--app-success)' },
  };
  const scheduleText = describeSchedule(schedule);
  const toggleDraftDay = (day: number) =>
    setScheduleDraft((draft) => ({ ...draft, days: draft.days.includes(day) ? draft.days.filter((d) => d !== day) : [...draft.days, day] }));

  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        color: 'var(--app-text)',
        fontSize: '12px',
        boxSizing: 'border-box',
        overflow: 'hidden',
      }}
    >
      {/* Task Input Box */}
      <Toolbar>
        <div style={{ flex: 1, minWidth: 0, position: 'relative', display: 'flex' }}>
          <Input
            type="text"
            aria-label="Nova tarefa do Kanban"
            maxLength={MAX_CHAR_COUNT}
            value={newTaskText}
            onChange={(e) => setNewTaskText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addItem();
            }}
            placeholder="Nova tarefa (max 50 caracteres)..."
            style={{ flex: 1, paddingRight: '40px', fontSize: 'var(--font-sm)' }}
          />
          <span style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', fontSize: '9px', color: 'var(--app-muted)' }}>
            {newTaskText.length}/{MAX_CHAR_COUNT}
          </span>
        </div>
        <Button variant="primary" onClick={addItem} title="Adicionar Tarefa" icon={<Plus size={13} />}>
          Add
        </Button>
        <IconButton
          ref={scheduleButtonRef}
          label={`Expediente do tempo ativo (${scheduleText})`}
          icon={<Settings size={13} />}
          active={showSchedule}
          onClick={() => {
            setScheduleDraft(schedule);
            setShowSchedule((open) => !open);
          }}
        />
        <MenuPopover anchorRef={scheduleButtonRef} open={showSchedule} onClose={() => setShowSchedule(false)} label="Expediente (tempo ativo)" width={230}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '4px 8px 8px', fontSize: 'var(--font-sm)' }}>
            <div style={{ color: 'var(--app-muted)' }}>O tempo em andamento conta só dentro deste horário.</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <input type="time" aria-label="Início do expediente" value={scheduleDraft.start} onChange={(e) => setScheduleDraft({ ...scheduleDraft, start: e.target.value })} style={timeInputStyle} />
              <span>até</span>
              <input type="time" aria-label="Fim do expediente" value={scheduleDraft.end} onChange={(e) => setScheduleDraft({ ...scheduleDraft, end: e.target.value })} style={timeInputStyle} />
            </div>
            <div style={{ display: 'flex', gap: '2px' }}>
              {WEEKDAY_LABELS.map((label, day) => {
                const on = scheduleDraft.days.includes(day);
                return (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleDraftDay(day)}
                    style={{ flex: 1, padding: '3px 0', fontSize: '10px', borderRadius: '4px', cursor: 'pointer', border: `1px solid ${on ? 'var(--widget-accent)' : 'var(--app-border)'}`, background: on ? 'var(--widget-accent-soft)' : 'transparent', color: on ? 'var(--widget-accent)' : 'var(--app-muted)' }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            {!isValidSchedule(scheduleDraft) && <div style={{ color: 'var(--app-danger)' }}>O início precisa ser antes do fim.</div>}
            <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
              <Button onClick={() => setScheduleDraft(DEFAULT_SCHEDULE)}>Padrão</Button>
              <Button variant="primary" disabled={!isValidSchedule(scheduleDraft)} onClick={() => void saveSchedule(scheduleDraft)}>
                Salvar
              </Button>
            </div>
          </div>
        </MenuPopover>
      </Toolbar>

      {/* Kanban Board Columns */}
      <div
        style={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '8px',
          minHeight: 0,
          overflowX: 'auto',
        }}
      >
        {columns.map((col) => {
          const colItems = items.filter((item) => item.status === col.id);

          return (
            <div
              key={col.id}
              onDragOver={handleDragOver}
              onDrop={(e) => handleDrop(e, col.id)}
              style={{
                background: 'var(--app-surface-muted)',
                border: '1px solid var(--app-border)',
                borderRadius: '8px',
                display: 'flex',
                flexDirection: 'column',
                padding: '6px',
                gap: '6px',
                minHeight: 0,
                overflow: 'hidden',
              }}
            >
              {/* Column Header */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '4px 6px',
                  background: col.badgeBg,
                  borderRadius: '6px',
                  border: `1px solid ${alpha(col.color, 20)}`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  {col.icon}
                  <span style={{ fontSize: '10px', fontWeight: 700, color: col.color }}>
                    {col.label}
                  </span>
                </div>
                <span
                  style={{
                    fontSize: '9px',
                    fontWeight: 700,
                    color: col.color,
                    background: alpha(col.color, 12),
                    padding: '0 5px',
                    borderRadius: '8px',
                  }}
                >
                  {colItems.length}
                </span>
              </div>

              {/* Items List inside Column */}
              <div
                style={{
                  flex: 1,
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  paddingRight: '2px',
                }}
              >
                {colItems.length === 0 ? (
                  <div style={{ fontSize: '10px', color: 'var(--app-muted)', textAlign: 'center', marginTop: '12px', fontStyle: 'italic' }}>
                    Vazio
                  </div>
                ) : (
                  colItems.map((item) => (
                    <div
                      key={item.id}
                      data-testid="kanban-card"
                      draggable={editing?.id !== item.id}
                      onDragStart={(e) => handleDragStart(e, item.id)}
                      style={{
                        background: 'var(--app-surface-elevated)',
                        border: '1px solid var(--app-border)',
                        borderRadius: '6px',
                        padding: '6px 8px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                        cursor: 'grab',
                        transition: 'transform 0.15s, box-shadow 0.15s',
                        boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
                      }}
                    >
                      {/* Card Text (duplo clique edita) */}
                      {editing?.id === item.id ? (
                        <input
                          autoFocus
                          aria-label="Editar texto do card"
                          value={editing.text}
                          maxLength={MAX_EDIT_CHARS}
                          onChange={(event) => setEditing({ id: item.id, text: event.target.value })}
                          onBlur={() => void saveEdit()}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') void saveEdit();
                            if (event.key === 'Escape') setEditing(null);
                          }}
                          style={{ width: '100%', boxSizing: 'border-box', background: 'var(--app-input)', border: '1px solid var(--app-border)', borderRadius: '4px', padding: '3px 5px', color: 'var(--app-text)', fontSize: '11px', outline: 'none' }}
                        />
                      ) : (
                        <span
                          onDoubleClick={() => setEditing({ id: item.id, text: item.text })}
                          title="Duplo clique para editar"
                          style={{
                            fontSize: '11px',
                            color: item.status === 'done' ? 'var(--app-muted)' : 'var(--app-text)',
                            textDecoration: item.status === 'done' ? 'line-through' : 'none',
                            wordBreak: 'break-word',
                            lineHeight: '1.4',
                          }}
                        >
                          {item.text}
                        </span>
                      )}
                      {(item.link || item.focusSeconds || item.status === 'in_progress' || item.activeMs) ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '10px', flexWrap: 'wrap' }}>
                          {item.status === 'in_progress' || item.activeMs ? (
                            <span
                              data-testid="kanban-active-time"
                              title={`Tempo em andamento, só no expediente (${scheduleText})`}
                              style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', color: item.status === 'in_progress' ? 'var(--widget-accent)' : 'var(--app-muted)' }}
                            >
                              <Hourglass size={10} /> {formatWorkDuration(activeTime(item, now, schedule))}
                            </span>
                          ) : null}
                          {item.link && (
                            <span title="Vinculada a uma lista de tarefas: concluir em um conclui no outro" aria-label="Tarefa vinculada" style={{ display: 'inline-flex', color: 'var(--widget-accent)' }}>
                              <Link2 size={10} />
                            </span>
                          )}
                          {item.focusSeconds ? (
                            <span title={`Tempo de foco no Pomodoro: ${formatFocus(item.focusSeconds)}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', color: 'var(--app-danger)' }}>
                              <Timer size={10} /> {formatFocus(item.focusSeconds)}
                            </span>
                          ) : null}
                        </div>
                      ) : null}

                      {/* Card Actions Footer */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '2px' }}>
                        {/* Status: 1, 2 ou 3 barras */}
                        <div style={{ display: 'flex', gap: '2px' }}>
                          {(['todo', 'in_progress', 'done'] as KanbanStatus[]).map((st) => (
                            <button
                              key={st}
                              onClick={() => setItemStatus(item.id, st)}
                              title={`Mudar para: ${statusIcons[st].title}`}
                              aria-label={`Mudar para: ${statusIcons[st].title}`}
                              aria-pressed={item.status === st}
                              style={{
                                background: item.status === st ? 'var(--widget-accent-soft)' : 'transparent',
                                border: `1px solid ${item.status === st ? 'var(--widget-accent)' : 'transparent'}`,
                                borderRadius: '4px',
                                padding: '2px 4px',
                                cursor: 'pointer',
                                lineHeight: '1',
                                color: item.status === st ? statusIcons[st].color : 'var(--app-muted)',
                              }}
                            >
                              <ProgressBars level={statusIcons[st].level} />
                            </button>
                          ))}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center' }}>
                          <SendToButton actions={context.actions} kinds={['task', 'text']} iconOnly label="Enviar card para…" build={(target) => buildSend(item, target)} style={{ padding: '1px 3px' }} />
                          <IconButton label="Editar card" icon={<Pencil size={11} />} onClick={() => setEditing({ id: item.id, text: item.text })} style={{ padding: '1px 3px' }} />
                          {/* Excluir: pede confirmação no segundo clique */}
                          <ConfirmButton label="Excluir card" confirmLabel="Excluir?" icon={<Trash2 size={11} />} iconOnly onConfirm={() => removeItem(item.id)} />
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const kanbanWidget: WidgetDefinition = {
  manifest: {
    id: 'kanban',
    name: 'Mini-Kanban',
    version: '1.2.0',
    description: 'Kanban ágil com movimentação por cliques ou arrastar, tempo ativo em horário útil, edição de texto e cards vinculados à Lista de Tarefas.',
    icon: 'Kanban',
    author: 'Dashboard Core',
    status: 'stable',
    defaultSize: { w: 5, h: 4 },
    minSize: { w: 3, h: 3 },
    maxSize: { w: 12, h: 8 },
    requiresAgent: false,
    accepts: ['text', 'task'],
  },
  component: KanbanWidget,
};
