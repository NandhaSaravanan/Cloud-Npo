-- One open cohort so /apply works on a fresh project.
insert into public.cohorts (name, status, opens_at, closes_at)
select 'Cohort 1', 'open', now(), now() + interval '60 days'
where not exists (select 1 from public.cohorts where status = 'open');
