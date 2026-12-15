-- 005_tesoreria.sql - Cajas, Cobros, Pagos a TTOO, Imputaciones, Libro Central, Conciliaciones y Auditoría
-- Requiere haber ejecutado previamente 001_clientes.sql, 002_proveedores_y_reglas.sql,
-- 003_categorias_y_medios.sql y 004_viajes_y_planes_cobro.sql.

-- 1. Cajas reales de la agencia
create table if not exists public.cajas (
  id uuid primary key default gen_random_uuid(),
  codigo text unique not null,
  nombre text not null check (char_length(trim(nombre)) > 0),
  tipo text not null default 'efectivo' check (tipo in ('efectivo', 'banco', 'billetera', 'tarjeta')),
  moneda text not null default 'USD' check (moneda in ('USD', 'ARS')),
  saldo_inicial numeric(14,2) not null default 0,
  fecha_inicio date not null default current_date,
  notas text not null default '',
  activa boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_cajas_updated_at on public.cajas;
create trigger trg_cajas_updated_at
  before update on public.cajas
  for each row
  execute function public.set_updated_at();

alter table public.cajas enable row level security;
drop policy if exists "cajas_app_all" on public.cajas;
create policy "cajas_app_all" on public.cajas for all to anon, authenticated using (true) with check (true);

-- 2. Cobros efectivos a clientes (Comprobante único = 1 ingreso real en caja)
create table if not exists public.cobros_clientes (
  id uuid primary key default gen_random_uuid(),
  numero_comprobante text not null,
  cliente_id uuid not null references public.clientes(id) on delete restrict,
  viaje_id uuid references public.viajes(id) on delete restrict,
  caja_id uuid references public.cajas(id) on delete restrict,
  fecha date not null default current_date,
  monto numeric(14,2) not null check (monto > 0),
  moneda text not null default 'USD' check (moneda in ('USD', 'ARS')),
  medio_pago text not null default 'Transferencia',
  nota text not null default '',
  en_caja boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_cobros_clientes_cliente on public.cobros_clientes (cliente_id, fecha desc);
create index if not exists idx_cobros_clientes_viaje on public.cobros_clientes (viaje_id);

alter table public.cobros_clientes enable row level security;
drop policy if exists "cobros_clientes_app_all" on public.cobros_clientes;
create policy "cobros_clientes_app_all" on public.cobros_clientes for all to anon, authenticated using (true) with check (true);

-- 3. Imputación de un cobro a una o múltiples cuotas (sin duplicar el ingreso en caja)
create table if not exists public.cobro_imputaciones (
  id uuid primary key default gen_random_uuid(),
  cobro_id uuid not null references public.cobros_clientes(id) on delete cascade,
  cuota_id uuid references public.cuotas_cobro(id) on delete restrict,
  viaje_id uuid references public.viajes(id) on delete restrict,
  monto_imputado numeric(14,2) not null check (monto_imputado > 0),
  concepto text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_cobro_imputaciones_cobro on public.cobro_imputaciones (cobro_id);
create index if not exists idx_cobro_imputaciones_cuota on public.cobro_imputaciones (cuota_id);

alter table public.cobro_imputaciones enable row level security;
drop policy if exists "cobro_imputaciones_app_all" on public.cobro_imputaciones;
create policy "cobro_imputaciones_app_all" on public.cobro_imputaciones for all to anon, authenticated using (true) with check (true);

-- 4. Pagos efectivos a proveedores TTOO (1 egreso real en caja)
create table if not exists public.pagos_proveedores (
  id uuid primary key default gen_random_uuid(),
  proveedor_id uuid references public.proveedores(id) on delete restrict,
  proveedor_nombre text not null default '',
  viaje_id uuid references public.viajes(id) on delete restrict,
  caja_id uuid references public.cajas(id) on delete restrict,
  fecha date not null default current_date,
  monto numeric(14,2) not null check (monto > 0),
  moneda text not null default 'USD' check (moneda in ('USD', 'ARS')),
  medio_pago text not null default 'Transferencia',
  es_adelanto_agencia boolean not null default false,
  nota text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_pagos_proveedores_prov on public.pagos_proveedores (proveedor_id, fecha desc);
create index if not exists idx_pagos_proveedores_viaje on public.pagos_proveedores (viaje_id);

alter table public.pagos_proveedores enable row level security;
drop policy if exists "pagos_proveedores_app_all" on public.pagos_proveedores;
create policy "pagos_proveedores_app_all" on public.pagos_proveedores for all to anon, authenticated using (true) with check (true);

-- 5. Imputación de un pago a uno o múltiples servicios/obligaciones (sin duplicar el egreso en caja)
create table if not exists public.pago_imputaciones (
  id uuid primary key default gen_random_uuid(),
  pago_id uuid not null references public.pagos_proveedores(id) on delete cascade,
  servicio_id uuid references public.viaje_servicios(id) on delete restrict,
  viaje_id uuid references public.viajes(id) on delete restrict,
  monto_imputado numeric(14,2) not null check (monto_imputado > 0),
  clave_obligacion text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_pago_imputaciones_pago on public.pago_imputaciones (pago_id);
create index if not exists idx_pago_imputaciones_servicio on public.pago_imputaciones (servicio_id);

alter table public.pago_imputaciones enable row level security;
drop policy if exists "pago_imputaciones_app_all" on public.pago_imputaciones;
create policy "pago_imputaciones_app_all" on public.pago_imputaciones for all to anon, authenticated using (true) with check (true);

-- 6. Libro Central de Movimientos de Caja (fuente única e inmutable de saldos reales)
create table if not exists public.movimientos_caja (
  id uuid primary key default gen_random_uuid(),
  caja_id uuid not null references public.cajas(id) on delete restrict,
  fecha date not null default current_date,
  tipo text not null check (tipo in ('ingreso', 'egreso')),
  origen text not null check (origen in ('apertura', 'cobro_cliente', 'pago_ttoo', 'caja_manual', 'ajuste', 'reversion', 'transferencia')),
  subtipo text not null default 'manual',
  categoria_codigo text not null default '',
  concepto text not null check (char_length(trim(concepto)) > 0),
  monto numeric(14,2) not null check (monto > 0),
  moneda text not null default 'USD' check (moneda in ('USD', 'ARS')),
  medio_pago text not null default 'Efectivo',
  comprobante text not null default '',
  viaje_id uuid references public.viajes(id) on delete set null,
  cliente_id uuid references public.clientes(id) on delete set null,
  proveedor_id uuid references public.proveedores(id) on delete set null,
  cobro_id uuid references public.cobros_clientes(id) on delete set null,
  pago_id uuid references public.pagos_proveedores(id) on delete set null,
  es_apalancamiento boolean not null default false,
  reversa_de_id uuid references public.movimientos_caja(id) on delete set null,
  revertido boolean not null default false,
  notas text not null default '',
  usuario text not null default 'Operador',
  created_at timestamptz not null default now()
);

create index if not exists idx_movimientos_caja_fecha on public.movimientos_caja (caja_id, fecha desc);
create index if not exists idx_movimientos_caja_origen on public.movimientos_caja (origen, fecha desc);
create index if not exists idx_movimientos_caja_viaje on public.movimientos_caja (viaje_id);

alter table public.movimientos_caja enable row level security;
drop policy if exists "movimientos_caja_app_all" on public.movimientos_caja;
create policy "movimientos_caja_app_all" on public.movimientos_caja for all to anon, authenticated using (true) with check (true);

-- 7. Conciliaciones y Auditoría
create table if not exists public.conciliaciones_caja (
  id uuid primary key default gen_random_uuid(),
  caja_id uuid not null references public.cajas(id) on delete restrict,
  fecha date not null default current_date,
  saldo_sistema numeric(14,2) not null,
  saldo_real numeric(14,2) not null,
  diferencia numeric(14,2) not null,
  observacion text not null default '',
  usuario text not null default 'Operador',
  created_at timestamptz not null default now()
);

alter table public.conciliaciones_caja enable row level security;
drop policy if exists "conciliaciones_caja_app_all" on public.conciliaciones_caja;
create policy "conciliaciones_caja_app_all" on public.conciliaciones_caja for all to anon, authenticated using (true) with check (true);

create table if not exists public.auditoria (
  id uuid primary key default gen_random_uuid(),
  tabla text not null,
  registro_id text not null default '',
  accion text not null,
  usuario text not null default 'Operador',
  motivo text not null default '',
  datos_anteriores jsonb,
  datos_nuevos jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_auditoria_created on public.auditoria (created_at desc);

alter table public.auditoria enable row level security;
drop policy if exists "auditoria_app_all" on public.auditoria;
create policy "auditoria_app_all" on public.auditoria for all to anon, authenticated using (true) with check (true);
