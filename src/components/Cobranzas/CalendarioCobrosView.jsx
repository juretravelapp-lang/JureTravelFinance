// CalendarioCobrosView.jsx - Cuentas a cobrar a clientes.
//
// Organiza la agenda de cobranza (semana / mes / todos), permite filtrar y
// ordenar los viajes por fecha, valor, destino o cliente, y registra pagos con:
//   · un número de operación que cubre el paquete,
//   · pagos parciales por servicio (vuelo, hotel, traslado...) en distintas
//     monedas, con equivalente opcional para imputar al saldo,
//   · pagos generales "a cuenta" que se reparten FIFO entre los viajes,
//   · nota libre y marca "en caja".
// El historial agrupa las líneas de un mismo comprobante y muestra a qué se
// aplicó cada pago.

import React, { useMemo, useState } from 'react';
import {
  HandCoins, Users, ArrowDownCircle, CalendarClock,
  Plus, CreditCard, Trash2, Search, ReceiptText, Wallet, ChevronDown,
  CalendarDays, Filter, CheckCircle2, AlertTriangle, ArrowRight
} from 'lucide-react';
import CalendarioMensual from '../Calendario/CalendarioMensual';
import RegistrarCobroModal from './RegistrarCobroModal';
import ConfirmDialog from '../Common/ConfirmDialog';
import {
  derivarCobrosDesdeCotizaciones,
  imputarPagosPorViaje,
  resumenFinanciero,
  cobrosParaAgenda,
  agruparCobrosPorFecha,
  rangoAgenda,
  estadoSemaforo,
  estadoCobroSimple,
  totalesPagosPorMoneda
} from '../../services/cobroService';
import { formatearMonto, formatFechaLarga, mesDeISO, hoyISO, diasHasta } from '../../services/calendarioService';
import { recalcularCuotas, aplicacionesDesdePagos, reprogramarCuota, guardarPlanes } from '../../services/planCobroService';

const ESTADOS_AGENDA = [
  { value: '', label: 'Todos los estados' },
  { value: 'pendiente', label: 'Pendiente' },
  { value: 'parcial', label: 'Pago parcial' },
  { value: 'cobrado', label: 'Cobrado' },
  { value: 'vencido', label: 'Vencido' }
];

/** Agrupa los registros de pago por operación/comprobante para el historial. */
function agruparHistorial(pagos = []) {
  const mapa = new Map();
  pagos.forEach((pago) => {
    const clave = pago.grupoPagoId || pago.id;
    if (!mapa.has(clave)) {
      mapa.set(clave, {
        id: clave,
        fecha: pago.fecha,
        cliente: pago.cliente,
        numeroOperacion: pago.numeroOperacion || '',
        medio: pago.medio || '',
        enCaja: pago.enCaja !== false,
        nota: pago.nota || '',
        pagos: []
      });
    }
    mapa.get(clave).pagos.push(pago);
  });
  return [...mapa.values()].sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
}

export default function CalendarioCobrosView({
  cotizaciones = [],
  pagosClientes = [],
  planesCobro = [],
  onGuardarPlanes,
  onRegistrarCobroCliente,
  onRegistrarCobrosClientesLote,
  onEliminarCobroCliente,
  onAbrirFicha
}) {
  const cobros = useMemo(() => derivarCobrosDesdeCotizaciones(cotizaciones), [cotizaciones]);
  const cobrosImputados = useMemo(() => imputarPagosPorViaje(cobros, pagosClientes), [cobros, pagosClientes]);
  const resumen = useMemo(() => resumenFinanciero(cobros, pagosClientes), [cobros, pagosClientes]);
  const clientesUnicos = useMemo(
    () => [...new Set((cobros || []).map((c) => c.cliente))].sort((a, b) => a.localeCompare(b)),
    [cobros]
  );
  const monedaGeneral = cobros[0]?.moneda || 'USD';

  const hoy = hoyISO();
  const [vista, setVista] = useState('agenda');
  const [rango, setRango] = useState('todos');
  const [filtros, setFiltros] = useState({
    cliente: '', estado: '', destino: ''
  });
  const [mesCalendario, setMesCalendario] = useState(() => mesDeISO(hoy));
  const [diaSeleccionado, setDiaSeleccionado] = useState(null);
  const [mostrarCalendario, setMostrarCalendario] = useState(true);
  const [reprogramandoKey, setReprogramandoKey] = useState(null);
  const [fechaReprogramacion, setFechaReprogramacion] = useState(hoy);

  const rangoActual = useMemo(() => rangoAgenda(rango, hoy), [rango, hoy]);

  const cuotasPorVenta = useMemo(() => {
    const mapa = new Map();
    (planesCobro || []).forEach((plan) => {
      if (!plan?.ventaId || !Array.isArray(plan.cuotas)) return;
      const apps = aplicacionesDesdePagos(pagosClientes, plan.ventaId);
      const activas = recalcularCuotas(plan.cuotas, apps)
        .filter((cuota) => cuota.estado !== 'dividida' && cuota.estado !== 'cancelada')
        .map((cuota) => ({ ...cuota, planId: plan.id }));
      if (activas.length > 0) mapa.set(plan.ventaId, activas);
    });
    return mapa;
  }, [planesCobro, pagosClientes]);

  // Enriquece cada cobro con la fecha de su próxima cuota pendiente (si tiene plan)
  // para que los filtros por período, estado y calendario funcionen sobre fechas reales de cobro.
  const cobrosConPlan = useMemo(() => {
    return cobrosImputados.map((c) => {
      const cuotasPlan = cuotasPorVenta.get(c.cotizacionId) || [];
      const pendientes = cuotasPlan
        .filter((cuo) => cuo.estado !== 'pagada' && Number(cuo.saldoPendiente) > 0.005)
        .sort((a, b) => (a.fechaPactada || a.fechaVencimiento || '').localeCompare(b.fechaPactada || b.fechaVencimiento || ''));
      const proximaFecha = pendientes[0]
        ? (pendientes[0].fechaPactada || pendientes[0].fechaVencimiento || c.fechaReferencia)
        : (cuotasPlan[0]?.fechaPactada || cuotasPlan[0]?.fechaVencimiento || c.fechaReferencia);
      const fechasCuotas = cuotasPlan
        .map((cuo) => cuo.fechaPactada || cuo.fechaVencimiento)
        .filter(Boolean);
      return {
        ...c,
        fechaReferencia: proximaFecha,
        fechasCuotas
      };
    });
  }, [cobrosImputados, cuotasPorVenta]);

  const coincideFiltrosBase = useMemo(() => {
    const q = filtros.destino.trim().toLowerCase();
    return (c) => {
      if (filtros.cliente && (c.cliente || 'Sin cliente') !== filtros.cliente) return false;
      if (filtros.estado && estadoCobroSimple(c, hoy) !== filtros.estado) return false;
      if (q) {
        const texto = `${c.codigoTicket || ''} ${c.cotizacionId || ''} ${c.cliente || ''} ${c.concepto || ''}`.toLowerCase();
        if (!texto.includes(q)) return false;
      }
      return true;
    };
  }, [filtros, hoy]);

  const cobrosBaseFiltrados = useMemo(
    () => cobrosConPlan.filter(coincideFiltrosBase),
    [cobrosConPlan, coincideFiltrosBase]
  );

  const proximaCuotaCoincidente = useMemo(() => {
    if (!filtros.cliente && !filtros.destino.trim()) return null;
    const pendientes = cobrosBaseFiltrados
      .filter((c) => Number(c.saldo) > 0.005 && c.fechaReferencia)
      .sort((a, b) => a.fechaReferencia.localeCompare(b.fechaReferencia));
    return pendientes[0] || null;
  }, [cobrosBaseFiltrados, filtros.cliente, filtros.destino]);

  const irAProximaCuota = (objetivo = proximaCuotaCoincidente) => {
    if (!objetivo?.fechaReferencia) return;
    setMesCalendario(mesDeISO(objetivo.fechaReferencia));
    setDiaSeleccionado(objetivo.fechaReferencia);
    setMostrarCalendario(true);
  };

  const agenda = useMemo(() => {
    if (diaSeleccionado) {
      const listaDia = [];
      cobrosBaseFiltrados.forEach((c) => {
        const cuotasPlan = cuotasPorVenta.get(c.cotizacionId) || [];
        const cuotasEseDia = cuotasPlan.filter(
          (cuo) => (cuo.fechaPactada || cuo.fechaVencimiento) === diaSeleccionado
        );
        if (cuotasEseDia.length > 0) {
          cuotasEseDia.forEach((cuo) => {
            listaDia.push({
              ...c,
              clave: `${c.clave}::${cuo.id}`,
              fechaReferencia: diaSeleccionado,
              cuotaDelDia: cuo
            });
          });
        } else if (cuotasPlan.length === 0 && c.fechaReferencia === diaSeleccionado) {
          listaDia.push(c);
        }
      });
      return listaDia;
    }
    return cobrosParaAgenda(cobrosBaseFiltrados, {
      rango,
      fecha: hoy,
      orden: 'fecha'
    });
  }, [cobrosBaseFiltrados, cuotasPorVenta, rango, hoy, diaSeleccionado]);

  const hayFiltrosActivos = Boolean(
    rango !== 'todos' ||
    filtros.cliente ||
    filtros.estado ||
    filtros.destino.trim() ||
    diaSeleccionado
  );

  const limpiarFiltros = () => {
    setRango('todos');
    setFiltros({ cliente: '', estado: '', destino: '' });
    setDiaSeleccionado(null);
  };

  const gruposAgenda = useMemo(() => agruparCobrosPorFecha(agenda), [agenda]);
  const monedasEnAgenda = useMemo(() => [...new Set(agenda.map((c) => c.moneda || 'USD'))], [agenda]);

  const kpisCobranza = useMemo(() => {
    const out = { hoy: 0, semana: 0, quincena: 0, mes: 0, vencido: 0 };
    cobrosImputados.forEach((c) => {
      const cuotasPlan = cuotasPorVenta.get(c.cotizacionId);
      if (cuotasPlan && cuotasPlan.length > 0) {
        cuotasPlan.forEach((cuo) => {
          const saldo = Math.max(Number(cuo.saldoPendiente) || 0, 0);
          if (cuo.estado === 'pagada' || saldo <= 0.005) return;
          const d = diasHasta(cuo.fechaPactada || cuo.fechaVencimiento, hoy);
          if (d === null) return;
          if (d < 0) out.vencido += saldo;
          if (d === 0) out.hoy += saldo;
          if (d >= 0 && d <= 7) out.semana += saldo;
          if (d >= 0 && d <= 15) out.quincena += saldo;
          if (d >= 0 && d <= 30) out.mes += saldo;
        });
      } else {
        const saldo = Math.max(Number(c.saldo) || 0, 0);
        if (saldo <= 0.005) return;
        const d = diasHasta(c.fechaReferencia, hoy);
        if (d === null) return;
        if (d < 0) out.vencido += saldo;
        if (d === 0) out.hoy += saldo;
        if (d >= 0 && d <= 7) out.semana += saldo;
        if (d >= 0 && d <= 15) out.quincena += saldo;
        if (d >= 0 && d <= 30) out.mes += saldo;
      }
    });
    return out;
  }, [cobrosImputados, cuotasPorVenta, hoy]);

  const fechaResumenDia = diaSeleccionado || hoy;
  const resumenDia = useMemo(() => {
    let aCobrar = 0;
    let cobrado = 0;
    let totalProgramado = 0;
    let cantidad = 0;
    cobrosBaseFiltrados.forEach((c) => {
      const cuotasPlan = cuotasPorVenta.get(c.cotizacionId);
      if (cuotasPlan && cuotasPlan.length > 0) {
        cuotasPlan
          .filter((cuo) => (cuo.fechaPactada || cuo.fechaVencimiento) === fechaResumenDia)
          .forEach((cuo) => {
            const imp = Number(cuo.importe) || 0;
            const sal = Math.max(Number(cuo.saldoPendiente) || 0, 0);
            const pag = Math.max(imp - sal, Number(cuo.importeCobrado) || 0);
            totalProgramado += imp;
            aCobrar += sal;
            cobrado += pag;
            cantidad += 1;
          });
      } else if (c.fechaReferencia === fechaResumenDia) {
        totalProgramado += Number(c.montoTotal) || 0;
        aCobrar += Math.max(Number(c.saldo) || 0, 0);
        cobrado += Number(c.pagado) || 0;
        cantidad += 1;
      }
    });
    return { aCobrar, cobrado, totalProgramado, cantidad };
  }, [cobrosBaseFiltrados, cuotasPorVenta, fechaResumenDia]);
  const totalAgendaPorMoneda = useMemo(() => {
    const totales = {};
    agenda.forEach((c) => {
      const moneda = c.moneda || 'USD';
      totales[moneda] = (totales[moneda] || 0) + Math.max(Number(c.saldo) || 0, 0);
    });
    return totales;
  }, [agenda]);

  const eventosCalendario = useMemo(() => {
    const lista = [];
    cobrosBaseFiltrados.forEach((c) => {
      const cuotasPlan = cuotasPorVenta.get(c.cotizacionId);
      if (cuotasPlan && cuotasPlan.length > 0) {
        cuotasPlan.forEach((cuota) => {
          const fecha = String(cuota.fechaPactada || cuota.fechaVencimiento || c.fechaReferencia || '').slice(0, 10);
          if (!fecha) return;
          const saldo = Math.max(Number(cuota.saldoPendiente) || 0, 0);
          const nivel =
            cuota.estado === 'pagada' || saldo <= 0.005
              ? 'pagado'
              : fecha < hoy
                ? 'vencido'
                : fecha === hoy
                  ? 'hoy'
                  : 'proximo';
          lista.push({
            fecha,
            monto: saldo,
            importeTotal: Number(cuota.importe) || saldo,
            nivel
          });
        });
      } else {
        const fecha = String(c.fechaReferencia || '').slice(0, 10);
        if (!fecha) return;
        const saldo = Math.max(Number(c.saldo) || 0, 0);
        lista.push({
          fecha,
          monto: saldo,
          importeTotal: Number(c.montoTotal) || saldo,
          nivel: saldo <= 0.005 ? 'pagado' : fecha < hoy ? 'vencido' : fecha === hoy ? 'hoy' : 'proximo'
        });
      }
    });
    return lista;
  }, [cobrosBaseFiltrados, cuotasPorVenta, hoy]);

  const cuotasVencidas = useMemo(() => {
    const lista = [];
    cobrosBaseFiltrados.forEach((c) => {
      const cuotasPlan = cuotasPorVenta.get(c.cotizacionId);
      if (!cuotasPlan || cuotasPlan.length === 0) return;
      cuotasPlan.forEach((cuota) => {
        if (cuota.estado === 'pagada' || cuota.saldoPendiente <= 0.005) return;
        const fecha = cuota.fechaPactada || cuota.fechaVencimiento;
        if (!fecha || fecha >= hoy) return;
        lista.push({
          ...c,
          clave: `${c.clave}::${cuota.id}`,
          planId: cuota.planId,
          cuotaId: cuota.id,
          cuotaNumero: cuota.numero,
          cuotaConcepto: cuota.concepto || `Cuota ${cuota.numero}`,
          concepto: `${cuota.concepto || `Cuota ${cuota.numero}`} · ${c.concepto}`,
          fechaProgramada: fecha,
          fechaOriginal: cuota.fechaOriginal || null,
          motivo: cuota.motivo || '',
          saldo: cuota.saldoPendiente,
          montoCuota: cuota.importe
        });
      });
    });
    return lista.sort((a, b) => a.fechaProgramada.localeCompare(b.fechaProgramada));
  }, [cobrosImputados, cuotasPorVenta, hoy]);

  const trasladarCuotaAFecha = (planId, cuotaId, nuevaFecha, motivo = 'Trasladada por atraso o feriado') => {
    if (!nuevaFecha || !cuotaId) return;
    const next = (planesCobro || []).map((plan) => {
      if (planId && plan.id !== planId) return plan;
      if (!Array.isArray(plan.cuotas) || !plan.cuotas.some((c) => c.id === cuotaId)) return plan;
      return {
        ...plan,
        cuotas: plan.cuotas.map((c) => (c.id === cuotaId ? reprogramarCuota(c, nuevaFecha, motivo) : c))
      };
    });
    guardarPlanes(next);
    onGuardarPlanes?.(next);
    setReprogramandoKey(null);
    setDiaSeleccionado(nuevaFecha);
    setMesCalendario(mesDeISO(nuevaFecha));
  };

  const trasladarTodasVencidasAHoy = () => {
    if (cuotasVencidas.length === 0) return;
    const ids = new Set(cuotasVencidas.map((v) => v.cuotaId));
    const next = (planesCobro || []).map((plan) => {
      if (!Array.isArray(plan.cuotas) || !plan.cuotas.some((c) => ids.has(c.id))) return plan;
      return {
        ...plan,
        cuotas: plan.cuotas.map((c) =>
          ids.has(c.id) ? reprogramarCuota(c, hoy, 'Trasladada a hoy en lote desde calendario') : c
        )
      };
    });
    guardarPlanes(next);
    onGuardarPlanes?.(next);
    setReprogramandoKey(null);
    setDiaSeleccionado(hoy);
    setMesCalendario(mesDeISO(hoy));
  };

  const balancePorCliente = useMemo(() => clientesUnicos.map((cliente) => {
    const viajes = cobrosImputados.filter((c) => c.cliente === cliente);
    const ventas = viajes.reduce((a, c) => a + (Number(c.montoTotal) || 0), 0);
    const cobrado = viajes.reduce((a, c) => a + (Number(c.pagado) || 0), 0);
    return { cliente, ventas, cobrado, saldo: Math.max(ventas - cobrado, 0), viajes };
  }), [cobrosImputados, clientesUnicos]);

  /* ---------------- Modal de registro de pago ---------------- */
  const [modalPago, setModalPago] = useState({ abierto: false, cobro: null, clave: 0 });
  const abrirModalPago = (cobro = null) =>
    setModalPago((prev) => ({ abierto: true, cobro, clave: prev.clave + 1 }));

  const registrarPagos = (pagos = []) => {
    if (typeof onRegistrarCobrosClientesLote === 'function') {
      onRegistrarCobrosClientesLote(pagos);
    } else {
      pagos.forEach((pago) => onRegistrarCobroCliente(pago));
    }
  };

  /* ---------------- Historial por cliente ---------------- */
  const [clienteHistorial, setClienteHistorial] = useState('');
  const historial =
    clienteHistorial === '__todos__' ? pagosClientes : pagosClientes.filter((p) => p.cliente === clienteHistorial);
  const gruposHistorial = useMemo(() => agruparHistorial(historial), [historial]);
  const totalesHistorial = useMemo(() => totalesPagosPorMoneda(historial), [historial]);

  const [grupoAEliminar, setGrupoAEliminar] = useState(null);
  const eliminarGrupo = (grupo) => setGrupoAEliminar(grupo);
  const confirmarEliminarGrupo = () => {
    (grupoAEliminar?.pagos || []).forEach((p) => onEliminarCobroCliente(p.id));
    setGrupoAEliminar(null);
  };

  return (
    <div>
      {/* Encabezado */}
      <div className="view-header" style={{ marginBottom: '18px', flexWrap: 'wrap', gap: '8px' }}>
        <div className="section-heading">
          <HandCoins size={16} />
          Cuentas a cobrar a clientes
        </div>
      </div>

      {/* Métricas globales de cobranza */}
      <div className="metrics-strip">
        <div className="metric-card highlight-profit">
          <div className="metric-label">A cobrar total (en la calle) <ArrowDownCircle size={15} /></div>
          <div className="metric-value">{formatearMonto(resumen.aCobrar, monedaGeneral)}</div>
          <div className="metric-sub">
            {resumen.cantidadPendientes} pendiente(s) · {resumen.cantidadParciales} parcial(es)
            {kpisCobranza.vencido > 0 && ` · vencido ${formatearMonto(kpisCobranza.vencido, monedaGeneral)}`}
          </div>
        </div>
        <div className="metric-card">
          <div className="metric-label"><Wallet size={15} /> Cobrado</div>
          <div className="metric-value" style={{ color: 'var(--success)' }}>
            {formatearMonto(resumen.cobrado, monedaGeneral)}
          </div>
          <div className="metric-sub">Ingresos registrados · {pagosClientes.length} pago(s)</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">En el día (hoy)</div>
          <div className="metric-value">{formatearMonto(kpisCobranza.hoy, monedaGeneral)}</div>
          <div className="metric-sub">{formatFechaLarga(hoy)}</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">En la semana (7 días)</div>
          <div className="metric-value">{formatearMonto(kpisCobranza.semana, monedaGeneral)}</div>
          <div className="metric-sub">Próximos 7 días</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">En la quincena (15 días)</div>
          <div className="metric-value">{formatearMonto(kpisCobranza.quincena, monedaGeneral)}</div>
          <div className="metric-sub">Próximos 15 días</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">En el mes (30 días)</div>
          <div className="metric-value">{formatearMonto(kpisCobranza.mes, monedaGeneral)}</div>
          <div className="metric-sub">Próximos 30 días</div>
        </div>
      </div>

      {/* Pestañas */}
      <div className="tabs-bar" style={{ display: 'flex', gap: '6px', marginBottom: '14px', flexWrap: 'wrap' }}>
        {[
          { value: 'agenda', label: 'Agenda de cobro', icon: CalendarDays },
          { value: 'caja', label: 'Caja por cliente', icon: Users },
          { value: 'historial', label: 'Historial de pagos', icon: ReceiptText }
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.value}
              className={`btn ${vista === tab.value ? 'btn-primary' : 'btn-secondary'} btn-sm`}
              onClick={() => setVista(tab.value)}
            >
              <Icon size={14} /> {tab.label}
            </button>
          );
        })}
      </div>

      {/* ---------------- VISTA AGENDA ---------------- */}
      {vista === 'agenda' && (
        <>
          <div className="card" style={{ marginBottom: '18px' }}>
            <div className="card-header" style={{ flexWrap: 'wrap', gap: '10px' }}>
              <div className="card-title-group">
                <div className="card-icon"><Filter size={18} /></div>
                <div>
                  <h3 className="card-title">Organizar agenda de cobranza</h3>
                  <p className="card-subtitle">
                    {agenda.length} operación(es) en {rangoActual.etiqueta}
                    {rangoActual.inicio ? ` (${rangoActual.inicio} → ${rangoActual.fin})` : ''}
                    {diaSeleccionado ? ` · Día ${formatFechaLarga(diaSeleccionado)}` : ''}
                    {monedasEnAgenda.length > 0 && ` · a cobrar ${monedasEnAgenda.map((m) => formatearMonto(totalAgendaPorMoneda[m] || 0, m)).join(' + ')}`}
                  </p>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                {hayFiltrosActivos && (
                  <button className="btn btn-secondary btn-sm" onClick={limpiarFiltros}>
                    Limpiar filtros
                  </button>
                )}
                <button className="btn btn-secondary btn-sm" onClick={() => setMostrarCalendario((v) => !v)}>
                  <CalendarClock size={14} /> {mostrarCalendario ? 'Ocultar calendario' : 'Ver calendario'}
                  <ChevronDown size={13} style={{ transform: mostrarCalendario ? 'rotate(180deg)' : 'none' }} />
                </button>
              </div>
            </div>

            {/* Píldoras rápidas de período y estado */}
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
                    className={`btn btn-sm ${rango === opt.value ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setRango(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Estado:</span>
                {ESTADOS_AGENDA.map((est) => (
                  <button
                    key={est.value || 'all'}
                    type="button"
                    className={`btn btn-sm ${filtros.estado === est.value ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setFiltros((f) => ({ ...f, estado: est.value }))}
                  >
                    {est.value === '' ? 'Todos' : est.label}
                  </button>
                ))}
              </div>
              {diaSeleccionado && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: 'rgba(13, 148, 136, 0.14)', color: '#0f766e', border: '1px solid rgba(13, 148, 136, 0.3)' }}
                  onClick={() => setDiaSeleccionado(null)}
                  title="Quitar filtro del día seleccionado"
                >
                  Día: {formatFechaLarga(diaSeleccionado)} ×
                </button>
              )}
            </div>

            {/* Buscador unificado + selector de cliente con salto a próxima cuota */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', alignItems: 'end' }}>
              <div>
                <label className="form-label"><Search size={12} /> Buscar por ticket, cliente o destino</label>
                <input
                  className="input-field"
                  type="text"
                  placeholder="Ej: TK-2026, Cancún, López... (Enter va a próx. cuota)"
                  value={filtros.destino}
                  onChange={(e) => setFiltros((f) => ({ ...f, destino: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && proximaCuotaCoincidente) {
                      irAProximaCuota(proximaCuotaCoincidente);
                    }
                  }}
                />
              </div>
              <div>
                <label className="form-label">Cliente</label>
                <select
                  className="select-field"
                  value={filtros.cliente}
                  onChange={(e) => {
                    const cli = e.target.value;
                    setFiltros((f) => ({ ...f, cliente: cli }));
                    if (cli) {
                      const prox = cobrosConPlan
                        .filter((c) => (c.cliente || 'Sin cliente') === cli && Number(c.saldo) > 0.005 && c.fechaReferencia)
                        .sort((a, b) => a.fechaReferencia.localeCompare(b.fechaReferencia))[0];
                      if (prox) irAProximaCuota(prox);
                    }
                  }}
                >
                  <option value="">Todos los clientes</option>
                  {clientesUnicos.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              {proximaCuotaCoincidente && (
                <div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ width: '100%' }}
                    onClick={() => irAProximaCuota(proximaCuotaCoincidente)}
                  >
                    <CalendarClock size={14} /> Ir a próx. cuota ({formatFechaLarga(proximaCuotaCoincidente.fechaReferencia)})
                  </button>
                </div>
              )}
            </div>
            {cuotasVencidas.length > 0 && (
              <div
                style={{
                  marginTop: '14px',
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
                        Cuotas vencidas sin cobrar ({cuotasVencidas.length})
                      </strong>
                      <div style={{ fontSize: '0.8rem', color: '#7f1d1d' }}>
                        Pagos atrasados o vencidos en feriado/fin de semana. Trasladalos al día de hoy para no perder el cobro.
                      </div>
                    </div>
                  </div>
                  <button className="btn btn-primary btn-sm" onClick={trasladarTodasVencidasAHoy}>
                    <ArrowRight size={14} /> Trasladar todas a hoy
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {cuotasVencidas.map((v) => (
                    <div
                      key={v.clave}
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
                          {v.codigoTicket && <span className="badge badge-neutral mono">{v.codigoTicket}</span>}
                          <button className="jf-link" onClick={() => onAbrirFicha?.(v.cotizacionId, 'cobros')}>
                            {v.cliente}
                          </button>
                          <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{v.concepto}</span>
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#b91c1c', marginTop: '2px' }}>
                          Vencía el {v.fechaProgramada.split('-').reverse().join('/')}
                          {v.fechaOriginal && v.fechaOriginal !== v.fechaProgramada && (
                            <span style={{ color: 'var(--text-muted)', marginLeft: '6px' }}>
                              (original {v.fechaOriginal.split('-').reverse().join('/')})
                            </span>
                          )}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <strong className="mono" style={{ color: '#991b1b' }}>{formatearMonto(v.saldo, v.moneda)}</strong>
                        <button className="btn btn-primary btn-sm" onClick={() => abrirModalPago(v)}>
                          Cobrar
                        </button>
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => trasladarCuotaAFecha(v.planId, v.cuotaId, hoy, 'Trasladada a hoy por vencimiento')}
                        >
                          <ArrowRight size={13} /> Trasladar a hoy
                        </button>
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            const key = `venc-${v.clave}`;
                            setReprogramandoKey(reprogramandoKey === key ? null : key);
                            setFechaReprogramacion(hoy);
                          }}
                        >
                          Otra fecha
                        </button>
                      </div>
                      {reprogramandoKey === `venc-${v.clave}` && (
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
                            onClick={() => trasladarCuotaAFecha(v.planId, v.cuotaId, fechaReprogramacion, 'Reprogramada desde vencimientos')}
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
          </div>

          {/* Resumen del día seleccionado (entre filtros y calendario) */}
          <div
            className="card"
            style={{
              marginBottom: '16px',
              padding: '12px 16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '14px',
              background: diaSeleccionado ? 'rgba(13, 148, 136, 0.05)' : undefined,
              borderColor: diaSeleccionado ? 'rgba(13, 148, 136, 0.35)' : undefined
            }}
          >
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', color: '#0f766e' }}>
                {diaSeleccionado ? `Resumen del día · ${formatFechaLarga(diaSeleccionado)}` : `Resumen de hoy · ${formatFechaLarga(hoy)}`}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {diaSeleccionado
                  ? `${resumenDia.cantidad} cuota(s) / compromiso(s) en la fecha elegida`
                  : 'Hacé clic en cualquier día del calendario para ver su resumen y filtrar la grilla'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '18px', flexWrap: 'wrap', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Total programado</div>
                <strong className="mono" style={{ fontSize: '1rem' }}>{formatearMonto(resumenDia.totalProgramado, monedaGeneral)}</strong>
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Ya cobrado</div>
                <strong className="mono" style={{ fontSize: '1rem', color: 'var(--success)' }}>{formatearMonto(resumenDia.cobrado, monedaGeneral)}</strong>
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>A cobrar ese día</div>
                <strong className="mono" style={{ fontSize: '1.08rem', color: resumenDia.aCobrar > 0 ? 'var(--danger)' : 'var(--success)' }}>
                  {formatearMonto(resumenDia.aCobrar, monedaGeneral)}
                </strong>
              </div>
            </div>
          </div>

          <div className={mostrarCalendario ? 'cal-layout' : ''} style={{ marginBottom: '18px' }}>
            {mostrarCalendario && (
              <div className="card">
                <CalendarioMensual
                  mes={mesCalendario}
                  onCambiarMes={(nuevoMes) => {
                    setMesCalendario(nuevoMes);
                    setDiaSeleccionado((prev) => (prev && mesDeISO(prev) === nuevoMes ? prev : null));
                  }}
                  eventos={eventosCalendario}
                  diaSeleccionado={diaSeleccionado}
                  onSeleccionarDia={(d) => setDiaSeleccionado((prev) => (prev === d ? null : d))}
                  moneda={monedaGeneral}
                />
              </div>
            )}

            <div style={{ minWidth: 0 }}>
              {gruposAgenda.length === 0 ? (
                <div className="card">
                  <div className="empty-state">
                    <div className="empty-state-icon"><HandCoins size={24} /></div>
                    <h3>
                      {diaSeleccionado
                        ? `Sin cobros para el ${formatFechaLarga(diaSeleccionado)}`
                        : 'Sin cobros en este período'}
                    </h3>
                    <p>
                      {diaSeleccionado
                        ? 'Hacé clic en otro día del calendario o volvé a ver toda la agenda.'
                        : 'Probá con otro rango (semana/mes/todos) o quitá algún filtro.'}
                    </p>
                    {diaSeleccionado && (
                      <button className="btn btn-secondary btn-sm" style={{ marginTop: '10px' }} onClick={() => setDiaSeleccionado(null)}>
                        Ver todos los días
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                gruposAgenda.map((grupo) => {
                  const saldoGrupoDia = grupo.items.reduce((acc, item) => {
                    if (item.cuotaDelDia) {
                      return acc + Math.max(Number(item.cuotaDelDia.saldoPendiente) || 0, 0);
                    }
                    const cuotasPlan = cuotasPorVenta.get(item.cotizacionId) || [];
                    const prox = cuotasPlan
                      .filter((cuo) => cuo.estado !== 'pagada' && Number(cuo.saldoPendiente) > 0.005)
                      .sort((a, b) => (a.fechaPactada || a.fechaVencimiento || '').localeCompare(b.fechaPactada || b.fechaVencimiento || ''))[0];
                    return acc + (prox ? Math.max(Number(prox.saldoPendiente) || 0, 0) : Math.max(Number(item.saldo) || 0, 0));
                  }, 0);
                  return (
              <div className="card" key={grupo.fecha} style={{ marginBottom: '14px' }}>
                <div className="card-header">
                  <div className="card-title-group">
                    <div className="card-icon"><CalendarDays size={18} /></div>
                    <div>
                      <h3 className="card-title">
                        {grupo.fecha === 'sin-fecha' ? 'Sin fecha' : formatFechaLarga(grupo.fecha)}
                      </h3>
                      <p className="card-subtitle">{grupo.cantidad} cobro(s) · a cobrar en cuotas {formatearMonto(saldoGrupoDia, monedaGeneral)}</p>
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {grupo.items.map((c) => {
                    const sem = estadoSemaforo(c);
                    const cuotasPlan = cuotasPorVenta.get(c.cotizacionId) || [];
                    const pendientes = cuotasPlan.filter((cuo) => cuo.estado !== 'pagada' && Number(cuo.saldoPendiente) > 0.005);
                    const cuotaActual = c.cuotaDelDia || pendientes.sort((a, b) => (a.fechaPactada || a.fechaVencimiento || '').localeCompare(b.fechaPactada || b.fechaVencimiento || ''))[0] || null;
                    const totalCuotas = cuotasPlan.length;
                    const pagadasCount = cuotasPlan.filter((cuo) => cuo.estado === 'pagada' || Number(cuo.saldoPendiente) <= 0.005).length;
                    const montoACobrarHoy = cuotaActual
                      ? Math.max(Number(cuotaActual.saldoPendiente) || 0, 0)
                      : Math.max(Number(c.saldo) || 0, 0);
                    const cuotaPagada = Boolean(cuotaActual && (cuotaActual.estado === 'pagada' || montoACobrarHoy <= 0.005));
                    const cobroParaModal = cuotaActual
                      ? {
                          ...c,
                          cuotaId: cuotaActual.id,
                          cuotaConcepto: cuotaActual.concepto || `Cuota ${cuotaActual.numero}`,
                          saldo: montoACobrarHoy > 0.005 ? montoACobrarHoy : cuotaActual.importe
                        }
                      : c;
                    const fechaCuotaActual = cuotaActual ? (cuotaActual.fechaPactada || cuotaActual.fechaVencimiento || '') : '';
                    const cuotaVencida = Boolean(cuotaActual && fechaCuotaActual && fechaCuotaActual < hoy && !cuotaPagada);
                    return (
                      <div key={c.clave} className="row-soft" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {/* Fila 1: Ticket + Cliente + Destino a la izquierda, Estado + Botón Cobrar siempre visible a la derecha */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap' }}>
                          <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span className="badge badge-neutral mono" style={{ fontSize: '0.72rem' }}>
                                {c.codigoTicket || (c.cotizacionId ? String(c.cotizacionId).replace(/^COT-/, 'TK-') : '—')}
                              </span>
                              <button className="jf-link" onClick={() => onAbrirFicha?.(c.cotizacionId, 'cobros')} title="Ver ficha del viaje">
                                {c.cliente}
                              </button>
                            </div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                              {c.concepto} · <span className="mono">{c.cotizacionId}</span> · {c.pax} PAX
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                            <span className={`badge ${sem.badge}`}>{sem.label}</span>
                            <button className="btn btn-primary btn-sm" onClick={() => abrirModalPago(cobroParaModal)}>
                              <CreditCard size={13} /> Cobrar
                            </button>
                          </div>
                        </div>

                        {/* Fila 2: Cuota que vence / A cobrar de esta cuota (protagonista del día) */}
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '8px',
                            flexWrap: 'wrap',
                            padding: '8px 10px',
                            borderRadius: '8px',
                            background: cuotaPagada
                              ? 'rgba(16, 185, 129, 0.08)'
                              : cuotaVencida
                                ? 'rgba(220, 38, 38, 0.06)'
                                : 'rgba(13, 148, 136, 0.06)',
                            border: '1px solid var(--border)'
                          }}
                        >
                          <div style={{ fontSize: '0.82rem' }}>
                            {cuotaActual ? (
                              <span>
                                <strong>{cuotaActual.concepto || `Cuota ${cuotaActual.numero}`}</strong>
                                {totalCuotas > 0 && (
                                  <span style={{ color: 'var(--text-muted)', marginLeft: '5px' }}>
                                    ({pagadasCount}/{totalCuotas} pagas)
                                  </span>
                                )}
                                {fechaCuotaActual && (
                                  <span style={{ color: cuotaVencida ? '#b91c1c' : 'var(--text-secondary)', marginLeft: '6px' }}>
                                    · vto {fechaCuotaActual.split('-').reverse().join('/')}
                                  </span>
                                )}
                              </span>
                            ) : totalCuotas > 0 ? (
                              <span style={{ color: 'var(--success)', fontWeight: 600 }}>
                                Plan completo ({totalCuotas}/{totalCuotas})
                              </span>
                            ) : (
                              <span style={{ color: 'var(--text-muted)' }}>Pago único del paquete (sin cuotas)</span>
                            )}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                              {cuotaActual ? (cuotaPagada ? 'Cuota cobrada:' : 'A cobrar (cuota):') : 'A cobrar:'}
                            </span>
                            <strong
                              className="mono"
                              style={{
                                fontSize: '0.95rem',
                                color: cuotaPagada ? 'var(--success)' : cuotaVencida ? '#b91c1c' : 'var(--text-main)'
                              }}
                            >
                              {formatearMonto(cuotaPagada && cuotaActual ? cuotaActual.importe : montoACobrarHoy, c.moneda)}
                            </strong>
                            {cuotaVencida && cuotaActual && (
                              <button
                                className="btn btn-secondary btn-sm"
                                onClick={() => trasladarCuotaAFecha(cuotaActual.planId, cuotaActual.id, hoy, 'Trasladada a hoy desde agenda')}
                              >
                                <ArrowRight size={12} /> A hoy
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Fila 3: Info de referencia del paquete completo */}
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: '10px',
                            paddingTop: '4px',
                            fontSize: '0.75rem',
                            color: 'var(--text-muted)'
                          }}
                        >
                          <span>
                            Paquete total: <strong className="mono" style={{ color: 'var(--text-secondary)' }}>{formatearMonto(c.montoTotal, c.moneda)}</strong>
                          </span>
                          <span>
                            Cobrado viaje: <strong className="mono" style={{ color: 'var(--success)' }}>{formatearMonto(c.pagado, c.moneda)}</strong>
                          </span>
                          <span>
                            Saldo paquete: <strong className="mono" style={{ color: c.saldo > 0 ? 'var(--danger)' : 'var(--success)' }}>{formatearMonto(c.saldo, c.moneda)}</strong>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
                  );
                })
          )}
            </div>
          </div>
        </>
      )}

      {/* ---------------- VISTA CAJA POR CLIENTE ---------------- */}
      {vista === 'caja' && (
        <div className="card" style={{ marginBottom: '18px' }}>
          <div className="card-header">
            <div className="card-title-group">
              <div className="card-icon"><Users size={18} /></div>
              <div>
                <h3 className="card-title">Caja por cliente</h3>
                <p className="card-subtitle">Venta, cobrado y saldo; abrí el historial para ver cada pago</p>
              </div>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => abrirModalPago()}>
              <Plus size={15} /> Registrar cobro
            </button>
          </div>
          {balancePorCliente.length === 0 ? (
            <div className="empty-state" style={{ padding: '24px 12px' }}>
              <h3>Sin clientes</h3>
              <p>Cargá cotizaciones para ver la caja por cliente.</p>
            </div>
          ) : (
            <div className="jf-table-wrap">
              <table className="jf-table">
                <caption className="sr-only">Detalle financiero</caption>
                <thead>
                  <tr>
                    <th scope="col">Cliente</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Viajes</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Venta</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Cobrado</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Saldo</th>
                    <th scope="col"></th>
                  </tr>
                </thead>
                <tbody>
                  {balancePorCliente.map((b) => (
                    <tr key={b.cliente}>
                      <td style={{ fontWeight: 600 }}>{b.cliente}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{b.viajes.length}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{formatearMonto(b.ventas, monedaGeneral)}</td>
                      <td className="mono" style={{ textAlign: 'right', color: 'var(--success)' }}>{formatearMonto(b.cobrado, monedaGeneral)}</td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: b.saldo > 0 ? 'var(--danger)' : 'var(--success)' }}>
                        {formatearMonto(b.saldo, monedaGeneral)}
                      </td>
                      <td>
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => { setClienteHistorial(b.cliente); setVista('historial'); }}
                        >
                          <ReceiptText size={13} /> Historial
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <details style={{ marginTop: '16px' }}>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Detalle por viaje</summary>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '12px' }}>
              {balancePorCliente.map((b) => (
                <div key={b.cliente} className="row-soft">
                  <strong>{b.cliente}</strong>
                  <div className="jf-table-wrap" style={{ marginTop: '8px' }}>
                    <table className="jf-table">
                      <caption className="sr-only">Detalle financiero</caption>
                      <thead>
                        <tr>
                          <th scope="col">Viaje</th>
                          <th scope="col">Fecha</th>
                          <th scope="col" style={{ textAlign: 'right' }}>Total</th>
                          <th scope="col" style={{ textAlign: 'right' }}>Saldo</th>
                          <th scope="col">Estado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {b.viajes.map((v) => {
                          const sem = estadoSemaforo(v);
                          return (
                            <tr key={v.cotizacionId}>
                              <td>{v.concepto}</td>
                              <td>{v.fechaReferencia ? formatFechaLarga(v.fechaReferencia) : 'Sin fecha'}</td>
                              <td className="mono" style={{ textAlign: 'right' }}>{formatearMonto(v.montoTotal, v.moneda)}</td>
                              <td className="mono" style={{ textAlign: 'right' }}>{formatearMonto(v.saldo, v.moneda)}</td>
                              <td><span className={`badge ${sem.badge}`}>{sem.label}</span></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          </details>
        </div>
      )}

      {/* ---------------- VISTA HISTORIAL ---------------- */}
      {vista === 'historial' && (
        <div className="card" style={{ marginBottom: '18px' }}>
          <div className="card-header">
            <div className="card-title-group">
              <div className="card-icon"><ReceiptText size={18} /></div>
              <div>
                <h3 className="card-title">Historial de pagos por cliente</h3>
                <p className="card-subtitle">
                  {gruposHistorial.length} comprobante(s)
                  {' · '}{Object.entries(totalesHistorial).map(([m, t]) => formatearMonto(t, m)).join(' + ') || 'sin pagos'}
                </p>
              </div>
            </div>
            <div style={{ minWidth: '220px' }}>
              <select className="select-field" value={clienteHistorial} onChange={(e) => setClienteHistorial(e.target.value)}>
                <option value="__todos__">Todos los clientes</option>
                {clientesUnicos.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
          {gruposHistorial.length === 0 ? (
            <div className="empty-state" style={{ padding: '24px 12px' }}>
              <div className="empty-state-icon"><ReceiptText size={22} /></div>
              <h3>Sin pagos registrados</h3>
              <p>Cuando anotes un cobro vas a ver acá el detalle de a qué se aplicó.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {gruposHistorial.map((grupo) => (
                <div key={grupo.id} className="row-soft" style={{ padding: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                    <div>
                      <strong style={{ fontSize: '0.95rem' }}>{grupo.cliente}</strong>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        {formatFechaLarga(grupo.fecha)} · {grupo.medio}
                        {grupo.numeroOperacion && ` · Nº ${grupo.numeroOperacion}`}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      {grupo.enCaja && <span className="badge badge-success"><CheckCircle2 size={12} /> En caja</span>}
                      <button className="btn btn-danger btn-sm" onClick={() => eliminarGrupo(grupo)} title="Eliminar comprobante">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  <div className="jf-table-wrap" style={{ marginTop: '10px' }}>
                    <table className="jf-table">
                      <caption className="sr-only">Detalle financiero</caption>
                      <thead>
                        <tr>
                          <th scope="col">Concepto</th>
                          <th scope="col" style={{ textAlign: 'right' }}>Monto</th>
                          <th scope="col">Moneda</th>
                          <th scope="col" style={{ textAlign: 'right' }}>Equivalente imputado</th>
                          <th scope="col">Detalle</th>
                        </tr>
                      </thead>
                      <tbody>
                        {grupo.pagos.map((pago) => {
                          const aplicaciones = pago.aplicaciones?.length
                            ? pago.aplicaciones
                            : [{ concepto: 'Pago general', monto: pago.monto, moneda: pago.moneda, equivalente: 0, descripcion: pago.nota }];
                          return aplicaciones.map((a, idx) => (
                            <tr key={`${pago.id}-${idx}`}>
                              <td>{a.concepto || 'Pago'}</td>
                              <td className="mono" style={{ textAlign: 'right' }}>{formatearMonto(a.monto, a.moneda || pago.moneda)}</td>
                              <td>{a.moneda || pago.moneda}</td>
                              <td className="mono" style={{ textAlign: 'right' }}>
                                {a.equivalente ? formatearMonto(a.equivalente, pago.moneda) : '—'}
                              </td>
                              <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                {a.descripcion || pago.nota || '—'}
                              </td>
                            </tr>
                          ));
                        })}
                      </tbody>
                    </table>
                  </div>
                  {grupo.nota && <div style={{ marginTop: '8px', fontSize: '0.82rem', color: 'var(--text-muted)' }}>Nota: {grupo.nota}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------------- MODAL REGISTRO DE COBRO (con análisis) ---------------- */}
      {modalPago.abierto && (
        <RegistrarCobroModal
          key={modalPago.clave}
          cobro={modalPago.cobro}
          clienteInicial={filtros.cliente || clientesUnicos[0] || ''}
          clientesUnicos={clientesUnicos}
          cobros={cobros}
          pagosClientes={pagosClientes}
          cotizaciones={cotizaciones}
          planesCobro={planesCobro}
          onCerrar={() => setModalPago((prev) => ({ ...prev, abierto: false }))}
          onGuardar={registrarPagos}
        />
      )}

      <ConfirmDialog
        open={Boolean(grupoAEliminar)}
        title="Eliminar comprobante"
        message={`¿Eliminar el comprobante ${grupoAEliminar?.numeroOperacion ? `Nº ${grupoAEliminar.numeroOperacion}` : 'seleccionado'}?`}
        warning={`Se borrarán ${grupoAEliminar?.pagos?.length || 0} línea(s) de pago y el saldo de los viajes se recalculará.`}
        confirmLabel="Eliminar comprobante"
        onConfirm={confirmarEliminarGrupo}
        onCancel={() => setGrupoAEliminar(null)}
      />
    </div>
  );
}
