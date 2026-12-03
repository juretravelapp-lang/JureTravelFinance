// CotizadorSabanas.jsx - Cotizador por sabanas de proveedores.
//
// El flujo del dueño es: cargar la sabana de cada TTOO (Aero solo vuelo), ver
// todos los precios juntos al momento de elegir, armar el set a mano mezclando
// proveedores, poner el precio final al cliente (fijo o %) y guardar.
//
// Produce EXACTAMENTE el modelo canónico (`servicios.items[].ofertas[]`,
// `ofertaCompraId`, `precioVentaTotalManual`) para que la Ficha del Viaje, los
// pagos a proveedores y los cobros sigan funcionando sin cambios.
import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  ArrowRight,
  ArrowLeft,
  Save,
  Printer,
  Users,
  Building2,
  CheckCircle2,
  AlertTriangle,
  Plane,
  Hotel,
  Car,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet
} from 'lucide-react';
import './sabanas.css';
import QuotePreviewModal from '../QuotePreviewModal';
import ClientQuotePreviewModal from '../ClientQuotePreviewModal';
import {
  TIPOS_SERVICIO,
  SECCION_LABEL,
  redondear,
  proveedorIdDe,
  nombreProveedorDe
} from '../../../services/serviciosService';
import { hoyISO, formatFechaLarga } from '../../../services/calendarioService';
import { getBloqueBSP } from '../../../services/ttoService';

const PASOS = [
  { id: 'cliente', label: '1. Datos del cliente' },
  { id: 'sabanas', label: '2. Sabanas por proveedor' },
  { id: 'set', label: '3. Costos del paquete' },
  { id: 'precio', label: '4. Precio al cliente' },
  { id: 'guardar', label: '5. Resumen y guardar' }
];

const ICONO_TIPO = {
  aereo: Plane,
  hotel: Hotel,
  traslados: Car,
  asistencia: ShieldCheck,
  extra: Sparkles
};

const CONDICIONES = [
  { value: 'reembolsable', label: 'Reembolsable' },
  { value: 'no_reembolsable', label: 'No reembolsable' }
];

const ESTADOS = ['Borrador', 'Enviada', 'Aceptada', 'Pagada', 'Vencida'];

const nuevoId = (prefijo) => `${prefijo}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4).toString(36)}`;

function calcularEdad(fechaNacimiento) {
  if (!fechaNacimiento) return '';
  const partes = String(fechaNacimiento).split('-').map(Number);
  if (partes.length !== 3 || !partes[0] || !partes[1] || !partes[2]) return '';
  const [anio, mes, dia] = partes;
  const hoy = new Date();
  let edad = hoy.getFullYear() - anio;
  const m = hoy.getMonth() + 1 - mes;
  if (m < 0 || (m === 0 && hoy.getDate() < dia)) {
    edad -= 1;
  }
  return edad >= 0 && edad < 130 ? String(edad) : '';
}

function personaVacia() {
  return {
    id: nuevoId('pax'),
    nombre: '',
    apellido: '',
    dni: '',
    fechaNacimiento: '',
    pasaporte: '',
    celular: '',
    correo: '',
    observaciones: ''
  };
}

function personasDesdeQuote(quote) {
  if (Array.isArray(quote?.pasajerosDetalle) && quote.pasajerosDetalle.length > 0) {
    return quote.pasajerosDetalle.map((p) => ({
      ...personaVacia(),
      ...p,
      id: p.id || nuevoId('pax')
    }));
  }
  if (Array.isArray(quote?.pasajeros) && quote.pasajeros.length > 0) {
    return quote.pasajeros.map((nombreCompleto) => {
      const partes = String(nombreCompleto || '').trim().split(/\s+/);
      const nombre = partes[0] || '';
      const apellido = partes.slice(1).join(' ');
      return { ...personaVacia(), nombre, apellido };
    });
  }
  if (quote?.cliente && quote.cliente !== 'Sin cliente') {
    const partes = String(quote.cliente).trim().split(/\s+/);
    return [{ ...personaVacia(), nombre: partes[0] || '', apellido: partes.slice(1).join(' ') }];
  }
  return [personaVacia()];
}

function lineaVacia(tipo = 'aereo', proveedorId = '') {
  const hoy = hoyISO();
  const esAero = proveedorIdDe(proveedorId) === 'aero';
  return {
    id: nuevoId('lin'),
    ofertaId: nuevoId('of'),
    tipo,
    descripcion: '',
    monto: '',
    condicion: 'reembolsable',
    vencimientoPago: '',
    basadoEnConfigVtoTTOO: esAero,
    fechaEmision: hoy,
    fechaReserva: hoy
  };
}

function sabanaVacia(proveedorId, proveedor) {
  return {
    id: nuevoId('sab'),
    proveedorId,
    proveedor,
    lineas: []
  };
}

/** Tipos que puede cargar un proveedor: Aero sólo vuelo, el resto todo. */
function tiposPermitidos(proveedorId) {
  return proveedorIdDe(proveedorId) === 'aero' ? ['aereo'] : TIPOS_SERVICIO;
}

/** Sabanas guardadas en la cotización; si es vieja, las reconstruye de las ofertas. */
function sabanasDesdeQuote(quote) {
  if (Array.isArray(quote?.sabanas) && quote.sabanas.length > 0) return quote.sabanas;
  const items = Array.isArray(quote?.servicios?.items) ? quote.servicios.items : [];
  const porProveedor = new Map();
  items.forEach((item) => {
    (item.ofertas || []).forEach((oferta) => {
      const pid = proveedorIdDe(oferta.proveedorId || oferta.proveedor);
      if (!pid) return;
      if (!porProveedor.has(pid)) {
        porProveedor.set(pid, sabanaVacia(pid, oferta.proveedor || nombreProveedorDe(pid)));
      }
      porProveedor.get(pid).lineas.push({
        ...lineaVacia(item.tipo || 'extra', pid),
        ofertaId: oferta.id || nuevoId('of'),
        descripcion: item.nombre || '',
        monto: Number(oferta.costo) || 0,
        vencimientoPago: oferta.vencimientoTTOO || '',
        basadoEnConfigVtoTTOO: !oferta.vencimientoTTOO && (item.reglaVencimiento === 'bsp' || pid === 'aero'),
        fechaEmision: item.fechaEmision || hoyISO(),
        fechaReserva: item.fechaReserva || hoyISO()
      });
    });
  });
  return [...porProveedor.values()];
}

function seleccionDesdeQuote(quote, sabanas) {
  if (quote?.setSeleccion && typeof quote.setSeleccion === 'object') {
    const mapa = {};
    Object.entries(quote.setSeleccion).forEach(([k, v]) => {
      if (v === true) mapa[k] = true;
      else if (typeof v === 'string' && v) mapa[v] = true;
    });
    if (Object.keys(mapa).length > 0) return mapa;
  }
  const items = Array.isArray(quote?.servicios?.items) ? quote.servicios.items : [];
  const seleccion = {};
  items.filter((i) => i.activo !== false).forEach((item) => {
    const oferta = (item.ofertas || []).find((o) => o.id === item.ofertaCompraId);
    if (!oferta) return;
    const pid = proveedorIdDe(oferta.proveedorId || oferta.proveedor);
    const sabana = sabanas.find((s) => s.proveedorId === pid);
    const linea = sabana?.lineas.find(
      (l) => !seleccion[l.id] && (l.ofertaId === oferta.id || l.tipo === item.tipo)
    );
    if (linea) seleccion[linea.id] = true;
  });
  return seleccion;
}

export default function CotizadorSabanas({
  initialQuote,
  onSaveQuote,
  operadoresList = [],
  configMensual = []
}) {
  const hoy = hoyISO();
  const [paso, setPaso] = useState(0);

  const [cliente, setCliente] = useState(initialQuote?.cliente || '');
  const [destino, setDestino] = useState(initialQuote?.destino || '');
  const [fechaViajeInicio, setFechaViajeInicio] = useState(initialQuote?.fechaViajeInicio || '');
  const [fechaViajeFin, setFechaViajeFin] = useState(initialQuote?.fechaViajeFin || '');
  const [estado, setEstado] = useState(initialQuote?.estado || 'Borrador');
  const [notas, setNotas] = useState(initialQuote?.notas || '');
  const [personas, setPersonas] = useState(() => personasDesdeQuote(initialQuote));
  const pax = Math.max(1, personas.length);

  const [sabanas, setSabanas] = useState(() => sabanasDesdeQuote(initialQuote));
  const [seleccion, setSeleccion] = useState(() => seleccionDesdeQuote(initialQuote, sabanasDesdeQuote(initialQuote)));
  const [notasSeleccion, setNotasSeleccion] = useState(initialQuote?.notasSeleccion || {});

  const [modoVenta, setModoVenta] = useState(initialQuote?.modoVenta || 'porcentaje');
  const [markupPct, setMarkupPct] = useState(initialQuote?.markupGlobalPct ?? 20);
  const [precioFijo, setPrecioFijo] = useState(String(initialQuote?.precioVentaTotalManual || ''));
  const [error, setError] = useState('');
  const [guardadoOk, setGuardadoOk] = useState(false);
  const [mostrarNotasGenerales, setMostrarNotasGenerales] = useState(() => Boolean(initialQuote?.notas));
  const [notasPersonaAbiertas, setNotasPersonaAbiertas] = useState({});
  const [mostrarResumen, setMostrarResumen] = useState(false);
  const [mostrarResumenCliente, setMostrarResumenCliente] = useState(false);

  const quoteId = initialQuote?.id || `COT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
  const codigoTicket = initialQuote?.codigoTicket || (quoteId.startsWith('COT-') ? `TK-${quoteId.slice(4)}` : `TK-${quoteId}`);

  const todasLasLineas = useMemo(
    () => sabanas.flatMap((s) => s.lineas.map((l) => ({ linea: l, sabana: s }))),
    [sabanas]
  );

  const tiposConPrecios = useMemo(() => {
    const presentes = new Set(todasLasLineas.map((x) => x.linea.tipo));
    return TIPOS_SERVICIO.filter((tipo) => presentes.has(tipo));
  }, [todasLasLineas]);

  const lineasDelTipo = (tipo) =>
    todasLasLineas.filter((x) => x.linea.tipo === tipo && Number(x.linea.monto) > 0);

  const setElegidas = useMemo(
    () =>
      todasLasLineas
        .filter((x) => Number(x.linea.monto) > 0 && !seleccion[`excluida:${x.linea.id}`])
        .map((x) => ({ tipo: x.linea.tipo, ...x })),
    [todasLasLineas, seleccion]
  );

  const toggleIncluida = (lineaId) => {
    const key = `excluida:${lineaId}`;
    setSeleccion((prev) => {
      const copia = { ...prev };
      if (copia[key]) delete copia[key];
      else copia[key] = true;
      return copia;
    });
  };

  const costoSet = redondear(setElegidas.reduce((acc, x) => acc + (Number(x.linea.monto) || 0), 0));

  const ventaSugerida = redondear(costoSet * (1 + (Number(markupPct) || 0) / 100));
  const ventaFinal = redondear(modoVenta === 'fijo' ? Number(precioFijo) || 0 : ventaSugerida);
  const ganancia = redondear(ventaFinal - costoSet);
  const margen = ventaFinal > 0 ? redondear((ganancia / ventaFinal) * 100) : 0;

  /* ------------------------- Operaciones sobre sabanas ------------------------ */

  const agregarSabana = (proveedorId) => {
    const pid = proveedorIdDe(proveedorId);
    if (!pid || sabanas.some((s) => s.proveedorId === pid)) return;
    const operador = operadoresList.find((op) => proveedorIdDe(op.id) === pid);
    const proveedor = operador?.nombre || nombreProveedorDe(pid);
    setSabanas((prev) => [...prev, sabanaVacia(pid, proveedor)]);
  };

  const quitarSabana = (id) => {
    setSabanas((prev) => prev.filter((s) => s.id !== id));
    setSeleccion({});
  };

  const agregarLinea = (sabanaId, tipo) => {
    setSabanas((prev) =>
      prev.map((s) => (s.id === sabanaId ? { ...s, lineas: [...s.lineas, lineaVacia(tipo, s.proveedorId)] } : s))
    );
  };

  const cambiarLinea = (sabanaId, lineaId, campo, valor) => {
    setSabanas((prev) =>
      prev.map((s) =>
        s.id === sabanaId
          ? { ...s, lineas: s.lineas.map((l) => (l.id === lineaId ? { ...l, [campo]: valor } : l)) }
          : s
      )
    );
  };

  const quitarLinea = (sabanaId, lineaId) => {
    setSabanas((prev) =>
      prev.map((s) =>
        s.id === sabanaId ? { ...s, lineas: s.lineas.filter((l) => l.id !== lineaId) } : s
      )
    );
    setSeleccion((prev) => {
      const copia = { ...prev };
      delete copia[lineaId];
      return copia;
    });
  };

  /* --------------------------------- Guardar --------------------------------- */

  const construirQuote = () => {
    const items = setElegidas.map(({ tipo, linea, sabana }) => {
      const ofertaElegida = {
        id: linea.ofertaId,
        proveedorId: sabana.proveedorId,
        proveedor: sabana.proveedor,
        costo: redondear(Number(linea.monto) || 0),
        vencimientoTTOO: linea.basadoEnConfigVtoTTOO ? '' : (linea.vencimientoPago || ''),
        politicaReembolso: linea.condicion === 'no_reembolsable' ? 'No reembolsable' : 'Reembolsable',
        esBasePresupuesto: false
      };
      const ofertasAlternativas = lineasDelTipo(tipo)
        .filter(({ linea: l, sabana: s }) => l.id !== linea.id && s.proveedorId !== sabana.proveedorId)
        .map(({ linea: l, sabana: s }) => ({
          id: l.ofertaId,
          proveedorId: s.proveedorId,
          proveedor: s.proveedor,
          costo: redondear(Number(l.monto) || 0),
          vencimientoTTOO: l.basadoEnConfigVtoTTOO ? '' : (l.vencimientoPago || ''),
          politicaReembolso: l.condicion === 'no_reembolsable' ? 'No reembolsable' : 'Reembolsable',
          esBasePresupuesto: false
        }));
      return {
        id: `srv-${tipo}-${linea.id}`,
        tipo,
        activo: true,
        nombre: linea.descripcion?.trim() || SECCION_LABEL[tipo] || tipo,
        detalles: linea.descripcion || '',
        precioVenta: 0,
        ofertas: [ofertaElegida, ...ofertasAlternativas],
        ofertaCompraId: linea.ofertaId,
        estadoVuelo: tipo === 'aereo' ? (linea.fechaEmision ? 'Emitido' : 'SinReservar') : undefined,
        estadoReserva: tipo !== 'aereo' ? 'Reservado' : undefined,
        fechaEmision: linea.fechaEmision || '',
        fechaReserva: linea.fechaReserva || '',
        reglaVencimiento: linea.basadoEnConfigVtoTTOO
          ? 'bsp'
          : (tipo === 'aereo' ? 'bsp' : 'semanaAntesViaje'),
        tramos: []
      };
    });

    // Repartimos el precio global entre las líneas para que TODOS los módulos
    // (Ficha, Historial, Resumen interno) sumen exactamente lo mismo.
    let restante = ventaFinal;
    items.forEach((item, indice) => {
      if (indice === items.length - 1) {
        item.precioVenta = redondear(restante);
      } else {
        const costoItem = Number(item.ofertas.find((o) => o.id === item.ofertaCompraId)?.costo) || 0;
        const parte = costoSet > 0 ? redondear((ventaFinal * costoItem) / costoSet) : redondear(ventaFinal / items.length);
        item.precioVenta = parte;
        restante = redondear(restante - parte);
      }
    });

    const paxNum = Math.max(1, personas.length);
    const personasLimpias = personas.map((p) => ({
      ...p,
      edad: calcularEdad(p.fechaNacimiento)
    }));
    const nombresPasajeros = personasLimpias
      .map((p) => [p.nombre, p.apellido].filter(Boolean).join(' ').trim())
      .filter(Boolean);
    const nombreTitular = nombresPasajeros[0] || cliente.trim() || 'Sin cliente';

    return {
      id: quoteId,
      codigoTicket,
      clienteId: initialQuote?.clienteId || '',
      cliente: nombreTitular,
      emailCliente: initialQuote?.emailCliente || personasLimpias[0]?.correo || '',
      telefonoCliente: initialQuote?.telefonoCliente || personasLimpias[0]?.celular || '',
      destino,
      fechaViajeInicio,
      fechaViajeFin,
      fechaCotizacion: initialQuote?.fechaCotizacion || hoy,
      fechaCobro: initialQuote?.fechaCobro || hoy,
      pax: paxNum,
      pasajeros: nombresPasajeros,
      pasajerosDetalle: personasLimpias,
      moneda: 'USD',
      estado,
      notas,
      sabanas,
      setSeleccion: seleccion,
      notasSeleccion,
      modoVenta,
      markupGlobalPct: Number(markupPct) || 0,
      servicios: {
        proveedores: sabanas.map((s) => s.proveedorId),
        items
      },
      totalNeto: costoSet,
      totalVenta: ventaFinal,
      totalOptimo: ventaFinal,
      precioVentaRedondeadoXPax: redondear(ventaFinal / paxNum),
      precioVentaTotalManual: ventaFinal,
      gananciaRealTotal: ganancia,
      margenRealPct: margen,
      comisionOptimaPct: Number(markupPct) || 0
    };
  };

  const agregarPersona = () => {
    setPersonas((prev) => [...prev, personaVacia()]);
  };

  const quitarPersona = (id) => {
    setPersonas((prev) => (prev.length > 1 ? prev.filter((p) => p.id !== id) : prev));
  };

  const cambiarPersona = (id, campo, valor) => {
    setPersonas((prev) => prev.map((p) => (p.id === id ? { ...p, [campo]: valor } : p)));
  };

  const siguiente = () => {
    setError('');
    if (paso === 0) {
      const tieneTitularPersona = personas.some((p) => p.nombre.trim() || p.apellido.trim());
      if (!tieneTitularPersona && !cliente.trim()) {
        return setError('Cargá al menos el nombre o apellido del cliente titular.');
      }
    }
    if (paso === 1) {
      const conLineas = sabanas.filter((s) => s.lineas.length > 0);
      if (conLineas.length === 0) return setError('Cargá al menos un precio en una sabana.');
    }
    if (paso === 2 && setElegidas.length === 0) {
      return setError('Elegí de qué proveedor comprás cada servicio.');
    }
    if (paso === 3 && modoVenta === 'fijo' && !(Number(precioFijo) > 0)) {
      return setError('Ingresá el precio de venta al cliente.');
    }
    setPaso((p) => Math.min(PASOS.length - 1, p + 1));
  };

  const guardar = () => {
    onSaveQuote?.(construirQuote());
    setGuardadoOk(true);
    window.setTimeout(() => setGuardadoOk(false), 5000);
  };

  /* --------------------------------- Render ---------------------------------- */

  return (
    <div className="jf-sab-wizard">
      <div className="jf-sab-pasos">
        {PASOS.map((p, indice) => (
          <button
            key={p.id}
            className={`jf-sab-paso-btn ${paso === indice ? 'activo' : indice < paso ? 'completado' : ''}`}
            onClick={() => indice < paso && setPaso(indice)}
            disabled={indice > paso}
          >
            {indice < paso && <CheckCircle2 size={14} />}
            {p.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="jf-alert jf-alert--warning" role="alert">
          <div className="jf-alert-content"><AlertTriangle size={16} /> {error}</div>
        </div>
      )}

      {/* ----------------------- Paso 1: Datos del cliente ---------------------- */}
      {paso === 0 && (
        <>
          <div className="card jf-sab-card">
            <div className="card-header">
              <div className="card-title-group">
                <div className="card-icon"><Users size={18} /></div>
                <div>
                  <h3 className="card-title">Paso 1 · Cargar datos del cliente</h3>
                  <p className="card-subtitle">
                    Registrá al titular y a las personas que viajan ({pax} {pax === 1 ? 'persona' : 'personas'}). La edad se calcula automáticamente.
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="sab-agregar-persona"
                className="btn btn-primary btn-sm"
                onClick={agregarPersona}
              >
                <Plus size={13} /> Agregar persona
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {personas.map((persona, indice) => {
                const edadCalculada = calcularEdad(persona.fechaNacimiento);
                return (
                  <div className="jf-sab-linea" key={persona.id}>
                    <div className="jf-sab-linea-cab">
                      <span className="jf-sab-linea-titulo">
                        Persona {indice + 1}{indice === 0 ? ' (Titular)' : ''}
                      </span>
                      {personas.length > 1 && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => quitarPersona(persona.id)}
                          title="Quitar persona"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>

                    <div className="jf-sab-grid">
                      <div>
                        <label className="form-label">Nombre</label>
                        <input
                          data-testid={`sab-persona-nombre-${indice}`}
                          className="input-field"
                          value={persona.nombre}
                          onChange={(e) => {
                            const val = e.target.value;
                            cambiarPersona(persona.id, 'nombre', val);
                            if (indice === 0) {
                              setCliente([val, persona.apellido].filter(Boolean).join(' ').trim());
                            }
                          }}
                          placeholder="Nombre"
                        />
                      </div>
                      <div>
                        <label className="form-label">Apellido</label>
                        <input
                          data-testid={`sab-persona-apellido-${indice}`}
                          className="input-field"
                          value={persona.apellido}
                          onChange={(e) => {
                            const val = e.target.value;
                            cambiarPersona(persona.id, 'apellido', val);
                            if (indice === 0) {
                              setCliente([persona.nombre, val].filter(Boolean).join(' ').trim());
                            }
                          }}
                          placeholder="Apellido"
                        />
                      </div>
                      <div>
                        <label className="form-label">DNI</label>
                        <input
                          className="input-field"
                          value={persona.dni}
                          onChange={(e) => cambiarPersona(persona.id, 'dni', e.target.value)}
                          placeholder="Número de DNI"
                        />
                      </div>
                      <div>
                        <label className="form-label">Fecha de nacimiento</label>
                        <input
                          type="date"
                          data-testid={`sab-persona-nac-${indice}`}
                          className="input-field"
                          value={persona.fechaNacimiento}
                          onChange={(e) => cambiarPersona(persona.id, 'fechaNacimiento', e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="form-label">Edad</label>
                        <input
                          type="text"
                          data-testid={`sab-persona-edad-${indice}`}
                          className="input-field"
                          readOnly
                          value={edadCalculada ? `${edadCalculada} años` : ''}
                          placeholder="Se calcula sola"
                          style={{ background: 'var(--bg-subtle)', cursor: 'default' }}
                        />
                      </div>
                      <div>
                        <label className="form-label">Pasaporte</label>
                        <input
                          className="input-field"
                          value={persona.pasaporte}
                          onChange={(e) => cambiarPersona(persona.id, 'pasaporte', e.target.value)}
                          placeholder="Número de pasaporte"
                        />
                      </div>
                      <div>
                        <label className="form-label">Celular</label>
                        <input
                          type="tel"
                          className="input-field"
                          value={persona.celular}
                          onChange={(e) => cambiarPersona(persona.id, 'celular', e.target.value)}
                          placeholder="+54 9 ..."
                        />
                      </div>
                      <div>
                        <label className="form-label">Correo</label>
                        <input
                          type="email"
                          className="input-field"
                          value={persona.correo}
                          onChange={(e) => cambiarPersona(persona.id, 'correo', e.target.value)}
                          placeholder="correo@ejemplo.com"
                        />
                      </div>
                    </div>

                    {(persona.observaciones || notasPersonaAbiertas[persona.id]) ? (
                      <div>
                        <label className="form-label">Comentario / Nota (particularidad del cliente)</label>
                        <input
                          className="input-field"
                          value={persona.observaciones}
                          onChange={(e) => cambiarPersona(persona.id, 'observaciones', e.target.value)}
                          placeholder="Ej. Asistencia especial, dieta, preferencia de asiento, documentación pendiente..."
                        />
                      </div>
                    ) : (
                      <div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setNotasPersonaAbiertas((prev) => ({ ...prev, [persona.id]: true }))}
                        >
                          <Plus size={12} /> Agregar comentario / particularidad
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {mostrarNotasGenerales ? (
              <div style={{ marginTop: '16px' }}>
                <label className="form-label">Observaciones generales del cliente / viaje (opcional)</label>
                <textarea
                  className="input-field"
                  rows={2}
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  placeholder="Particularidades generales del grupo o requerimientos especiales"
                />
              </div>
            ) : (
              <div style={{ marginTop: '14px' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setMostrarNotasGenerales(true)}
                >
                  <Plus size={12} /> Agregar observaciones generales del cliente / viaje
                </button>
              </div>
            )}
          </div>

          <div className="jf-sab-resumen">
            <div className="metric-sub">Cuando termines de cargar los datos del cliente y sus acompañantes, pasá a cargar la cotización por proveedores.</div>
            <button data-testid="sab-paso0-siguiente" className="btn btn-primary" onClick={siguiente}>
              Cargar cotización por proveedores <ArrowRight size={15} />
            </button>
          </div>
        </>
      )}

      {/* ---------------------- Paso 2: Sabanas por proveedor -------------------- */}
      {paso === 1 && (
        <>
          <div className="card jf-sab-card">
            <div className="card-header">
              <div className="card-title-group">
                <div className="card-icon"><Plane size={18} /></div>
                <div>
                  <h3 className="card-title">Datos del viaje a cotizar</h3>
                  <p className="card-subtitle">
                    Paquete asociado a: <strong>{cliente || [personas[0]?.nombre, personas[0]?.apellido].filter(Boolean).join(' ') || 'Cliente titular'}</strong> ({pax} {pax === 1 ? 'persona' : 'personas'})
                  </p>
                </div>
              </div>
            </div>
            <div className="jf-sab-grid">
              <div>
                <label className="form-label">Destino</label>
                <input className="input-field" value={destino} onChange={(e) => setDestino(e.target.value)} placeholder="Ej. Cancún" />
              </div>
              <div>
                <label className="form-label">Inicio del viaje</label>
                <input type="date" className="input-field" value={fechaViajeInicio} onChange={(e) => setFechaViajeInicio(e.target.value)} />
              </div>
              <div>
                <label className="form-label">Fin del viaje</label>
                <input type="date" className="input-field" value={fechaViajeFin} onChange={(e) => setFechaViajeFin(e.target.value)} />
              </div>
              <div>
                <label className="form-label">Estado</label>
                <select className="select-field" value={estado} onChange={(e) => setEstado(e.target.value)}>
                  {ESTADOS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
          </div>

          <div className="card jf-sab-card">
            <div className="card-header">
              <div className="card-title-group">
                <div className="card-icon"><Building2 size={18} /></div>
                <div>
                  <h3 className="card-title">Sabanas por proveedor</h3>
                  <p className="card-subtitle">Todo se carga en dólares (USD). Aero solo carga vuelo; los demás cargan vuelo, hotel, traslado, asistencia y excursiones.</p>
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '16px' }}>
              {operadoresList.map((op) => {
                const pid = proveedorIdDe(op.id);
                const agregado = sabanas.some((s) => s.proveedorId === pid);
                return (
                  <button
                    key={op.id}
                    data-testid={`sab-proveedor-${pid}`}
                    className={`btn ${agregado ? 'btn-secondary' : 'btn-primary'} btn-sm`}
                    disabled={agregado}
                    onClick={() => agregarSabana(op.id)}
                  >
                    <Plus size={13} /> {op.nombre}
                    {pid === 'aero' && <span className="badge badge-neutral" style={{ marginLeft: 4 }}>solo vuelo</span>}
                  </button>
                );
              })}
            </div>

            {sabanas.length === 0 && (
              <div className="empty-state">
                <h3>Todavía no hay sabanas</h3>
                <p>Tocá un proveedor arriba para empezar a cargar sus precios.</p>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {sabanas.map((sabana) => {
                const permitidos = tiposPermitidos(sabana.proveedorId);
                const tiposDisponibles = permitidos;
                return (
                  <div className="panel-inset" key={sabana.id}>
                    <div className="jf-sab-linea-cab" style={{ marginBottom: '10px' }}>
                      <strong style={{ fontSize: '0.95rem' }}>{sabana.proveedor}</strong>
                      <button className="btn btn-danger btn-sm" onClick={() => quitarSabana(sabana.id)} title="Quitar proveedor">
                        <Trash2 size={13} /> Quitar
                      </button>
                    </div>

                    {sabana.lineas.length === 0 && (
                      <p className="jf-ficha-nota" style={{ margin: '0 0 10px' }}>
                        Cargá el precio de cada servicio que cotizó este proveedor.
                      </p>
                    )}

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {sabana.lineas.map((linea) => {
                        const Icono = ICONO_TIPO[linea.tipo] || Sparkles;
                        const fechaBaseConfig = linea.tipo === 'aereo'
                          ? linea.fechaEmision
                          : (linea.fechaReserva || linea.fechaEmision);
                        const bloqueConfig = linea.basadoEnConfigVtoTTOO && fechaBaseConfig
                          ? getBloqueBSP(configMensual, sabana.proveedor, fechaBaseConfig)
                          : null;
                        return (
                          <div className="jf-sab-linea" key={linea.id}>
                            <div className="jf-sab-linea-cab">
                              <span className="jf-sab-linea-titulo">
                                <Icono size={14} style={{ verticalAlign: 'middle' }} /> {SECCION_LABEL[linea.tipo]}
                              </span>
                              <button className="btn btn-secondary btn-sm" onClick={() => quitarLinea(sabana.id, linea.id)} title="Quitar línea">
                                <Trash2 size={13} />
                              </button>
                            </div>
                            <div className="jf-sab-grid">
                              <div>
                                <label className="form-label">Servicio</label>
                                <select
                                  className="select-field"
                                  value={linea.tipo}
                                  onChange={(e) => {
                                    const nuevoTipo = e.target.value;
                                    cambiarLinea(sabana.id, linea.id, 'tipo', nuevoTipo);
                                    if (nuevoTipo === 'aereo' && !linea.fechaEmision) {
                                      cambiarLinea(sabana.id, linea.id, 'fechaEmision', hoyISO());
                                    }
                                  }}
                                >
                                  {permitidos.map((tipo) => <option key={tipo} value={tipo}>{SECCION_LABEL[tipo]}</option>)}
                                </select>
                              </div>
                              <div style={{ gridColumn: 'span 2' }}>
                                <label className="form-label">Descripción</label>
                                <input
                                  className="input-field"
                                  value={linea.descripcion}
                                  onChange={(e) => cambiarLinea(sabana.id, linea.id, 'descripcion', e.target.value)}
                                  placeholder="Ej. Vuelo TUC → CUN, Hotel 5 noches…"
                                />
                              </div>
                              <div>
                                <label className="form-label">Precio neto proveedor (USD)</label>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  data-testid={`sab-monto-${sabana.proveedorId}-${linea.tipo}`}
                                  className="input-field mono"
                                  value={linea.monto}
                                  onChange={(e) => cambiarLinea(sabana.id, linea.id, 'monto', e.target.value)}
                                  placeholder="0.00"
                                />
                              </div>
                              <div>
                                <label className="form-label">Condición</label>
                                <select
                                  className="select-field"
                                  value={linea.condicion}
                                  onChange={(e) => cambiarLinea(sabana.id, linea.id, 'condicion', e.target.value)}
                                >
                                  {CONDICIONES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                                </select>
                              </div>
                              <div>
                                <label className="form-label">Vencimiento de pago (opcional)</label>
                                <input
                                  type="date"
                                  data-testid={`sab-vto-fecha-${sabana.proveedorId}-${linea.tipo}`}
                                  className="input-field"
                                  disabled={Boolean(linea.basadoEnConfigVtoTTOO)}
                                  value={linea.basadoEnConfigVtoTTOO ? (bloqueConfig?.fechaPago || '') : linea.vencimientoPago}
                                  onChange={(e) => cambiarLinea(sabana.id, linea.id, 'vencimientoPago', e.target.value)}
                                />
                                <label className="jf-sab-check">
                                  <input
                                    type="checkbox"
                                    data-testid={`sab-vto-config-${sabana.proveedorId}-${linea.tipo}`}
                                    checked={Boolean(linea.basadoEnConfigVtoTTOO)}
                                    onChange={(e) => {
                                      const checked = e.target.checked;
                                      setSabanas((prev) =>
                                        prev.map((s) =>
                                          s.id === sabana.id
                                            ? {
                                                ...s,
                                                lineas: s.lineas.map((l) =>
                                                  l.id === linea.id
                                                    ? {
                                                        ...l,
                                                        basadoEnConfigVtoTTOO: checked,
                                                        vencimientoPago: checked ? '' : l.vencimientoPago
                                                      }
                                                    : l
                                                )
                                              }
                                            : s
                                        )
                                      );
                                    }}
                                  />
                                  <span>Basado en configuración de vto TTOO</span>
                                </label>
                                {linea.basadoEnConfigVtoTTOO && (
                                  <div className="jf-ficha-nota" style={{ marginTop: '3px', fontSize: '0.73rem' }}>
                                    {bloqueConfig
                                      ? `Vence ${formatFechaLarga(bloqueConfig.fechaPago)} (Bloque ${bloqueConfig.rangoCorto})`
                                      : 'Según configuración mensual del TTOO'}
                                  </div>
                                )}
                              </div>
                              {linea.tipo === 'aereo' ? (
                                <div>
                                  <label className="form-label">Fecha de emisión</label>
                                  <input
                                    type="date"
                                    data-testid={`sab-emision-${sabana.proveedorId}-${linea.tipo}`}
                                    className="input-field"
                                    value={linea.fechaEmision}
                                    onChange={(e) => cambiarLinea(sabana.id, linea.id, 'fechaEmision', e.target.value)}
                                  />
                                </div>
                              ) : (
                                <div>
                                  <label className="form-label">Fecha de reserva</label>
                                  <input
                                    type="date"
                                    className="input-field"
                                    value={linea.fechaReserva}
                                    onChange={(e) => cambiarLinea(sabana.id, linea.id, 'fechaReserva', e.target.value)}
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {tiposDisponibles.length > 0 && (
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px' }}>
                        {tiposDisponibles.map((tipo) => (
                          <button
                            key={tipo}
                            data-testid={`sab-agregar-${sabana.proveedorId}-${tipo}`}
                            className="btn btn-secondary btn-sm"
                            onClick={() => agregarLinea(sabana.id, tipo)}
                          >
                            <Plus size={13} /> {SECCION_LABEL[tipo]}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="jf-sab-resumen">
            <div className="metric-sub">Cuando termines de cargar los servicios, revisá la composición de costos del paquete.</div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button className="btn btn-secondary" onClick={() => setPaso(0)}><ArrowLeft size={15} /> Datos del cliente</button>
              <button data-testid="sab-paso1-siguiente" className="btn btn-primary" onClick={siguiente}>
                Ver costos del paquete <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </>
      )}

      {/* ---------------------- Paso 3: Costos del paquete ---------------------- */}
      {paso === 2 && (
        <>
          <div className="card jf-sab-card">
            <div className="card-header">
              <div className="card-title-group">
                <div className="card-icon"><CheckCircle2 size={18} /></div>
                <div>
                  <h3 className="card-title">Composición y costos del paquete</h3>
                  <p className="card-subtitle">
                    Resumen de todos los servicios cargados para{' '}
                    <strong>{cliente || [personas[0]?.nombre, personas[0]?.apellido].filter(Boolean).join(' ') || 'el cliente'}</strong> ({pax} {pax === 1 ? 'persona' : 'personas'}).
                  </p>
                </div>
              </div>
            </div>

            {tiposConPrecios.length === 0 && (
              <div className="empty-state">
                <h3>No hay precios cargados</h3>
                <p>Volvé al paso 2 y cargá los servicios por proveedor.</p>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              {tiposConPrecios.map((tipo) => {
                const opciones = lineasDelTipo(tipo);
                if (opciones.length === 0) return null;
                const Icono = ICONO_TIPO[tipo] || Sparkles;
                return (
                  <div key={tipo}>
                    <div className="jf-ficha-seccion-titulo" style={{ marginBottom: '8px' }}>
                      <Icono size={16} /> {SECCION_LABEL[tipo]} ({opciones.length})
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {opciones.map(({ linea, sabana }) => {
                        const incluida = !seleccion[`excluida:${linea.id}`];
                        const avisos = [];
                        if (linea.condicion === 'no_reembolsable') avisos.push('no reembolsable');
                        if (linea.basadoEnConfigVtoTTOO) avisos.push('vto por config TTOO');
                        else if (linea.vencimientoPago) avisos.push(`vto ${formatFechaLarga(linea.vencimientoPago)}`);
                        return (
                          <div
                            key={linea.id}
                            data-testid="sab-opcion"
                            data-proveedor={sabana.proveedorId}
                            data-tipo={linea.tipo}
                            className={`jf-sab-opcion ${incluida ? 'elegida' : ''}`}
                            role="button"
                            tabIndex={0}
                            onClick={() => toggleIncluida(linea.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                toggleIncluida(linea.id);
                              }
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <strong>{sabana.proveedor}</strong>
                                <span className={`badge ${incluida ? 'badge-success' : 'badge-neutral'}`}>
                                  {incluida ? 'incluido' : 'excluido'}
                                </span>
                              </div>
                              {linea.descripcion && (
                                <div className="jf-ficha-nota">{linea.descripcion}</div>
                              )}
                              {avisos.length > 0 && (
                                <div className="jf-sab-avisos">
                                  {avisos.map((aviso) => (
                                    <span key={aviso} className="badge badge-info">{aviso}</span>
                                  ))}
                                </div>
                              )}
                            </div>
                            <div className="jf-sab-opcion-precio">US$ {Number(linea.monto).toLocaleString('es-AR', { minimumFractionDigits: 2 })}</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="jf-sab-resumen">
            <div>
              <div className="metric-label">Costo neto total del paquete</div>
              <div className="metric-value">US$ {costoSet.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</div>
              <div className="metric-sub">
                {setElegidas.length} servicio(s) incluidos en el paquete
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button className="btn btn-secondary" onClick={() => setPaso(1)}><ArrowLeft size={15} /> Sabanas</button>
              <button className="btn btn-primary" onClick={siguiente}>Precio al cliente <ArrowRight size={15} /></button>
            </div>
          </div>
        </>
      )}

      {/* ----------------------------- Paso 4: precio --------------------------- */}
      {paso === 3 && (
        <>
          <div className="card jf-sab-card">
            <div className="card-header">
              <div className="card-title-group">
                <div className="card-icon"><Wallet size={18} /></div>
                <div>
                  <h3 className="card-title">Precio al cliente</h3>
                  <p className="card-subtitle">Elegí un número fijo o un porcentaje sobre el costo total del paquete</p>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
              <button
                className={`btn ${modoVenta === 'porcentaje' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setModoVenta('porcentaje')}
              >
                <TrendingUp size={14} /> Por porcentaje
              </button>
              <button
                className={`btn ${modoVenta === 'fijo' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setModoVenta('fijo')}
              >
                Número fijo
              </button>
            </div>

            {modoVenta === 'porcentaje' ? (
              <div>
                <label className="form-label">Porcentaje de ganancia sobre el costo</label>
                <input
                  type="number"
                  step="0.01"
                  data-testid="sab-markup"
                  className="input-field"
                  style={{ maxWidth: '220px' }}
                  value={markupPct}
                  onChange={(e) => setMarkupPct(e.target.value)}
                />
                <p className="jf-ficha-nota">
                  Venta = costo × (1 + {Number(markupPct) || 0} / 100). Cambia el número y se recalcula en vivo.
                </p>
              </div>
            ) : (
              <div>
                <label className="form-label">Precio final que le pasás al cliente (USD)</label>
                <input
                  type="number"
                  step="0.01"
                  className="input-field"
                  style={{ maxWidth: '260px' }}
                  value={precioFijo}
                  onChange={(e) => setPrecioFijo(e.target.value)}
                  placeholder="0.00"
                />
                <button
                  className="btn btn-secondary btn-sm"
                  style={{ marginLeft: '8px' }}
                  onClick={() => setPrecioFijo(String(ventaSugerida))}
                >
                  Usar el sugerido por porcentaje
                </button>
              </div>
            )}

            <div className="jf-ficha-strip" style={{ marginTop: '20px' }}>
              <div className="metric-card">
                <div className="metric-label">Costo del paquete</div>
                <div className="metric-value">US$ {costoSet.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</div>
              </div>
              <div className="metric-card">
                <div className="metric-label">Precio de venta</div>
                <div className="metric-value">US$ {ventaFinal.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</div>
              </div>
              <div className="metric-card highlight-profit">
                <div className="metric-label">Ganancia</div>
                <div className="metric-value">US$ {ganancia.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</div>
              </div>
              <div className="metric-card">
                <div className="metric-label">Margen</div>
                <div className="metric-value">{margen.toFixed(1)}%</div>
                <div className="metric-sub">US$ {(ventaFinal / Math.max(1, Number(pax) || 1)).toFixed(2)} por pasajero</div>
              </div>
            </div>
          </div>

          <div className="jf-sab-resumen">
            <div className="metric-sub">Revisá el precio antes de seguir.</div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button className="btn btn-secondary" onClick={() => setPaso(2)}><ArrowLeft size={15} /> Costos del paquete</button>
              <button className="btn btn-primary" onClick={siguiente}>Resumen y guardar <ArrowRight size={15} /></button>
            </div>
          </div>
        </>
      )}

      {/* ---------------------------- Paso 5: guardar ---------------------------- */}
      {paso === 4 && (
        <>
          {guardadoOk && (
            <div className="jf-alert jf-alert--success" role="status">
              <div className="jf-alert-content">
                <CheckCircle2 size={16} />
                <span>
                  ¡Cotización guardada con éxito para{' '}
                  <strong>{cliente || [personas[0]?.nombre, personas[0]?.apellido].filter(Boolean).join(' ') || 'el cliente'}</strong>!
                  Ya impactó en el Historial y en tu Calendario de Pagos.
                </span>
              </div>
            </div>
          )}

          <div className="card jf-sab-card">
            <div className="card-header">
              <div className="card-title-group">
                <div className="card-icon"><Save size={18} /></div>
                <div>
                  <h3 className="card-title">Resumen del viaje</h3>
                  <p className="card-subtitle">{cliente || 'Sin cliente'} · {destino || 'Sin destino'} · {pax} pasajero(s)</p>
                </div>
              </div>
            </div>

            <div className="jf-ficha-strip">
              <div className="metric-card"><div className="metric-label">Venta al cliente</div><div className="metric-value">US$ {ventaFinal.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</div></div>
              <div className="metric-card"><div className="metric-label">Costo real</div><div className="metric-value">US$ {costoSet.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</div></div>
              <div className="metric-card highlight-profit"><div className="metric-label">Ganancia real</div><div className="metric-value">US$ {ganancia.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</div></div>
              <div className="metric-card"><div className="metric-label">Margen</div><div className="metric-value">{margen.toFixed(1)}%</div></div>
            </div>

            <div style={{ marginTop: '18px' }}>
              <div className="jf-ficha-seccion-titulo" style={{ marginBottom: '8px' }}>Tu set</div>
              {setElegidas.map(({ tipo, linea, sabana }) => (
                <div className="jf-sab-set-linea" key={linea.id}>
                  <div>
                    <strong>{SECCION_LABEL[tipo]}</strong> · {sabana.proveedor}
                    {linea.descripcion && <div className="jf-ficha-nota">{linea.descripcion}</div>}
                    {notasSeleccion[tipo] && <div className="jf-ficha-nota">“{notasSeleccion[tipo]}”</div>}
                  </div>
                  <strong className="mono">US$ {Number(linea.monto).toLocaleString('es-AR', { minimumFractionDigits: 2 })}</strong>
                </div>
              ))}
            </div>

            {notas && (
              <div className="panel-inset" style={{ marginTop: '16px' }}>
                <div className="metric-label">Notas del viaje</div>
                <p className="jf-ficha-nota" style={{ margin: 0 }}>{notas}</p>
              </div>
            )}
          </div>

          <div className="jf-sab-resumen">
            <button className="btn btn-secondary" onClick={() => setPaso(3)}><ArrowLeft size={15} /> Precio</button>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button className="btn btn-secondary" onClick={() => setMostrarResumen(true)}>
                <Printer size={15} /> Resumen Empresa (Interno)
              </button>
              <button
                data-testid="sab-pdf-cliente"
                className="btn btn-outline"
                onClick={() => setMostrarResumenCliente(true)}
              >
                <Printer size={15} /> PDF Itinerario Cliente
              </button>
              <button data-testid="sab-guardar" className="btn btn-primary" onClick={guardar}><Save size={15} /> Guardar cotización</button>
            </div>
          </div>
        </>
      )}

      {mostrarResumen && (
        <QuotePreviewModal
          quote={construirQuote()}
          configMensual={configMensual}
          onClose={() => setMostrarResumen(false)}
        />
      )}

      {mostrarResumenCliente && (
        <ClientQuotePreviewModal
          quote={construirQuote()}
          onClose={() => setMostrarResumenCliente(false)}
        />
      )}
    </div>
  );
}
