alter table custom_questions add column if not exists clip_id text;
alter table custom_questions add column if not exists clip_start integer;
alter table custom_questions add column if not exists clip_end integer;
alter table custom_questions add column if not exists clip_title text;
