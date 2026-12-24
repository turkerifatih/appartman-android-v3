create table if not exists public.address_districts_uavt (
  id bigint primary key,
  province_id smallint not null references public.address_provinces(id),
  name text not null,
  name_normalized text not null,
  source_updated_at timestamptz not null default now(),
  constraint address_districts_uavt_id_province_unique unique (id, province_id)
);

create table if not exists public.address_neighborhoods_uavt (
  id bigint primary key,
  district_id bigint not null,
  province_id smallint not null,
  name text not null,
  name_normalized text not null,
  source_updated_at timestamptz not null default now(),
  constraint address_neighborhoods_uavt_id_district_province_unique unique (id, district_id, province_id),
  constraint address_neighborhoods_uavt_district_fk
    foreign key (district_id, province_id)
    references public.address_districts_uavt(id, province_id)
);

create table if not exists public.address_streets_uavt (
  id bigint primary key,
  district_id bigint not null,
  neighborhood_id bigint not null,
  province_id smallint not null,
  name text not null,
  full_official_name text,
  type_code smallint not null,
  type_name text not null,
  source_updated_at timestamptz not null default now(),
  constraint address_streets_uavt_neighborhood_fk
    foreign key (neighborhood_id, district_id, province_id)
    references public.address_neighborhoods_uavt(id, district_id, province_id)
);

create index if not exists address_districts_uavt_province_name_idx
  on public.address_districts_uavt(province_id, name);
create index if not exists address_neighborhoods_uavt_district_name_idx
  on public.address_neighborhoods_uavt(district_id, name);
create index if not exists address_streets_uavt_neighborhood_name_idx
  on public.address_streets_uavt(neighborhood_id, type_code, name);

alter table public.address_districts_uavt enable row level security;
alter table public.address_neighborhoods_uavt enable row level security;
alter table public.address_streets_uavt enable row level security;

drop policy if exists "Authenticated users can read UAVT districts" on public.address_districts_uavt;
create policy "Authenticated users can read UAVT districts"
  on public.address_districts_uavt for select to authenticated using (true);
drop policy if exists "Authenticated users can read UAVT neighborhoods" on public.address_neighborhoods_uavt;
create policy "Authenticated users can read UAVT neighborhoods"
  on public.address_neighborhoods_uavt for select to authenticated using (true);
drop policy if exists "Authenticated users can read UAVT streets" on public.address_streets_uavt;
create policy "Authenticated users can read UAVT streets"
  on public.address_streets_uavt for select to authenticated using (true);

grant select on public.address_districts_uavt to authenticated;
grant select on public.address_neighborhoods_uavt to authenticated;
grant select on public.address_streets_uavt to authenticated;
