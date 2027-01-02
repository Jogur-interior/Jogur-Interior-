-- ============================================================
-- Jogur Interior Hosted Team App — Supabase schema
-- Run this whole file once in Supabase Dashboard -> SQL Editor.
-- Safe to re-run (uses IF NOT EXISTS / ON CONFLICT where possible).
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- Tables ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text default '',
  role text default 'Custom',
  is_admin boolean default false,
  is_active boolean default true,
  permissions jsonb default '{"tabs":{"dashboard":true,"savedProjects":true,"quotation":false,"documents":false,"technical":false,"procurement":false,"purchase":false,"design":false,"bom":false,"payments":false,"tasks":false,"phases":false,"issues":false,"rateLibrary":false,"team":false},"actions":{"viewQuotation":true,"editQuotation":false,"createClientLink":false,"download":false,"upload":false,"delete":false,"editPayments":false,"editRates":false,"approveBom":false,"editBom":false,"viewBom":false,"manageTeam":false,"archiveProjects":false,"editTasks":false,"whatsappClient":false}}'::jsonb,
  created_at timestamptz default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  client_name text default '',
  project_type text default '',
  quotation_no text default '',
  grand_total numeric default 0,
  data jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.client_folders (
  id uuid primary key default gen_random_uuid(),
  project_id uuid unique references public.projects(id) on delete set null,
  name text not null,
  project_type text default '',
  quotation_no text default '',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.subfolders (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid not null references public.client_folders(id) on delete cascade,
  kind text not null check (kind in ('design','bom')),
  name text not null,
  created_at timestamptz default now()
);

create table if not exists public.folder_files (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid not null references public.client_folders(id) on delete cascade,
  subfolder_id uuid references public.subfolders(id) on delete set null,
  kind text not null check (kind in ('design','bom')),
  name text not null,
  storage_path text not null,
  size_bytes bigint default 0,
  file_type text default 'Other',
  uploaded_by uuid references auth.users(id),
  created_at timestamptz default now()
);

create table if not exists public.boms (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid unique not null references public.client_folders(id) on delete cascade,
  rows jsonb not null default '[]'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.payment_accounts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid unique not null references public.projects(id) on delete cascade,
  approved_amount numeric,
  created_at timestamptz default now()
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  payment_date date default current_date,
  amount numeric not null default 0,
  method text default 'UPI',
  stage text default '',
  reference text default '',
  created_by uuid references auth.users(id),
  created_at timestamptz default now()
);

create table if not exists public.rate_library (
  id uuid primary key default gen_random_uuid(),
  room text default '',
  item text not null,
  specification text default '',
  unit text default 'Sq.ft',
  standard numeric default 0,
  premium numeric default 0,
  luxury numeric default 0,
  sort_order int default 0,
  created_at timestamptz default now()
);

create table if not exists public.share_links (
  id uuid primary key default gen_random_uuid(),
  token text unique not null,
  project_id uuid references public.projects(id) on delete cascade,
  snapshot jsonb not null,
  created_by uuid references auth.users(id),
  created_at timestamptz default now()
);

-- ---------- Helper functions ----------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin and is_active from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.has_permission(action text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select is_admin or coalesce((permissions->'actions'->>action)::boolean, false)
    from public.profiles where id = auth.uid() and is_active
  ), false);
$$;

create or replace function public.has_tab(tab text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select is_admin or coalesce((permissions->'tabs'->>tab)::boolean, false)
    from public.profiles where id = auth.uid() and is_active
  ), false);
$$;

-- First user who logs in becomes Admin (only if no admin exists yet).
create or replace function public.claim_admin_if_first()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    -- Create the profile if the login user was made before this schema ran.
    insert into public.profiles (id, email, full_name)
    select id, email, coalesce(raw_user_meta_data->>'full_name', '')
    from auth.users where id = auth.uid()
    on conflict (id) do nothing;
    if not exists (select 1 from public.profiles where is_admin)
       and (select count(*) from public.profiles) <= 1 then
      update public.profiles set is_admin = true, role = 'Admin' where id = auth.uid();
    end if;
  end if;
end;
$$;
grant execute on function public.claim_admin_if_first() to authenticated;

-- Auto-create profile when Admin adds a user in Authentication.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Row Level Security ----------
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.client_folders enable row level security;
alter table public.subfolders enable row level security;
alter table public.folder_files enable row level security;
alter table public.boms enable row level security;
alter table public.payment_accounts enable row level security;
alter table public.payments enable row level security;
alter table public.rate_library enable row level security;
alter table public.share_links enable row level security;

-- Profiles: everyone logged in can read team list; only admin edits; user can read own.
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (true);
drop policy if exists profiles_admin_write on public.profiles;
create policy profiles_admin_write on public.profiles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles for update to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);
-- Team with Technical/Procurement/Store tabs update shared master/procurement
-- data stored on the Admin profile (until app_data migration completes).
drop policy if exists profiles_shared_update on public.profiles;
create policy profiles_shared_update on public.profiles for update to authenticated
  using (is_admin and (public.has_tab('technical') or public.has_tab('purchase') or public.has_tab('procurement')))
  with check (is_admin and (public.has_tab('technical') or public.has_tab('purchase') or public.has_tab('procurement')));

-- ---------- Profile update guard (privilege-escalation fix, 2027-01-02) ----------
-- New sign-ups (incl. Microsoft login) start view-only until Admin sets
-- department/role/permissions in the Team tab.
alter table public.profiles alter column permissions set default
  '{"tabs":{"dashboard":true,"savedProjects":true,"quotation":false,"documents":false,"technical":false,"procurement":false,"purchase":false,"design":false,"bom":false,"payments":false,"tasks":false,"phases":false,"issues":false,"rateLibrary":false,"team":false},"actions":{"viewQuotation":true,"editQuotation":false,"createClientLink":false,"download":false,"upload":false,"delete":false,"editPayments":false,"editRates":false,"approveBom":false,"editBom":false,"viewBom":false,"manageTeam":false,"archiveProjects":false,"editTasks":false,"whatsappClient":false}}'::jsonb;

-- Non-admins can never change protected columns. Own row: only safe profile
-- keys in permissions (photo/gender/phone/bio). Admin row shared update
-- (Technical/Procurement/Store team saving shared data that still lives on
-- the Admin profile): only master_*/procurement_*/deleted_* keys change,
-- everything else on the Admin row is preserved. Admin and service role /
-- SQL editor (auth.uid() is null) are unrestricted. First-user admin claim
-- (no admin exists yet, single profile) is allowed through.
create or replace function public.guard_profile_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  actor_admin boolean;
  merged jsonb;
  k text;
begin
  if auth.uid() is null then
    return new;
  end if;
  select coalesce(is_admin and is_active, false) into actor_admin
    from public.profiles where id = auth.uid();
  if actor_admin then
    return new;
  end if;
  if not exists (select 1 from public.profiles where is_admin)
     and (select count(*) from public.profiles) <= 1 then
    return new;
  end if;
  -- Protected columns can never be changed by a non-admin.
  new.id := old.id;
  new.email := old.email;
  new.is_admin := old.is_admin;
  new.is_active := old.is_active;
  new.role := old.role;
  new.created_at := old.created_at;
  if auth.uid() = old.id then
    merged := coalesce(old.permissions, '{}'::jsonb);
    foreach k in array array['avatar_url', 'gender', 'phone', 'bio'] loop
      if coalesce(new.permissions, '{}'::jsonb) ? k then
        merged := jsonb_set(merged, array[k], new.permissions -> k);
      else
        merged := merged - k;
      end if;
    end loop;
    new.permissions := merged;
  elsif old.is_admin then
    new.full_name := old.full_name;
    merged := coalesce(old.permissions, '{}'::jsonb);
    for k in select jsonb_object_keys(coalesce(new.permissions, '{}'::jsonb)) loop
      if k like 'master\_%' or k like 'procurement\_%' or k like 'deleted\_%' then
        merged := jsonb_set(merged, array[k], new.permissions -> k);
      end if;
    end loop;
    for k in select jsonb_object_keys(coalesce(old.permissions, '{}'::jsonb)) loop
      if (k like 'master\_%' or k like 'procurement\_%' or k like 'deleted\_%')
         and not (coalesce(new.permissions, '{}'::jsonb) ? k) then
        merged := merged - k;
      end if;
    end loop;
    new.permissions := merged;
  else
    return old;
  end if;
  return new;
end;
$$;
drop trigger if exists guard_profile_update on public.profiles;
create trigger guard_profile_update
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- Projects: view needs viewQuotation tab/action; write needs editQuotation; delete needs delete.
drop policy if exists projects_read on public.projects;
create policy projects_read on public.projects for select to authenticated
  using (public.is_admin() or public.has_permission('viewQuotation') or public.has_tab('savedProjects') or public.has_tab('payments'));
drop policy if exists projects_insert on public.projects;
create policy projects_insert on public.projects for insert to authenticated
  with check (public.has_permission('editQuotation'));
drop policy if exists projects_update on public.projects;
create policy projects_update on public.projects for update to authenticated
  using (public.has_permission('editQuotation')) with check (public.has_permission('editQuotation'));
drop policy if exists projects_delete on public.projects;
create policy projects_delete on public.projects for delete to authenticated
  using (public.has_permission('delete'));

-- Folders / subfolders / files / BOMs: read for design or bom tab; write needs upload; delete needs delete.
drop policy if exists folders_read on public.client_folders;
create policy folders_read on public.client_folders for select to authenticated
  using (public.is_admin() or (public.has_tab('design') or public.has_tab('documents') or public.has_tab('technical')) or (public.has_tab('bom') or public.has_tab('technical') or public.has_tab('purchase') or public.has_tab('procurement')) or public.has_permission('viewQuotation'));
drop policy if exists folders_write on public.client_folders;
create policy folders_write on public.client_folders for insert to authenticated
  with check (public.has_permission('upload') or public.has_permission('editQuotation'));
drop policy if exists folders_update on public.client_folders;
create policy folders_update on public.client_folders for update to authenticated
  using (public.has_permission('upload') or public.has_permission('editQuotation'))
  with check (public.has_permission('upload') or public.has_permission('editQuotation'));
drop policy if exists folders_delete on public.client_folders;
create policy folders_delete on public.client_folders for delete to authenticated
  using (public.has_permission('delete'));

drop policy if exists subfolders_read on public.subfolders;
create policy subfolders_read on public.subfolders for select to authenticated
  using (public.is_admin() or (public.has_tab('design') or public.has_tab('documents') or public.has_tab('technical')) or (public.has_tab('bom') or public.has_tab('technical') or public.has_tab('purchase') or public.has_tab('procurement')));
drop policy if exists subfolders_write on public.subfolders;
create policy subfolders_write on public.subfolders for insert to authenticated
  with check (public.has_permission('upload'));
drop policy if exists subfolders_update on public.subfolders;
create policy subfolders_update on public.subfolders for update to authenticated
  using (public.has_permission('upload')) with check (public.has_permission('upload'));
drop policy if exists subfolders_delete on public.subfolders;
create policy subfolders_delete on public.subfolders for delete to authenticated
  using (public.has_permission('delete'));

drop policy if exists files_read on public.folder_files;
create policy files_read on public.folder_files for select to authenticated
  using (public.is_admin() or (public.has_tab('design') or public.has_tab('documents') or public.has_tab('technical')) or (public.has_tab('bom') or public.has_tab('technical') or public.has_tab('purchase') or public.has_tab('procurement')));
drop policy if exists files_write on public.folder_files;
create policy files_write on public.folder_files for insert to authenticated
  with check (public.has_permission('upload'));
drop policy if exists files_update on public.folder_files;
create policy files_update on public.folder_files for update to authenticated
  using (public.has_permission('upload')) with check (public.has_permission('upload'));
drop policy if exists files_delete on public.folder_files;
create policy files_delete on public.folder_files for delete to authenticated
  using (public.has_permission('delete'));

drop policy if exists boms_read on public.boms;
create policy boms_read on public.boms for select to authenticated
  using (public.is_admin() or (public.has_tab('bom') or public.has_tab('technical') or public.has_tab('purchase') or public.has_tab('procurement')));
drop policy if exists boms_write on public.boms;
create policy boms_write on public.boms for all to authenticated
  using (public.has_permission('upload')) with check (public.has_permission('upload'));

-- Payments: only payments tab reads; editPayments writes.
drop policy if exists payments_read on public.payments;
create policy payments_read on public.payments for select to authenticated
  using (public.is_admin() or public.has_tab('payments'));
drop policy if exists payments_write on public.payments;
create policy payments_write on public.payments for all to authenticated
  using (public.has_permission('editPayments')) with check (public.has_permission('editPayments'));
drop policy if exists accounts_read on public.payment_accounts;
create policy accounts_read on public.payment_accounts for select to authenticated
  using (public.is_admin() or public.has_tab('payments'));
drop policy if exists accounts_write on public.payment_accounts;
create policy accounts_write on public.payment_accounts for all to authenticated
  using (public.has_permission('editPayments')) with check (public.has_permission('editPayments'));

-- Rate library: logged-in team can read (needed for quotations); editRates writes.
drop policy if exists rates_read on public.rate_library;
create policy rates_read on public.rate_library for select to authenticated using (true);
drop policy if exists rates_write on public.rate_library;
create policy rates_write on public.rate_library for all to authenticated
  using (public.has_permission('editRates')) with check (public.has_permission('editRates'));

-- Share links: only the exact-token RPC below can read a snapshot
-- (anon cannot list share_links). Only createClientLink permission creates.
create or replace function public.get_shared_quotation(share_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select snapshot from public.share_links where token = share_token limit 1;
$$;
grant execute on function public.get_shared_quotation(text) to anon, authenticated;
drop policy if exists share_team_read on public.share_links;
create policy share_team_read on public.share_links for select to authenticated
  using (public.is_admin() or public.has_permission('createClientLink'));
drop policy if exists share_create on public.share_links;
create policy share_create on public.share_links for insert to authenticated
  with check (public.has_permission('createClientLink'));
drop policy if exists share_delete on public.share_links;
create policy share_delete on public.share_links for delete to authenticated
  using (public.is_admin() or public.has_permission('delete'));

-- ---------- Storage bucket ----------
insert into storage.buckets (id, name, public)
values ('client-files', 'client-files', false)
on conflict (id) do nothing;

drop policy if exists client_files_read on storage.objects;
create policy client_files_read on storage.objects for select to authenticated
  using (bucket_id = 'client-files' and (public.is_admin() or (public.has_tab('design') or public.has_tab('documents') or public.has_tab('technical')) or (public.has_tab('bom') or public.has_tab('technical') or public.has_tab('purchase') or public.has_tab('procurement'))));
drop policy if exists client_files_upload on storage.objects;
create policy client_files_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'client-files' and public.has_permission('upload'));
drop policy if exists client_files_update on storage.objects;
create policy client_files_update on storage.objects for update to authenticated
  using (bucket_id = 'client-files' and public.has_permission('upload'))
  with check (bucket_id = 'client-files' and public.has_permission('upload'));
drop policy if exists client_files_delete on storage.objects;
create policy client_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'client-files' and public.has_permission('delete'));

-- ---------- Seed starter rate library (only if empty) ----------
insert into public.rate_library (room, item, specification, unit, standard, premium, luxury, sort_order)
select * from (values
  ('Foyer','Shoe unit','Laminate finish with soft-close shutters','Sq.ft',1400,1700,2200,0),
  ('Foyer','Entryway partition','Decorative partition with panelling','Sq.ft',1300,1600,2100,1),
  ('Living Room','TV unit','Wall-mounted TV unit with storage','Sq.ft',1500,1800,2400,2),
  ('Living Room','TV wall panelling','Designer wall panelling','Sq.ft',1100,1400,1900,3),
  ('Dining','Crockery unit','Crockery unit with glass shutters','Sq.ft',1600,1900,2500,4),
  ('Kitchen','Kitchen base units','Modular base units, soft-close','R.ft',2600,3200,4200,5),
  ('Kitchen','Kitchen wall units','Modular wall units','R.ft',1800,2200,3000,6),
  ('Kitchen','Countertop','Granite/quartz countertop','Sq.ft',350,450,650,7),
  ('Bedroom','Wardrobe','Sliding/hinged wardrobe with loft','Sq.ft',1350,1650,2200,8),
  ('Bedroom','Bed back panelling','Cushioned/laminate bed back panel','Sq.ft',900,1200,1700,9),
  ('Bedroom','Dressing unit','Dressing unit with mirror','Sq.ft',1400,1700,2300,10),
  ('Study','Study unit','Study table with storage','Sq.ft',1300,1600,2100,11),
  ('Pooja','Pooja unit','Pooja unit with jaali/back panel','Sq.ft',1500,1800,2400,12),
  ('Whole Home','False ceiling','Gypsum false ceiling with cove','Sq.ft',75,95,130,13),
  ('Whole Home','Painting','Premium emulsion painting','Sq.ft',24,32,45,14),
  ('Whole Home','Electrical & lighting','Points, wiring and light fittings','Lump sum',45000,65000,95000,15),
  ('Whole Home','Deep cleaning','Full home deep cleaning before handover','Lump sum',8000,12000,18000,16),
  ('Accessories','Curtains & blinds','Curtains / blinds with fittings','Sq.ft',250,350,500,17),
  ('Accessories','Wallpaper','Designer wallpaper with installation','Sq.ft',120,180,280,18),
  ('Accessories','Decorative lights','Decorative light fittings','Nos',2500,4000,7000,19),
  ('Accessories','Mirrors & decor','Mirrors and wall decor','Lump sum',15000,25000,45000,20)
) as v(room,item,specification,unit,standard,premium,luxury,sort_order)
where not exists (select 1 from public.rate_library);

-- ============================================================
-- AFTER RUNNING THIS FILE:
-- 1. Authentication -> Users -> Add user (your email + password,
--    tick Auto Confirm). First login makes you Admin automatically.
--    If needed, run:  update public.profiles set is_admin=true
--    where email='YOUR-EMAIL';
-- 2. Storage -> confirm bucket "client-files" exists (created above).
-- 3. Add team users the same way, then set permissions in app Team tab.
-- ============================================================


-- Shared app data (master data, catalog, procurement, store) — future home,
-- so it does not live inside one admin profile's permissions.
create table if not exists public.app_data (
  key text primary key,
  value jsonb not null default 'null'::jsonb,
  updated_by uuid references auth.users(id),
  updated_at timestamptz default now()
);
alter table public.app_data enable row level security;
drop policy if exists app_data_read on public.app_data;
create policy app_data_read on public.app_data for select to authenticated using (true);
drop policy if exists app_data_write on public.app_data;
create policy app_data_write on public.app_data for all to authenticated
  using (public.is_admin() or public.has_tab('technical') or public.has_tab('purchase') or public.has_tab('procurement'))
  with check (public.is_admin() or public.has_tab('technical') or public.has_tab('purchase') or public.has_tab('procurement'));
