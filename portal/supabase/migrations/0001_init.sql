-- =============================================================================
-- noedu student portal: initial schema
--
-- Design notes (see SPEC.md "Schema corrections"):
--   * Every table has RLS enabled. Policies never SELECT from the table they
--     protect; cross-table checks go through SECURITY DEFINER helpers with
--     `set search_path = ''`, which read as the table owner and so bypass RLS
--     (no "infinite recursion detected in policy").
--   * Privileged columns (roles, decisions, approvals, evaluations) are guarded
--     by BEFORE triggers, not just by policies. A caller is "privileged" when
--     it is an admin, the service role, or a direct database session with no
--     PostgREST JWT (SQL editor, migrations).
--   * GitHub OAuth tokens live in `private.github_tokens`. The `private`
--     schema is not exposed through the Data API and only the service role can
--     reach it, through two SECURITY DEFINER functions.
--   * `applications.llm_evaluation` / `eval_error` are not column-granted to
--     `authenticated`, so students cannot read them even for their own row.
--     Reviewers and admins read them through `public.get_application_evaluation()`.
--   * audit_log rows are written only by SECURITY DEFINER triggers.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Schemas
-- -----------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon, authenticated;
grant usage on schema private to service_role;

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------

create table public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  email            text not null,
  full_name        text not null check (char_length(full_name) between 1 and 200),
  school           text check (school is null or char_length(school) <= 200),
  country          text check (country is null or char_length(country) <= 100),
  role             text not null default 'student'
                     check (role in ('student', 'reviewer', 'admin')),
  github_username  text,
  github_linked_at timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table public.cohorts (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  status     text not null default 'draft'
               check (status in ('draft', 'open', 'closed')),
  opens_at   timestamptz,
  closes_at  timestamptz,
  created_at timestamptz not null default now()
);

create table public.applications (
  id                  uuid primary key default gen_random_uuid(),
  student_id          uuid not null references public.profiles (id) on delete cascade,
  cohort_id           uuid not null references public.cohorts (id) on delete restrict,
  project_title       text not null check (char_length(project_title) between 3 and 200),
  repo_full_name      text not null check (repo_full_name ~ '^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$'),
  repo_url            text not null check (repo_url ~ '^https://github\.com/'),
  proposal_path       text not null,
  estimated_gpu_hours numeric(10, 1) not null
                        check (estimated_gpu_hours > 0 and estimated_gpu_hours <= 100000),
  target_hardware     text not null
                        check (target_hardware in ('H100', 'A100 80GB', 'A100 40GB', 'L40S', 'A10G', 'T4', 'other')),
  preferred_provider  text not null
                        check (preferred_provider in ('Modal', 'Runpod', 'Together AI', 'Lambda', 'AWS', 'no preference')),
  decision            text not null default 'pending'
                        check (decision in ('pending', 'in_review', 'approved', 'rejected')),
  reviewer_id         uuid references public.profiles (id) on delete set null,
  reviewer_notes      text,
  decision_date       timestamptz,
  llm_evaluation      jsonb,
  evaluated_at        timestamptz,
  eval_error          text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (student_id, cohort_id),
  -- Nobody reviews their own application.
  check (reviewer_id is null or reviewer_id <> student_id)
);

create table public.tranches (
  id                   uuid primary key default gen_random_uuid(),
  application_id       uuid not null references public.applications (id) on delete cascade,
  tranche_number       int not null check (tranche_number between 1 and 3),
  provider             text not null
                         check (provider in ('Modal', 'Runpod', 'Together AI', 'Lambda', 'AWS', 'other')),
  -- Opaque reference the usage adapter needs (provider workspace/project id).
  provider_account_ref text,
  amount_allocated     numeric(12, 2) not null check (amount_allocated >= 0),
  amount_used          numeric(12, 2) not null default 0 check (amount_used >= 0),
  status               text not null default 'pending'
                         check (status in ('pending', 'active', 'exhausted', 'revoked')),
  approved_by          uuid references public.profiles (id) on delete set null,
  approved_at          timestamptz,
  warned_80_at         timestamptz,
  created_at           timestamptz not null default now(),
  unique (application_id, tranche_number)
);

create table public.usage_logs (
  id              bigint generated always as identity primary key,
  application_id  uuid not null references public.applications (id) on delete cascade,
  tranche_id      uuid references public.tranches (id) on delete set null,
  provider        text not null,
  gpu_hours       numeric(12, 3) not null default 0 check (gpu_hours >= 0),
  dollars_spent   numeric(12, 2) not null default 0 check (dollars_spent >= 0),
  utilization_pct numeric(5, 2) check (utilization_pct is null or utilization_pct between 0 and 100),
  polled_at       timestamptz not null default now()
);

create table public.milestones (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  tranche_id     uuid references public.tranches (id) on delete set null,
  submission_url text not null check (submission_url ~ '^https?://'),
  logs_url       text check (logs_url is null or logs_url ~ '^https?://'),
  description    text not null check (char_length(description) between 1 and 5000),
  reviewer_notes text,
  approved       boolean not null default false,
  reviewed_by    uuid references public.profiles (id) on delete set null,
  reviewed_at    timestamptz,
  created_at     timestamptz not null default now()
);

create table public.outputs (
  id                      uuid primary key default gen_random_uuid(),
  application_id          uuid not null references public.applications (id) on delete cascade,
  output_type             text not null
                            check (output_type in ('paper', 'repo', 'blog', 'preprint', 'competition')),
  url                     text not null check (url ~ '^https?://'),
  venue                   text,
  acknowledgment_verified boolean not null default false,
  created_at              timestamptz not null default now()
);

create table public.sponsors (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null,
  provider           text,
  credits_donated    numeric(12, 2) not null default 0 check (credits_donated >= 0),
  credits_used       numeric(12, 2) not null default 0 check (credits_used >= 0),
  partnership_start  date,
  renewal_date       date,
  contact_email      text,
  status             text not null default 'pending'
                       check (status in ('active', 'pending', 'expired')),
  created_at         timestamptz not null default now()
);

create table public.audit_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid references public.profiles (id) on delete set null,
  action      text not null,
  target_type text not null,
  target_id   uuid,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create table private.github_tokens (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  ciphertext text not null,
  iv         text not null,
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Indexes (foreign keys used in policies and joins)
-- -----------------------------------------------------------------------------
create index applications_student_id_idx  on public.applications (student_id);
create index applications_reviewer_id_idx on public.applications (reviewer_id);
create index applications_cohort_id_idx   on public.applications (cohort_id);
create index applications_decision_idx    on public.applications (decision);
create index applications_proposal_path_idx on public.applications (proposal_path);
create index tranches_application_id_idx  on public.tranches (application_id);
create index tranches_status_idx          on public.tranches (status);
create index usage_logs_application_id_idx on public.usage_logs (application_id);
create index usage_logs_tranche_id_idx    on public.usage_logs (tranche_id, polled_at desc);
create index milestones_application_id_idx on public.milestones (application_id);
create index milestones_tranche_id_idx    on public.milestones (tranche_id);
create index outputs_application_id_idx   on public.outputs (application_id);
create index audit_log_created_at_idx     on public.audit_log (created_at desc);
create index audit_log_target_idx         on public.audit_log (target_type, target_id);
create index profiles_role_idx            on public.profiles (role);

-- -----------------------------------------------------------------------------
-- Helper functions (SECURITY DEFINER, empty search_path)
-- -----------------------------------------------------------------------------

-- Role of the calling user, read without going through profiles RLS.
create or replace function public.current_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid()
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.role = 'admin' from public.profiles p where p.id = auth.uid()), false)
$$;

create or replace function public.is_reviewer()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.role in ('reviewer', 'admin') from public.profiles p where p.id = auth.uid()), false)
$$;

-- True for admins, the service role, and direct DB sessions that carry no
-- PostgREST JWT (SQL editor, migrations, the auth server's own connection).
-- A request arriving through the Data API (session_user = authenticator)
-- without a role claim is never privileged.
create or replace function public.is_privileged()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with c as (
    select coalesce(
      nullif(current_setting('request.jwt.claim.role', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
      ''
    ) as jwt_role
  )
  select
    (select jwt_role from c) = 'service_role'
    or ((select jwt_role from c) = '' and session_user <> 'authenticator')
    or public.is_admin()
$$;

create or replace function public.owns_application(app_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.applications a
    where a.id = app_id and a.student_id = auth.uid()
  )
$$;

create or replace function public.is_assigned_reviewer(app_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.applications a
    where a.id = app_id and a.reviewer_id = auth.uid()
  )
$$;

-- Anyone allowed to see an application's child rows (tranches, usage, milestones, outputs).
create or replace function public.can_view_application(app_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or exists (
    select 1 from public.applications a
    where a.id = app_id
      and (a.student_id = auth.uid() or a.reviewer_id = auth.uid())
  )
$$;

-- Storage: may the caller read this object in the proposals bucket?
create or replace function public.can_read_proposal(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (storage.foldername(object_name))[1] = auth.uid()::text
    or public.is_admin()
    or exists (
      select 1 from public.applications a
      where a.proposal_path = object_name and a.reviewer_id = auth.uid()
    )
$$;

-- Reviewers get the applicant's name/school/country/github handle for their
-- assigned applications only, without a SELECT policy on profiles (which
-- would also expose email).
create or replace function public.reviewer_applicant(app_id uuid)
returns table (full_name text, school text, country text, github_username text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.full_name, p.school, p.country, p.github_username
  from public.applications a
  join public.profiles p on p.id = a.student_id
  where a.id = app_id
    and (a.reviewer_id = auth.uid() or public.is_admin())
$$;

-- LLM evaluation is reviewer/admin only (not column-granted to authenticated).
create or replace function public.get_application_evaluation(app_id uuid)
returns table (llm_evaluation jsonb, evaluated_at timestamptz, eval_error text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.llm_evaluation, a.evaluated_at, a.eval_error
  from public.applications a
  where a.id = app_id
    and (a.reviewer_id = auth.uid() or public.is_admin())
$$;

-- Public, aggregate-only stats for /impact.
create or replace function public.impact_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'approved_fellows',
      (select count(distinct a.student_id) from public.applications a where a.decision = 'approved'),
    'total_gpu_hours',
      (select coalesce(sum(u.gpu_hours), 0) from public.usage_logs u),
    'outputs_by_type',
      coalesce(
        (select jsonb_object_agg(t.output_type, t.n)
           from (select o.output_type, count(*) as n
                   from public.outputs o
                  group by o.output_type) t),
        '{}'::jsonb
      )
  )
$$;

-- GitHub token storage, service role only.
create or replace function public.store_github_token(p_user_id uuid, p_ciphertext text, p_iv text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into private.github_tokens (user_id, ciphertext, iv, updated_at)
  values (p_user_id, p_ciphertext, p_iv, now())
  on conflict (user_id) do update
    set ciphertext = excluded.ciphertext,
        iv = excluded.iv,
        updated_at = now()
$$;

create or replace function public.get_github_token(p_user_id uuid)
returns table (ciphertext text, iv text)
language sql
stable
security definer
set search_path = ''
as $$
  select t.ciphertext, t.iv from private.github_tokens t where t.user_id = p_user_id
$$;

-- Atomic tranche usage update for the cron job (service role only).
create or replace function public.record_tranche_usage(
  p_tranche_id uuid,
  p_gpu_hours numeric,
  p_dollars numeric,
  p_utilization numeric,
  p_polled_at timestamptz
)
returns table (amount_used numeric, amount_allocated numeric, status text, warned_80_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_app uuid;
  v_provider text;
begin
  select t.application_id, t.provider into v_app, v_provider
  from public.tranches t where t.id = p_tranche_id;
  if v_app is null then
    raise exception 'tranche % not found', p_tranche_id;
  end if;

  insert into public.usage_logs (application_id, tranche_id, provider, gpu_hours, dollars_spent, utilization_pct, polled_at)
  values (v_app, p_tranche_id, v_provider, p_gpu_hours, p_dollars, p_utilization, p_polled_at);

  return query
  update public.tranches t
     set amount_used = t.amount_used + p_dollars
   where t.id = p_tranche_id
  returning t.amount_used, t.amount_allocated, t.status, t.warned_80_at;
end;
$$;

-- -----------------------------------------------------------------------------
-- Function privileges
-- Postgres grants EXECUTE to PUBLIC by default and Supabase also grants it to
-- anon/authenticated, so revoke and re-grant explicitly.
-- -----------------------------------------------------------------------------
revoke execute on function public.current_role()                  from public, anon, authenticated;
revoke execute on function public.is_admin()                      from public, anon, authenticated;
revoke execute on function public.is_reviewer()                   from public, anon, authenticated;
revoke execute on function public.is_privileged()                 from public, anon, authenticated;
revoke execute on function public.owns_application(uuid)          from public, anon, authenticated;
revoke execute on function public.is_assigned_reviewer(uuid)      from public, anon, authenticated;
revoke execute on function public.can_view_application(uuid)      from public, anon, authenticated;
revoke execute on function public.can_read_proposal(text)         from public, anon, authenticated;
revoke execute on function public.reviewer_applicant(uuid)        from public, anon, authenticated;
revoke execute on function public.get_application_evaluation(uuid) from public, anon, authenticated;
revoke execute on function public.impact_stats()                  from public, anon, authenticated;
revoke execute on function public.store_github_token(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.get_github_token(uuid)          from public, anon, authenticated;
revoke execute on function public.record_tranche_usage(uuid, numeric, numeric, numeric, timestamptz) from public, anon, authenticated;

grant execute on function public.current_role()                   to authenticated, service_role;
grant execute on function public.is_admin()                       to authenticated, service_role;
grant execute on function public.is_reviewer()                    to authenticated, service_role;
grant execute on function public.is_privileged()                  to authenticated, service_role;
grant execute on function public.owns_application(uuid)           to authenticated, service_role;
grant execute on function public.is_assigned_reviewer(uuid)       to authenticated, service_role;
grant execute on function public.can_view_application(uuid)       to authenticated, service_role;
grant execute on function public.can_read_proposal(text)          to authenticated, service_role;
grant execute on function public.reviewer_applicant(uuid)         to authenticated, service_role;
grant execute on function public.get_application_evaluation(uuid) to authenticated, service_role;
grant execute on function public.impact_stats()                   to anon, authenticated, service_role;
grant execute on function public.store_github_token(uuid, text, text) to service_role;
grant execute on function public.get_github_token(uuid)           to service_role;
grant execute on function public.record_tranche_usage(uuid, numeric, numeric, numeric, timestamptz) to service_role;

-- -----------------------------------------------------------------------------
-- Triggers: profiles
-- -----------------------------------------------------------------------------

-- Create the profile row when an auth user is created. Role is never read
-- from user metadata (the client controls raw_user_meta_data).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    left(
      coalesce(
        nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
        nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
        'Student'
      ),
      200
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep profiles.email in sync with auth.users.email.
create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

-- Students may change only full_name, school, country.
create or replace function public.profiles_guard_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  if public.is_privileged() then
    return new;
  end if;
  if new.id               is distinct from old.id
     or new.role             is distinct from old.role
     or new.email            is distinct from old.email
     or new.github_username  is distinct from old.github_username
     or new.github_linked_at is distinct from old.github_linked_at
     or new.created_at       is distinct from old.created_at then
    raise exception 'only full_name, school and country can be changed'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profiles_guard_update
  before update on public.profiles
  for each row execute function public.profiles_guard_update();

create or replace function public.profiles_audit_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_log (actor_id, action, target_type, target_id, details)
  values (auth.uid(), 'role_change', 'profile', new.id,
          jsonb_build_object('from', old.role, 'to', new.role));
  return new;
end;
$$;

create trigger profiles_audit_role
  after update of role on public.profiles
  for each row
  when (old.role is distinct from new.role)
  execute function public.profiles_audit_role();

-- -----------------------------------------------------------------------------
-- Triggers: applications
-- -----------------------------------------------------------------------------

create or replace function public.applications_guard_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.created_at := now();
  new.updated_at := now();
  if not public.is_privileged() then
    new.student_id     := auth.uid();
    new.decision       := 'pending';
    new.llm_evaluation := null;
    new.evaluated_at   := null;
    new.eval_error     := null;
    new.reviewer_id    := null;
    new.reviewer_notes := null;
    new.decision_date  := null;
  end if;
  if new.reviewer_id is not null and not exists (
    select 1 from public.profiles p
    where p.id = new.reviewer_id and p.role in ('reviewer', 'admin')
  ) then
    raise exception 'reviewer_id must reference a reviewer or admin' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger applications_guard_insert
  before insert on public.applications
  for each row execute function public.applications_guard_insert();

-- Assigned reviewers may change only reviewer_notes, decision, decision_date.
-- Students have no UPDATE policy; this trigger is the second line of defence.
create or replace function public.applications_guard_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();

  if not public.is_privileged() then
    if old.reviewer_id is distinct from auth.uid() then
      raise exception 'not allowed to update this application' using errcode = '42501';
    end if;
    if new.id                  is distinct from old.id
       or new.student_id          is distinct from old.student_id
       or new.cohort_id           is distinct from old.cohort_id
       or new.project_title       is distinct from old.project_title
       or new.repo_full_name      is distinct from old.repo_full_name
       or new.repo_url            is distinct from old.repo_url
       or new.proposal_path       is distinct from old.proposal_path
       or new.estimated_gpu_hours is distinct from old.estimated_gpu_hours
       or new.target_hardware     is distinct from old.target_hardware
       or new.preferred_provider  is distinct from old.preferred_provider
       or new.reviewer_id         is distinct from old.reviewer_id
       or new.llm_evaluation      is distinct from old.llm_evaluation
       or new.evaluated_at        is distinct from old.evaluated_at
       or new.eval_error          is distinct from old.eval_error
       or new.created_at          is distinct from old.created_at then
      raise exception 'reviewers may only change reviewer_notes, decision and decision_date'
        using errcode = '42501';
    end if;
  end if;

  if new.decision is distinct from old.decision
     and new.decision in ('approved', 'rejected')
     and new.decision_date is not distinct from old.decision_date then
    new.decision_date := now();
  end if;

  if new.reviewer_id is distinct from old.reviewer_id
     and new.reviewer_id is not null
     and not exists (
       select 1 from public.profiles p
       where p.id = new.reviewer_id and p.role in ('reviewer', 'admin')
     ) then
    raise exception 'reviewer_id must reference a reviewer or admin' using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger applications_guard_update
  before update on public.applications
  for each row execute function public.applications_guard_update();

create or replace function public.applications_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.decision is distinct from old.decision then
    insert into public.audit_log (actor_id, action, target_type, target_id, details)
    values (auth.uid(), 'decision_change', 'application', new.id,
            jsonb_build_object('from', old.decision, 'to', new.decision));
  end if;
  if new.reviewer_id is distinct from old.reviewer_id then
    insert into public.audit_log (actor_id, action, target_type, target_id, details)
    values (auth.uid(), 'reviewer_assigned', 'application', new.id,
            jsonb_build_object('from', old.reviewer_id, 'to', new.reviewer_id));
  end if;
  return new;
end;
$$;

create trigger applications_audit
  after update on public.applications
  for each row execute function public.applications_audit();

-- -----------------------------------------------------------------------------
-- Triggers: tranches (writes are admin/service only via RLS; this stamps and audits)
-- -----------------------------------------------------------------------------

create or replace function public.tranches_stamp_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'active'
     and (tg_op = 'INSERT' or old.status is distinct from 'active')
     and new.approved_at is null then
    new.approved_by := coalesce(new.approved_by, auth.uid());
    new.approved_at := now();
  end if;
  return new;
end;
$$;

create trigger tranches_stamp_approval
  before insert or update on public.tranches
  for each row execute function public.tranches_stamp_approval();

create or replace function public.tranches_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status is distinct from 'active') then
    insert into public.audit_log (actor_id, action, target_type, target_id, details)
    values (auth.uid(), 'tranche_approved', 'tranche', new.id,
            jsonb_build_object('application_id', new.application_id,
                               'tranche_number', new.tranche_number,
                               'amount_allocated', new.amount_allocated));
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    insert into public.audit_log (actor_id, action, target_type, target_id, details)
    values (auth.uid(), 'tranche_status_change', 'tranche', new.id,
            jsonb_build_object('from', old.status, 'to', new.status));
  end if;
  return new;
end;
$$;

create trigger tranches_audit
  after insert or update on public.tranches
  for each row execute function public.tranches_audit();

-- -----------------------------------------------------------------------------
-- Triggers: milestones
-- -----------------------------------------------------------------------------

create or replace function public.milestones_guard_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.created_at := now();
  if not public.is_privileged() then
    new.approved       := false;
    new.reviewed_by    := null;
    new.reviewed_at    := null;
    new.reviewer_notes := null;
  end if;
  if new.tranche_id is not null and not exists (
    select 1 from public.tranches t
    where t.id = new.tranche_id and t.application_id = new.application_id
  ) then
    raise exception 'tranche does not belong to this application' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger milestones_guard_insert
  before insert on public.milestones
  for each row execute function public.milestones_guard_insert();

-- Reviewers may change only reviewer_notes, approved, reviewed_by, reviewed_at.
-- reviewed_by/reviewed_at are stamped by the trigger, not trusted from the client.
create or replace function public.milestones_guard_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_privileged() then
    if not public.is_assigned_reviewer(old.application_id) then
      raise exception 'not allowed to update this milestone' using errcode = '42501';
    end if;
    if new.id                is distinct from old.id
       or new.application_id    is distinct from old.application_id
       or new.tranche_id        is distinct from old.tranche_id
       or new.submission_url    is distinct from old.submission_url
       or new.logs_url          is distinct from old.logs_url
       or new.description       is distinct from old.description
       or new.created_at        is distinct from old.created_at then
      raise exception 'reviewers may only change reviewer_notes and approved'
        using errcode = '42501';
    end if;
  end if;

  if new.approved is distinct from old.approved
     or new.reviewer_notes is distinct from old.reviewer_notes then
    new.reviewed_by := coalesce(auth.uid(), new.reviewed_by);
    new.reviewed_at := now();
  end if;
  return new;
end;
$$;

create trigger milestones_guard_update
  before update on public.milestones
  for each row execute function public.milestones_guard_update();

create or replace function public.milestones_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_log (actor_id, action, target_type, target_id, details)
  values (auth.uid(),
          case when new.approved then 'milestone_approved' else 'milestone_unapproved' end,
          'milestone', new.id,
          jsonb_build_object('application_id', new.application_id, 'tranche_id', new.tranche_id));
  return new;
end;
$$;

create trigger milestones_audit
  after update of approved on public.milestones
  for each row
  when (old.approved is distinct from new.approved)
  execute function public.milestones_audit();

-- -----------------------------------------------------------------------------
-- Triggers: outputs
-- -----------------------------------------------------------------------------

create or replace function public.outputs_guard_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.created_at := now();
  if not public.is_privileged() then
    new.acknowledgment_verified := false;
  end if;
  return new;
end;
$$;

create trigger outputs_guard_insert
  before insert on public.outputs
  for each row execute function public.outputs_guard_insert();

-- Trigger functions are not callable over RPC (they return trigger), but
-- revoke anyway so they don't show up as executable.
revoke execute on function public.handle_new_user()           from public, anon, authenticated;
revoke execute on function public.handle_user_email_change()  from public, anon, authenticated;
revoke execute on function public.profiles_guard_update()     from public, anon, authenticated;
revoke execute on function public.profiles_audit_role()       from public, anon, authenticated;
revoke execute on function public.applications_guard_insert() from public, anon, authenticated;
revoke execute on function public.applications_guard_update() from public, anon, authenticated;
revoke execute on function public.applications_audit()        from public, anon, authenticated;
revoke execute on function public.tranches_stamp_approval()   from public, anon, authenticated;
revoke execute on function public.tranches_audit()            from public, anon, authenticated;
revoke execute on function public.milestones_guard_insert()   from public, anon, authenticated;
revoke execute on function public.milestones_guard_update()   from public, anon, authenticated;
revoke execute on function public.milestones_audit()          from public, anon, authenticated;
revoke execute on function public.outputs_guard_insert()      from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Table privileges
-- Supabase grants ALL on new public tables to anon/authenticated by default.
-- Start from nothing and grant what each role needs; RLS then filters rows.
-- -----------------------------------------------------------------------------
revoke all on public.profiles, public.cohorts, public.applications, public.tranches,
              public.usage_logs, public.milestones, public.outputs, public.sponsors,
              public.audit_log
  from anon, authenticated;
revoke all on private.github_tokens from public, anon, authenticated;

grant select on public.cohorts to anon;

grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.cohorts to authenticated;
-- applications: everything except the LLM evaluation columns is readable.
grant select (id, student_id, cohort_id, project_title, repo_full_name, repo_url,
              proposal_path, estimated_gpu_hours, target_hardware, preferred_provider,
              decision, reviewer_id, reviewer_notes, decision_date, created_at, updated_at)
  on public.applications to authenticated;
grant insert (cohort_id, project_title, repo_full_name, repo_url, proposal_path,
              estimated_gpu_hours, target_hardware, preferred_provider, student_id)
  on public.applications to authenticated;
grant update (reviewer_notes, decision, decision_date, reviewer_id)
  on public.applications to authenticated;
grant delete on public.applications to authenticated;
grant select, insert, update, delete on public.tranches to authenticated;
grant select on public.usage_logs to authenticated;
grant select, insert, update on public.milestones to authenticated;
grant select, insert, update, delete on public.outputs to authenticated;
grant select, insert, update, delete on public.sponsors to authenticated;
grant select on public.audit_log to authenticated;

grant all on public.profiles, public.cohorts, public.applications, public.tranches,
             public.usage_logs, public.milestones, public.outputs, public.sponsors,
             public.audit_log
  to service_role;
grant all on private.github_tokens to service_role;

-- -----------------------------------------------------------------------------
-- Row level security
-- -----------------------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.cohorts       enable row level security;
alter table public.applications  enable row level security;
alter table public.tranches      enable row level security;
alter table public.usage_logs    enable row level security;
alter table public.milestones    enable row level security;
alter table public.outputs       enable row level security;
alter table public.sponsors      enable row level security;
alter table public.audit_log     enable row level security;
alter table private.github_tokens enable row level security;
-- private.github_tokens has no policies: only the service role (BYPASSRLS)
-- and the SECURITY DEFINER functions above can touch it.

-- profiles ------------------------------------------------------------------
create policy profiles_select_own_or_admin on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

create policy profiles_update_own_or_admin on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()))
  with check (id = (select auth.uid()) or (select public.is_admin()));
-- No INSERT policy (rows come from the auth trigger). No DELETE policy
-- (deleting the auth user cascades).

-- cohorts -------------------------------------------------------------------
create policy cohorts_select_all on public.cohorts
  for select to anon, authenticated
  using (true);

create policy cohorts_admin_insert on public.cohorts
  for insert to authenticated
  with check ((select public.is_admin()));

create policy cohorts_admin_update on public.cohorts
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy cohorts_admin_delete on public.cohorts
  for delete to authenticated
  using ((select public.is_admin()));

-- applications --------------------------------------------------------------
create policy applications_select on public.applications
  for select to authenticated
  using (
    student_id = (select auth.uid())
    or reviewer_id = (select auth.uid())
    or (select public.is_admin())
  );

create policy applications_student_insert on public.applications
  for insert to authenticated
  with check (
    student_id = (select auth.uid())
    and (select public.current_role()) = 'student'
    and proposal_path like ((select auth.uid())::text || '/%')
    and exists (select 1 from public.cohorts c where c.id = cohort_id and c.status = 'open')
  );

create policy applications_update_reviewer_or_admin on public.applications
  for update to authenticated
  using (reviewer_id = (select auth.uid()) or (select public.is_admin()))
  with check (reviewer_id = (select auth.uid()) or (select public.is_admin()));

create policy applications_admin_delete on public.applications
  for delete to authenticated
  using ((select public.is_admin()));

-- tranches ------------------------------------------------------------------
create policy tranches_select on public.tranches
  for select to authenticated
  using (public.can_view_application(application_id));

create policy tranches_admin_insert on public.tranches
  for insert to authenticated
  with check ((select public.is_admin()));

create policy tranches_admin_update on public.tranches
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy tranches_admin_delete on public.tranches
  for delete to authenticated
  using ((select public.is_admin()));

-- usage_logs (written by the cron job with the service role only) -------------
create policy usage_logs_select on public.usage_logs
  for select to authenticated
  using (public.can_view_application(application_id));

-- milestones ----------------------------------------------------------------
create policy milestones_select on public.milestones
  for select to authenticated
  using (public.can_view_application(application_id));

create policy milestones_student_insert on public.milestones
  for insert to authenticated
  with check (public.owns_application(application_id));

create policy milestones_review_update on public.milestones
  for update to authenticated
  using (public.is_assigned_reviewer(application_id) or (select public.is_admin()))
  with check (public.is_assigned_reviewer(application_id) or (select public.is_admin()));

-- outputs -------------------------------------------------------------------
create policy outputs_select on public.outputs
  for select to authenticated
  using (public.can_view_application(application_id));

create policy outputs_student_insert on public.outputs
  for insert to authenticated
  with check (public.owns_application(application_id));

create policy outputs_admin_update on public.outputs
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy outputs_admin_delete on public.outputs
  for delete to authenticated
  using ((select public.is_admin()));

-- sponsors (admin only) ---------------------------------------------------------
create policy sponsors_admin_all on public.sponsors
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- audit_log (admin read; rows written only by SECURITY DEFINER triggers) --------
create policy audit_log_admin_select on public.audit_log
  for select to authenticated
  using ((select public.is_admin()));

-- -----------------------------------------------------------------------------
-- Storage: private `proposals` bucket, PDFs up to 5 MB
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('proposals', 'proposals', false, 5242880, array['application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Owner uploads into their own folder only: {auth.uid()}/{uuid}.pdf
create policy proposals_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'proposals'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and array_length(storage.foldername(name), 1) = 1
    and lower(storage.extension(name)) = 'pdf'
  );

-- Owner, assigned reviewer and admins can read (signed URLs are created with
-- the caller's session, so this policy also gates createSignedUrl).
create policy proposals_read on storage.objects
  for select to authenticated
  using (bucket_id = 'proposals' and public.can_read_proposal(name));

-- No UPDATE/DELETE policies: a submitted proposal cannot be swapped out from
-- under a reviewer. Admins can manage files with the service role.
