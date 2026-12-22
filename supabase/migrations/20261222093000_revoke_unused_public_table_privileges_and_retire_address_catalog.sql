-- Retire unused address catalogue access and remove unsafe ancillary table grants.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
revoke all on public.address_provinces,public.address_districts,public.address_neighborhoods,
  public.address_districts_uavt,public.address_neighborhoods_uavt,public.address_streets_uavt
from anon,authenticated;
drop policy if exists "Authenticated users can read address provinces" on public.address_provinces;
drop policy if exists "Authenticated users can read address districts" on public.address_districts;
drop policy if exists "Authenticated users can read address neighborhoods" on public.address_neighborhoods;
drop policy if exists "Authenticated users can read UAVT districts" on public.address_districts_uavt;
drop policy if exists "Authenticated users can read UAVT neighborhoods" on public.address_neighborhoods_uavt;
drop policy if exists "Authenticated users can read UAVT streets" on public.address_streets_uavt;