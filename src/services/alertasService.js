// alertasService.js - Generación de alertas a partir de datos existentes
import { hoyISO } from './calendarioService';
import { construirAgendaPagos } from './calendarioService';

function diasEntre(a, b) {
  if (!a || !b) return null;
  const da = new Date(a); const db = new Date(b);
  da.setHours(0, 0, 0, 0); db.setHours(0, 0, 0, 0);
  return Math.ceil((db - da) / (1000 * 60 * 60 * 24));
}

export function generarAlertas({ cotizaciones, configMensual, pagosTTOO, pagosTTOOManuales, pagosClientes, anticipacion = 3 }) {
  const hoy = hoyISO();
  const alertas = [];
  const push = (a) => alertas.push({ id: `ALT-${alertas.length + 1}`, estado: 'activa', ...a });

  // Cobros vencidos / próximos: usar cotizaciones con fechaCobro
  (cotizaciones || []).forEach((q) => {
    if (!q.cliente) return;
    const totalVenta = Number(q.precioVentaTotalManual || q.totalVenta || 0);
    if (totalVenta <= 0) return;
    const pagado = (pagosClientes || [])
      .filter((p) => p.cliente === q.cliente || p.ventaId === q.id)
      .reduce((s, p) => s + (Number(p.monto) || 0), 0);
    const saldo = Math.max(0, totalVenta - pagado);
    if (saldo <= 0) return;
    const fecha = q.fechaCobro || q.fechaCotizacion;
    const d = diasEntre(hoy, fecha);
    if (d === null) return;
    if (d < 0) {
      push({
        tipo: 'cobro_vencido',
        entidadTipo: 'venta',
        entidadId: q.id,
        fecha,
        importe: saldo,
        moneda: q.moneda || 'USD',
        mensaje: `Cobro vencido de ${q.cliente}: saldo ${saldo.toFixed(2)} ${q.moneda || 'USD'}.`,
        accionSugerida: 'Registrar cobro o reprogramar cuota.'
      });
    } else if (d <= anticipacion) {
      push({
        tipo: 'cobro_proximo',
        entidadTipo: 'venta',
        entidadId: q.id,
        fecha,
        importe: saldo,
        moneda: q.moneda || 'USD',
        mensaje: `Cobro próximo a vencer (${d} días) de ${q.cliente}: ${saldo.toFixed(2)} ${q.moneda || 'USD'}.`,
        accionSugerida: 'Recordar al cliente.'
      });
    }
  });

  // Obligaciones a proveedores vencidas / próximas
  let agenda = [];
  try {
    agenda = construirAgendaPagos({ cotizaciones, configMensual, pagosTTOOManuales, pagosTTOO }) || [];
  } catch (e) {
    agenda = [];
  }
  agenda.forEach((o) => {
    if (!o || o.estado === 'Pagado') return;
    const saldo = Number(o.saldo ?? o.montoTotal ?? 0);
    if (saldo <= 0) return;
    const d = diasEntre(hoy, o.fechaVencimiento);
    if (d === null) return;
    if (d < 0) {
      push({
        tipo: 'pago_vencido',
        entidadTipo: 'obligacion_proveedor',
        entidadId: o.id || o.clave,
        fecha: o.fechaVencimiento,
        importe: saldo,
        moneda: o.moneda || 'USD',
        mensaje: `Pago vencido a ${o.proveedor}: ${saldo.toFixed(2)} ${o.moneda || 'USD'}.`,
        accionSugerida: 'Registrar pago o renegociar.'
      });
    } else if (d <= anticipacion) {
      push({
        tipo: 'pago_proximo',
        entidadTipo: 'obligacion_proveedor',
        entidadId: o.id || o.clave,
        fecha: o.fechaVencimiento,
        importe: saldo,
        moneda: o.moneda || 'USD',
        mensaje: `Pago próximo a vencer (${d} días) a ${o.proveedor}: ${saldo.toFixed(2)} ${o.moneda || 'USD'}.`,
        accionSugerida: 'Programar pago.'
      });
    }
  });

  // Diferencia entre total vendido y plan de cobros (cobros que no cubren la venta)
  (cotizaciones || []).forEach((q) => {
    const totalVenta = Number(q.precioVentaTotalManual || q.totalVenta || 0);
    if (totalVenta <= 0 || !q.cliente) return;
    const cobradoPlan = (pagosClientes || [])
      .filter((p) => p.cliente === q.cliente || p.ventaId === q.id)
      .reduce((s, p) => s + (Number(p.monto) || 0), 0);
    if (cobradoPlan > 0 && cobradoPlan < totalVenta * 0.999 && cobradoPlan > totalVenta * 1.001) {
      // solo advertir si hay plan pero no cubre (heurística simple)
    }
    if (totalVenta > 0 && cobradoPlan === 0) {
      push({
        tipo: 'plan_incompleto',
        entidadTipo: 'venta',
        entidadId: q.id,
        fecha: q.fechaCobro || q.fechaCotizacion,
        importe: totalVenta,
        moneda: q.moneda || 'USD',
        mensaje: `Venta de ${q.cliente} sin cobros registrados (${totalVenta.toFixed(2)} ${q.moneda || 'USD'}).`,
        accionSugerida: 'Definir plan de cobros.'
      });
    }
  });

  return alertas;
}