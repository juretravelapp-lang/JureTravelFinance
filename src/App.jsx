// App.jsx - Main Application Controller for JureFinance
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import './App.css';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import CotizadorView from './components/Cotizador/CotizadorView';
import HistorialView from './components/Historial/HistorialView';
import AuditoriaView from './components/Historial/AuditoriaView';
import DriveView from './components/DriveViewer/DriveView';
import OperadoresView from './components/Operadores/OperadoresView';
import DashboardView from './components/Dashboard/DashboardView';
import DriveConfigModal from './components/Configuracion/DriveConfigModal';
import ConfiguracionMensualView from './components/Configuracion/ConfiguracionMensualView';
import ConfiguracionGeneralView from './components/Configuracion/ConfiguracionGeneralView';
import CalendarioPagosView from './components/Cobranzas/CalendarioPagosView';
import CalendarioCobrosView from './components/Cobranzas/CalendarioCobrosView';
import CuentaCorrienteClientesView from './components/Cobranzas/CuentaCorrienteClientesView';
import PlanCobrosView from './components/Cobranzas/PlanCobrosView';
import CuentaCorrienteProveedoresView from './components/Cobranzas/CuentaCorrienteProveedoresView';
import ClientesView from './components/Clientes/ClientesView';
import AlertasView from './components/Alertas/AlertasView';
import ReportesView from './components/Reportes/ReportesView';
import ConfirmDialog from './components/Common/ConfirmDialog';
import FichaViaje from './components/FichaViaje/FichaViaje';
import { STORAGE_KEY_QUOTES, STORAGE_KEY_OPERADORES, STORAGE_KEY_COBROS_CLIENTES, STORAGE_KEY_CLIENTES, STORAGE_KEY_PLANES_COBRO, STORAGE_KEY_THEME } from './config/storage';
import { cargarClientes, guardarClientes, clientesDesdeCotizaciones, buscarORegistrarCliente } from './services/clientesService';
import { generarCodigoTicket, guardarPlanes } from './services/planCobroService';
import { derivarCobrosDesdeCotizaciones, imputarPagosPorViaje } from './services/cobroService';

import { INITIAL_COTIZACIONES, INITIAL_OPERADORES, INITIAL_CONFIGURACION_MENSUAL } from './data/initialData';
import { construirCasosUsoDemo } from './data/demoCasosUso';
import {
  getDriveConfig,
  saveDatabaseToDrive,
  syncBidirectionalWithDrive,
  getStoredMonthlyConfig,
  saveMonthlyConfigLocal,
  getStoredPagosTTOO,
  savePagosTTOOLocal,
  getStoredPagosManuales,
  savePagosManualesLocal,
  getStoredPagosClientes,
  savePagosClientesLocal
} from './services/driveService';
import { construirAgendaPagos, hoyISO, guardarReprogramacionesPagos } from './services/calendarioService';
import { normalizarServicios } from './services/serviciosService';


// Las claves viven en config/storage.js para que App y driveService no divergan.

// Cotización en blanco: el cotizador debe nacer vacío (sin datos de ejemplo)
// Los servicios se modelan como LÍNEAS por proveedor (ver serviciosService).
function buildEmptyQuote() {
  return {
    id: `COT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
    cliente: '',
    emailCliente: '',
    telefonoCliente: '',
    destino: '',
    fechaViajeInicio: '',
    fechaViajeFin: '',
    fechaCotizacion: new Date().toISOString().split('T')[0],
    // Cobros: campo simple de agenda. Las cotizaciones viejas usan fechaCotizacion.
    fechaCobro: new Date().toISOString().split('T')[0],
    pax: 1,
    moneda: 'USD',
    estado: 'Borrador',
    comisionOptimaPct: 20,
    servicios: {
      proveedores: [],
      items: []
    },
    totalNeto: 0,
    totalVenta: 0,
    precioVentaRedondeadoXPax: 0,
    precioVentaTotalManual: 0,
    gananciaRealTotal: 0,
    margenRealPct: 0,
    notas: ''
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState('cotizador');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // Tema visual: claro por defecto, con opción manual persistida
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_THEME);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch (e) {
      console.error('Error loading theme', e);
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  });

  const themeTouchedRef = useRef(false);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    // Sólo persistimos cuando el usuario eligió un tema; si no, seguimos al
    // sistema operativo aunque cambie de claro a oscuro con el tiempo.
    if (!themeTouchedRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEY_THEME, theme);
    } catch (e) {
      console.error('Error saving theme', e);
    }
  }, [theme]);

  // Escape cierra el modal más reciente, incluidos los diálogos antiguos que
  // aún no usan el hook useModalA11y directamente.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      const backdrops = document.querySelectorAll('.modal-backdrop');
      const ultimo = backdrops[backdrops.length - 1];
      if (!ultimo) return;
      const cerrar = ultimo.querySelector('.modal-close-btn, [aria-label^="Cerrar"]');
      if (cerrar) {
        event.preventDefault();
        cerrar.click();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  // Mejora: abrir el calendario nativo al hacer clic en campos de fecha
  useEffect(() => {
    const handler = (e) => {
      const el = e.target;
      if (el && el.tagName === 'INPUT' && (el.type === 'date' || el.type === 'time')) {
        try {
          el.showPicker?.();
        } catch {
          // Algunos navegadores no soportan showPicker
        }
      }
    };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, []);

  const demoInicialRef = useRef(null);
  const getDemoInicial = () => {
    if (!demoInicialRef.current) demoInicialRef.current = construirCasosUsoDemo();
    return demoInicialRef.current;
  };
  const debeCargarDemoV2 = (() => {
    try {
      const yaCargado = localStorage.getItem('jure_demo_version') === 'v4';
      if (yaCargado) return false;
      const quotesRaw = localStorage.getItem(STORAGE_KEY_QUOTES) || '';
      if (quotesRaw.includes('"COT-DEMO-')) return true;
      const planesRaw = localStorage.getItem(STORAGE_KEY_PLANES_COBRO);
      const planesParsed = planesRaw ? JSON.parse(planesRaw) : [];
      return !Array.isArray(planesParsed) || planesParsed.length === 0;
    } catch {
      return false;
    }
  })();
  const tieneQuotesGuardadas = (() => {
    if (debeCargarDemoV2) return false;
    try { return Boolean(localStorage.getItem(STORAGE_KEY_QUOTES)); } catch { return false; }
  })();

  // Quotes state with persistence
  const [cotizaciones, setCotizaciones] = useState(() => {
    if (!debeCargarDemoV2) {
      try {
        const saved = localStorage.getItem(STORAGE_KEY_QUOTES);
        if (saved) return JSON.parse(saved);
      } catch (e) {
        console.error('Error loading quotes from localStorage', e);
      }
    }
    return getDemoInicial().cotizaciones;
  });

  // Current quote loaded in the calculator (empieza en blanco)
  const [editingQuote, setEditingQuote] = useState(() => buildEmptyQuote());

  // Ficha del Viaje: overlay con datos, cobros, pagos y documentos de un viaje.
  // Al cerrar se vuelve al módulo que estaba activo, sin perder el contexto.
  const [fichaViaje, setFichaViaje] = useState(null); // { id, tab }
  const abrirFicha = useCallback((quoteOrId, tab = 'datos') => {
    const id = typeof quoteOrId === 'string' ? quoteOrId : quoteOrId?.id;
    if (id) setFichaViaje({ id, tab });
  }, []);

  const quoteFicha = useMemo(
    () => (fichaViaje ? cotizaciones.find((q) => q.id === fichaViaje.id) || null : null),
    [fichaViaje, cotizaciones]
  );

  // Calendario de Pagos a TTOOs: pagos realizados (overlay) y pagos manuales
  const [pagosTTOO, setPagosTTOO] = useState(() => {
    if (!debeCargarDemoV2) {
      const stored = getStoredPagosTTOO();
      if (Array.isArray(stored) && stored.length > 0) return stored;
    }
    return tieneQuotesGuardadas ? [] : getDemoInicial().pagosTTOO;
  });
  const [pagosTTOOManuales, setPagosTTOOManuales] = useState(() => getStoredPagosManuales());

  // Cobros del cliente (pagos parciales, solo por cliente)
  const [pagosClientes, setPagosClientes] = useState(() => {
    if (!debeCargarDemoV2) {
      const stored = getStoredPagosClientes();
      if (Array.isArray(stored) && stored.length > 0) return stored;
      try {
        const saved = localStorage.getItem(STORAGE_KEY_COBROS_CLIENTES);
        if (saved) return JSON.parse(saved);
      } catch (e) { console.error('Error loading client payments', e); }
    }
    return tieneQuotesGuardadas ? [] : getDemoInicial().pagosClientes;
  });

  // Configuración Mensual de TTOs (bloques de emisión → fecha de pago)
  const [configMensual, setConfigMensual] = useState(() => {
    const stored = getStoredMonthlyConfig();
    if (Array.isArray(stored)) return stored;
    return INITIAL_CONFIGURACION_MENSUAL;
  });

  // Directorio de proveedores (TTOO). Se persiste localmente para que un
  // proveedor nuevo esté disponible en el cotizador y en la configuración BSP.
  const [operadores, setOperadores] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_OPERADORES);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.error('Error loading operadores from localStorage', e);
    }
    return INITIAL_OPERADORES;
  });

  // Clientes: ficha formal. Se sincroniza suavemente con los clientes que
  // aparecen en las cotizaciones guardadas.
  const [clientes, setClientes] = useState(() => {
    if (!debeCargarDemoV2) {
      const cargados = cargarClientes();
      if (cargados.length > 0) return cargados;
    }
    return tieneQuotesGuardadas ? [] : getDemoInicial().clientes;
  });

  // Planes de cobro con cuotas variables por venta.
  const [planesCobro, setPlanesCobro] = useState(() => {
    if (!debeCargarDemoV2) {
      try {
        const saved = localStorage.getItem(STORAGE_KEY_PLANES_COBRO);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch (e) {
        console.error('Error loading planes cobro', e);
      }
    }
    return tieneQuotesGuardadas ? [] : getDemoInicial().planesCobro;
  });

  // Selected client for Drive view
  // Se inicializa con el primer cliente real de las cotizaciones guardadas,
  // nunca con un nombre de ejemplo quemado en el código.
  const [selectedClientForDrive, setSelectedClientForDrive] = useState(() => {
    const guardadas = Array.isArray(cotizaciones) ? cotizaciones : [];
    return guardadas.find((q) => q.cliente)?.cliente || '';
  });

  // Google Drive Config & Sync
  const [driveConfig, setDriveConfig] = useState(getDriveConfig());
  const [isSyncingDrive, setIsSyncingDrive] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [remoteChangeAlert, setRemoteChangeAlert] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type, id: Date.now() });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);

  useEffect(() => {
    const handler = (e) => {
      const detail = e?.detail || {};
      if (detail.message) showToast(detail.message, detail.type || 'info');
    };
    window.addEventListener('jf:toast', handler);
    return () => window.removeEventListener('jf:toast', handler);
  }, [showToast]);

  // Background Bidirectional Polling & Window Focus sync
  const syncInFlightRef = useRef(false);

  const performDriveSync = useCallback(async (isSilent = false) => {
    // Evitar peticiones solapadas (el conector puede tardar en el primer arranque)
    if (syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    if (!isSilent) setIsSyncingDrive(true);
    try {
      const res = await syncBidirectionalWithDrive();
      setDriveConfig(getDriveConfig());
      setSyncError('');

      if (res.hasChanges) {
        setRemoteChangeAlert(res.message);
        setTimeout(() => setRemoteChangeAlert(null), 6000);
      } else {
        showToast('Sincronización completada', 'success');
      }

      // Si vinieron cotizaciones actualizadas de la base de datos de Drive
      if (res.db && Array.isArray(res.db.cotizaciones)) {
        setCotizaciones(res.db.cotizaciones);
      }

      // Si vino la configuración mensual de TTOs desde Drive
      if (res.db && Array.isArray(res.db.configuracionMensual)) {
        setConfigMensual(res.db.configuracionMensual);
        saveMonthlyConfigLocal(res.db.configuracionMensual);
      }

      // Si vinieron pagos a proveedores desde Drive
      if (res.db && Array.isArray(res.db.pagosTTOO)) {
        setPagosTTOO(res.db.pagosTTOO);
        savePagosTTOOLocal(res.db.pagosTTOO);
      }
      if (res.db && Array.isArray(res.db.pagosTTOOManuales)) {
        setPagosTTOOManuales(res.db.pagosTTOOManuales);
        savePagosManualesLocal(res.db.pagosTTOOManuales);
      }
      if (res.db && Array.isArray(res.db.pagosClientes)) {
        setPagosClientes(res.db.pagosClientes);
        savePagosClientesLocal(res.db.pagosClientes);
        try { localStorage.setItem(STORAGE_KEY_COBROS_CLIENTES, JSON.stringify(res.db.pagosClientes)); } catch { /* caché no disponible */ }
      }
    } catch (err) {
      console.warn('Sync error:', err);
      setSyncError(err?.message || 'No se pudo sincronizar con Google Drive.');
    } finally {
      syncInFlightRef.current = false;
      if (!isSilent) setIsSyncingDrive(false);
    }
  }, [showToast]);

  // Periodic Auto-Sync Timer + Window Focus
  // Con el conector v3.1 (soporte de precalculado) el sondeo es barato: cada 60 s.
  // Con un conector antiguo (escaneo completo de ~3 min) se espacia a 5 min para no saturar.
  const syncIntervalMs = driveConfig?.supportsFastSync ? 60000 : 300000;

  useEffect(() => {
    // Initial sync
    performDriveSync(true);

    const interval = setInterval(() => {
      performDriveSync(true);
    }, syncIntervalMs);

    const handleFocus = () => {
      performDriveSync(true);
    };

    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [performDriveSync, syncIntervalMs]);

  // Persistir casos demo v3 en localStorage cuando se cargan por primera vez (seguro en StrictMode)
  useEffect(() => {
    if (!debeCargarDemoV2) return;
    const demo = getDemoInicial();
    try {
      localStorage.setItem('jure_demo_version', 'v4');
      localStorage.setItem(STORAGE_KEY_QUOTES, JSON.stringify(demo.cotizaciones));
      guardarClientes(demo.clientes);
      guardarPlanes(demo.planesCobro);
      localStorage.setItem(STORAGE_KEY_COBROS_CLIENTES, JSON.stringify(demo.pagosClientes));
      savePagosClientesLocal(demo.pagosClientes);
      savePagosTTOOLocal(demo.pagosTTOO);
    } catch (e) {
      console.error('Error persisting initial demo v3', e);
    }
  }, [debeCargarDemoV2]);

  // Persistir el directorio de proveedores en localStorage.
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_OPERADORES, JSON.stringify(operadores));
    } catch (e) {
      console.error('Error saving operadores', e);
    }
  }, [operadores]);

  // Persistir clientes en localStorage.
  useEffect(() => {
    try {
      guardarClientes(clientes);
    } catch (e) {
      console.error('Error saving clientes', e);
    }
  }, [clientes]);

  // Persistir planes de cobro en localStorage.
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PLANES_COBRO, JSON.stringify(planesCobro));
    } catch (e) {
      console.error('Error saving planes cobro', e);
    }
  }, [planesCobro]);

  // Sincronización suave: asegurar que los clientes que aparecen en cotizaciones
  // existan en la ficha de clientes (sin duplicar), y que cotizaciones y planes
  // tengan `codigoTicket` y `clienteId` vinculados.
  useEffect(() => {
    const derivados = clientesDesdeCotizaciones(cotizaciones);
    let clientesActualizados = clientes;
    if (derivados.length > 0) {
      const nombres = new Set(clientes.map((c) => (c.nombre || '').trim().toLowerCase()));
      const nuevos = derivados.filter((d) => !nombres.has(d.nombre.trim().toLowerCase()));
      if (nuevos.length > 0) {
        clientesActualizados = [...clientes, ...nuevos];
        setClientes(clientesActualizados);
      }
    }

    const clientePorNombre = new Map(
      clientesActualizados.map((c) => [(c.nombre || '').trim().toLowerCase(), c.id])
    );

    let quotesChanged = false;
    const quotesNorm = (cotizaciones || []).map((q) => {
      if (!q) return q;
      const ticket = q.codigoTicket || generarCodigoTicket(q.id);
      const cid = q.clienteId || clientePorNombre.get((q.cliente || '').trim().toLowerCase()) || '';
      if (ticket !== q.codigoTicket || cid !== (q.clienteId || '')) {
        quotesChanged = true;
        return { ...q, codigoTicket: ticket, clienteId: cid };
      }
      return q;
    });
    if (quotesChanged) {
      setCotizaciones(quotesNorm);
    }

    const quoteMap = new Map(quotesNorm.map((q) => [q.id, q]));
    let planesChanged = false;
    const planesNorm = (planesCobro || []).map((pl) => {
      const q = quoteMap.get(pl.ventaId);
      const ticket = pl.codigoTicket || q?.codigoTicket || generarCodigoTicket(pl.ventaId);
      const cid = pl.clienteId || q?.clienteId || '';
      if (ticket !== pl.codigoTicket || cid !== (pl.clienteId || '')) {
        planesChanged = true;
        return { ...pl, codigoTicket: ticket, clienteId: cid };
      }
      return pl;
    });
    if (planesChanged) {
      setPlanesCobro(planesNorm);
    }
  }, [cotizaciones, clientes, planesCobro]);

  const handleAgregarOperador = (nuevo) => {
    if (!nuevo) return;
    setOperadores((prev) =>
      prev.some((op) => op.id === nuevo.id) ? prev : [...prev, nuevo]
    );
  };

  // Respaldar la base completa (cotizaciones + config + pagos) en Google Drive
  const persistDb = (overrides = {}) => {
    saveDatabaseToDrive({
      cotizaciones,
      configuracionMensual: configMensual,
      pagosTTOO,
      pagosTTOOManuales,
      pagosClientes,
      ...overrides
    });
  };

  // Save quotes locally and push database to Google Drive
  const persistQuotes = (updatedQuotes) => {
    setCotizaciones(updatedQuotes);
    try {
      localStorage.setItem(STORAGE_KEY_QUOTES, JSON.stringify(updatedQuotes));
      // Respaldar base de datos completa en Google Drive
      persistDb({ cotizaciones: updatedQuotes });
    } catch (e) {
      console.error('Error saving quotes', e);
    }
  };

  // Save monthly TTO configuration locally and push to Google Drive
  const persistConfigMensual = (updated) => {
    setConfigMensual(updated);
    try {
      saveMonthlyConfigLocal(updated);
      persistDb({ configuracionMensual: updated });
    } catch (e) {
      console.error('Error saving monthly config', e);
    }
  };

  // Pagos a proveedores: overlay de pagos realizados
  const persistPagosTTOO = (updated) => {
    setPagosTTOO(updated);
    try {
      savePagosTTOOLocal(updated);
      persistDb({ pagosTTOO: updated });
    } catch (e) {
      console.error('Error saving supplier payments', e);
    }
  };

  // Pagos a proveedores cargados a mano
  const persistPagosManuales = (updated) => {
    setPagosTTOOManuales(updated);
    try {
      savePagosManualesLocal(updated);
      persistDb({ pagosTTOOManuales: updated });
    } catch (e) {
      console.error('Error saving manual payments', e);
    }
  };

  const handleRegistrarPago = (registro) => {
    persistPagosTTOO([...(pagosTTOO || []), registro]);
  };

  // Pago consolidado de una liquidación: se guardan todos los registros repartidos de una vez
  const handleRegistrarPagosLote = (registros) => {
    if (!Array.isArray(registros) || registros.length === 0) return;
    persistPagosTTOO([...(pagosTTOO || []), ...registros]);
  };

  const handleEliminarPago = (pagoId) => {
    persistPagosTTOO((pagosTTOO || []).filter((r) => r.id !== pagoId));
  };

  const handleEliminarPagoManual = (manualId) => {
    persistPagosManuales((pagosTTOOManuales || []).filter((m) => m.id !== manualId));
  };

  const handleCargarDemoCasosUso = () => {
    const demo = construirCasosUsoDemo();
    try { localStorage.setItem('jure_demo_version', 'v4'); } catch { /* noop */ }
    guardarReprogramacionesPagos({});
    setClientes(demo.clientes);
    guardarClientes(demo.clientes);
    persistQuotes(demo.cotizaciones);
    setPlanesCobro(demo.planesCobro);
    guardarPlanes(demo.planesCobro);
    persistPagosClientes(demo.pagosClientes, demo.cotizaciones);
    persistPagosTTOO(demo.pagosTTOO);
    persistPagosManuales([]);
    showToast('Casos de uso demo cargados correctamente', 'success');
  };

  const sincronizarEstadoContableCotizaciones = (siguientePagos, listaQuotes = cotizaciones) => {
    const imputados = imputarPagosPorViaje(derivarCobrosDesdeCotizaciones(listaQuotes), siguientePagos);
    const porId = new Map(imputados.map((c) => [c.cotizacionId, c]));
    let huboCambio = false;
    const actualizadas = (listaQuotes || []).map((q) => {
      const c = porId.get(q.id);
      if (!c) return q;
      if (c.saldo <= 0.005 && c.pagado > 0.005 && q.estado !== 'Pagada') {
        huboCambio = true;
        return { ...q, estado: 'Pagada' };
      }
      if (c.saldo > 0.005 && q.estado === 'Pagada') {
        huboCambio = true;
        return { ...q, estado: 'Aceptada' };
      }
      return q;
    });
    if (huboCambio) {
      persistQuotes(actualizadas);
    }
  };

  const persistPagosClientes = (updated, quotesOverride = null) => {
    const siguiente = typeof updated === 'function' ? updated(pagosClientes || []) : updated;
    setPagosClientes(siguiente);
    sincronizarEstadoContableCotizaciones(siguiente, quotesOverride || cotizaciones);
    try {
      localStorage.setItem(STORAGE_KEY_COBROS_CLIENTES, JSON.stringify(siguiente));
      savePagosClientesLocal(siguiente);
      persistDb({ pagosClientes: siguiente });
    } catch (e) {
      console.error('Error saving client payments', e);
    }
  };

  const handleRegistrarCobroCliente = (pago) => {
    persistPagosClientes([...(pagosClientes || []), pago]);
  };

  // Un comprobante puede generar varias líneas de pago (por servicio y moneda).
  // Se guardan todas juntas para mantener el historial agrupado por operación.
  const handleRegistrarCobrosClientesLote = (pagos = []) => {
    if (!Array.isArray(pagos) || pagos.length === 0) return;
    persistPagosClientes([...(pagosClientes || []), ...pagos]);
  };

  const handleEliminarCobroCliente = (pagoId) => {
    persistPagosClientes((actuales) => actuales.filter((p) => p.id !== pagoId));
  };

  // Calculate upcoming urgent TTOO deadlines count (< 3 days)
  const urgentesCount = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let count = 0;

    cotizaciones.forEach((q) => {
      const items = normalizarServicios(q.servicios, { pax: q.pax });
      items.forEach((item) => {
        if (!item.activo || !item.vencimientoTTOO) return;
        const d = new Date(item.vencimientoTTOO);
        const diffDays = Math.ceil((d - today) / (1000 * 60 * 60 * 24));
        if (diffDays >= 0 && diffDays <= 3) {
          count++;
        }
      });
    });

    return count;
  }, [cotizaciones]);

  // Vencimientos de pago a proveedores ya vencidos (badge del menú)
  const pagosVencidosCount = useMemo(() => construirAgendaPagos({
    cotizaciones,
    configMensual,
    pagosTTOOManuales,
    pagosTTOO
  }).filter(
    (p) => p.estado !== 'Pagado' && p.fechaVencimiento && p.fechaVencimiento < hoyISO()
  ).length, [cotizaciones, configMensual, pagosTTOOManuales, pagosTTOO]);

  // Handlers
  const handleSaveQuote = (savedQuote) => {
    const { clientes: clientesActualizados, cliente: clienteResuelto } = buscarORegistrarCliente(clientes, {
      clienteId: savedQuote.clienteId,
      nombre: savedQuote.cliente,
      email: savedQuote.emailCliente,
      telefono: savedQuote.telefonoCliente,
      fechaAlta: savedQuote.fechaCotizacion
    });
    if (clientesActualizados !== clientes) {
      setClientes(clientesActualizados);
    }

    const quoteConRelaciones = {
      ...savedQuote,
      clienteId: clienteResuelto?.id || savedQuote.clienteId || '',
      codigoTicket: savedQuote.codigoTicket || generarCodigoTicket(savedQuote.id)
    };

    const existsIndex = cotizaciones.findIndex((q) => q.id === quoteConRelaciones.id);
    let updated;
    if (existsIndex >= 0) {
      updated = [...cotizaciones];
      updated[existsIndex] = quoteConRelaciones;
    } else {
      updated = [quoteConRelaciones, ...cotizaciones];
    }
    persistQuotes(updated);
    setPlanesCobro((prev) =>
      prev.map((pl) =>
        pl.ventaId === quoteConRelaciones.id
          ? {
              ...pl,
              clienteId: quoteConRelaciones.clienteId,
              codigoTicket: quoteConRelaciones.codigoTicket,
              clienteNombre: quoteConRelaciones.cliente || pl.clienteNombre,
              destino: quoteConRelaciones.destino || pl.destino
            }
          : pl
      )
    );
    setEditingQuote(quoteConRelaciones);
  };

  const handleEditQuote = (quoteToEdit) => {
    setEditingQuote(quoteToEdit);
    setActiveTab('cotizador');
  };

  const [quoteToDelete, setQuoteToDelete] = useState(null);

  const confirmarEliminarQuote = () => {
    if (!quoteToDelete) return;
    const updated = cotizaciones.filter((q) => q.id !== quoteToDelete.id);
    persistQuotes(updated);
    if (editingQuote?.id === quoteToDelete.id) {
      setEditingQuote(buildEmptyQuote());
    }
    setQuoteToDelete(null);
  };

  const handleDeleteQuote = (quoteOrId) => {
    const quote = typeof quoteOrId === 'string'
      ? cotizaciones.find((q) => q.id === quoteOrId)
      : quoteOrId;
    if (quote) setQuoteToDelete(quote);
  };

  const handleDuplicateQuote = (quoteToDup) => {
    const duplicated = {
      ...quoteToDup,
      id: `COT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      cliente: `${quoteToDup.cliente} (Copia)`,
      fechaCotizacion: new Date().toISOString().split('T')[0],
      estado: 'Borrador'
    };
    persistQuotes([duplicated, ...cotizaciones]);
    setEditingQuote(duplicated);
    setActiveTab('cotizador');
  };

  const handleOpenClientDrive = (clientName) => {
    setSelectedClientForDrive(clientName);
    setActiveTab('drive');
  };

  const handleNewQuote = () => {
    setEditingQuote(buildEmptyQuote());
    setActiveTab('cotizador');
  };

  return (
    <div className="app-container">
      {/* Sidebar */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isCollapsed={isSidebarCollapsed}
        setIsCollapsed={setIsSidebarCollapsed}
        urgentesCount={urgentesCount}
        driveConfig={driveConfig}
        pagosVencidosCount={pagosVencidosCount}
      />

      {/* Main Content Area */}
      <div className={`main-content ${isSidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
        <Header
          activeTab={activeTab}
          onNewQuote={handleNewQuote}
          urgentesCount={urgentesCount}
          onSyncDrive={() => performDriveSync(false)}
          isSyncingDrive={isSyncingDrive}
          theme={theme}
          onToggleTheme={() => {
            themeTouchedRef.current = true;
            setTheme((t) => (t === 'light' ? 'dark' : 'light'));
          }}
        />

        {/* Notificación de cambios detectados en Google Drive */}
        {remoteChangeAlert && (
          <div className="jf-alert jf-alert--success" role="status">
            <div className="jf-alert-content">
              <span className="badge badge-success">Actualización en vivo</span>
              <span>{remoteChangeAlert}</span>
            </div>
            <button
              onClick={() => setRemoteChangeAlert(null)}
              className="modal-close-btn"
              title="Cerrar"
              aria-label="Cerrar aviso"
            >
              ✕
            </button>
          </div>
        )}

        {/* Aviso de estado de conexión con Google Drive */}
        {((driveConfig?.lastSyncOk === false && driveConfig?.lastSyncMessage) || syncError) && (
          <div className="jf-alert jf-alert--warning" role="alert">
            <div className="jf-alert-content">
              <span>⚠️</span>
              <span>{syncError || driveConfig.lastSyncMessage}</span>
            </div>
            <button
              onClick={() => performDriveSync(false)}
              disabled={isSyncingDrive}
              className="btn btn-secondary btn-sm"
            >
              {isSyncingDrive ? 'Reintentando…' : 'Reintentar'}
            </button>
          </div>
        )}

        {toast && (
          <div className={`jf-toast ${toast.type === 'success' ? 'jf-toast--success' : toast.type === 'error' ? 'jf-toast--error' : ''}`} role="status">
            {toast.message}
          </div>
        )}

        <main className="page-body">
          {/* El cotizador se mantiene montado para no perder lo cargado al navegar por otros menús.
              La key fuerza el remount cuando se cambia de cotización (editar otra desde el Historial). */}
          <div style={{ display: activeTab === 'cotizador' ? 'block' : 'none' }}>
            <CotizadorView
              key={editingQuote?.id || 'nueva'}
              initialQuote={editingQuote}
              onSaveQuote={handleSaveQuote}
              operadoresList={operadores}
              configMensual={configMensual}
            />
          </div>

          {activeTab === 'historial' && (
            <HistorialView
              cotizaciones={cotizaciones}
              onEditQuote={handleEditQuote}
              onDeleteQuote={handleDeleteQuote}
              onDuplicateQuote={handleDuplicateQuote}
              onOpenClientDrive={handleOpenClientDrive}
              onAbrirFicha={abrirFicha}
            />
          )}

          {activeTab === 'drive' && (
            <DriveView
              selectedClientName={selectedClientForDrive}
              driveConfig={driveConfig}
              onOpenConfig={() => setActiveTab('configDrive')}
              cotizaciones={cotizaciones}
              onAbrirFicha={abrirFicha}
            />
          )}

          {activeTab === 'operadores' && (
            <OperadoresView
              cotizaciones={cotizaciones}
              operadoresList={operadores}
              onAgregarOperador={handleAgregarOperador}
            />
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              cotizaciones={cotizaciones}
              onNavigateToCotizador={handleNewQuote}
              onNavigateToDrive={() => setActiveTab('drive')}
              onAbrirFicha={abrirFicha}
            />
          )}

          {activeTab === 'pagosTTOO' && (
            <CalendarioPagosView
              cotizaciones={cotizaciones}
              configMensual={configMensual}
              pagosTTOO={pagosTTOO}
              pagosTTOOManuales={pagosTTOOManuales}
              pagosClientes={pagosClientes}
              planesCobro={planesCobro}
              onRegistrarPago={handleRegistrarPago}
              onRegistrarPagosLote={handleRegistrarPagosLote}
              onEliminarPago={handleEliminarPago}
              onEliminarPagoManual={handleEliminarPagoManual}
              onAbrirFicha={abrirFicha}
            />
          )}

          {activeTab === 'cobros' && (
            <CalendarioCobrosView
              cotizaciones={cotizaciones}
              onIrACotizador={handleNewQuote}
              pagosClientes={pagosClientes}
              planesCobro={planesCobro}
              onGuardarPlanes={setPlanesCobro}
              onRegistrarCobroCliente={handleRegistrarCobroCliente}
              onRegistrarCobrosClientesLote={handleRegistrarCobrosClientesLote}
              onEliminarCobroCliente={handleEliminarCobroCliente}
              onAbrirFicha={abrirFicha}
            />
          )}

          {activeTab === 'planCobros' && (
            <PlanCobrosView
              cotizaciones={cotizaciones}
              pagosClientes={pagosClientes}
              planesCobro={planesCobro}
              onGuardarPlanes={setPlanesCobro}
            />
          )}

          {activeTab === 'configMensual' && (
            <ConfiguracionMensualView
              configMensual={configMensual}
              onSaveConfig={persistConfigMensual}
              operadoresList={operadores}
              cotizaciones={cotizaciones}
            />
          )}

          {activeTab === 'configDrive' && (
            <div style={{ maxWidth: '960px', margin: '0 auto', padding: '10px 0' }}>
              <DriveConfigModal onClose={() => setActiveTab('drive')} />
            </div>
          )}

          {activeTab === 'clientes' && (
            <ClientesView
              clientes={clientes}
              onPersistClientes={setClientes}
              cotizaciones={cotizaciones}
              pagosClientes={pagosClientes}
              planesCobro={planesCobro}
              onAbrirFicha={abrirFicha}
            />
          )}

          {activeTab === 'ccClientes' && (
            <CuentaCorrienteClientesView
              clientes={clientes}
              cotizaciones={cotizaciones}
              pagosClientes={pagosClientes}
              planesCobro={planesCobro}
              configMensual={configMensual}
              pagosTTOO={pagosTTOO}
              pagosTTOOManuales={pagosTTOOManuales}
            />
          )}

          {activeTab === 'ccProveedores' && (
            <CuentaCorrienteProveedoresView
              operadores={operadores}
              cotizaciones={cotizaciones}
              configMensual={configMensual}
              pagosTTOO={pagosTTOO}
              pagosTTOOManuales={pagosTTOOManuales}
            />
          )}

          {activeTab === 'alertas' && (
            <AlertasView
              cotizaciones={cotizaciones}
              configMensual={configMensual}
              pagosTTOO={pagosTTOO}
              pagosTTOOManuales={pagosTTOOManuales}
              pagosClientes={pagosClientes}
            />
          )}

          {activeTab === 'reportes' && (
            <ReportesView
              cotizaciones={cotizaciones}
              clientes={clientes}
              operadores={operadores}
              pagosClientes={pagosClientes}
              pagosTTOO={pagosTTOO}
              pagosTTOOManuales={pagosTTOOManuales}
              configMensual={configMensual}
            />
          )}

          {activeTab === 'configGeneral' && (
            <ConfiguracionGeneralView onRestaurarDemo={handleCargarDemoCasosUso} />
          )}

          {activeTab === 'auditoria' && (
            <AuditoriaView />
          )}
        </main>
      </div>

      <ConfirmDialog
        open={Boolean(quoteToDelete)}
        title="Eliminar cotización"
        message={`¿Eliminar la cotización de ${quoteToDelete?.cliente || 'este cliente'}?`}
        warning="La cotización se borrará de la caché local y de Google Drive. Los pagos ya registrados no se eliminan."
        confirmLabel="Eliminar cotización"
        onConfirm={confirmarEliminarQuote}
        onCancel={() => setQuoteToDelete(null)}
      />

      {/* Ficha del Viaje: se monta arriba de la vista activa para poder volver
          al módulo de origen al cerrarla. */}
      {fichaViaje && quoteFicha && (
        <FichaViaje
          key={`${fichaViaje.id}::${fichaViaje.tab}`}
          quote={quoteFicha}
          tabInicial={fichaViaje.tab}
          onClose={() => setFichaViaje(null)}
          cotizaciones={cotizaciones}
          configMensual={configMensual}
          pagosTTOO={pagosTTOO}
          pagosClientes={pagosClientes}
          onRegistrarCobrosClientesLote={handleRegistrarCobrosClientesLote}
          onRegistrarPagosLote={handleRegistrarPagosLote}
          onGuardarCotizacion={handleSaveQuote}
          onEditarCotizacion={(q) => {
            setFichaViaje(null);
            handleEditQuote(q);
          }}
        />
      )}
    </div>
  );
}
