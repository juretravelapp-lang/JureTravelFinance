// Sidebar.jsx - Panel de navegación principal con secciones claras
import React from 'react';
import {
  History,
  FolderOpen,
  Building2,
  BarChart3,
  FileText,
  ChevronLeft,
  ChevronRight,
  HardDrive,
  CalendarClock,
  Wallet,
  HandCoins,
  Calendar,
  Users,
  Bell,
  Settings,
  ShieldCheck,
  Receipt,
  Plane
} from 'lucide-react';
import jureLogo from '../assets/jure-travel-logo.png';

// Agrupación funcional de la navegación (Operaciones + Tesorería + Configuración)
const NAV_GROUPS = [
  {
    label: 'Centro de Control',
    items: [
      { id: 'alertas', label: 'Salud y Alertas', icon: Bell }
    ]
  },
  {
    label: 'Operaciones',
    items: [
      { id: 'clientes', label: 'Clientes', icon: Users },
      { id: 'cotizador', label: 'Viajes', icon: Plane },
      { id: 'historial', label: 'Tickets / Historial', icon: History },
      { id: 'drive', label: 'Expedientes & Drive', icon: FolderOpen }
    ]
  },
  {
    label: 'Tesorería',
    items: [
      { id: 'cajas', subTab: 'dashboard', label: 'Dashboard financiero', icon: BarChart3 },
      { id: 'ccClientes', label: 'Cobros a clientes', icon: HandCoins },
      { id: 'ccProveedores', label: 'Pagos a proveedores', icon: Building2 },
      { id: 'cajas', subTab: 'gastos', label: 'Otros ingresos y gastos', icon: Receipt },
      { id: 'cobros', label: 'Calendario de cobros', icon: Calendar },
      { id: 'pagosTTOO', label: 'Calendario de pagos', icon: Wallet },
      { id: 'reportes', label: 'Informes financieros', icon: FileText }
    ]
  },
  {
    label: 'Configuración',
    items: [
      { id: 'configMensual', label: 'Configuración Mensual TTOs', icon: CalendarClock },
      { id: 'operadores', label: 'Proveedores TTOO', icon: Building2 },
      { id: 'configGeneral', label: 'Configuración General', icon: Settings },
      { id: 'auditoria', label: 'Auditoría', icon: ShieldCheck }
    ]
  }
];

export default function Sidebar({
  activeTab,
  setActiveTab,
  tesoreriaSubTab = 'dashboard',
  onSelectTesoreriaSubTab,
  isCollapsed,
  setIsCollapsed,
  urgentesCount,
  driveConfig,
  pagosVencidosCount = 0
}) {
  const isConnected = driveConfig?.lastSyncOk !== false;

  return (
    <aside className={`sidebar ${isCollapsed ? 'collapsed' : ''}`}>
      {/* Cabecera de marca con logo oficial Jure Travel */}
      <div className="sidebar-header">
        <div className="brand">
          <div
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '12px',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              boxShadow: '0 2px 8px rgba(10, 34, 64, 0.08)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              flexShrink: 0,
              padding: '3px'
            }}
          >
            <img
              src={jureLogo}
              alt="Jure Travel"
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          </div>
          {!isCollapsed && (
            <div className="brand-text">
              <span className="brand-title">Jure Travel</span>
              <span className="brand-subtitle" style={{ color: '#f07c22', textTransform: 'none' }}>
                JureFinance Suite
              </span>
            </div>
          )}
        </div>
        <button
          className="sidebar-collapse-btn"
          onClick={() => setIsCollapsed(!isCollapsed)}
          title={isCollapsed ? 'Expandir menú' : 'Colapsar menú'}
        >
          {isCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </div>

      {/* Navegación por secciones */}
      <nav className="sidebar-nav">
        {NAV_GROUPS.map((group) => (
          <React.Fragment key={group.label}>
            {!isCollapsed && <div className="nav-section-label">{group.label}</div>}
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = item.subTab
                ? activeTab === item.id && tesoreriaSubTab === item.subTab
                : activeTab === item.id;
              const badgeCount =
                item.id === 'alertas'
                  ? pagosVencidosCount
                  : item.id === 'historial'
                    ? urgentesCount
                    : item.id === 'pagosTTOO'
                      ? pagosVencidosCount
                      : 0;
              const showBadge = badgeCount > 0;

              return (
                <button
                  key={`${item.id}-${item.subTab || 'root'}`}
                  className={`nav-item ${isActive ? 'active' : ''}`}
                  onClick={() => {
                    setActiveTab(item.id);
                    if (item.subTab && onSelectTesoreriaSubTab) {
                      onSelectTesoreriaSubTab(item.subTab);
                    }
                  }}
                  title={isCollapsed ? item.label : undefined}
                >
                  <span className="nav-item-icon">
                    <Icon size={18} />
                  </span>
                  {!isCollapsed && (
                    <>
                      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {item.label}
                      </span>
                      {showBadge && <span className="nav-item-badge">{badgeCount}</span>}
                    </>
                  )}
                </button>
              );
            })}
          </React.Fragment>
        ))}
      </nav>

      {/* Pie: estado de conexión con Drive */}
      {!isCollapsed ? (
        <div className="sidebar-footer">
          <div
            className="drive-status-card"
            title="Estado de conexión con Google Drive"
          >
            <div className={`drive-status-dot ${isConnected ? '' : 'is-offline'}`} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', overflow: 'hidden' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <HardDrive size={13} style={{ color: isConnected ? 'var(--neon-cyan)' : 'var(--warning)' }} />
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-main)' }}>
                  {isConnected ? 'Google Drive conectado' : 'Drive sin conexión'}
                </span>
              </div>
              <span
                style={{
                  fontSize: '0.68rem',
                  color: 'var(--text-muted)',
                  whiteSpace: 'nowrap',
                  textOverflow: 'ellipsis',
                  overflow: 'hidden'
                }}
              >
                {driveConfig?.rootFolderName || 'Carpeta de clientes'}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="sidebar-footer" style={{ padding: '12px', alignItems: 'center' }}>
          <div
            title={isConnected ? 'Google Drive conectado' : 'Drive sin conexión'}
            style={{ width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <HardDrive size={18} style={{ color: isConnected ? 'var(--neon-cyan)' : 'var(--warning)' }} />
          </div>
        </div>
      )}
    </aside>
  );
}
