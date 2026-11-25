import type { AccentColor, ProfileManifest, ProfileTab, ProfileWidgetInstance } from '../types/profile';

// ─────────────────────────────────────────────────────────────────────────────
// Abas do canvas (schema v2 do perfil).
//
// Cada widget guarda o `tabId` da aba em que está. Um perfil v1 (canvas único)
// é migrado ao abrir: tudo vai para "Aba 1", com a cor de acento que já estava
// em uso. Antes de gravar o perfil migrado, uma cópia do v1 fica guardada
// (`PRE_TABS_PROFILE_KEY`) e vira um backup manual assim que o agente conectar.
// ─────────────────────────────────────────────────────────────────────────────

export const PROFILE_SCHEMA_VERSION = 2;
export const ACCENT_ORDER: AccentColor[] = ['sky', 'violet', 'emerald', 'amber', 'rose', 'indigo'];
export const ACCENT_LABELS: Record<AccentColor, string> = {
  sky: 'Azul',
  violet: 'Violeta',
  emerald: 'Esmeralda',
  rose: 'Rosa',
  amber: 'Âmbar',
  indigo: 'Índigo',
};
export const MAX_TABS = 20;
export const MAX_TAB_TITLE = 30;

/** Cópia do perfil v1 feita antes da migração; enviada ao agente como backup manual. */
export const PRE_TABS_PROFILE_KEY = 'dashboard_profile_v1_pre_abas';
/** Aviso "Novidade: abas" ainda não dispensado. */
export const TABS_NOTICE_KEY = 'dashboard_tabs_notice';

export const isAccentColor = (value: unknown): value is AccentColor => typeof value === 'string' && (ACCENT_ORDER as string[]).includes(value);

export const newTabId = () => `tab-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function normalizeTabTitle(title: string): string {
  return title.replace(/\s+/g, ' ').trim().slice(0, MAX_TAB_TITLE);
}

/** Primeira cor ainda não usada por nenhuma aba (ou a seguinte na roda, se todas estão em uso). */
export function nextTabColor(tabs: ProfileTab[]): AccentColor {
  const used = new Set(tabs.map((tab) => tab.color));
  return ACCENT_ORDER.find((color) => !used.has(color)) ?? ACCENT_ORDER[tabs.length % ACCENT_ORDER.length];
}

/** "Aba N", com N = quantidade de abas + 1 (pulando nomes já usados). */
export function nextTabTitle(tabs: ProfileTab[]): string {
  const titles = new Set(tabs.map((tab) => tab.title.toLowerCase()));
  let n = tabs.length + 1;
  while (titles.has(`aba ${n}`)) n += 1;
  return `Aba ${n}`;
}

export interface TabsState {
  tabs: ProfileTab[];
  activeTabId: string;
  widgets: ProfileWidgetInstance[];
  /** true quando o perfil era v1 (ou não tinha abas) e acabou de ganhar a "Aba 1". */
  migrated: boolean;
}

/** Lê as abas de um perfil (v1 ou v2) e garante que todo widget esteja numa aba válida. */
export function migrateProfile(manifest: Partial<ProfileManifest>, fallbackColor: AccentColor = 'sky'): TabsState {
  const tabs: ProfileTab[] = [];
  const seen = new Set<string>();
  for (const candidate of Array.isArray(manifest.tabs) ? manifest.tabs : []) {
    if (!candidate || typeof candidate.id !== 'string' || !candidate.id || seen.has(candidate.id)) continue;
    seen.add(candidate.id);
    tabs.push({
      id: candidate.id,
      title: normalizeTabTitle(typeof candidate.title === 'string' ? candidate.title : '') || `Aba ${tabs.length + 1}`,
      color: isAccentColor(candidate.color) ? candidate.color : nextTabColor(tabs),
    });
  }

  const migrated = tabs.length === 0;
  if (migrated) tabs.push({ id: 'tab-1', title: 'Aba 1', color: isAccentColor(fallbackColor) ? fallbackColor : 'sky' });

  const firstId = tabs[0].id;
  const widgets = (Array.isArray(manifest.widgets) ? manifest.widgets : []).map((widget) =>
    widget.tabId && seen.has(widget.tabId) ? widget : { ...widget, tabId: firstId },
  );
  const activeTabId = typeof manifest.activeTabId === 'string' && tabs.some((tab) => tab.id === manifest.activeTabId) ? manifest.activeTabId : firstId;
  return { tabs, activeTabId, widgets, migrated };
}

const isTaskLink = (value: unknown): value is { instanceId: string; itemId: string } =>
  typeof value === 'object' && value !== null && typeof (value as any).instanceId === 'string' && typeof (value as any).itemId === 'string';

/**
 * Copia dados de widgets para uma aba duplicada: troca os ids das instâncias
 * copiadas pelos novos e remove vínculos de tarefas que apontam para fora da
 * cópia (senão a tarefa copiada mexeria no card de outra aba).
 */
export function remapInstanceIds<T>(value: T, idMap: Map<string, string>): T {
  if (typeof value === 'string') return (idMap.get(value) ?? value) as T;
  if (Array.isArray(value)) return value.map((item) => remapInstanceIds(item, idMap)) as T;
  if (typeof value === 'object' && value !== null) {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (key === 'link' && isTaskLink(item) && !idMap.has(item.instanceId)) continue;
      result[key] = remapInstanceIds(item, idMap);
    }
    return result as T;
  }
  return value;
}
