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
  ArrowRight,
  Filter
} from 'lucide-react';
import CalendarioMensual from '../Calendario/CalendarioMensual';
import './calendarios.css';
import FlujoCajaBSP from './FlujoCajaBSP';
import ConfirmDialog from '../Common/ConfirmDialog';
import RegistrarPagoLiquidacionModal from '../Common/RegistrarPagoLiquidacionModal';
import {
  ventaTotalCotizacion,
  cobrosPorMes,
  derivarCobrosDesdeCotizaciones,
  imputarPagosPorViaje,
  rangoAgenda
} from '../../services/cobroService';
import { recalcularCuotas, aplicacionesDesdePagos } from '../../services/planCobroService';
import {
  construirAgendaPagos,
  liquidacionesPorProveedorYFecha,
  formatearMonto,
  formatFechaLarga,
  etiquetaEstado,
  nivelTemporal,
  hoyISO,
  mesDeISO,
  diasHasta,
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
function RegistrarPagoModal({ pago, cajas = [], onClose, onRegistrarPago }) {
  const [monto, setMonto] = useState(String(Math.max(pago.saldo, 0).toFixed(2)));
  const [fecha, setFecha] = useState(hoyISO());
  const [medio, setMedio] = useState('Transferencia');
  const [nota, setNota] = useState('');
  const [esAdelantoAgencia, setEsAdelantoAgencia] = useState(false);
  const [cajaId] = useState(() => {
    const mon = (pago.moneda || 'USD').toUpperCase();
    const activas = (cajas || []).filter((c) => c.activa !== false);
    const match = activas.find((c) => c.moneda === mon);
    return match?.id || activas[0]?.id || '';
  });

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
      moneda: pago.moneda,
      cajaId,
      esAdelantoAgencia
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

          <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.82rem', cursor: 'pointer', padding: '8px 10px', borderRadius: '8px', background: esAdelantoAgencia ? 'rgba(245, 158, 11, 0.1)' : 'var(--bg-subtle)', border: '1px solid var(--border)' }}>
            <input
              type="checkbox"
              checked={esAdelantoAgencia}
              onChange={(e) => setEsAdelantoAgencia(e.target.checked)}
              style={{ marginTop: '2px' }}
            />
            <span>
              <strong>Adelanto de fondos propios de la agencia</strong>
              <span style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                Clasifica este pago real como capital adelantado (un único egreso de caja).
              </span>
            </span>
          </label>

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
  planesCobro = [],
  pagosTTOO = [],
  pagosTTOOManuales = [],
  cajas = [],
  onRegistrarPago,
  onRegistrarPagosLote,
  onEliminarPago,
  onEliminarPagoManual,
  onAbrirFicha
}) {
  const hoy = hoyISO();
  const [mes, setMes] = useState(mesDeISO(hoy));
  const [diaSeleccionado, setDiaSeleccionado] = useState(null);
  const [rangoPeriodo, setRangoPeriodo] = useState('todos'); // 'todos' | 'semana' | 'mes'
  const [filtroSituacion, setFiltroSituacion] = useState('ambos'); // 'ambos' | 'vencidas' | 'en_plazo'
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

  // Relación directa con cobros de clientes y cuotas del plan por cada cotización
  const cobrosPorCotizacion = useMemo(() => {
    const base = derivarCobrosDesdeCotizaciones(cotizaciones);
    const imputados = imputarPagosPorViaje(base, pagosClientes);
    const mapa = new Map();
    const planesMap = new Map();
    (planesCobro || []).forEach((pl) => {
      if (!pl?.ventaId || !Array.isArray(pl.cuotas)) return;
      const apps = aplicacionesDesdePagos(pagosClientes, pl.ventaId);
      const activas = recalcularCuotas(pl.cuotas, apps).filter(
        (c) => c.estado !== 'dividida' && c.estado !== 'cancelada'
      );
      planesMap.set(pl.ventaId, activas);
    });
    imputados.forEach((c) => {
      const cuotas = planesMap.get(c.cotizacionId) || [];
      const pendientes = cuotas
        .filter((cuo) => cuo.estado !== 'pagada' && Number(cuo.saldoPendiente) > 0.005)
        .sort((a, b) => (a.fechaPactada || a.fechaVencimiento || '').localeCompare(b.fechaPactada || b.fechaVencimiento || ''));
      const proxima = pendientes[0] || null;
      mapa.set(c.cotizacionId, {
        ...c,
        proximaCuota: proxima
          ? {
              numero: proxima.numero,
              concepto: proxima.concepto || `Cuota ${proxima.numero}`,
              fecha: proxima.fechaPactada || proxima.fechaVencimiento || '',
              saldo: Number(proxima.saldoPendiente) || 0
            }
          : null
      });
    });
    return mapa;
  }, [cotizaciones, pagosClientes, planesCobro]);

  const kpisPagos = useMemo(() => {
    const out = { totalAPagar: 0, pagadoTotal: 0, vencido: 0, hoy: 0, semana: 0, quincena: 0, mes: 0, pendientesCount: 0, vencidosCount: 0 };
    const provMap = new Map();
    agenda.forEach((p) => {
      const saldo = Math.max(Number(p.saldo) || 0, 0);
      const pagado = Number(p.pagado) || 0;
      out.pagadoTotal += pagado;
      if (p.estado === 'Pagado' || saldo <= 0.005) return;
      out.totalAPagar += saldo;
      out.pendientesCount += 1;

      const prov = p.proveedor || 'Sin proveedor';
      if (!provMap.has(prov)) provMap.set(prov, { proveedor: prov, saldo: 0, cantidad: 0, proximoVto: '' });
      const pv = provMap.get(prov);
      pv.saldo += saldo;
      pv.cantidad += 1;
      if (p.fechaVencimiento && (!pv.proximoVto || p.fechaVencimiento < pv.proximoVto)) {
        pv.proximoVto = p.fechaVencimiento;
      }

      const d = diasHasta(p.fechaVencimiento, hoy);
      if (d === null) return;
      if (d < 0) {
        out.vencido += saldo;
        out.vencidosCount += 1;
      }
      if (d === 0) out.hoy += saldo;
      if (d >= 0 && d <= 7) out.semana += saldo;
      if (d >= 0 && d <= 15) out.quincena += saldo;
      if (d >= 0 && d <= 30) out.mes += saldo;
    });
    const deudaPorProveedor = [...provMap.values()].sort((a, b) => b.saldo - a.saldo);
    return { ...out, deudaPorProveedor };
  }, [agenda, hoy]);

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
    setDiaSeleccionado((prev) => (prev && mesDeISO(prev) === nuevoMes ? prev : null));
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
    const rango = rangoAgenda(rangoPeriodo, hoy);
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
      if (rango.inicio && (!p.fechaVencimiento || p.fechaVencimiento < rango.inicio)) return false;
      if (rango.fin && (!p.fechaVencimiento || p.fechaVencimiento > rango.fin)) return false;
      if (q) {
        const texto = `${p.codigoTicket || ''} ${p.cliente || ''} ${p.concepto || ''} ${p.proveedor || ''} ${p.cotizacionId || ''}`.toLowerCase();
        if (!texto.includes(q)) return false;
      }
      return true;
    });
  }, [agenda, filtroProveedor, filtroEstado, rangoPeriodo, busqueda, hoy]);

  // Base para el calendario (sin restringir por rangoPeriodo para que el calendario muestre todo el mes)
  const filtradosParaCalendario = useMemo(() => {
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
        const texto = `${p.codigoTicket || ''} ${p.cliente || ''} ${p.concepto || ''} ${p.proveedor || ''} ${p.cotizacionId || ''}`.toLowerCase();
        if (!texto.includes(q)) return false;
      }
      return true;
    });
  }, [agenda, filtroProveedor, filtroEstado, busqueda, hoy]);

  const proximoPagoCoincidente = useMemo(() => {
    if (filtroProveedor === 'todos' && !busqueda.trim()) return null;
    const pendientes = filtradosParaCalendario
      .filter((p) => p.estado !== 'Pagado' && (Number(p.saldo) || 0) > 0.005 && p.fechaVencimiento)
      .sort((a, b) => a.fechaVencimiento.localeCompare(b.fechaVencimiento));
    return pendientes[0] || null;
  }, [filtradosParaCalendario, filtroProveedor, busqueda]);

  const irAProximoPago = (objetivo = proximoPagoCoincidente) => {
    if (!objetivo?.fechaVencimiento) return;
    setMes(mesDeISO(objetivo.fechaVencimiento));
    setDiaSeleccionado(objetivo.fechaVencimiento);
  };

  const hayFiltrosActivos = Boolean(
    rangoPeriodo !== 'todos' ||
    filtroSituacion !== 'ambos' ||
    filtroProveedor !== 'todos' ||
    filtroEstado !== 'todos' ||
    busqueda.trim() ||
    diaSeleccionado
  );

  const limpiarFiltros = () => {
    setRangoPeriodo('todos');
    setFiltroSituacion('ambos');
    setFiltroProveedor('todos');
    setFiltroEstado('todos');
    setBusqueda('');
    setDiaSeleccionado(null);
  };

  const monedaCalendario = 'USD';

  const eventos = useMemo(
    () =>
      filtradosParaCalendario
        .filter((p) => Boolean(p.fechaVencimiento))
        .map((p) => ({
          fecha: String(p.fechaVencimiento).slice(0, 10),
          monto: Math.max(Number(p.saldo) || 0, 0),
          importeTotal: Number(p.montoTotal) || 0,
          moneda: p.moneda || 'USD',
          nivel: nivelTemporal(p, hoy)
        }))
        .filter((ev) => {
          if (filtroSituacion === 'vencidas') return ev.nivel === 'vencido';
          if (filtroSituacion === 'en_plazo') return ev.nivel !== 'vencido';
          return true;
        }),
    [filtradosParaCalendario, hoy, filtroSituacion]
  );

  // Separa automáticamente obligaciones vencidas (< hoy impagas) de vencimientos normales (>= hoy o fecha elegida)
  const {
    itemsVencidos,
    gruposEnPlazo,
    itemsDiaNormal,
    totalesVencidosMoneda,
    totalesNormalMoneda,
    totalesGeneralMoneda,
    resumenVencidoHoy
  } = useMemo(() => {
    const vencidos = [];
    const normales = [];

    filtradosParaCalendario.forEach((p) => {
      const fecha = p.fechaVencimiento ? String(p.fechaVencimiento).slice(0, 10) : '';
      const saldo = Math.max(Number(p.saldo) || 0, 0);
      const pagado = p.estado === 'Pagado' || saldo <= 0.005;
      const esVencido = !pagado && Boolean(fecha) && fecha < hoy;
      const diasAtraso = esVencido ? Math.abs(diasHasta(fecha, hoy) || 0) : 0;
      const monedaP = (p.moneda || 'USD').toUpperCase();
      const ticketLabel = p.codigoTicket || (p.cotizacionId ? String(p.cotizacionId).replace(/^COT-/, 'TK-') : '');

      const reg = {
        ...p,
        fecha,
        saldoPendiente: saldo,
        pagadoBool: pagado,
        esVencido,
        diasAtraso,
        moneda: monedaP,
        ticketLabel
      };

      if (esVencido) {
        vencidos.push(reg);
      } else if (!pagado || (diaSeleccionado && fecha === diaSeleccionado)) {
        normales.push(reg);
      }
    });

    vencidos.sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
    normales.sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));

    const diaNorm = diaSeleccionado
      ? normales.filter((it) => it.fecha === diaSeleccionado)
      : normales;

    const gruposMap = new Map();
    diaNorm.forEach((it) => {
      const f = it.fecha || 'sin-fecha';
      if (!gruposMap.has(f)) gruposMap.set(f, []);
      gruposMap.get(f).push(it);
    });
    const grupos = Array.from(gruposMap.entries())
      .sort(([fa], [fb]) => {
        if (fa === 'sin-fecha') return 1;
        if (fb === 'sin-fecha') return -1;
        return fa.localeCompare(fb);
      })
      .map(([fecha, items]) => ({ fecha, items }));

    const sumarPorMoneda = (arr) => {
      const map = new Map();
      arr.forEach((it) => {
        if (it.pagadoBool) return;
        const m = it.moneda || 'USD';
        map.set(m, (map.get(m) || 0) + (Number(it.saldoPendiente) || 0));
      });
      return map;
    };

    const vencMap = sumarPorMoneda(vencidos);
    const normMap = sumarPorMoneda(diaNorm);
    const genMap = new Map(normMap);
    vencMap.forEach((val, mon) => {
      genMap.set(mon, (genMap.get(mon) || 0) + val);
    });

    const resumenVencHoy = Array.from(vencMap.entries())
      .filter(([, total]) => total > 0.005)
      .map(([monedaV, total]) => ({ moneda: monedaV, total }));

    return {
      itemsVencidos: vencidos,
      gruposEnPlazo: grupos,
      itemsDiaNormal: diaNorm,
      totalesVencidosMoneda: Array.from(vencMap.entries()),
      totalesNormalMoneda: Array.from(normMap.entries()),
      totalesGeneralMoneda: Array.from(genMap.entries()),
      resumenVencidoHoy: resumenVencHoy
    };
  }, [filtradosParaCalendario, hoy, diaSeleccionado]);

  const fechaResumenDia = diaSeleccionado || hoy;
  const resumenDia = useMemo(() => {
    let totalProgramado = 0;
    let pagado = 0;
    let aPagar = 0;
    let cantidad = 0;
    const clientesMap = new Map();

    filtradosParaCalendario
      .filter((p) => String(p.fechaVencimiento || '').slice(0, 10) === fechaResumenDia)
      .forEach((p) => {
        const tot = Number(p.montoTotal) || 0;
        const sal = Math.max(Number(p.saldo) || 0, 0);
        const pag = Number(p.pagado) || 0;
        totalProgramado += tot;
        pagado += pag;
        aPagar += sal;
        cantidad += 1;

        if (sal > 0.005 && p.cotizacionId) {
          const cobroCli = cobrosPorCotizacion.get(p.cotizacionId);
          if (cobroCli && cobroCli.saldo > 0.005 && !clientesMap.has(p.cotizacionId)) {
            clientesMap.set(p.cotizacionId, {
              cotizacionId: p.cotizacionId,
              codigoTicket: cobroCli.codigoTicket || p.codigoTicket || '',
              cliente: cobroCli.cliente,
              saldoCliente: cobroCli.saldo,
              proximaCuota: cobroCli.proximaCuota,
              proveedorPago: p.proveedor,
              montoTTOO: sal
            });
          }
        }
      });

    return {
      totalProgramado,
      pagado,
      aPagar,
      cantidad,
      clientesACobrar: [...clientesMap.values()]
    };
  }, [filtradosParaCalendario, fechaResumenDia, cobrosPorCotizacion]);

  const gruposListaCalendario = useMemo(() => {
    const listaBase = diaSeleccionado
      ? filtradosParaCalendario.filter((p) => String(p.fechaVencimiento || '').slice(0, 10) === diaSeleccionado)
      : filtrados;
    const mapa = new Map();
    listaBase.forEach((p) => {
      const fecha = p.fechaVencimiento ? String(p.fechaVencimiento).slice(0, 10) : 'sin-fecha';
      if (!mapa.has(fecha)) mapa.set(fecha, { fecha, items: [], saldo: 0, cantidad: 0 });
      const g = mapa.get(fecha);
      g.items.push(p);
      g.saldo += Math.max(Number(p.saldo) || 0, 0);
      g.cantidad += 1;
    });
    return [...mapa.values()].sort((a, b) => {
      if (a.fecha === 'sin-fecha') return 1;
      if (b.fecha === 'sin-fecha') return -1;
      return a.fecha.localeCompare(b.fecha);
    });
  }, [diaSeleccionado, filtradosParaCalendario, filtrados]);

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
    <div className="cal-shell">
      {/* Encabezado editorial */}
      <header className="cal-topbar">
        <div>
          <div className="cal-eyebrow">Tesorería · Obligaciones con Proveedores</div>
          <h2 className="cal-title">
            <Wallet size={20} color="var(--jure-orange)" />
            Pagos a TTOO
          </h2>
        </div>
      </header>

      {/* 4 valores básicos simples (simétricos a Calendario de Cobros) */}
      <div className="cal-kpi-strip" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
        <div className="cal-kpi-cell cal-kpi-cell--hero">
          <div className="cal-kpi-label">
            <span>A pagar total</span>
            <ArrowDownCircle size={14} />
          </div>
          <div className="cal-kpi-value">{formatearMonto(kpisPagos.totalAPagar, 'USD')}</div>
          <div className="cal-kpi-sub">
            {kpisPagos.pendientesCount} pendiente(s)
            {kpisPagos.vencido > 0 && ` · vencido ${formatearMonto(kpisPagos.vencido, 'USD')}`}
          </div>
        </div>
        <div className="cal-kpi-cell">
          <div className="cal-kpi-label">
            <span>Pagado</span>
            <CheckCircle2 size={14} color="var(--success)" />
          </div>
          <div className="cal-kpi-value" style={{ color: 'var(--success)' }}>
            {formatearMonto(kpisPagos.pagadoTotal, 'USD')}
          </div>
          <div className="cal-kpi-sub">Egresos registrados · TTOO</div>
        </div>
        <div className="cal-kpi-cell">
          <div className="cal-kpi-label">Hoy</div>
          <div className="cal-kpi-value">{formatearMonto(kpisPagos.hoy, 'USD')}</div>
          <div className="cal-kpi-sub">{formatFechaLarga(hoy)}</div>
        </div>
        <div className="cal-kpi-cell">
          <div className="cal-kpi-label">Próximos 30 días</div>
          <div className="cal-kpi-value" style={{ color: 'var(--primary)' }}>{formatearMonto(kpisPagos.mes, 'USD')}</div>
          <div className="cal-kpi-sub">Vencimientos cercanos</div>
        </div>
      </div>

      {/* Toolbar limpia: filtro Ambos / Vencidos / En plazo + buscador */}
      <div className="cal-toolbar">
        <div className="cal-toolbar-head">
          <div>
            <h3 className="cal-toolbar-title">
              <Search size={15} color="var(--primary)" />
              Organizar agenda de pagos a TTOO
            </h3>
            <p className="cal-toolbar-sub">
              {diaSeleccionado
                ? `Mostrando pagos del ${formatFechaLarga(diaSeleccionado)}`
                : 'Hacé clic en un día del calendario para ver su composición o buscá por proveedor, cliente o ticket.'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', flex: '1 1 320px', justifyContent: 'flex-end' }}>
            <div style={{ display: 'inline-flex', gap: '4px', background: 'var(--bg-muted, #f1f5f9)', padding: '3px', borderRadius: '8px' }}>
              {[
                { id: 'ambos', label: 'Ambos' },
                { id: 'vencidas', label: `Vencidos (${itemsVencidos.length})` },
                { id: 'en_plazo', label: 'En plazo' }
              ].map((op) => {
                const activo = filtroSituacion === op.id;
                const esVenc = op.id === 'vencidas';
                return (
                  <button
                    key={op.id}
                    type="button"
                    className={`btn btn-sm ${activo ? 'btn-primary' : 'btn-secondary'}`}
                    style={{
                      border: 'none',
                      ...(activo && esVenc ? { background: '#dc2626', color: '#fff' } : {}),
                      ...(!activo && esVenc && itemsVencidos.length > 0 ? { color: '#dc2626' } : {})
                    }}
                    onClick={() => setFiltroSituacion(op.id)}
                  >
                    {op.label}
                  </button>
                );
              })}
            </div>
            <div className="bil-search" style={{ maxWidth: '260px' }}>
              <Search size={14} />
              <input
                className="input-field"
                type="text"
                placeholder="Buscar proveedor, cliente o ticket..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && proximoPagoCoincidente) {
                    irAProximoPago(proximoPagoCoincidente);
                  }
                }}
              />
            </div>
            {proximoPagoCoincidente && (busqueda.trim() || filtroProveedor !== 'todos') && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => irAProximoPago(proximoPagoCoincidente)}
              >
                <CalendarClock size={14} /> Ir a próx. pago ({formatFechaLarga(proximoPagoCoincidente.fechaVencimiento)})
              </button>
            )}
            {diaSeleccionado && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setDiaSeleccionado(null)}
              >
                Ver todos los días ×
              </button>
            )}
            {hayFiltrosActivos && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={limpiarFiltros}>
                Limpiar
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="cal-layout">
        <div className="cal-surface" style={{ padding: '1rem', alignSelf: 'start' }}>
          <CalendarioMensual
            mes={mes}
            onCambiarMes={cambiarMes}
            eventos={eventos}
            diaSeleccionado={diaSeleccionado}
            onSeleccionarDia={(d) => setDiaSeleccionado((prev) => (prev === d ? null : d))}
            moneda={monedaCalendario}
            resumenVencidoHoy={filtroSituacion === 'en_plazo' ? [] : resumenVencidoHoy}
          />
        </div>

        {(() => {
          const verVencidos = filtroSituacion !== 'en_plazo' && itemsVencidos.length > 0;
          const verNormal = filtroSituacion !== 'vencidas' && gruposEnPlazo.length > 0;
          const cantNormalPend = itemsDiaNormal.filter((it) => !it.pagadoBool).length;

          const formatListaMonedas = (entries, fallbackMon = 'USD') => {
            if (!entries || entries.length === 0) return formatearMonto(0, fallbackMon);
            return entries.map(([mon, val]) => formatearMonto(val, mon)).join(' · ');
          };

          const renderFilaPago = (p) => {
            const pagado = p.pagadoBool;
            const vencido = p.esVencido;
            const cobroCli = p.cotizacionId ? cobrosPorCotizacion.get(p.cotizacionId) : null;
            return (
              <div
                key={p.clave}
                className="bil-row"
                style={{ gridTemplateColumns: 'auto minmax(0, 1fr) auto', padding: '0.85rem 1.15rem' }}
              >
                <div className={`bil-row-icon ${pagado ? 'bil-row-icon--in' : vencido ? 'bil-row-icon--out' : 'bil-row-icon--tx'}`}>
                  <Building2 size={16} />
                </div>

                <div style={{ minWidth: 0 }}>
                  <div className="bil-row-title">
                    <strong>{p.proveedor || 'Sin proveedor'}</strong>
                    {p.ticketLabel && (
                      <button
                        type="button"
                        className="badge badge-neutral mono jf-link"
                        onClick={() => p.cotizacionId && onAbrirFicha?.(p.cotizacionId, 'pagos')}
                        title="Ver ficha del viaje"
                      >
                        {p.ticketLabel}
                      </button>
                    )}
                    {pagado ? (
                      <span className="badge badge-success">Pagado</span>
                    ) : vencido ? (
                      <span className="badge badge-danger">
                        Vencido{p.diasAtraso > 0 ? ` · ${p.diasAtraso} d` : ''}
                      </span>
                    ) : p.fecha === hoy ? (
                      <span className="badge badge-warning">Vence hoy</span>
                    ) : (
                      <span className="badge badge-info">En plazo</span>
                    )}
                  </div>
                  <div className="bil-row-meta">
                    <strong>{p.seccionLabel || p.concepto || 'Servicio'}</strong>
                    {p.cliente && (
                      <span>
                        {' · '}
                        {p.cotizacionId ? (
                          <button className="jf-link" onClick={() => onAbrirFicha?.(p.cotizacionId, 'pagos')}>
                            {p.cliente}
                          </button>
                        ) : p.cliente}
                      </span>
                    )}
                    {p.destino && <span>· {p.destino}</span>}
                    {p.rangoBSPCorto && <span>· Liq. {p.rangoBSPCorto}</span>}
                    {vencido && p.fecha && (
                      <span style={{ color: '#dc2626', fontWeight: 600 }}>
                        · Vencía el {p.fecha.split('-').reverse().join('/')}
                      </span>
                    )}
                    {!pagado && cobroCli && cobroCli.saldo > 0.005 && (
                      <span style={{ color: '#b45309' }}>
                        · Cliente debe {formatearMonto(cobroCli.saldo, p.moneda)}
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <strong
                    className="bil-row-amount"
                    style={{ color: pagado ? '#059669' : vencido ? '#dc2626' : 'var(--jure-navy)', marginRight: '4px' }}
                  >
                    {formatearMonto(pagado ? p.montoTotal : p.saldoPendiente, p.moneda)}
                  </strong>
                  {!pagado && (
                    <button className="btn btn-primary btn-sm" onClick={() => setPagoActivo(p)}>
                      <CreditCard size={13} /> Marcar como pagado
                    </button>
                  )}
                </div>
              </div>
            );
          };

          return (
            <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {/* 3 sumatorias: Vto. normal + Vencidos + Sumatoria general */}
              <div className="cal-kpi-strip" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', marginBottom: 0 }}>
                <div className="cal-kpi-cell">
                  <div className="cal-kpi-label">
                    <span>{diaSeleccionado ? `Vto. normal (${formatFechaLarga(diaSeleccionado)})` : 'En plazo (Vto. normal)'}</span>
                  </div>
                  <div className="cal-kpi-value" style={{ color: 'var(--jure-navy)', fontSize: '1.15rem' }}>
                    {formatListaMonedas(totalesNormalMoneda)}
                  </div>
                  <div className="cal-kpi-sub">{cantNormalPend} obligación(es) pendiente(s)</div>
                </div>
                <div className="cal-kpi-cell">
                  <div className="cal-kpi-label">
                    <span>Vencidos (Deuda atrasada)</span>
                    {itemsVencidos.length > 0 && <AlertTriangle size={14} color="#dc2626" />}
                  </div>
                  <div className="cal-kpi-value" style={{ color: itemsVencidos.length > 0 ? '#dc2626' : 'var(--text-muted)', fontSize: '1.15rem' }}>
                    {formatListaMonedas(totalesVencidosMoneda)}
                  </div>
                  <div className="cal-kpi-sub">{itemsVencidos.length} obligación(es) vencida(s)</div>
                </div>
                <div className="cal-kpi-cell cal-kpi-cell--hero">
                  <div className="cal-kpi-label">
                    <span>Sumatoria general</span>
                  </div>
                  <div className="cal-kpi-value" style={{ fontSize: '1.15rem' }}>
                    {formatListaMonedas(totalesGeneralMoneda)}
                  </div>
                  <div className="cal-kpi-sub">Vto. normal + vencidos</div>
                </div>
              </div>

              {!verVencidos && !verNormal ? (
                <div className="cal-surface">
                  <div className="empty-state">
                    <div className="empty-state-icon"><Wallet size={24} /></div>
                    <h3>
                      {filtroSituacion === 'vencidas'
                        ? 'Sin obligaciones vencidas'
                        : diaSeleccionado
                          ? `Sin pagos en plazo para el ${formatFechaLarga(diaSeleccionado)}`
                          : 'Sin pagos pendientes a proveedores'}
                    </h3>
                    <p>
                      {filtroSituacion === 'vencidas'
                        ? 'Todos los pagos a proveedores están al día.'
                        : diaSeleccionado
                          ? 'Hacé clic en otro día del calendario o cambiá el filtro.'
                          : 'No hay obligaciones registradas para el filtro actual.'}
                    </p>
                    {hayFiltrosActivos && (
                      <button className="btn btn-secondary btn-sm" style={{ marginTop: '10px' }} onClick={limpiarFiltros}>
                        Limpiar filtros
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {/* SECCIÓN 1: Obligaciones con vencimiento vencido */}
                  {verVencidos && (
                    <div className="cal-day-group" style={{ borderColor: 'rgba(220, 38, 38, 0.35)' }}>
                      <div className="cal-day-header" style={{ background: 'rgba(220, 38, 38, 0.05)' }}>
                        <div className="card-title-group">
                          <div className="card-icon" style={{ background: '#dc2626', color: '#fff' }}><AlertTriangle size={16} /></div>
                          <div>
                            <h3 className="card-title" style={{ margin: 0, fontSize: '0.96rem', color: '#991b1b' }}>
                              Proveedores con vencimiento vencido
                            </h3>
                            <p className="card-subtitle" style={{ margin: 0 }}>
                              {itemsVencidos.length} obligación(es) impagas de días anteriores · subtotal:{' '}
                              <strong className="mono" style={{ color: '#dc2626' }}>
                                {formatListaMonedas(totalesVencidosMoneda)}
                              </strong>
                            </p>
                          </div>
                        </div>
                      </div>
                      <div className="bil-list">
                        {itemsVencidos.map(renderFilaPago)}
                      </div>
                    </div>
                  )}

                  {/* SECCIÓN 2: Vencimientos normales (En plazo) */}
                  {verNormal && gruposEnPlazo.map((grupo) => {
                    const totalesDiaMap = new Map();
                    grupo.items.forEach((it) => {
                      if (it.pagadoBool) return;
                      const mon = it.moneda || 'USD';
                      totalesDiaMap.set(mon, (totalesDiaMap.get(mon) || 0) + (Number(it.saldoPendiente) || 0));
                    });
                    const totalesDiaMoneda = Array.from(totalesDiaMap.entries());

                    return (
                      <div className="cal-day-group" key={grupo.fecha}>
                        <div className="cal-day-header">
                          <div className="card-title-group">
                            <div className="card-icon" style={{ background: 'var(--jure-navy)', color: '#fff' }}><CalendarClock size={16} /></div>
                            <div>
                              <h3 className="card-title" style={{ margin: 0, fontSize: '0.96rem' }}>
                                {grupo.fecha === 'sin-fecha' ? 'Sin fecha de vencimiento' : `Vto. normal · ${formatFechaLarga(grupo.fecha)}`}
                              </h3>
                              <p className="card-subtitle" style={{ margin: 0 }}>
                                {grupo.items.length} obligación(es) · a pagar:{' '}
                                <strong className="mono" style={{ color: 'var(--jure-navy)' }}>
                                  {formatListaMonedas(totalesDiaMoneda)}
                                </strong>
                              </p>
                            </div>
                          </div>
                        </div>
                        <div className="bil-list">
                          {grupo.items.map(renderFilaPago)}
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          );
        })()}
      </div>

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
          cajas={cajas}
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
