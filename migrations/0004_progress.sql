create table if not exists player_progress (
  user_id    text primary key,
  best_score integer not null default 0,
  miss_ids   text not null default '[]',
  updated_at timestamptz not null default now()
);
