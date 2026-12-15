// casosUsoReales.js - 5 casos de uso reales y coherentes bajo el modelo actual de JureFinance:
// 1. Venta 100% contado en USD (autofinanciada, Aero pagado)
// 2. Plan en 3 cuotas con adelanto de fondos de la agencia y recuperación parcial
// 3. Plan en 4 cuotas con cuota vencida (Europa multi-servicio)
// 4. Cliente repetitivo 1:N (2do viaje del mismo cliente) en ARS (multimoneda real)
// 5. Viaje familiar/corporativo recién cerrado con vencimiento Aero 16-22 Dic -> 30/12
import { calcularEdad } from '../services/clientesService';
import { normalizarItem } from '../services/serviciosService';
import { normalizarCaja, normalizarMovimientoCaja, crearTransferenciaEntreCajas } from '../services/cajaService';

export function construirCasosUsoReales() {
  const clientes = [
    {
      id: 'CLI-201',
      nombrePila: 'Lucía',
      apellido: 'Fernández',
      nombre: 'Lucía Fernández',
      documento: '32458910',
      fechaNacimiento: '1986-05-14',
      edad: calcularEdad('1986-05-14'),
      telefono: '+54 9 381 512-3401',
      email: 'lucia.fernandez@gmail.com',
      domicilio: 'Av. Aconquija 1420, Yerba Buena',
      observaciones: 'Cliente frecuente, prefiere pagos por transferencia.',
      estado: 'activo',
      fechaAlta: '2026-12-01',
      fechaModificacion: '2026-12-14'
    },
    {
      id: 'CLI-202',
      nombrePila: 'Martín',
      apellido: 'Gómez',
      nombre: 'Martín Gómez',
      documento: '29874123',
      fechaNacimiento: '1982-11-02',
      edad: calcularEdad('1982-11-02'),
      telefono: '+54 9 11 6234-8890',
      email: 'mgomez.arq@hotmail.com',
      domicilio: 'Av. Libertador 3250, CABA',
      observaciones: 'Viaja con familia (4 PAX).',
      estado: 'activo',
      fechaAlta: '2026-12-08',
      fechaModificacion: '2026-12-14'
    },
    {
      id: 'CLI-203',
      nombrePila: 'Carolina',
      apellido: 'Herrera',
      nombre: 'Carolina Herrera',
      documento: '35112044',
      fechaNacimiento: '1990-07-22',
      edad: calcularEdad('1990-07-22'),
      telefono: '+54 9 351 445-9912',
      email: 'caro.herrera90@gmail.com',
      domicilio: 'Bv. San Juan 450, Córdoba',
      observaciones: 'Circuito Europa en 4 cuotas.',
      estado: 'activo',
      fechaAlta: '2026-12-05',
      fechaModificacion: '2026-12-14'
    },
    {
      id: 'CLI-204',
      nombrePila: 'Federico',
      apellido: 'Paz',
      nombre: 'Federico Paz',
      documento: '27654321',
      fechaNacimiento: '1979-03-18',
      edad: calcularEdad('1979-03-18'),
      telefono: '+54 9 11 5890-1122',
      email: 'fpaz@estudio-paz.com.ar',
      domicilio: 'Suipacha 780, CABA',
      observaciones: 'Viaje familiar 4 PAX a Miami & Orlando.',
      estado: 'activo',
      fechaAlta: '2026-12-14',
      fechaModificacion: '2026-12-14'
    }
  ];

  const cajas = [
    normalizarCaja({
      id: 'CAJA-USD-EFECTIVO',
      nombre: 'Caja Efectivo USD',
      tipo: 'efectivo',
      moneda: 'USD',
      saldoInicial: 10000,
      fechaInicio: '2026-12-01',
      notas: 'Caja principal en dólares billete'
    }),
    normalizarCaja({
      id: 'CAJA-USD-BANCO',
      nombre: 'Banco Galicia USD',
      tipo: 'banco',
      moneda: 'USD',
      saldoInicial: 5000,
      fechaInicio: '2026-12-01',
      notas: 'Cuenta corriente en USD para cobros y pagos TTOO'
    }),
    normalizarCaja({
      id: 'CAJA-ARS-EFECTIVO',
      nombre: 'Caja Pesos ARS',
      tipo: 'efectivo',
      moneda: 'ARS',
      saldoInicial: 2500000,
      fechaInicio: '2026-12-01',
      notas: 'Caja operativa en pesos argentinos'
    })
  ];

  const cotizaciones = [
    // CASO 1: Venta 100% contado en USD (autofinanciada)
    {
      id: 'COT-2026-201',
      codigoTicket: 'TK-2026-201',
      clienteId: 'CLI-201',
      cliente: 'Lucía Fernández',
      dniCliente: '32458910',
      emailCliente: 'lucia.fernandez@gmail.com',
      telefonoCliente: '+54 9 381 512-3401',
      destino: 'Cancún - Riu Palace Las Américas',
      fechaViajeInicio: '2027-01-18',
      fechaViajeFin: '2027-01-25',
      fechaCotizacion: '2026-12-04',
      pax: 2,
      moneda: 'USD',
      estado: 'Pagada',
      totalNeto: 3600,
      precioVentaTotalManual: 4350,
      totalVenta: 4350,
      notas: 'Pago único acreditado por transferencia. Aéreo emitido 04/12.',
      servicios: {
        items: [
          normalizarItem({
            id: 'srv-201-aereo',
            tipo: 'aereo',
            nombre: 'Aerolíneas Argentinas · AR-1304',
            codigoServicio: 'AR-1304',
            aerolinea: 'Aerolíneas Argentinas',
            comentario: 'Tarifa Flex con valija en bodega',
            fechaEmision: '2026-12-04',
            reglaVencimiento: 'bsp',
            ofertas: [{ id: 'of-201-1', proveedorId: 'aero', proveedor: 'Aero', costo: 1850, vencimientoTTOO: '2026-12-14' }],
            ofertaCompraId: 'of-201-1'
          }),
          normalizarItem({
            id: 'srv-201-hotel',
            tipo: 'hotel',
            nombre: 'Riu Palace Las Américas 7 noches AI',
            fechaReserva: '2026-12-04',
            reglaVencimiento: 'semanaAntesViaje',
            diasAntesViaje: 7,
            ofertas: [{ id: 'of-201-2', proveedorId: 'azabache', proveedor: 'Azabache', costo: 1650, vencimientoTTOO: '2027-01-11' }],
            ofertaCompraId: 'of-201-2'
          }),
          normalizarItem({
            id: 'srv-201-asis',
            tipo: 'asistencia',
            nombre: 'Assist Card AC 60k (2 PAX)',
            fechaReserva: '2026-12-04',
            reglaVencimiento: 'semanaAntesViaje',
            diasAntesViaje: 7,
            ofertas: [{ id: 'of-201-3', proveedorId: 'azabache', proveedor: 'Azabache', costo: 100, vencimientoTTOO: '2027-01-11' }],
            ofertaCompraId: 'of-201-3'
          })
        ]
      }
    },

    // CASO 2: Plan en 3 cuotas + Adelanto de agencia + Recuperación parcial
    {
      id: 'COT-2026-202',
      codigoTicket: 'TK-2026-202',
      clienteId: 'CLI-202',
      cliente: 'Martín Gómez',
      dniCliente: '29874123',
      emailCliente: 'mgomez.arq@hotmail.com',
      telefonoCliente: '+54 9 11 6234-8890',
      destino: 'Punta Cana - Iberostar Selection Bávaro',
      fechaViajeInicio: '2027-02-10',
      fechaViajeFin: '2027-02-17',
      fechaCotizacion: '2026-12-09',
      pax: 4,
      moneda: 'USD',
      estado: 'Aceptada',
      totalNeto: 4800,
      precioVentaTotalManual: 5800,
      totalVenta: 5800,
      notas: 'Agencia adelantó el aéreo a Aero; recuperación en curso con cuotas.',
      servicios: {
        items: [
          normalizarItem({
            id: 'srv-202-aereo',
            tipo: 'aereo',
            nombre: 'Copa Airlines · CM-284',
            codigoServicio: 'CM-284',
            aerolinea: 'Copa Airlines',
            comentario: '4 pasajes EZE-PTY-PUJ',
            fechaEmision: '2026-12-09',
            reglaVencimiento: 'bsp',
            ofertas: [{ id: 'of-202-1', proveedorId: 'aero', proveedor: 'Aero', costo: 2600, vencimientoTTOO: '2026-12-21' }],
            ofertaCompraId: 'of-202-1'
          }),
          normalizarItem({
            id: 'srv-202-hotel',
            tipo: 'hotel',
            nombre: 'Iberostar Selection Bávaro 7 noches AI',
            fechaReserva: '2026-12-09',
            reglaVencimiento: 'semanaAntesViaje',
            diasAntesViaje: 7,
            ofertas: [{ id: 'of-202-2', proveedorId: 'azabache', proveedor: 'Azabache', costo: 1950, vencimientoTTOO: '2027-02-03' }],
            ofertaCompraId: 'of-202-2'
          }),
          normalizarItem({
            id: 'srv-202-auto',
            tipo: 'alquiler_autos',
            nombre: 'Auto SUV 7 días Aeropuerto PUJ',
            fechaReserva: '2026-12-09',
            reglaVencimiento: 'semanaAntesViaje',
            diasAntesViaje: 7,
            ofertas: [{ id: 'of-202-3', proveedorId: 'azabache', proveedor: 'Azabache', costo: 250, vencimientoTTOO: '2027-02-03' }],
            ofertaCompraId: 'of-202-3'
          })
        ]
      }
    },

    // CASO 3: Europa en 4 cuotas con Cuota 2 vencida
    {
      id: 'COT-2026-203',
      codigoTicket: 'TK-2026-203',
      clienteId: 'CLI-203',
      cliente: 'Carolina Herrera',
      dniCliente: '35112044',
      emailCliente: 'caro.herrera90@gmail.com',
      telefonoCliente: '+54 9 351 445-9912',
      destino: 'Madrid & Barcelona Circuito',
      fechaViajeInicio: '2027-01-22',
      fechaViajeFin: '2027-02-02',
      fechaCotizacion: '2026-12-05',
      pax: 1,
      moneda: 'USD',
      estado: 'Aceptada',
      totalNeto: 3150,
      precioVentaTotalManual: 3850,
      totalVenta: 3850,
      notas: 'Cuota 2 vencida el 11/12, pendiente de recordatorio.',
      servicios: {
        items: [
          normalizarItem({
            id: 'srv-203-aereo',
            tipo: 'aereo',
            nombre: 'Iberia · IB-6844',
            codigoServicio: 'IB-6844',
            aerolinea: 'Iberia',
            comentario: 'Vuelo directo EZE-MAD',
            fechaEmision: '2026-12-11',
            reglaVencimiento: 'bsp',
            ofertas: [{ id: 'of-203-1', proveedorId: 'aero', proveedor: 'Aero', costo: 1900, vencimientoTTOO: '2026-12-21' }],
            ofertaCompraId: 'of-203-1'
          }),
          normalizarItem({
            id: 'srv-203-hotel',
            tipo: 'hotel',
            nombre: 'Hoteles 4* Madrid/BCN con desayuno',
            fechaReserva: '2026-12-05',
            reglaVencimiento: 'semanaAntesViaje',
            diasAntesViaje: 7,
            ofertas: [{ id: 'of-203-2', proveedorId: 'price', proveedor: 'Priceagencies', costo: 1100, vencimientoTTOO: '2027-01-15' }],
            ofertaCompraId: 'of-203-2'
          }),
          normalizarItem({
            id: 'srv-203-asis',
            tipo: 'asistencia',
            nombre: 'Asistencia Schengen 30k EUR',
            fechaReserva: '2026-12-05',
            reglaVencimiento: 'semanaAntesViaje',
            diasAntesViaje: 7,
            ofertas: [{ id: 'of-203-3', proveedorId: 'price', proveedor: 'Priceagencies', costo: 150, vencimientoTTOO: '2027-01-15' }],
            ofertaCompraId: 'of-203-3'
          })
        ]
      }
    },

    // CASO 4: 2do viaje de Lucía Fernández (1:N) en ARS (Multimoneda)
    {
      id: 'COT-2026-204',
      codigoTicket: 'TK-2026-204',
      clienteId: 'CLI-201',
      cliente: 'Lucía Fernández',
      dniCliente: '32458910',
      emailCliente: 'lucia.fernandez@gmail.com',
      telefonoCliente: '+54 9 381 512-3401',
      destino: 'Bariloche - Llao Llao & Circuito Chico',
      fechaViajeInicio: '2027-03-05',
      fechaViajeFin: '2027-03-10',
      fechaCotizacion: '2026-12-14',
      pax: 2,
      moneda: 'ARS',
      estado: 'Aceptada',
      totalNeto: 1850000,
      precioVentaTotalManual: 2250000,
      totalVenta: 2250000,
      notas: 'Operación nacional en ARS. Cuota 1 vence hoy 14/12.',
      servicios: {
        items: [
          normalizarItem({
            id: 'srv-204-aereo',
            tipo: 'aereo',
            nombre: 'Aerolíneas Argentinas · AR-1682',
            codigoServicio: 'AR-1682',
            aerolinea: 'Aerolíneas Argentinas',
            comentario: 'Cabotaje TUC-AEP-BRC',
            fechaEmision: '2026-12-14',
            reglaVencimiento: 'bsp',
            ofertas: [{ id: 'of-204-1', proveedorId: 'aero', proveedor: 'Aero', costo: 650000, vencimientoTTOO: '2026-12-21' }],
            ofertaCompraId: 'of-204-1'
          }),
          normalizarItem({
            id: 'srv-204-hotel',
            tipo: 'hotel',
            nombre: 'Hotel Llao Llao 5 noches',
            fechaReserva: '2026-12-14',
            reglaVencimiento: 'semanaAntesViaje',
            diasAntesViaje: 7,
            ofertas: [{ id: 'of-204-2', proveedorId: 'toselli', proveedor: 'Toselli', costo: 1050000, vencimientoTTOO: '2027-02-26' }],
            ofertaCompraId: 'of-204-2'
          }),
          normalizarItem({
            id: 'srv-204-auto',
            tipo: 'alquiler_autos',
            nombre: 'Auto mediano 5 días BRC',
            fechaReserva: '2026-12-14',
            reglaVencimiento: 'semanaAntesViaje',
            diasAntesViaje: 7,
            ofertas: [{ id: 'of-204-3', proveedorId: 'toselli', proveedor: 'Toselli', costo: 150000, vencimientoTTOO: '2027-02-26' }],
            ofertaCompraId: 'of-204-3'
          })
        ]
      }
    },

    // CASO 5: Viaje familiar 4 PAX recién cerrado (Aero 16-22 Dic -> 30/12)
    {
      id: 'COT-2026-205',
      codigoTicket: 'TK-2026-205',
      clienteId: 'CLI-204',
      cliente: 'Federico Paz',
      dniCliente: '27654321',
      emailCliente: 'fpaz@estudio-paz.com.ar',
      telefonoCliente: '+54 9 11 5890-1122',
      destino: 'Miami & Orlando Parques (4 PAX)',
      fechaViajeInicio: '2027-01-28',
      fechaViajeFin: '2027-02-06',
      fechaCotizacion: '2026-12-14',
      pax: 4,
      moneda: 'USD',
      estado: 'Aceptada',
      totalNeto: 7400,
      precioVentaTotalManual: 8900,
      totalVenta: 8900,
      notas: 'Plan de cobros en 3 cuotas confirmado, sin pagos aún.',
      servicios: {
        items: [
          normalizarItem({
            id: 'srv-205-aereo',
            tipo: 'aereo',
            nombre: 'American Airlines · AA-908',
            codigoServicio: 'AA-908',
            aerolinea: 'American Airlines',
            comentario: 'Emisión programada 17/12 (bloque 16-22 Dic)',
            fechaEmision: '2026-12-17',
            reglaVencimiento: 'bsp',
            ofertas: [{ id: 'of-205-1', proveedorId: 'aero', proveedor: 'Aero', costo: 4200, vencimientoTTOO: '2026-12-30' }],
            ofertaCompraId: 'of-205-1'
          }),
          normalizarItem({
            id: 'srv-205-hotel',
            tipo: 'hotel',
            nombre: 'Universal Cabana Bay + Miami Beach',
            fechaReserva: '2026-12-14',
            reglaVencimiento: 'semanaAntesViaje',
            diasAntesViaje: 7,
            ofertas: [{ id: 'of-205-2', proveedorId: 'hoteldo', proveedor: 'HotelDo', costo: 2600, vencimientoTTOO: '2027-01-21' }],
            ofertaCompraId: 'of-205-2'
          }),
          normalizarItem({
            id: 'srv-205-auto',
            tipo: 'alquiler_autos',
            nombre: 'Minivan 7 plazas 9 días MCO/MIA',
            fechaReserva: '2026-12-14',
            reglaVencimiento: 'semanaAntesViaje',
            diasAntesViaje: 7,
            ofertas: [{ id: 'of-205-3', proveedorId: 'azabache', proveedor: 'Azabache', costo: 600, vencimientoTTOO: '2027-01-21' }],
            ofertaCompraId: 'of-205-3'
          })
        ]
      }
    }
  ];

  const planesCobro = [
    {
      id: 'PLAN-201',
      ventaId: 'COT-2026-201',
      clienteId: 'CLI-201',
      codigoTicket: 'TK-2026-201',
      clienteNombre: 'Lucía Fernández',
      destino: 'Cancún - Riu Palace Las Américas',
      totalVenta: 4350,
      moneda: 'USD',
      estado: 'confirmado',
      notas: 'Pago único al contado',
      cuotas: [
        {
          id: 'CUO-201-1',
          numero: 1,
          concepto: 'Pago único',
          observacion: 'Transferencia bancaria acreditada',
          importe: 4350,
          importeOriginal: 4350,
          fechaPactada: '2026-12-04',
          fechaOriginal: '2026-12-04',
          fechaVencimiento: '2026-12-04',
          estado: 'pagada',
          importeCobrado: 4350,
          saldoPendiente: 0
        }
      ]
    },
    {
      id: 'PLAN-202',
      ventaId: 'COT-2026-202',
      clienteId: 'CLI-202',
      codigoTicket: 'TK-2026-202',
      clienteNombre: 'Martín Gómez',
      destino: 'Punta Cana - Iberostar Selection Bávaro',
      totalVenta: 5800,
      moneda: 'USD',
      estado: 'confirmado',
      notas: '3 cuotas con recuperación de adelanto',
      cuotas: [
        {
          id: 'CUO-202-1',
          numero: 1,
          concepto: 'Cuota 1 · Anticipo',
          observacion: 'Seña inicial en efectivo',
          importe: 1600,
          importeOriginal: 1600,
          fechaPactada: '2026-12-10',
          fechaOriginal: '2026-12-10',
          fechaVencimiento: '2026-12-10',
          estado: 'pagada',
          importeCobrado: 1600,
          saldoPendiente: 0
        },
        {
          id: 'CUO-202-2',
          numero: 2,
          concepto: 'Cuota 2 · Refuerzo',
          observacion: 'Abonó 1000 a cuenta, resta 1100',
          importe: 2100,
          importeOriginal: 2100,
          fechaPactada: '2026-12-28',
          fechaOriginal: '2026-12-28',
          fechaVencimiento: '2026-12-28',
          estado: 'parcial',
          importeCobrado: 1000,
          saldoPendiente: 1100
        },
        {
          id: 'CUO-202-3',
          numero: 3,
          concepto: 'Cuota 3 · Saldo final',
          observacion: 'Antes de la salida del viaje',
          importe: 2100,
          importeOriginal: 2100,
          fechaPactada: '2027-01-25',
          fechaOriginal: '2027-01-25',
          fechaVencimiento: '2027-01-25',
          estado: 'pendiente',
          importeCobrado: 0,
          saldoPendiente: 2100
        }
      ]
    },
    {
      id: 'PLAN-203',
      ventaId: 'COT-2026-203',
      clienteId: 'CLI-203',
      codigoTicket: 'TK-2026-203',
      clienteNombre: 'Carolina Herrera',
      destino: 'Madrid & Barcelona Circuito',
      totalVenta: 3850,
      moneda: 'USD',
      estado: 'confirmado',
      notas: '4 cuotas Europa',
      cuotas: [
        {
          id: 'CUO-203-1',
          numero: 1,
          concepto: 'Cuota 1 · Seña',
          observacion: 'Reserva inicial',
          importe: 1000,
          importeOriginal: 1000,
          fechaPactada: '2026-12-05',
          fechaOriginal: '2026-12-05',
          fechaVencimiento: '2026-12-05',
          estado: 'pagada',
          importeCobrado: 1000,
          saldoPendiente: 0
        },
        {
          id: 'CUO-203-2',
          numero: 2,
          concepto: 'Cuota 2 · Refuerzo aéreo',
          observacion: 'Enviar recordatorio por WhatsApp',
          importe: 950,
          importeOriginal: 950,
          fechaPactada: '2026-12-11',
          fechaOriginal: '2026-12-11',
          fechaVencimiento: '2026-12-11',
          estado: 'vencida',
          importeCobrado: 0,
          saldoPendiente: 950
        },
        {
          id: 'CUO-203-3',
          numero: 3,
          concepto: 'Cuota 3 · Diciembre',
          observacion: 'Pago fin de mes',
          importe: 950,
          importeOriginal: 950,
          fechaPactada: '2026-12-26',
          fechaOriginal: '2026-12-26',
          fechaVencimiento: '2026-12-26',
          estado: 'pendiente',
          importeCobrado: 0,
          saldoPendiente: 950
        },
        {
          id: 'CUO-203-4',
          numero: 4,
          concepto: 'Cuota 4 · Saldo final',
          observacion: '10 días antes del viaje',
          importe: 950,
          importeOriginal: 950,
          fechaPactada: '2027-01-12',
          fechaOriginal: '2027-01-12',
          fechaVencimiento: '2027-01-12',
          estado: 'pendiente',
          importeCobrado: 0,
          saldoPendiente: 950
        }
      ]
    },
    {
      id: 'PLAN-204',
      ventaId: 'COT-2026-204',
      clienteId: 'CLI-201',
      codigoTicket: 'TK-2026-204',
      clienteNombre: 'Lucía Fernández',
      destino: 'Bariloche - Llao Llao & Circuito Chico',
      totalVenta: 2250000,
      moneda: 'ARS',
      estado: 'confirmado',
      notas: '2 cuotas en pesos',
      cuotas: [
        {
          id: 'CUO-204-1',
          numero: 1,
          concepto: 'Cuota 1 · Anticipo ARS',
          observacion: 'Vence hoy 14/12',
          importe: 1000000,
          importeOriginal: 1000000,
          fechaPactada: '2026-12-14',
          fechaOriginal: '2026-12-14',
          fechaVencimiento: '2026-12-14',
          estado: 'pendiente',
          importeCobrado: 0,
          saldoPendiente: 1000000
        },
        {
          id: 'CUO-204-2',
          numero: 2,
          concepto: 'Cuota 2 · Saldo ARS',
          observacion: 'Febrero 2027',
          importe: 1250000,
          importeOriginal: 1250000,
          fechaPactada: '2027-02-15',
          fechaOriginal: '2027-02-15',
          fechaVencimiento: '2027-02-15',
          estado: 'pendiente',
          importeCobrado: 0,
          saldoPendiente: 1250000
        }
      ]
    },
    {
      id: 'PLAN-205',
      ventaId: 'COT-2026-205',
      clienteId: 'CLI-204',
      codigoTicket: 'TK-2026-205',
      clienteNombre: 'Federico Paz',
      destino: 'Miami & Orlando Parques (4 PAX)',
      totalVenta: 8900,
      moneda: 'USD',
      estado: 'confirmado',
      notas: 'Cuota 1 cubre aéreo',
      cuotas: [
        {
          id: 'CUO-205-1',
          numero: 1,
          concepto: 'Cuota 1 · Cobertura aérea',
          observacion: 'Para emisión AA',
          importe: 4200,
          importeOriginal: 4200,
          fechaPactada: '2026-12-18',
          fechaOriginal: '2026-12-18',
          fechaVencimiento: '2026-12-18',
          estado: 'pendiente',
          importeCobrado: 0,
          saldoPendiente: 4200
        },
        {
          id: 'CUO-205-2',
          numero: 2,
          concepto: 'Cuota 2 · Enero',
          observacion: 'Hoteles Disney/Miami',
          importe: 2500,
          importeOriginal: 2500,
          fechaPactada: '2027-01-05',
          fechaOriginal: '2027-01-05',
          fechaVencimiento: '2027-01-05',
          estado: 'pendiente',
          importeCobrado: 0,
          saldoPendiente: 2500
        },
        {
          id: 'CUO-205-3',
          numero: 3,
          concepto: 'Cuota 3 · Saldo final',
          observacion: 'Previo al viaje',
          importe: 2200,
          importeOriginal: 2200,
          fechaPactada: '2027-01-19',
          fechaOriginal: '2027-01-19',
          fechaVencimiento: '2027-01-19',
          estado: 'pendiente',
          importeCobrado: 0,
          saldoPendiente: 2200
        }
      ]
    }
  ];

  const pagosClientes = [
    {
      id: 'PAG-201',
      grupoPagoId: 'GRP-201',
      numeroOperacion: 'REC-261204-001',
      clienteId: 'CLI-201',
      cliente: 'Lucía Fernández',
      cotizacionId: 'COT-2026-201',
      ventaId: 'COT-2026-201',
      cuotaId: 'CUO-201-1',
      cuotaConcepto: 'Pago único',
      monto: 4350,
      moneda: 'USD',
      fecha: '2026-12-04',
      medio: 'Transferencia',
      cajaId: 'CAJA-USD-BANCO',
      enCaja: true,
      nota: 'Transferencia Galicia USD'
    },
    {
      id: 'PAG-202A',
      grupoPagoId: 'GRP-202A',
      numeroOperacion: 'REC-261210-002',
      clienteId: 'CLI-202',
      cliente: 'Martín Gómez',
      cotizacionId: 'COT-2026-202',
      ventaId: 'COT-2026-202',
      cuotaId: 'CUO-202-1',
      cuotaConcepto: 'Cuota 1 · Anticipo',
      monto: 1600,
      moneda: 'USD',
      fecha: '2026-12-10',
      medio: 'Efectivo',
      cajaId: 'CAJA-USD-EFECTIVO',
      enCaja: true,
      nota: 'Anticipo en oficina'
    },
    {
      id: 'PAG-202B',
      grupoPagoId: 'GRP-202B',
      numeroOperacion: 'REC-261214-003',
      clienteId: 'CLI-202',
      cliente: 'Martín Gómez',
      cotizacionId: 'COT-2026-202',
      ventaId: 'COT-2026-202',
      cuotaId: 'CUO-202-2',
      cuotaConcepto: 'Cuota 2 · Refuerzo',
      monto: 1000,
      moneda: 'USD',
      fecha: '2026-12-14',
      medio: 'Efectivo',
      cajaId: 'CAJA-USD-EFECTIVO',
      enCaja: true,
      nota: 'Entrega parcial Cuota 2 (recupera adelanto Aero)',
      recuperacionesAdelanto: [{ pagoTTOOId: 'TTOO-202', monto: 1000 }]
    },
    {
      id: 'PAG-203',
      grupoPagoId: 'GRP-203',
      numeroOperacion: 'REC-261205-004',
      clienteId: 'CLI-203',
      cliente: 'Carolina Herrera',
      cotizacionId: 'COT-2026-203',
      ventaId: 'COT-2026-203',
      cuotaId: 'CUO-203-1',
      cuotaConcepto: 'Cuota 1 · Seña',
      monto: 1000,
      moneda: 'USD',
      fecha: '2026-12-05',
      medio: 'Transferencia',
      cajaId: 'CAJA-USD-BANCO',
      enCaja: true,
      nota: 'Seña reserva Europa'
    }
  ];

  const pagosTTOO = [
    {
      id: 'TTOO-201',
      clave: 'COT-2026-201::srv-201-aereo',
      cotizacionId: 'COT-2026-201',
      proveedor: 'Aero',
      concepto: 'Aerolíneas Argentinas · AR-1304',
      cliente: 'Lucía Fernández',
      monto: 1850,
      moneda: 'USD',
      fecha: '2026-12-14',
      medio: 'Transferencia',
      cajaId: 'CAJA-USD-BANCO',
      esAdelantoAgencia: false,
      nota: 'Liquidación período 01-07 Dic'
    },
    {
      id: 'TTOO-202',
      clave: 'COT-2026-202::srv-202-aereo',
      cotizacionId: 'COT-2026-202',
      proveedor: 'Aero',
      concepto: 'Copa Airlines · CM-284',
      cliente: 'Martín Gómez',
      monto: 2600,
      moneda: 'USD',
      fecha: '2026-12-12',
      medio: 'Transferencia',
      cajaId: 'CAJA-USD-BANCO',
      esAdelantoAgencia: true,
      nota: 'Adelanto de fondos propios de la agencia para asegurar emisión Copa'
    }
  ];

  const transferenciaInicial = crearTransferenciaEntreCajas({
    cajaOrigen: cajas[0],
    cajaDestino: cajas[1],
    monto: 1500,
    fecha: '2026-12-08',
    observacion: 'Fondeo banco para liquidación Aero',
    usuario: 'Operador'
  });

  const movimientosCaja = [
    normalizarMovimientoCaja({
      id: 'MOV-201',
      fecha: '2026-12-05',
      cajaId: 'CAJA-USD-BANCO',
      tipo: 'egreso',
      categoria: 'alquiler',
      concepto: 'Alquiler oficina comercial diciembre 2026',
      monto: 600,
      moneda: 'USD',
      medioPago: 'Transferencia',
      comprobante: 'FC-A-00412'
    }),
    normalizarMovimientoCaja({
      id: 'MOV-202',
      fecha: '2026-12-10',
      cajaId: 'CAJA-ARS-EFECTIVO',
      tipo: 'egreso',
      categoria: 'servicios',
      concepto: 'Internet fibra + telefonía oficina',
      monto: 45000,
      moneda: 'ARS',
      medioPago: 'Efectivo',
      comprobante: 'REC-FIB-8821'
    }),
    ...transferenciaInicial
  ];

  return {
    clientes,
    cajas,
    cotizaciones,
    planesCobro,
    pagosClientes,
    pagosTTOO,
    movimientosCaja
  };
}
