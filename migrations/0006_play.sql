alter table custom_questions add column if not exists ask text not null default 'choice';
alter table custom_questions add column if not exists prompt text not null default '';

create table if not exists seed_edits (
  seed_id    integer primary key,
  word       text not null,
  source     text not null,
  rank       text not null,
  answer     text not null,
  choices    text not null,
  ask        text not null default 'choice',
  prompt     text not null default '',
  deleted    boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists reports (
  id           serial primary key,
  question_id  integer not null,
  word         text not null,
  source       text not null,
  message      text not null,
  suggestion   text not null default '',
  status       text not null default 'open',
  created_by   text not null default '',
  created_at   timestamptz not null default now()
);
