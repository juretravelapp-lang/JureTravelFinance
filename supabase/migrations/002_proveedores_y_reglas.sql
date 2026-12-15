-- 002_proveedores_y_reglas.sql - Catálogo de Servicios, Proveedores (TTOO), Servicios por TTOO y Reglas Mensuales (Aero BSP)
-- Requiere haber ejecutado previamente 001_clientes.sql (define public.set_updated_at()).

-- 0. Catálogo maestro de Tipos de Servicio (Aéreos, Hoteles, Traslados, Asistencia, etc.)
create table if not exists public.tipos_servicio (
  id uuid primary key default gen_random_uuid(),
  codigo text unique not null,
  nombre text not null check (char_length(trim(nombre)) > 0),
  orden integer not null default 0,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.tipos_servicio enable row level security;

drop policy if exists "tipos_servicio_app_all" on public.tipos_servicio;
create policy "tipos_servicio_app_all"
  on public.tipos_servicio
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- 1. Lista de Proveedores (TTOO)
create table if not exists public.proveedores (
  id uuid primary key default gen_random_uuid(),
  codigo text unique not null,
  nombre text not null check (char_length(trim(nombre)) > 0),
  categoria text not null default 'Multiservicio',
  prestaciones text[] not null default '{}',
  tipo_regla_pago text not null default 'dias_antes_viaje'
    check (tipo_regla_pago in ('bloques_emision', 'dias_antes_viaje', 'manual')),
  dias_antes_default integer not null default 7 check (dias_antes_default >= 0),
  descripcion text not null default '',
  tiempo_espera_promedio text not null default '',
  contacto text not null default '',
  badge_color text not null default 'badge-info',
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_proveedores_nombre on public.proveedores (nombre);
create index if not exists idx_proveedores_activo on public.proveedores (activo);

drop trigger if exists trg_proveedores_updated_at on public.proveedores;
create trigger trg_proveedores_updated_at
  before update on public.proveedores
  for each row
  execute function public.set_updated_at();

alter table public.proveedores enable row level security;

drop policy if exists "proveedores_app_all" on public.proveedores;
create policy "proveedores_app_all"
  on public.proveedores
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- 2. Servicios que brinda cada TTOO (normalizado 1:N)
create table if not exists public.proveedor_servicios (
  id uuid primary key default gen_random_uuid(),
  proveedor_id uuid not null references public.proveedores(id) on delete cascade,
  tipo_servicio text not null check (char_length(trim(tipo_servicio)) > 0),
  dias_antes_viaje integer check (dias_antes_viaje is null or dias_antes_viaje >= 0),
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_proveedor_servicios_unique
  on public.proveedor_servicios (proveedor_id, lower(tipo_servicio));

create index if not exists idx_proveedor_servicios_proveedor
  on public.proveedor_servicios (proveedor_id);

alter table public.proveedor_servicios enable row level security;

drop policy if exists "proveedor_servicios_app_all" on public.proveedor_servicios;
create policy "proveedor_servicios_app_all"
  on public.proveedor_servicios
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- 3. Configuración Mensual de TTOOs (bloques de emisión -> fecha de pago, ej. Aero BSP)
create table if not exists public.proveedor_reglas_mensuales (
  id uuid primary key default gen_random_uuid(),
  proveedor_id uuid not null references public.proveedores(id) on delete cascade,
  mes text not null check (mes ~ '^\d{4}-\d{2}$'),
  dia_desde integer not null check (dia_desde between 1 and 31),
  dia_hasta integer not null check (dia_hasta between 1 and 31),
  fecha_pago date not null,
  etiqueta text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_regla_dias_validos check (dia_hasta >= dia_desde)
);

create index if not exists idx_reglas_mensuales_proveedor_mes
  on public.proveedor_reglas_mensuales (proveedor_id, mes);

drop trigger if exists trg_reglas_mensuales_updated_at on public.proveedor_reglas_mensuales;
create trigger trg_reglas_mensuales_updated_at
  before update on public.proveedor_reglas_mensuales
  for each row
  execute function public.set_updated_at();

alter table public.proveedor_reglas_mensuales enable row level security;

drop policy if exists "proveedor_reglas_mensuales_app_all" on public.proveedor_reglas_mensuales;
create policy "proveedor_reglas_mensuales_app_all"
  on public.proveedor_reglas_mensuales
  for all
  to anon, authenticated
  using (true)
  with check (true);
