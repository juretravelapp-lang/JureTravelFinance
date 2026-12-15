// CuentaCorrienteClientesView.jsx - Panorama General y Detalle de Cuenta Corriente de Clientes.
//
// Enfocado en previsibilidad de cobros a futuro cercano (vencido, 7, 15 y 30 días)
// y situación general de la cartera de clientes frente a sus planes de cobro.
import React, { useState, useMemo } from 'react';
import './calendarios.css';
import '../Cajas/billetera.css';
import {
  Wallet,
  Search,
  ArrowLeft,
  CalendarClock,
  AlertTriangle,
  Users,
  ArrowRight,
  Trophy,
  ArrowDownLeft
} from 'lucide-react';
import { ccCliente, resumenGeneralClientes } from '../../services/cuentaCorrienteService';
import { formatearMonto, formatFechaLarga, hoyISO } from '../../services/calendarioService';

function sumarDiasISO(fechaISO, dias) {
  if (!fechaISO) return '';
  const [y, m, d] = fechaISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d + dias);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export default function CuentaCorrienteClientesView({
  clientes = [],
  cotizaciones = [],
  pagosClientes = [],
  planesCobro = [],
  configMensual = [],
  pagosTTOO = [],
  pagosTTOOManuales = []
}) {
  const [vista, setVista] = useState('general'); // 'general' | 'detalle'
  const [seleccionado, setSeleccionado] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [filtroHorizonte, setFiltroHorizonte] = useState('vencido_30'); // 'vencido_30' | 'hoy' | '7' | '15' | '30' | '180'
  const [ordenRanking, setOrdenRanking] = useState('monto'); // 'monto' | 'proximidad'

  const hoy = hoyISO();

  const general = useMemo(
    () => resumenGeneralClientes({ clientes, cotizaciones, pagosClientes, planesCobro }),
    [clientes, cotizaciones, pagosClientes, planesCobro]
  );

  const clienteActivo = seleccionado || general.porCliente[0]?.cliente || '';

  const detalle = useMemo(
    () =>
      clienteActivo
        ? ccCliente({
            cliente: clienteActivo,
            cotizaciones,
            pagosClientes,
            planesCobro,
            configMensual,
            pagosTTOO,
            pagosTTOOManuales
          })
        : { cliente: '', movimientos: [], totales: { totalVenta: 0, cobrado: 0, saldo: 0, totalCostoTTOO: 0, gananciaTotal: 0 }, vencidas: 0, cuotasPendientes: [] },
    [clienteActivo, cotizaciones, pagosClientes, planesCobro, configMensual, pagosTTOO, pagosTTOOManuales]
  );

  const cobradoPeriodos = useMemo(() => {
    const anio = hoy.slice(0, 4);
    const mesActual = hoy.slice(0, 7);
    const mesNum = Number(hoy.slice(5, 7));
    const semInicio = mesNum <= 6 ? `${anio}-01-01` : `${anio}-07-01`;
    const semFin = mesNum <= 6 ? `${anio}-06-30` : `${anio}-12-31`;
    const hace7 = sumarDiasISO(hoy, -6);

    const acc = { dia: 0, semana: 0, mes: 0, semestre: 0, anio: 0 };
    (pagosClientes || []).forEach((p) => {
      if (!p || !p.fecha) return;
      const monto = Number(p.equivalente) > 0 ? Number(p.equivalente) : Number(p.monto) || 0;
      if (monto <= 0) return;
      if (p.fecha === hoy) acc.dia += monto;
      if (p.fecha >= hace7 && p.fecha <= hoy) acc.semana += monto;
      if (p.fecha.startsWith(mesActual)) acc.mes += monto;
      if (p.fecha >= semInicio && p.fecha <= semFin) acc.semestre += monto;
      if (p.fecha.startsWith(anio)) acc.anio += monto;
    });
    return acc;
  }, [pagosClientes, hoy]);

  const previsibilidad = useMemo(() => {
    const d7 = sumarDiasISO(hoy, 7);
    const d15 = sumarDiasISO(hoy, 15);
    const d30 = sumarDiasISO(hoy, 30);
    const d180 = sumarDiasISO(hoy, 180);

    const acc = { vencido: 0, dia: 0, semana: 0, quincena: 0, mes: 0, semestre: 0 };
    (general.proximosCobros || []).forEach((c) => {
      const m = Number(c.saldo) || 0;
      if (m <= 0) return;
      if (!c.fecha) return;
      if (c.fecha < hoy) acc.vencido += m;
      else {
        if (c.fecha === hoy) acc.dia += m;
        if (c.fecha <= d7) acc.semana += m;
        if (c.fecha <= d15) acc.quincena += m;
        if (c.fecha <= d30) acc.mes += m;
        if (c.fecha <= d180) acc.semestre += m;
      }
    });
    return acc;
  }, [general.proximosCobros, hoy]);

  const agendaFiltrada = useMemo(() => {
    const d7 = sumarDiasISO(hoy, 7);
    const d15 = sumarDiasISO(hoy, 15);
    const d30 = sumarDiasISO(hoy, 30);
    const d180 = sumarDiasISO(hoy, 180);

    return (general.proximosCobros || []).filter((c) => {
      if (!c.fecha) return false;
      if (filtroHorizonte === 'vencido_30') return c.fecha <= d30;
      if (filtroHorizonte === 'hoy') return c.fecha === hoy;
      if (filtroHorizonte === '7') return c.fecha >= hoy && c.fecha <= d7;
      if (filtroHorizonte === '15') return c.fecha >= hoy && c.fecha <= d15;
      if (filtroHorizonte === '30') return c.fecha >= hoy && c.fecha <= d30;
      if (filtroHorizonte === '180') return c.fecha >= hoy && c.fecha <= d180;
      return true;
    });
  }, [general.proximosCobros, filtroHorizonte, hoy]);

  const rankingDeudores = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const conDeuda = (general.porCliente || []).filter((c) => {
      if (Number(c.saldo) <= 0.005) return false;
      if (q && !(c.cliente || '').toLowerCase().includes(q)) return false;
      return true;
    });
    return [...conDeuda].sort((a, b) => {
      if (ordenRanking === 'proximidad') {
        const fa = a.proximoVencimiento || '9999-99-99';
        const fb = b.proximoVencimiento || '9999-99-99';
        const cmp = fa.localeCompare(fb);
        if (cmp !== 0) return cmp;
      }
      return (Number(b.saldo) || 0) - (Number(a.saldo) || 0);
    });
  }, [general.porCliente, busqueda, ordenRanking]);

  const abrirDetalle = (nombreCliente) => {
    setSeleccionado(nombreCliente);
    setVista('detalle');
  };

  return (
    <div className="bil-shell">
      <header className="bil-topbar">
        <div>
          <div className="bil-eyebrow">Tesorería · Cobros a Clientes</div>
          <h2 className="bil-title">
            <ArrowDownLeft size={20} color="#059669" />
            Cobros a clientes (USD)
          </h2>
        </div>
        <div className="cal-segments">
          <button
            type="button"
            className={`cal-seg-btn ${vista === 'general' ? 'cal-seg-btn--active' : ''}`}
            onClick={() => setVista('general')}
          >
            <Users size={14} /> Resumen y Ranking
          </button>
          <button
            type="button"
            className={`cal-seg-btn ${vista === 'detalle' ? 'cal-seg-btn--active' : ''}`}
            onClick={() => setVista('detalle')}
          >
            <Wallet size={14} /> Cuenta por Cliente
          </button>
        </div>
      </header>

      {vista === 'general' ? (
        <>
          {/* 1. BLOQUE PRINCIPAL: COBRADO A CLIENTES (AÑO, SEMESTRE, MES, SEMANA, DÍA) */}
          <section>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
              Cobrado a clientes (ingresos reales)
            </div>
            <div className="cal-kpi-strip" style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }}>
              <div className="cal-kpi-cell cal-kpi-cell--hero">
                <div className="cal-kpi-label">En el año ({hoy.slice(0, 4)})</div>
                <div className="cal-kpi-value">{formatearMonto(cobradoPeriodos.anio, 'USD')}</div>
                <div className="cal-kpi-sub">Total histórico: {formatearMonto(general.totales.totalCobrado, 'USD')}</div>
              </div>
              <div className="cal-kpi-cell">
                <div className="cal-kpi-label">Semestre actual</div>
                <div className="cal-kpi-value" style={{ color: '#059669' }}>{formatearMonto(cobradoPeriodos.semestre, 'USD')}</div>
                <div className="cal-kpi-sub">{Number(hoy.slice(5, 7)) <= 6 ? 'Ene – Jun' : 'Jul – Dic'}</div>
              </div>
              <div className="cal-kpi-cell">
                <div className="cal-kpi-label">Mes actual</div>
                <div className="cal-kpi-value" style={{ color: '#059669' }}>{formatearMonto(cobradoPeriodos.mes, 'USD')}</div>
                <div className="cal-kpi-sub">{hoy.slice(0, 7)}</div>
              </div>
              <div className="cal-kpi-cell">
                <div className="cal-kpi-label">Últimos 7 días</div>
                <div className="cal-kpi-value">{formatearMonto(cobradoPeriodos.semana, 'USD')}</div>
                <div className="cal-kpi-sub">Semana</div>
              </div>
              <div className="cal-kpi-cell">
                <div className="cal-kpi-label">Hoy</div>
                <div className="cal-kpi-value">{formatearMonto(cobradoPeriodos.dia, 'USD')}</div>
                <div className="cal-kpi-sub">{formatFechaLarga(hoy)}</div>
              </div>
            </div>
          </section>

          {/* 2. PREVISIBILIDAD DE COBROS (FUTURO CERCANO: DÍA, SEMANA, QUINCENA, MES, SEMESTRE) */}
          <section>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <CalendarClock size={14} color="var(--primary)" /> Previsibilidad de Cobros (Futuro Cercano)
              </div>
              <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                Saldo total por cobrar: <strong className="mono" style={{ color: 'var(--jure-navy)' }}>{formatearMonto(general.totales.saldo, 'USD')}</strong> ({general.totales.clientesConSaldo} clientes)
              </span>
            </div>
            <div className="cal-kpi-strip">
              <div className="cal-kpi-cell" style={previsibilidad.vencido > 0 ? { background: 'rgba(239, 68, 68, 0.04)' } : undefined}>
                <div className="cal-kpi-label" style={{ color: 'var(--danger)' }}>Vencido</div>
                <div className="cal-kpi-value" style={{ color: previsibilidad.vencido > 0 ? 'var(--danger)' : 'var(--jure-navy)' }}>
                  {formatearMonto(previsibilidad.vencido, 'USD')}
                </div>
                <div className="cal-kpi-sub">Atrasado</div>
              </div>
              <div className="cal-kpi-cell">
                <div className="cal-kpi-label">Día (Hoy)</div>
                <div className="cal-kpi-value">{formatearMonto(previsibilidad.dia, 'USD')}</div>
                <div className="cal-kpi-sub">Vence hoy</div>
              </div>
              <div className="cal-kpi-cell">
                <div className="cal-kpi-label">Semana (7d)</div>
                <div className="cal-kpi-value">{formatearMonto(previsibilidad.semana, 'USD')}</div>
                <div className="cal-kpi-sub">Próximos 7 días</div>
              </div>
              <div className="cal-kpi-cell">
                <div className="cal-kpi-label">Quincena (15d)</div>
                <div className="cal-kpi-value">{formatearMonto(previsibilidad.quincena, 'USD')}</div>
                <div className="cal-kpi-sub">Próximos 15 días</div>
              </div>
              <div className="cal-kpi-cell">
                <div className="cal-kpi-label">Mes (30d)</div>
                <div className="cal-kpi-value" style={{ color: 'var(--primary)' }}>{formatearMonto(previsibilidad.mes, 'USD')}</div>
                <div className="cal-kpi-sub">Próximos 30 días</div>
              </div>
              <div className="cal-kpi-cell">
                <div className="cal-kpi-label">Semestre (180d)</div>
                <div className="cal-kpi-value">{formatearMonto(previsibilidad.semestre, 'USD')}</div>
                <div className="cal-kpi-sub">Próximos 6 meses</div>
              </div>
            </div>
          </section>

          {/* 3. AGENDA DE PRÓXIMOS COBROS */}
          <section className="bil-feed">
            <div className="bil-feed-header">
              <h3 className="bil-feed-title">
                <AlertTriangle size={17} color="var(--jure-orange)" />
                Agenda de Próximos Cobros
                <span className="badge badge-neutral mono">{agendaFiltrada.length}</span>
              </h3>
              <div className="bil-pill-group">
                {[
                  { id: 'vencido_30', label: 'Vencidos + 30d' },
                  { id: 'hoy', label: 'Hoy' },
                  { id: '7', label: '7 días' },
                  { id: '15', label: '15 días' },
                  { id: '30', label: '30 días' },
                  { id: '180', label: 'Semestre' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`bil-pill ${filtroHorizonte === opt.id ? 'bil-pill--active' : ''}`}
                    onClick={() => setFiltroHorizonte(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {agendaFiltrada.length === 0 ? (
              <div className="bil-empty">
                Sin cobros pendientes para el horizonte seleccionado.
              </div>
            ) : (
              <div className="bil-list">
                {agendaFiltrada.map((c) => {
                  const vencido = c.fecha && c.fecha < hoy;
                  const esHoy = c.fecha === hoy;
                  return (
                    <div key={`${c.ventaId}-${c.id}`} className="bil-row">
                      <div className={`bil-row-icon ${vencido ? 'bil-row-icon--out' : esHoy ? 'bil-row-icon--warn' : 'bil-row-icon--in'}`}>
                        <ArrowDownLeft size={17} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div className="bil-row-title">
                          <span>{c.cliente}</span>
                          {vencido && <span className="badge badge-danger">Vencido</span>}
                          {esHoy && <span className="badge badge-warning">Vence hoy</span>}
                          <span className="badge badge-neutral mono">{c.ventaId}</span>
                        </div>
                        <div className="bil-row-meta">
                          <span>{c.destino}</span>
                          <span>· {c.concepto}</span>
                        </div>
                      </div>
                      <div className="bil-row-right">
                        <div className="bil-row-amount" style={{ color: vencido ? '#dc2626' : '#059669' }}>
                          {formatearMonto(c.saldo, c.moneda)}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span className="bil-row-date">{c.fecha ? formatFechaLarga(c.fecha) : 'Sin fecha'}</span>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                            onClick={() => abrirDetalle(c.cliente)}
                          >
                            Ver <ArrowRight size={11} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 4. RANKING DE DEUDORES */}
          <section className="bil-feed">
            <div className="bil-feed-header">
              <h3 className="bil-feed-title">
                <Trophy size={17} color="var(--primary)" />
                Ranking de Deudores
                <span className="badge badge-neutral mono">{rankingDeudores.length}</span>
              </h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                <div className="bil-pill-group">
                  <button
                    type="button"
                    className={`bil-pill ${ordenRanking === 'monto' ? 'bil-pill--active' : ''}`}
                    onClick={() => setOrdenRanking('monto')}
                  >
                    Mayor deuda (USD)
                  </button>
                  <button
                    type="button"
                    className={`bil-pill ${ordenRanking === 'proximidad' ? 'bil-pill--active' : ''}`}
                    onClick={() => setOrdenRanking('proximidad')}
                  >
                    Más próximo a vencer
                  </button>
                </div>
                <div className="bil-search" style={{ minWidth: '210px' }}>
                  <Search size={14} />
                  <input
                    className="input-field"
                    placeholder="Buscar deudor..."
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {rankingDeudores.length === 0 ? (
              <div className="bil-empty">
                No hay clientes con saldo pendiente para los filtros aplicados.
              </div>
            ) : (
              <div className="jf-table-wrap">
                <table className="jf-table">
                  <thead>
                    <tr>
                      <th style={{ width: '50px' }}>#</th>
                      <th>Cliente</th>
                      <th style={{ textAlign: 'center' }}>Viajes</th>
                      <th>Próximo vencimiento</th>
                      <th style={{ textAlign: 'right' }}>Cobrado</th>
                      <th style={{ textAlign: 'right' }}>Saldo adeudado</th>
                      <th style={{ textAlign: 'right' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rankingDeudores.map((row, idx) => (
                      <tr key={row.cliente}>
                        <td className="mono" style={{ fontWeight: 800, color: idx < 3 ? 'var(--primary)' : 'var(--text-muted)' }}>
                          #{idx + 1}
                        </td>
                        <td>
                          <strong style={{ color: 'var(--jure-navy)' }}>{row.cliente}</strong>
                          {row.vencidas > 0 && (
                            <span className="badge badge-danger" style={{ marginLeft: '6px' }}>
                              {row.vencidas} vencida(s)
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>{row.cantidadViajes}</td>
                        <td>
                          {row.proximoVencimiento ? (
                            <span style={{ color: row.proximoVencimiento < hoy ? 'var(--danger)' : 'var(--text-main)', fontWeight: 600 }}>
                              {formatFechaLarga(row.proximoVencimiento)} · <span className="mono">{formatearMonto(row.proximoMonto, row.moneda)}</span>
                            </span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>Sin fecha</span>
                          )}
                        </td>
                        <td className="mono" style={{ textAlign: 'right', color: '#059669' }}>
                          {formatearMonto(row.cobrado, row.moneda)}
                        </td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 800, color: '#dc2626' }}>
                          {formatearMonto(row.saldo, row.moneda)}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => abrirDetalle(row.cliente)}
                          >
                            Ver cuenta
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : (
        /* VISTA DETALLE POR CLIENTE */
        <div className="card">
          <div className="card-header">
            <div className="card-title-group">
              <button className="btn btn-secondary btn-sm" onClick={() => setVista('general')}>
                <ArrowLeft size={14} /> General
              </button>
              <div>
                <h3 className="card-title">Cuenta Corriente · {clienteActivo || 'Seleccionar cliente'}</h3>
                <p className="card-subtitle">Detalle de viajes, cobros aplicados y cuotas pendientes</p>
              </div>
            </div>

            <select
              className="select-field"
              value={clienteActivo}
              onChange={(e) => setSeleccionado(e.target.value)}
              style={{ minWidth: '240px', maxWidth: '320px' }}
            >
              {general.porCliente.map((c) => (
                <option key={c.cliente} value={c.cliente}>
                  {c.cliente}
                </option>
              ))}
            </select>
          </div>

          <div className="metrics-strip" style={{ marginBottom: '18px' }}>
            <div className="metric-card">
              <div className="metric-label">Total Vendido</div>
              <div className="metric-value">{formatearMonto(detalle.totales.totalVenta, 'USD')}</div>
            </div>
            <div className="metric-card">
              <div className="metric-label">Cobrado</div>
              <div className="metric-value" style={{ color: 'var(--success)' }}>
                {formatearMonto(detalle.totales.cobrado, 'USD')}
              </div>
            </div>
            <div className="metric-card">
              <div className="metric-label">Saldo Pendiente</div>
              <div
                className="metric-value"
                style={{ color: detalle.totales.saldo > 0 ? 'var(--danger)' : 'var(--success)' }}
              >
                {formatearMonto(detalle.totales.saldo, 'USD')}
              </div>
            </div>
            <div className="metric-card">
              <div className="metric-label">Cuotas Vencidas</div>
              <div className="metric-value">{detalle.vencidas}</div>
            </div>
          </div>

          <div className="jf-table-wrap" style={{ marginBottom: '20px' }}>
            <table className="jf-table">
              <thead>
                <tr>
                  <th>Viaje / Destino</th>
                  <th>Fecha venta</th>
                  <th>Próximo vencimiento</th>
                  <th>Estado</th>
                  <th style={{ textAlign: 'right' }}>Total</th>
                  <th style={{ textAlign: 'right' }}>Cobrado</th>
                  <th style={{ textAlign: 'right' }}>Saldo</th>
                </tr>
              </thead>
              <tbody>
                {detalle.movimientos.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '20px' }}>
                      Sin ventas registradas para este cliente.
                    </td>
                  </tr>
                ) : (
                  detalle.movimientos.map((m) => (
                    <tr key={m.ventaId}>
                      <td>
                        <strong>{m.destino}</strong>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                          {m.ventaId} {m.tienePlan ? '· Con plan de cuotas' : ''}
                        </div>
                      </td>
                      <td>{m.fecha ? formatFechaLarga(m.fecha) : '—'}</td>
                      <td>{m.fechaCobro ? formatFechaLarga(m.fechaCobro) : '—'}</td>
                      <td>
                        <span className="badge badge-neutral">{m.estado}</span>
                      </td>
                      <td className="mono" style={{ textAlign: 'right' }}>
                        {formatearMonto(m.totalVenta, m.moneda)}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', color: 'var(--success)' }}>
                        {formatearMonto(m.cobrado, m.moneda)}
                      </td>
                      <td
                        className="mono"
                        style={{
                          textAlign: 'right',
                          fontWeight: 700,
                          color: m.saldo > 0 ? 'var(--danger)' : 'var(--success)'
                        }}
                      >
                        {formatearMonto(m.saldo, m.moneda)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {detalle.movimientos.some((m) => m.serviciosProveedor?.length > 0) && (
            <div style={{ marginBottom: '22px' }}>
              <h4 style={{ fontSize: '0.92rem', marginBottom: '10px' }}>
                Desagregado de costos a proveedores (TTOO) y vencimientos por servicio
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {detalle.movimientos
                  .filter((m) => m.serviciosProveedor?.length > 0)
                  .map((m) => (
                    <div
                      key={`ttoo-${m.ventaId}`}
                      style={{
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius-md)',
                        padding: '12px 14px',
                        background: 'var(--bg-subtle)'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
                        <div>
                          <span className="badge badge-neutral mono" style={{ marginRight: '6px' }}>{m.codigoTicket}</span>
                          <strong>{m.destino}</strong>
                          {m.fechaViajeInicio && (
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginLeft: '8px' }}>
                              Inicio viaje: {formatFechaLarga(m.fechaViajeInicio)}
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: '12px', fontSize: '0.8rem', flexWrap: 'wrap' }}>
                          <span>Venta: <strong className="mono">{formatearMonto(m.totalVenta, m.moneda)}</strong></span>
                          <span>Costo TTOO: <strong className="mono">{formatearMonto(m.totalCostoTTOO, m.moneda)}</strong></span>
                          <span>Ganancia: <strong className="mono" style={{ color: 'var(--success)' }}>{formatearMonto(m.gananciaEstimada, m.moneda)}</strong></span>
                        </div>
                      </div>
                      <div className="jf-table-wrap">
                        <table className="jf-table">
                          <thead>
                            <tr>
                              <th>Servicio</th>
                              <th>Proveedor (TTOO)</th>
                              <th>Vencimiento pago TTOO</th>
                              <th style={{ textAlign: 'right' }}>Costo neto</th>
                              <th style={{ textAlign: 'right' }}>Pagado TTOO</th>
                              <th style={{ textAlign: 'right' }}>Falta pagar</th>
                              <th>Estado TTOO</th>
                            </tr>
                          </thead>
                          <tbody>
                            {m.serviciosProveedor.map((sp) => (
                              <tr key={sp.clave}>
                                <td>
                                  <strong>{sp.seccionLabel}</strong>
                                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{sp.concepto}</div>
                                </td>
                                <td><strong>{sp.proveedor}</strong></td>
                                <td>
                                  <div>{sp.fechaVencimiento ? formatFechaLarga(sp.fechaVencimiento) : 'Sin fecha'}</div>
                                  {sp.rangoBSPCorto && (
                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{sp.rangoBSPCorto}</div>
                                  )}
                                </td>
                                <td className="mono" style={{ textAlign: 'right' }}>{formatearMonto(sp.costoNeto, sp.moneda)}</td>
                                <td className="mono" style={{ textAlign: 'right', color: 'var(--success)' }}>{formatearMonto(sp.pagadoTTOO, sp.moneda)}</td>
                                <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: sp.saldoTTOO > 0 ? 'var(--danger)' : 'var(--success)' }}>
                                  {formatearMonto(sp.saldoTTOO, sp.moneda)}
                                </td>
                                <td>
                                  <span className={`badge ${sp.estadoTTOO === 'Pagado' ? 'badge-success' : sp.fechaVencimiento && sp.fechaVencimiento < hoy ? 'badge-danger' : 'badge-neutral'}`}>
                                    {sp.estadoTTOO}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {detalle.cuotasPendientes.length > 0 && (
            <>
              <h4 style={{ fontSize: '0.9rem', marginBottom: '10px' }}>
                Próximas cuotas / vencimientos de {clienteActivo}
              </h4>
              <div className="jf-table-wrap">
                <table className="jf-table">
                  <thead>
                    <tr>
                      <th>Fecha pactada</th>
                      <th>Viaje</th>
                      <th>Concepto</th>
                      <th>Estado</th>
                      <th style={{ textAlign: 'right' }}>Saldo pendiente</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detalle.cuotasPendientes.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <strong>{c.fecha ? formatFechaLarga(c.fecha) : 'Sin fecha'}</strong>
                        </td>
                        <td>{c.destino}</td>
                        <td>{c.concepto}</td>
                        <td>
                          <span
                            className={`badge ${
                              c.fecha && c.fecha < hoy ? 'badge-danger' : 'badge-warning'
                            }`}
                          >
                            {c.fecha && c.fecha < hoy ? 'Vencida' : c.estado}
                          </span>
                        </td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                          {formatearMonto(c.saldo, c.moneda)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
