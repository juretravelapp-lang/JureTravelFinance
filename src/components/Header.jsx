// Header.jsx - Barra superior futurista con estilo Cyber-Fintech
import React from 'react';
import { Plus, AlertCircle, RefreshCw, User, Sun, Moon } from 'lucide-react';

export default function Header({
  activeTab,
  onNewQuote,
  urgentesCount,
  onSyncDrive,
  isSyncingDrive,
  theme = 'light',
  onToggleTheme
}) {
  const getTabTitle = () => {
    switch (activeTab) {
      case 'cotizador':
        return {
          breadcrumb: 'VIAJES / CARGA DE VIAJE',
          title: 'Carga de Viajes',
          sub: 'Registro de viaje concretado, servicios y costos'
        };
      case 'clientes':
        return {
          breadcrumb: 'CLIENTES / PASO 1',
          title: 'Clientes',
          sub: 'Búsqueda por DNI o nombre y selección del titular del viaje'
        };
      case 'historial':
        return {
          breadcrumb: 'PROPUESTAS / REGISTRO',
          title: 'Historial de Cotizaciones',
          sub: 'Seguimiento de propuestas enviadas y vencimientos'
        };
      case 'drive':
        return {
          breadcrumb: 'EXPEDIENTES / GOOGLE DRIVE',
          title: 'Expedientes de Clientes',
          sub: 'Vouchers, pasajes y carpetas en Google Drive'
        };
      case 'operadores':
        return {
          breadcrumb: 'PROVEEDORES / MAYORISTAS',
          title: 'Proveedores TTOO',
          sub: 'Operadores mayoristas y condiciones comerciales'
        };
      case 'configMensual':
        return {
          breadcrumb: 'CONFIGURACIÓN / TTOOS',
          title: 'Configuración Mensual TTOs',
          sub: 'Bloques de emisión y vencimientos de pago'
        };
      case 'cajas':
        return {
          breadcrumb: 'TESORERÍA / CAJAS & CONTABILIDAD',
          title: 'Cajas & Finanzas',
          sub: 'Inicio de caja, movimientos, gastos personales/empresa y apalancamiento'
        };
      case 'pagosTTOO':
        return {
          breadcrumb: 'COBRANZAS / PAGOS A TTOOS',
          title: 'Calendario de Pagos a TTOOs',
          sub: 'Cuentas a pagar a proveedores y saldos'
        };
      case 'cobros':
        return {
          breadcrumb: 'TESORERÍA / CALENDARIO DE COBROS',
          title: 'Calendario de Cobros',
          sub: 'Cuentas a cobrar a clientes y vencimientos'
        };
      case 'ccClientes':
        return {
          breadcrumb: 'TESORERÍA / COBROS A CLIENTES',
          title: 'Cobros a clientes',
          sub: 'Cobrado, previsibilidad de cobros y ranking de deudores'
        };
      case 'ccProveedores':
        return {
          breadcrumb: 'TESORERÍA / PAGOS A PROVEEDORES',
          title: 'Pagos a proveedores',
          sub: 'Obligaciones con TTOO y saldos pendientes'
        };
      case 'reportes':
        return {
          breadcrumb: 'TESORERÍA / INFORMES',
          title: 'Informes financieros',
          sub: 'Reportes ejecutivos y exportación'
        };
      case 'dashboard':
        return {
          breadcrumb: 'DASHBOARD / MÉTRICAS',
          title: 'Métricas & Ganancias',
          sub: 'Ventas, márgenes y rentabilidad global'
        };
      case 'configDrive':
        return {
          breadcrumb: 'SISTEMA / CONEXIÓN DRIVE',
          title: 'Conexión con Google Drive',
          sub: 'Carpeta raíz y credenciales de acceso'
        };
      default:
        return {
          breadcrumb: 'JUREFINANCE / HOME',
          title: 'JureFinance Travel Suite',
          sub: 'Gestión integral de agencia de viajes'
        };
    }
  };

  const info = getTabTitle();

  return (
    <header className="top-header">
      {/* Título y Breadcrumb estilo futurista */}
      <div className="header-left">
        <div style={{ minWidth: 0 }}>
          <div className="header-breadcrumb">{info.breadcrumb}</div>
          <h1 className="header-title">{info.title}</h1>
        </div>
      </div>

      {/* Acciones y Notificaciones */}
      <div className="header-right">
        {urgentesCount > 0 && (
          <div className="header-title-badge urgent-indicator">
            <AlertCircle size={15} />
            <span>
              <strong>{urgentesCount}</strong> {urgentesCount === 1 ? 'vencimiento próximo' : 'vencimientos próximos'}
            </span>
          </div>
        )}

        <button
          className="btn btn-secondary btn-sm"
          onClick={onSyncDrive}
          disabled={isSyncingDrive}
          title="Sincronizar expedientes con Google Drive"
        >
          <RefreshCw size={14} className={isSyncingDrive ? 'spin-anim' : ''} style={{ color: 'var(--neon-cyan)' }} />
          <span>{isSyncingDrive ? 'Sincronizando…' : 'Sincronizar'}</span>
        </button>

        {activeTab !== 'cotizador' && (
          <button className="btn btn-primary btn-sm" onClick={onNewQuote}>
            <Plus size={15} />
            <span>Cargar viaje</span>
          </button>
        )}

        <button
          className="btn btn-secondary btn-sm btn-icon-only"
          onClick={onToggleTheme}
          title={theme === 'light' ? 'Cambiar a tema oscuro' : 'Cambiar a tema claro'}
          aria-label="Cambiar tema"
        >
          {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
        </button>

        {/* Avatar de usuario con anillo activo Jure Travel */}
        <div
          className="header-avatar"
          title="Sesión activa: Jure Travel"
          style={{
            background: '#0a2240',
            border: '2px solid #f07c22',
            color: '#ffffff'
          }}
        >
          <User size={17} color="#ffffff" />
          <div className="header-avatar-status" />
        </div>
      </div>
    </header>
  );
}
