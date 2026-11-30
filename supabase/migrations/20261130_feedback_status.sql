-- What a visitor who sent a report can see again, and how to reach them
-- (owner decision 2026-11-30: replies must reach the people who report).
--
-- feedback_status: one row per report, written by the server when the report
-- comes in (POST /api/feedback) and kept up to date by the Feedback to Issues
-- workflow (scripts/feedback_to_issues.mjs): the private issue, the public
-- GitHub issue when the visitor chose to post it, open/closed, and the replies
-- the team marked for the reporter. The status page /feedback/r/<id> reads it
-- with the service role. It holds no visitor text: only the team's replies.
-- Deleted 180 days after the report.
--
-- feedback_contacts: the email address a visitor gave (optional, only while
-- the form offers it), used only to send the team's replies to that report.
-- Deleted 90 days after the report.
--
-- feedback_reports.public / public_body: whether the visitor ticked "post
-- publicly", and the text that may be posted (what they wrote, the page,
-- language, overlay version and patch; never screenshots, browser or email).
--
-- No account can read or write any of this through the public API: RLS is on
-- with no policies and anon/authenticated hold no grants. Idempotent.

alter table public.feedback_reports add column if not exists public boolean not null default false;
alter table public.feedback_reports add column if not exists public_body text check (public_body is null or length(public_body) <= 12000);

create table if not exists public.feedback_status (
  id text primary key,
  received_at timestamptz not null default now(),
  locale text,
  issue_number integer,
  public_issue_url text,
  state text not null default 'open' check (state in ('open', 'closed')),
  replies jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.feedback_contacts (
  id text primary key,
  email text not null check (length(email) between 3 and 254),
  created_at timestamptz not null default now()
);

alter table public.feedback_status enable row level security;
alter table public.feedback_contacts enable row level security;
revoke all on public.feedback_status from anon, authenticated;
revoke all on public.feedback_contacts from anon, authenticated;
