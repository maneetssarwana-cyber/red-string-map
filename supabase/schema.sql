-- Atlas of Convergence (PS 03) — Supabase PostgreSQL Schema & Atomic Matchmaking RPCs
-- Run this SQL in your Supabase SQL Editor before deploying to Vercel.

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
  status text not null default 'waiting', -- 'waiting' | 'matched' | 'cancelled'
  room_code text,
  player_id text,
  side text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists idx_rst_queue_waiting on public.rst_matchmaking_queue (status, last_seen_at);
create index if not exists idx_rst_queue_client on public.rst_matchmaking_queue (client_id, status);

-- Strict Row-Level Security: lock down direct browser/anon access.
-- Only backend serverless functions using SUPABASE_SERVICE_ROLE_KEY may access these tables.
alter table public.rst_rooms enable row level security;
alter table public.rst_matchmaking_queue enable row level security;

-- Atomic random matchmaking RPC using transaction advisory lock + SKIP LOCKED.
create or replace function public.rst_matchmake_enqueue(
  p_queue_id text,
  p_client_id text,
  p_codename text,
  p_map_id text,
  p_allow_self boolean,
  p_room_code text,
  p_west_player_id text,
  p_east_player_id text,
  p_initial_room_state jsonb
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_partner record;
  v_existing record;
  v_clean_client text := coalesce(nullif(trim(p_client_id), ''), p_queue_id);
begin
  perform pg_advisory_xact_lock(hashtext('rst_matchmake_global'));

  -- Prune expired waiting entries (>25s without heartbeat) & old finished entries
  delete from public.rst_matchmaking_queue
  where (status = 'waiting' and last_seen_at < now() - interval '25 seconds')
     or (status <> 'waiting' and last_seen_at < now() - interval '15 minutes');

  delete from public.rst_rooms where expires_at < now();

  -- Guard against one participant receiving multiple simultaneous matches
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

    -- Replace any prior waiting entry for this same client_id
    delete from public.rst_matchmaking_queue
    where client_id = v_clean_client and status = 'waiting';
  end if;

  -- Pick an eligible waiting participant uniformly at random
  select * into v_partner
  from public.rst_matchmaking_queue
  where status = 'waiting'
    and last_seen_at >= now() - interval '25 seconds'
    and (p_allow_self or client_id <> v_clean_client)
  order by random()
  limit 1
  for update skip locked;

  if found then
    insert into public.rst_rooms (room_code, map_id, status, state_json, updated_at, expires_at)
    values (
      p_room_code,
      coalesce(nullif(v_partner.map_id, ''), p_map_id),
      'playing',
      jsonb_set(
        jsonb_set(
          p_initial_room_state,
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
