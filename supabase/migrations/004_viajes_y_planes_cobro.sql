-- 004_viajes_y_planes_cobro.sql - Viajes (Tickets), Servicios Contratados y Planes/Cuotas de Cobro
-- Requiere haber ejecutado previamente 001_clientes.sql y 002_proveedores_y_reglas.sql.

-- 1. Viajes / Tickets (relación N:1 con Clientes)
create table if not exists public.viajes (
  id uuid primary key default gen_random_uuid(),
  codigo_ticket text unique not null,
  codigo_legacy text unique,
  cliente_id uuid not null references public.clientes(id) on delete restrict,
  destino text not null check (char_length(trim(destino)) > 0),
  fecha_inicio date not null,
  fecha_fin date,
  fecha_cotizacion date not null default current_date,
  pax integer not null default 1 check (pax >= 1),
  moneda text not null default 'USD' check (moneda in ('USD', 'ARS')),
  total_neto numeric(14,2) not null default 0 check (total_neto >= 0),
  total_venta numeric(14,2) not null default 0 check (total_venta >= 0),
  margen_bruto numeric(14,2) generated always as (total_venta - total_neto) stored,
  estado text not null default 'Confirmada'
    check (estado in ('Borrador', 'Enviada', 'Aceptada', 'Confirmada', 'Pagada', 'Cancelada')),
  notas text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_viajes_cliente on public.viajes (cliente_id);
create index if not exists idx_viajes_fecha_inicio on public.viajes (fecha_inicio);
create index if not exists idx_viajes_estado on public.viajes (estado);

drop trigger if exists trg_viajes_updated_at on public.viajes;
create trigger trg_viajes_updated_at
  before update on public.viajes
  for each row
  execute function public.set_updated_at();

alter table public.viajes enable row level security;

drop policy if exists "viajes_app_all" on public.viajes;
create policy "viajes_app_all"
  on public.viajes
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- 2. Servicios contratados dentro de cada Viaje (1:N con viajes, N:1 con proveedores)
create table if not exists public.viaje_servicios (
  id uuid primary key default gen_random_uuid(),
  viaje_id uuid not null references public.viajes(id) on delete cascade,
  proveedor_id uuid references public.proveedores(id) on delete restrict,
  proveedor_codigo text not null default '',
  proveedor_nombre text not null default '',
  tipo_servicio text not null check (char_length(trim(tipo_servicio)) > 0),
  nombre text not null default '',
  codigo_servicio text not null default '',
  aerolinea text not null default '',
  comentario text not null default '',
  fecha_emision date,
  fecha_vencimiento_pago date,
  precio_neto numeric(14,2) not null default 0 check (precio_neto >= 0),
  pagado_neto numeric(14,2) not null default 0 check (pagado_neto >= 0),
  estado_pago text not null default 'pendiente'
    check (estado_pago in ('pendiente', 'parcial', 'pagado')),
  orden integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_viaje_servicios_viaje on public.viaje_servicios (viaje_id);
create index if not exists idx_viaje_servicios_proveedor on public.viaje_servicios (proveedor_id);
create index if not exists idx_viaje_servicios_vencimiento on public.viaje_servicios (fecha_vencimiento_pago);

drop trigger if exists trg_viaje_servicios_updated_at on public.viaje_servicios;
create trigger trg_viaje_servicios_updated_at
  before update on public.viaje_servicios
  for each row
  execute function public.set_updated_at();

alter table public.viaje_servicios enable row level security;

drop policy if exists "viaje_servicios_app_all" on public.viaje_servicios;
create policy "viaje_servicios_app_all"
  on public.viaje_servicios
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- 3. Planes de cobro del cliente (1:1 con viaje)
create table if not exists public.planes_cobro (
  id uuid primary key default gen_random_uuid(),
  viaje_id uuid unique not null references public.viajes(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id) on delete restrict,
  total_venta numeric(14,2) not null default 0 check (total_venta >= 0),
  moneda text not null default 'USD' check (moneda in ('USD', 'ARS')),
  notas text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_planes_cobro_cliente on public.planes_cobro (cliente_id);

drop trigger if exists trg_planes_cobro_updated_at on public.planes_cobro;
create trigger trg_planes_cobro_updated_at
  before update on public.planes_cobro
  for each row
  execute function public.set_updated_at();

alter table public.planes_cobro enable row level security;

drop policy if exists "planes_cobro_app_all" on public.planes_cobro;
create policy "planes_cobro_app_all"
  on public.planes_cobro
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- 4. Cuotas del plan de cobro (1:N con planes_cobro)
create table if not exists public.cuotas_cobro (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.planes_cobro(id) on delete cascade,
  viaje_id uuid not null references public.viajes(id) on delete cascade,
  numero integer not null check (numero >= 1),
  concepto text not null default '',
  importe numeric(14,2) not null check (importe > 0),
  importe_cobrado numeric(14,2) not null default 0 check (importe_cobrado >= 0),
  fecha_vencimiento date not null,
  fecha_original date,
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'parcial', 'pagada', 'vencida', 'reprogramada', 'cancelada')),
  observacion text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_cuotas_cobro_plan_numero on public.cuotas_cobro (plan_id, numero);
create index if not exists idx_cuotas_cobro_viaje_vto on public.cuotas_cobro (viaje_id, fecha_vencimiento);
create index if not exists idx_cuotas_cobro_estado on public.cuotas_cobro (estado);

drop trigger if exists trg_cuotas_cobro_updated_at on public.cuotas_cobro;
create trigger trg_cuotas_cobro_updated_at
  before update on public.cuotas_cobro
  for each row
  execute function public.set_updated_at();

alter table public.cuotas_cobro enable row level security;

drop policy if exists "cuotas_cobro_app_all" on public.cuotas_cobro;
create policy "cuotas_cobro_app_all"
  on public.cuotas_cobro
  for all
  to anon, authenticated
  using (true)
  with check (true);
