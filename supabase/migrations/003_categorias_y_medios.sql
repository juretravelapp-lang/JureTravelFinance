-- 003_categorias_y_medios.sql - Categorías de Caja (Ingresos y Egresos) y Medios de Cobro/Pago
-- Requiere haber ejecutado previamente 001_clientes.sql (define public.set_updated_at()).

-- 1. Categorías de Movimientos Extraordinarios (Ingresos y Egresos)
create table if not exists public.categorias_caja (
  id uuid primary key default gen_random_uuid(),
  codigo text unique not null,
  nombre text not null check (char_length(trim(nombre)) > 0),
  tipo text not null check (tipo in ('ingreso', 'egreso')),
  color text not null default '#64748b',
  es_sistema boolean not null default false,
  activo boolean not null default true,
  orden integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_categorias_caja_tipo on public.categorias_caja (tipo, activo);

drop trigger if exists trg_categorias_caja_updated_at on public.categorias_caja;
create trigger trg_categorias_caja_updated_at
  before update on public.categorias_caja
  for each row
  execute function public.set_updated_at();

alter table public.categorias_caja enable row level security;

drop policy if exists "categorias_caja_app_all" on public.categorias_caja;
create policy "categorias_caja_app_all"
  on public.categorias_caja
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- 2. Medios de Cobro y Pago (Efectivo, Transferencia, Tarjeta, Cheque, etc.)
create table if not exists public.medios_pago (
  id uuid primary key default gen_random_uuid(),
  codigo text unique not null,
  nombre text not null check (char_length(trim(nombre)) > 0),
  tipo text not null default 'ambos' check (tipo in ('cobro', 'pago', 'ambos')),
  activo boolean not null default true,
  orden integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_medios_pago_tipo on public.medios_pago (tipo, activo);

drop trigger if exists trg_medios_pago_updated_at on public.medios_pago;
create trigger trg_medios_pago_updated_at
  before update on public.medios_pago
  for each row
  execute function public.set_updated_at();

alter table public.medios_pago enable row level security;

drop policy if exists "medios_pago_app_all" on public.medios_pago;
create policy "medios_pago_app_all"
  on public.medios_pago
  for all
  to anon, authenticated
  using (true)
  with check (true);
