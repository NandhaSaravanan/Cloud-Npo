-- Cohort 1 application: the full questionnaire is stored as jsonb on the
-- application (validated server-side against lib/application-form.ts), while the
-- columns the rest of the app relies on stay as they are.

alter table public.applications
  add column answers jsonb not null default '{}'::jsonb
    check (octet_length(answers::text) <= 60000);

-- The new compute-plan dropdown offers T4/L4 and "not sure".
alter table public.applications drop constraint applications_target_hardware_check;
alter table public.applications add constraint applications_target_hardware_check
  check (target_hardware in ('H100', 'A100 80GB', 'A100 40GB', 'L40S', 'A10G', 'T4', 'T4/L4', 'not sure', 'other'));

grant select (answers) on public.applications to authenticated;
grant insert (answers) on public.applications to authenticated;
