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
  CalendarDays, Filter, CheckCircle2, AlertTriangle, ArrowRight,
  Copy, Check, MessageCircle
} from 'lucide-react';
import CalendarioMensual from '../Calendario/CalendarioMensual';
import './calendarios.css';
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

function armarTextoRecordatorio({
  cliente = 'Cliente',
  fechaVto = '',
  numeroCuota = 1,
  totalCuotas = 1,
  importe = 0,
  moneda = 'USD',
  destino = 'tu viaje',
  hoy = hoyISO()
}) {
  const primerNombre = String(cliente || 'Cliente').trim().split(/\s+/)[0] || 'Cliente';
  const esHoy = fechaVto === hoy;
  const cuando = esHoy
    ? 'hoy'
    : fechaVto
      ? `el ${fechaVto.split('-').reverse().join('/')}`
      : 'próximamente';
  const cuotaTxt = totalCuotas > 1 ? `la cuota ${numeroCuota} de ${totalCuotaSafe(totalCuotas)}` : 'el pago';
  const montoTxt = `${moneda} ${Number(importe || 0).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  return `Hola ${primerNombre}, ¿cómo estás? Te recordamos que ${cuando} vence ${cuotaTxt} correspondiente a tu viaje a ${destino || 'tu destino'}, por un importe de ${montoTxt}. Cualquier consulta estamos a disposición.`;
}

function totalCuotaSafe(n) {
  return Math.max(1, Number(n) || 1);
}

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
  pagosTTOO = [],
  planesCobro = [],
  cajas = [],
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
  const [filtroSituacion, setFiltroSituacion] = useState('ambos'); // 'ambos' | 'vencidas' | 'en_plazo'
  const [filtros, setFiltros] = useState({
    cliente: '', estado: '', destino: ''
  });
  const [mesCalendario, setMesCalendario] = useState(() => mesDeISO(hoy));
  const [diaSeleccionado, setDiaSeleccionado] = useState(null);
  const [mostrarCalendario, setMostrarCalendario] = useState(true);
  const [reprogramandoKey, setReprogramandoKey] = useState(null);
  const [fechaReprogramacion, setFechaReprogramacion] = useState(hoy);
  const [seleccionRecordatorio, setSeleccionRecordatorio] = useState({});
  const [modalRecordatorios, setModalRecordatorios] = useState(null);
  const [copiadoId, setCopiadoId] = useState('');

  const toggleSeleccionRecordatorio = (claveItem, payload) => {
    setSeleccionRecordatorio((prev) => {
      const next = { ...prev };
      if (next[claveItem]) delete next[claveItem];
      else next[claveItem] = payload;
      return next;
    });
  };

  const abrirRecordatorioIndividual = (payload) => {
    setModalRecordatorios([
      {
        id: payload.clave,
        cliente: payload.cliente,
        destino: payload.destino,
        cotizacionId: payload.cotizacionId,
        texto: armarTextoRecordatorio({ ...payload, hoy })
      }
    ]);
    setCopiadoId('');
  };

  const abrirRecordatoriosSeleccionados = (itemsFecha = []) => {
    const lista = itemsFecha
      .filter((p) => seleccionRecordatorio[p.clave])
      .map((p) => {
        const pay = seleccionRecordatorio[p.clave];
        return {
          id: pay.clave,
          cliente: pay.cliente,
          destino: pay.destino,
          cotizacionId: pay.cotizacionId,
          texto: armarTextoRecordatorio({ ...pay, hoy })
        };
      });
    if (lista.length === 0) return;
    setModalRecordatorios(lista);
    setCopiadoId('');
  };

  const copiarRecordatorio = async (id, texto) => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiadoId(id);
      setTimeout(() => setCopiadoId(''), 2000);
    } catch {
      /* fallback silencioso */
    }
  };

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
    filtroSituacion !== 'ambos' ||
    filtros.cliente ||
    filtros.estado ||
    filtros.destino.trim() ||
    diaSeleccionado
  );

  const limpiarFiltros = () => {
    setRango('todos');
    setFiltroSituacion('ambos');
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
          if (filtroSituacion === 'vencidas' && nivel !== 'vencido') return;
          if (filtroSituacion === 'en_plazo' && nivel === 'vencido') return;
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
        const nivel = saldo <= 0.005 ? 'pagado' : fecha < hoy ? 'vencido' : fecha === hoy ? 'hoy' : 'proximo';
        if (filtroSituacion === 'vencidas' && nivel !== 'vencido') return;
        if (filtroSituacion === 'en_plazo' && nivel === 'vencido') return;
        lista.push({
          fecha,
          monto: saldo,
          importeTotal: Number(c.montoTotal) || saldo,
          nivel
        });
      }
    });
    return lista;
  }, [cobrosBaseFiltrados, cuotasPorVenta, hoy, filtroSituacion]);

  // Desglose unificado de cuotas/compromisos: separa automáticamente vencidas (< hoy impagas)
  // de vencimientos normales (>= hoy o fecha seleccionada) para mostrar ambas sumatorias + total general.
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

    cobrosBaseFiltrados.forEach((c) => {
      const moneda = (c.moneda || 'USD').toUpperCase();
      const cuotasPlan = cuotasPorVenta.get(c.cotizacionId) || [];
      const ticketLabel = c.codigoTicket || (c.cotizacionId ? String(c.cotizacionId).replace(/^COT-/, 'TK-') : '—');

      if (cuotasPlan.length > 0) {
        cuotasPlan.forEach((cuo) => {
          const fecha = String(cuo.fechaPactada || cuo.fechaVencimiento || c.fechaReferencia || '').slice(0, 10);
          const saldo = Math.max(Number(cuo.saldoPendiente) || 0, 0);
          const importe = Number(cuo.importe) || saldo;
          const pagada = cuo.estado === 'pagada' || saldo <= 0.005;
          const esVencida = !pagada && Boolean(fecha) && fecha < hoy;
          const diasAtraso = esVencida ? Math.abs(diasHasta(fecha, hoy) || 0) : 0;

          const registro = {
            clave: `${c.clave}::${cuo.id}`,
            cobro: c,
            cuota: cuo,
            totalCuotas: cuotasPlan.length,
            fecha,
            monto: pagada ? importe : saldo,
            saldoPendiente: saldo,
            pagada,
            esVencida,
            diasAtraso,
            moneda,
            ticketLabel
          };

          if (esVencida) {
            vencidos.push(registro);
          } else if (!pagada || (diaSeleccionado && fecha === diaSeleccionado)) {
            normales.push(registro);
          }
        });
      } else {
        const fecha = String(c.fechaReferencia || '').slice(0, 10);
        const saldo = Math.max(Number(c.saldo) || 0, 0);
        const importe = Number(c.montoTotal) || saldo;
        const pagada = saldo <= 0.005;
        const esVencida = !pagada && Boolean(fecha) && fecha < hoy;
        const diasAtraso = esVencida ? Math.abs(diasHasta(fecha, hoy) || 0) : 0;

        const registro = {
          clave: c.clave,
          cobro: c,
          cuota: null,
          totalCuotas: 0,
          fecha,
          monto: pagada ? importe : saldo,
          saldoPendiente: saldo,
          pagada,
          esVencida,
          diasAtraso,
          moneda,
          ticketLabel
        };

        if (esVencida) {
          vencidos.push(registro);
        } else if (!pagada || (diaSeleccionado && fecha === diaSeleccionado)) {
          normales.push(registro);
        }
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
      .sort(([fa], [fb]) => fa.localeCompare(fb))
      .map(([fecha, items]) => ({ fecha, items }));

    const sumarPorMoneda = (arr) => {
      const map = new Map();
      arr.forEach((it) => {
        if (it.pagada) return;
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
      .map(([moneda, total]) => ({ moneda, total }));

    return {
      itemsVencidos: vencidos,
      gruposEnPlazo: grupos,
      itemsDiaNormal: diaNorm,
      totalesVencidosMoneda: Array.from(vencMap.entries()),
      totalesNormalMoneda: Array.from(normMap.entries()),
      totalesGeneralMoneda: Array.from(genMap.entries()),
      resumenVencidoHoy: resumenVencHoy
    };
  }, [cobrosBaseFiltrados, cuotasPorVenta, hoy, diaSeleccionado]);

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
    <div className="cal-shell">
      {/* Encabezado editorial limpio */}
      <header className="cal-topbar">
        <div>
          <div className="cal-eyebrow">Tesorería · Agenda de cobro</div>
          <h2 className="cal-title">
            <HandCoins size={20} color="var(--primary)" />
            Cuentas a cobrar a clientes
          </h2>
        </div>

        <div className="cal-topbar-right">
          {onRegistrarCobroCliente && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setModalCobro({ cobro: null, clienteInicial: '' })}
            >
              <Plus size={14} /> Registrar cobro
            </button>
          )}
        </div>
      </header>

      {/* 4 valores básicos simples */}
      <div className="cal-kpi-strip" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
        <div className="cal-kpi-cell cal-kpi-cell--hero">
          <div className="cal-kpi-label">
            <span>A cobrar total</span>
            <ArrowDownCircle size={14} />
          </div>
          <div className="cal-kpi-value">{formatearMonto(resumen.aCobrar, monedaGeneral)}</div>
          <div className="cal-kpi-sub">
            {resumen.cantidadPendientes} pendiente(s)
            {kpisCobranza.vencido > 0 && ` · vencido ${formatearMonto(kpisCobranza.vencido, monedaGeneral)}`}
          </div>
        </div>
        <div className="cal-kpi-cell">
          <div className="cal-kpi-label">
            <span>Cobrado</span>
            <Wallet size={14} color="var(--success)" />
          </div>
          <div className="cal-kpi-value" style={{ color: 'var(--success)' }}>
            {formatearMonto(resumen.cobrado, monedaGeneral)}
          </div>
          <div className="cal-kpi-sub">Ingresos registrados · {pagosClientes.length} pago(s)</div>
        </div>
        <div className="cal-kpi-cell">
          <div className="cal-kpi-label">Hoy</div>
          <div className="cal-kpi-value">{formatearMonto(kpisCobranza.hoy, monedaGeneral)}</div>
          <div className="cal-kpi-sub">{formatFechaLarga(hoy)}</div>
        </div>
        <div className="cal-kpi-cell">
          <div className="cal-kpi-label">Próximos 30 días</div>
          <div className="cal-kpi-value" style={{ color: 'var(--primary)' }}>{formatearMonto(kpisCobranza.mes, monedaGeneral)}</div>
          <div className="cal-kpi-sub">Vencimientos cercanos</div>
        </div>
      </div>

      {/* ---------------- VISTA AGENDA SIMPLE ---------------- */}
      {vista === 'agenda' && (
        <>
          <div className="cal-toolbar">
            <div className="cal-toolbar-head">
              <div>
                <h3 className="cal-toolbar-title">
                  <Search size={15} color="var(--primary)" />
                  Organizar agenda de cobranza
                </h3>
                <p className="cal-toolbar-sub">
                  {diaSeleccionado
                    ? `Mostrando cobros del ${formatFechaLarga(diaSeleccionado)}`
                    : 'Hacé clic en un día del calendario para ver su composición o buscá un cliente para ver sus cuotas cronológicas.'}
                </p>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', flex: '1 1 320px', justifyContent: 'flex-end' }}>
                <div style={{ display: 'inline-flex', gap: '4px', background: 'var(--bg-muted, #f1f5f9)', padding: '3px', borderRadius: '8px' }}>
                  {[
                    { id: 'ambos', label: 'Ambos' },
                    { id: 'vencidas', label: `Vencidas (${itemsVencidos.length})` },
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
                    placeholder="Buscar por cliente..."
                    value={filtros.destino}
                    onChange={(e) => setFiltros((f) => ({ ...f, destino: e.target.value, cliente: '' }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && proximaCuotaCoincidente) {
                        irAProximaCuota(proximaCuotaCoincidente);
                      }
                    }}
                  />
                </div>
                {proximaCuotaCoincidente && (filtros.destino || filtros.cliente) && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => irAProximaCuota(proximaCuotaCoincidente)}
                  >
                    <CalendarClock size={14} /> Ir a próx. cuota ({formatFechaLarga(proximaCuotaCoincidente.fechaReferencia)})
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
                mes={mesCalendario}
                onCambiarMes={(nuevoMes) => {
                  setMesCalendario(nuevoMes);
                  setDiaSeleccionado((prev) => (prev && mesDeISO(prev) === nuevoMes ? prev : null));
                }}
                eventos={eventosCalendario}
                diaSeleccionado={diaSeleccionado}
                onSeleccionarDia={(d) => setDiaSeleccionado((prev) => (prev === d ? null : d))}
                moneda={monedaGeneral}
                resumenVencidoHoy={filtroSituacion === 'en_plazo' ? [] : resumenVencidoHoy}
              />
            </div>

            {(() => {
              const verVencidas = filtroSituacion !== 'en_plazo' && itemsVencidos.length > 0;
              const verNormal = filtroSituacion !== 'vencidas' && gruposEnPlazo.length > 0;
              const cantNormalPend = itemsDiaNormal.filter((it) => !it.pagada).length;

              const formatListaMonedas = (entries, fallbackMon = monedaGeneral) => {
                if (!entries || entries.length === 0) return formatearMonto(0, fallbackMon);
                return entries.map(([mon, val]) => formatearMonto(val, mon)).join(' · ');
              };

              const renderFilaRegistro = (reg) => {
                const c = reg.cobro;
                const cuotaActual = reg.cuota;
                const totalCuotas = reg.totalCuotas;
                const cuotaPagada = reg.pagada;
                const cuotaVencida = reg.esVencida;
                const montoMostrar = reg.monto;
                const cobroParaModal = cuotaActual
                  ? {
                      ...c,
                      cuotaId: cuotaActual.id,
                      cuotaConcepto: cuotaActual.concepto || `Cuota ${cuotaActual.numero}`,
                      saldo: reg.saldoPendiente > 0.005 ? reg.saldoPendiente : cuotaActual.importe
                    }
                  : c;
                const payloadRec = {
                  clave: reg.clave,
                  cliente: c.cliente,
                  fechaVto: reg.fecha,
                  numeroCuota: cuotaActual?.numero || 1,
                  totalCuotas: totalCuotas || 1,
                  importe: reg.saldoPendiente,
                  moneda: c.moneda || 'USD',
                  destino: c.concepto || '',
                  cotizacionId: c.cotizacionId
                };

                return (
                  <div
                    key={reg.clave}
                    className="bil-row"
                    style={{ gridTemplateColumns: 'auto minmax(0, 1fr) auto', padding: '0.85rem 1.15rem' }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {!cuotaPagada && (
                        <input
                          type="checkbox"
                          checked={Boolean(seleccionRecordatorio[reg.clave])}
                          onChange={() => toggleSeleccionRecordatorio(reg.clave, payloadRec)}
                          title="Seleccionar para recordatorio"
                        />
                      )}
                      <div className={`bil-row-icon ${cuotaPagada ? 'bil-row-icon--in' : cuotaVencida ? 'bil-row-icon--out' : 'bil-row-icon--tx'}`}>
                        <CreditCard size={16} />
                      </div>
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <div className="bil-row-title">
                        <button className="jf-link" onClick={() => onAbrirFicha?.(c.cotizacionId, 'cobros')} title="Ver ficha del viaje">
                          {c.cliente}
                        </button>
                        <span className="badge badge-neutral mono">{reg.ticketLabel}</span>
                        {cuotaPagada ? (
                          <span className="badge badge-success">Pagada</span>
                        ) : cuotaVencida ? (
                          <span className="badge badge-danger">
                            Vencida{reg.diasAtraso > 0 ? ` · ${reg.diasAtraso} d` : ''}
                          </span>
                        ) : reg.fecha === hoy ? (
                          <span className="badge badge-warning">Vence hoy</span>
                        ) : (
                          <span className="badge badge-info">En plazo</span>
                        )}
                      </div>
                      <div className="bil-row-meta">
                        <strong>
                          {cuotaActual
                            ? `Cuota ${cuotaActual.numero} de ${totalCuotas || 1}`
                            : totalCuotas > 0
                              ? `Plan completo (${totalCuotas}/${totalCuotas})`
                              : 'Pago único'}
                        </strong>
                        {cuotaVencida && reg.fecha && (
                          <span style={{ color: '#dc2626', fontWeight: 600 }}>
                            · Vencía el {reg.fecha.split('-').reverse().join('/')}
                          </span>
                        )}
                        <span>· {c.concepto}</span>
                        {(cuotaActual?.observacion || cuotaActual?.motivo) && (
                          <span>· {cuotaActual.observacion || cuotaActual.motivo}</span>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      <strong
                        className="bil-row-amount"
                        style={{ color: cuotaPagada ? '#059669' : cuotaVencida ? '#dc2626' : 'var(--jure-navy)', marginRight: '4px' }}
                      >
                        {formatearMonto(montoMostrar, c.moneda)}
                      </strong>
                      {!cuotaPagada && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm btn-icon-only"
                          onClick={() => abrirRecordatorioIndividual(payloadRec)}
                          title="Preparar recordatorio por WhatsApp"
                        >
                          <MessageCircle size={13} />
                        </button>
                      )}
                      {!cuotaPagada && (
                        <button className="btn btn-primary btn-sm" onClick={() => abrirModalPago(cobroParaModal)}>
                          <CreditCard size={13} /> Cobrar
                        </button>
                      )}
                    </div>
                  </div>
                );
              };

              return (
                <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  {/* 3 sumatorias: Vto. normal + Vencidas + Sumatoria general */}
                  <div className="cal-kpi-strip" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', marginBottom: 0 }}>
                    <div className="cal-kpi-cell">
                      <div className="cal-kpi-label">
                        <span>{diaSeleccionado ? `Vto. normal (${formatFechaLarga(diaSeleccionado)})` : 'En plazo (Vto. normal)'}</span>
                      </div>
                      <div className="cal-kpi-value" style={{ color: 'var(--jure-navy)', fontSize: '1.15rem' }}>
                        {formatListaMonedas(totalesNormalMoneda)}
                      </div>
                      <div className="cal-kpi-sub">{cantNormalPend} cuota(s) pendiente(s)</div>
                    </div>
                    <div className="cal-kpi-cell">
                      <div className="cal-kpi-label">
                        <span>Vencidas (Deuda atrasada)</span>
                        {itemsVencidos.length > 0 && <AlertTriangle size={14} color="#dc2626" />}
                      </div>
                      <div className="cal-kpi-value" style={{ color: itemsVencidos.length > 0 ? '#dc2626' : 'var(--text-muted)', fontSize: '1.15rem' }}>
                        {formatListaMonedas(totalesVencidosMoneda)}
                      </div>
                      <div className="cal-kpi-sub">{itemsVencidos.length} cuota(s) vencida(s)</div>
                    </div>
                    <div className="cal-kpi-cell cal-kpi-cell--hero">
                      <div className="cal-kpi-label">
                        <span>Sumatoria general</span>
                      </div>
                      <div className="cal-kpi-value" style={{ fontSize: '1.15rem' }}>
                        {formatListaMonedas(totalesGeneralMoneda)}
                      </div>
                      <div className="cal-kpi-sub">Vto. normal + vencidas</div>
                    </div>
                  </div>

                  {!verVencidas && !verNormal ? (
                    <div className="cal-surface">
                      <div className="empty-state">
                        <div className="empty-state-icon"><HandCoins size={24} /></div>
                        <h3>
                          {filtroSituacion === 'vencidas'
                            ? 'Sin cuotas vencidas'
                            : diaSeleccionado
                              ? `Sin cobros en plazo para el ${formatFechaLarga(diaSeleccionado)}`
                              : 'Sin cobros pendientes'}
                        </h3>
                        <p>
                          {filtroSituacion === 'vencidas'
                            ? 'Todos los clientes están al día con sus vencimientos.'
                            : diaSeleccionado
                              ? 'Hacé clic en otro día del calendario o cambiá el filtro.'
                              : 'No hay cuotas registradas para el filtro actual.'}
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
                      {/* SECCIÓN 1: Deudores con vencimiento vencido */}
                      {verVencidas && (
                        <div className="cal-day-group" style={{ borderColor: 'rgba(220, 38, 38, 0.35)' }}>
                          <div className="cal-day-header" style={{ background: 'rgba(220, 38, 38, 0.05)' }}>
                            <div className="card-title-group">
                              <div className="card-icon" style={{ background: '#dc2626', color: '#fff' }}><AlertTriangle size={16} /></div>
                              <div>
                                <h3 className="card-title" style={{ margin: 0, fontSize: '0.96rem', color: '#991b1b' }}>
                                  Deudores con vencimiento vencido
                                </h3>
                                <p className="card-subtitle" style={{ margin: 0 }}>
                                  {itemsVencidos.length} cuota(s) impagas de días anteriores · subtotal:{' '}
                                  <strong className="mono" style={{ color: '#dc2626' }}>
                                    {formatListaMonedas(totalesVencidosMoneda)}
                                  </strong>
                                </p>
                              </div>
                            </div>
                            {itemsVencidos.filter((it) => seleccionRecordatorio[it.clave]).length > 0 && (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={() => abrirRecordatoriosSeleccionados(itemsVencidos.map((it) => ({
                                  clave: it.clave,
                                  cliente: it.cobro.cliente,
                                  fechaVto: it.fecha,
                                  numeroCuota: it.cuota?.numero || 1,
                                  totalCuotas: it.totalCuotas || 1,
                                  importe: it.saldoPendiente,
                                  moneda: it.moneda,
                                  destino: it.cobro.concepto || '',
                                  cotizacionId: it.cobro.cotizacionId
                                })))}
                              >
                                <MessageCircle size={13} /> Preparar recordatorios ({itemsVencidos.filter((it) => seleccionRecordatorio[it.clave]).length})
                              </button>
                            )}
                          </div>
                          <div className="bil-list">
                            {itemsVencidos.map(renderFilaRegistro)}
                          </div>
                        </div>
                      )}

                      {/* SECCIÓN 2: Vencimientos normales (En plazo) */}
                      {verNormal && gruposEnPlazo.map((grupo) => {
                        const totalesDiaMap = new Map();
                        grupo.items.forEach((it) => {
                          if (it.pagada) return;
                          const mon = it.moneda || 'USD';
                          totalesDiaMap.set(mon, (totalesDiaMap.get(mon) || 0) + (Number(it.saldoPendiente) || 0));
                        });
                        const totalesDiaMoneda = Array.from(totalesDiaMap.entries());
                        const seleccionadosEnFecha = grupo.items.filter((it) => seleccionRecordatorio[it.clave]).length;

                        return (
                          <div className="cal-day-group" key={grupo.fecha}>
                            <div className="cal-day-header">
                              <div className="card-title-group">
                                <div className="card-icon" style={{ background: 'var(--jure-navy)', color: '#fff' }}><CalendarDays size={16} /></div>
                                <div>
                                  <h3 className="card-title" style={{ margin: 0, fontSize: '0.96rem' }}>
                                    {grupo.fecha === 'sin-fecha' ? 'Sin fecha' : `Vto. normal · ${formatFechaLarga(grupo.fecha)}`}
                                  </h3>
                                  <p className="card-subtitle" style={{ margin: 0 }}>
                                    {grupo.items.length} cobro(s) · a cobrar:{' '}
                                    <strong className="mono" style={{ color: 'var(--jure-navy)' }}>
                                      {formatListaMonedas(totalesDiaMoneda)}
                                    </strong>
                                  </p>
                                </div>
                              </div>
                              {seleccionadosEnFecha > 0 && (
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm"
                                  onClick={() => abrirRecordatoriosSeleccionados(grupo.items)}
                                >
                                  <MessageCircle size={13} /> Preparar recordatorios ({seleccionadosEnFecha})
                                </button>
                              )}
                            </div>
                            <div className="bil-list">
                              {grupo.items.map(renderFilaRegistro)}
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
          pagosTTOO={pagosTTOO}
          cotizaciones={cotizaciones}
          planesCobro={planesCobro}
          cajas={cajas}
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

      {/* Modal: Recordatorios individuales de cobro (sin envío automático) */}
      {modalRecordatorios && (
        <div className="modal-backdrop" onClick={() => setModalRecordatorios(null)}>
          <div className="modal-content" style={{ maxWidth: '640px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="card-title-group">
                <div className="card-icon"><MessageCircle size={18} /></div>
                <div>
                  <h3 className="card-title">Recordatorios de cobro ({modalRecordatorios.length})</h3>
                  <p className="card-subtitle">Un mensaje individual por cliente, listo para copiar</p>
                </div>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setModalRecordatorios(null)}>×</button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '65vh', overflowY: 'auto' }}>
              {modalRecordatorios.map((rec, idx) => (
                <div key={rec.id} className="panel-inset" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '0.88rem' }}>{rec.cliente} · {rec.destino || rec.cotizacionId}</strong>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => copiarRecordatorio(rec.id, rec.texto)}
                    >
                      {copiadoId === rec.id ? <><Check size={13} /> Copiado</> : <><Copy size={13} /> Copiar mensaje</>}
                    </button>
                  </div>
                  <textarea
                    className="input-field"
                    rows={3}
                    value={rec.texto}
                    onChange={(e) => {
                      const val = e.target.value;
                      setModalRecordatorios((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, texto: val } : item))
                      );
                    }}
                  />
                </div>
              ))}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalRecordatorios(null)}>
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
