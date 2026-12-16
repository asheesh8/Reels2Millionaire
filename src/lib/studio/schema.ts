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
alter table studio_edit add column if not exists set_by text;
alter table studio_edit add column if not exists lyrics jsonb not null default '{}';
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
alter table studio_export add column if not exists lyrics jsonb;
create table if not exists studio_seed (name text primary key, done_at timestamptz not null default now());
-- One-time: Ashish asked for Astra's pick "Apna Bana Le" (official Zee Music Company upload) on full-video-01,
-- hook lined up near 0:47 (the hands moment). Link only, never downloaded. Runs once; deleting the song keeps it deleted.
do $seed$ begin
  insert into studio_seed (name) values ('apna-bana-le-full-video-01') on conflict (name) do nothing;
  if found then
    insert into studio_track (id, name, pathname, size, duration, youtube_id)
      values ('yt-apna-bana-le', 'Apna Bana Le · Arijit Singh (Bhediya)', '', 0, null, 'ElZfdU54Cp8')
      on conflict (id) do nothing;
    insert into studio_edit (clip_id, track_id, settings, updated_at)
      values ('full-video-01/full-video-01.mp4', 'yt-apna-bana-le',
              '{"songAt0":18,"musicIn":0,"musicOut":null,"volume":0.8,"fadeIn":0.5,"fadeOut":1.5}', now())
      on conflict (clip_id) do update set track_id = excluded.track_id, settings = excluded.settings, updated_at = now();
  end if;
end $seed$;
-- One-time: Ashish asked for "Be By You" (Luke Combs, official lyric video on the Luke Combs channel) on full-video-02.
-- Song starts at 0:22 (start of the "breeze ... holler" line), so the title line "I just wanna be by you" (song 1:05.5-1:09)
-- lands on the kitchen slow dance (reel 0:42.2-0:47.3). Link only, never downloaded.
do $seed2$ begin
  insert into studio_seed (name) values ('be-by-you-full-video-02') on conflict (name) do nothing;
  if found then
    insert into studio_track (id, name, pathname, size, duration, youtube_id)
      values ('yt-be-by-you', 'Be By You · Luke Combs', '', 0, null, 'x10Eo-yoLTA')
      on conflict (id) do nothing;
    insert into studio_edit (clip_id, track_id, settings, updated_at)
      values ('full-video-02/full-video-02.mp4', 'yt-be-by-you',
              '{"songAt0":22,"musicIn":0,"musicOut":null,"volume":0.8,"fadeIn":0.4,"fadeOut":2.5}', now())
      on conflict (clip_id) do update set track_id = excluded.track_id, settings = excluded.settings, updated_at = now();
  end if;
end $seed2$;
-- One-time: music reel 3 "Araw-Araw" (Ben&Ben, official lyric video on the Ben&Ben channel) on full-video-03.
-- Song starts at 0:54.5 (just before the first verse line), so the build lands on the proposal (reel ~0:43.8)
-- and the first title chorus (song 1:42.1) lands on the church wedding (reel 0:47.1-0:52.1). Link only, never downloaded.
do $seed3$ begin
  insert into studio_seed (name) values ('araw-araw-full-video-03') on conflict (name) do nothing;
  if found then
    insert into studio_track (id, name, pathname, size, duration, youtube_id)
      values ('yt-araw-araw', 'Araw-Araw · Ben&Ben', '', 0, null, 'V4qjAyb4lNI')
      on conflict (id) do nothing;
    insert into studio_edit (clip_id, track_id, settings, updated_at)
      values ('full-video-03/full-video-03.mp4', 'yt-araw-araw',
              '{"songAt0":54.5,"musicIn":0,"musicOut":null,"volume":0.8,"fadeIn":0.6,"fadeOut":2.5}', now())
      on conflict (clip_id) do update set track_id = excluded.track_id, settings = excluded.settings, updated_at = now();
  end if;
end $seed3$;
`;
