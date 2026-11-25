import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Copy, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { instancesOfTab, useDashboardStore } from '../store/dashboardStore';
import { ACCENTS } from '../theme/tokens';
import { ACCENT_LABELS, ACCENT_ORDER, MAX_TAB_TITLE, MAX_TABS } from '../sdk/tabs';
import { MenuGroup, MenuItem, MenuPopover, MenuSeparator } from '../ui/MenuPopover';
import { confirmDialog } from '../ui/ConfirmDialog';
import { showToast } from '../ui/toast';
import type { ProfileTab } from '../types/profile';

// ─────────────────────────────────────────────────────────────────────────────
// Barra de abas do canvas (fica à esquerda de Reorganizar / Ver tudo).
//   • clique ou Alt+1…9: abre a aba;  ←/→, Home/End com o foco nas abas
//   • duplo clique ou F2: renomeia ali mesmo (Enter salva, Esc cancela)
//   • ⋯ ou clique direito: menu com cor, duplicar, mover e excluir
//   • arrastar: muda a ordem
// ─────────────────────────────────────────────────────────────────────────────

/** Pede à barra para abrir a edição do nome de uma aba (ex.: botão do aviso de novidade). */
export const RENAME_TAB_EVENT = 'dashboard:rename-tab';

const accentOf = (tab: ProfileTab) => ACCENTS[tab.color] ?? ACCENTS.sky;

export const TabBar: React.FC = () => {
  const tabs = useDashboardStore((state) => state.tabs);
  const activeTabId = useDashboardStore((state) => state.activeTabId);
  const activeInstances = useDashboardStore((state) => state.activeInstances);
  const registeredWidgets = useDashboardStore((state) => state.registeredWidgets);
  const tabsWithNews = useDashboardStore((state) => state.tabsWithNews);
  const setActiveTab = useDashboardStore((state) => state.setActiveTab);
  const addTab = useDashboardStore((state) => state.addTab);
  const renameTab = useDashboardStore((state) => state.renameTab);
  const setTabColor = useDashboardStore((state) => state.setTabColor);
  const moveTab = useDashboardStore((state) => state.moveTab);
  const duplicateTab = useDashboardStore((state) => state.duplicateTab);
  const deleteTab = useDashboardStore((state) => state.deleteTab);

  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const [menuTabId, setMenuTabId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string; side: 'before' | 'after' } | null>(null);
  const [overflow, setOverflow] = useState({ left: false, right: false });
  const listRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef(new Map<string, HTMLDivElement>());
  const menuAnchorRef = useRef<HTMLElement | null>(null);

  const closeMenu = useCallback(() => setMenuTabId(null), []);

  const startRename = useCallback((tabId: string) => {
    const tab = useDashboardStore.getState().tabs.find((item) => item.id === tabId);
    if (tab) setEditing({ id: tab.id, title: tab.title });
  }, []);

  const editingRef = useRef(editing);
  editingRef.current = editing;

  const finishRename = (save: boolean) => {
    // Enter/Esc já encerram; o blur que vem depois não pode salvar de novo.
    const current = editingRef.current;
    if (!current) return;
    editingRef.current = null;
    if (save) renameTab(current.id, current.title);
    const id = current.id;
    setEditing(null);
    if (id) requestAnimationFrame(() => tabRefs.current.get(id)?.querySelector<HTMLElement>('[role="tab"]')?.focus());
  };

  // Alt+1…9 abre a aba N (Ctrl+N fica com o navegador).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const match = /^Digit([1-9])$/.exec(event.code);
      if (!match) return;
      const tab = useDashboardStore.getState().tabs[Number(match[1]) - 1];
      if (!tab) return;
      event.preventDefault();
      useDashboardStore.getState().setActiveTab(tab.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onRename = (event: Event) => {
      const tabId = (event as CustomEvent<{ tabId?: string }>).detail?.tabId ?? useDashboardStore.getState().activeTabId;
      startRename(tabId);
    };
    window.addEventListener(RENAME_TAB_EVENT, onRename);
    return () => window.removeEventListener(RENAME_TAB_EVENT, onRename);
  }, [startRename]);

  // Setas quando as abas não cabem; a aba aberta fica sempre visível.
  const measure = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    setOverflow({ left: list.scrollLeft > 1, right: list.scrollLeft + list.clientWidth < list.scrollWidth - 1 });
  }, []);

  useLayoutEffect(() => {
    measure();
    const list = listRef.current;
    if (!list || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [measure, tabs.length]);

  useEffect(() => {
    tabRefs.current.get(activeTabId)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [activeTabId]);

  const scrollBy = (direction: 1 | -1) => listRef.current?.scrollBy?.({ left: direction * 200, behavior: 'smooth' });

  const handleAdd = () => {
    const id = addTab();
    if (!id) {
      showToast(`Limite de ${MAX_TABS} abas.`, 'danger');
      return;
    }
    requestAnimationFrame(() => startRename(id));
  };

  const handleDuplicate = async (tab: ProfileTab) => {
    closeMenu();
    try {
      const id = await duplicateTab(tab.id);
      if (id) showToast(`Aba "${tab.title}" duplicada.`);
      else showToast(`Limite de ${MAX_TABS} abas.`, 'danger');
    } catch {
      showToast('Não foi possível duplicar a aba.', 'danger');
    }
  };

  const handleDelete = async (tab: ProfileTab) => {
    closeMenu();
    const widgets = instancesOfTab(activeInstances, tab.id);
    const names = widgets.map((item) => {
      const custom = typeof item.config?.customTitle === 'string' ? item.config.customTitle.trim() : '';
      return custom || registeredWidgets.get(item.widgetId)?.manifest.name || item.widgetId;
    });
    const message =
      widgets.length === 0 ? (
        'A aba está vazia.'
      ) : (
        <>
          {widgets.length === 1 ? 'Este widget sai do canvas junto com a aba:' : `Estes ${widgets.length} widgets saem do canvas junto com a aba:`}
          <ul style={{ margin: '6px 0', paddingLeft: '18px', color: 'var(--app-text)' }}>
            {names.map((name, index) => (
              <li key={index}>{name}</li>
            ))}
          </ul>
          Os dados deles continuam guardados em Perfil › Dados de widgets removidos, onde você pode restaurá-los ou apagá-los de vez.
        </>
      );
    if (!(await confirmDialog({ title: `Excluir a aba "${tab.title}"?`, message, confirmLabel: 'Excluir aba' }))) return;
    deleteTab(tab.id);
  };

  const onTabKeyDown = (event: React.KeyboardEvent, index: number) => {
    const tab = tabs[index];
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else if (event.key === 'F2') {
      event.preventDefault();
      startRename(tab.id);
      return;
    } else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      openMenu(tab.id);
      return;
    }
    if (next === null) return;
    event.preventDefault();
    setActiveTab(tabs[next].id);
    tabRefs.current.get(tabs[next].id)?.querySelector<HTMLElement>('[role="tab"]')?.focus();
  };

  const openMenu = (tabId: string) => {
    menuAnchorRef.current = tabRefs.current.get(tabId) ?? null;
    setMenuTabId(tabId);
  };

  const menuTab = tabs.find((tab) => tab.id === menuTabId) ?? null;
  const menuIndex = menuTab ? tabs.indexOf(menuTab) : -1;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flex: 1, minWidth: 0 }}>
      {overflow.left && (
        <button type="button" aria-label="Abas anteriores" onClick={() => scrollBy(-1)} style={arrowStyle}>
          <ChevronLeft size={14} />
        </button>
      )}
      <div
        ref={listRef}
        role="tablist"
        aria-label="Abas do canvas"
        onScroll={measure}
        style={{ display: 'flex', alignItems: 'center', gap: '4px', minWidth: 0, overflowX: 'auto', scrollbarWidth: 'none', padding: '2px' }}
      >
        {tabs.map((tab, index) => {
          const isActive = tab.id === activeTabId;
          const accent = accentOf(tab);
          const count = instancesOfTab(activeInstances, tab.id).length;
          const hasNews = tabsWithNews.includes(tab.id);
          const shortcut = index < 9 ? ` · Alt+${index + 1}` : '';
          return (
            <div
              key={tab.id}
              ref={(node) => {
                if (node) tabRefs.current.set(tab.id, node);
                else tabRefs.current.delete(tab.id);
              }}
              data-testid="canvas-tab"
              data-tab-id={tab.id}
              draggable={!editing}
              onDragStart={(event) => {
                // O Firefox (Zen) só inicia o arraste com dados no dataTransfer.
                event.dataTransfer.setData('text/plain', tab.id);
                event.dataTransfer.effectAllowed = 'move';
                setDragId(tab.id);
              }}
              onDragOver={(event) => {
                if (!dragId || dragId === tab.id) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                const rect = event.currentTarget.getBoundingClientRect();
                const side = event.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
                if (drop?.id !== tab.id || drop.side !== side) setDrop({ id: tab.id, side });
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node)) setDrop((current) => (current?.id === tab.id ? null : current));
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (dragId && drop) {
                  const without = tabs.filter((item) => item.id !== dragId);
                  const targetIndex = without.findIndex((item) => item.id === drop.id);
                  moveTab(dragId, drop.side === 'before' ? targetIndex : targetIndex + 1);
                }
                setDragId(null);
                setDrop(null);
              }}
              onDragEnd={() => {
                setDragId(null);
                setDrop(null);
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                openMenu(tab.id);
              }}
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                flexShrink: 0,
                opacity: dragId === tab.id ? 0.4 : 1,
                boxShadow:
                  drop?.id === tab.id ? (drop.side === 'before' ? `-3px 0 0 ${accent.base}` : `3px 0 0 ${accent.base}`) : undefined,
                borderRadius: '8px',
              }}
            >
              {editing?.id === tab.id ? (
                <span style={{ ...tabStyle, border: `1px solid ${accent.base}`, background: 'var(--app-surface)', boxShadow: `0 0 0 3px ${accent.soft}` }}>
                  <span aria-hidden="true" style={{ ...dotStyle, background: accent.base }} />
                  <input
                    autoFocus
                    aria-label="Nome da aba"
                    value={editing.title}
                    maxLength={MAX_TAB_TITLE}
                    onFocus={(event) => event.currentTarget.select()}
                    onChange={(event) => setEditing({ id: tab.id, title: event.target.value })}
                    onKeyDown={(event) => {
                      event.stopPropagation();
                      if (event.key === 'Enter') finishRename(true);
                      if (event.key === 'Escape') finishRename(false);
                    }}
                    onBlur={() => finishRename(true)}
                    style={{ width: `${Math.max(6, editing.title.length + 1)}ch`, maxWidth: '220px', background: 'transparent', border: 'none', outline: 'none', color: 'var(--app-text)', font: 'inherit', fontWeight: 600, padding: 0 }}
                  />
                </span>
              ) : (
                <button
                  type="button"
                  role="tab"
                  id={`canvas-tab-${tab.id}`}
                  aria-selected={isActive}
                  aria-controls={`canvas-tabpanel-${tab.id}`}
                  tabIndex={isActive ? 0 : -1}
                  title={`${tab.title}${shortcut}`}
                  onClick={() => setActiveTab(tab.id)}
                  onDoubleClick={() => startRename(tab.id)}
                  onKeyDown={(event) => onTabKeyDown(event, index)}
                  style={{
                    ...tabStyle,
                    paddingRight: isActive ? '30px' : '12px',
                    color: isActive ? 'var(--app-text)' : 'var(--app-muted)',
                    background: isActive ? 'var(--app-surface)' : 'transparent',
                    border: `1px solid ${isActive ? accent.border : 'transparent'}`,
                    boxShadow: isActive ? `inset 0 -2px 0 ${accent.base}` : 'none',
                  }}
                  onMouseEnter={(event) => {
                    if (!isActive) event.currentTarget.style.background = 'var(--app-surface-elevated)';
                  }}
                  onMouseLeave={(event) => {
                    if (!isActive) event.currentTarget.style.background = 'transparent';
                  }}
                >
                  <span aria-hidden="true" style={{ ...dotStyle, background: accent.base }} />
                  <span style={{ maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tab.title}</span>
                  <span aria-label={`${count} ${count === 1 ? 'widget' : 'widgets'}`} style={{ fontSize: '11px', color: 'var(--app-muted)', fontWeight: 600 }}>
                    {count}
                  </span>
                  {hasNews && (
                    <span
                      role="img"
                      aria-label="Recebeu conteúdo novo"
                      data-testid="tab-news"
                      style={{ position: 'absolute', top: '4px', right: '4px', width: '7px', height: '7px', borderRadius: '50%', background: 'var(--app-warning)', boxShadow: '0 0 0 2px var(--app-surface)' }}
                    />
                  )}
                </button>
              )}
              {isActive && editing?.id !== tab.id && (
                <button
                  type="button"
                  aria-label={`Opções da aba ${tab.title}`}
                  aria-haspopup="menu"
                  aria-expanded={menuTabId === tab.id}
                  onClick={() => (menuTabId === tab.id ? closeMenu() : openMenu(tab.id))}
                  style={{ position: 'absolute', right: '6px', width: '20px', height: '20px', border: 'none', borderRadius: '5px', background: 'var(--app-surface-elevated)', color: 'var(--app-muted)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}
                >
                  <MoreHorizontal size={13} />
                </button>
              )}
            </div>
          );
        })}
      </div>
      {overflow.right && (
        <button type="button" aria-label="Próximas abas" onClick={() => scrollBy(1)} style={arrowStyle}>
          <ChevronRight size={14} />
        </button>
      )}
      <button
        type="button"
        aria-label="Nova aba"
        title="Nova aba"
        onClick={handleAdd}
        style={{ width: '32px', height: '32px', flexShrink: 0, borderRadius: '8px', border: '1px dashed var(--app-border-strong)', background: 'transparent', color: 'var(--app-muted)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
      >
        <Plus size={15} />
      </button>

      <MenuPopover anchorRef={menuAnchorRef} open={!!menuTab} onClose={closeMenu} label={menuTab ? `Aba ${menuTab.title}` : 'Aba'} width={236} align="start">
        {menuTab && (
          <>
            <MenuItem
              icon={<Pencil size={13} />}
              hint="duplo clique"
              onSelect={() => {
                closeMenu();
                startRename(menuTab.id);
              }}
            >
              Renomear
            </MenuItem>
            <MenuGroup>Cor de destaque</MenuGroup>
            <div style={{ display: 'flex', gap: '6px', padding: '4px 8px 6px', flexShrink: 0 }}>
              {ACCENT_ORDER.map((color) => {
                const selected = menuTab.color === color;
                return (
                  <button
                    key={color}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    aria-label={`Cor ${ACCENT_LABELS[color]}`}
                    title={ACCENT_LABELS[color]}
                    onClick={() => setTabColor(menuTab.id, color)}
                    style={{
                      width: '22px',
                      height: '22px',
                      borderRadius: '50%',
                      background: ACCENTS[color].base,
                      border: `2px solid ${selected ? 'var(--app-text)' : 'transparent'}`,
                      boxShadow: selected ? 'inset 0 0 0 2px var(--app-surface)' : 'none',
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  />
                );
              })}
            </div>
            <MenuSeparator />
            <MenuItem icon={<Copy size={13} />} onSelect={() => void handleDuplicate(menuTab)} disabled={tabs.length >= MAX_TABS}>
              Duplicar aba
            </MenuItem>
            <MenuItem icon={<ChevronLeft size={13} />} onSelect={() => moveTab(menuTab.id, menuIndex - 1)} disabled={menuIndex <= 0}>
              Mover para a esquerda
            </MenuItem>
            <MenuItem icon={<ChevronRight size={13} />} onSelect={() => moveTab(menuTab.id, menuIndex + 1)} disabled={menuIndex >= tabs.length - 1}>
              Mover para a direita
            </MenuItem>
            <MenuSeparator />
            <MenuItem icon={<Trash2 size={13} />} danger onSelect={() => void handleDelete(menuTab)} disabled={tabs.length <= 1} hint={tabs.length <= 1 ? 'única aba' : undefined}>
              Excluir aba…
            </MenuItem>
          </>
        )}
      </MenuPopover>
    </div>
  );
};

const tabStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '8px',
  height: '32px',
  padding: '0 12px',
  borderRadius: '8px',
  fontFamily: 'inherit',
  fontSize: '12px',
  fontWeight: 600,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
  boxSizing: 'border-box',
};

const dotStyle: React.CSSProperties = { width: '8px', height: '8px', borderRadius: '50%', flexShrink: 0 };

const arrowStyle: React.CSSProperties = {
  width: '24px',
  height: '30px',
  flexShrink: 0,
  borderRadius: '6px',
  border: 'none',
  background: 'var(--app-surface-elevated)',
  color: 'var(--app-text)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
};
