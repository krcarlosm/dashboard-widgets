import React, { useEffect, useMemo, useState } from 'react';
import { instancesOfTab, useDashboardStore } from '../store/dashboardStore';
import { defaultAgentClient } from '../sdk/agentClient';
import { Plus, LayoutGrid, Sparkles, Search, User, Wrench, ChevronLeft, PanelLeft, Menu, FileText, CheckSquare, Clock3, Radio, Calculator, Code2, ArrowRightLeft, Divide, CalendarRange, Sparkles as SparklesIcon, RotateCcw, Bot, CheckCircle2, AlertCircle, FileCog, Download } from 'lucide-react';
import { ProfileModal } from './ProfileModal';
import { confirmAndResetDashboard } from '../sdk/safeReset';

// ─────────────────────────────────────────────────────────────────────────────
// Sidebar — Barra lateral de navegação e adição de widgets.
//
// Estados possíveis (SidebarState):
//   'expanded'  → modo completo com lista de widgets, barra de busca e footer
//   'compact'   → modo ícone-only (botões quadrados com tooltip)
//   'collapsed' → completamente oculta; exibe botão flutuante para reabrir
//
// PARÂMETROS AJUSTÁVEIS:
//   sidebarWidth (linha ~91): largura em px de cada estado.
//     expanded  → '260px'  | compact → '62px' | collapsed → '0px'
//   transition (linha ~137): duração e curva da animação de colapso.
//     Ex: 'width 0.25s ease' — mude '0.25s' para acelerar/desacelerar.
//   iconMap: mapeamento entre ícone do manifest e o componente Lucide usado.
//     Adicione novas entradas para novos widgets com ícones personalizados.
// ─────────────────────────────────────────────────────────────────────────────

type SidebarState = 'expanded' | 'compact' | 'collapsed';

export const Sidebar: React.FC = () => {
  const registeredWidgets = useDashboardStore((state) => state.registeredWidgets);
  const allInstances = useDashboardStore((state) => state.activeInstances);
  const activeTabId = useDashboardStore((state) => state.activeTabId);
  // Contadores e "Adicionar" valem para a aba aberta.
  const activeInstances = useMemo(() => instancesOfTab(allInstances, activeTabId), [allInstances, activeTabId]);
  const addWidgetToCanvas = useDashboardStore((state) => state.addWidgetToCanvas);
  const reorganizeLayouts = useDashboardStore((state) => state.reorganizeLayouts);
  const resetDashboard = useDashboardStore((state) => state.resetDashboard);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [isProfileOpen, setIsProfileOpen] = useState<boolean>(false);
  const [sidebarState, setSidebarState] = useState<SidebarState>('expanded');
  const [agentStatus, setAgentStatus] = useState<'checking' | 'online' | 'offline'>('offline');
  const [agentMessage, setAgentMessage] = useState<string>('Agent ainda não verificado');

  // Filtra widgets com status 'deprecated' para não exibi-los na lista
  const widgetsList = Array.from(registeredWidgets.values()).filter(
    (item) => item.manifest.status !== 'deprecated'
  );

  // iconMap — mapeia o campo 'icon' do manifest.json de cada widget para um
  // componente Lucide. Para registrar um novo ícone, adicione uma entrada aqui
  // com a chave igual ao valor do campo 'icon' no manifest do widget.
  const iconMap: Record<string, React.ReactNode> = {
    Activity: <SparklesIcon size={16} />,
    FileText: <FileText size={16} />,
    CheckSquare: <CheckSquare size={16} />,
    Clock3: <Clock3 size={16} />,
    Radio: <Radio size={16} />,
    Calculator: <Calculator size={16} />,
    Code2: <Code2 size={16} />,
    ArrowRightLeft: <ArrowRightLeft size={16} />,
    Divide: <Divide size={16} />,
    Calendar: <CalendarRange size={16} />,
    Kanban: <CheckSquare size={16} />,
    Camera: <Bot size={16} />,
    FolderOpen: <Bot size={16} />,
    FileCog: <FileCog size={16} />,
    Download: <Download size={16} />,
  };

  // Filtra os widgets pelo termo de busca (nome ou descrição)
  const filteredWidgets = widgetsList.filter((item) => {
    const term = searchTerm.toLowerCase();
    return (
      item.manifest.name.toLowerCase().includes(term) ||
      item.manifest.description.toLowerCase().includes(term)
    );
  });

  // Mapa de contagem de instâncias ativas por widgetId
  // Usado para exibir badges de quantidade nos botões da lista
  const instanceCountMap: Record<string, number> = {};
  for (const inst of activeInstances) {
    instanceCountMap[inst.widgetId] = (instanceCountMap[inst.widgetId] || 0) + 1;
  }

  const totalActiveWidgets = activeInstances.length;

  // ── Listener de status do Agent ───────────────────────────────────────────
  // Assina o evento de mudança de conexão do agente local (Python FastAPI).
  // 'online' → agente respondendo | 'offline' → agente indisponível
  useEffect(() => {
    const unsubscribe = defaultAgentClient.onStatusChange((connected) => {
      setAgentStatus(connected ? 'online' : 'offline');
      setAgentMessage(connected ? 'Agent respondendo corretamente' : 'Agent indisponível');
      // Consulta o estado real do monitor de clipboard (pode ter sido pausado em outra aba).
      if (connected) defaultAgentClient.send({ type: 'clipboard:status' });
    });
    const unsubscribeClipboard = defaultAgentClient.subscribe('clipboard:status', (payload) => {
      setAgentMessage(payload?.paused ? 'Agent Pausado' : 'Agent respondendo corretamente');
    });
    return () => {
      unsubscribe();
      unsubscribeClipboard();
    };
  }, []);

  const handleReorganize = () => {
    reorganizeLayouts();
  };

  // Dispara evento global capturado pelo Canvas para rolar até o topo
  const handleViewAll = () => {
    window.dispatchEvent(new CustomEvent('dashboard:view-all'));
  };

  const handleVerifyAgent = async () => {
    setAgentStatus('checking');
    setAgentMessage('Verificando Agent...');
    const ok = await defaultAgentClient.checkHealth();
    setAgentStatus(ok ? 'online' : 'offline');
    setAgentMessage(ok ? 'Agent respondeu corretamente' : 'Agent não respondeu ao handshake');
  };

  // ── Ciclo de estados da sidebar ───────────────────────────────────────────
  // expanded → compact → collapsed → expanded → ...
  // O botão de toggle no header avança nessa ordem circular.
  const cycleSidebar = () => {
    setSidebarState((prev) => {
      if (prev === 'expanded') return 'compact';
      if (prev === 'compact') return 'collapsed';
      return 'expanded';
    });
  };

  // Largura da sidebar por estado — ajuste aqui para mudar as dimensões.
  // A transição CSS em <aside> anima a mudança entre esses valores.
  const sidebarWidth =
    sidebarState === 'expanded' ? '260px' : sidebarState === 'compact' ? '62px' : '0px';

  return (
    <>
      {/* Floating open button when collapsed */}
      {sidebarState === 'collapsed' && (
        <button
          onClick={() => setSidebarState('expanded')}
          title="Abrir menu lateral"
          style={{
            position: 'fixed',
            top: '16px',
            left: '16px',
            zIndex: 100,
            width: '40px',
            height: '40px',
            background: 'var(--app-surface)',
            border: '1px solid var(--app-accent-border)',
            borderRadius: '10px',
            color: 'var(--app-accent)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
            backdropFilter: 'blur(10px)',
            transition: 'all 0.2s',
          }}
        >
          <Menu size={18} />
        </button>
      )}

      <aside
        style={{
          width: sidebarWidth,
          minWidth: sidebarWidth,
          background: 'var(--app-surface)',
          borderRight: sidebarState === 'collapsed' ? 'none' : '1px solid var(--app-border)',
          display: 'flex',
          flexDirection: 'column',
          height: '100vh',
          boxSizing: 'border-box',
          backdropFilter: 'blur(16px)',
          zIndex: 10,
          overflow: 'hidden',
          transition: 'width 0.25s ease, min-width 0.25s ease',
        }}
      >
        {/* Sidebar Header */}
        <div
          style={{
            padding: sidebarState === 'compact' ? '12px 8px' : '14px 14px',
            borderBottom: '1px solid var(--app-border)',
            display: 'flex',
            // Na barra compacta (62 px) logo e botão não cabem lado a lado: empilha.
            flexDirection: sidebarState === 'compact' ? 'column' : 'row',
            gap: sidebarState === 'compact' ? '8px' : undefined,
            alignItems: 'center',
            justifyContent: sidebarState === 'compact' ? 'center' : 'space-between',
            flexShrink: 0,
          }}
        >
          {sidebarState === 'expanded' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '50px', minWidth: 0 }}>
              <div
                style={{
                  background: 'linear-gradient(135deg, var(--app-accent-strong), var(--app-accent))',
                  width: '30px',
                  height: '30px',
                  borderRadius: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 4px 12px var(--app-accent-border)',
                  flexShrink: 0,
                }}
              >
                <LayoutGrid size={16} color="var(--app-on-accent)" />
              </div>
              <div style={{ minWidth: 0 }}>
                <h1 style={{ margin: 0, fontSize: '13px', fontWeight: 700, color: 'var(--app-text)', whiteSpace: 'nowrap' }}>
                  Dashboard
                </h1>
                <span style={{ fontSize: '10px', color: 'var(--app-muted)' }}>Widgets Locais v{__APP_VERSION__}</span>
              </div>
            </div>
          )}

          {sidebarState === 'compact' && (
            <div
              style={{
                background: 'linear-gradient(135deg, var(--app-accent-strong), var(--app-accent))',
                width: '30px',
                height: '30px',
                flexShrink: 0,
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <LayoutGrid size={16} color="var(--app-on-accent)" />
            </div>
          )}

          {/* Collapse toggle (shown in expanded and compact) */}
          <button
            onClick={cycleSidebar}
            title={
              sidebarState === 'expanded'
                ? 'Modo compacto'
                : sidebarState === 'compact'
                ? 'Recolher sidebar'
                : 'Expandir sidebar'
            }
            style={{
              background: 'var(--app-surface-elevated)',
              border: 'none',
              borderRadius: '6px',
              color: 'var(--app-muted-strong)',
              width: '26px',
              height: '26px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.2s',
              flexShrink: 0,
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = 'var(--app-accent)';
              e.currentTarget.style.background = 'var(--app-accent-soft)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = 'var(--app-muted-strong)';
              e.currentTarget.style.background = 'var(--app-surface-elevated)';
            }}
          >
            {sidebarState === 'expanded' ? (
              <ChevronLeft size={14} />
            ) : (
              <PanelLeft size={50} />
            )}
          </button>
        </div>

        {sidebarState === 'expanded' && (
          <div style={{ display: 'flex', gap: '8px', padding: '10px 14px', borderBottom: '1px solid var(--app-border)' }}>
            <button
              onClick={handleReorganize}
              style={{
                flex: 1,
                background: 'var(--app-accent-soft)',
                color: 'var(--app-accent)',
                border: '1px solid var(--app-accent-border)',
                borderRadius: '8px',
                padding: '7px 10px',
                cursor: 'pointer',
                fontSize: '11px',
                fontWeight: 600,
              }}
            >
              Reorganizar
            </button>
            <button
              onClick={handleViewAll}
              style={{
                flex: 1,
                background: 'var(--app-surface)',
                color: 'var(--app-text)',
                border: '1px solid var(--app-border)',
                borderRadius: '8px',
                padding: '7px 10px',
                cursor: 'pointer',
                fontSize: '11px',
                fontWeight: 600,
              }}
            >
              Ver tudo
            </button>
          </div>
        )}

        {/* Compact mode: icon-only widget buttons */}
        {sidebarState === 'compact' && (
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              padding: '10px 0',
              gap: '6px',
              overflowY: 'auto',
            }}
          >
            {/* Active counter */}
            <div
              title={`${totalActiveWidgets} widget(s) nesta aba`}
              style={{
                width: '36px',
                height: '24px',
                background: totalActiveWidgets > 0 ? 'var(--app-accent-soft)' : 'var(--app-surface-elevated)',
                border: `1px solid ${totalActiveWidgets > 0 ? 'var(--app-accent-border)' : 'var(--app-surface-elevated)'}`,
                borderRadius: '12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '10px',
                fontWeight: 700,
                color: totalActiveWidgets > 0 ? 'var(--app-accent)' : 'var(--app-muted-strong)',
                marginBottom: '4px',
              }}
            >
              {totalActiveWidgets}
            </div>

            {widgetsList.map((item) => {
              const count = instanceCountMap[item.manifest.id] || 0;
              const status = item.manifest.status || 'stable';
              return (
                <div key={item.manifest.id} style={{ position: 'relative' }}>
                  <button
                    onClick={() => addWidgetToCanvas(item.manifest.id)}
                      title="Adicionar"
                    style={{
                      width: '40px',
                      height: '40px',
                      background: count > 0 ? 'var(--app-accent-soft)' : 'var(--app-surface-elevated)',
                      border: `1px solid ${count > 0 ? 'var(--app-accent-border)' : 'var(--app-surface-elevated)'}`,
                      borderRadius: '8px',
                      color: status === 'in_development' ? 'var(--app-accent)' : count > 0 ? 'var(--app-accent-strong)' : 'var(--app-muted)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transition: 'all 0.2s',
                      fontSize: '16px',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.borderColor = 'var(--app-accent)';
                      e.currentTarget.style.background = 'var(--app-accent-soft)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.borderColor = count > 0 ? 'var(--app-accent-border)' : 'var(--app-border)';
                      e.currentTarget.style.background = count > 0 ? 'var(--app-accent-soft)' : 'var(--app-surface-elevated)';
                    }}
                      >
                    <span style={{ fontSize: '13px', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {iconMap[item.manifest.icon as string] || item.manifest.name.charAt(0).toUpperCase()}
                    </span>
                  </button>
                  {count > 0 && (
                    <span
                      style={{
                        position: 'absolute',
                        top: '-5px',
                        right: '-5px',
                        background: 'var(--app-accent-strong)',
                        color: 'var(--app-on-accent)',
                        fontSize: '9px',
                        fontWeight: 700,
                        width: '16px',
                        height: '16px',
                        borderRadius: '50%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {count}
                    </span>
                  )}
                </div>
              );
            })}

            {/* Profile button at bottom in compact mode */}
            <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <button
                onClick={() => void confirmAndResetDashboard(resetDashboard, defaultAgentClient)}
                title="Reset global"
                style={{
                  width: '40px',
                  height: '40px',
                  background: 'var(--app-danger-soft)',
                  border: '1px solid var(--app-danger)',
                  borderRadius: '8px',
                  color: 'var(--app-danger)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'all 0.2s',
                }}
              >
                <RotateCcw size={16} />
              </button>
              <button
                onClick={() => setIsProfileOpen(true)}
                title="Meu Perfil"
                style={{
                  width: '40px',
                  height: '40px',
                  background: 'var(--app-surface-elevated)',
                  border: '1px solid var(--app-border)',
                  borderRadius: '8px',
                  color: 'var(--app-muted-strong)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'all 0.2s',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.color = 'var(--app-accent)';
                  e.currentTarget.style.background = 'var(--app-accent-soft)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.color = 'var(--app-muted-strong)';
                  e.currentTarget.style.background = 'var(--app-surface-elevated)';
                }}
              >
                <User size={16} />
              </button>
            </div>
          </div>
        )}

        {/* Expanded mode: full sidebar */}
        {sidebarState === 'expanded' && (
          <>
            {/* Agent health status */}
            <div
              style={{
                margin: '10px 14px 0 14px',
                padding: '8px 10px',
                background: agentStatus === 'online'
                  ? 'var(--app-success-soft)'
                  : agentStatus === 'checking'
                    ? 'var(--app-accent-soft)'
                    : 'var(--app-danger-soft)',
                border: `1px solid ${agentStatus === 'online' ? 'var(--app-success)' : agentStatus === 'checking' ? 'var(--app-accent-border)' : 'var(--app-danger-soft)'}`,
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                fontSize: '11px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {agentStatus === 'online' ? <CheckCircle2 size={13} color="var(--app-success)" /> : agentStatus === 'checking' ? <Bot size={13} color="var(--app-accent)" /> : <AlertCircle size={13} color="var(--app-danger)" />}
                <span style={{ color: 'var(--app-text)' }}>{agentMessage}</span>
              </div>
              
              {agentStatus === 'online' && (
                <button
                  onClick={() => {
                    // For now, toggle pause/resume without maintaining hard state
                    const paused = agentMessage.includes('Pausado');
                    if (paused) {
                      defaultAgentClient.resumeClipboard();
                      setAgentMessage('Agent respondendo corretamente');
                    } else {
                      defaultAgentClient.pauseClipboard();
                      setAgentMessage('Agent Pausado');
                    }
                  }}
                  title="Pausar / Retomar Agente"
                  style={{
                    background: 'var(--app-surface-elevated)',
                    border: '1px solid var(--app-border)',
                    borderRadius: '4px',
                    color: 'var(--app-text)',
                    cursor: 'pointer',
                    padding: '2px 6px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '9px',
                    fontWeight: 600,
                  }}
                >
                  {agentMessage.includes('Pausado') ? 'Retomar' : 'Pausar'}
                </button>
              )}
            </div>

            {/* Active widgets counter */}
            <div
              style={{
                margin: '10px 14px 0 14px',
                padding: '7px 10px',
                background: totalActiveWidgets > 0
                  ? 'var(--app-accent-soft)'
                  : 'var(--app-surface-elevated)',
                border: `1px solid ${totalActiveWidgets > 0 ? 'var(--app-accent-border)' : 'var(--app-surface-elevated)'}`,
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: '11px',
              }}
            >
              <span style={{ color: 'var(--app-muted)' }}>Widgets nesta aba</span>
              <span
                style={{
                  fontWeight: 700,
                  color: totalActiveWidgets > 0 ? 'var(--app-accent)' : 'var(--app-muted-strong)',
                  background: totalActiveWidgets > 0 ? 'var(--app-accent-soft)' : 'transparent',
                  padding: '1px 8px',
                  borderRadius: '10px',
                  minWidth: '24px',
                  textAlign: 'center',
                }}
              >
                {totalActiveWidgets}
              </span>
            </div>

            {/* Search Bar */}
            <div style={{ padding: '10px 14px 4px 14px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: 'var(--app-input)',
                  border: '1px solid var(--app-border)',
                  borderRadius: '6px',
                  padding: '6px 10px',
                }}
              >
                <Search size={13} color="var(--app-muted-strong)" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar widgets..."
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--app-text)',
                    fontSize: '11px',
                    outline: 'none',
                    width: '100%',
                  }}
                />
              </div>
            </div>

            {/* Widget List Section */}
            <div style={{ flex: 1, padding: '10px 14px', overflowY: 'auto' }}>
              <button
                onClick={() => void confirmAndResetDashboard(resetDashboard, defaultAgentClient)}
                style={{
                  width: '100%',
                  background: 'var(--app-danger-soft)',
                  color: 'var(--app-danger)',
                  border: '1px solid var(--app-danger)',
                  borderRadius: '8px',
                  padding: '7px 10px',
                  cursor: 'pointer',
                  fontSize: '11px',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  marginBottom: '10px',
                }}
              >
                <RotateCcw size={13} /> Reset Global
              </button>
              <div
                style={{
                  fontSize: '10px',
                  fontWeight: 700,
                  color: 'var(--app-muted-strong)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  marginBottom: '10px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Sparkles size={11} color="var(--app-accent)" />
                <span>Disponíveis ({filteredWidgets.length})</span>
              </div>

              {filteredWidgets.length === 0 ? (
                <div style={{ fontSize: '12px', color: 'var(--app-muted-strong)', textAlign: 'center', marginTop: '20px' }}>
                  Nenhum widget encontrado.
                </div>
              ) : (
                filteredWidgets.map((item) => {
                  const count = instanceCountMap[item.manifest.id] || 0;
                  const status = item.manifest.status || 'stable';

                  return (
                    <div
                      key={item.manifest.id}
                      style={{
                        background: 'var(--app-surface-elevated)',
                        border: `1px solid ${count > 0 ? 'var(--app-accent-border)' : 'var(--app-surface-elevated)'}`,
                        borderRadius: '8px',
                        padding: '10px 12px',
                        marginBottom: '10px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                        transition: 'all 0.2s ease',
                      }}
                    >
                      {/* Linha 1: Título do app e badges */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--app-text)' }}>
                          {item.manifest.name}
                        </span>
                        {status === 'in_development' && (
                          <span
                            title="Em Desenvolvimento"
                            style={{ fontSize: '9px', background: 'var(--app-accent-soft)', color: 'var(--app-accent)', border: '1px solid var(--app-accent-border)', padding: '0 4px', borderRadius: '3px', flexShrink: 0 }}
                          >
                            Dev
                          </span>
                        )}
                        {item.manifest.requiresAgent && (
                          <span
                            title="Requer Agent"
                            style={{ fontSize: '9px', background: 'var(--app-success-soft)', color: 'var(--app-success)', border: '1px solid var(--app-success)', padding: '0 4px', borderRadius: '3px', flexShrink: 0 }}
                          >
                            Agent
                          </span>
                        )}
                        {status === 'needs_improvement' && (
                          <span
                            title="Necessita Ajustes"
                            style={{ fontSize: '9px', background: 'var(--app-warning-soft)', color: 'var(--app-warning)', border: '1px solid var(--app-warning)', padding: '0 4px', borderRadius: '3px', flexShrink: 0 }}
                          >
                            <Wrench size={8} style={{ verticalAlign: 'middle' }} /> Fix
                          </span>
                        )}
                      </div>

                      {/* Linha 2: Descrição do app */}
                      <p style={{ margin: 0, fontSize: '11px', color: 'var(--app-muted)', lineHeight: '1.4' }}>
                        {item.manifest.description}
                      </p>

                      {/* Linha 3: Botão de Adicionar */}
                      <div style={{ marginTop: '2px' }}>
                        <button
                          onClick={() => addWidgetToCanvas(item.manifest.id)}
                          title="Adicionar nesta aba"
                          style={{
                            width: '100%',
                            background: 'var(--app-accent-strong)',
                            border: 'none',
                            borderRadius: '6px',
                            color: 'var(--app-on-accent)',
                            padding: '5px 10px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '6px',
                            fontSize: '11px',
                            fontWeight: 600,
                            transition: 'background 0.2s',
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = 'var(--app-accent-strong)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = 'var(--app-accent-strong)';
                          }}
                        >
                          <Plus size={12} />
                          <span>Adicionar</span>
                          {count > 0 && (
                            <span
                              style={{
                                background: 'rgba(255,255,255,0.25)',
                                borderRadius: '10px',
                                padding: '1px 6px',
                                fontSize: '9px',
                                fontWeight: 700,
                                marginLeft: '4px',
                              }}
                            >
                              {count} ativo(s)
                            </span>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer Info */}
            <div
              style={{
                padding: '10px 14px',
                borderTop: '1px solid var(--app-border)',
                fontSize: '11px',
                color: 'var(--app-muted-strong)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
              }}
            >
              <button
                onClick={() => setIsProfileOpen(true)}
                title="Meu Perfil"
                style={{
                  background: 'var(--app-surface-elevated)',
                  border: 'none',
                  borderRadius: '6px',
                  color: 'var(--app-muted)',
                  width: '28px',
                  height: '28px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'all 0.2s',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.color = 'var(--app-accent)';
                  e.currentTarget.style.background = 'var(--app-accent-soft)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.color = 'var(--app-muted)';
                  e.currentTarget.style.background = 'var(--app-surface-elevated)';
                }}
              >
                <User size={15} />
              </button>
            </div>
          </>
        )}
      </aside>

      <ProfileModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
    </>
  );
};
