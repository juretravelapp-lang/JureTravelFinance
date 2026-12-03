// CalendarioPagosView.jsx - Módulo 7: Calendario de Pagos a TTOOs
// Agrupa las obligaciones de pago (automáticas desde cotizaciones + manuales),
// las muestra en grilla mensual + agenda del día y permite registrar pagos parciales.

import React, { useMemo, useState } from 'react';
import {
  Wallet,
  Search,
  Info,
  CalendarClock,
  CheckCircle2,
  Trash2,
  CreditCard,
  Building2,
  ArrowDownCircle,
  Users,
  AlertTriangle,
  ArrowRight
} from 'lucide-react';
import CalendarioMensual from '../Calendario/CalendarioMensual';
import FlujoCajaBSP from './FlujoCajaBSP';
import ConfirmDialog from '../Common/ConfirmDialog';
import RegistrarPagoLiquidacionModal from '../Common/RegistrarPagoLiquidacionModal';
import { ventaTotalCotizacion, cobrosPorMes } from '../../services/cobroService';
import {
  construirAgendaPagos,
  liquidacionesPorProveedorYFecha,
  formatearMonto,
  formatFechaLarga,
  etiquetaEstado,
  nivelTemporal,
  hoyISO,
  mesDeISO,
  nuevoId,
  totalesPorMoneda,
  claveLiquidacion,
  generarCSVFlujoCaja,
  cajaPorProveedor,
  cargarReprogramacionesPagos,
  guardarReprogramacionesPagos
} from '../../services/calendarioService';

const MEDIOS_PAGO = ['Transferencia', 'Efectivo', 'Tarjeta', 'Cheque', 'Otro'];
/* -------------------------------------------------------------------------- */
/* Modal: registrar pago (parcial) sobre una obligación                       */
/* -------------------------------------------------------------------------- */
function RegistrarPagoModal({ pago, onClose, onRegistrarPago }) {
  const [monto, setMonto] = useState(String(Math.max(pago.saldo, 0).toFixed(2)));
  const [fecha, setFecha] = useState(hoyISO());
  const [medio, setMedio] = useState('Transferencia');
  const [nota, setNota] = useState('');

  const montoNum = Number(monto) || 0;
  const saldoResultante = Math.max(pago.saldo - montoNum, 0);
  const puedeGuardar = montoNum > 0;

  const guardar = () => {
    if (!puedeGuardar) return;
    onRegistrarPago({
      id: nuevoId('PAGO'),
      clave: pago.clave,
      cotizacionId: pago.cotizacionId || '',
      proveedor: pago.proveedor || '',
      concepto: pago.concepto,
      cliente: pago.cliente,
      monto: montoNum,
      fecha,
      medio,
      nota,
      moneda: pago.moneda
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-content"
        style={{ maxWidth: '600px' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="card-title-group">
            <div className="card-icon">
              <CreditCard size={18} />
            </div>
            <div>
              <h3 className="card-title">Registrar pago</h3>
              <p className="card-subtitle">{pago.proveedor || 'Proveedor'} · {pago.concepto}</p>
            </div>
          </div>
          <button className="modal-close-btn" onClick={onClose} title="Cerrar">
            ×
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="panel-inset" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
            <div>
              <div className="metric-label" style={{ marginBottom: '4px' }}>Total</div>
              <strong className="mono">{formatearMonto(pago.montoTotal, pago.moneda)}</strong>
            </div>
            <div>
              <div className="metric-label" style={{ marginBottom: '4px' }}>Pagado</div>
              <strong className="mono" style={{ color: 'var(--success)' }}>
                {formatearMonto(pago.pagado, pago.moneda)}
              </strong>
            </div>
            <div>
              <div className="metric-label" style={{ marginBottom: '4px' }}>Saldo</div>
              <strong className="mono" style={{ color: pago.saldo > 0 ? 'var(--danger)' : 'var(--success)' }}>
                {formatearMonto(Math.max(pago.saldo, 0), pago.moneda)}
              </strong>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label className="form-label">Monto del pago</label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="input-field mono"
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
              />
            </div>
            <div>
              <label className="form-label">Fecha</label>
              <input
                type="date"
                className="input-field"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label className="form-label">Medio</label>
              <select className="select-field" value={medio} onChange={(e) => setMedio(e.target.value)}>
                {MEDIOS_PAGO.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-label">Nota (opcional)</label>
              <input
                className="input-field"
                placeholder="N° de comprobante, observaciones…"
                value={nota}
                onChange={(e) => setNota(e.target.value)}
              />
            </div>
          </div>

          <div className="row-soft" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Saldo después de este pago
            </span>
            <strong className="mono" style={{ color: saldoResultante > 0 ? 'var(--warning)' : 'var(--success)' }}>
              {formatearMonto(saldoResultante, pago.moneda)}
            </strong>
          </div>

          {pago.registros?.length > 0 && (
            <div>
              <div className="section-heading" style={{ fontSize: '0.82rem', marginBottom: '8px' }}>
                <CheckCircle2 size={14} /> Pagos registrados
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {pago.registros.map((r) => (
                  <div
                    key={r.id}
                    className="row-soft"
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px' }}
                  >
                    <div style={{ fontSize: '0.82rem' }}>
                      <strong className="mono">{formatearMonto(r.monto, pago.moneda)}</strong>
                      <span style={{ color: 'var(--text-muted)' }}>
                        {' '}· {formatFechaLarga(r.fecha)} · {r.medio || '—'}
                        {r.nota ? ` · ${r.nota}` : ''}
                      </span>
                    </div>
                    <button
                      className="btn btn-danger btn-sm btn-icon-only"
                      onClick={() => setPagoAEliminar({ tipo: 'registrado', id: r.id })}
                      title="Eliminar este pago"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" onClick={guardar} disabled={!puedeGuardar}>
            <CheckCircle2 size={16} />
            <span>Registrar pago</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* El modal de pago consolidado vive en Common/RegistrarPagoLiquidacionModal.jsx
   y se comparte con la Ficha del Viaje para que el reparto FIFO sea idéntico. */

/* -------------------------------------------------------------------------- */
/* Vista principal                                                            */
/* -------------------------------------------------------------------------- */
export default function CalendarioPagosView({
  cotizaciones = [],
  configMensual = [],
  pagosClientes = [],
  pagosTTOO = [],
  pagosTTOOManuales = [],
  onRegistrarPago,
  onRegistrarPagosLote,
  onEliminarPago,
  onEliminarPagoManual,
  onAbrirFicha
}) {
  const hoy = hoyISO();
  const [mes, setMes] = useState(mesDeISO(hoy));
  const [diaSeleccionado, setDiaSeleccionado] = useState(hoy);
  const [filtroProveedor, setFiltroProveedor] = useState('todos');
  const [filtroEstado, setFiltroEstado] = useState('todos');
  const [busqueda, setBusqueda] = useState('');
  const [pagoActivo, setPagoActivo] = useState(null);
  const [pagoAEliminar, setPagoAEliminar] = useState(null);
  const [pagoDetalle, setPagoDetalle] = useState(null);
  const [vistaActual, setVistaActual] = useState('liquidaciones'); // 'liquidaciones' (BSP) | 'calendario' | 'obligaciones'
  const [liquidacionActiva, setLiquidacionActiva] = useState(null);
  const [verTodosLosMeses, setVerTodosLosMeses] = useState(false);
  const [moneda, setMoneda] = useState('todas');
  const [reprogramaciones, setReprogramaciones] = useState(() => cargarReprogramacionesPagos());
  const [reprogramandoClave, setReprogramandoClave] = useState(null);
  const [fechaReprogramacion, setFechaReprogramacion] = useState(hoy);

  const agenda = useMemo(
    () => construirAgendaPagos({ cotizaciones, configMensual, pagosTTOOManuales, pagosTTOO, reprogramaciones }),
    [cotizaciones, configMensual, pagosTTOOManuales, pagosTTOO, reprogramaciones]
  );

  const trasladarPagoAFecha = (pago, nuevaFecha, motivo = 'Trasladado por atraso o feriado') => {
    if (!pago?.clave || !nuevaFecha) return;
    const next = {
      ...reprogramaciones,
      [pago.clave]: {
        fechaNueva: nuevaFecha,
        fechaOriginal: pago.fechaVencimientoOriginal || pago.fechaVencimiento || '',
        motivo,
        actualizadaEn: hoy
      }
    };
    setReprogramaciones(next);
    guardarReprogramacionesPagos(next);
    setReprogramandoClave(null);
    setVerTodosLosMeses(false);
    setMes(mesDeISO(nuevaFecha));
    setDiaSeleccionado(nuevaFecha);
  };

  const pagosVencidosSinPagar = useMemo(() => {
    return agenda
      .filter((p) => {
        if (p.estado === 'Pagado' || (Number(p.saldo) || 0) <= 0.005) return false;
        if (!p.fechaVencimiento || p.fechaVencimiento >= hoy) return false;
        if (filtroProveedor !== 'todos' && p.proveedor !== filtroProveedor) return false;
        if (moneda !== 'todas' && (p.moneda || 'USD') !== moneda) return false;
        return true;
      })
      .sort((a, b) => a.fechaVencimiento.localeCompare(b.fechaVencimiento));
  }, [agenda, hoy, filtroProveedor, moneda]);

  const trasladarTodosVencidosAHoy = () => {
    if (pagosVencidosSinPagar.length === 0) return;
    const next = { ...reprogramaciones };
    pagosVencidosSinPagar.forEach((p) => {
      next[p.clave] = {
        fechaNueva: hoy,
        fechaOriginal: p.fechaVencimientoOriginal || p.fechaVencimiento || '',
        motivo: 'Trasladado a hoy en lote por atraso/feriado',
        actualizadaEn: hoy
      };
    });
    setReprogramaciones(next);
    guardarReprogramacionesPagos(next);
    setReprogramandoClave(null);
    setVerTodosLosMeses(false);
    setMes(mesDeISO(hoy));
    setDiaSeleccionado(hoy);
  };

  const cambiarMes = (nuevoMes) => {
    setVerTodosLosMeses(false);
    setMes(nuevoMes);
    setDiaSeleccionado((prev) => (mesDeISO(prev) === nuevoMes ? prev : `${nuevoMes}-01`));
  };

  const monedasDisponibles = useMemo(() => {
    const set = new Set();
    agenda.forEach((p) => set.add(p.moneda || 'USD'));
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [agenda]);

  // Obligaciones del período y filtros activos (mes, proveedor y moneda).
  // Es la base del reporte de flujo de caja y de las métricas.
  const pagosPeriodo = useMemo(() => {
    return agenda.filter((p) => {
      if (
        !verTodosLosMeses &&
        p.fechaVencimiento &&
        mesDeISO(p.fechaVencimiento) !== mes
      ) {
        return false;
      }
      if (filtroProveedor !== 'todos' && p.proveedor !== filtroProveedor) return false;
      if (moneda !== 'todas' && (p.moneda || 'USD') !== moneda) return false;
      return true;
    });
  }, [agenda, mes, verTodosLosMeses, filtroProveedor, moneda]);

  const totalesPeriodo = useMemo(
    () => totalesPorMoneda(pagosPeriodo, hoy),
    [pagosPeriodo, hoy]
  );

  const liquidaciones = useMemo(
    () => liquidacionesPorProveedorYFecha(agenda, configMensual),
    [agenda, configMensual]
  );

  const liquidacionesFiltradas = useMemo(() => {
    return liquidaciones.filter((l) => {
      if (!verTodosLosMeses && l.fechaVencimiento && mesDeISO(l.fechaVencimiento) !== mes) {
        return false;
      }
      if (filtroProveedor !== 'todos' && l.proveedor !== filtroProveedor) return false;
      if (moneda !== 'todas' && l.moneda !== moneda) return false;
      return true;
    });
  }, [liquidaciones, filtroProveedor, verTodosLosMeses, mes, moneda]);

  const abrirPagoBloque = (pago) => {
    const clave = claveLiquidacion(pago);
    const liquidacion = liquidaciones.find((l) => l.clave === clave);
    if (liquidacion) setLiquidacionActiva(liquidacion);
  };

  const exportarCSV = () => {
    const csv = generarCSVFlujoCaja(pagosPeriodo);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = `flujo-caja-bsp-${verTodosLosMeses ? 'todos-los-meses' : mes}.csv`;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    URL.revokeObjectURL(url);
  };

  const proveedores = useMemo(() => {
    const set = new Set();
    agenda.forEach((p) => p.proveedor && set.add(p.proveedor));
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [agenda]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return agenda.filter((p) => {
      if (filtroProveedor !== 'todos' && p.proveedor !== filtroProveedor) return false;
      if (filtroEstado === 'vencido') {
        if (p.estado === 'Pagado' || !p.fechaVencimiento || p.fechaVencimiento >= hoy) return false;
      } else if (filtroEstado === 'pendiente' && p.estado !== 'Pendiente') {
        return false;
      } else if (filtroEstado === 'parcial' && p.estado !== 'Parcial') {
        return false;
      } else if (filtroEstado === 'pagado' && p.estado !== 'Pagado') {
        return false;
      }
      if (q) {
        const texto = `${p.cliente} ${p.concepto} ${p.proveedor} ${p.cotizacionId}`.toLowerCase();
        if (!texto.includes(q)) return false;
      }
      return true;
    });
  }, [agenda, filtroProveedor, filtroEstado, busqueda, hoy]);

  // El calendario muestra una sola moneda por vez para no mezclar importes.
  // Si el reporte está en "todas", se usa la primera moneda disponible.
  const monedaCalendario =
    moneda === 'todas' ? monedasDisponibles[0] || 'USD' : moneda;

  const eventos = useMemo(
    () =>
      pagosPeriodo
        .filter(
          (p) => p.fechaVencimiento && (p.moneda || 'USD') === monedaCalendario
        )
        .map((p) => ({
          fecha: p.fechaVencimiento,
          monto: Math.max(p.saldo, 0),
          moneda: p.moneda,
          nivel: nivelTemporal(p, hoy)
        })),
    [pagosPeriodo, monedaCalendario, hoy]
  );

  const diasConPagosDelMes = useMemo(() => {
    const mapa = new Map();
    pagosPeriodo
      .filter((p) => p.fechaVencimiento && (p.moneda || 'USD') === monedaCalendario)
      .forEach((p) => {
        const prev = mapa.get(p.fechaVencimiento) || { fecha: p.fechaVencimiento, saldo: 0, total: 0, cantidad: 0 };
        prev.saldo += Math.max(p.saldo, 0);
        prev.total += Number(p.montoTotal) || 0;
        prev.cantidad += 1;
        mapa.set(p.fechaVencimiento, prev);
      });
    return [...mapa.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
  }, [pagosPeriodo, monedaCalendario]);

  const diaEfectivo = useMemo(() => {
    const tieneEnSeleccionado = pagosPeriodo.some(
      (p) => p.fechaVencimiento === diaSeleccionado && (p.moneda || 'USD') === monedaCalendario
    );
    if (tieneEnSeleccionado) return diaSeleccionado;
    return diasConPagosDelMes[0]?.fecha || diaSeleccionado;
  }, [pagosPeriodo, diaSeleccionado, monedaCalendario, diasConPagosDelMes]);

  const pagosDelDia = useMemo(() => {
    return agenda
      .filter((p) => {
        if (p.fechaVencimiento !== diaSeleccionado) return false;
        if (filtroProveedor !== 'todos' && p.proveedor !== filtroProveedor) return false;
        if (moneda !== 'todas' && (p.moneda || 'USD') !== moneda) return false;
        return true;
      })
      .sort((a, b) => (a.proveedor || '').localeCompare(b.proveedor || ''));
  }, [agenda, diaSeleccionado, filtroProveedor, moneda]);

  const totalesDiaPorMoneda = useMemo(() => {
    const map = {};
    pagosDelDia.forEach((p) => {
      if (p.estado === 'Pagado' || (Number(p.saldo) || 0) <= 0.005) return;
      const m = p.moneda || 'USD';
      map[m] = (map[m] || 0) + Math.max(Number(p.saldo) || 0, 0);
    });
    return map;
  }, [pagosDelDia]);

  const sinFecha = pagosPeriodo.filter((p) => !p.fechaVencimiento);

  const cajasProveedores = useMemo(
    () => cajaPorProveedor(pagosPeriodo),
    [pagosPeriodo]
  );

  const clientesConSaldoCobro = useMemo(() => {
    const ventas = new Map();
    (cotizaciones || []).forEach((q) => {
      const total = ventaTotalCotizacion(q);
      const cli = q.cliente || 'Sin cliente';
      ventas.set(cli, (ventas.get(cli) || 0) + (Number(total) || 0));
    });
    const cobrado = new Map();
    (pagosClientes || []).forEach((p) => {
      const cli = p.cliente || 'Sin cliente';
      cobrado.set(cli, (cobrado.get(cli) || 0) + (Number(p.monto) || 0));
    });
    const set = new Set();
    ventas.forEach((v, cli) => {
      const c = cobrado.get(cli) || 0;
      if (v - c > 0.005) set.add(cli);
    });
    return set;
  }, [cotizaciones, pagosClientes]);

  const alertasRiesgo = useMemo(() => {
    const hoy = hoyISO();
    return (pagosPeriodo || []).filter(
      (p) =>
        p.estado !== 'Pagado' &&
        p.fechaVencimiento &&
        p.fechaVencimiento < hoy &&
        clientesConSaldoCobro.has(p.cliente)
    );
  }, [pagosPeriodo, clientesConSaldoCobro]);

  // Rentabilidad por paquete (cotización): ingreso (venta) - costos (pagos a proveedores)
  const rentabilidadPorPaquete = useMemo(() => {
    const costosPorCotizacion = new Map();
    (agenda || []).forEach((p) => {
      if (!p.cotizacionId) return;
      const prev = costosPorCotizacion.get(p.cotizacionId) || 0;
      costosPorCotizacion.set(p.cotizacionId, prev + (Number(p.montoTotal) || 0));
    });
    return (cotizaciones || [])
      .map((q) => {
        const ingreso = ventaTotalCotizacion(q);
        const costos = costosPorCotizacion.get(q.id) || 0;
        const ganancia = ingreso - costos;
        const margen = ingreso > 0 ? (ganancia / ingreso) * 100 : 0;
        return {
          id: q.id,
          cliente: q.cliente || 'Sin cliente',
          destino: q.destino || 'Viaje',
          fechaViajeInicio: q.fechaViajeInicio || '',
          moneda: q.moneda || 'USD',
          ingreso,
          costos,
          ganancia,
          margen
        };
      })
      .filter((r) => r.ingreso > 0 || r.costos > 0)
      .sort((a, b) => b.ganancia - a.ganancia);
  }, [cotizaciones, agenda]);

  // Flujo de caja neto por mes: cobros esperados - pagos esperados
  const flujoNetoPorMes = useMemo(() => {
    const mapa = new Map();
    const asegurar = (mes) => {
      if (!mapa.has(mes)) mapa.set(mes, { mes, cobros: 0, pagos: 0 });
    };
    (cobrosPorMes(
      (cotizaciones || []).map((q) => ({
        fechaReferencia: q.fechaViajeInicio || q.fechaCotizacion || '',
        montoTotal: ventaTotalCotizacion(q),
        moneda: q.moneda || 'USD'
      }))
    ) || []).forEach((g) => {
      asegurar(g.mes);
      mapa.get(g.mes).cobros += Number(g.total) || 0;
    });
    (agenda || []).forEach((p) => {
      const mes = (p.fechaVencimiento || '').slice(0, 7) || 'sin-fecha';
      asegurar(mes);
      mapa.get(mes).pagos += Number(p.montoTotal) || 0;
    });
    return [...mapa.values()]
      .map((r) => ({ ...r, neto: r.cobros - r.pagos }))
      .sort((a, b) => String(a.mes).localeCompare(String(b.mes)));
  }, [cotizaciones, agenda]);

  return (
    <div>
      {/* Encabezado del módulo */}
      <div className="view-header" style={{ marginBottom: '18px' }}>
        <div className="section-heading">
          <Wallet size={16} />
          <span>Módulo Financiero · Pagos a Proveedores (BSP)</span>
        </div>
      </div>

      <div className="toolbar" style={{ marginBottom: '18px', gap: '8px', flexWrap: 'wrap' }}>
        {[
          { id: 'liquidaciones', label: 'Liquidaciones (BSP)' },
          { id: 'cajas', label: 'Caja por proveedor' },
          { id: 'rentabilidad', label: 'Rentabilidad' },
          { id: 'flujo', label: 'Flujo neto' },
          { id: 'calendario', label: 'Calendario' },
          { id: 'obligaciones', label: 'Obligaciones' }
        ].map((tab) => (
          <button
            key={tab.id}
            className={vistaActual === tab.id ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
            onClick={() => setVistaActual(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {alertasRiesgo.length > 0 && (
        <div className="row-soft is-alert" style={{ marginBottom: '16px', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <Info size={16} style={{ color: 'var(--danger)' }} />
          <span style={{ fontSize: '0.84rem' }}>
            <strong>Riesgo:</strong> {alertasRiesgo.length} obligación(es) vencida(s) a proveedores cuyos clientes aún tienen saldo por cobrar.
          </span>
        </div>
      )}

      {/* Métricas del período: siempre separadas por moneda */}
      <div className="metrics-strip">
        {totalesPeriodo.length === 0 ? (
          <div className="metric-card">
            <div className="metric-label">
              A pagar en el período <CalendarClock size={15} />
            </div>
            <div className="metric-value">
              {formatearMonto(0, moneda === 'todas' ? 'USD' : moneda)}
            </div>
            <div className="metric-sub">Sin vencimientos para los filtros elegidos</div>
          </div>
        ) : (
          totalesPeriodo.map((t) => (
            <div
              key={t.moneda}
              className={
                t.saldoVencido > 0
                  ? 'metric-card highlight-warning'
                  : 'metric-card'
              }
            >
              <div className="metric-label">
                A pagar · {t.moneda} <CalendarClock size={15} />
              </div>
              <div className="metric-value">
                {formatearMonto(t.montoTotal, t.moneda)}
              </div>
              <div className="metric-sub">
                {t.cantidad} ticket(s) · {t.totalPax} PAX · saldo{' '}
                {formatearMonto(t.saldo, t.moneda)}
              </div>
            </div>
          ))
        )}

        {moneda !== 'todas' && totalesPeriodo[0] && (
          <>
            <div className="metric-card highlight-warning">
              <div className="metric-label">
                Vencido <ArrowDownCircle size={15} />
              </div>
              <div className="metric-value" style={{ color: 'var(--danger)' }}>
                {formatearMonto(totalesPeriodo[0].saldoVencido, moneda)}
              </div>
              <div className="metric-sub">
                {totalesPeriodo[0].vencidos} obligación(es) vencidas
              </div>
            </div>
            <div className="metric-card highlight-profit">
              <div className="metric-label">
                Pagado <CheckCircle2 size={15} />
              </div>
              <div className="metric-value" style={{ color: 'var(--success)' }}>
                {formatearMonto(totalesPeriodo[0].pagado, moneda)}
              </div>
              <div className="metric-sub">Pagos registrados en el período</div>
            </div>
          </>
        )}

        <div className="metric-card">
          <div className="metric-label">
            Tickets / PAX <Users size={15} />
          </div>
          <div className="metric-value">{pagosPeriodo.length}</div>
          <div className="metric-sub">
            {pagosPeriodo.reduce((acc, p) => acc + (Number(p.pax) || 1), 0)}{' '}
            pasajeros · {liquidacionesFiltradas.length} bloque(s)
          </div>
        </div>
      </div>


      {pagosVencidosSinPagar.length > 0 && (
        <div
          style={{
            marginBottom: '18px',
            padding: '12px 14px',
            borderRadius: '10px',
            border: '1px solid rgba(220, 38, 38, 0.28)',
            background: 'rgba(254, 242, 242, 0.7)'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertTriangle size={18} color="#dc2626" />
              <div>
                <strong style={{ color: '#991b1b' }}>
                  Pagos a proveedores vencidos sin pagar ({pagosVencidosSinPagar.length})
                </strong>
                <div style={{ fontSize: '0.8rem', color: '#7f1d1d' }}>
                  Obligaciones cuya fecha de pago ya pasó (feriado, fin de semana o atraso). Arrastralas al día de hoy para no perderlas.
                </div>
              </div>
            </div>
            <button className="btn btn-primary btn-sm" onClick={trasladarTodosVencidosAHoy}>
              <ArrowRight size={14} /> Trasladar todos a hoy
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {pagosVencidosSinPagar.map((p) => (
              <div
                key={p.clave}
                style={{
                  background: '#ffffff',
                  border: '1px solid rgba(220, 38, 38, 0.18)',
                  borderRadius: '8px',
                  padding: '8px 12px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px',
                  flexWrap: 'wrap'
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <strong>{p.proveedor || 'Sin proveedor'}</strong>
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      {p.concepto} · {p.cotizacionId ? (
                        <button className="jf-link" onClick={() => onAbrirFicha?.(p.cotizacionId, 'pagos')}>
                          {p.cliente}
                        </button>
                      ) : p.cliente}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#b91c1c', marginTop: '2px' }}>
                    Vencía el {p.fechaVencimiento.split('-').reverse().join('/')}
                    {p.fechaVencimientoOriginal && p.fechaVencimientoOriginal !== p.fechaVencimiento && (
                      <span style={{ color: 'var(--text-muted)', marginLeft: '6px' }}>
                        (original {p.fechaVencimientoOriginal.split('-').reverse().join('/')})
                      </span>
                    )}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <strong className="mono" style={{ color: '#991b1b' }}>{formatearMonto(p.saldo, p.moneda)}</strong>
                  <button className="btn btn-primary btn-sm" onClick={() => setPagoActivo(p)}>
                    Pagar
                  </button>
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => trasladarPagoAFecha(p, hoy, 'Trasladado a hoy por vencimiento')}
                  >
                    <ArrowRight size={13} /> Trasladar a hoy
                  </button>
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      const key = `venc-${p.clave}`;
                      setReprogramandoClave(reprogramandoClave === key ? null : key);
                      setFechaReprogramacion(hoy);
                    }}
                  >
                    Otra fecha
                  </button>
                </div>
                {reprogramandoClave === `venc-${p.clave}` && (
                  <div style={{ width: '100%', display: 'flex', gap: '6px', alignItems: 'center', marginTop: '4px' }}>
                    <input
                      type="date"
                      className="input-field"
                      style={{ width: 'auto', padding: '4px 8px', fontSize: '0.82rem' }}
                      value={fechaReprogramacion}
                      onChange={(e) => setFechaReprogramacion(e.target.value)}
                    />
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => trasladarPagoAFecha(p, fechaReprogramacion, 'Reprogramado desde vencimientos')}
                    >
                      Mover a fecha
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {(vistaActual === 'liquidaciones' || vistaActual === 'calendario') && (
        <div className="cal-layout" style={{ marginBottom: '18px' }}>
          <div className="card">
            <CalendarioMensual
              mes={mes}
              onCambiarMes={cambiarMes}
              eventos={eventos}
              diaSeleccionado={diaSeleccionado || diaEfectivo}
              onSeleccionarDia={setDiaSeleccionado}
              moneda={monedaCalendario}
            />
          </div>
          <div className="card">
            <div className="card-header">
              <div className="card-title-group">
                <div className="card-icon"><CalendarClock size={18} /></div>
                <div>
                  <h3 className="card-title">Pagos del día</h3>
                  <p className="card-subtitle">
                    {diaSeleccionado ? formatFechaLarga(diaSeleccionado) : 'Selecciona un día'}
                    {pagosDelDia.length > 0 && ` · ${pagosDelDia.length} ${pagosDelDia.length === 1 ? 'obligación' : 'obligaciones'}`}
                  </p>
                </div>
              </div>
              {Object.keys(totalesDiaPorMoneda).length > 0 && (
                <span className="pill-badge" style={{ background: 'rgba(13, 148, 136, 0.12)', color: '#0f766e' }}>
                  A pagar: {Object.entries(totalesDiaPorMoneda).map(([m, tot]) => formatearMonto(tot, m)).join(' + ')}
                </span>
              )}
            </div>
            {pagosDelDia.length === 0 ? (
              <div className="empty-state" style={{ padding: '18px 12px' }}>
                <p>Sin pagos a proveedores programados para este día.</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {pagosDelDia.map((p) => {
                  const pagado = p.estado === 'Pagado' || (Number(p.saldo) || 0) <= 0.005;
                  return (
                    <div key={p.clave} className="row-soft">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <strong>{p.proveedor || 'Sin proveedor'}</strong>
                          {pagado ? (
                            <span className="pill-badge" style={{ background: 'rgba(16, 185, 129, 0.14)', color: '#047857', fontSize: '0.72rem' }}>Pagado</span>
                          ) : p.fechaVencimiento && p.fechaVencimiento < hoy ? (
                            <span className="pill-badge" style={{ background: 'rgba(220, 38, 38, 0.12)', color: '#b91c1c', fontSize: '0.72rem' }}>Vencido</span>
                          ) : p.reprogramado ? (
                            <span className="pill-badge" style={{ background: 'rgba(245, 158, 11, 0.14)', color: '#b45309', fontSize: '0.72rem' }}>Trasladado</span>
                          ) : (
                            <span className="pill-badge" style={{ background: 'rgba(37, 99, 235, 0.12)', color: '#1d4ed8', fontSize: '0.72rem' }}>Pendiente</span>
                          )}
                        </div>
                        <strong className="mono">{formatearMonto(pagado ? p.montoTotal : p.saldo, p.moneda)}</strong>
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                        {p.concepto} · {p.cotizacionId ? (
                          <button className="jf-link" onClick={() => onAbrirFicha?.(p.cotizacionId, 'pagos')}>
                            {p.cliente}
                          </button>
                        ) : p.cliente}
                        {p.fechaVencimientoOriginal && p.fechaVencimientoOriginal !== p.fechaVencimiento && (
                          <span style={{ marginLeft: '6px', color: '#b45309' }}>
                            (orig. {p.fechaVencimientoOriginal.split('-').reverse().join('/')})
                          </span>
                        )}
                      </div>
                      {!pagado && (
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px', alignItems: 'center' }}>
                          <button className="btn btn-primary btn-sm" onClick={() => setPagoActivo(p)}>
                            Pagar
                          </button>
                          {p.fechaVencimiento !== hoy && (
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => trasladarPagoAFecha(p, hoy, 'Trasladado al día actual')}
                              title="Mover esta obligación impaga al día de hoy"
                            >
                              <ArrowRight size={13} /> Trasladar a hoy
                            </button>
                          )}
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setReprogramandoClave(reprogramandoClave === p.clave ? null : p.clave);
                              setFechaReprogramacion(hoy);
                            }}
                          >
                            Mover fecha
                          </button>
                        </div>
                      )}
                      {reprogramandoClave === p.clave && (
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginTop: '8px', flexWrap: 'wrap' }}>
                          <input
                            type="date"
                            className="input-field"
                            style={{ width: 'auto', padding: '4px 8px', fontSize: '0.82rem' }}
                            value={fechaReprogramacion}
                            onChange={(e) => setFechaReprogramacion(e.target.value)}
                          />
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => trasladarPagoAFecha(p, fechaReprogramacion, 'Reprogramado desde calendario')}
                          >
                            Confirmar
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
      {(vistaActual === 'calendario' || vistaActual === 'obligaciones') && (
        <>
          {/* Listado con filtros */}
          <div className="card">
            <div className="card-header">
              <div className="card-title-group">
                <div className="card-icon">
                  <Wallet size={18} />
                </div>
                <div>
                  <h3 className="card-title">Todas las obligaciones</h3>
                  <p className="card-subtitle">
                    {filtrados.length} de {agenda.length} · incluye pagos sin fecha
                  </p>
                </div>
              </div>

              <div className="toolbar" style={{ gap: '8px' }}>
                <div style={{ position: 'relative' }}>
                  <Search
                    size={14}
                    style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
                  />
                  <input
                    className="input-field"
                    style={{ paddingLeft: '30px', minWidth: '190px' }}
                    placeholder="Buscar cliente o concepto…"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                  />
                </div>
                <select
                  className="select-field"
                  value={filtroProveedor}
                  onChange={(e) => setFiltroProveedor(e.target.value)}
                >
                  <option value="todos">Todos los proveedores</option>
                  {proveedores.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <select
                  className="select-field"
                  value={filtroEstado}
                  onChange={(e) => setFiltroEstado(e.target.value)}
                >
                  <option value="todos">Todos los estados</option>
                  <option value="pendiente">Pendiente</option>
                  <option value="parcial">Parcial</option>
                  <option value="vencido">Vencido</option>
                  <option value="pagado">Pagado</option>
                </select>
              </div>
            </div>

            {agenda.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">
                  <Wallet size={24} />
                </div>
                <h3>Sin pagos a proveedores</h3>
                <p>
                  Guardá una cotización con servicios activos o agregá un pago manual para
                  empezar a ver tus cuentas a pagar.
                </p>
              </div>
            ) : (
              <div className="jf-table-wrap">
                <table className="jf-table">
                  <caption className="sr-only">Detalle financiero</caption>
                  <thead>
                    <tr>
                      <th scope="col">Proveedor</th>
                      <th scope="col">Concepto</th>
                      <th scope="col">Cliente / Cotización</th>
                      <th scope="col">Vencimiento</th>
                      <th scope="col" style={{ textAlign: 'right' }}>Total</th>
                      <th scope="col" style={{ textAlign: 'right' }}>Pagado</th>
                      <th scope="col" style={{ textAlign: 'right' }}>Saldo</th>
                      <th scope="col">Estado</th>
                      <th scope="col" style={{ textAlign: 'right' }}>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtrados.map((p) => {
                      const etiqueta = etiquetaEstado(p, hoy);
                      const abierto = Math.max(p.saldo, 0) > 0.005;
                      return (
                        <tr key={p.clave}>
                          <td>
                            <strong>{p.proveedor || '—'}</strong>
                            {p.origen === 'manual' && (
                              <span className="badge badge-info" style={{ marginLeft: '6px' }}>manual</span>
                            )}
                          </td>
                          <td style={{ maxWidth: '240px' }}>
                            <div style={{ fontWeight: 600 }}>{p.concepto}</div>
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                              {p.seccionLabel}
                              {p.estadoVuelo ? ` · ${p.estadoVuelo}` : ''}
                            </div>
                          </td>
                          <td>
                            {p.cotizacionId ? (
                              <button className="jf-link" onClick={() => onAbrirFicha?.(p.cotizacionId, 'pagos')} title="Ver ficha del viaje">
                                {p.cliente}
                              </button>
                            ) : (
                              <div>{p.cliente}</div>
                            )}
                            {p.cotizacionId && (
                              <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                {p.cotizacionId}
                              </div>
                            )}
                          </td>
                          <td>
                            <span className={p.fechaVencimiento ? '' : 'badge badge-neutral'}>
                              {p.fechaVencimiento ? formatFechaLarga(p.fechaVencimiento) : 'Sin fecha'}
                            </span>
                            {p.fechaVencimientoOriginal && p.fechaVencimientoOriginal !== p.fechaVencimiento && (
                              <div style={{ fontSize: '0.72rem', color: '#b45309' }}>
                                orig. {p.fechaVencimientoOriginal.split('-').reverse().join('/')}
                              </div>
                            )}
                          </td>
                          <td className="mono" style={{ textAlign: 'right' }}>{formatearMonto(p.montoTotal, p.moneda)}</td>
                          <td className="mono" style={{ textAlign: 'right', color: 'var(--success)' }}>
                            {formatearMonto(p.pagado, p.moneda)}
                          </td>
                          <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                            {formatearMonto(Math.max(p.saldo, 0), p.moneda)}
                          </td>
                          <td>
                            <span className={`badge ${etiqueta.badge}`}>{etiqueta.texto}</span>
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                              {abierto && p.fechaVencimiento && p.fechaVencimiento < hoy && (
                                <button
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => trasladarPagoAFecha(p, hoy, 'Trasladado a hoy desde tabla')}
                                  title="Trasladar pago vencido a hoy"
                                >
                                  <ArrowRight size={13} /> A hoy
                                </button>
                              )}
                              <button
                                className="btn btn-outline btn-sm"
                                onClick={() => setPagoActivo(p)}
                                disabled={!abierto}
                                title={abierto ? 'Registrar pago' : 'Ya está pago'}
                              >
                                <CreditCard size={13} />
                                <span>Pagar</span>
                              </button>
                              {p.origen === 'manual' && (
                                <button
                                  className="btn btn-danger btn-sm btn-icon-only"
                                  onClick={() => setPagoAEliminar({ tipo: 'manual', id: p.manualId })}
                                  title="Eliminar pago manual"
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {sinFecha.length > 0 && (
              <div className="row-soft is-alert" style={{ marginTop: '16px', display: 'flex', gap: '10px', alignItems: 'center' }}>
                <Info size={16} style={{ color: 'var(--warning)' }} />
                <span style={{ fontSize: '0.82rem' }}>
                  Hay <strong>{sinFecha.length}</strong> obligación(es) sin fecha de vencimiento. Completá
                  el vencimiento en la oferta o, si es un aéreo, configurá los bloques BSP del
                  proveedor para el mes de emisión.
                </span>
              </div>
            )}
          </div>

        </>
      )}

      {vistaActual === 'rentabilidad' && (
        <div className="card" style={{ marginBottom: '18px' }}>
          <div className="card-header">
            <div className="card-title-group">
              <div className="card-icon">
                <Wallet size={18} />
              </div>
              <div>
                <h3 className="card-title">Rentabilidad por paquete</h3>
                <p className="card-subtitle">Ingreso (venta al cliente) − Costos (pagos a proveedores)</p>
              </div>
            </div>
          </div>

          {rentabilidadPorPaquete.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon"><Wallet size={24} /></div>
              <h3>Sin datos</h3>
              <p>Guardá cotizaciones con precio de venta y servicios activos.</p>
            </div>
          ) : (
            <div className="jf-table-wrap">
              <table className="jf-table">
                <caption className="sr-only">Detalle financiero</caption>
                <thead>
                  <tr>
                    <th scope="col">Cliente</th>
                    <th scope="col">Viaje</th>
                    <th scope="col">Inicio</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Ingreso</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Costos</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Ganancia</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Margen</th>
                  </tr>
                </thead>
                <tbody>
                  {rentabilidadPorPaquete.map((r) => (
                    <tr key={r.id}>
                      <td><strong>{r.cliente}</strong></td>
                      <td style={{ maxWidth: '200px' }}>{r.destino}</td>
                      <td>{r.fechaViajeInicio ? formatFechaLarga(r.fechaViajeInicio) : '—'}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>
                        {formatearMonto(r.ingreso, r.moneda)}
                      </td>
                      <td className="mono" style={{ textAlign: 'right' }}>
                        {formatearMonto(r.costos, r.moneda)}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: r.ganancia >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                        {formatearMonto(r.ganancia, r.moneda)}
                      </td>
                      <td className="mono" style={{ textAlign: 'right' }}>
                        {r.margen.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {vistaActual === 'flujo' && (
        <div className="card" style={{ marginBottom: '18px' }}>
          <div className="card-header">
            <div className="card-title-group">
              <div className="card-icon">
                <Wallet size={18} />
              </div>
              <div>
                <h3 className="card-title">Flujo de caja neto por mes</h3>
                <p className="card-subtitle">Cobros esperados − Pagos a proveedores</p>
              </div>
            </div>
          </div>

          {flujoNetoPorMes.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon"><Wallet size={24} /></div>
              <h3>Sin datos</h3>
              <p>Guardá cotizaciones con servicios activos.</p>
            </div>
          ) : (
            <div className="jf-table-wrap">
              <table className="jf-table">
                <caption className="sr-only">Detalle financiero</caption>
                <thead>
                  <tr>
                    <th scope="col">Mes</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Cobros</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Pagos</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Neto</th>
                  </tr>
                </thead>
                <tbody>
                  {flujoNetoPorMes.map((r) => (
                    <tr key={r.mes}>
                      <td>{r.mes === 'sin-fecha' ? 'Sin fecha' : r.mes}</td>
                      <td className="mono" style={{ textAlign: 'right', color: 'var(--success)' }}>
                        {formatearMonto(r.cobros, 'USD')}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', color: 'var(--danger)' }}>
                        {formatearMonto(r.pagos, 'USD')}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: r.neto >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                        {formatearMonto(r.neto, 'USD')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {vistaActual === 'cajas' && (
        <div className="card" style={{ marginBottom: '18px' }}>
          <div className="card-header">
            <div className="card-title-group">
              <div className="card-icon">
                <Building2 size={18} />
              </div>
              <div>
                <h3 className="card-title">Caja por proveedor</h3>
                <p className="card-subtitle">
                  Desglose de lo que debés a cada proveedor, por cliente y paquete
                </p>
              </div>
            </div>
          </div>

          {cajasProveedores.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon">
                <Building2 size={24} />
              </div>
              <h3>Sin obligaciones</h3>
              <p>Guardá cotizaciones con servicios activos para ver la caja por proveedor.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {cajasProveedores.map((caja) => (
                <details key={caja.proveedor} className="row-soft" style={{ padding: '12px' }}>
                  <summary style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.95rem' }}>{caja.proveedor}</strong>
                      <span className={`badge ${caja.estado === 'Pagado' ? 'badge-success' : caja.estado === 'Vencido' ? 'badge-danger' : 'badge-neutral'}`}>
                        {caja.estado}
                      </span>
                      <span className="badge badge-neutral">{caja.cantidad} obligación(es)</span>
                    </div>
                    <div style={{ display: 'flex', gap: '16px', textAlign: 'right' }}>
                      <div>
                        <div className="metric-label">Total</div>
                        <strong className="mono">{formatearMonto(caja.total, caja.moneda)}</strong>
                      </div>
                      <div>
                        <div className="metric-label">Pagado</div>
                        <strong className="mono" style={{ color: 'var(--success)' }}>
                          {formatearMonto(caja.pagado, caja.moneda)}
                        </strong>
                      </div>
                      <div>
                        <div className="metric-label">Saldo</div>
                        <strong className="mono" style={{ color: caja.saldo > 0 ? 'var(--danger)' : 'var(--success)' }}>
                          {formatearMonto(caja.saldo, caja.moneda)}
                        </strong>
                      </div>
                    </div>
                  </summary>

                  <div style={{ marginTop: '12px' }}>
                    <div className="jf-table-wrap">
                      <table className="jf-table">
                        <caption className="sr-only">Detalle financiero</caption>
                        <thead>
                          <tr>
                            <th scope="col">Cliente</th>
                            <th scope="col">Concepto</th>
                            <th scope="col">Vencimiento</th>
                            <th scope="col" style={{ textAlign: 'right' }}>Total</th>
                            <th scope="col" style={{ textAlign: 'right' }}>Saldo</th>
                            <th scope="col">Estado</th>
                          </tr>
                        </thead>
                        <tbody>
                          {caja.items.map((it) => (
                            <tr key={it.clave}>
                              <td>
                                <strong>{it.cliente}</strong>
                                {it.cotizacionId && (
                                  <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                    {it.cotizacionId}
                                  </div>
                                )}
                                {Array.isArray(it.pasajeros) && it.pasajeros.length > 0 && (
                                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                    {it.pasajeros.join(', ')}
                                  </div>
                                )}
                              </td>
                              <td style={{ maxWidth: '220px' }}>{it.concepto}</td>
                              <td>
                                {it.fechaVencimiento ? (
                                  <span>{formatFechaLarga(it.fechaVencimiento)}</span>
                                ) : (
                                  <span className="badge badge-neutral">Sin fecha</span>
                                )}
                                {it.origenVencimiento && (
                                  <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                                    {it.origenVencimiento}
                                  </div>
                                )}
                              </td>
                              <td className="mono" style={{ textAlign: 'right' }}>
                                {formatearMonto(it.montoTotal, it.moneda)}
                              </td>
                              <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                                {formatearMonto(it.saldo, it.moneda)}
                              </td>
                              <td>
                                <span className={`badge ${it.estado === 'Pagado' ? 'badge-success' : it.estado === 'Parcial' ? 'badge-warning' : 'badge-neutral'}`}>
                                  {it.estado || 'Pendiente'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </details>
              ))}
            </div>
          )}
        </div>
      )}

      {vistaActual === 'liquidaciones' && (
        <>
          <FlujoCajaBSP
            pagos={pagosPeriodo}
            mes={mes}
            onCambiarMes={cambiarMes}
            verTodos={verTodosLosMeses}
            onToggleVerTodos={() => setVerTodosLosMeses((v) => !v)}
            moneda={moneda}
            onCambiarMoneda={setMoneda}
            monedas={monedasDisponibles}
            proveedores={proveedores}
            filtroProveedor={filtroProveedor}
            onCambiarProveedor={setFiltroProveedor}
            onPagar={setPagoActivo}
            onPagarBloque={abrirPagoBloque}
            onExportarCSV={exportarCSV}
            hoy={hoy}
          />

          <div className="card" style={{ marginTop: '18px' }}>
            <div className="card-header">
              <div className="card-title-group">
                <div className="card-icon">
                  <Building2 size={18} />
                </div>
                <div>
                  <h3 className="card-title">Liquidación por proveedor y fecha de pago</h3>
                  <p className="card-subtitle">
                    Todo lo emitido en un bloque se paga junto en la fecha que fija el proveedor
                  </p>
                </div>
              </div>
              <span className="badge badge-info">
                {liquidacionesFiltradas.length} {liquidacionesFiltradas.length === 1 ? 'bloque' : 'bloques'}
              </span>
            </div>

            {liquidacionesFiltradas.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">
                  <Building2 size={24} />
                </div>
                <h3>Sin liquidaciones</h3>
                <p>
                  Guardá cotizaciones con servicios activos o cargá los bloques mensuales de cada
                  proveedor para ver sus liquidaciones.
                </p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {liquidacionesFiltradas.map((liq) => {
                  const etiqueta = etiquetaEstado(liq, hoy);
                  const abierto = Math.max(liq.saldo, 0) > 0.005;
                  return (
                    <div
                      key={liq.clave}
                      className="row-soft"
                      style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '0.95rem' }}>{liq.proveedor}</strong>
                          <span className="badge badge-neutral">
                            {liq.fechaVencimiento ? `Vence ${formatFechaLarga(liq.fechaVencimiento)}` : 'Sin fecha'}
                          </span>
                          {liq.rangoCorto && (
                            <span className="badge badge-info" title={liq.rangoBSP}>
                              BSP {liq.rangoCorto}
                            </span>
                          )}
                          <span className={`badge ${etiqueta.badge}`}>{etiqueta.texto}</span>
                        </div>
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          {liq.cantidad} {liq.cantidad === 1 ? 'obligación' : 'obligaciones'}
                        </span>
                      </div>

                      {liq.rangoBSP && (
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          {liq.rangoBSP}
                        </div>
                      )}

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
                        <div>
                          <div className="metric-label">Total del bloque</div>
                          <strong className="mono">{formatearMonto(liq.montoTotal, liq.moneda)}</strong>
                        </div>
                        <div>
                          <div className="metric-label">Pagado</div>
                          <strong className="mono" style={{ color: 'var(--success)' }}>
                            {formatearMonto(liq.pagado, liq.moneda)}
                          </strong>
                        </div>
                        <div>
                          <div className="metric-label">Saldo</div>
                          <strong className="mono" style={{ color: abierto ? 'var(--danger)' : 'var(--success)' }}>
                            {formatearMonto(Math.max(liq.saldo, 0), liq.moneda)}
                          </strong>
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                          className="btn btn-primary btn-sm"
                          onClick={() => setLiquidacionActiva(liq)}
                          disabled={!abierto || !liq.esConsolidable}
                          title={
                            !liq.esConsolidable
                              ? 'Sin fecha de vencimiento: completá la configuración mensual del proveedor'
                              : abierto
                                ? 'Registrar pago del bloque'
                                : 'Ya está pago'
                          }
                        >
                          <CreditCard size={14} />
                          <span>Registrar pago del bloque</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {liquidacionActiva && (
        <RegistrarPagoLiquidacionModal
          liquidacion={liquidacionActiva}
          onClose={() => setLiquidacionActiva(null)}
          onRegistrarLote={onRegistrarPagosLote}
        />
      )}

      {pagoDetalle && (
        <div className="modal-backdrop" onClick={() => setPagoDetalle(null)}>
          <div className="modal-content" style={{ maxWidth: '620px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="card-title-group">
                <div className="card-icon">
                  <Wallet size={18} />
                </div>
                <div>
                  <h3 className="card-title">Detalle de obligación</h3>
                  <p className="card-subtitle">{pagoDetalle.proveedor || 'Proveedor'} · {pagoDetalle.concepto}</p>
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setPagoDetalle(null)} title="Cerrar">
                ×
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div><strong>Cliente:</strong> {pagoDetalle.cliente}</div>
              <div><strong>Cotización:</strong> {pagoDetalle.cotizacionId}</div>
              <div><strong>Servicio:</strong> {pagoDetalle.concepto}</div>
              <div><strong>Proveedor:</strong> {pagoDetalle.proveedor}</div>
              <div><strong>Monto total:</strong> {formatearMonto(pagoDetalle.montoTotal, pagoDetalle.moneda)}</div>
              <div><strong>Saldo:</strong> {formatearMonto(Math.max(pagoDetalle.saldo, 0), pagoDetalle.moneda)}</div>
              <div><strong>Estado:</strong> {pagoDetalle.estado}</div>
              <div><strong>Vencimiento:</strong> {formatFechaLarga(pagoDetalle.fechaVencimiento)}</div>
              {pagoDetalle.rangoBSPCorto && <div><strong>Bloque BSP:</strong> {pagoDetalle.rangoBSPCorto}</div>}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary btn-sm" onClick={() => setPagoDetalle(null)}>
                Cerrar
              </button>
              {pagoDetalle.cotizacionId && (
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    onAbrirFicha?.(pagoDetalle.cotizacionId, 'pagos');
                    setPagoDetalle(null);
                  }}
                >
                  Ver ficha del viaje
                </button>
              )}
              {Math.max(pagoDetalle.saldo, 0) > 0 && (
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setPagoActivo(pagoDetalle);
                    setPagoDetalle(null);
                  }}
                >
                  <CreditCard size={13} />
                  Registrar pago
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {pagoActivo && (
        <RegistrarPagoModal
          pago={pagoActivo}
          onClose={() => setPagoActivo(null)}
          onRegistrarPago={onRegistrarPago}
        />
      )}

      <ConfirmDialog
        open={Boolean(pagoAEliminar)}
        title="Eliminar pago registrado"
        message="¿Eliminar este pago del historial?"
        warning="El saldo pendiente de la obligación se recalculará automáticamente."
        confirmLabel="Eliminar pago"
        onConfirm={() => {
          if (!pagoAEliminar) return;
          if (pagoAEliminar.tipo === 'manual') onEliminarPagoManual?.(pagoAEliminar.id);
          else onEliminarPago?.(pagoAEliminar.id);
          setPagoAEliminar(null);
        }}
        onCancel={() => setPagoAEliminar(null)}
      />

    </div>
  );
}
