-- Visitor reports from wasfun.lol/feedback and the overlay's tray, written by
-- the server only (POST /api/feedback with the service role,
-- src/lib/feedback/store.ts). The Feedback to Issues workflow
-- (scripts/feedback_to_issues.mjs) files each new row as an issue in the
-- private repository and deletes filed rows and their screenshots after 14
-- days (the issue keeps the text).
--
-- No account can read or write either through the public API: RLS is on with
-- no policies and anon/authenticated hold no grants. No IP address or account
-- is stored; the browser line is kept to reproduce bugs. Idempotent.

create table if not exists public.feedback_reports (
  id text primary key,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('bug', 'data', 'idea', 'other')),
  source text not null default 'web' check (source in ('web', 'overlay')),
  title text not null check (length(title) <= 200),
  body text not null check (length(body) <= 12000),
  labels text[] not null default '{}',
  image_paths text[] not null default '{}' check (cardinality(image_paths) <= 3),
  status text not null default 'new' check (status in ('new', 'filing', 'filed')),
  issue_number integer,
  filed_at timestamptz
);

create index if not exists feedback_reports_status_created on public.feedback_reports (status, created_at);

alter table public.feedback_reports enable row level security;
revoke all on public.feedback_reports from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback-screenshots', 'feedback-screenshots', false, 1300000, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
