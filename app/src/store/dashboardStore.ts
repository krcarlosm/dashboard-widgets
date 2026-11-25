import { create } from 'zustand';
import { Layout } from 'react-grid-layout';
import { WidgetDefinition } from '../sdk/types';
import type { ActionTarget } from '../sdk/actions';
import { db, PROFILE_STORAGE_KEY, type StorageRecord } from '../sdk/storage';
import { INBOX_KEY } from '../sdk/actions';
import {
  MAX_TABS,
  PRE_TABS_PROFILE_KEY,
  PROFILE_SCHEMA_VERSION,
  TABS_NOTICE_KEY,
  isAccentColor,
  migrateProfile,
  newTabId,
  nextTabColor,
  nextTabTitle,
  normalizeTabTitle,
  remapInstanceIds,
} from '../sdk/tabs';
import { AccentColor, ProfileAppearance, ProfileWidgetInstance, ProfileManifest, ProfileTab } from '../types/profile';
import { backgroundMap, CanvasPreset } from '../components/themeGradients';

interface DashboardState {
  registeredWidgets: Map<string, WidgetDefinition>;
  /** Widgets de todas as abas (cada um com `tabId`). */
  activeInstances: ProfileWidgetInstance[];
  tabs: ProfileTab[];
  activeTabId: string;
  /** Abas que receberam conteúdo pelo "Enviar para…" e ainda não foram abertas (não é salvo). */
  tabsWithNews: string[];
  /** Mostra o aviso "Novidade: abas" (perfil antigo migrado e aviso ainda não dispensado). */
  tabsNotice: boolean;
  isLoaded: boolean;
  theme: ProfileAppearance['theme'];
  density: ProfileAppearance['density'];
  accentColor: ProfileAppearance['accentColor'];
  canvasPreset: ProfileAppearance['canvasPreset'];
  profileCreatedAt: string;

  registerWidget: (widget: WidgetDefinition) => void;
  loadProfile: () => void;
  saveProfile: () => void;
  addWidgetToCanvas: (widgetId: string) => void;
  removeWidgetFromCanvas: (instanceId: string) => void;
  /** Devolve ao canvas um widget removido, reaproveitando os dados que ele deixou. */
  restoreWidgetInstance: (instanceId: string, widgetId: string) => void;
  toggleLockWidget: (instanceId: string) => void;
  reorganizeLayouts: () => void;
  updateLayout: (layouts: Layout[]) => void;
  updateWidgetConfig: (instanceId: string, newConfig: Record<string, any>) => void;
  setWidgetColorPreset: (instanceId: string, colorPreset: string) => void;
  setAppearance: (appearance: Partial<ProfileAppearance>) => void;
  resetDashboard: () => void;

  setActiveTab: (tabId: string) => void;
  /** Cria uma aba vazia, já ativa; devolve o id (ou null no limite de abas). */
  addTab: () => string | null;
  renameTab: (tabId: string, title: string) => void;
  setTabColor: (tabId: string, color: AccentColor) => void;
  moveTab: (tabId: string, toIndex: number) => void;
  /** Copia a aba com widgets, layout e dados; a cópia fica logo depois e ativa. */
  duplicateTab: (tabId: string) => Promise<string | null>;
  /** Remove a aba e os widgets dela do canvas (os dados ficam em "Dados de widgets removidos"). */
  deleteTab: (tabId: string) => void;
  /** Marca a aba do widget que recebeu conteúdo, se não for a aba aberta. */
  markTabNews: (instanceId: string) => void;
  dismissTabsNotice: () => void;
}

const STORAGE_KEY = PROFILE_STORAGE_KEY;
const DEFAULT_TAB_ID = 'tab-1';
const defaultTabs = (color: AccentColor = 'sky'): ProfileTab[] => [{ id: DEFAULT_TAB_ID, title: 'Aba 1', color }];

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

/** Widgets da aba informada. */
export const instancesOfTab = (instances: ProfileWidgetInstance[], tabId: string) => instances.filter((item) => item.tabId === tabId);
const DEFAULT_APPEARANCE: ProfileAppearance = {
  theme: 'dark',
  density: 'comfortable',
  accentColor: 'sky',
  canvasPreset: 'batman',
};

// Grid columns constant (must match Canvas.tsx)
const GRID_COLS = 12;

/**
 * Finds the first available (x, y) position for a new widget of size (w, h)
 * using a top-left scanning algorithm over the existing grid occupancy.
 */
function findFirstAvailablePosition(
  instances: ProfileWidgetInstance[],
  w: number,
  h: number
): { x: number; y: number } {
  if (instances.length === 0) return { x: 0, y: 0 };

  // Build a simple occupancy map: Set of "x,y" strings that are occupied
  const occupied = new Set<string>();
  for (const inst of instances) {
    const { x, y, w: iw, h: ih } = inst.layout;
    for (let row = y; row < y + ih; row++) {
      for (let col = x; col < x + iw; col++) {
        occupied.add(`${col},${row}`);
      }
    }
  }

  // Max row to search (below all current widgets)
  const maxRow = instances.reduce((max, i) => Math.max(max, i.layout.y + i.layout.h), 0);
  const searchRows = maxRow + h + 1;

  for (let row = 0; row < searchRows; row++) {
    for (let col = 0; col <= GRID_COLS - w; col++) {
      // Check if the w×h block starting at (col, row) is free
      let fits = true;
      outer: for (let dr = 0; dr < h; dr++) {
        for (let dc = 0; dc < w; dc++) {
          if (occupied.has(`${col + dc},${row + dr}`)) {
            fits = false;
            break outer;
          }
        }
      }
      if (fits) return { x: col, y: row };
    }
  }

  // Fallback: place below all existing widgets
  return { x: 0, y: maxRow };
}

function reorganizeInstancesLayout(instances: ProfileWidgetInstance[]): ProfileWidgetInstance[] {
  const fixedInstances = instances.filter((item) => item.isLocked);
  const placed: ProfileWidgetInstance[] = fixedInstances.map((item) => ({ ...item }));
  const updated: ProfileWidgetInstance[] = [];

  for (const instance of instances) {
    if (instance.isLocked) {
      updated.push(instance);
      continue;
    }

    const { x, y } = findFirstAvailablePosition(placed, instance.layout.w, instance.layout.h);
    const nextInstance: ProfileWidgetInstance = {
      ...instance,
      layout: {
        ...instance.layout,
        x,
        y,
        i: instance.instanceId,
      },
    };

    placed.push(nextInstance);
    updated.push(nextInstance);
  }

  return updated;
}

function normalizeAppearance(value: unknown): ProfileAppearance {
  if (typeof value === 'object' && value !== null) {
    const candidate = value as Partial<ProfileAppearance>;
    const canvasPreset = candidate.canvasPreset;
    return {
      theme: candidate.theme === 'light' ? 'light' : 'dark',
      density: candidate.density === 'compact' ? 'compact' : 'comfortable',
      accentColor: candidate.accentColor === 'violet' || candidate.accentColor === 'emerald' || candidate.accentColor === 'rose' || candidate.accentColor === 'amber' || candidate.accentColor === 'indigo' ? candidate.accentColor : 'sky',
      canvasPreset: typeof canvasPreset === 'string' && canvasPreset in backgroundMap ? canvasPreset as CanvasPreset : DEFAULT_APPEARANCE.canvasPreset,
    };
  }
  return DEFAULT_APPEARANCE;
}

/**
 * Instâncias do canvas que recebem conteúdo pelo "Enviar para…". O nome é o título
 * personalizado (quando há) ou o do widget; repetidos ganham número: "Anotações (2)".
 */
export function buildActionTargets(state: Pick<DashboardState, 'activeInstances' | 'registeredWidgets'> & Partial<Pick<DashboardState, 'tabs'>>): ActionTarget[] {
  const tabs = state.tabs ?? [];
  const tabIndex = new Map(tabs.map((tab, index) => [tab.id, index]));
  // Na ordem das abas; dentro da aba, na ordem do canvas.
  const ordered = [...state.activeInstances].sort((a, b) => (tabIndex.get(a.tabId ?? '') ?? 0) - (tabIndex.get(b.tabId ?? '') ?? 0));
  const targets: ActionTarget[] = ordered.flatMap((instance) => {
    const definition = state.registeredWidgets.get(instance.widgetId);
    const accepts = definition?.manifest.accepts;
    if (!definition || !accepts?.length) return [];
    const custom = typeof instance.config?.customTitle === 'string' ? instance.config.customTitle.trim() : '';
    const tab = tabs.find((item) => item.id === instance.tabId);
    return [{
      instanceId: instance.instanceId,
      widgetId: instance.widgetId,
      title: custom || definition.manifest.name,
      accepts,
      ...(tab ? { tab: { id: tab.id, title: tab.title, color: tab.color } } : {}),
    }];
  });
  const totals = new Map<string, number>();
  targets.forEach((target) => totals.set(target.title, (totals.get(target.title) ?? 0) + 1));
  const seen = new Map<string, number>();
  return targets.map((target) => {
    if ((totals.get(target.title) ?? 0) < 2) return target;
    const index = (seen.get(target.title) ?? 0) + 1;
    seen.set(target.title, index);
    return { ...target, title: `${target.title} (${index})` };
  });
}

export const useDashboardStore = create<DashboardState>((set, get) => ({
  registeredWidgets: new Map(),
  activeInstances: [],
  tabs: defaultTabs(),
  activeTabId: DEFAULT_TAB_ID,
  tabsWithNews: [],
  tabsNotice: false,
  isLoaded: false,
  theme: DEFAULT_APPEARANCE.theme,
  density: DEFAULT_APPEARANCE.density,
  accentColor: DEFAULT_APPEARANCE.accentColor,
  canvasPreset: DEFAULT_APPEARANCE.canvasPreset,
  profileCreatedAt: new Date().toISOString(),

  registerWidget: (widget) => {
    set((state) => {
      const nextMap = new Map(state.registeredWidgets);
      nextMap.set(widget.manifest.id, widget);
      return { registeredWidgets: nextMap };
    });
  },

  loadProfile: () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const manifest: ProfileManifest = JSON.parse(raw);
        const appearance = normalizeAppearance(manifest.appearance);
        const { tabs, activeTabId, widgets, migrated } = migrateProfile(manifest, appearance.accentColor);
        if (migrated && widgets.length > 0) {
          // Guarda o perfil antigo antes de regravá-lo no formato novo; vira backup
          // manual quando o agente conectar (ver autoBackup.ts).
          try {
            if (localStorage.getItem(PRE_TABS_PROFILE_KEY) === null) localStorage.setItem(PRE_TABS_PROFILE_KEY, raw);
            localStorage.setItem(TABS_NOTICE_KEY, '1');
          } catch (e) {
            console.error('[DashboardStore] Não foi possível guardar o perfil anterior:', e);
          }
        }
        const activeTab = tabs.find((tab) => tab.id === activeTabId)!;
        set({
          activeInstances: widgets,
          tabs,
          activeTabId,
          tabsWithNews: [],
          tabsNotice: readFlag(TABS_NOTICE_KEY),
          isLoaded: true,
          theme: appearance.theme,
          density: appearance.density,
          accentColor: activeTab.color,
          canvasPreset: appearance.canvasPreset,
          profileCreatedAt: manifest.createdAt || new Date().toISOString(),
        });
        if (migrated) get().saveProfile();
        return;
      }
    } catch (e) {
      console.error('[DashboardStore] Erro ao carregar perfil:', e);
    }
    set({ activeInstances: [], tabs: defaultTabs(), activeTabId: DEFAULT_TAB_ID, tabsWithNews: [], tabsNotice: false, isLoaded: true, theme: DEFAULT_APPEARANCE.theme, density: DEFAULT_APPEARANCE.density, accentColor: DEFAULT_APPEARANCE.accentColor, canvasPreset: DEFAULT_APPEARANCE.canvasPreset });
  },

  saveProfile: () => {
    const { activeInstances, tabs, activeTabId, theme, density, accentColor, canvasPreset, profileCreatedAt } = get();
    const manifest: ProfileManifest = {
      schemaVersion: PROFILE_SCHEMA_VERSION,
      name: 'Meu Dashboard',
      createdAt: profileCreatedAt,
      updatedAt: new Date().toISOString(),
      appearance: { theme, density, accentColor, canvasPreset },
      tabs,
      activeTabId,
      widgets: activeInstances,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(manifest));
    } catch (e) {
      console.error('[DashboardStore] Erro ao salvar perfil:', e);
    }
  },

  addWidgetToCanvas: (widgetId: string) => {
    const { registeredWidgets, activeInstances, activeTabId, saveProfile } = get();
    const widgetDef = registeredWidgets.get(widgetId);
    if (!widgetDef) return;

    let instanceId = `${widgetId}-${Date.now()}`;
    while (activeInstances.some((item) => item.instanceId === instanceId)) instanceId = `${widgetId}-${Date.now() + Math.floor(Math.random() * 1000)}`;
    const defaultSize = widgetDef.manifest.defaultSize;

    // Intelligent tiling: find first free position top-left scanning (só na aba aberta)
    const { x, y } = findFirstAvailablePosition(instancesOfTab(activeInstances, activeTabId), defaultSize.w, defaultSize.h);

    const newInstance: ProfileWidgetInstance = {
      instanceId,
      widgetId,
      tabId: activeTabId,
      isLocked: false,
      layout: {
        i: instanceId,
        x,
        y,
        w: defaultSize.w,
        h: defaultSize.h,
      },
      config: {},
    };

    const nextInstances = [...activeInstances, newInstance];
    set({ activeInstances: nextInstances });
    saveProfile();

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('dashboard:focus-widget', { detail: { instanceId } })
      );
    }
  },

  removeWidgetFromCanvas: (instanceId: string) => {
    set((state) => ({
      activeInstances: state.activeInstances.filter((item) => item.instanceId !== instanceId),
    }));
    get().saveProfile();
  },

  restoreWidgetInstance: (instanceId: string, widgetId: string) => {
    const { registeredWidgets, activeInstances, activeTabId, saveProfile } = get();
    const widgetDef = registeredWidgets.get(widgetId);
    if (!widgetDef || activeInstances.some((item) => item.instanceId === instanceId)) return;
    const { w, h } = widgetDef.manifest.defaultSize;
    const { x, y } = findFirstAvailablePosition(instancesOfTab(activeInstances, activeTabId), w, h);
    set({ activeInstances: [...activeInstances, { instanceId, widgetId, tabId: activeTabId, isLocked: false, layout: { i: instanceId, x, y, w, h }, config: {} }] });
    saveProfile();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('dashboard:focus-widget', { detail: { instanceId } }));
    }
  },

  toggleLockWidget: (instanceId: string) => {
    set((state) => ({
      activeInstances: state.activeInstances.map((item) =>
        item.instanceId === instanceId
          ? { ...item, isLocked: !item.isLocked }
          : item
      ),
    }));
    get().saveProfile();
  },

  reorganizeLayouts: () => {
    const { activeInstances, activeTabId, saveProfile } = get();
    const reorganized = new Map(reorganizeInstancesLayout(instancesOfTab(activeInstances, activeTabId)).map((item) => [item.instanceId, item]));
    set({ activeInstances: activeInstances.map((item) => reorganized.get(item.instanceId) ?? item) });
    saveProfile();
  },

  updateLayout: (layouts: Layout[]) => {
    set((state) => {
      const layoutMap = new Map(layouts.map((l) => [l.i, l]));
      let hasChanges = false;

      const updatedInstances = state.activeInstances.map((instance) => {
        // Skip layout updates for locked widgets
        if (instance.isLocked) return instance;

        const newLayout = layoutMap.get(instance.instanceId);
        if (newLayout) {
          if (
            instance.layout.x !== newLayout.x ||
            instance.layout.y !== newLayout.y ||
            instance.layout.w !== newLayout.w ||
            instance.layout.h !== newLayout.h
          ) {
            hasChanges = true;
            return {
              ...instance,
              layout: {
                i: instance.instanceId,
                x: newLayout.x,
                y: newLayout.y,
                w: newLayout.w,
                h: newLayout.h,
              },
            };
          }
        }
        return instance;
      });

      if (!hasChanges) return state;
      return { activeInstances: updatedInstances };
    });
    get().saveProfile();
  },

  updateWidgetConfig: (instanceId: string, newConfig: Record<string, any>) => {
    set((state) => ({
      activeInstances: state.activeInstances.map((item) =>
        item.instanceId === instanceId
          ? { ...item, config: { ...item.config, ...newConfig } }
          : item
      ),
    }));
    get().saveProfile();
  },

  setWidgetColorPreset: (instanceId: string, colorPreset: string) => {
    set((state) => ({
      activeInstances: state.activeInstances.map((item) =>
        item.instanceId === instanceId
          ? { ...item, colorPreset }
          : item
      ),
    }));
    get().saveProfile();
  },

  setAppearance: (appearance) => {
    set((state) => ({
      ...state,
      ...appearance,
      // A cor de destaque é da aba aberta.
      ...(appearance.accentColor
        ? { tabs: state.tabs.map((tab) => (tab.id === state.activeTabId ? { ...tab, color: appearance.accentColor! } : tab)) }
        : {}),
    }));
    get().saveProfile();
  },

  resetDashboard: () => {
    set({
      activeInstances: [],
      tabs: defaultTabs(),
      activeTabId: DEFAULT_TAB_ID,
      tabsWithNews: [],
      tabsNotice: false,
      isLoaded: true,
      theme: DEFAULT_APPEARANCE.theme,
      density: DEFAULT_APPEARANCE.density,
      accentColor: DEFAULT_APPEARANCE.accentColor,
      canvasPreset: DEFAULT_APPEARANCE.canvasPreset,
      profileCreatedAt: new Date().toISOString(),
    });
    get().saveProfile();

    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(TABS_NOTICE_KEY);
      void db.kvStore.clear();
    } catch (e) {
      console.error('[DashboardStore] Erro ao resetar dashboard:', e);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('dashboard:reset'));
    }
  },

  setActiveTab: (tabId) => {
    const tab = get().tabs.find((item) => item.id === tabId);
    if (!tab) return;
    set((state) => ({
      activeTabId: tabId,
      accentColor: tab.color,
      tabsWithNews: state.tabsWithNews.filter((id) => id !== tabId),
    }));
    get().saveProfile();
  },

  addTab: () => {
    const { tabs } = get();
    if (tabs.length >= MAX_TABS) return null;
    const tab: ProfileTab = { id: newTabId(), title: nextTabTitle(tabs), color: nextTabColor(tabs) };
    set({ tabs: [...tabs, tab], activeTabId: tab.id, accentColor: tab.color });
    get().saveProfile();
    return tab.id;
  },

  renameTab: (tabId, title) => {
    const clean = normalizeTabTitle(title);
    if (!clean) return;
    set((state) => ({ tabs: state.tabs.map((tab) => (tab.id === tabId ? { ...tab, title: clean } : tab)) }));
    get().saveProfile();
  },

  setTabColor: (tabId, color) => {
    if (!isAccentColor(color)) return;
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.id === tabId ? { ...tab, color } : tab)),
      ...(state.activeTabId === tabId ? { accentColor: color } : {}),
    }));
    get().saveProfile();
  },

  moveTab: (tabId, toIndex) => {
    const tabs = [...get().tabs];
    const from = tabs.findIndex((tab) => tab.id === tabId);
    if (from < 0) return;
    const target = Math.max(0, Math.min(tabs.length - 1, toIndex));
    if (target === from) return;
    const [tab] = tabs.splice(from, 1);
    tabs.splice(target, 0, tab);
    set({ tabs });
    get().saveProfile();
  },

  duplicateTab: async (tabId) => {
    const { tabs, activeInstances } = get();
    const source = tabs.find((tab) => tab.id === tabId);
    if (!source || tabs.length >= MAX_TABS) return null;

    const originals = instancesOfTab(activeInstances, tabId);
    const base = Date.now();
    const idMap = new Map(originals.map((item, index) => [item.instanceId, `${item.widgetId}-${base + index}`]));

    // Dados primeiro: os widgets da cópia já abrem com eles.
    const records = idMap.size ? await db.kvStore.where('instanceId').anyOf([...idMap.keys()]).toArray() : [];
    const copies: StorageRecord[] = records
      .filter((record) => record.key !== INBOX_KEY)
      .map((record) => {
        const instanceId = idMap.get(record.instanceId)!;
        return { ...record, id: `${instanceId}:${record.key}`, instanceId, value: remapInstanceIds(record.value, idMap), updatedAt: Date.now() };
      });
    if (copies.length) await db.kvStore.bulkPut(copies);

    const tab: ProfileTab = {
      id: newTabId(),
      title: normalizeTabTitle(`${source.title} (cópia)`),
      color: nextTabColor(get().tabs),
    };
    const clones: ProfileWidgetInstance[] = originals.map((item) => {
      const instanceId = idMap.get(item.instanceId)!;
      return { ...item, instanceId, tabId: tab.id, layout: { ...item.layout, i: instanceId }, config: remapInstanceIds(item.config, idMap) };
    });
    set((state) => {
      const nextTabs = [...state.tabs];
      nextTabs.splice(nextTabs.findIndex((item) => item.id === tabId) + 1, 0, tab);
      return { tabs: nextTabs, activeInstances: [...state.activeInstances, ...clones], activeTabId: tab.id, accentColor: tab.color };
    });
    get().saveProfile();
    return tab.id;
  },

  deleteTab: (tabId) => {
    const { tabs, activeTabId } = get();
    if (tabs.length <= 1) return;
    const index = tabs.findIndex((tab) => tab.id === tabId);
    if (index < 0) return;
    const nextTabs = tabs.filter((tab) => tab.id !== tabId);
    const nextActive = activeTabId === tabId ? nextTabs[Math.min(index, nextTabs.length - 1)] : nextTabs.find((tab) => tab.id === activeTabId)!;
    set((state) => ({
      tabs: nextTabs,
      activeTabId: nextActive.id,
      accentColor: nextActive.color,
      activeInstances: state.activeInstances.filter((item) => item.tabId !== tabId),
      tabsWithNews: state.tabsWithNews.filter((id) => id !== tabId && id !== nextActive.id),
    }));
    get().saveProfile();
  },

  markTabNews: (instanceId) => {
    const { activeInstances, activeTabId, tabsWithNews } = get();
    const tabId = activeInstances.find((item) => item.instanceId === instanceId)?.tabId;
    if (!tabId || tabId === activeTabId || tabsWithNews.includes(tabId)) return;
    set({ tabsWithNews: [...tabsWithNews, tabId] });
  },

  dismissTabsNotice: () => {
    try {
      localStorage.removeItem(TABS_NOTICE_KEY);
    } catch {
      // sem localStorage: o aviso some só nesta sessão
    }
    set({ tabsNotice: false });
  },
}));
