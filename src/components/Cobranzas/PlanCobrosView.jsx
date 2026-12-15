// PlanCobrosView.jsx - Módulo Cabecera-Detalle CRUD de Planes de Cobro al Cliente.
//
// Permite asociar a un Cliente y su Viaje (código COT-...) un plan de cuotas
// totalmente libre: el usuario define cuántas cuotas, en qué fechas y por qué
// importes (generando N cuotas iguales o cargándolas/editándolas una por una).
// Estas cuotas alimentan el Calendario de Cobros y las alertas de cobranza.
import React, { useState, useMemo } from 'react';
import {
  Calendar,
  Plus,
  Trash2,
  Edit2,
  Save,
  X,
  Split,
  Clock,
  Users,
  Plane,
  Wand2,
  CheckCircle2,
  AlertTriangle,
  Search
} from 'lucide-react';
import {
  crearPlanVacio,
  crearCuota,
  generarCuotasIguales,
  cargarPlanes,
  guardarPlanes,
  planDeVenta,
  recalcularCuotas,
  aplicacionesDesdePagos,
  validarCobertura,
  reprogramarCuota,
  dividirCuota
} from '../../services/planCobroService';
import { formatearMonto, formatFechaLarga, hoyISO } from '../../services/calendarioService';
import { normalizarServicios, TIPO_AEREO } from '../../services/serviciosService';

const ESTADO_BADGE = {
  pagada: 'badge-success',
  parcial: 'badge-warning',
  vencida: 'badge-danger',
  reprogramada: 'badge-info',
  dividida: 'badge-neutral',
  pendiente: 'badge-neutral'
};

export default function PlanCobrosView({
  cotizaciones = [],
  pagosClientes = [],
  planesCobro,
  onGuardarPlanes,
  initialVentaId = '',
  onActualizarPrecioVenta
}) {
  const [planesLocal, setPlanesLocal] = useState(() => cargarPlanes());
  const planes = Array.isArray(planesCobro) ? planesCobro : planesLocal;

  const persistir = (nuevos) => {
    setPlanesLocal(nuevos);
    guardarPlanes(nuevos);
    if (onGuardarPlanes) onGuardarPlanes(nuevos);
  };

  // Lista de clientes únicos a partir de las cotizaciones (para elegir primero el cliente)
  const clientesDisponibles = useMemo(() => {
    const set = new Set();
    (cotizaciones || []).forEach((q) => {
      if (q?.cliente && q.cliente !== 'Sin cliente') set.add(q.cliente.trim());
    });
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [cotizaciones]);

  const [clienteFiltro, setClienteFiltro] = useState('todos');
  const [busquedaCabecera, setBusquedaCabecera] = useState('');
  const [ventaSel, setVentaSel] = useState(() =>
    initialVentaId || (cotizaciones && cotizaciones.length ? cotizaciones[0].id : '')
  );
  const [precioVentaDraft, setPrecioVentaDraft] = useState('');

  // Estado para crear cabecera de plan + notas
  const [notasPlan, setNotasPlan] = useState('');
  const [planGuardadoOk, setPlanGuardadoOk] = useState(false);

  const guardarPlanExplicito = () => {
    if (!plan || !validacion.cubre || totalVenta <= 0 || cuotas.length === 0) return;
    const actualizados = planes.map((p) =>
      p.id === plan.id
        ? {
            ...p,
            totalVenta,
            estado: 'confirmado',
            confirmadoAt: new Date().toISOString(),
            clienteId: venta?.clienteId || p.clienteId || '',
            codigoTicket: venta?.codigoTicket || p.codigoTicket || ''
          }
        : p
    );
    persistir(actualizados);
    setPlanGuardadoOk(true);
    setTimeout(() => setPlanGuardadoOk(false), 3000);
    window.dispatchEvent(new CustomEvent('jf:toast', {
      detail: { message: 'Plan de cobro confirmado y vinculado al calendario de cobros', type: 'success' }
    }));
  };

  // Estado para generador rápido de N cuotas
  const [generador, setGenerador] = useState({
    cantidad: '3',
    fechaInicio: hoyISO(),
    frecuenciaDias: '30'
  });

  // Estado para carga manual de una cuota (Detalle)
  const [nuevaCuota, setNuevaCuota] = useState({
    concepto: '',
    observacion: '',
    importe: '',
    fecha: hoyISO()
  });

  // Modales CRUD sobre cuotas individuales
  const [editandoCuota, setEditandoCuota] = useState(null); // { id, concepto, observacion, importe, fechaPactada }
  const [reprog, setReprog] = useState(null); // { cuotaId, fecha, motivo }
  const [split, setSplit] = useState(null); // { cuotaId, partes:[{importe,fecha}] }

  // Cotizaciones filtradas por cliente seleccionado
  const viajesDelCliente = useMemo(() => {
    if (clienteFiltro === 'todos') return cotizaciones || [];
    return (cotizaciones || []).filter(
      (q) => (q.cliente || '').trim().toLowerCase() === clienteFiltro.trim().toLowerCase()
    );
  }, [cotizaciones, clienteFiltro]);

  const venta = useMemo(
    () => (cotizaciones || []).find((q) => q.id === ventaSel) || null,
    [cotizaciones, ventaSel]
  );

  const plan = useMemo(() => planDeVenta(planes, ventaSel), [planes, ventaSel]);
  const totalVenta = Number(venta?.precioVentaTotalManual || venta?.totalVenta || 0);
  const moneda = venta?.moneda || plan?.moneda || 'USD';

  const cobrosAplicados = useMemo(
    () => aplicacionesDesdePagos(pagosClientes, ventaSel),
    [pagosClientes, ventaSel]
  );

  const cuotas = useMemo(
    () => (plan ? recalcularCuotas(plan.cuotas, cobrosAplicados) : []),
    [plan, cobrosAplicados]
  );

  const validacion = useMemo(() => validarCobertura(cuotas, totalVenta), [cuotas, totalVenta]);

  // Desglose financiero del paquete: Neto Aéreo (cierre) + Neto Otros TTOO + Ganancia
  const estructuraFinanciera = useMemo(() => {
    if (!venta) return { netoAereo: 0, netoOtros: 0, netoTotal: 0, ganancia: 0 };
    const items = normalizarServicios(venta.servicios, { pax: venta.pax }).filter((it) => it.activo !== false);
    let netoAereo = 0;
    let netoOtros = 0;
    items.forEach((it) => {
      const ofertaCompra = (it.ofertas || []).find((o) => o.id === it.ofertaCompraId);
      const costo = Number(ofertaCompra?.costo ?? it.montoTotalNeto) || 0;
      if (it.tipo === TIPO_AEREO) netoAereo += costo;
      else netoOtros += costo;
    });
    const netoTotal = netoAereo + netoOtros;
    return {
      netoAereo,
      netoOtros,
      netoTotal,
      ganancia: Math.max(0, totalVenta - netoTotal)
    };
  }, [venta, totalVenta]);

  // Resumen de todos los planes creados (Cabeceras)
  const cabecerasFiltradas = useMemo(() => {
    const q = busquedaCabecera.trim().toLowerCase();
    return (planes || [])
      .map((p) => {
        const cot = (cotizaciones || []).find((c) => c.id === p.ventaId);
        const total = Number(cot?.precioVentaTotalManual || cot?.totalVenta || p.totalVenta || 0);
        const pagos = aplicacionesDesdePagos(pagosClientes, p.ventaId);
        const cuotasCalc = recalcularCuotas(p.cuotas || [], pagos);
        const cov = validarCobertura(cuotasCalc, total);
        const cobrado = cuotasCalc.reduce((acc, c) => acc + (Number(c.importeCobrado) || 0), 0);
        return {
          plan: p,
          cliente: cot?.cliente || p.clienteNombre || 'Sin cliente',
          destino: cot?.destino || p.destino || 'Sin destino',
          moneda: cot?.moneda || p.moneda || 'USD',
          totalVenta: total,
          cuotasCount: cuotasCalc.filter((c) => c.estado !== 'dividida').length,
          cov,
          cobrado
        };
      })
      .filter((item) => {
        if (!q) return true;
        return `${item.cliente} ${item.destino} ${item.plan.ventaId}`.toLowerCase().includes(q);
      });
  }, [planes, cotizaciones, pagosClientes, busquedaCabecera]);

  /* ------------------------- Operaciones Cabecera (CRUD) ------------------------- */

  const handleSeleccionarCliente = (nuevoCliente) => {
    setClienteFiltro(nuevoCliente);
    const lista =
      nuevoCliente === 'todos'
        ? cotizaciones || []
        : (cotizaciones || []).filter(
            (q) => (q.cliente || '').trim().toLowerCase() === nuevoCliente.trim().toLowerCase()
          );
    if (lista.length > 0 && !lista.some((q) => q.id === ventaSel)) {
      setVentaSel(lista[0].id);
    }
  };

  const crearPlan = () => {
    if (!ventaSel || !venta || plan) return;
    const nuevo = crearPlanVacio(ventaSel, totalVenta, moneda, {
      clienteId: venta.clienteId || '',
      codigoTicket: venta.codigoTicket || (venta.id ? String(venta.id).replace(/^COT-/, 'TK-') : ''),
      clienteNombre: venta.cliente || '',
      destino: venta.destino || '',
      notas: notasPlan.trim()
    });
    persistir([...planes, nuevo]);
    setNotasPlan('');
  };

  const actualizarNotasPlan = (nuevoTexto) => {
    if (!plan) return;
    persistir(planes.map((p) => (p.id === plan.id ? { ...p, notas: nuevoTexto } : p)));
  };

  const eliminarPlan = (planId) => {
    if (!window.confirm('¿Eliminar este plan de cobros y todas sus cuotas?')) return;
    persistir(planes.filter((p) => p.id !== planId));
  };

  /* ------------------------- Operaciones Detalle (CRUD) -------------------------- */

  const aplicarGeneradorCuotas = () => {
    if (!plan) return;
    if (
      plan.cuotas.length > 0 &&
      !window.confirm('Esto reemplazará las cuotas actuales de este plan por la nueva distribución. ¿Continuar?')
    ) {
      return;
    }
    const generadas = generarCuotasIguales({
      totalVenta,
      cantidad: Number(generador.cantidad) || 2,
      fechaInicio: generador.fechaInicio || hoyISO(),
      frecuenciaDias: Number(generador.frecuenciaDias) || 30
    });
    persistir(
      planes.map((p) =>
        p.id === plan.id ? { ...p, totalVenta, cuotas: generadas } : p
      )
    );
  };

  const generarConSenaAereo = () => {
    if (!plan || estructuraFinanciera.netoAereo <= 0) return;
    if (
      plan.cuotas.length > 0 &&
      !window.confirm('Esto reemplazará las cuotas actuales poniendo el Neto Aéreo como Cuota 1 (Cierre) y el resto en cuotas. ¿Continuar?')
    ) {
      return;
    }
    const sena = Math.min(totalVenta, Math.round(estructuraFinanciera.netoAereo * 100) / 100);
    const saldoRestante = Math.max(0, Math.round((totalVenta - sena) * 100) / 100);
    const fechaBase = generador.fechaInicio || hoyISO();
    const freq = Number(generador.frecuenciaDias) || 30;
    const cuota1 = crearCuota({
      importe: sena,
      fecha: fechaBase,
      numero: 1,
      concepto: 'Cuota 1 · Cierre (Neto Aéreo)'
    });
    let cuotasRestantes = [];
    if (saldoRestante > 0.01) {
      const cantResto = Math.max(1, (Number(generador.cantidad) || 2) - 1);
      const [anio, mm, dd] = fechaBase.split('-').map(Number);
      const d2 = new Date(anio, mm - 1, dd + freq);
      const fecha2 = `${d2.getFullYear()}-${String(d2.getMonth() + 1).padStart(2, '0')}-${String(d2.getDate()).padStart(2, '0')}`;
      cuotasRestantes = generarCuotasIguales({
        totalVenta: saldoRestante,
        cantidad: cantResto,
        fechaInicio: fecha2,
        frecuenciaDias: freq
      }).map((c, idx) => ({
        ...c,
        numero: idx + 2,
        concepto: `Cuota ${idx + 2} (TTOO / Saldo)`
      }));
    }
    persistir(
      planes.map((p) =>
        p.id === plan.id ? { ...p, totalVenta, cuotas: [cuota1, ...cuotasRestantes] } : p
      )
    );
  };

  const agregarCuota = () => {
    if (!plan) return;
    const imp = Number(nuevaCuota.importe);
    if (!imp || imp <= 0) return;
    const numero = plan.cuotas.length + 1;
    const cuota = crearCuota({
      importe: imp,
      fecha: nuevaCuota.fecha || hoyISO(),
      numero,
      concepto: nuevaCuota.concepto.trim() || `Cuota ${numero}`,
      observacion: (nuevaCuota.observacion || '').trim()
    });
    persistir(
      planes.map((p) => (p.id === plan.id ? { ...p, cuotas: [...p.cuotas, cuota] } : p))
    );
    setNuevaCuota({ concepto: '', observacion: '', importe: '', fecha: nuevaCuota.fecha });
  };

  const agregarCuotaPorRestante = () => {
    if (!plan) return;
    const restante = Math.round((totalVenta - validacion.suma) * 100) / 100;
    if (restante <= 0) return;
    const numero = plan.cuotas.length + 1;
    const cuota = crearCuota({
      importe: restante,
      fecha: nuevaCuota.fecha || hoyISO(),
      numero,
      concepto: numero === 1 ? 'Pago único' : 'Saldo final'
    });
    persistir(
      planes.map((p) => (p.id === plan.id ? { ...p, cuotas: [...p.cuotas, cuota] } : p))
    );
  };

  const guardarEdicionCuota = () => {
    if (!plan || !editandoCuota) return;
    const imp = Number(editandoCuota.importe);
    if (!imp || imp <= 0) return;
    const cuotasNuevas = plan.cuotas.map((c) =>
      c.id === editandoCuota.id
        ? {
            ...c,
            concepto: editandoCuota.concepto,
            observacion: editandoCuota.observacion || '',
            importe: imp,
            fechaPactada: editandoCuota.fechaPactada,
            fechaVencimiento: editandoCuota.fechaPactada
          }
        : c
    );
    persistir(planes.map((p) => (p.id === plan.id ? { ...p, cuotas: cuotasNuevas } : p)));
    setEditandoCuota(null);
  };

  const eliminarCuota = (cuotaId) => {
    if (!plan) return;
    persistir(
      planes.map((p) =>
        p.id === plan.id ? { ...p, cuotas: p.cuotas.filter((c) => c.id !== cuotaId) } : p
      )
    );
  };

  const guardarReprog = () => {
    if (!plan || !reprog) return;
    const cuotasNuevas = plan.cuotas.map((c) =>
      c.id === reprog.cuotaId ? reprogramarCuota(c, reprog.fecha, reprog.motivo) : c
    );
    persistir(planes.map((p) => (p.id === plan.id ? { ...p, cuotas: cuotasNuevas } : p)));
    setReprog(null);
  };

  const iniciarSplit = (cuota) => {
    setSplit({
      cuotaId: cuota.id,
      partes: [
        { importe: (cuota.importe / 2).toFixed(2), fecha: cuota.fechaPactada },
        { importe: (cuota.importe / 2).toFixed(2), fecha: cuota.fechaPactada }
      ]
    });
  };

  const guardarSplit = () => {
    if (!plan || !split) return;
    const cuota = plan.cuotas.find((c) => c.id === split.cuotaId);
    if (!cuota) return;
    const partes = split.partes.filter((p) => Number(p.importe) > 0);
    if (partes.length < 2) return;
    const { original, nuevas } = dividirCuota(cuota, partes);
    const cuotasNuevas = plan.cuotas.map((c) => (c.id === cuota.id ? original : c)).concat(nuevas);
    persistir(planes.map((p) => (p.id === plan.id ? { ...p, cuotas: cuotasNuevas } : p)));
    setSplit(null);
  };

  const totalCobradoPlan = cuotas.reduce((acc, c) => acc + (Number(c.importeCobrado) || 0), 0);
  const saldoTotalPlan = Math.max(0, totalVenta - totalCobradoPlan);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '1220px' }}>
      {/* 1. CABECERA: Selección de Cliente y Código de Viaje para Asociar Plan */}
      <div className="card">
        <div className="card-header">
          <div className="card-title-group">
            <div className="card-icon">
              <Users size={18} />
            </div>
            <div>
              <h3 className="card-title">Asociar Plan de Cobros a Cliente y Viaje</h3>
              <p className="card-subtitle">
                Elegí el cliente y su código de viaje para definir libremente cuántas cuotas paga, en qué fechas y por qué importes.
              </p>
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
            gap: '12px',
            alignItems: 'end'
          }}
        >
          <div>
            <label className="form-label">1. Filtrar por Cliente</label>
            <select
              className="select-field"
              value={clienteFiltro}
              onChange={(e) => handleSeleccionarCliente(e.target.value)}
            >
              <option value="todos">Todos los clientes ({clientesDisponibles.length})</option>
              {clientesDisponibles.map((cli) => (
                <option key={cli} value={cli}>
                  {cli}
                </option>
              ))}
            </select>
          </div>

          <div style={{ gridColumn: 'span 2' }}>
            <label className="form-label">2. Viaje / Código de Viaje asociado</label>
            <select
              className="select-field"
              value={ventaSel}
              onChange={(e) => setVentaSel(e.target.value)}
            >
              {viajesDelCliente.length === 0 && <option value="">Sin viajes registrados</option>}
              {viajesDelCliente.map((q) => (
                <option key={q.id} value={q.id}>
                  [{q.id}] {q.cliente} — {q.destino || 'Sin destino'} ·{' '}
                  {formatearMonto(Number(q.precioVentaTotalManual || q.totalVenta || 0), q.moneda || 'USD')}
                </option>
              ))}
            </select>
          </div>
        </div>

        {venta && !plan && (
          <div
            className="panel-inset"
            style={{
              marginTop: '14px',
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap'
            }}
          >
            <div style={{ flex: 1, minWidth: '240px' }}>
              <label className="form-label">Notas / Condiciones del plan (opcional)</label>
              <input
                className="input-field"
                value={notasPlan}
                onChange={(e) => setNotasPlan(e.target.value)}
                placeholder="Ej. Seña inicial + 3 cuotas mensuales antes del viaje..."
              />
            </div>
            <button className="btn btn-primary" onClick={crearPlan}>
              <Plus size={16} />
              <span>Crear plan de cobros para este viaje</span>
            </button>
          </div>
        )}
      </div>

      {/* 2. DETALLE DEL PLAN ACTIVO (Cabecera + Cuotas CRUD) */}
      {venta && plan && (
        <div className="card">
          <div className="card-header">
            <div className="card-title-group">
              <div className="card-icon">
                <Plane size={18} />
              </div>
              <div>
                <h3 className="card-title">
                  Plan de Cobros · {venta.cliente} ({venta.id})
                </h3>
                <p className="card-subtitle">
                  {venta.destino || 'Sin destino'} · {venta.pax || 1} PAX
                  {plan.notas ? ` · ${plan.notas}` : ''}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              <span className={`badge ${validacion.cubre ? 'badge-success' : 'badge-warning'}`}>
                {validacion.cubre ? (
                  <>
                    <CheckCircle2 size={12} /> Total cubierto 100%
                  </>
                ) : (
                  <>
                    <AlertTriangle size={12} /> Diferencia: {formatearMonto(validacion.diff, moneda)}
                  </>
                )}
              </span>
              <button
                className="btn btn-danger btn-sm"
                onClick={() => eliminarPlan(plan.id)}
                title="Eliminar plan completo"
              >
                <Trash2 size={14} />
                <span>Eliminar plan</span>
              </button>
            </div>
          </div>

          {/* Definición independiente: Costo Neto vs Precio de Venta al Cliente */}
          <div
            className="panel-inset"
            style={{
              marginBottom: '16px',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: '12px',
              alignItems: 'end'
            }}
          >
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Costo Neto del Viaje (Proveedores)
              </div>
              <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 800, marginTop: '4px' }}>
                {formatearMonto(estructuraFinanciera.netoTotal, moneda)}
              </div>
            </div>
            <div>
              <label className="form-label">Precio de venta acordado al cliente ({moneda})</label>
              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="input-field mono"
                  placeholder={totalVenta > 0 ? String(totalVenta) : 'Ej: 2750'}
                  value={precioVentaDraft !== '' ? precioVentaDraft : (totalVenta > 0 ? String(totalVenta) : '')}
                  onChange={(e) => setPrecioVentaDraft(e.target.value)}
                />
                {onActualizarPrecioVenta && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      const val = Number(precioVentaDraft !== '' ? precioVentaDraft : totalVenta);
                      if (val > 0) {
                        onActualizarPrecioVenta(venta.id, val);
                        persistir(planes.map((p) => (p.id === plan.id ? { ...p, totalVenta: val } : p)));
                        setPrecioVentaDraft('');
                      }
                    }}
                  >
                    Aplicar
                  </button>
                )}
              </div>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Margen Bruto (Venta − Costo Neto)
              </div>
              <div
                className="mono"
                style={{
                  fontSize: '1.15rem',
                  fontWeight: 800,
                  marginTop: '4px',
                  color: totalVenta - estructuraFinanciera.netoTotal >= 0 ? 'var(--success)' : 'var(--danger)'
                }}
              >
                {formatearMonto(totalVenta - estructuraFinanciera.netoTotal, moneda)}
              </div>
            </div>
          </div>

          {/* Métricas resumen */}
          <div className="metrics-strip" style={{ marginBottom: '18px' }}>
            <div className="metric-card">
              <div className="metric-label">Precio Total de Venta</div>
              <div className="metric-value">{formatearMonto(totalVenta, moneda)}</div>
              <div className="metric-sub">{cuotas.filter((c) => c.estado !== 'dividida').length} cuota(s)</div>
            </div>
            <div className="metric-card">
              <div className="metric-label">Total Distribuido en Cuotas</div>
              <div className="metric-value">{formatearMonto(validacion.suma, moneda)}</div>
              <div className="metric-sub">
                {validacion.cubre && totalVenta > 0
                  ? 'Cuadra exacto con la venta'
                  : `Pendiente de distribuir: ${formatearMonto(Math.max(0, totalVenta - validacion.suma), moneda)}`}
              </div>
            </div>
            <div className="metric-card">
              <div className="metric-label">Saldo Pendiente de Distribuir</div>
              <div className="metric-value" style={{ color: validacion.cubre ? 'var(--success)' : 'var(--warning)' }}>
                {formatearMonto(Math.round((totalVenta - validacion.suma) * 100) / 100, moneda)}
              </div>
              <div className="metric-sub">
                Estado: {validacion.cubre && totalVenta > 0 ? 'Válido para confirmar' : 'Incompleto'}
              </div>
            </div>
            <div className="metric-card">
              <div className="metric-label">Saldo Compromisos</div>
              <div className="metric-value" style={{ color: saldoTotalPlan > 0 ? 'var(--warning)' : 'var(--success)' }}>
                {formatearMonto(saldoTotalPlan, moneda)}
              </div>
              <div className="metric-sub">Cobrado: {formatearMonto(totalCobradoPlan, moneda)}</div>
            </div>
          </div>

          {/* Generador rápido de N cuotas + Nota del plan */}
          <div
            className="panel-inset"
            style={{
              marginBottom: '16px',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
              gap: '10px',
              alignItems: 'end'
            }}
          >
            <div>
              <label className="form-label">Generar N cuotas iguales</label>
              <input
                type="number"
                min="1"
                max="36"
                className="input-field"
                value={generador.cantidad}
                onChange={(e) => setGenerador({ ...generador, cantidad: e.target.value })}
              />
            </div>
            <div>
              <label className="form-label">1er vencimiento</label>
              <input
                type="date"
                className="input-field"
                value={generador.fechaInicio}
                onChange={(e) => setGenerador({ ...generador, fechaInicio: e.target.value })}
              />
            </div>
            <div>
              <label className="form-label">Nota del plan</label>
              <input
                className="input-field"
                value={plan.notas || ''}
                onChange={(e) => actualizarNotasPlan(e.target.value)}
                placeholder="Acuerdo con el cliente..."
              />
            </div>
            <div style={{ gridColumn: '1 / -1', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', paddingTop: '4px' }}>
              <button className="btn btn-secondary" onClick={aplicarGeneradorCuotas}>
                <Wand2 size={14} />
                <span>Generar cuotas iguales</span>
              </button>
              {estructuraFinanciera.netoAereo > 0 && totalVenta > estructuraFinanciera.netoAereo && (
                <button
                  className="btn btn-primary"
                  style={{ whiteSpace: 'normal', textAlign: 'left', height: 'auto', padding: '8px 14px' }}
                  onClick={generarConSenaAereo}
                  title="Cuota 1 cubre el monto del aéreo y el resto se reparte en cuotas hasta cubrir el precio final de venta al cliente"
                >
                  <Plane size={14} style={{ flexShrink: 0 }} />
                  <span>Cuota 1 = Aéreo ({formatearMonto(estructuraFinanciera.netoAereo, moneda)}) + cuotas hasta venta ({formatearMonto(totalVenta, moneda)})</span>
                </button>
              )}
            </div>
          </div>

          {/* Composición financiera: Neto Aéreo + Otros TTOO + Ganancia + Cobertura Cuota 1 */}
          {estructuraFinanciera.netoTotal > 0 && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '14px',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 14px',
                borderRadius: '8px',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border)',
                marginBottom: '14px',
                fontSize: '0.8rem'
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px' }}>
                <span>Neto Aéreo (Aero): <strong className="mono">{formatearMonto(estructuraFinanciera.netoAereo, moneda)}</strong></span>
                <span>Otros TTOO (Hotel/Serv.): <strong className="mono">{formatearMonto(estructuraFinanciera.netoOtros, moneda)}</strong></span>
                <span>Total Neto: <strong className="mono">{formatearMonto(estructuraFinanciera.netoTotal, moneda)}</strong></span>
                <span>Ganancia agencia: <strong className="mono" style={{ color: 'var(--success)' }}>{formatearMonto(estructuraFinanciera.ganancia, moneda)}</strong></span>
              </div>
              {cuotas.length > 0 && estructuraFinanciera.netoAereo > 0 && (
                <div>
                  {Number(cuotas[0]?.importe || 0) + 0.01 >= estructuraFinanciera.netoAereo ? (
                    <span className="badge badge-success">
                      Cuota 1 ({formatearMonto(cuotas[0]?.importe, moneda)}) cubre el Neto Aéreo
                    </span>
                  ) : (
                    <span className="badge badge-warning">
                      Cuota 1 ({formatearMonto(cuotas[0]?.importe, moneda)}) menor al Neto Aéreo ({formatearMonto(estructuraFinanciera.netoAereo, moneda)})
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Formulario manual de carga de cuota (Detalle) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1.4fr 1fr 1fr auto auto',
              gap: '10px',
              alignItems: 'end',
              marginBottom: '16px'
            }}
          >
            <div>
              <label className="form-label">Concepto / Detalle de la cuota</label>
              <input
                className="input-field"
                value={nuevaCuota.concepto}
                onChange={(e) => setNuevaCuota({ ...nuevaCuota, concepto: e.target.value })}
                placeholder={`Ej. Seña, Cuota ${cuotas.length + 1}, Saldo...`}
              />
            </div>
            <div>
              <label className="form-label">Observación</label>
              <input
                className="input-field"
                value={nuevaCuota.observacion}
                onChange={(e) => setNuevaCuota({ ...nuevaCuota, observacion: e.target.value })}
                placeholder="Comentario opcional..."
              />
            </div>
            <div>
              <label className="form-label">Importe ({moneda})</label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="input-field mono"
                value={nuevaCuota.importe}
                onChange={(e) => setNuevaCuota({ ...nuevaCuota, importe: e.target.value })}
                placeholder="0.00"
              />
            </div>
            <div>
              <label className="form-label">Fecha de vencimiento</label>
              <input
                type="date"
                className="input-field"
                value={nuevaCuota.fecha}
                onChange={(e) => setNuevaCuota({ ...nuevaCuota, fecha: e.target.value })}
              />
            </div>
            <button className="btn btn-primary" onClick={agregarCuota}>
              <Plus size={15} />
              <span>Agregar cuota</span>
            </button>
            {totalVenta - validacion.suma > 0.01 && (
              <button
                className="btn btn-outline"
                onClick={agregarCuotaPorRestante}
                title="Crea una cuota con el saldo restante sin asignar"
              >
                + Por el saldo ({formatearMonto(totalVenta - validacion.suma, moneda)})
              </button>
            )}
          </div>

          {/* Tabla Detalle de Cuotas */}
          <div className="jf-table-wrap">
            <table className="jf-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Concepto</th>
                  <th>Fecha pactada</th>
                  <th>Fecha original</th>
                  <th style={{ textAlign: 'right' }}>Importe</th>
                  <th style={{ textAlign: 'right' }}>Cobrado</th>
                  <th style={{ textAlign: 'right' }}>Saldo</th>
                  <th>Estado</th>
                  <th style={{ textAlign: 'right' }}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {cuotas.length === 0 && (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px' }}>
                      Sin cuotas cargadas todavía. Usá el generador o agregá cuotas manualmente arriba.
                    </td>
                  </tr>
                )}
                {cuotas.map((c, i) => (
                  <tr key={c.id}>
                    <td>
                      <strong>{i + 1}</strong>
                    </td>
                    <td>
                      <strong>{c.concepto || `Cuota ${i + 1}`}</strong>
                      {(c.observacion || c.motivo) && (
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{c.observacion || c.motivo}</div>
                      )}
                    </td>
                    <td>{formatFechaLarga(c.fechaPactada)}</td>
                    <td style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                      {c.fechaOriginal && c.fechaOriginal !== c.fechaPactada
                        ? formatFechaLarga(c.fechaOriginal)
                        : '—'}
                    </td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                      {formatearMonto(c.importe, moneda)}
                    </td>
                    <td className="mono" style={{ textAlign: 'right', color: 'var(--success)' }}>
                      {formatearMonto(c.importeCobrado, moneda)}
                    </td>
                    <td
                      className="mono"
                      style={{
                        textAlign: 'right',
                        fontWeight: 700,
                        color: c.saldoPendiente > 0 ? 'var(--danger)' : 'var(--success)'
                      }}
                    >
                      {formatearMonto(c.saldoPendiente, moneda)}
                    </td>
                    <td>
                      <span className={`badge ${ESTADO_BADGE[c.estado] || 'badge-neutral'}`}>{c.estado}</span>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: '4px' }}>
                        <button
                          className="btn btn-secondary btn-sm btn-icon-only"
                          title="Editar importe o fecha"
                          onClick={() =>
                            setEditandoCuota({
                              id: c.id,
                              concepto: c.concepto || `Cuota ${i + 1}`,
                              observacion: c.observacion || c.motivo || '',
                              importe: String(c.importe),
                              fechaPactada: c.fechaPactada
                            })
                          }
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          className="btn btn-secondary btn-sm btn-icon-only"
                          title="Reprogramar fecha"
                          onClick={() => setReprog({ cuotaId: c.id, fecha: c.fechaPactada, motivo: c.motivo || '' })}
                        >
                          <Clock size={13} />
                        </button>
                        <button
                          className="btn btn-secondary btn-sm btn-icon-only"
                          title="Dividir cuota en partes"
                          onClick={() => iniciarSplit(c)}
                        >
                          <Split size={13} />
                        </button>
                        <button
                          className="btn btn-danger btn-sm btn-icon-only"
                          title="Eliminar cuota"
                          onClick={() => eliminarCuota(c.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              {cuotas.length > 0 && (
                <tfoot>
                  <tr style={{ background: 'var(--bg-subtle)', fontWeight: 700 }}>
                    <td colSpan={4}>
                      Total caída de cuotas ({cuotas.filter((x) => x.estado !== 'dividida').length} cuota/s)
                      <span style={{ fontWeight: 400, color: 'var(--text-muted)', marginLeft: '8px', fontSize: '0.8rem' }}>
                        · Venta al cliente: <strong className="mono">{formatearMonto(totalVenta, moneda)}</strong>
                      </span>
                    </td>
                    <td className="mono" style={{ textAlign: 'right', color: validacion.cubre ? 'var(--success)' : 'var(--warning)' }}>
                      {formatearMonto(validacion.suma, moneda)}
                    </td>
                    <td className="mono" style={{ textAlign: 'right', color: 'var(--success)' }}>
                      {formatearMonto(totalCobradoPlan, moneda)}
                    </td>
                    <td className="mono" style={{ textAlign: 'right', color: saldoTotalPlan > 0 ? 'var(--danger)' : 'var(--success)' }}>
                      {formatearMonto(saldoTotalPlan, moneda)}
                    </td>
                    <td colSpan={2}>
                      {validacion.cubre ? (
                        <span className="badge badge-success">
                          <CheckCircle2 size={12} /> Cubre 100% venta
                        </span>
                      ) : (
                        <span className="badge badge-warning">
                          Dif.: {formatearMonto(validacion.diff, moneda)}
                        </span>
                      )}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {/* Pie del constructor: resumen de cobertura + Guardar plan de cobro */}
          <div
            style={{
              marginTop: '16px',
              paddingTop: '14px',
              borderTop: '1px solid var(--border)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px'
            }}
          >
            <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Planificado en cuotas: <strong className="mono">{formatearMonto(validacion.suma, moneda)}</strong>
              {' / '}
              Precio de venta al cliente: <strong className="mono">{formatearMonto(totalVenta, moneda)}</strong>
              {!validacion.cubre && (
                <span style={{ marginLeft: '8px', color: 'var(--warning)', fontWeight: 600 }}>
                  (Diferencia: {formatearMonto(validacion.diff, moneda)})
                </span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              {planGuardadoOk && (
                <span className="badge badge-success">
                  <CheckCircle2 size={13} /> Plan guardado en el sistema
                </span>
              )}
              <button
                type="button"
                className="btn btn-primary"
                onClick={guardarPlanExplicito}
                disabled={!validacion.cubre || totalVenta <= 0 || cuotas.length === 0}
                title={
                  !validacion.cubre
                    ? 'La suma de las cuotas debe coincidir exactamente con el precio total de venta'
                    : 'Confirmar y guardar plan de cobro'
                }
              >
                <Save size={15} />
                <span>Confirmar y guardar plan de cobro</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. LISTADO DE CABECERAS: Todos los Planes de Cobro Creados */}
      <div className="card">
        <div className="card-header">
          <div className="card-title-group">
            <div className="card-icon">
              <Calendar size={18} />
            </div>
            <div>
              <h3 className="card-title">Planes de Cobro Registrados ({planes.length})</h3>
              <p className="card-subtitle">
                Vista general de todos los planes asociados a clientes y sus códigos de viaje
              </p>
            </div>
          </div>

          <div style={{ position: 'relative', minWidth: '240px' }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)'
              }}
            />
            <input
              className="input-field"
              style={{ paddingLeft: '30px', height: '34px' }}
              placeholder="Buscar cliente o código..."
              value={busquedaCabecera}
              onChange={(e) => setBusquedaCabecera(e.target.value)}
            />
          </div>
        </div>

        {cabecerasFiltradas.length === 0 ? (
          <div className="empty-state">
            <h3>No hay planes de cobro registrados</h3>
            <p>Seleccioná un cliente y su viaje arriba para crear el primer plan en cuotas.</p>
          </div>
        ) : (
          <div className="jf-table-wrap">
            <table className="jf-table">
              <thead>
                <tr>
                  <th>Código Viaje</th>
                  <th>Cliente</th>
                  <th>Destino</th>
                  <th style={{ textAlign: 'right' }}>Total Viaje</th>
                  <th style={{ textAlign: 'center' }}>Cuotas</th>
                  <th style={{ textAlign: 'right' }}>Planificado</th>
                  <th style={{ textAlign: 'right' }}>Cobrado</th>
                  <th style={{ textAlign: 'right' }}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {cabecerasFiltradas.map((row) => {
                  const esActivo = row.plan.ventaId === ventaSel;
                  return (
                    <tr
                      key={row.plan.id}
                      style={{ background: esActivo ? 'var(--primary-soft)' : undefined }}
                    >
                      <td>
                        <strong className="mono">{row.plan.ventaId}</strong>
                      </td>
                      <td>
                        <strong>{row.cliente}</strong>
                      </td>
                      <td>{row.destino}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>
                        {formatearMonto(row.totalVenta, row.moneda)}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span className="badge badge-info">{row.cuotasCount}</span>
                      </td>
                      <td className="mono" style={{ textAlign: 'right' }}>
                        {formatearMonto(row.cov.suma, row.moneda)}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', color: 'var(--success)' }}>
                        {formatearMonto(row.cobrado, row.moneda)}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: '6px' }}>
                          <button
                            className={`btn btn-sm ${esActivo ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => setVentaSel(row.plan.ventaId)}
                          >
                            {esActivo ? 'Editando' : 'Abrir'}
                          </button>
                          <button
                            className="btn btn-danger btn-sm btn-icon-only"
                            onClick={() => eliminarPlan(row.plan.id)}
                            title="Eliminar plan"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Editar cuota */}
      {editandoCuota && (
        <div className="modal-backdrop" onClick={() => setEditandoCuota(null)}>
          <div className="modal-content" style={{ maxWidth: '460px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="card-title">Editar cuota</h3>
              <button className="modal-close-btn" onClick={() => setEditandoCuota(null)}>
                ×
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label className="form-label">Concepto</label>
                <input
                  className="input-field"
                  value={editandoCuota.concepto}
                  onChange={(e) => setEditandoCuota({ ...editandoCuota, concepto: e.target.value })}
                />
              </div>
              <div>
                <label className="form-label">Observación</label>
                <input
                  className="input-field"
                  value={editandoCuota.observacion || ''}
                  onChange={(e) => setEditandoCuota({ ...editandoCuota, observacion: e.target.value })}
                />
              </div>
              <div>
                <label className="form-label">Importe ({moneda})</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="input-field mono"
                  value={editandoCuota.importe}
                  onChange={(e) => setEditandoCuota({ ...editandoCuota, importe: e.target.value })}
                />
              </div>
              <div>
                <label className="form-label">Fecha pactada</label>
                <input
                  type="date"
                  className="input-field"
                  value={editandoCuota.fechaPactada}
                  onChange={(e) => setEditandoCuota({ ...editandoCuota, fechaPactada: e.target.value })}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setEditandoCuota(null)}>
                <X size={14} /> Cancelar
              </button>
              <button className="btn btn-primary" onClick={guardarEdicionCuota}>
                <Save size={14} /> Guardar cambios
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Reprogramar cuota */}
      {reprog && (
        <div className="modal-backdrop" onClick={() => setReprog(null)}>
          <div className="modal-content" style={{ maxWidth: '440px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="card-title">Reprogramar cuota</h3>
              <button className="modal-close-btn" onClick={() => setReprog(null)}>
                ×
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label className="form-label">Nueva fecha</label>
                <input
                  type="date"
                  className="input-field"
                  value={reprog.fecha}
                  onChange={(e) => setReprog({ ...reprog, fecha: e.target.value })}
                />
              </div>
              <div>
                <label className="form-label">Motivo</label>
                <input
                  type="text"
                  className="input-field"
                  value={reprog.motivo}
                  onChange={(e) => setReprog({ ...reprog, motivo: e.target.value })}
                  placeholder="Ej. Pedido del cliente"
                />
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setReprog(null)}>
                <X size={14} /> Cancelar
              </button>
              <button className="btn btn-primary" onClick={guardarReprog}>
                <Save size={14} /> Guardar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Dividir cuota */}
      {split && (
        <div className="modal-backdrop" onClick={() => setSplit(null)}>
          <div className="modal-content" style={{ maxWidth: '480px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="card-title">Dividir cuota en partes</h3>
              <button className="modal-close-btn" onClick={() => setSplit(null)}>
                ×
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {split.partes.map((p, i) => (
                <div key={i} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <input
                    type="number"
                    className="input-field mono"
                    placeholder="Importe"
                    value={p.importe}
                    onChange={(e) => {
                      const copia = [...split.partes];
                      copia[i] = { ...copia[i], importe: e.target.value };
                      setSplit({ ...split, partes: copia });
                    }}
                    style={{ flex: 1 }}
                  />
                  <input
                    type="date"
                    className="input-field"
                    value={p.fecha}
                    onChange={(e) => {
                      const copia = [...split.partes];
                      copia[i] = { ...copia[i], fecha: e.target.value };
                      setSplit({ ...split, partes: copia });
                    }}
                  />
                  <button
                    className="btn btn-danger btn-sm btn-icon-only"
                    onClick={() => {
                      const copia = split.partes.filter((_, j) => j !== i);
                      setSplit({ ...split, partes: copia });
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              <div>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setSplit({
                      ...split,
                      partes: [
                        ...split.partes,
                        { importe: '', fecha: split.partes[0]?.fecha || hoyISO() }
                      ]
                    })
                  }
                >
                  <Plus size={13} /> Agregar parte
                </button>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setSplit(null)}>
                <X size={14} /> Cancelar
              </button>
              <button className="btn btn-primary" onClick={guardarSplit}>
                <Save size={14} /> Dividir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
