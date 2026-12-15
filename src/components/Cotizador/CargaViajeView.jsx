// CargaViajeView.jsx - Segunda etapa del flujo operativo de JureFinance.
// Registra un viaje concretado asociado a un cliente (1:N), compone el viaje
// mediante servicios (Aero con liquidación automática por período de emisión,
// y otros proveedores como Azabache con regla de compromiso de pago), y muestra
// las obligaciones acumuladas en las Cuentas / Cajas de Proveedores.
// Alcance estricto: no incluye precio de venta al cliente, cobros ni pagos efectivos.
import React, { useEffect, useMemo, useState } from 'react';
import {
  Plane,
  Building2,
  Calendar,
  Plus,
  Edit2,
  Trash2,
  Save,
  Users,
  MapPin,
  ShieldCheck,
  Car,
  Hotel,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Wallet,
  X,
  Lock,
  Unlock,
  Compass,
  CreditCard,
  Search
} from 'lucide-react';
import RegistrarCobroModal from '../Cobranzas/RegistrarCobroModal';
import {
  derivarCobrosDesdeCotizaciones,
  imputarPagosPorViaje
} from '../../services/cobroService';
import './cargaViaje.css';
import { cargarAuditoria, registrarAuditoria } from '../../services/auditoriaService';
import {
  SECCION_LABEL,
  TIPO_AEREO,
  createEmptyOferta,
  normalizarItem,
  nuevoIdItem,
  proveedorIdDe,
  redondear
} from '../../services/serviciosService';
import {
  resolverVencimientoAero,
  resolverVencimientoProveedor
} from '../../services/ttoService';
import {
  formatFechaLarga,
  formatearMonto,
  hoyISO
} from '../../services/calendarioService';
import {
  crearPlanVacio,
  crearCuota,
  generarCuotasIguales,
  planDeVenta,
  validarCobertura,
  recalcularCuotas,
  aplicacionesDesdePagos
} from '../../services/planCobroService';

const TIPOS_NO_AEREOS = [
  { value: 'hotel', label: 'Hoteles', icon: Hotel },
  { value: 'alquiler_autos', label: 'Alquiler de automóviles', icon: Car },
  { value: 'excursiones', label: 'Excursiones', icon: Compass },
  { value: 'traslados', label: 'Traslados', icon: Car },
  { value: 'asistencia', label: 'Asistencia al viajero', icon: ShieldCheck },
  { value: 'extra', label: 'Otros servicios', icon: Sparkles }
];

const ICONO_TIPO = {
  aereo: Plane,
  hotel: Hotel,
  asistencia: ShieldCheck,
  alquiler_autos: Car,
  traslados: Car,
  excursiones: Compass,
  extra: Sparkles
};

export default function CargaViajeView({
  initialQuote,
  onSaveQuote,
  operadoresList = [],
  configMensual = [],
  clientes = [],
  cotizaciones = [],
  pagosTTOO = [],
  planesCobro = [],
  pagosClientes = [],
  cajas = [],
  onGuardarPlanes,
  onRegistrarCobroCliente,
  onIrAClientes,
  onAddOperador,
  onUpdateOperador,
  onSelectQuote,
  onVolverHub
}) {
  const hoy = hoyISO();

  const [clienteId, setClienteId] = useState(initialQuote?.clienteId || '');
  const [clienteNombre, setClienteNombre] = useState(initialQuote?.cliente || '');
  const [dniCliente, setDniCliente] = useState(initialQuote?.dniCliente || '');
  const [emailCliente, setEmailCliente] = useState(initialQuote?.emailCliente || '');
  const [telefonoCliente, setTelefonoCliente] = useState(initialQuote?.telefonoCliente || '');
  const [busquedaCli, setBusquedaCli] = useState('');
  const [mostrarResultadosCli, setMostrarResultadosCli] = useState(false);

  const [destino, setDestino] = useState(initialQuote?.destino || '');
  const [fechaViajeInicio, setFechaViajeInicio] = useState(initialQuote?.fechaViajeInicio || '');
  const [fechaViajeFin, setFechaViajeFin] = useState(initialQuote?.fechaViajeFin || '');
  const moneda = 'USD';
  const tieneVentaInicial = Number(initialQuote?.precioVentaTotalManual) > 0;
  const [modoPrecioVenta, setModoPrecioVenta] = useState(tieneVentaInicial ? 'fijo' : 'porcentaje');
  const [porcentajeGanancia, setPorcentajeGanancia] = useState('20');
  const [precioVentaAcordado, setPrecioVentaAcordado] = useState(
    tieneVentaInicial ? String(initialQuote.precioVentaTotalManual) : ''
  );
  const [notas, setNotas] = useState(initialQuote?.notas || '');

  const [excepcionHabilitada, setExcepcionHabilitada] = useState(false);
  const [modalExcepcion, setModalExcepcion] = useState(false);
  const [motivoExcepcion, setMotivoExcepcion] = useState('');

  const [items, setItems] = useState(() => {
    const raw = initialQuote?.servicios?.items;
    return Array.isArray(raw) ? raw.map(normalizarItem).filter(Boolean) : [];
  });

  // Formulario para agregar/editar servicio
  const [modoServicio, setModoServicio] = useState(null); // null | 'aereo' | 'otro'
  const [editandoItemId, setEditandoItemId] = useState(null);
  const [errorForm, setErrorForm] = useState('');

  // Campos de servicio aéreo (Aero fijo)
  const [srvAereo, setSrvAereo] = useState({
    codigoServicio: '',
    aerolinea: '',
    fechaEmision: hoy,
    precioNeto: '',
    comentario: ''
  });

  // Campos de otros proveedores / servicios
  const proveedoresNoAero = useMemo(
    () => (operadoresList || []).filter((op) => proveedorIdDe(op.nombre || op.id) !== 'aero'),
    [operadoresList]
  );

  const [srvOtro, setSrvOtro] = useState({
    proveedorNombre: proveedoresNoAero[0]?.nombre || 'Azabache',
    nuevoProveedor: '',
    tipo: 'hotel',
    descripcion: '',
    precioNeto: '',
    usarReglaProveedor: true,
    diasAntesViaje: 7,
    fechaCompromisoManual: ''
  });

  const [guardadoOk, setGuardadoOk] = useState(false);
  const [guardadoConPlan, setGuardadoConPlan] = useState(false);

  // Etapa 4 integrada: Plan de cobro del cliente
  const planExistente = useMemo(
    () => (initialQuote?.id ? planDeVenta(planesCobro, initialQuote.id) : null),
    [planesCobro, initialQuote?.id]
  );
  const [cuotasPlan, setCuotasPlan] = useState(() =>
    Array.isArray(planExistente?.cuotas) ? planExistente.cuotas : []
  );
  const [cantCuotasRapidas, setCantCuotasRapidas] = useState(2);
  const [cobroModalTarget, setCobroModalTarget] = useState(null);

  // Recalcular automáticamente compromisos de pago de servicios sujetos a regla del proveedor
  // cuando cambia la fecha de inicio del viaje.
  useEffect(() => {
    if (!fechaViajeInicio) return;
    setItems((prev) =>
      prev.map((it) => {
        if (it.tipo === TIPO_AEREO || it.reglaVencimiento === 'manual') return it;
        const dias = Number(it.diasAntesViaje ?? 7);
        const calc = resolverVencimientoProveedor({
          fechaViajeInicio,
          diasAntesViaje: dias,
          usarRegla: true
        });
        if (!calc.fechaPago || calc.fechaPago === it.vencimientoTTOO) return it;
        const ofertas = (it.ofertas || []).map((of) =>
          of.id === it.ofertaCompraId ? { ...of, vencimientoTTOO: calc.fechaPago } : of
        );
        return normalizarItem({ ...it, ofertas, vencimientoTTOO: calc.fechaPago });
      })
    );
  }, [fechaViajeInicio]);

  const clienteActual = useMemo(() => {
    if (clienteId) {
      const found = (clientes || []).find((c) => c.id === clienteId);
      if (found) return found;
    }
    return null;
  }, [clientes, clienteId]);

  const viajesExistentesCliente = useMemo(() => {
    if (!clienteId && !clienteNombre) return [];
    return (cotizaciones || []).filter((q) =>
      clienteId ? q.clienteId === clienteId : (q.cliente || '').toLowerCase() === clienteNombre.toLowerCase()
    );
  }, [cotizaciones, clienteId, clienteNombre]);

  const viajesDelCliente = viajesExistentesCliente.length;

  const esViajeExistente = Boolean(
    initialQuote?.id && (cotizaciones || []).some((q) => q.id === initialQuote.id)
  );
  const viajeIniciado = Boolean(esViajeExistente && fechaViajeInicio && fechaViajeInicio <= hoy);
  const modificacionesBloqueadas = viajeIniciado && !excepcionHabilitada;

  const seleccionarCliente = (id) => {
    const cli = (clientes || []).find((c) => c.id === id);
    if (!cli) return;
    const nombreCli = cli.nombre || `${cli.nombrePila || ''} ${cli.apellido || ''}`.trim();
    setClienteId(cli.id);
    setClienteNombre(nombreCli);
    setDniCliente(cli.documento || '');
    setEmailCliente(cli.email || '');
    setTelefonoCliente(cli.telefono || '');

    // Si el formulario está vacío y el cliente ya tiene viajes cargados, abrir el primero automáticamente
    if (!initialQuote?.id && !destino.trim() && items.length === 0 && onSelectQuote) {
      const viajesDelCli = (cotizaciones || []).filter((q) => q.clienteId === cli.id);
      if (viajesDelCli.length > 0) {
        onSelectQuote(viajesDelCli[0]);
      }
    }
  };

  // Cálculo en vivo del vencimiento automático de Aero
  const vencimientoAeroPreview = useMemo(
    () => resolverVencimientoAero(configMensual, srvAereo.fechaEmision),
    [configMensual, srvAereo.fechaEmision]
  );

  // Cálculo en vivo del compromiso de pago para otros proveedores
  const vencimientoOtroPreview = useMemo(
    () =>
      resolverVencimientoProveedor({
        fechaViajeInicio,
        diasAntesViaje: srvOtro.diasAntesViaje,
        fechaManual: srvOtro.fechaCompromisoManual,
        usarRegla: srvOtro.usarReglaProveedor
      }),
    [fechaViajeInicio, srvOtro.diasAntesViaje, srvOtro.fechaCompromisoManual, srvOtro.usarReglaProveedor]
  );

  const abrirNuevoAereo = () => {
    setErrorForm('');
    setEditandoItemId(null);
    setSrvAereo({
      codigoServicio: '',
      aerolinea: '',
      fechaEmision: hoy,
      precioNeto: '',
      comentario: ''
    });
    setModoServicio('aereo');
  };

  const abrirNuevoOtro = () => {
    setErrorForm('');
    setEditandoItemId(null);
    const provDefault = proveedoresNoAero[0]?.nombre || 'Azabache';
    const opObj = proveedoresNoAero.find((op) => op.nombre === provDefault);
    setSrvOtro({
      proveedorNombre: provDefault,
      nuevoProveedor: '',
      tipo: 'hotel',
      descripcion: '',
      precioNeto: '',
      usarReglaProveedor: true,
      diasAntesViaje: Number(opObj?.diasAntesViaje ?? 7),
      fechaCompromisoManual: ''
    });
    setModoServicio('otro');
  };

  const editarServicio = (item) => {
    setErrorForm('');
    setEditandoItemId(item.id);
    if (item.tipo === TIPO_AEREO) {
      setSrvAereo({
        codigoServicio: item.codigoServicio || '',
        aerolinea: item.aerolinea || '',
        fechaEmision: item.fechaEmision || hoy,
        precioNeto: String(item.montoTotalNeto || ''),
        comentario: item.comentario || item.detalles || ''
      });
      setModoServicio('aereo');
    } else {
      setSrvOtro({
        proveedorNombre: item.proveedor || proveedoresNoAero[0]?.nombre || 'Azabache',
        nuevoProveedor: '',
        tipo: item.tipo || 'hotel',
        descripcion: item.nombre || '',
        precioNeto: String(item.montoTotalNeto || ''),
        usarReglaProveedor: item.reglaVencimiento !== 'manual',
        diasAntesViaje: Number(item.diasAntesViaje ?? 7),
        fechaCompromisoManual: item.vencimientoTTOO || ''
      });
      setModoServicio('otro');
    }
  };

  const guardarServicioAereo = (e, seguirCargando = false) => {
    e.preventDefault();
    setErrorForm('');
    const neto = Number(srvAereo.precioNeto);
    if (!srvAereo.codigoServicio.trim() || !srvAereo.aerolinea.trim() || !neto || neto <= 0) {
      setErrorForm('Completá Código del servicio, Aerolínea y Precio neto mayor a 0.');
      return;
    }
    const vto = resolverVencimientoAero(configMensual, srvAereo.fechaEmision);
    if (!vto.fechaPago) {
      setErrorForm('Indicá una fecha de emisión válida para calcular el vencimiento de Aero.');
      return;
    }

    const id = editandoItemId || nuevoIdItem(TIPO_AEREO);
    const oferta = {
      ...createEmptyOferta({
        proveedorId: 'aero',
        proveedor: 'Aero'
      }),
      costo: redondear(neto),
      vencimientoTTOO: vto.fechaPago,
      politicaReembolso: 'Liquidación Aero'
    };
    const itemNorm = normalizarItem({
      id,
      tipo: TIPO_AEREO,
      activo: true,
      nombre: `${srvAereo.aerolinea.trim()} · ${srvAereo.codigoServicio.trim()}`,
      codigoServicio: srvAereo.codigoServicio.trim(),
      aerolinea: srvAereo.aerolinea.trim(),
      comentario: srvAereo.comentario.trim(),
      detalles: srvAereo.comentario.trim(),
      fechaEmision: srvAereo.fechaEmision,
      reglaVencimiento: 'bsp',
      ofertas: [oferta],
      ofertaCompraId: oferta.id
    });

    setItems((prev) =>
      editandoItemId ? prev.map((x) => (x.id === editandoItemId ? itemNorm : x)) : [...prev, itemNorm]
    );
    setEditandoItemId(null);
    if (seguirCargando && !editandoItemId) {
      setSrvAereo((p) => ({
        codigoServicio: '',
        aerolinea: p.aerolinea,
        fechaEmision: p.fechaEmision,
        precioNeto: '',
        comentario: ''
      }));
    } else {
      setModoServicio(null);
    }
  };

  const guardarServicioOtro = (e, seguirCargando = false) => {
    e.preventDefault();
    setErrorForm('');
    const neto = Number(srvOtro.precioNeto);
    const provFinal = (
      srvOtro.proveedorNombre === '__nuevo__' ? srvOtro.nuevoProveedor : srvOtro.proveedorNombre
    ).trim();

    if (!provFinal || !srvOtro.descripcion.trim() || !neto || neto <= 0) {
      setErrorForm('Completá Proveedor, Descripción y Precio neto mayor a 0.');
      return;
    }

    const comp = resolverVencimientoProveedor({
      fechaViajeInicio,
      diasAntesViaje: srvOtro.diasAntesViaje,
      fechaManual: srvOtro.fechaCompromisoManual,
      usarRegla: srvOtro.usarReglaProveedor
    });
    if (!comp.fechaPago) {
      setErrorForm('Indicá la fecha de inicio del viaje (para aplicar la regla del proveedor) o una fecha de compromiso individual.');
      return;
    }

    if (srvOtro.proveedorNombre === '__nuevo__' && onAddOperador) {
      onAddOperador(provFinal);
    }

    const id = editandoItemId || nuevoIdItem(srvOtro.tipo);
    const oferta = {
      ...createEmptyOferta({
        proveedorId: proveedorIdDe(provFinal),
        proveedor: provFinal
      }),
      costo: redondear(neto),
      vencimientoTTOO: comp.fechaPago,
      politicaReembolso: comp.reglaLabel
    };

    const itemNorm = normalizarItem({
      id,
      tipo: srvOtro.tipo,
      activo: true,
      nombre: srvOtro.descripcion.trim(),
      detalles: comp.reglaLabel,
      comentario: comp.reglaLabel,
      fechaReserva: hoy,
      reglaVencimiento: srvOtro.usarReglaProveedor ? 'semanaAntesViaje' : 'manual',
      diasAntesViaje: Number(srvOtro.diasAntesViaje ?? 7),
      ofertas: [oferta],
      ofertaCompraId: oferta.id
    });

    setItems((prev) =>
      editandoItemId ? prev.map((x) => (x.id === editandoItemId ? itemNorm : x)) : [...prev, itemNorm]
    );
    setEditandoItemId(null);
    if (seguirCargando && !editandoItemId) {
      setSrvOtro((p) => ({
        ...p,
        proveedorNombre: provFinal,
        nuevoProveedor: '',
        descripcion: '',
        precioNeto: ''
      }));
    } else {
      setModoServicio(null);
    }
  };

  const eliminarServicio = (id) => {
    setErrorForm('');
    const item = items.find((it) => it.id === id);
    if (initialQuote?.id && item) {
      const clave = `${initialQuote.id}::${item.id}`;
      const alias = item.claveLegacy ? `${initialQuote.id}::${item.claveLegacy}` : '';
      const tieneMovimientos = (pagosTTOO || []).some(
        (p) => p.clavePago === clave || (alias && p.clavePago === alias)
      );
      if (tieneMovimientos) {
        setErrorForm(
          `No se puede eliminar "${item.nombre}" porque ya tiene movimientos financieros registrados en la cuenta del proveedor.`
        );
        return;
      }
    }
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const confirmarExcepcionControlada = (e) => {
    e.preventDefault();
    if (!motivoExcepcion.trim()) return;
    const prevAud = cargarAuditoria();
    registrarAuditoria(prevAud, {
      tabla: 'viajes',
      registroId: initialQuote?.id || '',
      accion: 'excepcion_viaje_iniciado',
      usuario: 'operador',
      motivo: motivoExcepcion.trim(),
      datosAnteriores: { fechaViajeInicio, destino, totalNeto: totalNetoViaje }
    });
    setExcepcionHabilitada(true);
    setModalExcepcion(false);
    setMotivoExcepcion('');
  };

  const totalNetoViaje = useMemo(
    () => redondear(items.reduce((acc, it) => acc + (Number(it.montoTotalNeto) || 0), 0)),
    [items]
  );

  // Obligaciones acumuladas de ESTE viaje por proveedor (Aero agrupado por período de liquidación)
  const obligacionesEsteViaje = useMemo(() => {
    const mapa = new Map();
    items.forEach((it) => {
      const prov = it.proveedor || 'Sin proveedor';
      const vto = it.vencimientoTTOO || '';
      const esAero = it.tipo === TIPO_AEREO;
      const aeroInfo = esAero ? resolverVencimientoAero(configMensual, it.fechaEmision) : null;
      const claveGrupo = esAero
        ? `${prov}::${aeroInfo?.fechaPago || vto}`
        : `${prov}::${vto}`;

      if (!mapa.has(claveGrupo)) {
        mapa.set(claveGrupo, {
          clave: claveGrupo,
          proveedor: prov,
          fechaVencimiento: esAero ? aeroInfo?.fechaPago || vto : vto,
          periodoLabel: esAero ? aeroInfo?.rangoLabel || 'Período de liquidación Aero' : 'Compromiso de pago',
          servicios: [],
          totalNeto: 0
        });
      }
      const g = mapa.get(claveGrupo);
      g.servicios.push(it);
      g.totalNeto = redondear(g.totalNeto + (Number(it.montoTotalNeto) || 0));
    });
    return Array.from(mapa.values()).sort((a, b) =>
      (a.fechaVencimiento || '9999').localeCompare(b.fechaVencimiento || '9999')
    );
  }, [items, configMensual]);

  const guardarViaje = (e) => {
    e.preventDefault();
    setErrorForm('');
    if (!clienteNombre.trim()) {
      setErrorForm('Seleccioná un cliente en el Paso 1 antes de guardar el viaje.');
      return;
    }
    if (!destino.trim() || !fechaViajeInicio || !fechaViajeFin) {
      setErrorForm('Completá Destino, Fecha de inicio y Fecha de finalización del viaje.');
      return;
    }
    if (items.length === 0) {
      setErrorForm('Agregá al menos un servicio al viaje.');
      return;
    }
    if (cuotasPlan.length > 0 && (ventaNum <= 0 || !validacionPlan.cubre)) {
      setErrorForm(
        `El Plan de Cobro del paso 04 debe sumar exactamente ${formatearMonto(ventaNum, moneda)} (actual: ${formatearMonto(validacionPlan.suma, moneda)}).`
      );
      return;
    }

    const quoteToSave = {
      ...(initialQuote || {}),
      id: initialQuote?.id || `COT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      clienteId,
      cliente: clienteNombre.trim(),
      dniCliente: dniCliente.trim(),
      emailCliente: emailCliente.trim(),
      telefonoCliente: telefonoCliente.trim(),
      destino: destino.trim(),
      fechaViajeInicio,
      fechaViajeFin,
      fechaCotizacion: initialQuote?.fechaCotizacion || hoy,
      moneda,
      estado: initialQuote?.estado || 'Aceptada',
      servicios: { items },
      totalNeto: totalNetoViaje,
      precioVentaTotalManual:
        ventaNum > 0 ? ventaNum : initialQuote?.precioVentaTotalManual || 0,
      notas: notas.trim()
    };

    if (onSaveQuote) {
      onSaveQuote(quoteToSave);
      if (onGuardarPlanes && cuotasPlan.length > 0) {
        onGuardarPlanes((prev) => {
          const lista = Array.isArray(prev) ? prev : [];
          const base =
            lista.find((p) => p.ventaId === quoteToSave.id) ||
            crearPlanVacio(quoteToSave.id, ventaNum, moneda, {
              clienteId: quoteToSave.clienteId,
              clienteNombre: quoteToSave.cliente,
              destino: quoteToSave.destino,
              notas: quoteToSave.notas
            });
          const actualizado = {
            ...base,
            clienteId: quoteToSave.clienteId,
            clienteNombre: quoteToSave.cliente,
            destino: quoteToSave.destino,
            notas: quoteToSave.notas,
            totalVenta: ventaNum,
            moneda,
            cuotas: cuotasPlan.map((c, i) => ({ ...c, numero: i + 1 }))
          };
          const existe = lista.some((p) => p.ventaId === quoteToSave.id);
          return existe
            ? lista.map((p) => (p.ventaId === quoteToSave.id ? actualizado : p))
            : [...lista, actualizado];
        });
      }
      setGuardadoConPlan(cuotasPlan.length > 0);
      setGuardadoOk(true);
      setTimeout(() => setGuardadoOk(false), 3500);
    }
  };

  const inicialesCliente = (clienteNombre || '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || '?';

  const pctGananciaNum = Number(porcentajeGanancia);
  const ventaNum = useMemo(() => {
    if (modoPrecioVenta === 'porcentaje') {
      if (totalNetoViaje <= 0) return 0;
      const pct = Number.isFinite(pctGananciaNum) ? pctGananciaNum : 20;
      return redondear(totalNetoViaje * (1 + pct / 100));
    }
    return redondear(Number(precioVentaAcordado) || 0);
  }, [modoPrecioVenta, totalNetoViaje, pctGananciaNum, precioVentaAcordado]);

  const margenEstimado = ventaNum > 0 || totalNetoViaje > 0 ? redondear(ventaNum - totalNetoViaje) : null;
  const margenPctReal =
    totalNetoViaje > 0 && ventaNum > 0
      ? redondear(((ventaNum - totalNetoViaje) / totalNetoViaje) * 100)
      : null;

  const validacionPlan = useMemo(
    () => validarCobertura(cuotasPlan, ventaNum),
    [cuotasPlan, ventaNum]
  );

  const cobrosViajeImputados = useMemo(() => {
    if (!esViajeExistente || !initialQuote?.id) return [];
    const base = derivarCobrosDesdeCotizaciones([initialQuote]);
    return imputarPagosPorViaje(base, pagosClientes);
  }, [esViajeExistente, initialQuote, pagosClientes]);

  const estadoCobroViaje = cobrosViajeImputados[0] || null;

  const cuotasConEstado = useMemo(() => {
    const apps = esViajeExistente && initialQuote?.id
      ? aplicacionesDesdePagos(pagosClientes, initialQuote.id)
      : [];
    return recalcularCuotas(cuotasPlan, apps);
  }, [cuotasPlan, esViajeExistente, initialQuote?.id, pagosClientes]);

  const abrirModalCobro = (cuota = null) => {
    if (!esViajeExistente || !initialQuote?.id) return;
    const saldoDefault = cuota
      ? Math.max(Number(cuota.saldoPendiente) || 0, 0)
      : Math.max(Number(estadoCobroViaje?.saldo ?? ventaNum) || 0, 0);
    setCobroModalTarget({
      cliente: clienteNombre || initialQuote.cliente || '',
      clienteId: clienteId || initialQuote.clienteId || '',
      cotizacionId: initialQuote.id,
      codigoTicket: initialQuote.codigoTicket || String(initialQuote.id).replace(/^COT-/, 'TK-'),
      cuotaId: cuota?.id || '',
      cuotaConcepto: cuota ? (cuota.concepto || `Cuota ${cuota.numero}`) : '',
      saldo: saldoDefault,
      moneda
    });
  };

  const generarCuotasPlan = () => {
    if (ventaNum <= 0) {
      setErrorForm('Definí primero un Precio de Venta Total mayor a 0 en el paso 03 para generar cuotas.');
      return;
    }
    setErrorForm('');
    const generadas = generarCuotasIguales({
      totalVenta: ventaNum,
      cantidad: cantCuotasRapidas,
      fechaInicio: hoy,
      frecuenciaDias: 30
    });
    setCuotasPlan(generadas);
  };

  const agregarCuotaManual = () => {
    setErrorForm('');
    const restante = Math.max(0, redondear(ventaNum - validacionPlan.suma));
    const siguienteNum = cuotasPlan.length + 1;
    const nueva = crearCuota({
      importe: restante > 0 ? restante : 0,
      fecha: hoy,
      numero: siguienteNum,
      concepto: siguienteNum === 1 ? 'Cuota 1 / Seña' : `Cuota ${siguienteNum}`,
      observacion: ''
    });
    setCuotasPlan((prev) => [...prev, nueva]);
  };

  const actualizarCuotaPlan = (idx, campo, valor) => {
    setCuotasPlan((prev) =>
      prev.map((c, i) => {
        if (i !== idx) return c;
        if (campo === 'importe') {
          const imp = Number(valor) || 0;
          return {
            ...c,
            importe: imp,
            importeOriginal: c.importeOriginal || imp,
            saldoPendiente: Math.max(0, imp - (Number(c.importeCobrado) || 0))
          };
        }
        if (campo === 'fecha') {
          return {
            ...c,
            fechaPactada: valor,
            fechaVencimiento: valor,
            fechaOriginal: c.fechaOriginal || valor
          };
        }
        return { ...c, [campo]: valor };
      })
    );
  };

  const eliminarCuotaPlan = (idx) => {
    setCuotasPlan((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((c, i) => ({ ...c, numero: i + 1 }))
    );
  };

  return (
    <div className="cv-shell">
      {/* =================================================================== */}
      {/* TOPBAR EDITORIAL                                                    */}
      {/* =================================================================== */}
      <header className="cv-topbar">
        <div>
          <div className="cv-eyebrow">Etapa 2 · Composición y Obligaciones</div>
          <div className="cv-title-row">
            <h2 className="cv-title">{destino.trim() || 'Nuevo viaje'}</h2>
            {esViajeExistente && initialQuote?.id && (
              <span className="cv-id-pill">{initialQuote.id}</span>
            )}
          </div>
          <p className="cv-subtitle">
            {clienteNombre
              ? `Titular: ${clienteNombre}${fechaViajeInicio ? ` · Salida ${formatFechaLarga(fechaViajeInicio)}` : ''}`
              : 'Asociá un cliente del Paso 1 y cargá los servicios netos con sus vencimientos por proveedor.'}
          </p>
        </div>

        <div className="cv-topbar-actions">
          {onVolverHub && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onVolverHub}>
              ← Volver a Viajes
            </button>
          )}
          {onIrAClientes && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onIrAClientes}>
              <Users size={14} /> Cambiar cliente
            </button>
          )}
          <button type="submit" form="cv-trip-form" className="btn btn-primary btn-sm">
            <Save size={14} /> {cuotasPlan.length > 0 ? 'Guardar viaje + plan' : 'Guardar viaje (pasos 1-3)'}
          </button>
        </div>
      </header>

      {/* Banners de estado */}
      {errorForm && (
        <div className="cv-banner cv-banner--danger">
          <div className="cv-banner-main">
            <AlertTriangle size={15} />
            <span>{errorForm}</span>
          </div>
          <button type="button" className="btn btn-secondary btn-sm btn-icon-only" onClick={() => setErrorForm('')}>
            <X size={13} />
          </button>
        </div>
      )}

      {guardadoOk && (
        <div className="cv-banner cv-banner--success">
          <div className="cv-banner-main">
            <CheckCircle2 size={15} />
            <span>
              {guardadoConPlan
                ? 'Viaje, obligaciones de proveedores y plan de cobro guardados correctamente.'
                : 'Viaje y obligaciones guardados (pasos 1-3). Podés asociar el plan de cobro más adelante.'}
            </span>
          </div>
        </div>
      )}

      {viajeIniciado && (
        <div className={`cv-banner ${modificacionesBloqueadas ? 'cv-banner--warning' : 'cv-banner--success'}`}>
          <div className="cv-banner-main">
            {modificacionesBloqueadas ? <Lock size={15} /> : <Unlock size={15} />}
            <span>
              {modificacionesBloqueadas
                ? `Viaje iniciado el ${formatFechaLarga(fechaViajeInicio)}: las modificaciones ordinarias de servicios están bloqueadas.`
                : 'Excepción controlada habilitada y registrada en Auditoría.'}
            </span>
          </div>
          {modificacionesBloqueadas && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setModalExcepcion(true)}
            >
              <Unlock size={13} /> Habilitar excepción controlada
            </button>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* WORKSPACE 2 COLUMNAS: MAIN + STICKY RAIL                            */}
      {/* =================================================================== */}
      <div className="cv-workspace">
        <div className="cv-main">
          {/* 1. CLIENTE & DATOS GENERALES DEL VIAJE */}
          <form id="cv-trip-form" onSubmit={guardarViaje} className="cv-surface cv-surface--step1">
            <div className="cv-surface-header cv-surface-header--step1">
              <div>
                <h3 className="cv-surface-title">
                  <span className="cv-step-badge">01</span>
                  Cliente y Datos del Viaje
                </h3>
                <p className="cv-surface-sub">
                  Identificación del titular (1:N) y fechas operativas para el cálculo automático de vencimientos.
                </p>
              </div>
            </div>

            <div className="cv-surface-body">
              {/* Tira de identidad del cliente */}
              <div className="cv-client-strip">
                <div className="cv-client-identity">
                  <div className={`cv-avatar ${clienteNombre ? '' : 'cv-avatar--empty'}`}>
                    {clienteNombre ? inicialesCliente : '!'}
                  </div>
                  {clienteNombre ? (
                    <div>
                      <div className="cv-client-name">
                        {clienteNombre}
                        {dniCliente ? ` · DNI ${dniCliente}` : ''}
                      </div>
                      <div className="cv-client-meta">
                        {emailCliente || 'Sin email'} · {telefonoCliente || 'Sin celular'} · {viajesDelCliente} viaje(s)
                        {clienteActual?.edad !== undefined && clienteActual?.edad !== ''
                          ? ` · ${clienteActual.edad} años`
                          : ''}
                      </div>
                    </div>
                  ) : (
                    <div className="cv-client-meta" style={{ color: '#b45309', fontWeight: 600 }}>
                      Sin cliente asociado. Elegí un titular registrado para continuar:
                    </div>
                  )}
                </div>

                <div className="cv-client-picker" style={{ position: 'relative', minWidth: '280px' }}>
                  <div style={{ position: 'relative' }}>
                    <Search
                      size={14}
                      style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }}
                    />
                    <input
                      type="text"
                      className="input-field"
                      style={{ paddingLeft: '32px', paddingRight: busquedaCli ? '28px' : '12px', width: '100%' }}
                      placeholder={clienteNombre ? `Cambiar titular (${clienteNombre})...` : 'Buscar cliente por nombre o DNI...'}
                      value={busquedaCli}
                      onFocus={() => setMostrarResultadosCli(true)}
                      onBlur={() => setTimeout(() => setMostrarResultadosCli(false), 180)}
                      onChange={(e) => {
                        setBusquedaCli(e.target.value);
                        setMostrarResultadosCli(true);
                      }}
                    />
                    {busquedaCli && (
                      <button
                        type="button"
                        onClick={() => setBusquedaCli('')}
                        style={{
                          position: 'absolute',
                          right: '8px',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'transparent',
                          border: 'none',
                          cursor: 'pointer',
                          color: '#64748b'
                        }}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                  {mostrarResultadosCli && (
                    <div
                      style={{
                        position: 'absolute',
                        top: 'calc(100% + 4px)',
                        left: 0,
                        right: 0,
                        zIndex: 30,
                        background: '#ffffff',
                        border: '1px solid #cbd5e1',
                        borderRadius: '10px',
                        boxShadow: '0 10px 25px rgba(15, 23, 42, 0.12)',
                        maxHeight: '220px',
                        overflowY: 'auto'
                      }}
                    >
                      {(clientes || [])
                        .filter((c) => {
                          const q = busquedaCli.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            String(c.nombre || '').toLowerCase().includes(q) ||
                            String(c.documento || '').toLowerCase().includes(q)
                          );
                        })
                        .map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              seleccionarCliente(c.id);
                              setBusquedaCli('');
                              setMostrarResultadosCli(false);
                            }}
                            style={{
                              width: '100%',
                              textAlign: 'left',
                              padding: '8px 12px',
                              border: 'none',
                              borderBottom: '1px solid #f1f5f9',
                              background: c.id === clienteId ? '#eff6ff' : '#ffffff',
                              cursor: 'pointer',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              fontSize: '0.84rem'
                            }}
                          >
                            <span style={{ fontWeight: 600, color: '#0f172a' }}>{c.nombre}</span>
                            <span style={{ fontSize: '0.76rem', color: '#64748b' }}>
                              DNI {c.documento || 's/d'}
                            </span>
                          </button>
                        ))}
                      {(clientes || []).length === 0 && (
                        <div style={{ padding: '10px 12px', fontSize: '0.82rem', color: '#64748b' }}>
                          No hay clientes registrados.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Selector 1:N de viajes existentes del cliente */}
              {viajesExistentesCliente.length > 0 && onSelectQuote && (
                <div className="cv-trip-switcher">
                  <span className="cv-trip-switcher-label">Viajes de {clienteNombre}:</span>
                  {viajesExistentesCliente.map((v) => {
                    const activo = initialQuote?.id === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        className={`cv-trip-pill ${activo ? 'cv-trip-pill--active' : ''}`}
                        onClick={() => onSelectQuote(v)}
                      >
                        {v.destino || v.id} ({v.fechaViajeInicio ? formatFechaLarga(v.fechaViajeInicio) : 'Sin fecha'})
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className={`cv-trip-pill ${!initialQuote?.id ? 'cv-trip-pill--active' : ''}`}
                    onClick={() =>
                      onSelectQuote({
                        clienteId,
                        cliente: clienteNombre,
                        dniCliente,
                        emailCliente,
                        telefonoCliente
                      })
                    }
                  >
                    + Nuevo viaje
                  </button>
                </div>
              )}

              {/* Campos generales (siempre en USD) */}
              <div className="cv-form-grid cv-form-grid--3">
                <div>
                  <label className="cv-field-label">
                    <MapPin size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                    Destino *
                  </label>
                  <input
                    type="text"
                    className="input-field"
                    required
                    placeholder="Ej: Cancún - Riviera Maya / Madrid"
                    value={destino}
                    onChange={(e) => setDestino(e.target.value)}
                  />
                </div>

                <div>
                  <label className="cv-field-label">
                    <Calendar size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                    Inicio del viaje *
                  </label>
                  <input
                    type="date"
                    className="input-field"
                    required
                    value={fechaViajeInicio}
                    onChange={(e) => setFechaViajeInicio(e.target.value)}
                  />
                </div>

                <div>
                  <label className="cv-field-label">
                    <Calendar size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                    Finalización *
                  </label>
                  <input
                    type="date"
                    className="input-field"
                    required
                    value={fechaViajeFin}
                    onChange={(e) => setFechaViajeFin(e.target.value)}
                  />
                </div>

                <div className="cv-col-full">
                  <label className="cv-field-label">Observación del viaje (opcional)</label>
                  <input
                    type="text"
                    className="input-field"
                    placeholder="Observaciones generales del viaje (operación siempre en USD)..."
                    value={notas}
                    onChange={(e) => setNotas(e.target.value)}
                  />
                </div>
              </div>
            </div>
          </form>

          {/* 2. COMPOSICIÓN DEL ITINERARIO (N VUELOS + N SERVICIOS Y PROVEEDORES) */}
          <section className="cv-surface cv-surface--step2">
            <div className="cv-surface-header cv-surface-header--step2">
              <div>
                <h3 className="cv-surface-title">
                  <span className="cv-step-badge cv-step-badge--step2">02</span>
                  Itinerario del Viaje (Servicios y Proveedores)
                  <span className="cv-count-pill">{items.length}</span>
                </h3>
                <p className="cv-surface-sub">
                  Armá el itinerario completo en USD: agregá uno o varios vuelos (Aero) y hoteles, autos o excursiones por proveedor.
                </p>
              </div>
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={abrirNuevoAereo}
                  disabled={modificacionesBloqueadas}
                >
                  <Plane size={14} /> Agregar Aéreo (Aero)
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={abrirNuevoOtro}
                  disabled={modificacionesBloqueadas}
                >
                  <Plus size={14} /> Otro Servicio / Proveedor
                </button>
              </div>
            </div>

            {/* Drawer inline: Servicio Aéreo (Aero) */}
            {modoServicio === 'aereo' && (
              <form onSubmit={guardarServicioAereo} className="cv-drawer">
                <div className="cv-drawer-head">
                  <div className="cv-drawer-title">
                    <Plane size={15} color="var(--primary)" />
                    {editandoItemId ? 'Editar Servicio Aéreo' : 'Nuevo Servicio Aéreo'} · Proveedor fijo: Aero
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm btn-icon-only"
                    onClick={() => setModoServicio(null)}
                  >
                    <X size={14} />
                  </button>
                </div>

                <div className="cv-drawer-grid">
                  <div>
                    <label className="cv-field-label">Proveedor</label>
                    <input type="text" className="input-field" value="Aero" readOnly disabled />
                  </div>

                  <div>
                    <label className="cv-field-label">Código del servicio *</label>
                    <input
                      type="text"
                      className="input-field"
                      required
                      placeholder="Ej: PNR-8492 / TK-01"
                      value={srvAereo.codigoServicio}
                      onChange={(e) => setSrvAereo((p) => ({ ...p, codigoServicio: e.target.value }))}
                    />
                  </div>

                  <div>
                    <label className="cv-field-label">Aerolínea *</label>
                    <input
                      type="text"
                      className="input-field"
                      required
                      placeholder="Ej: Aerolíneas Argentinas / Copa"
                      value={srvAereo.aerolinea}
                      onChange={(e) => setSrvAereo((p) => ({ ...p, aerolinea: e.target.value }))}
                    />
                  </div>

                  <div>
                    <label className="cv-field-label">Fecha de emisión *</label>
                    <input
                      type="date"
                      className="input-field"
                      required
                      value={srvAereo.fechaEmision}
                      onChange={(e) => setSrvAereo((p) => ({ ...p, fechaEmision: e.target.value }))}
                    />
                  </div>

                  <div>
                    <label className="cv-field-label">Precio neto ({moneda}) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      className="input-field"
                      placeholder="0.00"
                      value={srvAereo.precioNeto}
                      onChange={(e) => setSrvAereo((p) => ({ ...p, precioNeto: e.target.value }))}
                    />
                  </div>

                  <div style={{ gridColumn: '1 / -1' }}>
                    <label className="cv-field-label">Comentario</label>
                    <input
                      type="text"
                      className="input-field"
                      placeholder="Ej: Tarifa no reembolsable, equipaje incluido..."
                      value={srvAereo.comentario}
                      onChange={(e) => setSrvAereo((p) => ({ ...p, comentario: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="cv-preview-strip">
                  <span style={{ color: 'var(--text-muted)' }}>
                    Liquidación Aero:{' '}
                    <strong style={{ color: 'var(--jure-navy)' }}>
                      {vencimientoAeroPreview.rangoLabel || 'Indicá fecha de emisión'}
                    </strong>
                  </span>
                  <span style={{ fontWeight: 700, color: 'var(--primary)' }}>
                    Vence: {vencimientoAeroPreview.fechaPago ? formatFechaLarga(vencimientoAeroPreview.fechaPago) : '—'}
                  </span>
                </div>

                <div className="cv-drawer-actions">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModoServicio(null)}>
                    Cancelar
                  </button>
                  {!editandoItemId && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={(e) => guardarServicioAereo(e, true)}
                    >
                      <Plus size={14} /> Agregar y cargar otro aéreo
                    </button>
                  )}
                  <button type="submit" className="btn btn-primary btn-sm">
                    <Save size={14} /> {editandoItemId ? 'Actualizar Aéreo' : 'Agregar Aéreo'}
                  </button>
                </div>
              </form>
            )}

            {/* Drawer inline: Otros Proveedores y Servicios */}
            {modoServicio === 'otro' && (
              <form onSubmit={guardarServicioOtro} className="cv-drawer cv-drawer--neutral">
                <div className="cv-drawer-head">
                  <div className="cv-drawer-title">
                    <Building2 size={15} color="var(--primary)" />
                    {editandoItemId ? 'Editar Servicio de Proveedor' : 'Nuevo Servicio de Otro Proveedor'}
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm btn-icon-only"
                    onClick={() => setModoServicio(null)}
                  >
                    <X size={14} />
                  </button>
                </div>

                <div className="cv-drawer-grid">
                  <div>
                    <label className="cv-field-label">Proveedor *</label>
                    <select
                      className="select-field"
                      value={srvOtro.proveedorNombre}
                      onChange={(e) => setSrvOtro((p) => ({ ...p, proveedorNombre: e.target.value }))}
                    >
                      {proveedoresNoAero.map((op) => (
                        <option key={op.id} value={op.nombre}>
                          {op.nombre}
                        </option>
                      ))}
                      <option value="__nuevo__">+ Otro proveedor nuevo...</option>
                    </select>
                  </div>

                  {srvOtro.proveedorNombre === '__nuevo__' && (
                    <div>
                      <label className="cv-field-label">Nombre del nuevo proveedor *</label>
                      <input
                        type="text"
                        className="input-field"
                        required
                        placeholder="Ej: Azabache / Hertz"
                        value={srvOtro.nuevoProveedor}
                        onChange={(e) => setSrvOtro((p) => ({ ...p, nuevoProveedor: e.target.value }))}
                      />
                    </div>
                  )}

                  <div>
                    <label className="cv-field-label">Tipo de servicio *</label>
                    <select
                      className="select-field"
                      value={srvOtro.tipo}
                      onChange={(e) => setSrvOtro((p) => ({ ...p, tipo: e.target.value }))}
                    >
                      {TIPOS_NO_AEREOS.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ gridColumn: 'span 2' }}>
                    <label className="cv-field-label">Descripción *</label>
                    <input
                      type="text"
                      className="input-field"
                      required
                      placeholder="Ej: 7 noches All Inclusive / Auto compacto 7 días"
                      value={srvOtro.descripcion}
                      onChange={(e) => setSrvOtro((p) => ({ ...p, descripcion: e.target.value }))}
                    />
                  </div>

                  <div>
                    <label className="cv-field-label">Precio neto ({moneda}) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      className="input-field"
                      placeholder="0.00"
                      value={srvOtro.precioNeto}
                      onChange={(e) => setSrvOtro((p) => ({ ...p, precioNeto: e.target.value }))}
                    />
                  </div>

                  <div>
                    <label className="cv-field-label">Compromiso de pago</label>
                    <select
                      className="select-field"
                      value={srvOtro.usarReglaProveedor ? 'regla' : 'manual'}
                      onChange={(e) => setSrvOtro((p) => ({ ...p, usarReglaProveedor: e.target.value === 'regla' }))}
                    >
                      <option value="regla">Regla del proveedor (días antes)</option>
                      <option value="manual">Fecha individual del servicio</option>
                    </select>
                  </div>

                  {srvOtro.usarReglaProveedor ? (
                    <div>
                      <label className="cv-field-label">Días antes del viaje</label>
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <input
                          type="number"
                          min="0"
                          max="90"
                          className="input-field"
                          value={srvOtro.diasAntesViaje}
                          onChange={(e) => setSrvOtro((p) => ({ ...p, diasAntesViaje: e.target.value }))}
                        />
                        {onUpdateOperador && srvOtro.proveedorNombre !== '__nuevo__' && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            title="Guardar estos días como regla por defecto de este proveedor"
                            onClick={() => onUpdateOperador(srvOtro.proveedorNombre, Number(srvOtro.diasAntesViaje ?? 7))}
                          >
                            Fijar regla
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="cv-field-label">Fecha de compromiso *</label>
                      <input
                        type="date"
                        className="input-field"
                        required
                        value={srvOtro.fechaCompromisoManual}
                        onChange={(e) => setSrvOtro((p) => ({ ...p, fechaCompromisoManual: e.target.value }))}
                      />
                    </div>
                  )}
                </div>

                <div className="cv-preview-strip">
                  <span style={{ color: 'var(--text-muted)' }}>
                    Compromiso calculado según condición del proveedor:
                  </span>
                  <span style={{ fontWeight: 700, color: 'var(--primary)' }}>
                    {vencimientoOtroPreview.fechaPago
                      ? formatFechaLarga(vencimientoOtroPreview.fechaPago)
                      : 'Completá fecha inicio del viaje'}
                  </span>
                </div>

                <div className="cv-drawer-actions">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModoServicio(null)}>
                    Cancelar
                  </button>
                  {!editandoItemId && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={(e) => guardarServicioOtro(e, true)}
                    >
                      <Plus size={14} /> Agregar y cargar otro
                    </button>
                  )}
                  <button type="submit" className="btn btn-primary btn-sm">
                    <Save size={14} /> {editandoItemId ? 'Actualizar Servicio' : 'Agregar Servicio'}
                  </button>
                </div>
              </form>
            )}

            {/* Tabla tipográfica de servicios */}
            {items.length === 0 ? (
              <div className="cv-empty">
                Todavía no agregaste servicios a este viaje. Usá <strong>Agregar Aéreo (Aero)</strong> o{' '}
                <strong>Otro Servicio / Proveedor</strong>.
              </div>
            ) : (
              <div className="cv-table-wrap">
                <table className="cv-table">
                  <thead>
                    <tr>
                      <th>Servicio</th>
                      <th>Proveedor</th>
                      <th>Vencimiento / Regla</th>
                      <th style={{ textAlign: 'right' }}>Precio Neto</th>
                      <th style={{ textAlign: 'right' }}>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((it) => {
                      const Icon = ICONO_TIPO[it.tipo] || Sparkles;
                      const esAero = it.tipo === TIPO_AEREO;
                      const aeroInfo = esAero ? resolverVencimientoAero(configMensual, it.fechaEmision) : null;
                      const fechaVto = esAero ? aeroInfo?.fechaPago || it.vencimientoTTOO : it.vencimientoTTOO;
                      return (
                        <tr key={it.id}>
                          <td>
                            <div className="cv-srv-cell">
                              <div className={`cv-srv-icon cv-srv-icon--${it.tipo || 'extra'}`}>
                                <Icon size={15} />
                              </div>
                              <div>
                                <div className="cv-srv-title">{it.nombre}</div>
                                <div className="cv-srv-sub">
                                  {SECCION_LABEL[it.tipo] || it.tipo}
                                  {esAero
                                    ? ` · Cód ${it.codigoServicio || '—'} · ${it.aerolinea || '—'}${it.comentario ? ` · ${it.comentario}` : ''}`
                                    : it.detalles || it.comentario
                                      ? ` · ${it.detalles || it.comentario}`
                                      : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span className={`cv-prov-tag ${esAero ? 'cv-prov-tag--aero' : ''}`}>
                              {it.proveedor || '—'}
                            </span>
                          </td>
                          <td>
                            <div style={{ fontWeight: 600, color: 'var(--jure-navy)' }}>
                              {fechaVto ? formatFechaLarga(fechaVto) : 'Sin fecha'}
                            </div>
                            <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                              {esAero
                                ? `Aero (${aeroInfo?.rangoCorto || 'Automático'})`
                                : it.reglaVencimiento === 'manual'
                                  ? 'Fecha individual'
                                  : `Regla (${it.diasAntesViaje ?? 7} días antes)`}
                            </div>
                          </td>
                          <td className="cv-mono" style={{ textAlign: 'right', fontWeight: 700, color: 'var(--jure-navy)' }}>
                            {formatearMonto(it.montoTotalNeto, moneda)}
                          </td>
                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <span className="cv-row-actions">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm btn-icon-only"
                                onClick={() => editarServicio(it)}
                                disabled={modificacionesBloqueadas}
                                title="Modificar servicio"
                              >
                                <Edit2 size={13} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm btn-icon-only"
                                onClick={() => eliminarServicio(it.id)}
                                disabled={modificacionesBloqueadas}
                                title="Eliminar servicio"
                              >
                                <Trash2 size={13} />
                              </button>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 3. CIERRE ECONÓMICO FINAL: NETO TOTAL VS VENTA AL CLIENTE (USD) */}
          <section className="cv-surface cv-surface--step3">
            <div className="cv-surface-header cv-surface-header--step3">
              <div>
                <h3 className="cv-surface-title">
                  <span className="cv-step-badge cv-step-badge--step3">03</span>
                  Cierre Económico del Viaje (USD)
                </h3>
                <p className="cv-surface-sub">
                  Por defecto aplica +20% sobre el neto; podés ajustar el % o escribir un precio fijo. Solo se guardan neto total y venta total.
                </p>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.25rem' }}>
                <span style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
                  Calcular ganancia
                </span>
                <div className="cv-segments" style={{ minWidth: '240px' }}>
                  <button
                    type="button"
                    className={`cv-segment-btn ${modoPrecioVenta === 'porcentaje' ? 'cv-segment-btn--active' : ''}`}
                    onClick={() => setModoPrecioVenta('porcentaje')}
                  >
                    Por % ({porcentajeGanancia || 0}%)
                  </button>
                  <button
                    type="button"
                    className={`cv-segment-btn ${modoPrecioVenta === 'fijo' ? 'cv-segment-btn--active' : ''}`}
                    onClick={() => {
                      if (modoPrecioVenta !== 'fijo' && ventaNum > 0) {
                        setPrecioVentaAcordado(String(ventaNum));
                      }
                      setModoPrecioVenta('fijo');
                    }}
                  >
                    Precio fijo (USD)
                  </button>
                </div>
              </div>
            </div>
            <div className="cv-surface-body">
              <div className="cv-closing-grid">
                <div>
                  <div className="cv-metric-label">Precio Neto Total (Proveedores)</div>
                  <div className="cv-metric-value" style={{ fontSize: '1.45rem' }}>
                    {formatearMonto(totalNetoViaje, moneda)}
                  </div>
                  <div className="cv-metric-caption">{items.length} servicio(s) en el itinerario</div>
                </div>

                <div>
                  {modoPrecioVenta === 'porcentaje' ? (
                    <>
                      <label className="cv-field-label">% de ganancia sobre el neto</label>
                      <div className="cv-sale-input-wrap" style={{ marginBottom: '0.6rem' }}>
                        <input
                          type="number"
                          step="0.5"
                          className="cv-sale-input"
                          placeholder="20"
                          value={porcentajeGanancia}
                          onChange={(e) => setPorcentajeGanancia(e.target.value)}
                        />
                        <span className="cv-sale-currency" style={{ borderRight: 'none', borderLeft: '1px solid var(--border)' }}>
                          %
                        </span>
                      </div>
                      <div className="cv-metric-label">Precio de Venta Total al Cliente (USD)</div>
                      <div className="cv-metric-value" style={{ fontSize: '1.25rem', color: 'var(--primary)' }}>
                        {formatearMonto(ventaNum, moneda)}
                      </div>
                    </>
                  ) : (
                    <>
                      <label className="cv-field-label">Precio de Venta Total al Cliente (USD)</label>
                      <div className="cv-sale-input-wrap">
                        <span className="cv-sale-currency">USD</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="cv-sale-input"
                          placeholder="0.00"
                          value={precioVentaAcordado}
                          onChange={(e) => setPrecioVentaAcordado(e.target.value)}
                        />
                      </div>
                      <div className="cv-metric-caption">Ingresá el precio final acordado</div>
                    </>
                  )}
                </div>

                <div>
                  <div className="cv-metric-label">Ganancia Estimada del Viaje</div>
                  <div
                    className="cv-metric-value"
                    style={{
                      fontSize: '1.35rem',
                      color:
                        margenEstimado === null
                          ? 'var(--text-muted)'
                          : margenEstimado >= 0
                            ? 'var(--success)'
                            : 'var(--danger)'
                    }}
                  >
                    {margenEstimado !== null ? formatearMonto(margenEstimado, moneda) : '—'}
                  </div>
                  <div className="cv-metric-caption">
                    {margenPctReal !== null ? `${margenPctReal}% sobre el neto` : 'Cálculo visual'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1.1rem', paddingTop: '0.9rem', borderTop: '1px solid var(--border)', flexWrap: 'wrap' }}>
                <button type="submit" form="cv-trip-form" className="btn btn-primary">
                  <Save size={15} /> Guardar Viaje y Obligaciones
                </button>
              </div>
            </div>
          </section>

          {/* 4. PLAN DE COBRO DEL CLIENTE (INTEGRADO EN EL TICKET DE VIAJE) */}
          <section className="cv-surface cv-surface--step4">
            <div className="cv-surface-header cv-surface-header--step4">
              <div>
                <h3 className="cv-surface-title">
                  <span className="cv-step-badge cv-step-badge--step4">04</span>
                  Plan de Cobro del Cliente (USD)
                  <span className="cv-count-pill">{cuotasPlan.length} cuota(s)</span>
                </h3>
                <p className="cv-surface-sub">
                  Armá las cuotas que el cliente va a pagar sobre el Precio de Venta Total. Cada cuota alimenta su Cuenta Corriente y el Calendario de Cobros.
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                <input
                  type="number"
                  min="1"
                  max="36"
                  className="input-field"
                  style={{ width: '64px', textAlign: 'center', padding: '0.35rem 0.4rem' }}
                  value={cantCuotasRapidas}
                  onChange={(e) => setCantCuotasRapidas(Math.max(1, Math.min(36, Number(e.target.value) || 1)))}
                  title="Cantidad de cuotas iguales"
                />
                <button type="button" className="btn btn-outline btn-sm" onClick={generarCuotasPlan}>
                  Generar cuotas iguales
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={agregarCuotaManual}>
                  <Plus size={14} /> Agregar cuota
                </button>
                {esViajeExistente && onRegistrarCobroCliente && (estadoCobroViaje?.saldo > 0.005 || ventaNum > 0) && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => abrirModalCobro(null)}>
                    <CreditCard size={14} /> Cobrar viaje
                  </button>
                )}
              </div>
            </div>

            <div className="cv-surface-body">
              {esViajeExistente && estadoCobroViaje && (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.75rem 1rem',
                    borderRadius: '10px',
                    background: estadoCobroViaje.saldo <= 0.005 ? '#ecfdf5' : 'rgba(29, 78, 216, 0.04)',
                    border: `1px solid ${estadoCobroViaje.saldo <= 0.005 ? 'rgba(16, 185, 129, 0.3)' : 'rgba(29, 78, 216, 0.18)'}`,
                    marginBottom: '0.85rem',
                    fontSize: '0.82rem'
                  }}
                >
                  <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap' }}>
                    <span>
                      Estado de cobro:{' '}
                      <strong style={{ color: estadoCobroViaje.saldo <= 0.005 ? '#059669' : 'var(--jure-navy)' }}>
                        {estadoCobroViaje.saldo <= 0.005 ? 'Viaje saldado' : 'Con saldo pendiente'}
                      </strong>
                    </span>
                    <span>
                      Cobrado: <strong className="cv-mono" style={{ color: '#059669' }}>{formatearMonto(estadoCobroViaje.pagado, moneda)}</strong>
                    </span>
                    <span>
                      Saldo pendiente:{' '}
                      <strong className="cv-mono" style={{ color: estadoCobroViaje.saldo > 0.005 ? 'var(--danger)' : '#059669' }}>
                        {formatearMonto(estadoCobroViaje.saldo, moneda)}
                      </strong>
                    </span>
                  </div>
                </div>
              )}

              {/* Barra de validación del plan en tiempo real */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                  padding: '0.75rem 1rem',
                  borderRadius: '10px',
                  background: 'var(--bg-surface-elevated)',
                  border: '1px solid var(--border)',
                  marginBottom: cuotasPlan.length > 0 ? '1rem' : 0
                }}
              >
                <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap', fontSize: '0.82rem' }}>
                  <span>
                    Venta total: <strong className="cv-mono">{formatearMonto(ventaNum, moneda)}</strong>
                  </span>
                  <span>
                    Distribuido: <strong className="cv-mono">{formatearMonto(validacionPlan.suma, moneda)}</strong>
                  </span>
                  <span>
                    Pendiente:{' '}
                    <strong
                      className="cv-mono"
                      style={{
                        color: validacionPlan.cubre
                          ? 'var(--success)'
                          : Math.abs(validacionPlan.diff) > 0
                            ? 'var(--danger)'
                            : 'var(--text-muted)'
                      }}
                    >
                      {formatearMonto(redondear(ventaNum - validacionPlan.suma), moneda)}
                    </strong>
                  </span>
                </div>

                <span
                  className={`badge ${
                    cuotasPlan.length === 0
                      ? 'badge-neutral'
                      : validacionPlan.cubre && ventaNum > 0
                        ? 'badge-success'
                        : 'badge-warning'
                  }`}
                >
                  {cuotasPlan.length === 0
                    ? 'Sin cuotas cargadas (opcional)'
                    : validacionPlan.cubre && ventaNum > 0
                      ? 'Plan cuadrado al 100%'
                      : validacionPlan.diff > 0
                        ? `Excede por ${formatearMonto(validacionPlan.diff, moneda)}`
                        : `Falta distribuir ${formatearMonto(Math.abs(validacionPlan.diff), moneda)}`}
                </span>
              </div>

              {cuotasPlan.length === 0 ? (
                <div className="cv-empty" style={{ padding: '1.35rem 1rem' }}>
                  Podés generar cuotas iguales o usar <strong>Agregar cuota</strong> para definir montos y fechas personalizadas.
                </div>
              ) : (
                <div className="cv-table-wrap">
                  <table className="cv-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Fecha prevista *</th>
                        <th>Importe (USD) *</th>
                        <th>Observación / Concepto</th>
                        {esViajeExistente && <th>Estado</th>}
                        <th style={{ textAlign: 'right' }}>Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cuotasConEstado.map((cuo, idx) => {
                        const tieneCobros = Number(cuo.importeCobrado) > 0.005;
                        const estaPagada = cuo.estado === 'pagada' || (esViajeExistente && Number(cuo.saldoPendiente) <= 0.005 && Number(cuo.importe) > 0);
                        return (
                          <tr key={cuo.id || idx}>
                            <td className="cv-mono" style={{ fontWeight: 700, color: 'var(--jure-navy)' }}>
                              {idx + 1}
                            </td>
                            <td>
                              <input
                                type="date"
                                className="input-field"
                                value={cuo.fechaPactada || cuo.fechaVencimiento || ''}
                                onChange={(e) => actualizarCuotaPlan(idx, 'fecha', e.target.value)}
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                className="input-field cv-mono"
                                style={{ minWidth: '115px', fontWeight: 700 }}
                                value={cuo.importe ?? ''}
                                onChange={(e) => actualizarCuotaPlan(idx, 'importe', e.target.value)}
                              />
                            </td>
                            <td>
                              <input
                                type="text"
                                className="input-field"
                                placeholder="Ej: Seña aéreo / Saldo hotel"
                                value={cuo.observacion || cuo.concepto || ''}
                                onChange={(e) => {
                                  actualizarCuotaPlan(idx, 'observacion', e.target.value);
                                  actualizarCuotaPlan(idx, 'concepto', e.target.value);
                                }}
                              />
                            </td>
                            {esViajeExistente && (
                              <td>
                                {estaPagada ? (
                                  <span className="badge badge-success">Pagada</span>
                                ) : cuo.estado === 'parcial' ? (
                                  <div>
                                    <span className="badge badge-warning">Parcial</span>
                                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 2 }}>
                                      Falta {formatearMonto(cuo.saldoPendiente, moneda)}
                                    </div>
                                  </div>
                                ) : cuo.estado === 'vencida' ? (
                                  <span className="badge badge-danger">Vencida</span>
                                ) : (
                                  <span className="badge badge-neutral">Pendiente</span>
                                )}
                              </td>
                            )}
                            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                              <span className="cv-row-actions">
                                {esViajeExistente && onRegistrarCobroCliente && !estaPagada && (
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    onClick={() => abrirModalCobro(cuo)}
                                    title="Registrar cobro de esta cuota"
                                  >
                                    <CreditCard size={13} /> Cobrar
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm btn-icon-only"
                                  onClick={() => eliminarCuotaPlan(idx)}
                                  disabled={tieneCobros}
                                  title={tieneCobros ? 'No se puede eliminar una cuota que ya tiene cobros' : 'Eliminar cuota'}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1.1rem', paddingTop: '0.9rem', borderTop: '1px solid var(--border)', flexWrap: 'wrap' }}>
                <button type="submit" form="cv-trip-form" className="btn btn-primary">
                  <Save size={15} /> {cuotasPlan.length > 0 ? 'Guardar Viaje + Plan de Cobro' : 'Guardar Viaje (sin plan aún)'}
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* ================================================================= */}
        {/* RIGHT STICKY RAIL: CAJAS POR PROVEEDOR + RESUMEN RÁPIDO           */}
        {/* ================================================================= */}
        <aside className="cv-rail">
          {/* Panel 1: Cajas y Cuentas de Proveedores de este viaje */}
          <div className="cv-surface">
            <div className="cv-rail-navy-head">
              <h3 className="cv-surface-title" style={{ fontSize: '0.9rem' }}>
                <Wallet size={15} color="var(--jure-orange)" /> Cajas por Proveedor (USD)
              </h3>
              <span className="cv-count-pill" style={{ background: 'rgba(255,255,255,0.14)', color: '#fff', borderColor: 'rgba(255,255,255,0.2)' }}>
                {obligacionesEsteViaje.length}
              </span>
            </div>

            {obligacionesEsteViaje.length === 0 ? (
              <div className="cv-empty" style={{ padding: '1.5rem 1rem' }}>
                Agregá vuelos o servicios para ver cuánto corresponde pagar a cada proveedor.
              </div>
            ) : (
              <div className="cv-ob-list">
                {obligacionesEsteViaje.map((ob) => {
                  const esAeroProv = proveedorIdDe(ob.proveedor) === 'aero';
                  const sharePct =
                    totalNetoViaje > 0
                      ? Math.min(100, Math.round((ob.totalNeto / totalNetoViaje) * 100))
                      : 0;
                  return (
                    <div key={ob.clave} className="cv-ob-item">
                      <div className="cv-ob-top">
                        <div style={{ minWidth: 0 }}>
                          <div className="cv-ob-provider">
                            <span
                              className="cv-ob-dot"
                              style={{ background: esAeroProv ? 'var(--primary)' : 'var(--jure-orange)' }}
                            />
                            <span>{ob.proveedor}</span>
                            <span style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                              ({sharePct}%)
                            </span>
                          </div>
                          <div className="cv-ob-meta">
                            {ob.periodoLabel} · {ob.servicios.length} servicio(s)
                          </div>
                        </div>
                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <div className="cv-ob-amount">{formatearMonto(ob.totalNeto, moneda)}</div>
                          <span className="cv-ob-due">
                            {ob.fechaVencimiento ? `Vence ${formatFechaLarga(ob.fechaVencimiento)}` : 'Sin fecha'}
                          </span>
                        </div>
                      </div>
                      <div className="cv-ob-bar-track">
                        <div
                          className="cv-ob-bar-fill"
                          style={{
                            width: `${sharePct}%`,
                            background: esAeroProv ? 'var(--primary)' : 'var(--jure-orange)'
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Panel 2: Resumen Económico Rápido */}
          <div className="cv-surface">
            <div className="cv-hero-metric">
              <div className="cv-metric-label">Neto Total del Viaje</div>
              <div className="cv-metric-value">{formatearMonto(totalNetoViaje, moneda)}</div>
              <div className="cv-metric-caption">
                {items.length} servicio(s) · {obligacionesEsteViaje.length} obligación(es)
              </div>
            </div>
            <div className="cv-sale-box">
              <div className="cv-kv-row" style={{ borderTop: 'none', paddingTop: 0 }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Venta al cliente</span>
                <strong className="cv-mono" style={{ color: 'var(--jure-navy)', fontSize: '0.96rem' }}>
                  {ventaNum > 0 ? formatearMonto(ventaNum, moneda) : 'Sin definir'}
                </strong>
              </div>

              {margenEstimado !== null && (
                <div className={`cv-profit-card ${margenEstimado < 0 ? 'cv-profit-card--neg' : ''}`}>
                  <div>
                    <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: margenEstimado >= 0 ? '#065f46' : 'var(--danger)' }}>
                      Ganancia bruta
                    </div>
                    <div
                      className="cv-mono"
                      style={{
                        fontSize: '1.08rem',
                        fontWeight: 800,
                        color: margenEstimado >= 0 ? '#059669' : 'var(--danger)',
                        marginTop: '1px'
                      }}
                    >
                      {formatearMonto(margenEstimado, moneda)}
                    </div>
                  </div>
                  {margenPctReal !== null && (
                    <span className={`cv-profit-pill ${margenEstimado < 0 ? 'cv-profit-pill--neg' : ''}`}>
                      {margenEstimado >= 0 ? `+${margenPctReal}%` : `${margenPctReal}%`}
                    </span>
                  )}
                </div>
              )}

              <div className="cv-kv-row">
                <span style={{ color: 'var(--text-muted)' }}>Plan de cobro</span>
                <strong style={{ fontSize: '0.78rem', color: cuotasPlan.length > 0 && validacionPlan.cubre ? '#059669' : 'var(--text-muted)' }}>
                  {cuotasPlan.length === 0
                    ? 'Sin cuotas aún'
                    : `${cuotasPlan.length} cuota(s) · ${validacionPlan.cubre ? 'Cuadrado' : 'Pendiente'}`}
                </strong>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Modal de cobro directo desde el ticket de viaje */}
      {cobroModalTarget && onRegistrarCobroCliente && (
        <RegistrarCobroModal
          key={`cobro-viaje-${cobroModalTarget.cotizacionId}-${cobroModalTarget.cuotaId || 'general'}`}
          cobro={cobroModalTarget}
          clientesUnicos={[cobroModalTarget.cliente].filter(Boolean)}
          cobros={cobrosViajeImputados}
          pagosClientes={pagosClientes}
          pagosTTOO={pagosTTOO}
          cotizaciones={cotizaciones}
          planesCobro={planesCobro}
          cajas={cajas}
          onCerrar={() => setCobroModalTarget(null)}
          onGuardar={(pagosNuevos) => {
            onRegistrarCobroCliente(pagosNuevos);
            setCobroModalTarget(null);
          }}
        />
      )}

      {/* Modal de excepción controlada para viajes ya iniciados */}
      {modalExcepcion && (
        <div className="modal-backdrop" onClick={() => setModalExcepcion(false)}>
          <div className="modal-content" style={{ maxWidth: '460px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="card-title" style={{ margin: 0 }}>Excepción controlada (viaje iniciado)</h3>
              <button type="button" className="modal-close-btn" onClick={() => setModalExcepcion(false)}>×</button>
            </div>
            <form onSubmit={confirmarExcepcionControlada}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                  Este viaje ya comenzó el {formatFechaLarga(fechaViajeInicio)}. Indicá el motivo autorizado para registrar la excepción en Auditoría.
                </p>
                <textarea
                  className="input-field"
                  rows={3}
                  required
                  placeholder="Motivo de la excepción (ej. Cambio de servicio autorizado por gerencia)..."
                  value={motivoExcepcion}
                  onChange={(e) => setMotivoExcepcion(e.target.value)}
                />
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModalExcepcion(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary btn-sm">
                  <Unlock size={14} /> Autorizar y registrar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
