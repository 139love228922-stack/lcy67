create table if not exists word_vault (
  id          serial primary key,
  word        text not null,
  source      text not null,
  rank        text not null,
  answer      text not null,
  choices     text not null,
  clip_id     text,
  clip_start  integer,
  clip_end    integer,
  clip_title  text,
  saved_at    timestamptz not null default now()
);

create unique index if not exists word_vault_word_source_idx on word_vault (word, source);

create table if not exists activity_log (
  id         serial primary key,
  user_id    text,
  email      text not null default '',
  action     text not null,
  detail     text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists activity_log_created_idx on activity_log (created_at desc);

create table if not exists user_bans (
  user_id    text primary key,
  email      text not null,
  reason     text not null default '',
  banned_at  timestamptz not null default now()
);

create index if not exists user_bans_email_idx on user_bans (email);
