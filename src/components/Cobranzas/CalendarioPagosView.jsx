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
  planesCobro = [],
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
  const [diaSeleccionado, setDiaSeleccionado] = useState(null);
  const [rangoPeriodo, setRangoPeriodo] = useState('todos'); // 'todos' | 'semana' | 'mes'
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
    filtroProveedor !== 'todos' ||
    filtroEstado !== 'todos' ||
    busqueda.trim() ||
    diaSeleccionado
  );

  const limpiarFiltros = () => {
    setRangoPeriodo('todos');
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
        })),
    [filtradosParaCalendario, hoy]
  );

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
    <div>
      {/* Encabezado del módulo */}
      <div className="view-header" style={{ marginBottom: '18px' }}>
        <div className="section-heading">
          <Wallet size={16} />
          <span>Pagos a TTOO</span>
        </div>
      </div>

      {/* Métricas globales de pagos a proveedores */}
      <div className="metrics-strip">
        <div className="metric-card highlight-warning">
          <div className="metric-label">A pagar total (todos los TTOOs) <ArrowDownCircle size={15} /></div>
          <div className="metric-value" style={{ color: kpisPagos.totalAPagar > 0 ? 'var(--danger)' : 'var(--success)' }}>
            {formatearMonto(kpisPagos.totalAPagar, 'USD')}
          </div>
          <div className="metric-sub">
            {kpisPagos.pendientesCount} obligación(es) pendiente(s)
            {kpisPagos.vencido > 0 && ` · vencido ${formatearMonto(kpisPagos.vencido, 'USD')}`}
          </div>
        </div>
        <div className="metric-card highlight-profit">
          <div className="metric-label"><CheckCircle2 size={15} /> Pagado</div>
          <div className="metric-value" style={{ color: 'var(--success)' }}>
            {formatearMonto(kpisPagos.pagadoTotal, 'USD')}
          </div>
          <div className="metric-sub">Pagos realizados a proveedores</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">En el día (hoy)</div>
          <div className="metric-value">{formatearMonto(kpisPagos.hoy, 'USD')}</div>
          <div className="metric-sub">{formatFechaLarga(hoy)}</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">En la semana (7 días)</div>
          <div className="metric-value">{formatearMonto(kpisPagos.semana, 'USD')}</div>
          <div className="metric-sub">Próximos 7 días</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">En la quincena (15 días)</div>
          <div className="metric-value">{formatearMonto(kpisPagos.quincena, 'USD')}</div>
          <div className="metric-sub">Próximos 15 días</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">En el mes (30 días)</div>
          <div className="metric-value">{formatearMonto(kpisPagos.mes, 'USD')}</div>
          <div className="metric-sub">Próximos 30 días</div>
        </div>
      </div>

      {/* Saldo pendiente por cada proveedor (clic para filtrar e ir a su próx. vencimiento) */}
      {kpisPagos.deudaPorProveedor.length > 0 && (
        <div className="card" style={{ marginBottom: '16px', padding: '12px 14px' }}>
          <div style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '8px' }}>
            Deuda pendiente por proveedor (clic para filtrar y ver su próximo vencimiento)
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {kpisPagos.deudaPorProveedor.map((pv) => {
              const activo = filtroProveedor === pv.proveedor;
              return (
                <button
                  key={pv.proveedor}
                  type="button"
                  className={`btn btn-sm ${activo ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    if (activo) {
                      setFiltroProveedor('todos');
                    } else {
                      setFiltroProveedor(pv.proveedor);
                      if (pv.proximoVto) {
                        setMes(mesDeISO(pv.proximoVto));
                        setDiaSeleccionado(pv.proximoVto);
                      }
                    }
                  }}
                >
                  <Building2 size={13} />
                  <span>{pv.proveedor}:</span>
                  <strong className="mono">{formatearMonto(pv.saldo, 'USD')}</strong>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Filtros de agenda de pagos a TTOO */}
      <div className="card" style={{ marginBottom: '16px' }}>
            <div className="card-header" style={{ flexWrap: 'wrap', gap: '10px' }}>
              <div className="card-title-group">
                <div className="card-icon"><Filter size={18} /></div>
                <div>
                  <h3 className="card-title">Organizar agenda de pagos a TTOO</h3>
                  <p className="card-subtitle">
                    {gruposListaCalendario.reduce((s, g) => s + g.cantidad, 0)} obligación(es)
                    {diaSeleccionado ? ` · Día ${formatFechaLarga(diaSeleccionado)}` : ''}
                  </p>
                </div>
              </div>
              {hayFiltrosActivos && (
                <button className="btn btn-secondary btn-sm" onClick={limpiarFiltros}>
                  Limpiar filtros
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', marginBottom: '12px' }}>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Período:</span>
                {[
                  { value: 'todos', label: 'Todos' },
                  { value: 'semana', label: 'Esta semana' },
                  { value: 'mes', label: 'Este mes' }
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`btn btn-sm ${rangoPeriodo === opt.value ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setRangoPeriodo(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Estado:</span>
                {[
                  { value: 'todos', label: 'Todos' },
                  { value: 'pendiente', label: 'Pendiente' },
                  { value: 'parcial', label: 'Parcial' },
                  { value: 'vencido', label: 'Vencido' },
                  { value: 'pagado', label: 'Pagado' }
                ].map((est) => (
                  <button
                    key={est.value}
                    type="button"
                    className={`btn btn-sm ${filtroEstado === est.value ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setFiltroEstado(est.value)}
                  >
                    {est.label}
                  </button>
                ))}
              </div>
              {diaSeleccionado && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: 'rgba(13, 148, 136, 0.14)', color: '#0f766e', border: '1px solid rgba(13, 148, 136, 0.3)' }}
                  onClick={() => setDiaSeleccionado(null)}
                >
                  Día: {formatFechaLarga(diaSeleccionado)} ×
                </button>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', alignItems: 'end' }}>
              <div>
                <label className="form-label"><Search size={12} /> Buscar ticket, proveedor, cliente o servicio</label>
                <input
                  className="input-field"
                  type="text"
                  placeholder="Ej: TK-2026, Aero, Cancún... (Enter va a próx. pago)"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && proximoPagoCoincidente) {
                      irAProximoPago(proximoPagoCoincidente);
                    }
                  }}
                />
              </div>
              <div>
                <label className="form-label">Proveedor</label>
                <select
                  className="select-field"
                  value={filtroProveedor}
                  onChange={(e) => {
                    const prov = e.target.value;
                    setFiltroProveedor(prov);
                    if (prov !== 'todos') {
                      const prox = agenda
                        .filter((p) => p.proveedor === prov && p.estado !== 'Pagado' && (Number(p.saldo) || 0) > 0.005 && p.fechaVencimiento)
                        .sort((a, b) => a.fechaVencimiento.localeCompare(b.fechaVencimiento))[0];
                      if (prox) irAProximoPago(prox);
                    }
                  }}
                >
                  <option value="todos">Todos los proveedores</option>
                  {proveedores.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              {proximoPagoCoincidente && (
                <div>
                  <button type="button" className="btn btn-primary btn-sm" style={{ width: '100%' }} onClick={() => irAProximoPago(proximoPagoCoincidente)}>
                    <CalendarClock size={14} /> Ir a próx. pago ({formatFechaLarga(proximoPagoCoincidente.fechaVencimiento)})
                  </button>
                </div>
              )}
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
                    Marcar como pagado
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

      {/* Resumen numérico del día seleccionado + relación con cobros de clientes */}
      <div
            className="card"
            style={{
              marginBottom: '16px',
              padding: '12px 16px',
              background: diaSeleccionado ? 'rgba(13, 148, 136, 0.05)' : undefined,
              borderColor: diaSeleccionado ? 'rgba(13, 148, 136, 0.35)' : undefined
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', color: '#0f766e' }}>
                  {diaSeleccionado ? `Resumen de pagos · ${formatFechaLarga(diaSeleccionado)}` : `Resumen de pagos de hoy · ${formatFechaLarga(hoy)}`}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  {diaSeleccionado
                    ? `${resumenDia.cantidad} obligación(es) con proveedores en la fecha elegida`
                    : 'Hacé clic en cualquier día del calendario semáforo para ver su detalle y clientes a cobrar'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '18px', flexWrap: 'wrap', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Total programado</div>
                  <strong className="mono" style={{ fontSize: '1rem' }}>{formatearMonto(resumenDia.totalProgramado, 'USD')}</strong>
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Ya pagado</div>
                  <strong className="mono" style={{ fontSize: '1rem', color: 'var(--success)' }}>{formatearMonto(resumenDia.pagado, 'USD')}</strong>
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>A pagar ese día</div>
                  <strong className="mono" style={{ fontSize: '1.08rem', color: resumenDia.aPagar > 0 ? 'var(--danger)' : 'var(--success)' }}>
                    {formatearMonto(resumenDia.aPagar, 'USD')}
                  </strong>
                </div>
              </div>
            </div>

            {/* Relación directa: qué clientes hay que cobrar para fondear los pagos a proveedores de este día */}
            {resumenDia.cantidad > 0 && (
              <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border)' }}>
                {resumenDia.clientesACobrar.length === 0 ? (
                  <div style={{ fontSize: '0.8rem', color: 'var(--success)', fontWeight: 600 }}>
                    Clientes vinculados a los pagos de este día: todos saldados al 100%.
                  </div>
                ) : (
                  <div>
                    <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#b45309', marginBottom: '6px' }}>
                      Clientes a cobrar relacionados con lo que vence el {formatFechaLarga(fechaResumenDia)}:
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      {resumenDia.clientesACobrar.map((cli) => (
                        <div
                          key={cli.cotizacionId}
                          style={{
                            fontSize: '0.78rem',
                            padding: '5px 10px',
                            borderRadius: '8px',
                            background: 'rgba(245, 158, 11, 0.1)',
                            border: '1px solid rgba(245, 158, 11, 0.3)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            flexWrap: 'wrap'
                          }}
                        >
                          {cli.codigoTicket && <span className="badge badge-neutral mono">{cli.codigoTicket}</span>}
                          <button className="jf-link" onClick={() => onAbrirFicha?.(cli.cotizacionId, 'cobros')}>
                            {cli.cliente}
                          </button>
                          <span>debe</span>
                          <strong className="mono" style={{ color: '#b91c1c' }}>{formatearMonto(cli.saldoCliente, 'USD')}</strong>
                          {cli.proximaCuota?.fecha && (
                            <span style={{ color: 'var(--text-muted)' }}>
                              ({cli.proximaCuota.concepto} · vto {cli.proximaCuota.fecha.split('-').reverse().join('/')})
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="cal-layout" style={{ marginBottom: '18px' }}>
            <div className="card">
              <CalendarioMensual
                mes={mes}
                onCambiarMes={cambiarMes}
                eventos={eventos}
                diaSeleccionado={diaSeleccionado}
                onSeleccionarDia={(d) => setDiaSeleccionado((prev) => (prev === d ? null : d))}
                moneda={monedaCalendario}
              />
            </div>

            <div style={{ minWidth: 0 }}>
              {gruposListaCalendario.length === 0 ? (
                <div className="card">
                  <div className="empty-state">
                    <div className="empty-state-icon"><Wallet size={24} /></div>
                    <h3>
                      {diaSeleccionado
                        ? `Sin pagos a proveedores para el ${formatFechaLarga(diaSeleccionado)}`
                        : 'Sin pagos en este período'}
                    </h3>
                    <p>
                      {diaSeleccionado
                        ? 'Hacé clic en otro día del calendario o volvé a ver toda la agenda.'
                        : 'Probá cambiando el período o quitando algún filtro.'}
                    </p>
                    {diaSeleccionado && (
                      <button className="btn btn-secondary btn-sm" style={{ marginTop: '10px' }} onClick={() => setDiaSeleccionado(null)}>
                        Ver todos los días
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                gruposListaCalendario.map((grupo) => (
                  <div className="card" key={grupo.fecha} style={{ marginBottom: '14px' }}>
                    <div className="card-header">
                      <div className="card-title-group">
                        <div className="card-icon"><CalendarClock size={18} /></div>
                        <div>
                          <h3 className="card-title">
                            {grupo.fecha === 'sin-fecha' ? 'Sin fecha de vencimiento' : formatFechaLarga(grupo.fecha)}
                          </h3>
                          <p className="card-subtitle">
                            {grupo.cantidad} obligación(es) · a pagar {formatearMonto(grupo.saldo, 'USD')}
                          </p>
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {grupo.items.map((p) => {
                        const pagado = p.estado === 'Pagado' || (Number(p.saldo) || 0) <= 0.005;
                        const vencido = !pagado && Boolean(p.fechaVencimiento && p.fechaVencimiento < hoy);
                        const cobroCli = p.cotizacionId ? cobrosPorCotizacion.get(p.cotizacionId) : null;
                        const etiqueta = etiquetaEstado(p, hoy);
                        return (
                          <div key={p.clave} className="row-soft" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {/* Fila 1: Ticket + Proveedor + Estado + Botón Pagar siempre visible */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap' }}>
                              <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                  {(p.codigoTicket || p.cotizacionId) && (
                                    <span className="badge badge-neutral mono" style={{ fontSize: '0.72rem' }}>
                                      {p.codigoTicket || String(p.cotizacionId).replace(/^COT-/, 'TK-')}
                                    </span>
                                  )}
                                  <strong>{p.proveedor || 'Sin proveedor'}</strong>
                                  {p.reprogramado && (
                                    <span className="badge badge-warning" style={{ fontSize: '0.7rem' }}>Trasladado</span>
                                  )}
                                </div>
                                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                                  {p.concepto} · {p.cotizacionId ? (
                                    <button className="jf-link" onClick={() => onAbrirFicha?.(p.cotizacionId, 'pagos')}>
                                      {p.cliente}
                                    </button>
                                  ) : p.cliente}
                                </div>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                                <span className={`badge ${etiqueta.badge}`}>{etiqueta.texto}</span>
                                {!pagado && (
                                  <button className="btn btn-primary btn-sm" onClick={() => setPagoActivo(p)}>
                                    <CreditCard size={13} /> Marcar como pagado
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Fila 2: Monto a pagar hoy + Relación con cobro del cliente */}
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '8px',
                                flexWrap: 'wrap',
                                padding: '8px 10px',
                                borderRadius: '8px',
                                background: pagado
                                  ? 'rgba(16, 185, 129, 0.08)'
                                  : vencido
                                    ? 'rgba(220, 38, 38, 0.06)'
                                    : 'rgba(13, 148, 136, 0.06)',
                                border: '1px solid var(--border)'
                              }}
                            >
                              <div style={{ fontSize: '0.78rem' }}>
                                {cobroCli ? (
                                  cobroCli.saldo <= 0.005 ? (
                                    <span style={{ color: 'var(--success)', fontWeight: 600 }}>
                                      Cobro cliente: Saldado al 100%
                                    </span>
                                  ) : (
                                    <span style={{ color: '#b45309' }}>
                                      Cobro cliente pendiente: <strong className="mono">{formatearMonto(cobroCli.saldo, 'USD')}</strong>
                                      {cobroCli.proximaCuota?.fecha && (
                                        <span style={{ color: 'var(--text-muted)' }}>
                                          {' '}({cobroCli.proximaCuota.concepto} · vto {cobroCli.proximaCuota.fecha.split('-').reverse().join('/')})
                                        </span>
                                      )}
                                    </span>
                                  )
                                ) : (
                                  <span style={{ color: 'var(--text-muted)' }}>Obligación manual / sin cliente vinculado</span>
                                )}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                  {pagado ? 'Pagado:' : 'A pagar TTOO:'}
                                </span>
                                <strong className="mono" style={{ fontSize: '0.95rem', color: pagado ? 'var(--success)' : vencido ? '#b91c1c' : 'var(--text-main)' }}>
                                  {formatearMonto(pagado ? p.montoTotal : p.saldo, p.moneda)}
                                </strong>
                                {vencido && (
                                  <button
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => trasladarPagoAFecha(p, hoy, 'Trasladado a hoy desde agenda')}
                                  >
                                    <ArrowRight size={12} /> A hoy
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Fila 3: Resumen económico TTOO */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              <span>Total TTOO: <strong className="mono" style={{ color: 'var(--text-secondary)' }}>{formatearMonto(p.montoTotal, p.moneda)}</strong></span>
                              <span>Pagado: <strong className="mono" style={{ color: 'var(--success)' }}>{formatearMonto(p.pagado, p.moneda)}</strong></span>
                              <span>Falta pagar: <strong className="mono" style={{ color: p.saldo > 0 ? 'var(--danger)' : 'var(--success)' }}>{formatearMonto(Math.max(p.saldo, 0), p.moneda)}</strong></span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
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
