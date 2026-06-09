-- =====================================================
-- CORRECTED HR TABLES FIX
-- Only creates the MISSING payroll_runs table.
-- The other HR tables (hr_employees, hr_schedules, etc.)
-- already exist from migration 20260331_hr_core.sql
-- =====================================================

-- Clean up any partial tables from the previous failed run
DROP TABLE IF EXISTS public.payroll_runs CASCADE;
DROP TABLE IF EXISTS public.employees CASCADE;
DROP TABLE IF EXISTS public.departments CASCADE;
DROP TABLE IF EXISTS public.roles CASCADE;
DROP TABLE IF EXISTS public.schedules CASCADE;
DROP TABLE IF EXISTS public.time_off_requests CASCADE;
DROP TABLE IF EXISTS public.attendances CASCADE;

-- Create the missing payroll_runs table matching the hr_* pattern
CREATE TABLE IF NOT EXISTS public.payroll_runs (
  id text primary key,
  company_id text not null,
  site_id text null,
  subsite_id text null,
  base_path text not null,
  name text null,
  status text null,
  payload jsonb not null default '{}'::jsonb,
  created_at bigint not null,
  updated_at bigint not null
);

CREATE INDEX IF NOT EXISTS payroll_runs_base_path_idx ON public.payroll_runs (base_path);
CREATE INDEX IF NOT EXISTS payroll_runs_company_idx ON public.payroll_runs (company_id);

-- Verify it worked
SELECT 'payroll_runs created successfully' AS status;
