-- 006_auditoria_conciliaciones_config.sql - Conciliaciones de caja, Auditoría (append-only) y Configuración general
-- Requiere haber ejecutado 001_clientes.sql (set_updated_at) y 005_tesoreria.sql (cajas).

-- 1. Conciliaciones / Arqueos de Caja
create table if not exists public.conciliaciones_caja (
  id uuid primary key default gen_random_uuid(),
  caja_id uuid references public.cajas(id) on delete set null,
  caja_codigo text not null default '',
  fecha date not null default current_date,
  moneda text not null default 'USD' check (moneda = 'USD'),
  saldo_sistema numeric(14,2) not null default 0,
  saldo_real numeric(14,2) not null default 0,
  diferencia numeric(14,2) not null default 0,
  observacion text not null default '',
  usuario text not null default 'Operador',
  created_at timestamptz not null default now()
);

create index if not exists idx_conciliaciones_caja_fecha on public.conciliaciones_caja (fecha desc);

alter table public.conciliaciones_caja enable row level security;
drop policy if exists "conciliaciones_caja_app_all" on public.conciliaciones_caja;
create policy "conciliaciones_caja_app_all"
  on public.conciliaciones_caja
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- 2. Auditoría de Operaciones (append-only)
create table if not exists public.auditoria_eventos (
  id uuid primary key default gen_random_uuid(),
  tabla text not null default '',
  registro_id text,
  accion text not null default 'modificar',
  usuario text not null default 'sistema',
  fecha timestamptz not null default now(),
  datos_anteriores jsonb,
  datos_nuevos jsonb,
  motivo text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_auditoria_eventos_fecha on public.auditoria_eventos (fecha desc);
create index if not exists idx_auditoria_eventos_tabla on public.auditoria_eventos (tabla);

alter table public.auditoria_eventos enable row level security;
drop policy if exists "auditoria_eventos_app_all" on public.auditoria_eventos;
create policy "auditoria_eventos_app_all"
  on public.auditoria_eventos
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- 3. Configuración General de la Agencia (singleton)
create table if not exists public.config_general (
  id text primary key default 'default',
  nombre_agencia text not null default 'JureTravel',
  moneda_default text not null default 'USD' check (moneda_default = 'USD'),
  zona_horaria text not null default 'America/Argentina/Tucuman',
  formato_fecha text not null default 'DD/MM/YYYY',
  formato_numero text not null default '#,##0.00',
  anticipacion_alertas_dias integer not null default 3,
  porcentaje_anticipo_sugerido numeric(5,2) not null default 30,
  regla_dias_habiles text not null default 'mantener',
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_config_general_updated_at on public.config_general;
create trigger trg_config_general_updated_at
  before update on public.config_general
  for each row
  execute function public.set_updated_at();

alter table public.config_general enable row level security;
drop policy if exists "config_general_app_all" on public.config_general;
create policy "config_general_app_all"
  on public.config_general
  for all
  to anon, authenticated
  using (true)
  with check (true);

insert into public.config_general (id, nombre_agencia, moneda_default)
values ('default', 'JureTravel', 'USD')
on conflict (id) do nothing;
