// CuentaCorrienteProveedoresView.jsx - Panorama General y Detalle de Cuenta Corriente de Proveedores (TTOO).
//
// Enfocado en previsibilidad de pagos a futuro cercano (vencido, 7, 15 y 30 días)
// y situación consolidada frente a Aero, Azabache, Price y demás operadores.
import React, { useState, useMemo } from 'react';
import './calendarios.css';
import '../Cajas/billetera.css';
import {
  Building2,
  Search,
  ArrowLeft,
  CalendarClock,
  AlertTriangle,
  ArrowRight,
  Trophy,
  ArrowUpRight
} from 'lucide-react';
import { ccProveedor, resumenGeneralProveedores } from '../../services/cuentaCorrienteService';
import { formatearMonto, formatFechaLarga, hoyISO } from '../../services/calendarioService';

function sumarDiasISO(fechaISO, dias) {
  if (!fechaISO) return '';
  const [y, m, d] = fechaISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d + dias);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export default function CuentaCorrienteProveedoresView({
  operadores = [],
  cotizaciones = [],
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
    () =>
      resumenGeneralProveedores({
        operadores,
        cotizaciones,
        configMensual,
        pagosTTOO,
        pagosTTOOManuales
      }),
    [operadores, cotizaciones, configMensual, pagosTTOO, pagosTTOOManuales]
  );

  const proveedorActivo = seleccionado || general.porProveedor[0]?.proveedor || '';

  const detalle = useMemo(
    () =>
      proveedorActivo
        ? ccProveedor({
            proveedor: proveedorActivo,
            cotizaciones,
            configMensual,
            pagosTTOO,
            pagosTTOOManuales
          })
        : { proveedor: '', movimientos: [], totales: { importe: 0, pagado: 0, saldo: 0 }, vencidas: 0 },
    [proveedorActivo, cotizaciones, configMensual, pagosTTOO, pagosTTOOManuales]
  );

  const pagadoPeriodos = useMemo(() => {
    const anio = hoy.slice(0, 4);
    const mesActual = hoy.slice(0, 7);
    const mesNum = Number(hoy.slice(5, 7));
    const semInicio = mesNum <= 6 ? `${anio}-01-01` : `${anio}-07-01`;
    const semFin = mesNum <= 6 ? `${anio}-06-30` : `${anio}-12-31`;
    const hace7 = sumarDiasISO(hoy, -6);

    const acc = { dia: 0, semana: 0, mes: 0, semestre: 0, anio: 0 };
    [...(pagosTTOO || []), ...(pagosTTOOManuales || [])].forEach((p) => {
      const fecha = p?.fechaPago || p?.fecha || '';
      if (!fecha) return;
      const monto = Number(p.equivalente) > 0 ? Number(p.equivalente) : Number(p.monto) || 0;
      if (monto <= 0) return;
      if (fecha === hoy) acc.dia += monto;
      if (fecha >= hace7 && fecha <= hoy) acc.semana += monto;
      if (fecha.startsWith(mesActual)) acc.mes += monto;
      if (fecha >= semInicio && fecha <= semFin) acc.semestre += monto;
      if (fecha.startsWith(anio)) acc.anio += monto;
    });
    return acc;
  }, [pagosTTOO, pagosTTOOManuales, hoy]);

  const previsibilidad = useMemo(() => {
    const d7 = sumarDiasISO(hoy, 7);
    const d15 = sumarDiasISO(hoy, 15);
    const d30 = sumarDiasISO(hoy, 30);
    const d180 = sumarDiasISO(hoy, 180);

    const acc = { vencido: 0, dia: 0, semana: 0, quincena: 0, mes: 0, semestre: 0 };
    (general.proximosPagos || []).forEach((p) => {
      const m = Number(p.saldo) || 0;
      if (m <= 0) return;
      const fecha = p.fechaVencimiento;
      if (!fecha) return;
      if (fecha < hoy) acc.vencido += m;
      else {
        if (fecha === hoy) acc.dia += m;
        if (fecha <= d7) acc.semana += m;
        if (fecha <= d15) acc.quincena += m;
        if (fecha <= d30) acc.mes += m;
        if (fecha <= d180) acc.semestre += m;
      }
    });
    return acc;
  }, [general.proximosPagos, hoy]);

  const agendaFiltrada = useMemo(() => {
    const d7 = sumarDiasISO(hoy, 7);
    const d15 = sumarDiasISO(hoy, 15);
    const d30 = sumarDiasISO(hoy, 30);
    const d180 = sumarDiasISO(hoy, 180);

    return (general.proximosPagos || []).filter((p) => {
      const fecha = p.fechaVencimiento;
      if (!fecha) return false;
      if (filtroHorizonte === 'vencido_30') return fecha <= d30;
      if (filtroHorizonte === 'hoy') return fecha === hoy;
      if (filtroHorizonte === '7') return fecha >= hoy && fecha <= d7;
      if (filtroHorizonte === '15') return fecha >= hoy && fecha <= d15;
      if (filtroHorizonte === '30') return fecha >= hoy && fecha <= d30;
      if (filtroHorizonte === '180') return fecha >= hoy && fecha <= d180;
      return true;
    });
  }, [general.proximosPagos, filtroHorizonte, hoy]);

  const rankingAcreedores = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const conDeuda = (general.porProveedor || []).filter((p) => {
      if (Number(p.saldo) <= 0.005) return false;
      if (q && !(p.proveedor || '').toLowerCase().includes(q)) return false;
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
  }, [general.porProveedor, busqueda, ordenRanking]);

  const abrirDetalle = (nombreProv) => {
    setSeleccionado(nombreProv);
    setVista('detalle');
  };

  return (
    <div className="bil-shell">
      <header className="bil-topbar">
        <div>
          <div className="bil-eyebrow">Tesorería · Pagos a Proveedores</div>
          <h2 className="bil-title">
            <ArrowUpRight size={20} color="var(--jure-orange)" />
            Pagos a proveedores (USD)
          </h2>
        </div>
        <div className="cal-segments">
          <button
            type="button"
            className={`cal-seg-btn ${vista === 'general' ? 'cal-seg-btn--active' : ''}`}
            onClick={() => setVista('general')}
          >
            <Building2 size={14} /> Resumen y Ranking
          </button>
          <button
            type="button"
            className={`cal-seg-btn ${vista === 'detalle' ? 'cal-seg-btn--active' : ''}`}
            onClick={() => setVista('detalle')}
          >
            <CalendarClock size={14} /> Cuenta por Proveedor
          </button>
        </div>
      </header>

      {vista === 'general' ? (
        <>
          {/* 1. BLOQUE PRINCIPAL: PAGADO A PROVEEDORES (AÑO, SEMESTRE, MES, SEMANA, DÍA) */}
          <section>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
              Pagado a proveedores (egresos reales)
            </div>
            <div className="cal-kpi-strip" style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }}>
              <div className="cal-kpi-cell cal-kpi-cell--hero">
                <div className="cal-kpi-label">En el año ({hoy.slice(0, 4)})</div>
                <div className="cal-kpi-value">{formatearMonto(pagadoPeriodos.anio, 'USD')}</div>
                <div className="cal-kpi-sub">Total histórico: {formatearMonto(general.totales.totalPagado, 'USD')}</div>
              </div>
              <div className="cal-kpi-cell">
                <div className="cal-kpi-label">Semestre actual</div>
                <div className="cal-kpi-value" style={{ color: 'var(--primary)' }}>{formatearMonto(pagadoPeriodos.semestre, 'USD')}</div>
                <div className="cal-kpi-sub">{Number(hoy.slice(5, 7)) <= 6 ? 'Ene – Jun' : 'Jul – Dic'}</div>
              </div>
              <div className="cal-kpi-cell">
                <div className="cal-kpi-label">Mes actual</div>
                <div className="cal-kpi-value" style={{ color: 'var(--primary)' }}>{formatearMonto(pagadoPeriodos.mes, 'USD')}</div>
                <div className="cal-kpi-sub">{hoy.slice(0, 7)}</div>
              </div>
              <div className="cal-kpi-cell">
                <div className="cal-kpi-label">Últimos 7 días</div>
                <div className="cal-kpi-value">{formatearMonto(pagadoPeriodos.semana, 'USD')}</div>
                <div className="cal-kpi-sub">Semana</div>
              </div>
              <div className="cal-kpi-cell">
                <div className="cal-kpi-label">Hoy</div>
                <div className="cal-kpi-value">{formatearMonto(pagadoPeriodos.dia, 'USD')}</div>
                <div className="cal-kpi-sub">{formatFechaLarga(hoy)}</div>
              </div>
            </div>
          </section>

          {/* 2. PREVISIBILIDAD DE PAGOS (FUTURO CERCANO: DÍA, SEMANA, QUINCENA, MES, SEMESTRE) */}
          <section>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <CalendarClock size={14} color="var(--jure-orange)" /> Previsibilidad de Pagos a TTOOs (Futuro Cercano)
              </div>
              <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                Saldo total por pagar: <strong className="mono" style={{ color: 'var(--jure-navy)' }}>{formatearMonto(general.totales.saldo, 'USD')}</strong> ({general.totales.proveedoresConSaldo} proveedores)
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
                <div className="cal-kpi-value" style={{ color: '#ea580c' }}>{formatearMonto(previsibilidad.mes, 'USD')}</div>
                <div className="cal-kpi-sub">Próximos 30 días</div>
              </div>
              <div className="cal-kpi-cell">
                <div className="cal-kpi-label">Semestre (180d)</div>
                <div className="cal-kpi-value">{formatearMonto(previsibilidad.semestre, 'USD')}</div>
                <div className="cal-kpi-sub">Próximos 6 meses</div>
              </div>
            </div>
          </section>

          {/* 3. AGENDA DE PRÓXIMOS PAGOS */}
          <section className="bil-feed">
            <div className="bil-feed-header">
              <h3 className="bil-feed-title">
                <AlertTriangle size={17} color="var(--jure-orange)" />
                Agenda de Próximos Pagos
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
                Sin obligaciones pendientes para el horizonte seleccionado.
              </div>
            ) : (
              <div className="bil-list">
                {agendaFiltrada.map((p) => {
                  const vencido = p.fechaVencimiento && p.fechaVencimiento < hoy;
                  const esHoy = p.fechaVencimiento === hoy;
                  return (
                    <div key={p.id} className="bil-row">
                      <div className={`bil-row-icon ${vencido ? 'bil-row-icon--out' : esHoy ? 'bil-row-icon--warn' : 'bil-row-icon--tx'}`}>
                        <ArrowUpRight size={17} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div className="bil-row-title">
                          <span>{p.proveedor}</span>
                          {vencido && <span className="badge badge-danger">Vencido</span>}
                          {esHoy && <span className="badge badge-warning">Vence hoy</span>}
                          {p.rangoBSPCorto && <span className="badge badge-info mono">Bloque {p.rangoBSPCorto}</span>}
                        </div>
                        <div className="bil-row-meta">
                          <span>{p.concepto}</span>
                          {p.cliente && <span>· {p.cliente}</span>}
                        </div>
                      </div>
                      <div className="bil-row-right">
                        <div className="bil-row-amount" style={{ color: vencido ? '#dc2626' : '#ea580c' }}>
                          {formatearMonto(p.saldo, p.moneda)}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span className="bil-row-date">{p.fechaVencimiento ? formatFechaLarga(p.fechaVencimiento) : 'Sin fecha'}</span>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                            onClick={() => abrirDetalle(p.proveedor)}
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

          {/* 4. RANKING DE ACREEDORES (PROVEEDORES) */}
          <section className="bil-feed">
            <div className="bil-feed-header">
              <h3 className="bil-feed-title">
                <Trophy size={17} color="var(--jure-orange)" />
                Ranking de Proveedores por Pagar
                <span className="badge badge-neutral mono">{rankingAcreedores.length}</span>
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
                    placeholder="Buscar proveedor..."
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {rankingAcreedores.length === 0 ? (
              <div className="bil-empty">
                No hay proveedores con saldo pendiente para los filtros aplicados.
              </div>
            ) : (
              <div className="jf-table-wrap">
                <table className="jf-table">
                  <thead>
                    <tr>
                      <th style={{ width: '50px' }}>#</th>
                      <th>Proveedor</th>
                      <th style={{ textAlign: 'center' }}>Obligaciones</th>
                      <th>Próximo vencimiento</th>
                      <th style={{ textAlign: 'right' }}>Pagado</th>
                      <th style={{ textAlign: 'right' }}>Saldo por pagar</th>
                      <th style={{ textAlign: 'right' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rankingAcreedores.map((row, idx) => (
                      <tr key={row.proveedor}>
                        <td className="mono" style={{ fontWeight: 800, color: idx < 3 ? 'var(--jure-orange)' : 'var(--text-muted)' }}>
                          #{idx + 1}
                        </td>
                        <td>
                          <strong style={{ color: 'var(--jure-navy)' }}>{row.proveedor}</strong>
                          {row.vencidas > 0 && (
                            <span className="badge badge-danger" style={{ marginLeft: '6px' }}>
                              {row.vencidas} vencida(s)
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>{row.cantidadObligaciones}</td>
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
                          {formatearMonto(row.pagado, row.moneda)}
                        </td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 800, color: '#ea580c' }}>
                          {formatearMonto(row.saldo, row.moneda)}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => abrirDetalle(row.proveedor)}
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
        /* VISTA DETALLE POR PROVEEDOR */
        <div className="card">
          <div className="card-header">
            <div className="card-title-group">
              <button className="btn btn-secondary btn-sm" onClick={() => setVista('general')}>
                <ArrowLeft size={14} /> General
              </button>
              <div>
                <h3 className="card-title">Cuenta Corriente · {proveedorActivo || 'Seleccionar proveedor'}</h3>
                <p className="card-subtitle">Obligaciones de pago, pagos realizados y saldos pendientes</p>
              </div>
            </div>

            <select
              className="select-field"
              value={proveedorActivo}
              onChange={(e) => setSeleccionado(e.target.value)}
              style={{ minWidth: '220px', maxWidth: '300px' }}
            >
              {general.porProveedor.map((p) => (
                <option key={p.proveedor} value={p.proveedor}>
                  {p.proveedor}
                </option>
              ))}
            </select>
          </div>

          <div className="metrics-strip" style={{ marginBottom: '18px' }}>
            <div className="metric-card">
              <div className="metric-label">Total Comprometido</div>
              <div className="metric-value">{formatearMonto(detalle.totales.importe, 'USD')}</div>
            </div>
            <div className="metric-card">
              <div className="metric-label">Pagado</div>
              <div className="metric-value" style={{ color: 'var(--success)' }}>
                {formatearMonto(detalle.totales.pagado, 'USD')}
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
              <div className="metric-label">Obligaciones Vencidas</div>
              <div className="metric-value">{detalle.vencidas}</div>
            </div>
          </div>

          <div className="jf-table-wrap">
            <table className="jf-table">
              <thead>
                <tr>
                  <th>Concepto / Servicio</th>
                  <th>Cliente / Viaje</th>
                  <th>Vencimiento</th>
                  <th>Estado</th>
                  <th style={{ textAlign: 'right' }}>Comprometido</th>
                  <th style={{ textAlign: 'right' }}>Pagado</th>
                  <th style={{ textAlign: 'right' }}>Saldo</th>
                </tr>
              </thead>
              <tbody>
                {detalle.movimientos.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '20px' }}>
                      Sin obligaciones registradas para este proveedor.
                    </td>
                  </tr>
                ) : (
                  detalle.movimientos.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <strong>{m.concepto}</strong>
                        {m.rangoBSPCorto && (
                          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                            Bloque {m.rangoBSPCorto}
                          </div>
                        )}
                      </td>
                      <td>
                        <div>{m.cliente || '—'}</div>
                        {m.ventaId && (
                          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>{m.ventaId}</div>
                        )}
                      </td>
                      <td>{m.fechaVencimiento ? formatFechaLarga(m.fechaVencimiento) : 'Sin fecha'}</td>
                      <td>
                        <span
                          className={`badge ${
                            m.estado === 'Pagado'
                              ? 'badge-success'
                              : m.fechaVencimiento && m.fechaVencimiento < hoy && m.saldo > 0
                                ? 'badge-danger'
                                : 'badge-warning'
                          }`}
                        >
                          {m.estado}
                        </span>
                      </td>
                      <td className="mono" style={{ textAlign: 'right' }}>
                        {formatearMonto(m.importe, m.moneda)}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', color: 'var(--success)' }}>
                        {formatearMonto(m.pagado, m.moneda)}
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
        </div>
      )}
    </div>
  );
}
