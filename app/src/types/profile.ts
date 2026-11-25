export interface ProfileWidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  i: string; // instanceId para react-grid-layout
}

export interface ProfileWidgetInstance {
  instanceId: string;
  widgetId: string;
  /** Aba em que o widget está (schema v2). */
  tabId?: string;
  isLocked?: boolean;
  colorPreset?: string; // Cor individual da instância do widget (10 opções)
  layout: ProfileWidgetLayout;
  config: Record<string, any>;
}

export type AccentColor = 'sky' | 'violet' | 'emerald' | 'rose' | 'amber' | 'indigo';

export interface ProfileAppearance {
  theme: 'dark' | 'light';
  density: 'comfortable' | 'compact';
  accentColor: AccentColor;
  canvasPreset: 'default' | 'ocean' | 'sunset' | 'midnight' | 'drakula' | 'batman' | 'superman' | 'greenlantern' | 'whiteMarble' | 'blackMarble' | 'noir' | 'azul' | 'violeta' | 'esmeralda' | 'rosa' | 'ambar' | 'indigo' | 'fearOfTheDark';
}

/** Aba do canvas: cada uma tem nome, cor de destaque e os próprios widgets. */
export interface ProfileTab {
  id: string;
  title: string;
  color: AccentColor;
}

export interface ProfileManifest {
  /** 1 = canvas único; 2 = abas (`tabs` + `tabId` em cada widget). */
  schemaVersion: number;
  name?: string;
  createdAt: string;
  updatedAt: string;
  appearance?: ProfileAppearance;
  tabs?: ProfileTab[];
  activeTabId?: string;
  widgets: ProfileWidgetInstance[];
}
