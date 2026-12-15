/** Studio tables in the owner's Neon database. Safe to run on every cold start. */
export const STUDIO_SCHEMA = `
create table if not exists studio_agent (
  id text primary key,
  name text not null,
  role text not null default '',
  status text not null default 'idle',
  detail text not null default '',
  last_seen timestamptz,
  sort int not null default 0
);
create table if not exists studio_message (
  id text primary key,
  ts timestamptz not null default now(),
  sender text not null,
  recipient text not null default 'team',
  body text not null,
  source text not null default 'room',
  delivered boolean not null default true
);
create index if not exists studio_message_ts on studio_message (ts);
create table if not exists studio_channel (
  id text primary key,
  data jsonb not null,
  sort int not null default 0
);
create table if not exists studio_job (
  id text primary key,
  title text not null,
  channel_id text not null default 'studio',
  stages jsonb not null,
  note text,
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
create table if not exists studio_video (
  id text primary key,
  channel_id text not null default 'studio',
  title text not null,
  episode text not null default '',
  length text not null default '',
  caption text not null default '',
  hashtags jsonb not null default '[]',
  platforms jsonb not null default '["tiktok","youtube"]',
  status text not null default 'review',
  slot text,
  ready_at text not null default '',
  file_url text,
  updated_at timestamptz not null default now()
);
create table if not exists studio_clip (
  id text primary key,
  job_id text not null,
  shot text,
  kind text not null default 'clip',
  source text not null default 'mac',
  label text not null default '',
  pathname text not null,
  size int not null default 0,
  duration real,
  fps real,
  width int,
  height int,
  rendered_at timestamptz not null default now(),
  uploaded_at timestamptz not null default now()
);
create index if not exists studio_clip_job on studio_clip (job_id, rendered_at desc);
alter table studio_clip add column if not exists poster text;
alter table studio_message add column if not exists options jsonb;
alter table studio_message add column if not exists reply_to text;
alter table studio_message add column if not exists chosen text;
create table if not exists studio_track (
  id text primary key,
  name text not null,
  pathname text not null,
  size int not null default 0,
  duration real,
  created_at timestamptz not null default now()
);
alter table studio_track add column if not exists youtube_id text;
create table if not exists studio_edit (
  clip_id text primary key,
  track_id text,
  settings jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
create table if not exists studio_export (
  id text primary key,
  clip_id text not null,
  with_music boolean not null default true,
  track_id text,
  settings jsonb not null default '{}',
  status text not null default 'queued',
  result text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
`;
