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
import CajasView from './components/Cajas/CajasView';
import ClientesView from './components/Clientes/ClientesView';
import AlertasView from './components/Alertas/AlertasView';
import ReportesView from './components/Reportes/ReportesView';
import ConfirmDialog from './components/Common/ConfirmDialog';
import FichaViaje from './components/FichaViaje/FichaViaje';
import { STORAGE_KEY_QUOTES, STORAGE_KEY_OPERADORES, STORAGE_KEY_COBROS_CLIENTES, STORAGE_KEY_CLIENTES, STORAGE_KEY_PLANES_COBRO, STORAGE_KEY_CAJAS, STORAGE_KEY_MOVIMIENTOS_CAJA, STORAGE_KEY_CONCILIACIONES, STORAGE_KEY_AUDITORIA, STORAGE_KEY_THEME } from './config/storage';
import { cargarClientes, guardarClientes, clientesDesdeCotizaciones, buscarORegistrarCliente } from './services/clientesService';
import { listarClientesDB } from './services/clientesSupabaseService';
import {
  listarProveedoresDB,
  crearProveedorDB,
  actualizarProveedorDB,
  eliminarProveedorDB,
  listarReglasMensualesDB,
  guardarReglasMesProveedorDB,
  listarTiposServicioDB
} from './services/proveedoresSupabaseService';
import {
  listarCategoriasCajaDB,
  listarMediosPagoDB
} from './services/configSupabaseService';
import { guardarTiposServicio } from './services/tiposServicioService';
import { guardarMedios } from './services/mediosService';
import { guardarCategoriasCaja as guardarCatsCajaLocal, guardarConciliaciones } from './services/cajaService';
import { guardarConfigGeneral } from './services/configGeneralService';
import {
  obtenerConfigGeneralDB,
  listarConciliacionesDB
} from './services/sistemaSupabaseService';
import {
  listarViajesYPlanesDB,
  guardarViajeDB,
  eliminarViajeDB,
  guardarPlanCobroDB
} from './services/viajesSupabaseService';
import {
  listarTesoreriaDB,
  registrarCobroClienteDB,
  eliminarCobroClienteDB,
  registrarPagoTTOODB,
  eliminarPagoTTOODB,
  registrarMovimientoCajaDB
} from './services/tesoreriaSupabaseService';
import { isSupabaseConfigured } from './lib/supabaseClient';
import { generarCodigoTicket, guardarPlanes } from './services/planCobroService';
import {
  cargarCajas,
  guardarCajas,
  cargarMovimientosCaja,
  guardarMovimientosCaja
} from './services/cajaService';
import { derivarCobrosDesdeCotizaciones, imputarPagosPorViaje } from './services/cobroService';

import { INITIAL_OPERADORES, INITIAL_CONFIGURACION_MENSUAL } from './data/initialData';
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
import { construirAgendaPagos, hoyISO } from './services/calendarioService';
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
  // Paso 1: el sistema inicia en Salud y Alertas (Centro de Control financiero)
  const [activeTab, setActiveTab] = useState('alertas');
  const [tesoreriaSubTab, setTesoreriaSubTab] = useState('dashboard');
  const [planVentaSel, setPlanVentaSel] = useState('');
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

  // Limpieza única de datos de demostración previos para operar limpio contra Supabase
  // (conserva Proveedores TTOO y Configuración Mensual).
  const limpiarDemoPrevio = useMemo(() => {
    try {
      if (localStorage.getItem('jure_clean_supabase_v1') !== '1') {
        [
          STORAGE_KEY_QUOTES,
          STORAGE_KEY_CLIENTES,
          STORAGE_KEY_COBROS_CLIENTES,
          STORAGE_KEY_PLANES_COBRO,
          STORAGE_KEY_CAJAS,
          STORAGE_KEY_MOVIMIENTOS_CAJA,
          STORAGE_KEY_CONCILIACIONES,
          STORAGE_KEY_AUDITORIA,
          'jure_casos_reales_v1',
          'jure_pagos_ttoo',
          'jure_pagos_ttoo_manuales'
        ].forEach((k) => localStorage.removeItem(k));
        localStorage.setItem('jure_clean_supabase_v1', '1');
        return true;
      }
    } catch {
      /* noop */
    }
    return false;
  }, []);

  // Quotes state with persistence (vacío hasta conectar tabla viajes)
  const [cotizaciones, setCotizaciones] = useState(() => {
    if (isSupabaseConfigured || limpiarDemoPrevio) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEY_QUOTES);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.error('Error loading quotes from localStorage', e);
    }
    return [];
  });

  // Current quote loaded in the calculator (empieza en blanco)
  const [editingQuote, setEditingQuote] = useState(null);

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
    if (isSupabaseConfigured || limpiarDemoPrevio) return [];
    const stored = getStoredPagosTTOO();
    return Array.isArray(stored) ? stored : [];
  });
  const [pagosTTOOManuales, setPagosTTOOManuales] = useState(() =>
    isSupabaseConfigured || limpiarDemoPrevio ? [] : getStoredPagosManuales()
  );

  // Cobros del cliente (pagos parciales, solo por cliente)
  const [pagosClientes, setPagosClientes] = useState(() => {
    if (isSupabaseConfigured || limpiarDemoPrevio) return [];
    const stored = getStoredPagosClientes();
    if (Array.isArray(stored) && stored.length > 0) return stored;
    try {
      const saved = localStorage.getItem(STORAGE_KEY_COBROS_CLIENTES);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) { console.error('Error loading client payments', e); }
    return [];
  });

  // Configuración Mensual de TTOs (reglas de bloques de emisión → fecha de pago)
  const [configMensual, setConfigMensual] = useState(() => {
    const stored = getStoredMonthlyConfig();
    if (Array.isArray(stored)) return stored;
    return INITIAL_CONFIGURACION_MENSUAL;
  });

  // Directorio de proveedores (TTOO): se conserva con los proveedores configurados.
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

  // Clientes: ficha formal (si Supabase está configurado, se cargan desde la base).
  const [clientes, setClientes] = useState(() => (isSupabaseConfigured || limpiarDemoPrevio ? [] : cargarClientes()));

  // Planes de cobro con cuotas variables por venta.
  const [planesCobro, setPlanesCobro] = useState(() => {
    if (isSupabaseConfigured || limpiarDemoPrevio) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PLANES_COBRO);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.error('Error loading planes cobro', e);
    }
    return [];
  });

  // Cajas de la empresa (Inicio de caja) y movimientos manuales / gastos personales
  const [cajas, setCajas] = useState(() => (isSupabaseConfigured ? [] : cargarCajas()));
  const [movimientosCaja, setMovimientosCaja] = useState(() =>
    isSupabaseConfigured || limpiarDemoPrevio ? [] : cargarMovimientosCaja()
  );

  const persistirCajas = (nuevas) => {
    setCajas(nuevas);
    guardarCajas(nuevas);
  };

  const persistirMovimientosCaja = (nuevos) => {
    const actuales = Array.isArray(movimientosCaja) ? movimientosCaja : [];
    const idsActuales = new Set(actuales.map((m) => m.id));
    const agregados = (Array.isArray(nuevos) ? nuevos : []).filter((m) => m?.id && !idsActuales.has(m.id));
    setMovimientosCaja(nuevos);
    guardarMovimientosCaja(nuevos);
    if (isSupabaseConfigured && agregados.length > 0) {
      agregados.forEach((mov) => {
        registrarMovimientoCajaDB(mov, cajas)
          .then((saved) => {
            if (saved?.id && saved.id !== mov.id) {
              setMovimientosCaja((prev) => {
                const updated = prev.map((m) => (m.id === mov.id ? saved : m));
                guardarMovimientosCaja(updated);
                return updated;
              });
            }
          })
          .catch((err) => console.error('Error guardando movimiento en Supabase:', err));
      });
    }
  };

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
    // Cuando Supabase está activo, es la fuente única de verdad (no sobrescribir con JSON viejo de Drive).
    if (isSupabaseConfigured) {
      if (isSilent || syncInFlightRef.current) return;
      syncInFlightRef.current = true;
      setIsSyncingDrive(true);
      try {
        const [dbClientes, dbViajes, dbTes] = await Promise.all([
          listarClientesDB(),
          listarViajesYPlanesDB(),
          listarTesoreriaDB()
        ]);
        if (Array.isArray(dbClientes)) setClientes(dbClientes);
        if (dbViajes) {
          setCotizaciones(dbViajes.viajes || []);
          setPlanesCobro(dbViajes.planes || []);
        }
        if (dbTes) {
          if (Array.isArray(dbTes.cajas) && dbTes.cajas.length > 0) setCajas(dbTes.cajas);
          setPagosClientes(dbTes.pagosClientes || []);
          setPagosTTOO(dbTes.pagosTTOO || []);
          setMovimientosCaja(dbTes.movimientosCaja || []);
        }
        setSyncError('');
        showToast('Sincronizado con Supabase', 'success');
      } catch (err) {
        console.warn('Sync Supabase error:', err);
        setSyncError(err?.message || 'No se pudo sincronizar con Supabase.');
      } finally {
        syncInFlightRef.current = false;
        setIsSyncingDrive(false);
      }
      return;
    }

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
    if (isSupabaseConfigured) return;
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

  // Cargar clientes, proveedores TTOO y reglas mensuales reales desde Supabase al iniciar.
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let activo = true;
    listarClientesDB()
      .then((dbClientes) => {
        if (!activo || !Array.isArray(dbClientes)) return;
        setClientes(dbClientes);
        guardarClientes(dbClientes);
      })
      .catch((err) => {
        console.error('Error cargando clientes desde Supabase:', err);
      });

    listarProveedoresDB()
      .then((dbProvs) => {
        if (!activo || !Array.isArray(dbProvs) || dbProvs.length === 0) return;
        setOperadores(dbProvs);
        try { localStorage.setItem(STORAGE_KEY_OPERADORES, JSON.stringify(dbProvs)); } catch { /* noop */ }
      })
      .catch((err) => {
        console.warn('Proveedores TTOO aún no migrados o error al leer:', err?.message || err);
      });

    listarReglasMensualesDB()
      .then((dbReglas) => {
        if (!activo || !Array.isArray(dbReglas) || dbReglas.length === 0) return;
        setConfigMensual(dbReglas);
        saveMonthlyConfigLocal(dbReglas);
      })
      .catch((err) => {
        console.warn('Reglas mensuales TTOO aún no migradas o error al leer:', err?.message || err);
      });

    listarTiposServicioDB()
      .then((dbTipos) => {
        if (!activo || !Array.isArray(dbTipos) || dbTipos.length === 0) return;
        guardarTiposServicio(dbTipos);
      })
      .catch(() => { /* noop */ });

    listarCategoriasCajaDB()
      .then((dbCats) => {
        if (!activo || !Array.isArray(dbCats) || dbCats.length === 0) return;
        guardarCatsCajaLocal(dbCats);
      })
      .catch(() => { /* noop */ });

    listarMediosPagoDB()
      .then((dbMedios) => {
        if (!activo || !Array.isArray(dbMedios) || dbMedios.length === 0) return;
        guardarMedios(dbMedios);
      })
      .catch(() => { /* noop */ });

    obtenerConfigGeneralDB()
      .then((dbCfg) => {
        if (!activo || !dbCfg) return;
        guardarConfigGeneral(dbCfg, { syncDb: false });
      })
      .catch(() => { /* noop */ });

    listarConciliacionesDB()
      .then((dbConcs) => {
        if (!activo || !Array.isArray(dbConcs)) return;
        guardarConciliaciones(dbConcs);
      })
      .catch(() => { /* noop */ });

    listarViajesYPlanesDB()
      .then((res) => {
        if (!activo || !res) return;
        setCotizaciones(res.viajes || []);
        setPlanesCobro(res.planes || []);
      })
      .catch((err) => {
        console.warn('Error cargando viajes y planes desde Supabase:', err?.message || err);
      });

    listarTesoreriaDB()
      .then((res) => {
        if (!activo || !res) return;
        if (Array.isArray(res.cajas) && res.cajas.length > 0) {
          setCajas(res.cajas);
          guardarCajas(res.cajas);
        }
        setPagosClientes(res.pagosClientes || []);
        setPagosTTOO(res.pagosTTOO || []);
        setMovimientosCaja(res.movimientosCaja || []);
        guardarMovimientosCaja(res.movimientosCaja || []);
      })
      .catch((err) => {
        console.warn('Error cargando tesorería desde Supabase:', err?.message || err);
      });
    return () => {
      activo = false;
    };
  }, []);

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
    if (isSupabaseConfigured) return;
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

  const handleAgregarOperador = async (nuevo) => {
    if (!nuevo) return;
    let resuelto = nuevo;
    if (isSupabaseConfigured) {
      try {
        resuelto = await crearProveedorDB(nuevo);
      } catch (err) {
        console.error('Error guardando proveedor en Supabase:', err);
      }
    }
    setOperadores((prev) =>
      prev.some((op) => op.id === resuelto.id) ? prev : [...prev, resuelto]
    );
  };

  const handleActualizarOperador = async (actualizado) => {
    if (!actualizado) return;
    let resuelto = actualizado;
    if (isSupabaseConfigured && actualizado.dbId) {
      try {
        resuelto = await actualizarProveedorDB(actualizado.dbId, actualizado);
      } catch (err) {
        console.error('Error actualizando proveedor en Supabase:', err);
      }
    }
    setOperadores((prev) =>
      prev.map((op) => (op.id === actualizado.id || (actualizado.dbId && op.dbId === actualizado.dbId) ? { ...op, ...resuelto } : op))
    );
  };

  const handleEliminarOperador = async (op) => {
    if (!op) return;
    if (isSupabaseConfigured && op.dbId) {
      try {
        await eliminarProveedorDB(op.dbId);
      } catch (err) {
        console.error('Error eliminando proveedor en Supabase:', err);
        return;
      }
    }
    setOperadores((prev) => prev.filter((item) => item.id !== op.id));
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

  // Save monthly TTO configuration locally, in Supabase (Aero BSP) and push to Google Drive
  const persistConfigMensual = (updated) => {
    setConfigMensual(updated);
    try {
      saveMonthlyConfigLocal(updated);
      persistDb({ configuracionMensual: updated });
      if (isSupabaseConfigured && Array.isArray(updated)) {
        updated.forEach((entry) => {
          if (!entry?.mes || !entry?.proveedorId) return;
          const prov = (operadores || []).find(
            (op) =>
              String(op.codigo || op.id || '').toLowerCase() ===
              String(entry.proveedorId || '').toLowerCase()
          );
          if (prov?.dbId) {
            guardarReglasMesProveedorDB({
              proveedorDbId: prov.dbId,
              mes: entry.mes,
              bloques: entry.bloques || []
            }).catch((err) => {
              console.warn('Error guardando regla mensual en Supabase:', err?.message || err);
            });
          }
        });
      }
    } catch (e) {
      console.error('Error saving monthly config', e);
    }
  };

  // Pagos a proveedores: overlay de pagos realizados
  const persistPagosTTOO = (updated) => {
    setPagosTTOO((prev) => {
      const siguiente = typeof updated === 'function' ? updated(prev || []) : updated;
      try {
        savePagosTTOOLocal(siguiente);
        persistDb({ pagosTTOO: siguiente });
      } catch (e) {
        console.error('Error saving supplier payments', e);
      }
      return siguiente;
    });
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

  const handleRegistrarPago = async (registro) => {
    const tempId = registro.id;
    persistPagosTTOO([...(pagosTTOO || []), registro]);
    if (isSupabaseConfigured) {
      try {
        const saved = await registrarPagoTTOODB(registro, cajas, operadores);
        if (saved?.id && saved.id !== tempId) {
          persistPagosTTOO((prev) => prev.map((r) => (r.id === tempId ? saved : r)));
        }
      } catch (err) {
        console.error('Error guardando pago TTOO en Supabase:', err);
      }
    }
  };

  // Pago consolidado de una liquidación: se guardan todos los registros repartidos de una vez
  const handleRegistrarPagosLote = async (registros) => {
    if (!Array.isArray(registros) || registros.length === 0) return;
    persistPagosTTOO([...(pagosTTOO || []), ...registros]);
    if (isSupabaseConfigured) {
      for (const reg of registros) {
        try {
          const saved = await registrarPagoTTOODB(reg, cajas, operadores);
          if (saved?.id && saved.id !== reg.id) {
            persistPagosTTOO((prev) => prev.map((r) => (r.id === reg.id ? saved : r)));
          }
        } catch (err) {
          console.error('Error guardando pago TTOO en lote en Supabase:', err);
        }
      }
    }
  };

  const handleEliminarPago = async (pagoId) => {
    persistPagosTTOO((pagosTTOO || []).filter((r) => r.id !== pagoId));
    if (isSupabaseConfigured) {
      try {
        await eliminarPagoTTOODB(pagoId);
      } catch (err) {
        console.error('Error eliminando pago TTOO en Supabase:', err);
      }
    }
  };

  const handleEliminarPagoManual = (manualId) => {
    persistPagosManuales((pagosTTOOManuales || []).filter((m) => m.id !== manualId));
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

  const handleRegistrarCobroCliente = async (pago) => {
    const tempId = pago.id;
    persistPagosClientes([...(pagosClientes || []), pago]);
    if (isSupabaseConfigured) {
      try {
        const saved = await registrarCobroClienteDB(pago, cajas);
        if (saved?.id && saved.id !== tempId) {
          persistPagosClientes((actuales) => actuales.map((p) => (p.id === tempId ? saved : p)));
        }
      } catch (err) {
        console.error('Error guardando cobro cliente en Supabase:', err);
      }
    }
  };

  // Un comprobante puede generar varias líneas de pago (por servicio y moneda).
  // Se guardan todas juntas para mantener el historial agrupado por operación.
  const handleRegistrarCobrosClientesLote = async (pagos = []) => {
    if (!Array.isArray(pagos) || pagos.length === 0) return;
    persistPagosClientes([...(pagosClientes || []), ...pagos]);
    if (isSupabaseConfigured) {
      for (const pago of pagos) {
        try {
          const saved = await registrarCobroClienteDB(pago, cajas);
          if (saved?.id && saved.id !== pago.id) {
            persistPagosClientes((actuales) => actuales.map((p) => (p.id === pago.id ? saved : p)));
          }
        } catch (err) {
          console.error('Error guardando cobro cliente en lote en Supabase:', err);
        }
      }
    }
  };

  const handleEliminarCobroCliente = async (pagoId) => {
    persistPagosClientes((actuales) => actuales.filter((p) => p.id !== pagoId));
    if (isSupabaseConfigured) {
      try {
        await eliminarCobroClienteDB(pagoId);
      } catch (err) {
        console.error('Error eliminando cobro cliente en Supabase:', err);
      }
    }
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
  const handleGuardarPlanes = async (actualizado) => {
    const siguiente = typeof actualizado === 'function' ? actualizado(planesCobro) : actualizado;
    setPlanesCobro(siguiente);
    if (isSupabaseConfigured && Array.isArray(siguiente)) {
      for (const pl of siguiente) {
        if (pl?.ventaId) {
          guardarPlanCobroDB(pl).catch((err) => {
            console.warn('Error guardando plan de cobro en Supabase:', err?.message || err);
          });
        }
      }
    }
  };

  const handleSaveQuote = async (savedQuote) => {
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

    const idPrevio = savedQuote.id;
    let quoteConRelaciones = {
      ...savedQuote,
      clienteId: clienteResuelto?.id || savedQuote.clienteId || '',
      codigoTicket: savedQuote.codigoTicket || generarCodigoTicket(savedQuote.id)
    };

    if (isSupabaseConfigured) {
      try {
        quoteConRelaciones = await guardarViajeDB(quoteConRelaciones, operadores);
      } catch (err) {
        console.error('Error guardando viaje en Supabase:', err);
      }
    }

    const existsIndex = cotizaciones.findIndex((q) => q.id === idPrevio || q.id === quoteConRelaciones.id);
    let updated;
    if (existsIndex >= 0) {
      updated = [...cotizaciones];
      updated[existsIndex] = quoteConRelaciones;
    } else {
      updated = [quoteConRelaciones, ...cotizaciones];
    }
    persistQuotes(updated);

    const planesActualizados = (planesCobro || []).map((pl) =>
      pl.ventaId === idPrevio || pl.ventaId === quoteConRelaciones.id
        ? {
            ...pl,
            ventaId: quoteConRelaciones.id,
            clienteId: quoteConRelaciones.clienteId,
            codigoTicket: quoteConRelaciones.codigoTicket,
            clienteNombre: quoteConRelaciones.cliente || pl.clienteNombre,
            destino: quoteConRelaciones.destino || pl.destino
          }
        : pl
    );
    setPlanesCobro(planesActualizados);
    if (isSupabaseConfigured) {
      const planDelViaje = planesActualizados.find((pl) => pl.ventaId === quoteConRelaciones.id);
      if (planDelViaje) {
        guardarPlanCobroDB(planDelViaje).catch((err) => {
          console.warn('Error sincronizando plan del viaje en Supabase:', err?.message || err);
        });
      }
    }
    setEditingQuote(quoteConRelaciones);
  };

  const handleEditQuote = (quoteToEdit) => {
    setEditingQuote(quoteToEdit);
    setActiveTab('cotizador');
  };

  const [quoteToDelete, setQuoteToDelete] = useState(null);

  const confirmarEliminarQuote = async () => {
    if (!quoteToDelete) return;
    if (isSupabaseConfigured) {
      try {
        await eliminarViajeDB(quoteToDelete.id);
      } catch (err) {
        console.error('Error eliminando viaje en Supabase:', err);
      }
    }
    const updated = cotizaciones.filter((q) => q.id !== quoteToDelete.id);
    persistQuotes(updated);
    if (editingQuote?.id === quoteToDelete.id) {
      setEditingQuote(null);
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

  const handleIniciarViajeConCliente = (cliente) => {
    if (!cliente) return;
    setEditingQuote({
      ...buildEmptyQuote(),
      clienteId: cliente.id,
      cliente: cliente.nombre || `${cliente.nombrePila || ''} ${cliente.apellido || ''}`.trim(),
      dniCliente: cliente.documento || '',
      emailCliente: cliente.email || '',
      telefonoCliente: cliente.telefono || ''
    });
    setActiveTab('cotizador');
  };

  return (
    <div className="app-container">
      {/* Sidebar */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        tesoreriaSubTab={tesoreriaSubTab}
        onSelectTesoreriaSubTab={setTesoreriaSubTab}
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
              clientes={clientes}
              cotizaciones={cotizaciones}
              pagosTTOO={pagosTTOO}
              planesCobro={planesCobro}
              pagosClientes={pagosClientes}
              cajas={cajas}
              onGuardarPlanes={handleGuardarPlanes}
              onRegistrarCobroCliente={handleRegistrarCobroCliente}
              onIrAClientes={() => setActiveTab('clientes')}
              onAddOperador={(nombreNuevo) => {
                const nombre = String(nombreNuevo || '').trim();
                if (!nombre) return;
                const id = nombre.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                handleAgregarOperador({
                  id,
                  nombre,
                  categoria: 'Multiservicio',
                  prestaciones: ['Hotel', 'Traslados', 'Asistencia'],
                  descripcion: 'Proveedor agregado desde Carga de Viajes',
                  tiempoEsperaPromedio: '7 días antes del viaje',
                  diasAntesViaje: 7
                });
              }}
              onUpdateOperador={(nombreProv, diasAntesViaje) => {
                setOperadores((prev) =>
                  prev.map((op) =>
                    (op.nombre || '').toLowerCase() === String(nombreProv || '').toLowerCase()
                      ? { ...op, diasAntesViaje }
                      : op
                  )
                );
              }}
              onSelectQuote={(q) => setEditingQuote(q)}
              onDeleteQuote={handleDeleteQuote}
              onAbrirFicha={abrirFicha}
              onIrAPlanCobros={(ventaId) => {
                setPlanVentaSel(ventaId || '');
                setActiveTab('planCobros');
              }}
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
              onActualizarOperador={handleActualizarOperador}
              onEliminarOperador={handleEliminarOperador}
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
              cajas={cajas}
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
              pagosTTOO={pagosTTOO}
              planesCobro={planesCobro}
              cajas={cajas}
              onGuardarPlanes={handleGuardarPlanes}
              onRegistrarCobroCliente={handleRegistrarCobroCliente}
              onRegistrarCobrosClientesLote={handleRegistrarCobrosClientesLote}
              onEliminarCobroCliente={handleEliminarCobroCliente}
              onAbrirFicha={abrirFicha}
            />
          )}

          {activeTab === 'planCobros' && (
            <PlanCobrosView
              key={planVentaSel || 'default'}
              cotizaciones={cotizaciones}
              pagosClientes={pagosClientes}
              planesCobro={planesCobro}
              cajas={cajas}
              onGuardarPlanes={handleGuardarPlanes}
              initialVentaId={planVentaSel}
              onActualizarPrecioVenta={(ventaId, nuevoPrecio) => {
                const actualizadas = cotizaciones.map((q) =>
                  q.id === ventaId ? { ...q, precioVentaTotalManual: nuevoPrecio, totalVenta: nuevoPrecio } : q
                );
                persistQuotes(actualizadas);
              }}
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
              pagosTTOO={pagosTTOO}
              cajas={cajas}
              onRegistrarCobroCliente={handleRegistrarCobroCliente}
              onAbrirFicha={abrirFicha}
              onIniciarViaje={handleIniciarViajeConCliente}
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
              onAbrirFicha={abrirFicha}
              activeSubTab={tesoreriaSubTab}
              onChangeSubTab={setTesoreriaSubTab}
            />
          )}

          {activeTab === 'cajas' && (
            <CajasView
              cajas={cajas}
              onGuardarCajas={persistirCajas}
              movimientosCaja={movimientosCaja}
              onGuardarMovimientosCaja={persistirMovimientosCaja}
              cotizaciones={cotizaciones}
              pagosClientes={pagosClientes}
              planesCobro={planesCobro}
              configMensual={configMensual}
              pagosTTOO={pagosTTOO}
              pagosTTOOManuales={pagosTTOOManuales}
              onAbrirFicha={abrirFicha}
              activeSubTab={tesoreriaSubTab}
              onChangeSubTab={setTesoreriaSubTab}
            />
          )}

          {activeTab === 'ccProveedores' && (
            <CuentaCorrienteProveedoresView
              operadores={operadores}
              cotizaciones={cotizaciones}
              configMensual={configMensual}
              pagosTTOO={pagosTTOO}
              pagosTTOOManuales={pagosTTOOManuales}
              onAbrirFicha={abrirFicha}
              activeSubTab={tesoreriaSubTab}
              onChangeSubTab={setTesoreriaSubTab}
            />
          )}

          {activeTab === 'alertas' && (
            <AlertasView
              cotizaciones={cotizaciones}
              configMensual={configMensual}
              pagosTTOO={pagosTTOO}
              pagosTTOOManuales={pagosTTOOManuales}
              pagosClientes={pagosClientes}
              planesCobro={planesCobro}
              cajas={cajas}
              movimientosCaja={movimientosCaja}
              onAbrirFicha={abrirFicha}
              onIrACalendarioCobros={() => setActiveTab('cobros')}
              onIrACalendarioPagos={() => setActiveTab('pagosTTOO')}
              onIrACajas={() => {
                setActiveTab('cajas');
                setTesoreriaSubTab('dashboard');
              }}
            />
          )}

          {activeTab === 'reportes' && (
            <ReportesView
              cotizaciones={cotizaciones}
              clientes={clientes}
              operadores={operadores}
              pagosClientes={pagosClientes}
              planesCobro={planesCobro}
              pagosTTOO={pagosTTOO}
              pagosTTOOManuales={pagosTTOOManuales}
              configMensual={configMensual}
              movimientosCaja={movimientosCaja}
              cajas={cajas}
              onAbrirFicha={abrirFicha}
            />
          )}

          {activeTab === 'configGeneral' && (
            <ConfiguracionGeneralView />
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
          planesCobro={planesCobro}
          cajas={cajas}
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
