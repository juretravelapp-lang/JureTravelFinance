# JureFinance

Aplicación de gestión para la agencia de viajes **JureTravel**: cotización de
viajes, ventas, emisión de aéreos, cuentas a pagar a proveedores y sincronización
con Google Drive.

> ¿Buscás entender cómo trabaja la agencia y cómo lo modela la app?
> Ver **[docs/FLUJO_CLIENTE.md](docs/FLUJO_CLIENTE.md)**.

## Requisitos

- Node.js 20 o superior
- npm

## Puesta en marcha

```bash
npm install
npm run dev          # servidor de desarrollo (http://localhost:5173)
npm run build        # build de producción en dist/
npm run preview      # sirve el build
npm run lint              # oxlint
npm run test:modelo       # modelo de servicios y agenda de pagos
npm run test:ui           # render SSR del cotizador
npm run test:runtime      # pruebas de runtime
npm run test:cobros       # imputación multi-moneda y análisis del modal de cobros
npm run test:vista-cobros # render SSR de la vista de cobros
npm run test:ficha        # smoke test de la Ficha del Viaje (Chrome headless)
npm run test:sabanas      # smoke test del cotizador por sabanas (Chrome headless)
```

> Si `oxlint` o Vite fallan con `memory allocation ... failed`, ejecutalos con
> `npx oxlint --threads=1` (o cerrá otras apps: es un error de memoria del
> entorno, no del código).

## Módulos

| Módulo | Componente | Qué hace |
|---|---|---|
| Cotizador por sabanas | `src/components/Cotizador/Sabanas/CotizadorSabanas.jsx` | 4 pasos: sabana por TTOO (Aero solo vuelo) → armar el set a mano con precios y avisos → precio al cliente (fijo o %) → guardar. |
| Operadores | `src/components/Operadores/` | Alta/edición de proveedores (Aero, Price, Azabache…). |
| Configuración mensual | `src/components/Configuracion/ConfiguracionMensualView.jsx` | Bloques "día de emisión → fecha de pago" por proveedor y mes. |
| Cuentas a pagar | `src/components/Cobranzas/CalendarioPagosView.jsx` | Calendario de vencimientos + **liquidación por proveedor** y registro de pagos. |
| Cuentas a cobrar | `src/components/Cobranzas/CalendarioCobrosView.jsx` | Cobros a clientes derivados del precio de venta, agrupados por mes. |
| Historial | `src/components/Historial/HistorialView.jsx` | Cotizaciones guardadas; botón **Ver ficha** como acción principal. |
| Ficha del Viaje | `src/components/FichaViaje/FichaViaje.jsx` | Una sola pantalla del viaje: datos, cuánto se cobra y cuándo, pagos a proveedores y documentos en Drive. Se abre desde Historial, Cobros, Pagos, Dashboard y Drive. |
| Dashboard | `src/components/Dashboard/DashboardView.jsx` | Métricas de ganancias y cobros. |
| Drive | `src/components/DriveViewer/` | Expedientes por cliente sincronizados con Google Drive. |

## Arquitectura

```
src/
  App.jsx                  # estado central + sincronización
  components/              # vistas por módulo
  services/
    serviciosService.js    # servicios: precio de venta + ofertas de compra
    ttoService.js          # reglas de fechas de pago de los TTOO
    calendarioService.js   # obligaciones, pagos y liquidaciones por bloque
    driveService.js        # puente con Google Drive (Apps Script)
  config/storage.js        # claves de localStorage compartidas (una sola fuente)
  hooks/useModalA11y.js    # Escape, foco y aria-modal para los diálogos
  components/Cotizador/Sabanas/ # cotizador por sabanas de proveedores
  components/FichaViaje/   # vista 360° del viaje: datos, cobros, pagos y documentos
  components/Common/       # ConfirmDialog y modal de pago de bloque reutilizables
  data/initialData.js      # proveedores y datos de ejemplo
scripts/probarModelo.mjs   # pruebas del modelo y de la agenda (npm run test:modelo)
google-apps-script/        # Web App (conector v3.1) que habla con Drive
```

### Persistencia

- **localStorage** como caché local.
- **App.jsx** mantiene el estado central.
- **Google Apps Script** (`google-apps-script/Code.gs`, conector v3.1) sincroniza
  con Google Drive: carpetas por cliente + `jurefinance_db.json` y
  `jurefinance_tree.json`.
- La sincronización corre cada 60 s (o 5 min con conector viejo) y al recuperar
  el foco de la ventana.

### Modelo de servicios

El presupuesto que recibe el cliente se arma **fuera** de la app, con la
herramienta del proveedor (que ya aplica el markup). JureFinance es el registro
interno de los números reales.

Una cotización es una lista de **servicios** (`servicios.items[]`). Cada
servicio tiene:

- `precioVenta`: lo que paga el cliente (total del viaje, no por pax).
- `ofertas[]`: los costos cotizados por cada proveedor para ese mismo servicio
  (`costo`, `vencimientoTTOO`, `proveedor`).
- `ofertaCompraId`: con cuál de esas ofertas se compra realmente.

Así se puede vender con el presupuesto de un proveedor y comprar el servicio a
otro más barato, incluso gratis. La ganancia es
`Σ precioVenta − Σ costo de la oferta de compra`. Un costo 0 no genera
obligación de pago pero la venta sí suma a la ganancia.

`servicios.proveedores[]` guarda qué proveedores se tildaron en el paso 1 y
`normalizarServicios()` (en `serviciosService.js`) convierte al vuelo tanto el
modelo anterior (una oferta por línea) como las cotizaciones viejas con
secciones fijas.

### Modelo de pagos a proveedores

Los pagos **no** se guardan dentro de la cotización, sino como un *overlay*
(`pagosTTOO`) que se cruza con las obligaciones por `clave` en cada render. La
clave de una obligación es `${cotizacionId}::${itemId}`; para los pagos
registrados con el modelo anterior (`${cotizacionId}::${tipo}`) se mantiene un
alias, así que siguen imputando sin migración manual. Cada obligación se calcula
con el **proveedor de compra** y el **costo real** de la oferta elegida; los
costos 0 no generan pago. Los proveedores como **AERO** acumulan lo emitido en
un bloque y lo liquidan en una fecha; la solapa **"Liquidación por proveedor"**
agrupa las obligaciones por `proveedor + fecha de pago + moneda` y permite
**registrar un único pago del bloque** que se reparte (FIFO) entre los vuelos
que lo componen.

## Estado del proyecto

Roadmap en [docs/FLUJO_CLIENTE.md](docs/FLUJO_CLIENTE.md) §6. El cotizador por
pasos con precio de venta y costo real de compra está implementado, junto con el
resumen interno imprimible, el módulo de cobros a clientes, las liquidaciones
por bloque y las confirmaciones accesibles para borrados. Las claves de
almacenamiento están unificadas en `src/config/storage.js` (v2). Quedan como
mejoras pendientes un tarifario por ruta y una suite de tests unitarios con
Vitest para `ttoService` / `calendarioService`.

# JureTravelFinance
