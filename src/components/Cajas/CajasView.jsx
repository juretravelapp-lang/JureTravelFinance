// CajasView.jsx - Módulo Integral de Tesorería y Control Financiero de JureFinance.
// 1. Dashboard de Tesorería (Dinero Real vs Por Cobrar vs Por Pagar + Filtros + 7 Visualizaciones)
// 2. Cajas, Apertura Controlada & Transferencias entre Cajas
// 3. Libro Central de Movimientos (con Reversiones Auditadas y enlace a origen)
// 4. Otros Ingresos y Gastos (Categorías configurables)
// 5. Conciliación y Control de Caja
// 6. Apalancamiento & Planes de Cobro
import React, { useEffect, useMemo, useState } from 'react';
import './billetera.css';
import {
  Wallet,
  Plus,
  Edit2,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  Receipt,
  CreditCard,
  ShieldAlert,
  CheckCircle2,
  Download,
  Search,
  Landmark,
  Banknote,
  Save,
  ClipboardCheck,
  RotateCcw,
  Lock,
  Eye,
  Clock,
  Printer
} from 'lucide-react';
import { imprimirReciboCobro } from '../../services/reciboPrintService';
import {
  TIPOS_CAJA,
  calcularApalancamiento,
  calcularSaldosCajas,
  cargarCategoriasCaja,
  cargarConciliaciones,
  construirMovimientosConsolidados,
  crearReversionMovimiento,
  crearTransferenciaEntreCajas,
  guardarCategoriasCaja,
  guardarConciliaciones,
  normalizarCaja,
  normalizarMovimientoCaja,
  rangoFechasFiltro
} from '../../services/cajaService';
import { cargarAuditoria, registrarAuditoria } from '../../services/auditoriaService';
import { listarConciliacionesDB, registrarConciliacionDB } from '../../services/sistemaSupabaseService';
import {
  construirAgendaPagos,
  formatFechaLarga,
  formatearMonto,
  hoyISO,
  nuevoId
} from '../../services/calendarioService';
import {
  derivarCobrosDesdeCotizaciones,
  imputarPagosPorViaje
} from '../../services/cobroService';
import {
  aplicacionesDesdePagos,
  planDeVenta,
  recalcularCuotas
} from '../../services/planCobroService';
import { cargarMedios, guardarMedios } from '../../services/mediosService';
import {
  listarCategoriasCajaDB,
  sincronizarCategoriasCajaDB,
  listarMediosPagoDB
} from '../../services/configSupabaseService';
import { isSupabaseConfigured } from '../../lib/supabaseClient';

const MEDIOS_OPCIONES = ['Efectivo', 'Transferencia', 'Tarjeta', 'Mercado Pago', 'Cheque', 'Otro'];

export default function CajasView({
  cajas = [],
  onGuardarCajas,
  movimientosCaja = [],
  onGuardarMovimientosCaja,
  cotizaciones = [],
  pagosClientes = [],
  planesCobro = [],
  configMensual = [],
  pagosTTOO = [],
  pagosTTOOManuales = [],
  onAbrirFicha,
  activeSubTab
}) {
  const hoy = hoyISO();
  const subTab = activeSubTab || 'dashboard';
  const monedaActiva = 'USD';

  const ticketPorViajeId = useMemo(() => {
    const mapa = new Map();
    (cotizaciones || []).forEach((q) => {
      if (q?.id) mapa.set(q.id, q.codigoTicket || String(q.id).replace(/^COT-/, 'TK-'));
    });
    return mapa;
  }, [cotizaciones]);

  const labelTicket = (cotId, codigoTk) => {
    if (codigoTk) return codigoTk;
    if (!cotId) return '';
    return ticketPorViajeId.get(cotId) || String(cotId).replace(/^COT-/, 'TK-');
  };

  // Categorías configurables, medios y conciliaciones
  const [categorias, setCategorias] = useState(() => cargarCategoriasCaja());
  const [mediosConfig, setMediosConfig] = useState(() => cargarMedios());
  const [nuevaCatNombre, setNuevaCatNombre] = useState('');
  const [conciliaciones, setConciliaciones] = useState(() => cargarConciliaciones());

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let activo = true;
    listarCategoriasCajaDB()
      .then((dbCats) => {
        if (!activo || !Array.isArray(dbCats) || dbCats.length === 0) return;
        setCategorias(dbCats);
        guardarCategoriasCaja(dbCats);
      })
      .catch(() => { /* noop */ });

    listarConciliacionesDB()
      .then((dbConcs) => {
        if (!activo || !Array.isArray(dbConcs)) return;
        setConciliaciones(dbConcs);
        guardarConciliaciones(dbConcs);
      })
      .catch(() => { /* noop */ });
    listarMediosPagoDB()
      .then((dbMedios) => {
        if (!activo || !Array.isArray(dbMedios) || dbMedios.length === 0) return;
        setMediosConfig(dbMedios);
        guardarMedios(dbMedios);
      })
      .catch(() => { /* noop */ });
    return () => { activo = false; };
  }, []);

  const opcionesMedios = useMemo(() => {
    const activos = (mediosConfig || [])
      .filter((m) => m?.activo !== false && m?.nombre)
      .map((m) => m.nombre);
    const unicos = [...new Set(activos)];
    return unicos.length > 0 ? unicos : MEDIOS_OPCIONES;
  }, [mediosConfig]);

  // Estado Billetera Virtual / Homebanking
  const [walletCuenta, setWalletCuenta] = useState('caja'); // 'caja' | 'cobros' | 'pagos'
  const [walletPeriodo, setWalletPeriodo] = useState('todo'); // 'todo' | 'hoy' | 'ultimos_7' | 'mes_actual' | 'mes_anterior'
  const [walletTipo, setWalletTipo] = useState('todos');
  const [walletCajaId, setWalletCajaId] = useState('todas');
  const [walletBusqueda, setWalletBusqueda] = useState('');

  // Filtros Libro Central
  const [filtroOrigen, setFiltroOrigen] = useState('todos');
  const [filtroCaja, setFiltroCaja] = useState('todas');
  const [filtroCatLibro, setFiltroCatLibro] = useState('todas');
  const [fechaDesdeLibro, setFechaDesdeLibro] = useState('');
  const [fechaHastaLibro, setFechaHastaLibro] = useState('');
  const [busquedaMov, setBusquedaMov] = useState('');
  const [reversionTarget, setReversionTarget] = useState(null);
  const [motivoReversion, setMotivoReversion] = useState('');

  // Filtros Otros Ingresos & Gastos
  const [filtroCatGasto, setFiltroCatGasto] = useState('todas');
  const [busquedaGasto, setBusquedaGasto] = useState('');
  const [modalBuscarTicket, setModalBuscarTicket] = useState(false);
  const [busquedaTicketModal, setBusquedaTicketModal] = useState('');
  const [formGasto, setFormGasto] = useState({
    fecha: hoy,
    cajaId: cajas[0]?.id || 'CAJA-USD-EFECTIVO',
    tipo: 'egreso',
    categoria: 'alquiler',
    concepto: '',
    monto: '',
    medioPago: 'Efectivo',
    comprobante: '',
    cotizacionId: '',
    esApalancamiento: false,
    notas: ''
  });

  // Modales de Caja, Ajuste de Apertura y Transferencia entre Cajas
  const [modalCaja, setModalCaja] = useState(null);
  const [modalAjusteApertura, setModalAjusteApertura] = useState(null); // { caja, montoNuevo, motivo }
  const [modalTransferencia, setModalTransferencia] = useState(null);

  // Estado Conciliación de Caja
  const [concForm, setConcForm] = useState({
    cajaId: cajas[0]?.id || 'CAJA-USD-EFECTIVO',
    fecha: hoy,
    saldoReal: '',
    observacion: '',
    usuario: 'Operador'
  });
  const [concOk, setConcOk] = useState('');

  const movimientosConsolidados = useMemo(
    () =>
      construirMovimientosConsolidados({
        cajas,
        pagosClientes,
        pagosTTOO,
        movimientosCaja,
        categorias
      }),
    [cajas, pagosClientes, pagosTTOO, movimientosCaja, categorias]
  );

  const { porCaja, porMoneda } = useMemo(
    () => calcularSaldosCajas({ cajas, movimientos: movimientosConsolidados }),
    [cajas, movimientosConsolidados]
  );

  const rangoWallet = useMemo(
    () => (walletPeriodo === 'todo' ? { desde: '', hasta: '' } : rangoFechasFiltro(walletPeriodo, '', '', hoy)),
    [walletPeriodo, hoy]
  );

  const saldoRealMoneda = useMemo(
    () =>
      porCaja
        .filter((c) => c.moneda === monedaActiva)
        .reduce((s, c) => s + c.saldoActual, 0),
    [porCaja, monedaActiva]
  );

  const cajasActivasUSD = useMemo(
    () => porCaja.filter((c) => c.moneda === monedaActiva && c.activa !== false),
    [porCaja, monedaActiva]
  );

  // Feed 1: Movimientos reales en caja
  const walletMovsCaja = useMemo(() => {
    return (movimientosConsolidados || [])
      .filter((m) => (m.moneda || 'USD') === monedaActiva)
      .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  }, [movimientosConsolidados, monedaActiva]);

  // Feed 2: Cuotas / saldos por cobrar a clientes
  const walletPorCobrar = useMemo(() => {
    const base = derivarCobrosDesdeCotizaciones(cotizaciones);
    const imputados = imputarPagosPorViaje(base, pagosClientes);
    const lista = [];
    imputados.forEach((v) => {
      if ((Number(v.saldo) || 0) <= 0.005) return;
      const plan = planDeVenta(planesCobro, v.cotizacionId);
      if (plan && Array.isArray(plan.cuotas) && plan.cuotas.length > 0) {
        const apps = aplicacionesDesdePagos(pagosClientes, v.cotizacionId);
        const cuotas = recalcularCuotas(plan.cuotas, apps).filter(
          (c) => c.estado !== 'dividida' && c.estado !== 'cancelada' && Number(c.saldoPendiente) > 0.005
        );
        if (cuotas.length > 0) {
          cuotas.forEach((cuo) => {
            const fecha = cuo.fechaPactada || cuo.fechaVencimiento || v.fechaReferencia || '';
            lista.push({
              id: `${v.cotizacionId}::${cuo.id}`,
              fecha,
              cliente: v.cliente,
              concepto: `${cuo.concepto || `Cuota ${cuo.numero}`} · ${v.concepto}`,
              subdetalle: `${v.codigoTicket || v.cotizacionId} · ${cuo.observacion || 'Cuota pendiente'}`,
              cotizacionId: v.cotizacionId,
              monto: Number(cuo.saldoPendiente) || 0,
              vencida: Boolean(fecha && fecha < hoy)
            });
          });
          return;
        }
      }
      const fecha = v.fechaReferencia || '';
      lista.push({
        id: v.cotizacionId,
        fecha,
        cliente: v.cliente,
        concepto: v.concepto,
        subdetalle: `${v.codigoTicket || v.cotizacionId} · Saldo sin plan de cuotas`,
        cotizacionId: v.cotizacionId,
        monto: Number(v.saldo) || 0,
        vencida: Boolean(fecha && fecha < hoy)
      });
    });
    return lista.sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999'));
  }, [cotizaciones, pagosClientes, planesCobro, hoy]);

  const totalPorCobrarWallet = useMemo(
    () => walletPorCobrar.reduce((s, item) => s + item.monto, 0),
    [walletPorCobrar]
  );

  // Feed 3: Obligaciones pendientes con proveedores (TTOO)
  const walletPorPagar = useMemo(() => {
    try {
      const agenda = construirAgendaPagos({
        cotizaciones,
        configMensual,
        pagosTTOOManuales,
        pagosTTOO
      }) || [];
      return agenda
        .filter((o) => Number(o.saldo) > 0.005 && o.estado !== 'Pagado')
        .map((o) => {
          const fecha = o.fechaVencimiento || '';
          return {
            id: o.clave,
            fecha,
            proveedor: o.proveedor || 'Proveedor',
            cliente: o.cliente || '',
            concepto: `${o.proveedor} · ${o.concepto || 'Servicio'}`,
            subdetalle: `${o.cliente ? `${o.cliente} · ` : ''}${labelTicket(o.cotizacionId, o.codigoTicket)}`,
            cotizacionId: o.cotizacionId || '',
            monto: Number(o.saldo) || 0,
            vencida: Boolean(fecha && fecha < hoy)
          };
        })
        .sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999'));
    } catch {
      return [];
    }
  }, [cotizaciones, configMensual, pagosTTOOManuales, pagosTTOO, hoy]);

  const totalPorPagarWallet = useMemo(
    () => walletPorPagar.reduce((s, item) => s + item.monto, 0),
    [walletPorPagar]
  );

  const seleccionarCuentaWallet = (cuenta) => {
    setWalletCuenta(cuenta);
    setWalletTipo('todos');
    if (cuenta !== 'caja') setWalletCajaId('todas');
  };

  const walletItemsFiltrados = useMemo(() => {
    const q = walletBusqueda.trim().toLowerCase();
    const enPeriodo = (fecha) => {
      if (walletPeriodo === 'todo' || !fecha) return true;
      if (rangoWallet.desde && fecha < rangoWallet.desde) return false;
      if (rangoWallet.hasta && fecha > rangoWallet.hasta) return false;
      return true;
    };

    if (walletCuenta === 'caja') {
      return walletMovsCaja.filter((m) => {
        if (!enPeriodo(m.fecha)) return false;
        if (walletCajaId !== 'todas' && m.cajaId !== walletCajaId) return false;
        if (walletTipo === 'ingreso' && m.tipo !== 'ingreso') return false;
        if (walletTipo === 'egreso' && m.tipo !== 'egreso') return false;
        if (walletTipo === 'transferencia' && m.tipo !== 'transferencia_entrada' && m.tipo !== 'transferencia_salida') return false;
        if (q) {
          const txt = `${m.concepto} ${m.categoriaLabel} ${m.cajaNombre} ${m.medioPago} ${m.comprobante} ${m.cliente} ${m.proveedor} ${m.cotizacionId}`.toLowerCase();
          if (!txt.includes(q)) return false;
        }
        return true;
      });
    }

    const baseList = walletCuenta === 'cobros' ? walletPorCobrar : walletPorPagar;
    return baseList.filter((item) => {
      if (!enPeriodo(item.fecha)) return false;
      if (walletTipo === 'vencidas' && !item.vencida) return false;
      if (walletTipo === 'pendientes' && item.vencida) return false;
      if (q) {
        const txt = `${item.concepto} ${item.subdetalle} ${item.cliente} ${item.proveedor || ''} ${item.cotizacionId}`.toLowerCase();
        if (!txt.includes(q)) return false;
      }
      return true;
    });
  }, [walletCuenta, walletMovsCaja, walletPorCobrar, walletPorPagar, walletPeriodo, rangoWallet, walletCajaId, walletTipo, walletBusqueda]);

  const apalancamiento = useMemo(
    () =>
      calcularApalancamiento({
        saldosPorMoneda: porMoneda,
        cotizaciones,
        pagosClientes,
        planesCobro,
        configMensual,
        pagosTTOO,
        pagosTTOOManuales,
        hoy
      }),
    [porMoneda, cotizaciones, pagosClientes, planesCobro, configMensual, pagosTTOO, pagosTTOOManuales, hoy]
  );

  const movimientosFiltrados = useMemo(() => {
    return movimientosConsolidados.filter((m) => {
      if (m.moneda !== monedaActiva) return false;
      if (filtroOrigen !== 'todos' && m.origen !== filtroOrigen) return false;
      if (filtroCaja !== 'todas' && m.cajaId !== filtroCaja) return false;
      if (filtroCatLibro !== 'todas' && m.categoria !== filtroCatLibro) return false;
      if (fechaDesdeLibro && m.fecha < fechaDesdeLibro) return false;
      if (fechaHastaLibro && m.fecha > fechaHastaLibro) return false;
      if (busquedaMov.trim()) {
        const q = busquedaMov.trim().toLowerCase();
        const texto = `${m.concepto} ${m.categoriaLabel} ${m.cajaNombre} ${m.medioPago} ${m.comprobante} ${m.cliente} ${m.proveedor} ${m.cotizacionId}`.toLowerCase();
        if (!texto.includes(q)) return false;
      }
      return true;
    });
  }, [movimientosConsolidados, monedaActiva, filtroOrigen, filtroCaja, filtroCatLibro, fechaDesdeLibro, fechaHastaLibro, busquedaMov]);

  const [gastosPeriodo, setGastosPeriodo] = useState('todo');
  const [gastosTipo, setGastosTipo] = useState('todos');

  const rangoGastos = useMemo(
    () => (gastosPeriodo === 'todo' ? { desde: '', hasta: '' } : rangoFechasFiltro(gastosPeriodo, '', '', hoy)),
    [gastosPeriodo, hoy]
  );

  const gastosFiltrados = useMemo(() => {
    return [...(movimientosCaja || [])]
      .filter((m) => m.subtipo !== 'transferencia_salida' && m.subtipo !== 'transferencia_entrada')
      .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))
      .filter((m) => {
        if ((m.moneda || 'USD') !== monedaActiva) return false;
        if (gastosPeriodo !== 'todo' && m.fecha) {
          if (rangoGastos.desde && m.fecha < rangoGastos.desde) return false;
          if (rangoGastos.hasta && m.fecha > rangoGastos.hasta) return false;
        }
        if (gastosTipo !== 'todos' && m.tipo !== gastosTipo) return false;
        if (filtroCatGasto !== 'todas' && m.categoria !== filtroCatGasto) return false;
        if (busquedaGasto.trim()) {
          const q = busquedaGasto.trim().toLowerCase();
          const txt = `${m.concepto} ${m.comprobante} ${m.notas} ${m.medioPago}`.toLowerCase();
          if (!txt.includes(q)) return false;
        }
        return true;
      });
  }, [movimientosCaja, monedaActiva, gastosPeriodo, rangoGastos, gastosTipo, filtroCatGasto, busquedaGasto]);

  const gastosResumen = useMemo(() => {
    let ingresos = 0;
    let egresos = 0;
    const porCat = new Map();
    gastosFiltrados.forEach((m) => {
      if (m.revertido) return;
      const monto = Number(m.monto) || 0;
      if (m.tipo === 'ingreso') ingresos += monto;
      else {
        egresos += monto;
        const catObj = categorias.find((c) => c.id === m.categoria);
        const label = catObj?.label || m.categoria || 'Otros';
        porCat.set(label, (porCat.get(label) || 0) + monto);
      }
    });
    const topCategorias = Array.from(porCat.entries())
      .map(([label, total]) => ({ label, total }))
      .sort((a, b) => b.total - a.total);
    return { ingresos, egresos, neto: ingresos - egresos, topCategorias };
  }, [gastosFiltrados, categorias]);

  const agregarCategoria = () => {
    const label = nuevaCatNombre.trim();
    if (!label) return;
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    if (categorias.some((c) => c.id === id)) return;
    const actualizadas = [...categorias, { id, label, tipoDefault: 'egreso', color: '#0ea5e9' }];
    setCategorias(actualizadas);
    guardarCategoriasCaja(actualizadas);
    if (isSupabaseConfigured) {
      sincronizarCategoriasCajaDB(actualizadas).catch(() => { /* noop */ });
    }
    setNuevaCatNombre('');
  };

  const abrirModalNuevaCaja = () => {
    setModalCaja({
      id: '',
      nombre: '',
      tipo: 'efectivo',
      moneda: monedaActiva,
      saldoInicial: 0,
      fechaInicio: hoy,
      notas: '',
      activa: true
    });
  };

  const guardarModalCaja = (e) => {
    e.preventDefault();
    if (!modalCaja || !modalCaja.nombre.trim()) return;
    const esNueva = !modalCaja.id;
    const norm = normalizarCaja({
      ...modalCaja,
      id: modalCaja.id || nuevoId('CAJA')
    });
    const siguientes = esNueva ? [...cajas, norm] : cajas.map((c) => (c.id === norm.id ? norm : c));
    onGuardarCajas(siguientes);
    registrarAuditoria(cargarAuditoria(), {
      tabla: 'cajas',
      registroId: norm.id,
      accion: esNueva ? 'apertura_caja' : 'editar_caja',
      usuario: 'Operador',
      motivo: esNueva ? `Apertura con saldo inicial ${norm.moneda} ${norm.saldoInicial}` : 'Actualización de datos de caja',
      datosNuevos: norm
    });
    setModalCaja(null);
  };

  const confirmarAjusteApertura = (e) => {
    e.preventDefault();
    if (!modalAjusteApertura) return;
    const { caja, montoNuevo, motivo } = modalAjusteApertura;
    const diff = Math.round(((Number(montoNuevo) || 0) - (Number(caja.saldoInicial) || 0)) * 100) / 100;
    if (diff === 0 || !motivo.trim()) return;

    const ajusteMov = normalizarMovimientoCaja({
      fecha: hoy,
      cajaId: caja.id,
      tipo: diff > 0 ? 'ingreso' : 'egreso',
      subtipo: 'ajuste_apertura',
      categoria: 'ajuste',
      concepto: `Ajuste de apertura (${caja.nombre}): ${motivo.trim()}`,
      monto: Math.abs(diff),
      moneda: caja.moneda,
      medioPago: 'Ajuste contable',
      notas: `Saldo inicial declarado: ${caja.saldoInicial} → Nuevo objetivo: ${montoNuevo}`
    });
    onGuardarMovimientosCaja([ajusteMov, ...movimientosCaja]);
    registrarAuditoria(cargarAuditoria(), {
      tabla: 'cajas',
      registroId: caja.id,
      accion: 'ajuste_apertura',
      usuario: 'Operador',
      motivo: motivo.trim(),
      datosAnteriores: { saldoInicial: caja.saldoInicial },
      datosNuevos: { ajuste: diff }
    });
    setModalAjusteApertura(null);
  };

  const abrirModalTransferencia = () => {
    const activas = cajas.filter((c) => c.activa !== false);
    const origen = activas.find((c) => c.moneda === monedaActiva) || activas[0];
    const destino = activas.find((c) => c.id !== origen?.id && c.moneda === origen?.moneda) || activas.find((c) => c.id !== origen?.id) || origen;
    setModalTransferencia({
      cajaOrigenId: origen?.id || '',
      cajaDestinoId: destino?.id || '',
      monto: '',
      fecha: hoy,
      tipoCambio: '1',
      observacion: ''
    });
  };

  const confirmarTransferencia = (e) => {
    e.preventDefault();
    if (!modalTransferencia) return;
    const origen = cajas.find((c) => c.id === modalTransferencia.cajaOrigenId);
    const destino = cajas.find((c) => c.id === modalTransferencia.cajaDestinoId);
    const nuevos = crearTransferenciaEntreCajas({
      cajaOrigen: origen,
      cajaDestino: destino,
      monto: modalTransferencia.monto,
      fecha: modalTransferencia.fecha,
      observacion: modalTransferencia.observacion,
      tipoCambio: modalTransferencia.tipoCambio
    });
    if (nuevos.length === 0) return;
    onGuardarMovimientosCaja([...nuevos, ...movimientosCaja]);
    registrarAuditoria(cargarAuditoria(), {
      tabla: 'tesoreria',
      registroId: nuevos[0].transferenciaId,
      accion: 'transferencia_entre_cajas',
      usuario: 'Operador',
      motivo: modalTransferencia.observacion || `${origen.nombre} → ${destino.nombre}`,
      datosNuevos: { monto: modalTransferencia.monto, origen: origen.id, destino: destino.id }
    });
    setModalTransferencia(null);
  };

  const guardarGasto = (e) => {
    e.preventDefault();
    const montoNum = Number(formGasto.monto);
    if (!formGasto.concepto.trim() || !montoNum || montoNum <= 0) return;

    const cajaSel = cajas.find((c) => c.id === formGasto.cajaId);
    const moneda = cajaSel?.moneda || monedaActiva || 'USD';
    const viajeRel = formGasto.cotizacionId
      ? (cotizaciones || []).find((q) => q.id === formGasto.cotizacionId)
      : null;
    const nuevo = normalizarMovimientoCaja({
      ...formGasto,
      id: nuevoId('MOV'),
      monto: montoNum,
      moneda,
      esApalancamiento: formGasto.categoria === 'apalancamiento' || Boolean(formGasto.esApalancamiento),
      cotizacionId: formGasto.categoria === 'apalancamiento' ? (viajeRel?.id || '') : '',
      cliente: formGasto.categoria === 'apalancamiento' ? (viajeRel?.cliente || '') : ''
    });

    onGuardarMovimientosCaja([nuevo, ...movimientosCaja]);
    setFormGasto((prev) => ({ ...prev, concepto: '', monto: '', comprobante: '', cotizacionId: '', esApalancamiento: false, notas: '' }));
  };

  const confirmarReversion = (e) => {
    e.preventDefault();
    if (!reversionTarget || !motivoReversion.trim()) return;
    const rev = crearReversionMovimiento({
      movimiento: reversionTarget,
      motivo: motivoReversion.trim(),
      usuario: 'Operador'
    });
    if (!rev) return;
    const actualizados = movimientosCaja.map((m) =>
      m.id === reversionTarget.origenId ? { ...m, revertido: true } : m
    );
    onGuardarMovimientosCaja([rev, ...actualizados]);
    registrarAuditoria(cargarAuditoria(), {
      tabla: 'movimientos_caja',
      registroId: reversionTarget.origenId,
      accion: 'reversion_movimiento',
      usuario: 'Operador',
      motivo: motivoReversion.trim(),
      datosAnteriores: reversionTarget,
      datosNuevos: rev
    });
    setReversionTarget(null);
    setMotivoReversion('');
  };

  const cajaConcSeleccionada = useMemo(
    () => porCaja.find((c) => c.id === concForm.cajaId) || porCaja[0] || null,
    [porCaja, concForm.cajaId]
  );

  const registrarConciliacion = (crearAjuste = false) => {
    if (!cajaConcSeleccionada || concForm.saldoReal === '') return;
    const saldoCalc = Math.round((Number(cajaConcSeleccionada.saldoActual) || 0) * 100) / 100;
    const saldoRealNum = Math.round((Number(concForm.saldoReal) || 0) * 100) / 100;
    const diferencia = Math.round((saldoRealNum - saldoCalc) * 100) / 100;
    let ajusteMovimientoId = '';

    if (crearAjuste && Math.abs(diferencia) >= 0.01) {
      const aj = normalizarMovimientoCaja({
        fecha: concForm.fecha || hoy,
        cajaId: cajaConcSeleccionada.id,
        tipo: diferencia > 0 ? 'ingreso' : 'egreso',
        subtipo: 'ajuste_conciliacion',
        categoria: 'ajuste',
        concepto: `Ajuste por conciliación de caja (${cajaConcSeleccionada.nombre})${concForm.observacion ? ` · ${concForm.observacion}` : ''}`,
        monto: Math.abs(diferencia),
        moneda: cajaConcSeleccionada.moneda,
        medioPago: 'Conciliación',
        usuario: concForm.usuario || 'Operador'
      });
      ajusteMovimientoId = aj.id;
      onGuardarMovimientosCaja([aj, ...movimientosCaja]);
    }

    const registro = {
      id: nuevoId('CONC'),
      cajaId: cajaConcSeleccionada.id,
      cajaNombre: cajaConcSeleccionada.nombre,
      moneda: cajaConcSeleccionada.moneda,
      fecha: concForm.fecha || hoy,
      saldoCalculado: saldoCalc,
      saldoReal: saldoRealNum,
      diferencia,
      observacion: concForm.observacion.trim(),
      usuario: concForm.usuario || 'Operador',
      ajusteMovimientoId,
      created: new Date().toISOString()
    };

    const siguientes = [registro, ...conciliaciones];
    setConciliaciones(siguientes);
    guardarConciliaciones(siguientes);
    if (isSupabaseConfigured) {
      registrarConciliacionDB(registro, cajas).catch((err) => {
        console.warn('Error guardando conciliación en Supabase:', err?.message || err);
      });
    }
    registrarAuditoria(cargarAuditoria(), {
      tabla: 'conciliaciones',
      registroId: registro.id,
      accion: crearAjuste ? 'conciliacion_con_ajuste' : 'conciliacion_caja',
      usuario: registro.usuario,
      motivo: registro.observacion || `Diferencia: ${diferencia}`,
      datosNuevos: registro
    });
    setConcForm((p) => ({ ...p, saldoReal: '', observacion: '' }));
    setConcOk('Conciliación registrada correctamente.');
    setTimeout(() => setConcOk(''), 3000);
  };

  const exportarMovimientosCSV = () => {
    const header = ['Fecha', 'Origen', 'Caja', 'Tipo', 'Categoria', 'Concepto', 'Cliente/Proveedor', 'Viaje', 'Moneda', 'Monto', 'Medio', 'Comprobante', 'Usuario'];
    const rows = movimientosFiltrados.map((m) => [
      m.fecha,
      m.origenLabel,
      m.cajaNombre,
      m.tipo,
      m.categoriaLabel,
      `"${(m.concepto || '').replace(/"/g, '""')}"`,
      `"${(m.cliente || m.proveedor || '').replace(/"/g, '""')}"`,
      m.cotizacionId || '',
      m.moneda,
      m.tipo === 'egreso' ? -m.monto : m.monto,
      m.medioPago,
      m.comprobante,
      m.usuario || 'Operador'
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tesoreria-libro-${monedaActiva}-${hoy}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const apalancamientoMoneda =
    apalancamiento.resumenPorMoneda.find((r) => r.moneda === monedaActiva) ||
    apalancamiento.resumenPorMoneda[0] || {
      moneda: monedaActiva,
      cajaActual: 0,
      totalPorCobrar: 0,
      totalPorPagar: 0,
      capitalInmovilizadoHoy: 0,
      saldoFinalProyectado: 0,
      minimoSaldo: 0,
      fechaMinimo: hoy,
      necesidadApalancamiento: 0,
      estado: 'cubierto'
    };

  const timelineApalancamiento = apalancamiento.proyeccionPorMoneda[monedaActiva] || [];

  return (
    <div className="bil-shell">
      {/* ===================================================================== */}
      {/* 1. BILLETERA VIRTUAL / HOMEBANKING DE TESORERÍA                       */}
      {/* ===================================================================== */}
      {subTab === 'dashboard' && (
        <>
          <header className="bil-topbar">
            <div>
              <div className="bil-eyebrow">Tesorería · Billetera Financiera</div>
              <h2 className="bil-title">
                <Wallet size={20} color="var(--primary)" />
                Cajas y Estado de Cuentas (USD)
              </h2>
            </div>
          </header>

          {/* 3 Cuentas principales estilo Billetera Virtual */}
          <div className="bil-accounts-grid">
            {/* Cuenta 1: Dinero Real en Caja */}
            <div className={`bil-card bil-card--navy ${walletCuenta === 'caja' ? 'bil-card--active' : ''}`}>
              <div className="bil-card-top">
                <div>
                  <div className="bil-card-label">Dinero real en caja</div>
                  <div className="bil-card-balance">{formatearMonto(saldoRealMoneda, monedaActiva)}</div>
                  <div className="bil-card-sub">
                    {cajasActivasUSD.length} caja(s) activa(s) · {walletMovsCaja.length} movimiento(s)
                  </div>
                </div>
                <div className="bil-card-icon">
                  <Wallet size={18} />
                </div>
              </div>
              <div className="bil-card-foot">
                <span style={{ fontSize: '0.75rem', opacity: 0.78 }}>Disponible hoy</span>
                <button
                  type="button"
                  className={`bil-card-btn ${walletCuenta === 'caja' ? 'bil-card-btn--active' : ''}`}
                  onClick={() => seleccionarCuentaWallet('caja')}
                >
                  <Eye size={13} /> Ver movimientos
                </button>
              </div>
            </div>

            {/* Cuenta 2: Por Cobrar a Clientes */}
            <div className={`bil-card bil-card--cobros ${walletCuenta === 'cobros' ? 'bil-card--active' : ''}`}>
              <div className="bil-card-top">
                <div>
                  <div className="bil-card-label">Por cobrar a clientes</div>
                  <div className="bil-card-balance" style={{ color: '#059669' }}>
                    {formatearMonto(totalPorCobrarWallet, monedaActiva)}
                  </div>
                  <div className="bil-card-sub">
                    {walletPorCobrar.length} cuota(s) / saldo(s) pendientes
                  </div>
                </div>
                <div className="bil-card-icon">
                  <ArrowDownLeft size={18} />
                </div>
              </div>
              <div className="bil-card-foot">
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  {walletPorCobrar.filter((c) => c.vencida).length} vencida(s)
                </span>
                <button
                  type="button"
                  className={`bil-card-btn ${walletCuenta === 'cobros' ? 'bil-card-btn--active' : ''}`}
                  onClick={() => seleccionarCuentaWallet('cobros')}
                >
                  <Eye size={13} /> Ver movimientos
                </button>
              </div>
            </div>

            {/* Cuenta 3: Por Pagar a Proveedores */}
            <div className={`bil-card bil-card--pagos ${walletCuenta === 'pagos' ? 'bil-card--active' : ''}`}>
              <div className="bil-card-top">
                <div>
                  <div className="bil-card-label">Por pagar a proveedores</div>
                  <div className="bil-card-balance" style={{ color: '#ea580c' }}>
                    {formatearMonto(totalPorPagarWallet, monedaActiva)}
                  </div>
                  <div className="bil-card-sub">
                    {walletPorPagar.length} obligación(es) con TTOO sin pagar
                  </div>
                </div>
                <div className="bil-card-icon">
                  <ArrowUpRight size={18} />
                </div>
              </div>
              <div className="bil-card-foot">
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  {walletPorPagar.filter((p) => p.vencida).length} vencida(s)
                </span>
                <button
                  type="button"
                  className={`bil-card-btn ${walletCuenta === 'pagos' ? 'bil-card-btn--active' : ''}`}
                  onClick={() => seleccionarCuentaWallet('pagos')}
                >
                  <Eye size={13} /> Ver movimientos
                </button>
              </div>
            </div>
          </div>

          {/* Lista cronológica estilo Homebanking con filtros */}
          <section className="bil-feed">
            <div className="bil-feed-header">
              <h3 className="bil-feed-title">
                {walletCuenta === 'caja' && <><Wallet size={17} color="var(--primary)" /> Movimientos de Caja Real</>}
                {walletCuenta === 'cobros' && <><ArrowDownLeft size={17} color="#059669" /> Cuotas y Saldos por Cobrar a Clientes</>}
                {walletCuenta === 'pagos' && <><ArrowUpRight size={17} color="#ea580c" /> Obligaciones por Pagar a Proveedores</>}
                <span className="badge badge-neutral mono">{walletItemsFiltrados.length}</span>
              </h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  {walletCuenta === 'caja'
                    ? 'Orden cronológico (más recientes primero)'
                    : 'Orden cronológico por próximo vencimiento'}
                </span>
                {walletCuenta === 'caja' && walletItemsFiltrados.length > 0 && (
                  <button type="button" className="btn btn-sm btn-outline" onClick={exportarMovimientosCSV}>
                    <Download size={13} /> Exportar CSV
                  </button>
                )}
              </div>
            </div>

            <div className="bil-filters">
              <div className="bil-pill-group">
                {[
                  { id: 'todo', label: 'Todo' },
                  { id: 'hoy', label: 'Hoy' },
                  { id: 'ultimos_7', label: '7 días' },
                  { id: 'mes_actual', label: 'Este mes' },
                  { id: 'mes_anterior', label: 'Mes ant.' }
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`bil-pill ${walletPeriodo === p.id ? 'bil-pill--active' : ''}`}
                    onClick={() => setWalletPeriodo(p.id)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="bil-pill-group">
                {walletCuenta === 'caja' ? (
                  [
                    { id: 'todos', label: 'Todos' },
                    { id: 'ingreso', label: 'Ingresos' },
                    { id: 'egreso', label: 'Egresos' },
                    { id: 'transferencia', label: 'Transferencias' }
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`bil-pill ${walletTipo === t.id ? 'bil-pill--active' : ''}`}
                      onClick={() => setWalletTipo(t.id)}
                    >
                      {t.label}
                    </button>
                  ))
                ) : (
                  [
                    { id: 'todos', label: 'Todas' },
                    { id: 'vencidas', label: 'Vencidas' },
                    { id: 'pendientes', label: 'Por vencer' }
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`bil-pill ${walletTipo === t.id ? 'bil-pill--active' : ''}`}
                      onClick={() => setWalletTipo(t.id)}
                    >
                      {t.label}
                    </button>
                  ))
                )}
              </div>

              <div className="bil-search">
                <Search size={14} />
                <input
                  type="text"
                  className="input-field"
                  placeholder="Buscar por cliente, proveedor, concepto o ticket..."
                  value={walletBusqueda}
                  onChange={(e) => setWalletBusqueda(e.target.value)}
                />
              </div>
            </div>

            {walletItemsFiltrados.length === 0 ? (
              <div className="bil-empty">
                No hay registros para los filtros seleccionados en esta cuenta.
              </div>
            ) : (
              <div className="bil-list">
                {walletCuenta === 'caja'
                  ? walletItemsFiltrados.map((m) => {
                      const esIngreso = m.tipo === 'ingreso' || m.tipo === 'transferencia_entrada';
                      const esTx = m.tipo === 'transferencia_entrada' || m.tipo === 'transferencia_salida';
                      return (
                        <div key={m.id} className="bil-row" style={m.revertido ? { opacity: 0.6 } : undefined}>
                          <div className={`bil-row-icon ${esTx ? 'bil-row-icon--tx' : esIngreso ? 'bil-row-icon--in' : 'bil-row-icon--out'}`}>
                            {esTx ? <ArrowLeftRight size={17} /> : esIngreso ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div className="bil-row-title">
                              <span>{m.concepto || m.categoriaLabel || 'Movimiento'}</span>
                              {m.revertido && <span className="badge badge-neutral">Revertido</span>}
                              {m.cotizacionId && onAbrirFicha && (
                                <button
                                  type="button"
                                  className="badge badge-info mono"
                                  style={{ cursor: 'pointer', border: 'none' }}
                                  onClick={() => onAbrirFicha(m.cotizacionId, 'historial')}
                                >
                                  {labelTicket(m.cotizacionId, m.codigoTicket)}
                                </button>
                              )}
                            </div>
                            <div className="bil-row-meta">
                              <span>{m.cajaNombre || 'Caja'}</span>
                              {m.medioPago && <span>· {m.medioPago}</span>}
                              {m.cliente && <span>· {m.cliente}</span>}
                              {m.proveedor && <span>· {m.proveedor}</span>}
                              {m.comprobante && <span className="mono">· {m.comprobante}</span>}
                            </div>
                          </div>
                          <div className="bil-row-right">
                            <div
                              className="bil-row-amount"
                              style={{ color: esTx ? 'var(--primary)' : esIngreso ? '#059669' : '#dc2626' }}
                            >
                              {esIngreso ? '+' : '-'}{formatearMonto(m.monto, m.moneda || monedaActiva)}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                              <div className="bil-row-date">{m.fecha ? formatFechaLarga(m.fecha) : 'Sin fecha'}</div>
                              {m.origen === 'cobro_cliente' && (() => {
                                const pagoOrig = (pagosClientes || []).find((p) => p.id === m.origenId);
                                const quoteOrig = (cotizaciones || []).find((q) => q.id === m.cotizacionId);
                                if (!pagoOrig) return null;
                                return (
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    style={{ padding: '2px 7px', fontSize: '0.7rem' }}
                                    onClick={() => imprimirReciboCobro({ pago: pagoOrig, quote: quoteOrig })}
                                    title="Reimprimir Recibo X (No válido como factura)"
                                  >
                                    <Printer size={11} /> Recibo
                                  </button>
                                );
                              })()}
                              {m.origen === 'caja_manual' && !m.revertido && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  style={{ padding: '2px 7px', fontSize: '0.7rem' }}
                                  onClick={() => { setReversionTarget(m); setMotivoReversion(''); }}
                                  title="Revertir movimiento conservando historial"
                                >
                                  <RotateCcw size={11} /> Revertir
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  : walletItemsFiltrados.map((item) => {
                      const esCobro = walletCuenta === 'cobros';
                      return (
                        <div key={item.id} className="bil-row">
                          <div className={`bil-row-icon ${item.vencida ? 'bil-row-icon--out' : esCobro ? 'bil-row-icon--in' : 'bil-row-icon--warn'}`}>
                            {item.vencida ? <Clock size={17} /> : esCobro ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div className="bil-row-title">
                              <span>{esCobro ? item.cliente : item.proveedor}</span>
                              {item.vencida && <span className="badge badge-danger">Vencida</span>}
                              {item.cotizacionId && onAbrirFicha && (
                                <button
                                  type="button"
                                  className="badge badge-neutral mono"
                                  style={{ cursor: 'pointer', border: 'none' }}
                                  onClick={() => onAbrirFicha(item.cotizacionId, esCobro ? 'cobros' : 'pagos')}
                                >
                                  {labelTicket(item.cotizacionId, item.codigoTicket)}
                                </button>
                              )}
                            </div>
                            <div className="bil-row-meta">
                              <span>{item.concepto}</span>
                              {item.subdetalle && <span>· {item.subdetalle}</span>}
                            </div>
                          </div>
                          <div className="bil-row-right">
                            <div
                              className="bil-row-amount"
                              style={{ color: esCobro ? '#059669' : '#ea580c' }}
                            >
                              {formatearMonto(item.monto, monedaActiva)}
                            </div>
                            <div className="bil-row-date">
                              {item.fecha ? `Vence ${formatFechaLarga(item.fecha)}` : 'Sin fecha'}
                            </div>
                          </div>
                        </div>
                      );
                    })}
              </div>
            )}
          </section>
        </>
      )}

      {/* ===================================================================== */}
      {/* 2. CAJAS, APERTURA CONTROLADA & TRANSFERENCIAS ENTRE CAJAS            */}
      {/* ===================================================================== */}
      {subTab === 'cajas' && (
        <>
          <header className="bil-topbar">
            <div>
              <div className="bil-eyebrow">Tesorería · Cuentas Financieras</div>
              <h2 className="bil-title">
                <Landmark size={20} color="var(--primary)" />
                Cajas y Saldos
              </h2>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-sm btn-outline" onClick={abrirModalTransferencia}>
                <ArrowLeftRight size={14} /> Transferencia entre cajas
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={abrirModalNuevaCaja}>
                <Plus size={14} /> Nueva caja / apertura
              </button>
            </div>
          </header>

          {porCaja.length === 0 ? (
            <div className="bil-feed">
              <div className="bil-empty">
                Todavía no hay cajas registradas. Usá <strong>Nueva caja / apertura</strong> para comenzar.
              </div>
            </div>
          ) : (
            <div className="bil-boxes-grid">
              {porCaja.map((caja) => {
                const bloqueada = caja.cantidadMovimientos > 0;
                return (
                  <div key={caja.id} className="bil-box-card">
                    <div className="bil-box-head">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                        <div className={`bil-row-icon ${caja.tipo === 'banco' ? 'bil-row-icon--tx' : caja.tipo === 'tarjeta' ? 'bil-row-icon--warn' : 'bil-row-icon--in'}`}>
                          {caja.tipo === 'banco' ? (
                            <Landmark size={18} />
                          ) : caja.tipo === 'tarjeta' ? (
                            <CreditCard size={18} />
                          ) : (
                            <Banknote size={18} />
                          )}
                        </div>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.94rem', color: 'var(--jure-navy)' }}>{caja.nombre}</div>
                          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                            {TIPOS_CAJA.find((t) => t.id === caja.tipo)?.label || caja.tipo} · {caja.moneda} · Apertura {formatFechaLarga(caja.fechaInicio)}
                          </div>
                        </div>
                      </div>
                      {bloqueada ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline"
                          onClick={() => setModalAjusteApertura({ caja, montoNuevo: String(caja.saldoInicial), motivo: '' })}
                          title="La apertura tiene movimientos; registrar ajuste auditado"
                        >
                          <Lock size={12} /> Ajustar
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline"
                          onClick={() => setModalCaja({ ...caja })}
                        >
                          <Edit2 size={12} /> Apertura
                        </button>
                      )}
                    </div>

                    <div className="bil-box-stats">
                      <div>
                        <span style={{ color: 'var(--text-muted)' }}>Apertura:</span>{' '}
                        <strong className="mono">{formatearMonto(caja.saldoInicial, caja.moneda)}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)' }}>Movimientos:</span>{' '}
                        <strong className="mono">{caja.cantidadMovimientos}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)' }}>Ingresos:</span>{' '}
                        <strong className="mono" style={{ color: '#059669' }}>+{formatearMonto(caja.totalIngresos, caja.moneda)}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)' }}>Egresos:</span>{' '}
                        <strong className="mono" style={{ color: '#dc2626' }}>-{formatearMonto(caja.totalEgresos, caja.moneda)}</strong>
                      </div>
                    </div>

                    <div className="bil-box-foot">
                      <span style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-muted)' }}>Saldo actual real</span>
                      <span className="mono" style={{ fontSize: '1.22rem', fontWeight: 800, color: caja.saldoActual >= 0 ? 'var(--jure-navy)' : 'var(--danger)' }}>
                        {formatearMonto(caja.saldoActual, caja.moneda)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ===================================================================== */}
      {/* 3. LIBRO CENTRAL DE MOVIMIENTOS (CON REVERSIONES AUDITADAS)           */}
      {/* ===================================================================== */}
      {subTab === 'libro' && (
        <>
          <header className="bil-topbar">
            <div>
              <div className="bil-eyebrow">Tesorería · Registro Contable</div>
              <h2 className="bil-title">
                <Receipt size={20} color="var(--primary)" />
                Movimientos de Caja ({monedaActiva})
              </h2>
            </div>
            <button type="button" className="btn btn-sm btn-outline" onClick={exportarMovimientosCSV}>
              <Download size={14} /> Exportar CSV
            </button>
          </header>

          <div className="bil-feed" style={{ padding: '1rem 1.25rem' }}>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.6rem', marginBottom: '1rem' }}>
            <div style={{ position: 'relative', gridColumn: 'span 2' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="input-field"
                placeholder="Buscar por cliente, proveedor, viaje, concepto..."
                value={busquedaMov}
                onChange={(e) => setBusquedaMov(e.target.value)}
                style={{ paddingLeft: '2rem' }}
              />
            </div>
            <select className="select-field" value={filtroOrigen} onChange={(e) => setFiltroOrigen(e.target.value)}>
              <option value="todos">Todos los tipos</option>
              <option value="cobro_cliente">Cobros de Clientes (+)</option>
              <option value="pago_ttoo">Pagos a Proveedores (-)</option>
              <option value="caja_manual">Otros Ingresos / Gastos</option>
              <option value="transferencia">Transferencias</option>
              <option value="ajuste">Ajustes</option>
              <option value="reversion">Reversiones</option>
            </select>
            <select className="select-field" value={filtroCaja} onChange={(e) => setFiltroCaja(e.target.value)}>
              <option value="todas">Todas las cajas</option>
              {cajas.filter((c) => c.moneda === monedaActiva).map((c) => (
                <option key={c.id} value={c.id}>{c.nombre}</option>
              ))}
            </select>
            <select className="select-field" value={filtroCatLibro} onChange={(e) => setFiltroCatLibro(e.target.value)}>
              <option value="todas">Todas las categorías</option>
              {categorias.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <input type="date" className="input-field" value={fechaDesdeLibro} onChange={(e) => setFechaDesdeLibro(e.target.value)} title="Desde" />
            <input type="date" className="input-field" value={fechaHastaLibro} onChange={(e) => setFechaHastaLibro(e.target.value)} title="Hasta" />
          </div>

          {movimientosFiltrados.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
              Sin movimientos para los filtros seleccionados en {monedaActiva}.
            </div>
          ) : (
            <div className="jf-table-wrap">
              <table className="jf-table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Tipo</th>
                    <th>Categoría / Concepto</th>
                    <th>Cliente / Proveedor</th>
                    <th>Viaje</th>
                    <th>Caja</th>
                    <th>Usuario</th>
                    <th style={{ textAlign: 'right' }}>Importe</th>
                    <th style={{ textAlign: 'right' }}>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {movimientosFiltrados.map((m) => {
                    const esIngreso = m.tipo === 'ingreso';
                    const badgeCls =
                      m.origen === 'cobro_cliente'
                        ? 'badge-success'
                        : m.origen === 'pago_ttoo'
                          ? 'badge-warning'
                          : m.origen === 'transferencia'
                            ? 'badge-info'
                            : m.origen === 'reversion'
                              ? 'badge-neutral'
                              : esIngreso
                                ? 'badge-success'
                                : 'badge-danger';
                    return (
                      <tr key={m.id} style={m.revertido ? { opacity: 0.6 } : undefined}>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatFechaLarga(m.fecha)}</td>
                        <td><span className={`badge ${badgeCls}`}>{m.origenLabel}</span></td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{m.concepto}</div>
                          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                            {m.categoriaLabel}{m.comprobante ? ` · Ref: ${m.comprobante}` : ''}
                          </div>
                        </td>
                        <td>{m.cliente || m.proveedor || '—'}</td>
                        <td>
                          {m.cotizacionId && onAbrirFicha ? (
                            <button type="button" className="jf-link mono" onClick={() => onAbrirFicha(m.cotizacionId, m.origen === 'pago_ttoo' ? 'pagos' : 'cobros')}>
                              {labelTicket(m.cotizacionId, m.codigoTicket)}
                            </button>
                          ) : (labelTicket(m.cotizacionId, m.codigoTicket) || '—')}
                        </td>
                        <td>{m.cajaNombre}</td>
                        <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{m.usuario || 'Operador'}</td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap', color: esIngreso ? 'var(--success)' : 'var(--danger)' }}>
                          {esIngreso ? '+ ' : '- '}{formatearMonto(m.monto, m.moneda)}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {m.origen === 'caja_manual' && !m.revertido && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => { setReversionTarget(m); setMotivoReversion(''); }}
                              title="Revertir movimiento conservando historial"
                            >
                              <RotateCcw size={12} /> Revertir
                            </button>
                          )}
                          {m.revertido && <span className="badge badge-neutral">Revertido</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          </div>
        </>
      )}

      {/* ===================================================================== */}
      {/* 4. OTROS INGRESOS Y GASTOS (APP DE GASTOS / BILLETERA EXTRAORDINARIA) */}
      {/* ===================================================================== */}
      {subTab === 'gastos' && (
        <>
          <header className="bil-topbar">
            <div>
              <div className="bil-eyebrow">Tesorería · Movimientos Extraordinarios</div>
              <h2 className="bil-title">
                <Receipt size={20} color="var(--primary)" />
                Otros Ingresos y Gastos (USD)
              </h2>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="text"
                className="input-field"
                style={{ width: '175px' }}
                placeholder="Nueva categoría..."
                value={nuevaCatNombre}
                onChange={(e) => setNuevaCatNombre(e.target.value)}
              />
              <button type="button" className="btn btn-secondary btn-sm" onClick={agregarCategoria}>
                + Categoría
              </button>
            </div>
          </header>

          {/* Franja de impacto en Caja Real */}
          <div className="cal-kpi-strip" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
            <div className="cal-kpi-cell cal-kpi-cell--hero">
              <div className="cal-kpi-label">Caja Real Disponible</div>
              <div className="cal-kpi-value">{formatearMonto(saldoRealMoneda, monedaActiva)}</div>
              <div className="cal-kpi-sub">Saldo afectado por cada movimiento</div>
            </div>
            <div className="cal-kpi-cell">
              <div className="cal-kpi-label">Gastos extras (filtrados)</div>
              <div className="cal-kpi-value" style={{ color: '#dc2626' }}>
                -{formatearMonto(gastosResumen.egresos, monedaActiva)}
              </div>
              <div className="cal-kpi-sub">Alquiler, servicios, tarjetas, etc.</div>
            </div>
            <div className="cal-kpi-cell">
              <div className="cal-kpi-label">Ingresos extras (filtrados)</div>
              <div className="cal-kpi-value" style={{ color: '#059669' }}>
                +{formatearMonto(gastosResumen.ingresos, monedaActiva)}
              </div>
              <div className="cal-kpi-sub">Fuera de cobros a clientes</div>
            </div>
            <div className="cal-kpi-cell">
              <div className="cal-kpi-label">Balance neto extras</div>
              <div className="cal-kpi-value" style={{ color: gastosResumen.neto >= 0 ? '#059669' : '#dc2626' }}>
                {gastosResumen.neto >= 0 ? '+' : ''}{formatearMonto(gastosResumen.neto, monedaActiva)}
              </div>
              <div className="cal-kpi-sub">{gastosFiltrados.length} anotación(es)</div>
            </div>
          </div>

          <div className="bil-gastos-grid">
            {/* Columna izquierda: Anotador rápido tipo App de Gastos */}
            <form onSubmit={guardarGasto} className="bil-composer">
              <div className="bil-composer-head">
                <strong style={{ fontSize: '0.92rem' }}>Anotar movimiento en caja</strong>
                <span className="badge badge-neutral mono" style={{ background: 'rgba(255,255,255,0.16)', color: '#fff', border: 'none' }}>USD</span>
              </div>

              <div className="bil-composer-body">
                {/* Switch Gasto vs Ingreso */}
                <div className="cv-segments">
                  <button
                    type="button"
                    className={`cv-segment-btn ${formGasto.tipo === 'egreso' ? 'cv-segment-btn--active' : ''}`}
                    style={formGasto.tipo === 'egreso' ? { color: '#dc2626' } : undefined}
                    onClick={() => {
                      const primera = categorias.find((c) => c.tipoDefault !== 'ingreso');
                      setFormGasto((p) => {
                        const actual = categorias.find((c) => c.id === p.categoria);
                        const sigue = actual && actual.tipoDefault !== 'ingreso';
                        const nextCat = sigue ? p.categoria : (primera?.id || p.categoria);
                        return {
                          ...p,
                          tipo: 'egreso',
                          categoria: nextCat,
                          esApalancamiento: nextCat === 'apalancamiento',
                          cotizacionId: nextCat === 'apalancamiento' ? p.cotizacionId : ''
                        };
                      });
                    }}
                  >
                    Gasto / Salida (-)
                  </button>
                  <button
                    type="button"
                    className={`cv-segment-btn ${formGasto.tipo === 'ingreso' ? 'cv-segment-btn--active' : ''}`}
                    style={formGasto.tipo === 'ingreso' ? { color: '#059669' } : undefined}
                    onClick={() => {
                      const primera = categorias.find((c) => c.tipoDefault === 'ingreso');
                      setFormGasto((p) => {
                        const actual = categorias.find((c) => c.id === p.categoria);
                        const sigue = actual && actual.tipoDefault === 'ingreso';
                        return {
                          ...p,
                          tipo: 'ingreso',
                          categoria: sigue ? p.categoria : (primera?.id || p.categoria),
                          esApalancamiento: false,
                          cotizacionId: ''
                        };
                      });
                    }}
                  >
                    Ingreso / Entrada (+)
                  </button>
                </div>

                {/* Monto destacado */}
                <div className="jf-cobro-amount-box" style={{ borderColor: formGasto.tipo === 'egreso' ? 'rgba(220, 38, 38, 0.28)' : 'rgba(5, 150, 105, 0.3)', background: formGasto.tipo === 'egreso' ? 'rgba(220, 38, 38, 0.03)' : 'rgba(5, 150, 105, 0.03)' }}>
                  <label className="form-label" style={{ marginBottom: '4px', fontWeight: 700 }}>Importe (USD) *</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span className="mono" style={{ fontWeight: 800, fontSize: '1.1rem', color: formGasto.tipo === 'egreso' ? '#dc2626' : '#059669' }}>US$</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      className="input-field mono"
                      style={{ fontSize: '1.2rem', fontWeight: 800 }}
                      placeholder="0.00"
                      value={formGasto.monto}
                      onChange={(e) => setFormGasto((p) => ({ ...p, monto: e.target.value }))}
                    />
                  </div>
                </div>

                <div>
                  <label className="form-label">Descripción / Concepto *</label>
                  <input
                    type="text"
                    className="input-field"
                    required
                    placeholder="Ej: Alquiler oficina, Luz, Tarjeta Visa..."
                    value={formGasto.concepto}
                    onChange={(e) => setFormGasto((p) => ({ ...p, concepto: e.target.value }))}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                  <div>
                    <label className="form-label">Categoría</label>
                    <select
                      className="select-field"
                      value={formGasto.categoria}
                      onChange={(e) => {
                        const catId = e.target.value;
                        const cat = categorias.find((c) => c.id === catId);
                        const esApal = catId === 'apalancamiento';
                        setFormGasto((p) => ({
                          ...p,
                          categoria: catId,
                          tipo: cat?.tipoDefault || p.tipo,
                          esApalancamiento: esApal,
                          cotizacionId: esApal ? p.cotizacionId : ''
                        }));
                      }}
                    >
                      {categorias
                        .filter((c) => (formGasto.tipo === 'ingreso' ? c.tipoDefault === 'ingreso' : c.tipoDefault !== 'ingreso'))
                        .map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="form-label">Medio</label>
                    <select className="select-field" value={formGasto.medioPago} onChange={(e) => setFormGasto((p) => ({ ...p, medioPago: e.target.value }))}>
                      {opcionesMedios.map((med) => <option key={med} value={med}>{med}</option>)}
                    </select>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                  <div>
                    <label className="form-label">Fecha</label>
                    <input type="date" className="input-field" required value={formGasto.fecha} onChange={(e) => setFormGasto((p) => ({ ...p, fecha: e.target.value }))} />
                  </div>
                  <div>
                    <label className="form-label">Comprobante (opcional)</label>
                    <input type="text" className="input-field" placeholder="Ej: FC-0012 / Ticket" value={formGasto.comprobante} onChange={(e) => setFormGasto((p) => ({ ...p, comprobante: e.target.value }))} />
                  </div>
                </div>

                {formGasto.categoria === 'apalancamiento' && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.6rem',
                      padding: '10px',
                      borderRadius: '10px',
                      border: '1px solid rgba(245, 158, 11, 0.45)',
                      background: 'rgba(245, 158, 11, 0.06)'
                    }}
                  >
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#92400e' }}>
                      {formGasto.tipo === 'ingreso'
                        ? 'Recupero de apalancamiento · vinculá el ticket'
                        : 'Apalancamiento por cliente · sale de caja y queda asociado al ticket'}
                    </div>
                    {cotizaciones.length > 0 && (() => {
                      const ticketSel = cotizaciones.find((q) => q.id === formGasto.cotizacionId);
                      return (
                        <div>
                          <label className="form-label">Ticket de viaje asociado *</label>
                          {ticketSel ? (
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '0.5rem',
                                padding: '8px 10px',
                                borderRadius: '8px',
                                background: '#ffffff',
                                border: '1px solid #f59e0b'
                              }}
                            >
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a' }}>
                                  {ticketSel.codigoTicket || String(ticketSel.id).replace(/^COT-/, 'TK-')} · {ticketSel.cliente || 'Sin cliente'}
                                </div>
                                <div style={{ fontSize: '0.75rem', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {ticketSel.destino || 'Sin destino'}
                                </div>
                              </div>
                              <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => {
                                    setBusquedaTicketModal('');
                                    setModalBuscarTicket(true);
                                  }}
                                >
                                  Cambiar
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => setFormGasto((p) => ({ ...p, cotizacionId: '' }))}
                                  title="Quitar ticket"
                                >
                                  ×
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{
                                width: '100%',
                                justifyContent: 'flex-start',
                                gap: '0.5rem',
                                background: '#ffffff',
                                border: '1px dashed #d97706',
                                color: '#92400e'
                              }}
                              onClick={() => {
                                setBusquedaTicketModal('');
                                setModalBuscarTicket(true);
                              }}
                            >
                              <Search size={14} /> Buscar y asignar ticket de viaje...
                            </button>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}

                <div>
                  <label className="form-label">Nota / Observación (opcional)</label>
                  <input
                    type="text"
                    className="input-field"
                    placeholder={formGasto.categoria === 'apalancamiento'
                      ? 'Ej: Adelanto aéreo hasta que cliente pague cuota 1...'
                      : 'Ej: Detalle adicional del movimiento...'}
                    value={formGasto.notas}
                    onChange={(e) => setFormGasto((p) => ({ ...p, notas: e.target.value }))}
                  />
                </div>

                <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                  <Save size={15} /> Guardar en Caja Real
                </button>
              </div>
            </form>

            {/* Columna derecha: Feed cronológico de anotaciones + filtros */}
            <section className="bil-feed">
              <div className="bil-feed-header">
                <h3 className="bil-feed-title">
                  <Receipt size={17} color="var(--primary)" />
                  Historial de Gastos e Ingresos Extras
                  <span className="badge badge-neutral mono">{gastosFiltrados.length}</span>
                </h3>
              </div>

              {gastosResumen.topCategorias.length > 0 && (
                <div className="bil-cat-bar">
                  {gastosResumen.topCategorias.slice(0, 6).map((cat) => (
                    <div key={cat.label} className="bil-cat-chip">
                      <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{cat.label}:</span>
                      <strong className="mono" style={{ color: '#dc2626' }}>-{formatearMonto(cat.total, monedaActiva)}</strong>
                    </div>
                  ))}
                </div>
              )}

              <div className="bil-filters">
                <div className="bil-pill-group">
                  {[
                    { id: 'todo', label: 'Todo' },
                    { id: 'hoy', label: 'Hoy' },
                    { id: 'ultimos_7', label: '7d' },
                    { id: 'mes_actual', label: 'Este mes' },
                    { id: 'mes_anterior', label: 'Mes ant.' }
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`bil-pill ${gastosPeriodo === p.id ? 'bil-pill--active' : ''}`}
                      onClick={() => setGastosPeriodo(p.id)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="bil-pill-group">
                  {[
                    { id: 'todos', label: 'Todos' },
                    { id: 'egreso', label: 'Gastos (-)' },
                    { id: 'ingreso', label: 'Ingresos (+)' }
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`bil-pill ${gastosTipo === t.id ? 'bil-pill--active' : ''}`}
                      onClick={() => setGastosTipo(t.id)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <select className="select-field" style={{ width: 'auto' }} value={filtroCatGasto} onChange={(e) => setFiltroCatGasto(e.target.value)}>
                  <option value="todas">Todas las categorías</option>
                  {categorias.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>

                <div className="bil-search">
                  <Search size={14} />
                  <input
                    type="text"
                    className="input-field"
                    placeholder="Buscar concepto o comprobante..."
                    value={busquedaGasto}
                    onChange={(e) => setBusquedaGasto(e.target.value)}
                  />
                </div>
              </div>

              {gastosFiltrados.length === 0 ? (
                <div className="bil-empty">
                  Todavía no anotaste gastos ni ingresos extraordinarios con estos filtros.
                </div>
              ) : (
                <div className="bil-list">
                  {gastosFiltrados.map((m) => {
                    const cat = categorias.find((c) => c.id === m.categoria);
                    const caja = cajas.find((c) => c.id === m.cajaId);
                    const esIngreso = m.tipo === 'ingreso';
                    return (
                      <div key={m.id} className="bil-row" style={m.revertido ? { opacity: 0.6 } : undefined}>
                        <div className={`bil-row-icon ${esIngreso ? 'bil-row-icon--in' : 'bil-row-icon--out'}`}>
                          {esIngreso ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div className="bil-row-title">
                            <span>{m.concepto}</span>
                            <span className={`badge ${esIngreso ? 'badge-success' : 'badge-neutral'}`}>
                              {cat?.label || m.categoria}
                            </span>
                            {m.esApalancamiento && (
                              <span className="badge badge-warning">
                                {esIngreso ? 'Recupero apalancamiento' : 'Apalancamiento'}
                              </span>
                            )}
                            {m.cotizacionId && onAbrirFicha && (
                              <button
                                type="button"
                                className="badge badge-info mono"
                                style={{ cursor: 'pointer', border: 'none' }}
                                onClick={() => onAbrirFicha(m.cotizacionId, 'historial')}
                              >
                                {labelTicket(m.cotizacionId, m.codigoTicket)}
                              </button>
                            )}
                            {m.revertido && <span className="badge badge-neutral">Revertido</span>}
                          </div>
                          <div className="bil-row-meta">
                            <span>{caja?.nombre || m.cajaId}</span>
                            {m.cliente && <span>· {m.cliente}</span>}
                            {m.medioPago && <span>· {m.medioPago}</span>}
                            {m.comprobante && <span className="mono">· {m.comprobante}</span>}
                          </div>
                        </div>
                        <div className="bil-row-right">
                          <div className="bil-row-amount" style={{ color: esIngreso ? '#059669' : '#dc2626' }}>
                            {esIngreso ? '+' : '-'}{formatearMonto(m.monto, m.moneda)}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                            <span className="bil-row-date">{formatFechaLarga(m.fecha)}</span>
                            {!m.revertido && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                style={{ padding: '2px 7px', fontSize: '0.7rem' }}
                                onClick={() => { setReversionTarget(m); setMotivoReversion(''); }}
                                title="Revertir movimiento conservando historial"
                              >
                                <RotateCcw size={11} /> Revertir
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {/* ===================================================================== */}
      {/* 5. CONCILIACIÓN Y CONTROL DE CAJA                                     */}
      {/* ===================================================================== */}
      {subTab === 'conciliacion' && (
        <div className="card" style={{ padding: '1.15rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>Conciliación y Control de Caja</h3>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Contrastá el saldo calculado por el sistema contra el arqueo real. Nunca altera movimientos históricos automáticamente.
            </p>
          </div>

          <div className="panel-inset" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem', alignItems: 'end' }}>
            <div>
              <label className="form-label">Caja a conciliar</label>
              <select className="select-field" value={concForm.cajaId} onChange={(e) => setConcForm((p) => ({ ...p, cajaId: e.target.value }))}>
                {porCaja.map((c) => <option key={c.id} value={c.id}>{c.nombre} ({c.moneda})</option>)}
              </select>
            </div>
            <div>
              <label className="form-label">Saldo calculado por sistema</label>
              <input
                type="text"
                className="input-field mono"
                readOnly
                disabled
                value={cajaConcSeleccionada ? formatearMonto(cajaConcSeleccionada.saldoActual, cajaConcSeleccionada.moneda) : '—'}
              />
            </div>
            <div>
              <label className="form-label">Saldo real informado</label>
              <input
                type="number"
                step="0.01"
                className="input-field mono"
                placeholder="0.00"
                value={concForm.saldoReal}
                onChange={(e) => setConcForm((p) => ({ ...p, saldoReal: e.target.value }))}
              />
            </div>
            <div>
              <label className="form-label">Diferencia</label>
              <input
                type="text"
                className="input-field mono"
                readOnly
                disabled
                value={
                  cajaConcSeleccionada && concForm.saldoReal !== ''
                    ? formatearMonto((Number(concForm.saldoReal) || 0) - cajaConcSeleccionada.saldoActual, cajaConcSeleccionada.moneda)
                    : '—'
                }
              />
            </div>
            <div>
              <label className="form-label">Fecha</label>
              <input type="date" className="input-field" value={concForm.fecha} onChange={(e) => setConcForm((p) => ({ ...p, fecha: e.target.value }))} />
            </div>
            <div>
              <label className="form-label">Responsable</label>
              <input type="text" className="input-field" value={concForm.usuario} onChange={(e) => setConcForm((p) => ({ ...p, usuario: e.target.value }))} />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <label className="form-label">Observación</label>
              <input type="text" className="input-field" placeholder="Detalle del arqueo o motivo de diferencia..." value={concForm.observacion} onChange={(e) => setConcForm((p) => ({ ...p, observacion: e.target.value }))} />
            </div>
            <div style={{ gridColumn: '1 / -1', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => registrarConciliacion(false)} disabled={concForm.saldoReal === ''}>
                <ClipboardCheck size={14} /> Guardar conciliación (sin ajuste)
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => registrarConciliacion(true)} disabled={concForm.saldoReal === ''}>
                <Save size={14} /> Guardar y registrar ajuste documentado
              </button>
              {concOk && <span className="badge badge-success">{concOk}</span>}
            </div>
          </div>

          {conciliaciones.length > 0 && (
            <div className="jf-table-wrap">
              <table className="jf-table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Caja</th>
                    <th style={{ textAlign: 'right' }}>Sistema</th>
                    <th style={{ textAlign: 'right' }}>Real</th>
                    <th style={{ textAlign: 'right' }}>Diferencia</th>
                    <th>Responsable / Observación</th>
                  </tr>
                </thead>
                <tbody>
                  {conciliaciones.map((c) => (
                    <tr key={c.id}>
                      <td>{formatFechaLarga(c.fecha)}</td>
                      <td><strong>{c.cajaNombre}</strong></td>
                      <td className="mono" style={{ textAlign: 'right' }}>{formatearMonto(c.saldoCalculado, c.moneda)}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{formatearMonto(c.saldoReal, c.moneda)}</td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: Math.abs(c.diferencia) < 0.01 ? 'var(--success)' : 'var(--warning)' }}>
                        {formatearMonto(c.diferencia, c.moneda)}
                      </td>
                      <td>{c.usuario} · {c.observacion || 'Sin observaciones'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 6. APALANCAMIENTO & PLANES DE COBRO DE CLIENTES                       */}
      {/* ===================================================================== */}
      {subTab === 'apalancamiento' && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.9rem' }}>
            <div className="card" style={{ padding: '1rem 1.15rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Caja Disponible Hoy ({monedaActiva})
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, marginTop: '0.35rem', color: 'var(--primary)' }}>
                {formatearMonto(apalancamientoMoneda.cajaActual, monedaActiva)}
              </div>
            </div>
            <div className="card" style={{ padding: '1rem 1.15rem', borderLeft: '4px solid var(--danger)' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Capital Inmovilizado Hoy
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, marginTop: '0.35rem', color: 'var(--danger)' }}>
                {formatearMonto(apalancamientoMoneda.capitalInmovilizadoHoy || 0, monedaActiva)}
              </div>
            </div>
            <div className="card" style={{ padding: '1rem 1.15rem', borderLeft: '4px solid var(--success)' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Cuotas por Cobrar (Planes)
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, marginTop: '0.35rem', color: 'var(--success)' }}>
                + {formatearMonto(apalancamientoMoneda.totalPorCobrar, monedaActiva)}
              </div>
            </div>
            <div className="card" style={{ padding: '1rem 1.15rem', borderLeft: `4px solid ${apalancamientoMoneda.necesidadApalancamiento > 0 ? 'var(--danger)' : 'var(--success)'}` }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Apalancamiento Requerido (Pico)
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, marginTop: '0.35rem', color: apalancamientoMoneda.necesidadApalancamiento > 0 ? 'var(--danger)' : 'var(--success)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                {apalancamientoMoneda.necesidadApalancamiento > 0 ? (
                  <><ShieldAlert size={18} /> {formatearMonto(apalancamientoMoneda.necesidadApalancamiento, monedaActiva)}</>
                ) : (
                  <><CheckCircle2 size={18} /> Cubierto 100%</>
                )}
              </div>
            </div>
          </div>

          <div className="card" style={{ padding: '1.15rem 1.25rem' }}>
            <h3 style={{ margin: '0 0 0.75rem', fontSize: '1rem', fontWeight: 700 }}>Proyección Cronológica de Flujo ({monedaActiva})</h3>
            {timelineApalancamiento.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>Sin cuotas pendientes ni vencimientos futuros de TTOOs en {monedaActiva}.</p>
            ) : (
              <div className="jf-table-wrap">
                <table className="jf-table">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Evento</th>
                      <th>Cliente / Proveedor</th>
                      <th>Detalle</th>
                      <th style={{ textAlign: 'right' }}>Impacto</th>
                      <th style={{ textAlign: 'right' }}>Saldo Proyectado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {timelineApalancamiento.map((ev) => {
                      const esIngreso = ev.tipo === 'ingreso_cuota';
                      const negativo = ev.saldoProyectado < 0;
                      return (
                        <tr key={ev.id} style={{ background: negativo ? 'rgba(239, 68, 68, 0.06)' : undefined }}>
                          <td>{formatFechaLarga(ev.fecha)}</td>
                          <td>
                            <span className={`badge ${esIngreso ? 'badge-success' : 'badge-warning'}`}>
                              {esIngreso ? <><ArrowDownLeft size={12} /> Cuota Cliente</> : <><ArrowUpRight size={12} /> Pago TTOO</>}
                            </span>
                          </td>
                          <td><strong>{esIngreso ? ev.cliente : `${ev.proveedor}${ev.cliente ? ` · ${ev.cliente}` : ''}`}</strong></td>
                          <td>{ev.cotizacionId ? `${labelTicket(ev.cotizacionId, ev.codigoTicket)} · ` : ''}{ev.detalle}</td>
                          <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: esIngreso ? 'var(--success)' : 'var(--warning)' }}>
                            {esIngreso ? '+ ' : '- '}{formatearMonto(ev.monto, ev.moneda)}
                          </td>
                          <td className="mono" style={{ textAlign: 'right', fontWeight: 800, color: negativo ? 'var(--danger)' : 'var(--text-primary)' }}>
                            {formatearMonto(ev.saldoProyectado, ev.moneda)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ===================================================================== */}
      {/* MODALES: APERTURA/NUEVA CAJA, AJUSTE, TRANSFERENCIA Y REVERSIÓN       */}
      {/* ===================================================================== */}
      {modalCaja && (
        <div className="modal-backdrop" onClick={() => setModalCaja(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <h3 className="card-title" style={{ margin: 0 }}>{modalCaja.id ? 'Editar Apertura de Caja' : 'Nueva Caja / Apertura'}</h3>
              <button type="button" className="modal-close-btn" onClick={() => setModalCaja(null)}>×</button>
            </div>
            <form onSubmit={guardarModalCaja}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">Nombre de la Caja / Cuenta</label>
                  <input type="text" className="input-field" required value={modalCaja.nombre} onChange={(e) => setModalCaja((p) => ({ ...p, nombre: e.target.value }))} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label className="form-label">Tipo</label>
                    <select className="select-field" value={modalCaja.tipo} onChange={(e) => setModalCaja((p) => ({ ...p, tipo: e.target.value }))}>
                      {TIPOS_CAJA.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="form-label">Moneda</label>
                    <select className="select-field" value={modalCaja.moneda} onChange={(e) => setModalCaja((p) => ({ ...p, moneda: e.target.value }))}>
                      <option value="USD">USD</option>
                    </select>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label className="form-label">Saldo Inicial</label>
                    <input type="number" step="0.01" className="input-field" required value={modalCaja.saldoInicial} onChange={(e) => setModalCaja((p) => ({ ...p, saldoInicial: e.target.value }))} />
                  </div>
                  <div>
                    <label className="form-label">Fecha de Apertura</label>
                    <input type="date" className="input-field" value={modalCaja.fechaInicio} onChange={(e) => setModalCaja((p) => ({ ...p, fechaInicio: e.target.value }))} />
                  </div>
                </div>
                <div>
                  <label className="form-label">Descripción / Observación</label>
                  <input type="text" className="input-field" value={modalCaja.notas} onChange={(e) => setModalCaja((p) => ({ ...p, notas: e.target.value }))} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModalCaja(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primary btn-sm"><Save size={14} /> Guardar</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalAjusteApertura && (
        <div className="modal-backdrop" onClick={() => setModalAjusteApertura(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3 className="card-title" style={{ margin: 0 }}>Ajuste controlado de apertura</h3>
              <button type="button" className="modal-close-btn" onClick={() => setModalAjusteApertura(null)}>×</button>
            </div>
            <form onSubmit={confirmarAjusteApertura}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  La caja <strong>{modalAjusteApertura.caja.nombre}</strong> ya tiene movimientos registrados. El ajuste genera un movimiento auditable sin borrar el saldo inicial original ({formatearMonto(modalAjusteApertura.caja.saldoInicial, modalAjusteApertura.caja.moneda)}).
                </p>
                <div>
                  <label className="form-label">Nuevo saldo inicial objetivo ({modalAjusteApertura.caja.moneda})</label>
                  <input type="number" step="0.01" className="input-field mono" required value={modalAjusteApertura.montoNuevo} onChange={(e) => setModalAjusteApertura((p) => ({ ...p, montoNuevo: e.target.value }))} />
                </div>
                <div>
                  <label className="form-label">Motivo del ajuste *</label>
                  <textarea className="input-field" rows={2} required value={modalAjusteApertura.motivo} onChange={(e) => setModalAjusteApertura((p) => ({ ...p, motivo: e.target.value }))} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModalAjusteApertura(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primary btn-sm"><Save size={14} /> Registrar ajuste</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalTransferencia && (
        <div className="modal-backdrop" onClick={() => setModalTransferencia(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <h3 className="card-title" style={{ margin: 0 }}>Transferencia entre Cajas</h3>
              <button type="button" className="modal-close-btn" onClick={() => setModalTransferencia(null)}>×</button>
            </div>
            <form onSubmit={confirmarTransferencia}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label className="form-label">Caja Origen</label>
                    <select className="select-field" value={modalTransferencia.cajaOrigenId} onChange={(e) => setModalTransferencia((p) => ({ ...p, cajaOrigenId: e.target.value }))}>
                      {cajas.map((c) => <option key={c.id} value={c.id}>{c.nombre} ({c.moneda})</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="form-label">Caja Destino</label>
                    <select className="select-field" value={modalTransferencia.cajaDestinoId} onChange={(e) => setModalTransferencia((p) => ({ ...p, cajaDestinoId: e.target.value }))}>
                      {cajas.map((c) => <option key={c.id} value={c.id}>{c.nombre} ({c.moneda})</option>)}
                    </select>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label className="form-label">Importe</label>
                    <input type="number" step="0.01" min="0.01" required className="input-field mono" value={modalTransferencia.monto} onChange={(e) => setModalTransferencia((p) => ({ ...p, monto: e.target.value }))} />
                  </div>
                  <div>
                    <label className="form-label">Fecha</label>
                    <input type="date" required className="input-field" value={modalTransferencia.fecha} onChange={(e) => setModalTransferencia((p) => ({ ...p, fecha: e.target.value }))} />
                  </div>
                </div>
                {cajas.find((c) => c.id === modalTransferencia.cajaOrigenId)?.moneda !== cajas.find((c) => c.id === modalTransferencia.cajaDestinoId)?.moneda && (
                  <div>
                    <label className="form-label">Tipo de cambio explícito</label>
                    <input type="number" step="0.0001" min="0.0001" required className="input-field mono" value={modalTransferencia.tipoCambio} onChange={(e) => setModalTransferencia((p) => ({ ...p, tipoCambio: e.target.value }))} />
                  </div>
                )}
                <div>
                  <label className="form-label">Observación</label>
                  <input type="text" className="input-field" placeholder="Ej: Depósito de efectivo en banco" value={modalTransferencia.observacion} onChange={(e) => setModalTransferencia((p) => ({ ...p, observacion: e.target.value }))} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModalTransferencia(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={modalTransferencia.cajaOrigenId === modalTransferencia.cajaDestinoId}>
                  <ArrowLeftRight size={14} /> Confirmar transferencia
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalBuscarTicket && (
        <div className="modal-backdrop" onClick={() => setModalBuscarTicket(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '620px' }}>
            <div className="modal-header">
              <div>
                <h3 className="card-title" style={{ margin: 0 }}>Buscar y asignar ticket de viaje</h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Buscá por número de ticket, nombre del cliente, DNI o destino.
                </p>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setModalBuscarTicket(false)}>×</button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ position: 'relative' }}>
                <Search
                  size={15}
                  style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }}
                />
                <input
                  type="text"
                  autoFocus
                  className="input-field"
                  style={{ paddingLeft: '36px', width: '100%' }}
                  placeholder="Ej: TK-2026-001, Esteban López, 31332318, Cancún..."
                  value={busquedaTicketModal}
                  onChange={(e) => setBusquedaTicketModal(e.target.value)}
                />
              </div>

              <div style={{ maxHeight: '340px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {cotizaciones
                  .filter((q) => {
                    const term = busquedaTicketModal.trim().toLowerCase();
                    if (!term) return true;
                    const tk = String(q.codigoTicket || q.id || '').toLowerCase();
                    const cli = String(q.cliente || '').toLowerCase();
                    const dni = String(q.dniCliente || '').toLowerCase();
                    const dest = String(q.destino || '').toLowerCase();
                    return tk.includes(term) || cli.includes(term) || dni.includes(term) || dest.includes(term);
                  })
                  .map((q) => {
                    const tkLabel = q.codigoTicket || String(q.id).replace(/^COT-/, 'TK-');
                    const sel = formGasto.cotizacionId === q.id;
                    const venta = Number(q.precioVentaTotalManual ?? q.totalVenta) || 0;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => {
                          setFormGasto((p) => ({ ...p, cotizacionId: q.id }));
                          setModalBuscarTicket(false);
                        }}
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          padding: '10px 12px',
                          borderRadius: '10px',
                          border: sel ? '2px solid #1d4ed8' : '1px solid #e2e8f0',
                          background: sel ? '#eff6ff' : '#ffffff',
                          cursor: 'pointer',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.75rem'
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '2px' }}>
                            <span
                              className="mono"
                              style={{
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                padding: '2px 8px',
                                borderRadius: '999px',
                                background: '#eff6ff',
                                color: '#1d4ed8'
                              }}
                            >
                              {tkLabel}
                            </span>
                            <strong style={{ fontSize: '0.88rem', color: '#0f172a' }}>{q.cliente || 'Sin cliente'}</strong>
                            {q.dniCliente && (
                              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>DNI {q.dniCliente}</span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                            {q.destino || 'Sin destino'}
                            {q.fechaViajeInicio ? ` · ${formatFechaLarga(q.fechaViajeInicio)}` : ''}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <div className="mono" style={{ fontWeight: 700, fontSize: '0.86rem', color: '#0f172a' }}>
                            {formatearMonto(venta, 'USD')}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: '#1d4ed8', fontWeight: 600 }}>
                            {sel ? 'Seleccionado' : 'Asignar →'}
                          </div>
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModalBuscarTicket(false)}>
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {reversionTarget && (
        <div className="modal-backdrop" onClick={() => setReversionTarget(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3 className="card-title" style={{ margin: 0 }}>Revertir movimiento</h3>
              <button type="button" className="modal-close-btn" onClick={() => setReversionTarget(null)}>×</button>
            </div>
            <form onSubmit={confirmarReversion}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <p style={{ margin: 0, fontSize: '0.83rem', color: 'var(--text-muted)' }}>
                  Se generará un contramovimiento auditable para revertir <strong>{reversionTarget.concepto}</strong> ({formatearMonto(reversionTarget.monto, reversionTarget.moneda)}) conservando el registro original.
                </p>
                <textarea className="input-field" rows={3} required placeholder="Motivo de la reversión..." value={motivoReversion} onChange={(e) => setMotivoReversion(e.target.value)} />
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReversionTarget(null)}>Cancelar</button>
                <button type="submit" className="btn btn-danger btn-sm"><RotateCcw size={14} /> Confirmar reversión</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
