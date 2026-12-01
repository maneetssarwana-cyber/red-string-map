-- Atlas of Convergence (PS 03) — Supabase PostgreSQL Schema & Secret-Gated Atomic Matchmaking RPCs

create schema if not exists private;

create table if not exists private.app_secrets (
  key text primary key,
  val text not null
);

create table if not exists public.rst_rooms (
  room_code text primary key,
  map_id text not null,
  status text not null default 'waiting_for_partner',
  state_json jsonb not null,
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '4 hours')
);

create index if not exists idx_rst_rooms_expires on public.rst_rooms (expires_at);

create table if not exists public.rst_matchmaking_queue (
  queue_id text primary key,
  client_id text not null,
  codename text not null,
  map_id text not null,
  status text not null default 'waiting', -- 'waiting' | 'matched' | 'cancelled' | 'expired'
  room_code text,
  player_id text,
  side text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists idx_rst_queue_waiting on public.rst_matchmaking_queue (status, last_seen_at);
create index if not exists idx_rst_queue_client on public.rst_matchmaking_queue (client_id, status);

alter table public.rst_rooms enable row level security;
alter table public.rst_matchmaking_queue enable row level security;

create or replace function private.rst_is_authorized(p_secret text)
returns boolean
language plpgsql
security definer
set search_path = private, pg_temp
as $$
declare
  v_expected text;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role'
     or coalesce((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '') = 'service_role' then
    return true;
  end if;

  if coalesce(length(p_secret), 0) < 24 then
    return false;
  end if;

  select val into v_expected from private.app_secrets where key = 'rpc_secret';
  return v_expected is not null and p_secret = v_expected;
end;
$$;

create or replace function public.rst_create_room(
  p_room_code text,
  p_map_id text,
  p_status text,
  p_state_json jsonb,
  p_secret text default ''
)
returns boolean
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  if not private.rst_is_authorized(p_secret) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  insert into public.rst_rooms (room_code, map_id, status, state_json, updated_at, expires_at)
  values (
    upper(trim(p_room_code)),
    p_map_id,
    p_status,
    p_state_json,
    now(),
    now() + interval '4 hours'
  )
  on conflict (room_code) do update
    set map_id = excluded.map_id,
        status = excluded.status,
        state_json = excluded.state_json,
        updated_at = excluded.updated_at,
        expires_at = excluded.expires_at
    where public.rst_rooms.expires_at < now();

  return found;
end;
$$;

create or replace function public.rst_get_room(
  p_room_code text,
  p_secret text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_row record;
begin
  if not private.rst_is_authorized(p_secret) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  select state_json, updated_at
  into v_row
  from public.rst_rooms
  where room_code = upper(trim(p_room_code))
    and expires_at >= now()
  limit 1;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'state_json', v_row.state_json,
    'updated_at', v_row.updated_at
  );
end;
$$;

create or replace function public.rst_save_room(
  p_room_code text,
  p_prev_updated_at timestamptz,
  p_map_id text,
  p_status text,
  p_state_json jsonb,
  p_secret text default ''
)
returns boolean
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  if not private.rst_is_authorized(p_secret) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  update public.rst_rooms
  set map_id = p_map_id,
      status = p_status,
      state_json = p_state_json,
      updated_at = now(),
      expires_at = now() + interval '4 hours'
  where room_code = upper(trim(p_room_code))
    and updated_at = p_prev_updated_at;

  return found;
end;
$$;

create or replace function public.rst_matchmake_enqueue(
  p_queue_id text,
  p_client_id text,
  p_codename text,
  p_map_id text,
  p_allow_self boolean,
  p_room_code text,
  p_west_player_id text,
  p_east_player_id text,
  p_initial_room_state jsonb,
  p_secret text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_partner record;
  v_existing record;
  v_clean_client text := coalesce(nullif(trim(p_client_id), ''), p_queue_id);
  v_chosen_map text;
begin
  if not private.rst_is_authorized(p_secret) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('rst_matchmake_global'));

  -- Mark stale waiting rows expired instead of deleting
  update public.rst_matchmaking_queue
  set status = 'expired'
  where status = 'waiting'
    and last_seen_at < now() - interval '25 seconds';

  if not p_allow_self and v_clean_client <> '' then
    select * into v_existing
    from public.rst_matchmaking_queue
    where client_id = v_clean_client
      and status = 'matched'
      and last_seen_at > now() - interval '30 seconds'
    order by last_seen_at desc
    limit 1;

    if found then
      return jsonb_build_object(
        'status', 'matched',
        'queue_id', v_existing.queue_id,
        'room_code', v_existing.room_code,
        'player_id', v_existing.player_id,
        'side', v_existing.side,
        'codename', v_existing.codename
      );
    end if;

    update public.rst_matchmaking_queue
    set status = 'replaced'
    where client_id = v_clean_client and status = 'waiting';
  end if;

  select * into v_partner
  from public.rst_matchmaking_queue
  where status = 'waiting'
    and last_seen_at >= now() - interval '25 seconds'
    and (p_allow_self or client_id <> v_clean_client)
  order by random()
  limit 1
  for update skip locked;

  if found then
    v_chosen_map := coalesce(nullif(v_partner.map_id, ''), p_map_id);

    insert into public.rst_rooms (room_code, map_id, status, state_json, updated_at, expires_at)
    values (
      p_room_code,
      v_chosen_map,
      'playing',
      jsonb_set(
        jsonb_set(
          jsonb_set(
            p_initial_room_state,
            '{map_id}',
            to_jsonb(v_chosen_map)
          ),
          '{west,codename}',
          to_jsonb(v_partner.codename)
        ),
        '{east,codename}',
        to_jsonb(p_codename)
      ),
      now(),
      now() + interval '4 hours'
    );

    update public.rst_matchmaking_queue
    set status = 'matched',
        room_code = p_room_code,
        player_id = p_west_player_id,
        side = 'west',
        last_seen_at = now()
    where queue_id = v_partner.queue_id;

    insert into public.rst_matchmaking_queue (
      queue_id, client_id, codename, map_id, status, room_code, player_id, side, last_seen_at
    ) values (
      p_queue_id, v_clean_client, p_codename, p_map_id, 'matched',
      p_room_code, p_east_player_id, 'east', now()
    );

    return jsonb_build_object(
      'status', 'matched',
      'queue_id', p_queue_id,
      'room_code', p_room_code,
      'player_id', p_east_player_id,
      'side', 'east',
      'codename', p_codename
    );
  end if;

  insert into public.rst_matchmaking_queue (
    queue_id, client_id, codename, map_id, status, last_seen_at
  ) values (
    p_queue_id, v_clean_client, p_codename, p_map_id, 'waiting', now()
  );

  return jsonb_build_object(
    'status', 'waiting',
    'queue_id', p_queue_id,
    'codename', p_codename
  );
end;
$$;

create or replace function public.rst_matchmake_status(
  p_queue_id text,
  p_secret text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_row record;
begin
  if not private.rst_is_authorized(p_secret) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  update public.rst_matchmaking_queue
  set last_seen_at = now()
  where queue_id = p_queue_id
  returning * into v_row;

  if not found then
    return jsonb_build_object('status', 'expired', 'queue_id', p_queue_id);
  end if;

  return jsonb_build_object(
    'status', v_row.status,
    'queue_id', v_row.queue_id,
    'room_code', v_row.room_code,
    'player_id', v_row.player_id,
    'side', v_row.side,
    'codename', v_row.codename
  );
end;
$$;

create or replace function public.rst_matchmake_cancel(
  p_queue_id text,
  p_secret text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  if not private.rst_is_authorized(p_secret) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  update public.rst_matchmaking_queue
  set status = 'cancelled',
      last_seen_at = now()
  where queue_id = p_queue_id
    and status = 'waiting';

  return jsonb_build_object('status', 'cancelled', 'queue_id', p_queue_id);
end;
$$;
