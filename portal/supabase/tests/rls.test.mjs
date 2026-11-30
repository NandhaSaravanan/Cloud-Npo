// Exercises 0001_init.sql against PGlite with minimal stand-ins for Supabase auth/storage/roles.
// Run: npm run test:sql. Not a substitute for testing on a real Supabase project.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';

const here = new URL(".", import.meta.url);
const MIG = process.argv[2] ?? new URL("../migrations/0001_init.sql", here);
const SEED = process.argv[3] ?? new URL("../seed.sql", here);
const db = new PGlite();

const stub = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create schema storage;
grant usage on schema public, auth, storage to anon, authenticated, service_role;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid $$;
grant execute on function auth.uid() to public;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to authenticated, anon;
create function storage.foldername(name text) returns text[] language plpgsql as $$
declare _parts text[]; begin select string_to_array(name, '/') into _parts; return _parts[1:array_length(_parts,1)-1]; end $$;
create function storage.extension(name text) returns text language plpgsql as $$
declare _parts text[]; _filename text; begin select string_to_array(name, '/') into _parts; select _parts[array_length(_parts,1)] into _filename; return reverse(split_part(reverse(_filename), '.', 1)); end $$;
grant execute on all functions in schema storage to public;
-- Supabase default privileges
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('  ok  ', msg); } else { fail++; console.log('  FAIL', msg); } }

async function as(role, uid, fn) {
  await db.exec('reset role');
  const claims = role === null ? '' : JSON.stringify({ sub: uid ?? '', role });
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  if (role) await db.exec(`set role ${role}`);
  try { return await fn(); } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claims', '', false)`); }
}
async function tryq(sql, params) {
  try { const r = await db.query(sql, params); return { rows: r.rows, affected: r.affectedRows }; }
  catch (e) { return { error: e.message }; }
}

await db.exec(stub);
await db.exec(fs.readFileSync(MIG, 'utf8'));
await db.exec(fs.readFileSync(SEED, 'utf8'));
console.log('migration + seed applied');

const S = '11111111-1111-1111-1111-111111111111';
const S2 = '22222222-2222-2222-2222-222222222222';
const R = '33333333-3333-3333-3333-333333333333';
const A = '44444444-4444-4444-4444-444444444444';
await db.query(`insert into auth.users (id,email,raw_user_meta_data) values
 ($1,'s@x.org','{"full_name":"Stu Dent","role":"admin"}'), ($2,'s2@x.org','{}'), ($3,'r@x.org','{"full_name":"Rev"}'), ($4,'a@x.org','{"full_name":"Ad Min"}')`, [S, S2, R, A]);
const prof = await db.query(`select id, full_name, role from public.profiles order by email`);
ok(prof.rows.length === 4, 'profiles created by auth trigger');
ok(prof.rows.every(r => r.role === 'student'), 'metadata role ignored');
ok(prof.rows.find(r => r.id === S2).full_name === 's2', 'full_name falls back to email prefix');
// promote via SQL editor (no jwt) -> privileged
await db.query(`update public.profiles set role='reviewer' where id=$1`, [R]);
await db.query(`update public.profiles set role='admin' where id=$1`, [A]);
ok((await db.query(`select count(*)::int n from public.audit_log where action='role_change'`)).rows[0].n === 2, 'role changes audited');

// student escalation
let r = await as('authenticated', S, () => tryq(`update public.profiles set role='admin' where id=$1`, [S]));
ok(!!r.error, 'student cannot set own role: ' + r.error);
r = await as('authenticated', S, () => tryq(`update public.profiles set github_username='evil' where id=$1`, [S]));
ok(!!r.error, 'student cannot set github_username');
r = await as('authenticated', S, () => tryq(`update public.profiles set full_name='New Name', school='MIT' where id=$1`, [S]));
ok(!r.error && r.affected === 1, 'student can update name/school');
r = await as('authenticated', S, () => tryq(`select id from public.profiles`));
ok(r.rows.length === 1, 'student sees only own profile');
r = await as('authenticated', A, () => tryq(`select id from public.profiles`));
ok(r.rows.length === 4, 'admin sees all profiles');
r = await as('authenticated', R, () => tryq(`select id from public.profiles`));
ok(r.rows.length === 1, 'reviewer sees only own profile (no recursion)');

// anon
r = await as('anon', null, () => tryq(`select * from public.sponsors`));
ok(!!r.error, 'anon cannot read sponsors');
r = await as('anon', null, () => tryq(`select * from public.audit_log`));
ok(!!r.error, 'anon cannot read audit_log');
r = await as('anon', null, () => tryq(`select id from public.cohorts`));
ok(!r.error && r.rows.length === 1, 'anon can read cohorts');
r = await as('anon', null, () => tryq(`select public.impact_stats() s`));
ok(!r.error, 'anon can call impact_stats: ' + JSON.stringify(r.rows?.[0]?.s ?? r.error));
r = await as('anon', null, () => tryq(`select * from public.profiles`));
ok(!!r.error, 'anon cannot read profiles');
r = await as('authenticated', S, () => tryq(`select * from public.get_github_token($1)`, [S]));
ok(!!r.error, 'student cannot call get_github_token');
r = await as('authenticated', S, () => tryq(`select * from private.github_tokens`));
ok(!!r.error, 'student cannot read private.github_tokens');
r = await as('service_role', null, () => tryq(`select public.store_github_token($1,'ct','iv')`, [S]));
ok(!r.error, 'service role can store token ' + (r.error ?? ''));
r = await as('service_role', null, () => tryq(`select * from public.get_github_token($1)`, [S]));
ok(r.rows?.[0]?.ciphertext === 'ct', 'service role can read token');

// application insert: forging fields
const cohort = (await db.query(`select id from public.cohorts`)).rows[0].id;
r = await as('authenticated', S, () => tryq(`insert into public.applications
 (student_id, cohort_id, project_title, repo_full_name, repo_url, proposal_path, estimated_gpu_hours, target_hardware, preferred_provider)
 values ($1,$2,'My project','stu/repo','https://github.com/stu/repo',$3,100,'H100','Modal') returning id`, [S, cohort, `${S}/a.pdf`]));
ok(!r.error, 'student can insert application ' + (r.error ?? ''));
const app = r.rows?.[0]?.id;
r = await as('authenticated', S, () => tryq(`update public.applications set decision='approved' where id=$1`, [app]));
ok(!!r.error || r.affected === 0, 'student cannot approve own application');
r = await as('authenticated', S2, () => tryq(`insert into public.applications
 (student_id, cohort_id, project_title, repo_full_name, repo_url, proposal_path, estimated_gpu_hours, target_hardware, preferred_provider, decision)
 values ($1,$2,'My project','stu/repo','https://github.com/stu/repo',$3,100,'H100','Modal','approved')`, [S2, cohort, `${S2}/a.pdf`]));
ok(!!r.error, 'insert with decision column rejected (no column grant): ' + r.error);
r = await as('authenticated', S2, () => tryq(`insert into public.applications
 (student_id, cohort_id, project_title, repo_full_name, repo_url, proposal_path, estimated_gpu_hours, target_hardware, preferred_provider)
 values ($1,$2,'My project','stu/repo','https://github.com/stu/repo',$3,100,'H100','Modal') returning student_id`, [S, cohort, `${S2}/a.pdf`]));
ok(!!r.error || r.rows[0].student_id === S2, 'student cannot insert for another student (student_id forced to caller)');
r = await as('authenticated', S2, () => tryq(`insert into public.applications
 (student_id, cohort_id, project_title, repo_full_name, repo_url, proposal_path, estimated_gpu_hours, target_hardware, preferred_provider)
 values ($1,$2,'My project','stu/repo','https://github.com/stu/repo',$3,100,'H100','Modal')`, [S2, cohort, `${S}/a.pdf`]));
ok(!!r.error, 'student cannot reference another user proposal path');
r = await as('authenticated', S, () => tryq(`select llm_evaluation from public.applications where id=$1`, [app]));
ok(!!r.error, 'student cannot read llm_evaluation');
r = await as('authenticated', S, () => tryq(`select * from public.get_application_evaluation($1)`, [app]));
ok(!r.error && r.rows.length === 0, 'student gets no rows from get_application_evaluation');
r = await as('authenticated', S2, () => tryq(`select id from public.applications where id=$1`, [app]));
ok(r.rows.length === 0, 'other student cannot see application');

// assignment
r = await as('authenticated', A, () => tryq(`update public.applications set reviewer_id=$2 where id=$1`, [app, S2]));
ok(!!r.error, 'cannot assign a student as reviewer');
r = await as('authenticated', A, () => tryq(`update public.applications set reviewer_id=$2 where id=$1`, [app, R]));
ok(!r.error && r.affected === 1, 'admin assigns reviewer ' + (r.error ?? ''));
r = await as('authenticated', R, () => tryq(`select * from public.reviewer_applicant($1)`, [app]));
ok(r.rows?.[0]?.full_name === 'New Name', 'reviewer sees applicant name');
r = await as('authenticated', R, () => tryq(`update public.applications set reviewer_id=$2 where id=$1`, [app, A]));
ok(!!r.error, 'reviewer cannot reassign');
r = await as('authenticated', R, () => tryq(`update public.applications set decision='approved', reviewer_notes='good' where id=$1 returning decision_date`, [app]));
ok(!r.error && r.rows[0].decision_date, 'reviewer approves; decision_date stamped ' + (r.error ?? ''));
ok((await db.query(`select count(*)::int n from public.audit_log where action='decision_change'`)).rows[0].n === 1, 'decision audited');

// tranches
r = await as('authenticated', S, () => tryq(`insert into public.tranches (application_id, tranche_number, provider, amount_allocated) values ($1,1,'Modal',25)`, [app]));
ok(!!r.error, 'student cannot create tranche');
r = await as('authenticated', A, () => tryq(`insert into public.tranches (application_id, tranche_number, provider, amount_allocated) values ($1,1,'Modal',25) returning id`, [app]));
ok(!r.error, 'admin creates tranche');
const tr = r.rows[0].id;
r = await as('authenticated', A, () => tryq(`update public.tranches set status='active' where id=$1 returning approved_by, approved_at`, [tr]));
ok(r.rows?.[0]?.approved_by === A, 'tranche approval stamped');
ok((await db.query(`select count(*)::int n from public.audit_log where action='tranche_approved'`)).rows[0].n === 1, 'tranche approval audited');
r = await as('authenticated', S, () => tryq(`update public.tranches set amount_allocated=99999 where id=$1`, [tr]));
ok(r.affected === 0 || !!r.error, 'student cannot change tranche');
r = await as('authenticated', S, () => tryq(`select id from public.tranches`));
ok(r.rows.length === 1, 'student sees own tranche');
r = await as('authenticated', R, () => tryq(`select id from public.tranches`));
ok(r.rows.length === 1, 'reviewer sees tranche of assigned app');

// usage RPC
r = await as('service_role', null, () => tryq(`select * from public.record_tranche_usage($1, 2.5, 21, 80, now())`, [tr]));
ok(!r.error && Number(r.rows[0].amount_used) === 21, 'record_tranche_usage ' + (r.error ?? ''));
r = await as('authenticated', S, () => tryq(`select * from public.record_tranche_usage($1, 2.5, -999, 80, now())`, [tr]));
ok(!!r.error, 'student cannot call record_tranche_usage');
r = await as('authenticated', S, () => tryq(`insert into public.usage_logs (application_id, provider) values ($1,'x')`, [app]));
ok(!!r.error, 'student cannot write usage_logs');

// milestones
r = await as('authenticated', S, () => tryq(`insert into public.milestones (application_id, tranche_id, submission_url, description, approved, reviewed_by) values ($1,$2,'https://x.org','did it', true, $3) returning approved, reviewed_by`, [app, tr, S]));
ok(!r.error && r.rows[0].approved === false && r.rows[0].reviewed_by === null, 'milestone forged approval stripped ' + (r.error ?? ''));
const ms = (await db.query(`select id from public.milestones`)).rows[0].id;
r = await as('authenticated', S, () => tryq(`update public.milestones set approved=true where id=$1`, [ms]));
ok(r.affected === 0 || !!r.error, 'student cannot approve milestone');
r = await as('authenticated', R, () => tryq(`update public.milestones set description='x' where id=$1`, [ms]));
ok(!!r.error, 'reviewer cannot edit milestone description');
r = await as('authenticated', R, () => tryq(`update public.milestones set approved=true, reviewed_by=$2 where id=$1 returning reviewed_by`, [ms, A]));
ok(r.rows?.[0]?.reviewed_by === R, 'reviewer approves milestone; reviewed_by forced to self');
ok((await db.query(`select count(*)::int n from public.audit_log where action='milestone_approved'`)).rows[0].n === 1, 'milestone approval audited');
r = await as('authenticated', S2, () => tryq(`insert into public.milestones (application_id, submission_url, description) values ($1,'https://x.org','x')`, [app]));
ok(!!r.error, 'other student cannot add milestone');

// outputs
r = await as('authenticated', S, () => tryq(`insert into public.outputs (application_id, output_type, url, acknowledgment_verified) values ($1,'paper','https://arxiv.org/x', true) returning acknowledgment_verified`, [app]));
ok(!r.error && r.rows[0].acknowledgment_verified === false, 'output verification stripped ' + (r.error ?? ''));

// audit log access
r = await as('authenticated', S, () => tryq(`select * from public.audit_log`));
ok(!r.error && r.rows.length === 0, 'student sees no audit rows');
r = await as('authenticated', S, () => tryq(`insert into public.audit_log (action, target_type) values ('x','y')`));
ok(!!r.error, 'student cannot insert audit rows');
r = await as('authenticated', A, () => tryq(`select count(*)::int n from public.audit_log`));
ok(r.rows[0].n > 0, 'admin reads audit log');

// sponsors
r = await as('authenticated', S, () => tryq(`select * from public.sponsors`));
ok(!r.error && r.rows.length === 0, 'student sees no sponsors');
r = await as('authenticated', A, () => tryq(`insert into public.sponsors (name, contact_email) values ('Modal','x@modal.com')`));
ok(!r.error, 'admin inserts sponsor');
r = await as('authenticated', S, () => tryq(`select * from public.sponsors`));
ok(r.rows.length === 0, 'student still sees no sponsors');

// cohorts
r = await as('authenticated', S, () => tryq(`insert into public.cohorts (name, status) values ('x','open')`));
ok(!!r.error, 'student cannot create cohort');

// storage
r = await as('authenticated', S, () => tryq(`insert into storage.objects (bucket_id, name) values ('proposals', $1)`, [`${S}/a.pdf`]));
ok(!r.error, 'owner uploads into own folder ' + (r.error ?? ''));
r = await as('authenticated', S, () => tryq(`insert into storage.objects (bucket_id, name) values ('proposals', $1)`, [`${S2}/b.pdf`]));
ok(!!r.error, 'cannot upload into other folder');
r = await as('authenticated', S, () => tryq(`insert into storage.objects (bucket_id, name) values ('proposals', $1)`, [`${S}/b.exe`]));
ok(!!r.error, 'cannot upload non-pdf name');
r = await as('authenticated', R, () => tryq(`select name from storage.objects where bucket_id='proposals'`));
ok(r.rows.length === 1, 'assigned reviewer reads proposal');
r = await as('authenticated', S2, () => tryq(`select name from storage.objects where bucket_id='proposals'`));
ok(r.rows.length === 0, 'other student cannot read proposal');
r = await as('authenticated', S, () => tryq(`update storage.objects set name=$1`, [`${S}/c.pdf`]));
ok(r.affected === 0 || !!r.error, 'owner cannot overwrite proposal');

// reviewer can't apply
r = await as('authenticated', R, () => tryq(`insert into public.applications
 (student_id, cohort_id, project_title, repo_full_name, repo_url, proposal_path, estimated_gpu_hours, target_hardware, preferred_provider)
 values ($1,$2,'My project','r/repo','https://github.com/r/repo',$3,100,'H100','Modal')`, [R, cohort, `${R}/a.pdf`]));
ok(!!r.error, 'reviewer cannot submit an application');

console.log(`\n${pass} passed, ${fail} failed`);
r = await db.query('select public.impact_stats() s');
console.log('impact_stats:', JSON.stringify(r.rows[0].s));
process.exit(fail ? 1 : 0);
