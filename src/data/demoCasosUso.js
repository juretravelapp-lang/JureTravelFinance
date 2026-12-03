// demoCasosUso.js - Casos de uso realistas y completos para presentación y pruebas.
// Genera clientes, cotizaciones/paquetes (solo vuelo, solo hotel, vuelo+servicios,
// paquete completo, multidestino), planes de cobro (sin cuotas, 6 cuotas pendientes,
// 6 cuotas con 3 pagadas, cuotas vencidas/atrasadas, cuotas coincidentes en el mismo día),
// cobros registrados de clientes y pagos a proveedores.

import { hoyISO } from '../services/calendarioService';
import { generarCodigoTicket } from '../services/planCobroService';

function sumarDiasISO(baseISO, dias) {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d + dias);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function makeItem({ id, tipo, nombre, proveedorId, proveedor, costo, venta, fechaEmision = '', vencimientoTTOO = '' }) {
  const ofertaId = `of-${id}`;
  return {
    id,
    tipo,
    activo: true,
    nombre,
    proveedorId,
    proveedor,
    montoTotalNeto: costo,
    precioVenta: venta,
    vencimientoTTOO,
    fechaEmision,
    fechaReserva: fechaEmision,
    estadoReserva: 'Confirmada',
    politicaReembolso: tipo === 'aereo' ? 'NO REEM' : 'Reembolsable hasta vencimiento',
    ofertaCompraId: ofertaId,
    ofertas: [
      {
        id: ofertaId,
        proveedorId,
        proveedor,
        costo,
        esBasePresupuesto: true
      }
    ]
  };
}

function makeCuota(id, numero, concepto, importe, fecha, cobrado = 0) {
  const imp = Number(importe) || 0;
  const cob = Number(cobrado) || 0;
  const saldo = Math.max(0, imp - cob);
  return {
    id,
    numero,
    concepto,
    importe: imp,
    importeOriginal: imp,
    fechaPactada: fecha,
    fechaOriginal: fecha,
    fechaVencimiento: fecha,
    estado: saldo <= 0.005 ? 'pagada' : cob > 0 ? 'parcial' : 'pendiente',
    importeCobrado: cob,
    saldoPendiente: saldo,
    cuotaOriginalId: null,
    motivo: ''
  };
}

export function construirCasosUsoDemo(baseHoy = hoyISO()) {
  const hoy = baseHoy || hoyISO();

  const clientes = [
    { id: 'CLI-DEMO-01', nombre: 'MARÍA FERNANDA LÓPEZ', documento: '32.456.789', email: 'mflopez@email.com', telefono: '+54 9 381 555-0101', domicilio: 'San Martín 450, Tucumán', observaciones: 'Paquete completo 6 cuotas', estado: 'activo', fechaAlta: sumarDiasISO(hoy, -20), fechaModificacion: hoy },
    { id: 'CLI-DEMO-02', nombre: 'CARLOS EDUARDO GÓMEZ', documento: '29.876.543', email: 'cgomez@email.com', telefono: '+54 9 11 555-0202', domicilio: 'Av. Santa Fe 2100, CABA', observaciones: '6 cuotas con 3 ya pagadas', estado: 'activo', fechaAlta: sumarDiasISO(hoy, -75), fechaModificacion: hoy },
    { id: 'CLI-DEMO-03', nombre: 'LAURA BEATRIZ FERNÁNDEZ', documento: '34.112.233', email: 'lfernandez@email.com', telefono: '+54 9 351 555-0303', domicilio: 'Bv. Chacabuco 820, Córdoba', observaciones: 'Solo hotel · cuota atrasada', estado: 'activo', fechaAlta: sumarDiasISO(hoy, -95), fechaModificacion: hoy },
    { id: 'CLI-DEMO-04', nombre: 'JAVIER ALEJANDRO SÁNCHEZ', documento: '27.654.321', email: 'jsanchez@email.com', telefono: '+54 9 381 555-0404', domicilio: '25 de Mayo 180, Tucumán', observaciones: 'Solo vuelo · pago único', estado: 'activo', fechaAlta: sumarDiasISO(hoy, -10), fechaModificacion: hoy },
    { id: 'CLI-DEMO-05', nombre: 'SOFÍA VALENTINA TORRES', documento: '36.998.877', email: 'storres@email.com', telefono: '+54 9 11 555-0505', domicilio: 'Libertador 3400, CABA', observaciones: 'Multidestino Europa', estado: 'activo', fechaAlta: sumarDiasISO(hoy, -12), fechaModificacion: hoy },
    { id: 'CLI-DEMO-06', nombre: 'MARTÍN NICOLÁS DÍAZ', documento: '31.223.344', email: 'mdiaz@email.com', telefono: '+54 9 261 555-0606', domicilio: 'Aristides 510, Mendoza', observaciones: 'Hotel + Traslado', estado: 'activo', fechaAlta: sumarDiasISO(hoy, -8), fechaModificacion: hoy },
    { id: 'CLI-DEMO-07', nombre: 'VALENTINA MORALES', documento: '38.445.566', email: 'vmorales@email.com', telefono: '+54 9 381 555-0707', domicilio: 'Mate de Luna 1900, Tucumán', observaciones: 'Viaje 100% saldado', estado: 'activo', fechaAlta: sumarDiasISO(hoy, -60), fechaModificacion: hoy },
    { id: 'CLI-DEMO-08', nombre: 'DIEGO RAMÍREZ', documento: '28.334.455', email: 'dramirez@email.com', telefono: '+54 9 11 555-0808', domicilio: 'Corrientes 1250, CABA', observaciones: 'Solo vuelo · cliente y proveedor atrasados', estado: 'activo', fechaAlta: sumarDiasISO(hoy, -30), fechaModificacion: hoy }
  ];

  // 1. Paquete completo (Vuelo + Hotel + Traslado + Asistencia) · 6 cuotas pendientes (Cuota 1 vence HOY)
  const q1 = {
    id: 'COT-2026-101',
    codigoTicket: generarCodigoTicket('COT-2026-101'),
    clienteId: 'CLI-DEMO-01',
    cliente: 'MARÍA FERNANDA LÓPEZ',
    emailCliente: 'mflopez@email.com',
    telefonoCliente: '+54 9 381 555-0101',
    destino: 'Cancún All Inclusive (CUN)',
    fechaViajeInicio: sumarDiasISO(hoy, 45),
    fechaViajeFin: sumarDiasISO(hoy, 53),
    fechaCotizacion: sumarDiasISO(hoy, -5),
    fechaCobro: hoy,
    pax: 2,
    pasajeros: ['MARÍA FERNANDA LÓPEZ', 'LUCAS LÓPEZ'],
    moneda: 'USD',
    estado: 'Aceptada',
    totalNeto: 3950,
    totalVenta: 4800,
    precioVentaTotalManual: 4800,
    precioVentaRedondeadoXPax: 2400,
    gananciaRealTotal: 850,
    margenRealPct: 17.71,
    servicios: {
      proveedores: ['aero', 'azabache'],
      items: [
        makeItem({ id: 'it-101-aer', tipo: 'aereo', nombre: 'Aéreo BUE-CUN-BUE (Copa)', proveedorId: 'aero', proveedor: 'Aero', costo: 1900, venta: 2300, fechaEmision: sumarDiasISO(hoy, -3) }),
        makeItem({ id: 'it-101-hot', tipo: 'hotel', nombre: 'Riu Palace Las Américas 7n AI', proveedorId: 'azabache', proveedor: 'Azabache', costo: 1850, venta: 2250, vencimientoTTOO: sumarDiasISO(hoy, 35) }),
        makeItem({ id: 'it-101-trs', tipo: 'traslados', nombre: 'Traslado Privado Aeropuerto/Hotel', proveedorId: 'azabache', proveedor: 'Azabache', costo: 120, venta: 150, vencimientoTTOO: sumarDiasISO(hoy, 35) }),
        makeItem({ id: 'it-101-asi', tipo: 'asistencia', nombre: 'Asistencia Universal 60k x2', proveedorId: 'azabache', proveedor: 'Azabache', costo: 80, venta: 100, vencimientoTTOO: sumarDiasISO(hoy, 35) })
      ]
    },
    notas: 'Paquete completo en 6 cuotas iguales. Cuota 1 vence hoy.'
  };

  // 2. Vuelo + Servicios (Traslado + Asistencia) · 6 cuotas con 3 ya pagadas
  const q2 = {
    id: 'COT-2026-102',
    codigoTicket: generarCodigoTicket('COT-2026-102'),
    clienteId: 'CLI-DEMO-02',
    cliente: 'CARLOS EDUARDO GÓMEZ',
    emailCliente: 'cgomez@email.com',
    telefonoCliente: '+54 9 11 555-0202',
    destino: 'Miami Express (MIA) · Vuelo + Servicios',
    fechaViajeInicio: sumarDiasISO(hoy, 38),
    fechaViajeFin: sumarDiasISO(hoy, 45),
    fechaCotizacion: sumarDiasISO(hoy, -65),
    fechaCobro: sumarDiasISO(hoy, 5),
    pax: 2,
    pasajeros: ['CARLOS EDUARDO GÓMEZ', 'ANA GÓMEZ'],
    moneda: 'USD',
    estado: 'Aceptada',
    totalNeto: 2950,
    totalVenta: 3600,
    precioVentaTotalManual: 3600,
    precioVentaRedondeadoXPax: 1800,
    gananciaRealTotal: 650,
    margenRealPct: 18.06,
    servicios: {
      proveedores: ['aero', 'price'],
      items: [
        makeItem({ id: 'it-102-aer', tipo: 'aereo', nombre: 'Vuelo Directo AA BUE-MIA', proveedorId: 'aero', proveedor: 'Aero', costo: 2200, venta: 2680, fechaEmision: sumarDiasISO(hoy, -12), vencimientoTTOO: sumarDiasISO(hoy, 4) }),
        makeItem({ id: 'it-102-trs', tipo: 'traslados', nombre: 'Traslado Privado MIA Airport', proveedorId: 'price', proveedor: 'Priceagencies', costo: 550, venta: 670, vencimientoTTOO: sumarDiasISO(hoy, 28) }),
        makeItem({ id: 'it-102-asi', tipo: 'asistencia', nombre: 'Asistencia Médica USA 150k x2', proveedorId: 'price', proveedor: 'Priceagencies', costo: 200, venta: 250, vencimientoTTOO: sumarDiasISO(hoy, 28) })
      ]
    },
    notas: 'Vuelo y servicios en 6 cuotas: 3 cuotas ya cobradas, Cuota 4 vence en 5 días.'
  };

  // 3. Solo Hotel · 6 cuotas (4 pagadas, 1 atrasada hace 3 días, 1 futura)
  const q3 = {
    id: 'COT-2026-103',
    codigoTicket: generarCodigoTicket('COT-2026-103'),
    clienteId: 'CLI-DEMO-03',
    cliente: 'LAURA BEATRIZ FERNÁNDEZ',
    emailCliente: 'lfernandez@email.com',
    telefonoCliente: '+54 9 351 555-0303',
    destino: 'Punta Cana · Solo Hotel Riu Palace',
    fechaViajeInicio: sumarDiasISO(hoy, 32),
    fechaViajeFin: sumarDiasISO(hoy, 39),
    fechaCotizacion: sumarDiasISO(hoy, -92),
    fechaCobro: sumarDiasISO(hoy, -3),
    pax: 3,
    pasajeros: ['LAURA BEATRIZ FERNÁNDEZ', 'MATEO RUIZ', 'CAMILA RUIZ'],
    moneda: 'USD',
    estado: 'Aceptada',
    totalNeto: 2450,
    totalVenta: 3000,
    precioVentaTotalManual: 3000,
    precioVentaRedondeadoXPax: 1000,
    gananciaRealTotal: 550,
    margenRealPct: 18.33,
    servicios: {
      proveedores: ['riupro'],
      items: [
        makeItem({ id: 'it-103-hot', tipo: 'hotel', nombre: 'Riu Palace Bavaro 7n AI Triple', proveedorId: 'riupro', proveedor: 'Riupro', costo: 2450, venta: 3000, vencimientoTTOO: sumarDiasISO(hoy, 15) })
      ]
    },
    notas: 'Solo hotel en 6 cuotas. Cuota 5 atrasada hace 3 días.'
  };

  // 4. Solo Vuelo · Sin cuotas (pago único), vence HOY
  const q4 = {
    id: 'COT-2026-104',
    codigoTicket: generarCodigoTicket('COT-2026-104'),
    clienteId: 'CLI-DEMO-04',
    cliente: 'JAVIER ALEJANDRO SÁNCHEZ',
    emailCliente: 'jsanchez@email.com',
    telefonoCliente: '+54 9 381 555-0404',
    destino: 'Madrid Directo (MAD) · Solo Aéreo',
    fechaViajeInicio: sumarDiasISO(hoy, 20),
    fechaViajeFin: sumarDiasISO(hoy, 34),
    fechaCotizacion: sumarDiasISO(hoy, -4),
    fechaCobro: hoy,
    pax: 2,
    pasajeros: ['JAVIER ALEJANDRO SÁNCHEZ', 'PAULA SÁNCHEZ'],
    moneda: 'USD',
    estado: 'Aceptada',
    totalNeto: 2500,
    totalVenta: 3000,
    precioVentaTotalManual: 3000,
    precioVentaRedondeadoXPax: 1500,
    gananciaRealTotal: 500,
    margenRealPct: 16.67,
    servicios: {
      proveedores: ['aero'],
      items: [
        makeItem({ id: 'it-104-aer', tipo: 'aereo', nombre: 'Aéreo Iberia BUE-MAD-BUE x2', proveedorId: 'aero', proveedor: 'Aero', costo: 2500, venta: 3000, fechaEmision: sumarDiasISO(hoy, -2), vencimientoTTOO: sumarDiasISO(hoy, 8) })
      ]
    },
    notas: 'Solo aéreo sin plan de cuotas (pago único).'
  };

  // 5. Vuelo + Hotel (Multidestino) · Cuota 1 en +10 días por US$ 3.000
  const q5 = {
    id: 'COT-2026-105',
    codigoTicket: generarCodigoTicket('COT-2026-105'),
    clienteId: 'CLI-DEMO-05',
    cliente: 'SOFÍA VALENTINA TORRES',
    emailCliente: 'storres@email.com',
    telefonoCliente: '+54 9 11 555-0505',
    destino: 'Europa Multidestino · Madrid + Barcelona',
    fechaViajeInicio: sumarDiasISO(hoy, 55),
    fechaViajeFin: sumarDiasISO(hoy, 69),
    fechaCotizacion: sumarDiasISO(hoy, -7),
    fechaCobro: sumarDiasISO(hoy, 10),
    pax: 2,
    pasajeros: ['SOFÍA VALENTINA TORRES', 'TOMÁS VEGA'],
    moneda: 'USD',
    estado: 'Aceptada',
    totalNeto: 4950,
    totalVenta: 6000,
    precioVentaTotalManual: 6000,
    precioVentaRedondeadoXPax: 3000,
    gananciaRealTotal: 1050,
    margenRealPct: 17.5,
    servicios: {
      proveedores: ['aero', 'hoteldo'],
      items: [
        makeItem({ id: 'it-105-aer', tipo: 'aereo', nombre: 'Aéreo Multidestino BUE-MAD / BCN-BUE', proveedorId: 'aero', proveedor: 'Aero', costo: 2400, venta: 2900, fechaEmision: hoy, vencimientoTTOO: sumarDiasISO(hoy, 12) }),
        makeItem({ id: 'it-105-hot', tipo: 'hotel', nombre: 'Hoteles Madrid 6n + Barcelona 6n', proveedorId: 'hoteldo', proveedor: 'HotelDo', costo: 2550, venta: 3100, vencimientoTTOO: sumarDiasISO(hoy, 45) })
      ]
    },
    notas: 'Multidestino en 2 cuotas de US$ 3.000. Cuota 1 coincide dentro de 10 días.'
  };

  // 6. Hotel + Traslado · Cuota 1 también en +10 días por US$ 3.000 (suma US$ 6.000 ese día en el calendario)
  const q6 = {
    id: 'COT-2026-106',
    codigoTicket: generarCodigoTicket('COT-2026-106'),
    clienteId: 'CLI-DEMO-06',
    cliente: 'MARTÍN NICOLÁS DÍAZ',
    emailCliente: 'mdiaz@email.com',
    telefonoCliente: '+54 9 261 555-0606',
    destino: 'Bariloche Nieve · Hotel + Traslado',
    fechaViajeInicio: sumarDiasISO(hoy, 40),
    fechaViajeFin: sumarDiasISO(hoy, 47),
    fechaCotizacion: sumarDiasISO(hoy, -6),
    fechaCobro: sumarDiasISO(hoy, 10),
    pax: 4,
    pasajeros: ['MARTÍN NICOLÁS DÍAZ', 'CLARA DÍAZ', 'SOFÍA DÍAZ', 'JUAN DÍAZ'],
    moneda: 'USD',
    estado: 'Aceptada',
    totalNeto: 3450,
    totalVenta: 4200,
    precioVentaTotalManual: 4200,
    precioVentaRedondeadoXPax: 1050,
    gananciaRealTotal: 750,
    margenRealPct: 17.86,
    servicios: {
      proveedores: ['azabache'],
      items: [
        makeItem({ id: 'it-106-hot', tipo: 'hotel', nombre: 'Hotel Llao Llao / Catedral 7n x4', proveedorId: 'azabache', proveedor: 'Azabache', costo: 3150, venta: 3820, vencimientoTTOO: sumarDiasISO(hoy, 30) }),
        makeItem({ id: 'it-106-trs', tipo: 'traslados', nombre: 'Traslados privados BRC in/out', proveedorId: 'azabache', proveedor: 'Azabache', costo: 300, venta: 380, vencimientoTTOO: sumarDiasISO(hoy, 30) })
      ]
    },
    notas: 'Hotel + traslado. Cuota 1 coincide dentro de 10 días por US$ 3.000.'
  };

  // 7. Paquete Completo · 100% Pagado
  const q7 = {
    id: 'COT-2026-107',
    codigoTicket: generarCodigoTicket('COT-2026-107'),
    clienteId: 'CLI-DEMO-07',
    cliente: 'VALENTINA MORALES',
    emailCliente: 'vmorales@email.com',
    telefonoCliente: '+54 9 381 555-0707',
    destino: 'Río de Janeiro · Copacabana',
    fechaViajeInicio: sumarDiasISO(hoy, 14),
    fechaViajeFin: sumarDiasISO(hoy, 21),
    fechaCotizacion: sumarDiasISO(hoy, -58),
    fechaCobro: sumarDiasISO(hoy, -5),
    pax: 2,
    pasajeros: ['VALENTINA MORALES', 'JOAQUÍN PAZ'],
    moneda: 'USD',
    estado: 'Pagada',
    totalNeto: 2150,
    totalVenta: 2600,
    precioVentaTotalManual: 2600,
    precioVentaRedondeadoXPax: 1300,
    gananciaRealTotal: 450,
    margenRealPct: 17.31,
    servicios: {
      proveedores: ['aero', 'meliapro'],
      items: [
        makeItem({ id: 'it-107-aer', tipo: 'aereo', nombre: 'Aéreo BUE-GIG-BUE Gol x2', proveedorId: 'aero', proveedor: 'Aero', costo: 1100, venta: 1320, fechaEmision: sumarDiasISO(hoy, -45), vencimientoTTOO: sumarDiasISO(hoy, -30) }),
        makeItem({ id: 'it-107-hot', tipo: 'hotel', nombre: 'Meliá Copacabana 6n c/ Desayuno', proveedorId: 'meliapro', proveedor: 'Meliapro', costo: 1050, venta: 1280, vencimientoTTOO: sumarDiasISO(hoy, 7) })
      ]
    },
    notas: 'Paquete saldado completamente en 3 cuotas.'
  };

  // 8. Solo Vuelo · Cuota atrasada (hace 12 días) y vencimiento proveedor atrasado (hace 5 días)
  const q8 = {
    id: 'COT-2026-108',
    codigoTicket: generarCodigoTicket('COT-2026-108'),
    clienteId: 'CLI-DEMO-08',
    cliente: 'DIEGO RAMÍREZ',
    emailCliente: 'dramirez@email.com',
    telefonoCliente: '+54 9 11 555-0808',
    destino: 'Santiago de Chile (SCL) · Solo Aéreo',
    fechaViajeInicio: sumarDiasISO(hoy, 22),
    fechaViajeFin: sumarDiasISO(hoy, 26),
    fechaCotizacion: sumarDiasISO(hoy, -28),
    fechaCobro: sumarDiasISO(hoy, -12),
    pax: 1,
    pasajeros: ['DIEGO RAMÍREZ'],
    moneda: 'USD',
    estado: 'Aceptada',
    totalNeto: 780,
    totalVenta: 950,
    precioVentaTotalManual: 950,
    precioVentaRedondeadoXPax: 950,
    gananciaRealTotal: 170,
    margenRealPct: 17.89,
    servicios: {
      proveedores: ['aero'],
      items: [
        makeItem({ id: 'it-108-aer', tipo: 'aereo', nombre: 'Aéreo LATAM BUE-SCL-BUE', proveedorId: 'aero', proveedor: 'Aero', costo: 780, venta: 950, fechaEmision: sumarDiasISO(hoy, -20), vencimientoTTOO: sumarDiasISO(hoy, -5) })
      ]
    },
    notas: 'Cuota 1 atrasada hace 12 días y pago a Aero vencido hace 5 días.'
  };

  const cotizaciones = [q1, q2, q3, q4, q5, q6, q7, q8];

  // Planes de cobro (q4 intencionalmente SIN plan para mostrar pago único)
  const planesCobro = [
    {
      id: 'PLAN-DEMO-101',
      ventaId: q1.id,
      clienteId: q1.clienteId,
      codigoTicket: q1.codigoTicket,
      clienteNombre: q1.cliente,
      destino: q1.destino,
      notas: '6 cuotas iguales. Cuota 1 vence hoy.',
      totalVenta: 4800,
      moneda: 'USD',
      created: new Date().toISOString(),
      cuotas: [
        makeCuota('CUO-101-1', 1, 'Cuota 1', 800, hoy),
        makeCuota('CUO-101-2', 2, 'Cuota 2', 800, sumarDiasISO(hoy, 30)),
        makeCuota('CUO-101-3', 3, 'Cuota 3', 800, sumarDiasISO(hoy, 60)),
        makeCuota('CUO-101-4', 4, 'Cuota 4', 800, sumarDiasISO(hoy, 90)),
        makeCuota('CUO-101-5', 5, 'Cuota 5', 800, sumarDiasISO(hoy, 120)),
        makeCuota('CUO-101-6', 6, 'Cuota 6', 800, sumarDiasISO(hoy, 150))
      ]
    },
    {
      id: 'PLAN-DEMO-102',
      ventaId: q2.id,
      clienteId: q2.clienteId,
      codigoTicket: q2.codigoTicket,
      clienteNombre: q2.cliente,
      destino: q2.destino,
      notas: '6 cuotas: 3 ya cobradas y 3 pendientes.',
      totalVenta: 3600,
      moneda: 'USD',
      created: new Date().toISOString(),
      cuotas: [
        makeCuota('CUO-102-1', 1, 'Cuota 1', 600, sumarDiasISO(hoy, -55), 600),
        makeCuota('CUO-102-2', 2, 'Cuota 2', 600, sumarDiasISO(hoy, -25), 600),
        makeCuota('CUO-102-3', 3, 'Cuota 3', 600, sumarDiasISO(hoy, -5), 600),
        makeCuota('CUO-102-4', 4, 'Cuota 4', 600, sumarDiasISO(hoy, 5)),
        makeCuota('CUO-102-5', 5, 'Cuota 5', 600, sumarDiasISO(hoy, 35)),
        makeCuota('CUO-102-6', 6, 'Cuota 6', 600, sumarDiasISO(hoy, 65))
      ]
    },
    {
      id: 'PLAN-DEMO-103',
      ventaId: q3.id,
      clienteId: q3.clienteId,
      codigoTicket: q3.codigoTicket,
      clienteNombre: q3.cliente,
      destino: q3.destino,
      notas: '6 cuotas: 4 pagadas, Cuota 5 vencida hace 3 días.',
      totalVenta: 3000,
      moneda: 'USD',
      created: new Date().toISOString(),
      cuotas: [
        makeCuota('CUO-103-1', 1, 'Cuota 1', 500, sumarDiasISO(hoy, -85), 500),
        makeCuota('CUO-103-2', 2, 'Cuota 2', 500, sumarDiasISO(hoy, -60), 500),
        makeCuota('CUO-103-3', 3, 'Cuota 3', 500, sumarDiasISO(hoy, -35), 500),
        makeCuota('CUO-103-4', 4, 'Cuota 4', 500, sumarDiasISO(hoy, -18), 500),
        makeCuota('CUO-103-5', 5, 'Cuota 5', 500, sumarDiasISO(hoy, -3)),
        makeCuota('CUO-103-6', 6, 'Cuota 6', 500, sumarDiasISO(hoy, 27))
      ]
    },
    {
      id: 'PLAN-DEMO-105',
      ventaId: q5.id,
      clienteId: q5.clienteId,
      codigoTicket: q5.codigoTicket,
      clienteNombre: q5.cliente,
      destino: q5.destino,
      notas: '2 cuotas de US$ 3.000.',
      totalVenta: 6000,
      moneda: 'USD',
      created: new Date().toISOString(),
      cuotas: [
        makeCuota('CUO-105-1', 1, 'Cuota 1 (Seña)', 3000, sumarDiasISO(hoy, 10)),
        makeCuota('CUO-105-2', 2, 'Cuota 2 (Saldo)', 3000, sumarDiasISO(hoy, 40))
      ]
    },
    {
      id: 'PLAN-DEMO-106',
      ventaId: q6.id,
      clienteId: q6.clienteId,
      codigoTicket: q6.codigoTicket,
      clienteNombre: q6.cliente,
      destino: q6.destino,
      notas: '2 cuotas: Cuota 1 coincide dentro de 10 días con Sofía Torres.',
      totalVenta: 4200,
      moneda: 'USD',
      created: new Date().toISOString(),
      cuotas: [
        makeCuota('CUO-106-1', 1, 'Cuota 1', 3000, sumarDiasISO(hoy, 10)),
        makeCuota('CUO-106-2', 2, 'Cuota 2', 1200, sumarDiasISO(hoy, 25))
      ]
    },
    {
      id: 'PLAN-DEMO-107',
      ventaId: q7.id,
      clienteId: q7.clienteId,
      codigoTicket: q7.codigoTicket,
      clienteNombre: q7.cliente,
      destino: q7.destino,
      notas: '3 cuotas saldadas al 100%.',
      totalVenta: 2600,
      moneda: 'USD',
      created: new Date().toISOString(),
      cuotas: [
        makeCuota('CUO-107-1', 1, 'Cuota 1', 900, sumarDiasISO(hoy, -50), 900),
        makeCuota('CUO-107-2', 2, 'Cuota 2', 900, sumarDiasISO(hoy, -25), 900),
        makeCuota('CUO-107-3', 3, 'Cuota 3', 800, sumarDiasISO(hoy, -5), 800)
      ]
    },
    {
      id: 'PLAN-DEMO-108',
      ventaId: q8.id,
      clienteId: q8.clienteId,
      codigoTicket: q8.codigoTicket,
      clienteNombre: q8.cliente,
      destino: q8.destino,
      notas: '2 cuotas: Cuota 1 atrasada hace 12 días.',
      totalVenta: 950,
      moneda: 'USD',
      created: new Date().toISOString(),
      cuotas: [
        makeCuota('CUO-108-1', 1, 'Cuota 1', 475, sumarDiasISO(hoy, -12)),
        makeCuota('CUO-108-2', 2, 'Cuota 2', 475, sumarDiasISO(hoy, 18))
      ]
    }
  ];

  // Cobros reales registrados de clientes vinculados por ventaId, cuotaId, clienteId y codigoTicket
  const pagosClientes = [
    { id: 'COB-102-1', clienteId: q2.clienteId, cliente: q2.cliente, cotizacionId: q2.id, ventaId: q2.id, codigoTicket: q2.codigoTicket, cuotaId: 'CUO-102-1', cuotaConcepto: 'Cuota 1', monto: 600, moneda: 'USD', equivalente: 0, fecha: sumarDiasISO(hoy, -55), medio: 'Transferencia', numeroOperacion: 'OP-1021', nota: 'Pago Cuota 1', enCaja: true, tipo: 'paquete', grupoPagoId: 'GRP-1021' },
    { id: 'COB-102-2', clienteId: q2.clienteId, cliente: q2.cliente, cotizacionId: q2.id, ventaId: q2.id, codigoTicket: q2.codigoTicket, cuotaId: 'CUO-102-2', cuotaConcepto: 'Cuota 2', monto: 600, moneda: 'USD', equivalente: 0, fecha: sumarDiasISO(hoy, -25), medio: 'Transferencia', numeroOperacion: 'OP-1022', nota: 'Pago Cuota 2', enCaja: true, tipo: 'paquete', grupoPagoId: 'GRP-1022' },
    { id: 'COB-102-3', clienteId: q2.clienteId, cliente: q2.cliente, cotizacionId: q2.id, ventaId: q2.id, codigoTicket: q2.codigoTicket, cuotaId: 'CUO-102-3', cuotaConcepto: 'Cuota 3', monto: 600, moneda: 'USD', equivalente: 0, fecha: sumarDiasISO(hoy, -5), medio: 'Efectivo', numeroOperacion: 'OP-1023', nota: 'Pago Cuota 3', enCaja: true, tipo: 'paquete', grupoPagoId: 'GRP-1023' },

    { id: 'COB-103-1', clienteId: q3.clienteId, cliente: q3.cliente, cotizacionId: q3.id, ventaId: q3.id, codigoTicket: q3.codigoTicket, cuotaId: 'CUO-103-1', cuotaConcepto: 'Cuota 1', monto: 500, moneda: 'USD', equivalente: 0, fecha: sumarDiasISO(hoy, -85), medio: 'Transferencia', numeroOperacion: 'OP-1031', nota: 'Pago Cuota 1', enCaja: true, tipo: 'paquete', grupoPagoId: 'GRP-1031' },
    { id: 'COB-103-2', clienteId: q3.clienteId, cliente: q3.cliente, cotizacionId: q3.id, ventaId: q3.id, codigoTicket: q3.codigoTicket, cuotaId: 'CUO-103-2', cuotaConcepto: 'Cuota 2', monto: 500, moneda: 'USD', equivalente: 0, fecha: sumarDiasISO(hoy, -60), medio: 'Transferencia', numeroOperacion: 'OP-1032', nota: 'Pago Cuota 2', enCaja: true, tipo: 'paquete', grupoPagoId: 'GRP-1032' },
    { id: 'COB-103-3', clienteId: q3.clienteId, cliente: q3.cliente, cotizacionId: q3.id, ventaId: q3.id, codigoTicket: q3.codigoTicket, cuotaId: 'CUO-103-3', cuotaConcepto: 'Cuota 3', monto: 500, moneda: 'USD', equivalente: 0, fecha: sumarDiasISO(hoy, -35), medio: 'Efectivo', numeroOperacion: 'OP-1033', nota: 'Pago Cuota 3', enCaja: true, tipo: 'paquete', grupoPagoId: 'GRP-1033' },
    { id: 'COB-103-4', clienteId: q3.clienteId, cliente: q3.cliente, cotizacionId: q3.id, ventaId: q3.id, codigoTicket: q3.codigoTicket, cuotaId: 'CUO-103-4', cuotaConcepto: 'Cuota 4', monto: 500, moneda: 'USD', equivalente: 0, fecha: sumarDiasISO(hoy, -18), medio: 'Transferencia', numeroOperacion: 'OP-1034', nota: 'Pago Cuota 4', enCaja: true, tipo: 'paquete', grupoPagoId: 'GRP-1034' },

    { id: 'COB-107-1', clienteId: q7.clienteId, cliente: q7.cliente, cotizacionId: q7.id, ventaId: q7.id, codigoTicket: q7.codigoTicket, cuotaId: 'CUO-107-1', cuotaConcepto: 'Cuota 1', monto: 900, moneda: 'USD', equivalente: 0, fecha: sumarDiasISO(hoy, -50), medio: 'Transferencia', numeroOperacion: 'OP-1071', nota: 'Seña Río', enCaja: true, tipo: 'paquete', grupoPagoId: 'GRP-1071' },
    { id: 'COB-107-2', clienteId: q7.clienteId, cliente: q7.cliente, cotizacionId: q7.id, ventaId: q7.id, codigoTicket: q7.codigoTicket, cuotaId: 'CUO-107-2', cuotaConcepto: 'Cuota 2', monto: 900, moneda: 'USD', equivalente: 0, fecha: sumarDiasISO(hoy, -25), medio: 'Transferencia', numeroOperacion: 'OP-1072', nota: 'Cuota 2 Río', enCaja: true, tipo: 'paquete', grupoPagoId: 'GRP-1072' },
    { id: 'COB-107-3', clienteId: q7.clienteId, cliente: q7.cliente, cotizacionId: q7.id, ventaId: q7.id, codigoTicket: q7.codigoTicket, cuotaId: 'CUO-107-3', cuotaConcepto: 'Cuota 3', monto: 800, moneda: 'USD', equivalente: 0, fecha: sumarDiasISO(hoy, -5), medio: 'Efectivo', numeroOperacion: 'OP-1073', nota: 'Saldo final Río', enCaja: true, tipo: 'paquete', grupoPagoId: 'GRP-1073' }
  ];

  // Pagos a proveedores registrados (parcial + pagado)
  const pagosTTOO = [
    { id: 'PTTOO-107-1', clave: `${q7.id}::it-107-aer`, cotizacionId: q7.id, proveedor: 'Aero', concepto: 'Aéreo BUE-GIG-BUE Gol x2', monto: 1100, moneda: 'USD', fecha: sumarDiasISO(hoy, -30), medio: 'Transferencia', nota: 'Liquidación BSP cancelada' },
    { id: 'PTTOO-102-1', clave: `${q2.id}::it-102-aer`, cotizacionId: q2.id, proveedor: 'Aero', concepto: 'Vuelo Directo AA BUE-MIA', monto: 1200, moneda: 'USD', fecha: sumarDiasISO(hoy, -5), medio: 'Transferencia', nota: 'Pago parcial a cuenta Aero' }
  ];

  return {
    clientes,
    cotizaciones,
    planesCobro,
    pagosClientes,
    pagosTTOO
  };
}
