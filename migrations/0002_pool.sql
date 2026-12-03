create table if not exists custom_questions (
  id         serial primary key,
  word       text not null,
  source     text not null,
  rank       text not null,
  answer     text not null,
  choices    text not null,
  created_by text not null,
  updated_at timestamptz not null default now()
);

create table if not exists rankings (
  user_id      text primary key,
  display_name text not null,
  score        integer not null,
  correct      integer not null,
  total        integer not null,
  updated_at   timestamptz not null default now()
);

create index if not exists rankings_score_idx on rankings (score desc, updated_at asc);
