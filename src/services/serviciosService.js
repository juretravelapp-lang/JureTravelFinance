// serviciosService.js - Modelo canónico de los servicios de una cotización.
//
// Cada SERVICIO del presupuesto (vuelo, hotel, traslado, asistencia, extra) es
// una línea `item` con:
//   · `precioVenta`: lo que se le cobra al cliente (sale del PDF que arma la
//     herramienta del proveedor 2/3).
//   · `ofertas[]`: los costos que cotizó cada proveedor para ese mismo
//     servicio. Cada oferta tiene proveedor, costo y vencimiento de pago.
//   · `ofertaCompraId`: con cuál de esas ofertas se compra realmente.
//
// La ganancia real es `precioVenta - costo de la oferta de compra`. Así se
// puede mostrar/vender el presupuesto de un proveedor y comprar el mismo
// servicio al más barato de otro.
//
// Este módulo es la única fuente de verdad del modelo. El wizard, el calendario
// de pagos, el historial y el dashboard leen de acá.

/* ------------------------------------------------------------------ */
/* Constantes                                                          */
/* ------------------------------------------------------------------ */

export const TIPO_AEREO = 'aereo';

export const TIPOS_SERVICIO = ['aereo', 'hotel', 'traslados', 'excursiones', 'asistencia', 'alquiler_autos', 'extra'];

export const SECCION_LABEL = {
  aereo: 'Aéreos',
  hotel: 'Hoteles',
  traslados: 'Traslados',
  excursiones: 'Excursiones',
  asistencia: 'Asistencia al viajero',
  alquiler_autos: 'Alquiler de automóviles',
  extra: 'Otros servicios',
  manual: 'Manual'
};

export const ESTADOS_VUELO = ['SinReservar', 'Reservado', 'Emitido'];

const NOMBRE_DEFAULT = {
  aereo: 'Pasajes Aéreos',
  hotel: 'Alojamiento',
  traslados: 'Traslados',
  excursiones: 'Excursión',
  asistencia: 'Asistencia al Viajero',
  alquiler_autos: 'Alquiler de Automóviles',
  extra: 'Otro Servicio'
};

const POLITICA_DEFAULT = {
  aereo: 'NO REEM',
  hotel: 'Reembolsable hasta vencimiento',
  traslados: 'Incluido',
  excursiones: 'Según proveedor',
  asistencia: 'Cancelable sin cargo',
  alquiler_autos: 'Según proveedor',
  extra: ''
};

/* ------------------------------------------------------------------ */
/* Utilidades generales                                                */
/* ------------------------------------------------------------------ */

/** Redondea a 2 decimales. */
export function redondear(numero) {
  return Math.round((Number(numero) || 0) * 100) / 100;
}

/** Id único para un servicio nuevo. */
export function nuevoIdItem(tipo = 'srv') {
  return `srv-${tipo}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4).toString(36)}`;
}

/** Id único para una oferta nueva. */
export function nuevoIdOferta() {
  return `of-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4).toString(36)}`;
}

/** Normaliza el nombre de un proveedor a su id ('Aero' → 'aero'). */
export function proveedorIdDe(proveedor) {
  return String(proveedor || '').trim().toLowerCase();
}

/** Nombre legible de un proveedor a partir de su id ('aero' → 'Aero'). */
export function nombreProveedorDe(proveedorId) {
  const id = proveedorIdDe(proveedorId);
  if (!id) return '';
  return id.charAt(0).toUpperCase() + id.slice(1);
}

/* ------------------------------------------------------------------ */
/* Tramos de vuelo                                                     */
/* ------------------------------------------------------------------ */

/** Crea un tramo de vuelo vacío. */
export function createEmptyTramo() {
  return {
    id: `tramo-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    tipo: 'tramo',
    origen: '',
    destino: '',
    fechaSalida: '',
    horaSalida: '',
    fechaLlegada: '',
    horaLlegada: '',
    aerolinea: '',
    vuelo: '',
    clase: '',
    observacion: ''
  };
}

/** Descripción legible del itinerario: "TUC → MEX (29/10) | AR 1234 • ...". */
export function generarDescripcionItinerario(tramos) {
  if (!Array.isArray(tramos) || tramos.length === 0) return '';

  const partes = [];
  tramos.forEach((tramo) => {
    if (!tramo.origen && !tramo.destino) return;
    let desc = `${tramo.origen || '???'} → ${tramo.destino || '???'}`;
    if (tramo.fechaSalida) desc += ` (${tramo.fechaSalida})`;
    if (tramo.aerolinea && tramo.vuelo) desc += ` | ${tramo.aerolinea} ${tramo.vuelo}`;
    partes.push(desc);
  });

  return partes.join(' • ');
}

/** Nombre corto del vuelo a partir del itinerario: "TUC → MEX → TUC". */
export function nombreAereoDesdeTramos(tramos) {
  if (!Array.isArray(tramos) || tramos.length === 0) return '';
  const puntos = [];
  tramos.forEach((tramo) => {
    if (tramo.origen && puntos[puntos.length - 1] !== tramo.origen) puntos.push(tramo.origen);
    if (tramo.destino) puntos.push(tramo.destino);
  });
  return puntos.join(' → ');
}

/* ------------------------------------------------------------------ */
/* Ofertas de proveedores                                              */
/* ------------------------------------------------------------------ */

/**
 * Crea una oferta vacía de un proveedor para un servicio.
 * `costo` es el neto total que cobra ese proveedor por el servicio completo
 * (todos los pasajeros), no por pax.
 */
export function createEmptyOferta({
  proveedorId = '',
  proveedor = '',
  costo = 0,
  vencimientoTTOO = '',
  politicaReembolso = '',
  esBasePresupuesto = false
} = {}) {
  const idProveedor = proveedorId || proveedorIdDe(proveedor);
  return {
    id: nuevoIdOferta(),
    proveedorId: idProveedor,
    proveedor: proveedor || nombreProveedorDe(idProveedor),
    costo: redondear(Number(costo) || 0),
    vencimientoTTOO: vencimientoTTOO || '',
    politicaReembolso: politicaReembolso || '',
    esBasePresupuesto: Boolean(esBasePresupuesto)
  };
}

/** Normaliza una oferta suelta (acepta el modelo anterior con `montoTotalNeto`). */
export function normalizarOferta(oferta, { itemId = '', indice = 0, tipo = 'extra' } = {}) {
  if (!oferta) return null;
  const idProveedor = oferta.proveedorId || proveedorIdDe(oferta.proveedor);

  return {
    id: oferta.id || `of-${itemId || 'srv'}-${indice}`,
    proveedorId: idProveedor,
    proveedor: oferta.proveedor || nombreProveedorDe(idProveedor),
    costo: redondear(Number(oferta.costo ?? oferta.montoTotalNeto) || 0),
    vencimientoTTOO: oferta.vencimientoTTOO || '',
    politicaReembolso: oferta.politicaReembolso ?? (POLITICA_DEFAULT[tipo] || ''),
    esBasePresupuesto: Boolean(oferta.esBasePresupuesto)
  };
}

/** Elige la oferta de compra guardada o, si no hay, la más barata con costo. */
export function ofertaCompraDe(item) {
  if (!item) return null;
  const ofertas = Array.isArray(item.ofertas) ? item.ofertas : [];
  if (ofertas.length === 0) return null;

  const elegida = ofertas.find((oferta) => oferta.id === item.ofertaCompraId);
  if (elegida) return elegida;

  const conCosto = ofertas.filter((oferta) => Number(oferta.costo) > 0);
  if (conCosto.length > 0) {
    return conCosto.reduce((min, oferta) =>
      Number(oferta.costo) < Number(min.costo) ? oferta : min
    );
  }

  return ofertas[0];
}

/**
 * Devuelve la oferta usada como base del presupuesto al cliente (el constructor
 * de PDF, p. ej. Azabache). Si ninguna está marcada explícitamente y hay más de
 * una oferta (caso típico del vuelo cotizado en Aero y también en Azabache),
 * toma la oferta alternativa de mayor costo; si solo hay una, devuelve la de compra.
 */
export function ofertaBasePresupuestoDe(item) {
  if (!item) return null;
  const ofertas = Array.isArray(item.ofertas) ? item.ofertas : [];
  if (ofertas.length === 0) return null;

  const marcada = ofertas.find((o) => o.esBasePresupuesto);
  if (marcada) return marcada;

  if (ofertas.length > 1) {
    const compra = ofertaCompraDe(item);
    const alternativas = ofertas.filter((o) => o.id !== compra?.id && Number(o.costo) > 0);
    if (alternativas.length > 0) {
      return alternativas.reduce((max, o) =>
        Number(o.costo) > Number(max.costo) ? o : max
      );
    }
  }

  return ofertaCompraDe(item);
}

/** Costo real del servicio (lo que paga la agencia al proveedor de compra). */
export function costoCompraItem(item) {
  return redondear(Number(ofertaCompraDe(item)?.costo) || 0);
}

/** Costo del servicio en el proveedor constructor del PDF (ej. Azabache). */
export function costoBasePresupuestoItem(item) {
  return redondear(Number(ofertaBasePresupuestoDe(item)?.costo) || 0);
}

/** Ahorro por arbitraje entre el costo del proveedor constructor y el proveedor de compra. */
export function ahorroArbitrajeItem(item) {
  return redondear(Math.max(0, costoBasePresupuestoItem(item) - costoCompraItem(item)));
}

/** Proveedor con el que realmente se compra el servicio. */
export function proveedorCompraItem(item) {
  return ofertaCompraDe(item)?.proveedor || '';
}

/** Proveedor usado como base del presupuesto al cliente (constructor PDF). */
export function proveedorBasePresupuestoItem(item) {
  return ofertaBasePresupuestoDe(item)?.proveedor || '';
}

/** Precio de venta al cliente del servicio. */
export function precioVentaItem(item) {
  return redondear(Number(item?.precioVenta) || 0);
}

/** Ganancia real del servicio: venta al cliente − costo de compra. */
export function gananciaItem(item) {
  return redondear(precioVentaItem(item) - costoCompraItem(item));
}

/* ------------------------------------------------------------------ */
/* Servicios (líneas del presupuesto)                                  */
/* ------------------------------------------------------------------ */

/** Crea un servicio vacío con una oferta inicial. */
export function createEmptyItem(tipo, { proveedorId = '', proveedor = '', fechaReserva = '' } = {}) {
  const tipoFinal = TIPOS_SERVICIO.includes(tipo) ? tipo : 'extra';

  // Para un aéreo nuevo, sugerimos por defecto las 2 ofertas del flujo real:
  // 1) Proveedor 1 (Aero): costo real de compra del vuelo (liquidado por umbrales de emisión bimestrales: 01-07, 08-15, 16-22, 23-fin)
  // 2) Proveedor 2 (Azabache): costo del mismo vuelo en el constructor de PDF (referencia al cliente)
  if (tipoFinal === TIPO_AEREO) {
    const ofAero = createEmptyOferta({
      proveedorId: 'aero',
      proveedor: 'Aero',
      esBasePresupuesto: false
    });
    const ofAzabache = createEmptyOferta({
      proveedorId: 'azabache',
      proveedor: 'Azabache',
      esBasePresupuesto: true
    });
    return {
      id: nuevoIdItem(tipoFinal),
      tipo: tipoFinal,
      activo: true,
      nombre: NOMBRE_DEFAULT[tipoFinal] || '',
      precioVenta: 0,
      markupPct: 0,
      detalles: '',
      ofertas: [ofAero, ofAzabache],
      ofertaCompraId: ofAero.id,
      estadoVuelo: 'SinReservar',
      fechaReserva: fechaReserva || '',
      fechaEmision: '',
      reglaVencimiento: 'bsp',
      tramos: []
    };
  }

  // Para hotel, traslado, asistencia y extras: por defecto se reservan con el proveedor 2 (Azabache)
  const provIdTerrestre = proveedorId && proveedorId !== 'aero' ? proveedorId : 'azabache';
  const provNombreTerrestre =
    proveedor && proveedorIdDe(proveedor) !== 'aero'
      ? proveedor
      : nombreProveedorDe(provIdTerrestre);

  const oferta = createEmptyOferta({
    proveedorId: provIdTerrestre,
    proveedor: provNombreTerrestre,
    esBasePresupuesto: true
  });

  return {
    id: nuevoIdItem(tipoFinal),
    tipo: tipoFinal,
    activo: true,
    nombre: NOMBRE_DEFAULT[tipoFinal] || '',
    precioVenta: 0,
    markupPct: 0,
    detalles: '',
    ofertas: [oferta],
    ofertaCompraId: oferta.id,
    estadoReserva: 'Reservado',
    fechaReserva: fechaReserva || '',
    reglaVencimiento: 'semanaAntesViaje'
  };
}

/**
 * Normaliza un servicio. Acepta:
 * - el modelo nuevo (`ofertas[]` + `precioVenta`),
 * - el modelo intermedio (una sola oferta en `montoTotalNeto` + `proveedor`),
 * - y las secciones fijas viejas, que se convierten antes de llegar acá.
 *
 * Además deja campos derivados (`proveedor`, `montoTotalNeto`,
 * `vencimientoTTOO`) para que los lectores existentes sigan funcionando.
 */
export function normalizarItem(item) {
  if (!item) return null;

  const tipo = TIPOS_SERVICIO.includes(item.tipo) ? item.tipo : 'extra';
  const id = item.id || nuevoIdItem(tipo);

  const ofertasPrevias = Array.isArray(item.ofertas) ? item.ofertas.filter(Boolean) : [];
  let ofertas;

  if (ofertasPrevias.length > 0) {
    ofertas = ofertasPrevias
      .map((oferta, indice) => normalizarOferta(oferta, { itemId: id, indice, tipo }))
      .filter(Boolean);
  } else if (
    item.proveedorId ||
    item.proveedor ||
    Number(item.montoTotalNeto) > 0 ||
    item.vencimientoTTOO
  ) {
    ofertas = [
      normalizarOferta(
        {
          id: `of-${id}-0`,
          proveedorId: item.proveedorId || proveedorIdDe(item.proveedor),
          proveedor: item.proveedor,
          costo: item.montoTotalNeto,
          vencimientoTTOO: item.vencimientoTTOO,
          politicaReembolso: item.politicaReembolso,
          esBasePresupuesto: item.esBasePresupuesto
        },
        { itemId: id, indice: 0, tipo }
      )
    ];
  } else {
    ofertas = [];
  }

  let ofertaCompraId = item.ofertaCompraId || '';
  if (!ofertas.some((oferta) => oferta.id === ofertaCompraId)) {
    ofertaCompraId = ofertaCompraDe({ ofertas })?.id || '';
  }
  const compra = ofertas.find((oferta) => oferta.id === ofertaCompraId) || null;

  const base = {
    id,
    tipo,
    activo: item.activo !== false,
    nombre: item.nombre ?? NOMBRE_DEFAULT[tipo] ?? '',
    precioVenta: redondear(Number(item.precioVenta) || 0),
    markupPct: redondear(Number(item.markupPct) || 0),
    detalles: item.detalles || '',
    ofertas,
    ofertaCompraId,
    // Derivados (compatibilidad con los lectores de la versión anterior):
    proveedorId: compra?.proveedorId || '',
    proveedor: compra?.proveedor || '',
    montoTotalNeto: redondear(Number(compra?.costo) || 0),
    vencimientoTTOO: compra?.vencimientoTTOO || '',
    politicaReembolso: compra?.politicaReembolso || '',
    // Clave con la que el servicio se guardaba antes del modelo por líneas.
    // Se usa para imputar pagos ya registrados (ver calendarioService).
    claveLegacy: item.claveLegacy || ''
  };

  if (tipo === TIPO_AEREO) {
    const tramos = Array.isArray(item.tramos)
      ? item.tramos.map((tramo) => ({ ...createEmptyTramo(), ...tramo }))
      : [];

    const reglaVencimiento = 'bsp';

    return {
      ...base,
      nombre: base.nombre || nombreAereoDesdeTramos(tramos) || NOMBRE_DEFAULT.aereo,
      codigoServicio: item.codigoServicio || '',
      comentario: item.comentario || item.detalles || '',
      aerolinea: item.aerolinea || '',
      estadoVuelo: item.estadoVuelo || 'SinReservar',
      fechaReserva: item.fechaReserva || '',
      fechaEmision: item.fechaEmision || '',
      reglaVencimiento,
      tramos
    };
  }

  return {
    ...base,
    comentario: item.comentario || item.detalles || '',
    estadoReserva: item.estadoReserva || 'Reservado',
    fechaReserva: item.fechaReserva || item.fechaEmision || '',
    reglaVencimiento: item.reglaVencimiento || 'semanaAntesViaje'
  };
}

/**
 * Normaliza `quote.servicios` (cualquiera de los modelos) a `servicios[]`.
 * - Modelo nuevo: `{ items: [...] }` con `ofertas[]`.
 * - Modelo intermedio: `{ items: [...] }` con una oferta por `montoTotalNeto`.
 * - Modelo viejo: secciones fijas (`aereo`, `hotel`, `traslados`, `asistencia`,
 *   `extras[]`, `aereoSecundario[]`) → servicios con id estable.
 */
export function normalizarServicios(servicios, { pax = 1 } = {}) {
  if (!servicios) return [];

  if (Array.isArray(servicios.items)) {
    return servicios.items.map((item) => normalizarItem(item, { pax })).filter(Boolean);
  }

  const items = [];
  const contadores = {};

  const desdeSeccion = (tipo, data) => {
    if (!data || !data.activo) return;
    contadores[tipo] = (contadores[tipo] || 0) + 1;
    items.push(
      normalizarItem(
        {
          ...data,
          tipo,
          id: `srv-${tipo}-${contadores[tipo] - 1}`,
          proveedorId: proveedorIdDe(data.proveedor),
          proveedor: data.proveedor,
          claveLegacy: `${tipo}`
        },
        { pax }
      )
    );
  };

  desdeSeccion(TIPO_AEREO, servicios.aereo);
  desdeSeccion('hotel', servicios.hotel);
  desdeSeccion('traslados', servicios.traslados);
  desdeSeccion('asistencia', servicios.asistencia);

  (servicios.extras || []).forEach((extra) => {
    if (!extra || !extra.activo) return;
    contadores.extra = (contadores.extra || 0) + 1;
    items.push(
      normalizarItem(
        {
          ...extra,
          tipo: 'extra',
          id: `srv-extra-${contadores.extra - 1}`,
          proveedorId: proveedorIdDe(extra.proveedor),
          proveedor: extra.proveedor,
          claveLegacy: `extras:${extra.id}`
        },
        { pax }
      )
    );
  });

  (servicios.aereoSecundario || []).forEach((secundario, index) => {
    if (!secundario || !secundario.activo) return;
    contadores.aereo = (contadores.aereo || 0) + 1;
    items.push(
      normalizarItem(
        {
          ...secundario,
          tipo: TIPO_AEREO,
          id: `srv-aereo-${contadores.aereo - 1}`,
          proveedorId: proveedorIdDe(secundario.proveedor),
          proveedor: secundario.proveedor,
          claveLegacy: `aereoSecundario:${secundario.id || index}`
        },
        { pax }
      )
    );
  });

  return items;
}

/* ------------------------------------------------------------------ */
/* Totales                                                             */
/* ------------------------------------------------------------------ */

/** Servicios activos. */
export function serviciosActivos(items = []) {
  return (items || []).filter((item) => item && item.activo);
}

/** Costo real total (lo que se paga a los proveedores de compra). */
export function totalCostoItems(items = []) {
  return redondear(
    serviciosActivos(items).reduce((acc, item) => acc + costoCompraItem(item), 0)
  );
}

/** Costo total en el proveedor constructor del PDF (ej. Azabache con el vuelo más caro). */
export function totalCostoBasePresupuestoItems(items = []) {
  return redondear(
    serviciosActivos(items).reduce((acc, item) => acc + costoBasePresupuestoItem(item), 0)
  );
}

/** Ahorro total logrado al comprar servicios en un proveedor más económico (ej. vuelo en Aero). */
export function totalAhorroArbitrajeItems(items = []) {
  return redondear(
    serviciosActivos(items).reduce((acc, item) => acc + ahorroArbitrajeItem(item), 0)
  );
}

/**
 * Desglosa los importes por proveedor separando:
 * - cuánto se cotizó en cada proveedor (incluyendo referencias de constructor PDF), y
 * - cuánto se le debe pagar realmente a cada proveedor (ofertas marcadas como compra).
 */
export function desgloseCostosPorProveedor(items = []) {
  const mapa = new Map();

  serviciosActivos(items).forEach((item) => {
    const compra = ofertaCompraDe(item);
    const base = ofertaBasePresupuestoDe(item);

    (item.ofertas || []).forEach((oferta) => {
      const pid = proveedorIdDe(oferta.proveedorId || oferta.proveedor || 'sin-proveedor');
      const nombre = oferta.proveedor || nombreProveedorDe(pid) || 'Sin proveedor';
      if (!mapa.has(pid)) {
        mapa.set(pid, {
          proveedorId: pid,
          proveedor: nombre,
          totalCotizadoReferencia: 0,
          totalAPagarCompra: 0,
          cantidadCotizados: 0,
          cantidadComprados: 0,
          serviciosCompra: [],
          serviciosReferencia: []
        });
      }
      const entry = mapa.get(pid);
      const costo = redondear(Number(oferta.costo) || 0);
      entry.totalCotizadoReferencia = redondear(entry.totalCotizadoReferencia + costo);
      entry.cantidadCotizados += 1;

      if (compra && oferta.id === compra.id) {
        entry.totalAPagarCompra = redondear(entry.totalAPagarCompra + costo);
        entry.cantidadComprados += 1;
        entry.serviciosCompra.push({
          id: item.id,
          tipo: item.tipo,
          nombre: item.nombre || SECCION_LABEL[item.tipo] || item.tipo,
          costo,
          precioVenta: precioVentaItem(item)
        });
      } else if (base && oferta.id === base.id) {
        entry.serviciosReferencia.push({
          id: item.id,
          tipo: item.tipo,
          nombre: item.nombre || SECCION_LABEL[item.tipo] || item.tipo,
          costo
        });
      }
    });
  });

  return [...mapa.values()];
}

/** Precio de venta total al cliente. */
export function totalVentaItems(items = []) {
  return redondear(
    serviciosActivos(items).reduce((acc, item) => acc + precioVentaItem(item), 0)
  );
}

/** Ganancia real total (venta − costo de compra). */
export function totalGananciaItems(items = []) {
  return redondear(totalVentaItems(items) - totalCostoItems(items));
}

/** Margen sobre la venta, en porcentaje. */
export function margenVentaItems(items = []) {
  const venta = totalVentaItems(items);
  if (venta <= 0) return 0;
  return redondear((totalGananciaItems(items) / venta) * 100);
}

/**
 * Alias histórico: el "total neto" que usaban los lectores era el costo.
 * Se mantiene para no tocar dashboard, historial y operadores.
 */
export function totalNetoItems(items = []) {
  return totalCostoItems(items);
}

/** Servicios de un tipo. */
export function itemsPorTipo(items = [], tipo) {
  return (items || []).filter((item) => item && item.tipo === tipo);
}

/** Servicios que se compran a un proveedor. */
export function itemsPorProveedor(items = [], proveedorId) {
  const id = proveedorIdDe(proveedorId);
  return (items || []).filter(
    (item) => item && proveedorIdDe(item.proveedorId || proveedorCompraItem(item)) === id
  );
}

/** Costo real acumulado de un tipo. */
export function netoPorTipo(items = [], tipo) {
  return redondear(
    itemsPorTipo(items, tipo)
      .filter((item) => item.activo)
      .reduce((acc, item) => acc + costoCompraItem(item), 0)
  );
}

/** Venta acumulada de un tipo. */
export function ventaPorTipo(items = [], tipo) {
  return redondear(
    itemsPorTipo(items, tipo)
      .filter((item) => item.activo)
      .reduce((acc, item) => acc + precioVentaItem(item), 0)
  );
}
