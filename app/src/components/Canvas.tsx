import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import RGL from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import { LayoutGrid } from 'lucide-react';
import { instancesOfTab, useDashboardStore } from '../store/dashboardStore';
import { WidgetContainer } from './WidgetContainer';
import { TabBar, RENAME_TAB_EVENT } from './TabBar';
import { backgroundMap } from './themeGradients';
import { DENSITY } from '../theme/tokens';
import { PRE_TABS_PROFILE_KEY } from '../sdk/tabs';
import type { ProfileTab } from '../types/profile';

// ─────────────────────────────────────────────────────────────────────────────
// Canvas com abas. A barra (abas + Reorganizar / Ver tudo) fica fixa no topo.
// Todas as abas ficam montadas e só a aberta aparece: timers, sons e
// downloads de outras abas continuam funcionando enquanto você troca de aba.
// Fundos de canvas disponíveis: ver themeGradients.ts.
// ─────────────────────────────────────────────────────────────────────────────

const preTabsBackupPending = () => {
  try {
    return localStorage.getItem(PRE_TABS_PROFILE_KEY) !== null;
  } catch {
    return false;
  }
};

export const Canvas: React.FC = () => {
  const activeInstances = useDashboardStore((state) => state.activeInstances);
  const tabs = useDashboardStore((state) => state.tabs);
  const activeTabId = useDashboardStore((state) => state.activeTabId);
  const reorganizeLayouts = useDashboardStore((state) => state.reorganizeLayouts);
  const tabsNotice = useDashboardStore((state) => state.tabsNotice);
  const dismissTabsNotice = useDashboardStore((state) => state.dismissTabsNotice);

  const mainRef = useRef<HTMLElement>(null);
  const panelsRef = useRef<HTMLDivElement>(null);
  const [gridWidth, setGridWidth] = useState(0);
  const theme = useDashboardStore((state) => state.theme);
  const density = useDashboardStore((state) => state.density);
  const activePreset = useDashboardStore((state) => state.canvasPreset);
  const densityTokens = DENSITY[density];
  const [backupPending, setBackupPending] = useState(preTabsBackupPending);

  // Largura única para as grades de todas as abas (as ocultas não têm largura própria).
  useLayoutEffect(() => {
    const node = panelsRef.current;
    if (!node) return;
    const update = () => setGridWidth(node.clientWidth);
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onBackup = () => setBackupPending(preTabsBackupPending());
    window.addEventListener('dashboard:pre-tabs-backup', onBackup);
    return () => window.removeEventListener('dashboard:pre-tabs-backup', onBackup);
  }, []);

  useEffect(() => {
    const handleFocusWidget = (event: Event) => {
      const instanceId = (event as CustomEvent<{ instanceId?: string }>).detail?.instanceId;
      if (!instanceId) return;
      // Widget de outra aba: abre a aba antes de rolar até ele.
      const state = useDashboardStore.getState();
      const tabId = state.activeInstances.find((item) => item.instanceId === instanceId)?.tabId;
      if (tabId && tabId !== state.activeTabId) state.setActiveTab(tabId);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const target = document.querySelector(`[data-widget-instance-id="${instanceId}"]`) as HTMLElement | null;
          target?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        }),
      );
    };

    const handleViewAll = () => {
      mainRef.current?.scrollTo?.({ top: 0, left: 0, behavior: 'smooth' });
    };

    window.addEventListener('dashboard:focus-widget', handleFocusWidget as EventListener);
    window.addEventListener('dashboard:view-all', handleViewAll as EventListener);

    return () => {
      window.removeEventListener('dashboard:focus-widget', handleFocusWidget as EventListener);
      window.removeEventListener('dashboard:view-all', handleViewAll as EventListener);
    };
  }, []);

  // Ao trocar de aba, começa do topo.
  useEffect(() => {
    mainRef.current?.scrollTo?.({ top: 0, left: 0 });
  }, [activeTabId]);

  const currentBackground = backgroundMap[activePreset]?.[theme] || backgroundMap.default[theme];
  const padding = densityTokens.canvasPadding;

  const barButton: React.CSSProperties = {
    background: 'var(--app-surface)',
    color: 'var(--app-text)',
    border: '1px solid var(--app-accent-border)',
    borderRadius: '8px',
    padding: '0 12px',
    height: '32px',
    cursor: 'pointer',
    fontSize: '12px',
    fontWeight: 600,
    flexShrink: 0,
  };

  return (
    <main
      ref={mainRef}
      style={{
        flex: 1,
        minWidth: 0,
        height: '100vh',
        overflowY: 'auto',
        boxSizing: 'border-box',
        background: currentBackground,
        scrollBehavior: 'smooth',
      }}
    >
      <div
        data-testid="canvas-bar"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 60,
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          padding: `8px ${padding}px`,
          background: theme === 'light' ? 'rgba(248, 250, 252, 0.82)' : 'rgba(15, 23, 42, 0.72)',
          backdropFilter: 'blur(10px)',
          WebkitBackdropFilter: 'blur(10px)',
          borderBottom: '1px solid var(--app-border)',
        }}
      >
        <TabBar />
        <button type="button" onClick={() => reorganizeLayouts()} style={barButton}>
          Reorganizar
        </button>
        <button type="button" onClick={() => mainRef.current?.scrollTo?.({ top: 0, left: 0, behavior: 'smooth' })} style={{ ...barButton, color: 'var(--app-accent-strong)' }}>
          Ver tudo
        </button>
      </div>

      {tabsNotice && (
        <div
          role="status"
          data-testid="tabs-notice"
          style={{
            margin: `${padding}px ${padding}px 0`,
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            background: 'var(--app-accent-soft)',
            border: '1px solid var(--app-accent-border)',
            borderRadius: '12px',
            padding: '10px 14px',
            fontSize: '12px',
            lineHeight: 1.5,
          }}
        >
          <LayoutGrid size={18} color="var(--app-accent)" style={{ flexShrink: 0 }} />
          <span style={{ flex: '1 1 320px' }}>
            <b>Novidade: abas.</b> Seu canvas virou a aba "{tabs[0]?.title ?? 'Aba 1'}", sem mudar nada no layout.{' '}
            {backupPending
              ? 'Uma cópia do canvas anterior foi guardada e vai para a pasta de backups assim que o agente conectar.'
              : 'Antes da mudança, uma cópia de segurança foi salva na pasta de backups.'}
          </span>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent(RENAME_TAB_EVENT, { detail: { tabId: tabs[0]?.id } }))}
            style={{ ...barButton, height: '30px' }}
          >
            Renomear aba
          </button>
          <button
            type="button"
            onClick={dismissTabsNotice}
            style={{ ...barButton, height: '30px', background: 'var(--app-accent-strong)', color: 'var(--app-on-accent)', border: '1px solid transparent' }}
          >
            Entendi
          </button>
        </div>
      )}

      <div ref={panelsRef} style={{ padding: `${padding}px` }}>
        {tabs.map((tab) => (
          <TabPanel
            key={tab.id}
            tab={tab}
            isActive={tab.id === activeTabId}
            instances={instancesOfTab(activeInstances, tab.id)}
            width={gridWidth > 0 ? Math.max(0, gridWidth - padding * 2) : 1200}
            isOnlyTab={tabs.length === 1}
          />
        ))}
      </div>
    </main>
  );
};

interface TabPanelProps {
  tab: ProfileTab;
  isActive: boolean;
  instances: ReturnType<typeof instancesOfTab>;
  width: number;
  isOnlyTab: boolean;
}

const TabPanel: React.FC<TabPanelProps> = ({ tab, isActive, instances, width, isOnlyTab }) => {
  const registeredWidgets = useDashboardStore((state) => state.registeredWidgets);
  const updateLayout = useDashboardStore((state) => state.updateLayout);
  const removeWidgetFromCanvas = useDashboardStore((state) => state.removeWidgetFromCanvas);
  const toggleLockWidget = useDashboardStore((state) => state.toggleLockWidget);
  const density = useDashboardStore((state) => state.density);
  const densityTokens = DENSITY[density];
  const gridMargin: [number, number] = [densityTokens.margin, densityTokens.margin];
  // Card em foco (último clicado ou com foco do teclado) fica acima dos vizinhos,
  // para que conteúdo que transborde ou se sobreponha não atrapalhe a edição.
  const [activeInstanceId, setActiveInstanceId] = useState<string | null>(null);

  return (
    <div role="tabpanel" id={`canvas-tabpanel-${tab.id}`} aria-labelledby={`canvas-tab-${tab.id}`} hidden={!isActive} data-testid="canvas-tabpanel">
      {instances.length === 0 ? (
        <div
          style={{
            minHeight: 'calc(100vh - 120px)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            border: '2px dashed var(--app-border-strong)',
            borderRadius: '16px',
            color: 'var(--app-muted-strong)',
            gap: '8px',
            textAlign: 'center',
            padding: '16px',
          }}
        >
          <span style={{ fontSize: '15px', fontWeight: 600, color: 'var(--app-text)' }}>{isOnlyTab ? 'Canvas Limpo' : `"${tab.title}" está vazia`}</span>
          <span style={{ fontSize: '12px', maxWidth: '420px' }}>
            {isOnlyTab
              ? 'Selecione um widget na barra lateral à esquerda para adicionar ao seu dashboard.'
              : 'Adicione widgets pela barra lateral. Eles ficam só nesta aba, com layout e dados próprios.'}
          </span>
        </div>
      ) : (
        width > 0 && (
          <RGL
            className="layout"
            width={width}
            cols={12}
            rowHeight={densityTokens.rowHeight}
            draggableHandle=".widget-drag-handle"
            onLayoutChange={updateLayout}
            isDraggable={true}
            isResizable={true}
            useCSSTransforms={false}
            isBounded={false}
            compactType={null}
            margin={gridMargin}
            containerPadding={[0, 0]}
          >
            {instances.map((instance) => {
              const widgetDef = registeredWidgets.get(instance.widgetId);
              if (!widgetDef) return <div key={instance.instanceId} />;

              const minSize = widgetDef.manifest.minSize || { w: 2, h: 2 };
              const maxSize = widgetDef.manifest.maxSize || { w: 12, h: 12 };
              const isLocked = instance.isLocked ?? false;

              return (
                <div
                  key={instance.instanceId}
                  data-widget-instance-id={instance.instanceId}
                  data-active={activeInstanceId === instance.instanceId || undefined}
                  onMouseDownCapture={() => setActiveInstanceId(instance.instanceId)}
                  onFocusCapture={() => setActiveInstanceId(instance.instanceId)}
                  style={{ zIndex: activeInstanceId === instance.instanceId ? 20 : 1 }}
                  data-grid={{
                    x: instance.layout.x,
                    y: instance.layout.y,
                    w: instance.layout.w,
                    h: instance.layout.h,
                    minW: minSize.w,
                    minH: minSize.h,
                    maxW: maxSize.w,
                    maxH: maxSize.h,
                    isDraggable: !isLocked,
                    isResizable: !isLocked,
                    static: isLocked,
                  }}
                >
                  <WidgetContainer
                    instanceId={instance.instanceId}
                    widgetDef={widgetDef}
                    config={instance.config}
                    isLocked={isLocked}
                    colorPreset={instance.colorPreset}
                    onRemove={() => removeWidgetFromCanvas(instance.instanceId)}
                    onToggleLock={() => toggleLockWidget(instance.instanceId)}
                  />
                </div>
              );
            })}
          </RGL>
        )
      )}
    </div>
  );
};
