-- HR Tables for Supabase
-- Run this in Supabase SQL Editor: https://supabase.com/dashboard/project/ggduppgucudyehetalcu/sql

-- Payroll Runs Table
CREATE TABLE IF NOT EXISTS payroll_runs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  site_id TEXT,
  employee_id TEXT,
  pay_period_start TIMESTAMP,
  pay_period_end TIMESTAMP,
  gross_pay DECIMAL(10,2),
  net_pay DECIMAL(10,2),
  taxes DECIMAL(10,2),
  deductions DECIMAL(10,2),
  status TEXT DEFAULT 'pending',
  payment_method TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Employees Table
CREATE TABLE IF NOT EXISTS employees (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  site_id TEXT,
  user_id TEXT,
  first_name TEXT,
  last_name TEXT,
  email TEXT,
  phone TEXT,
  position TEXT,
  department_id TEXT,
  hire_date TIMESTAMP,
  employment_type TEXT,
  salary DECIMAL(10,2),
  hourly_rate DECIMAL(10,2),
  status TEXT DEFAULT 'active',
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Departments Table
CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  site_id TEXT,
  name TEXT NOT NULL,
  description TEXT,
  manager_id TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Roles Table
CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  site_id TEXT,
  title TEXT NOT NULL,
  description TEXT,
  level INTEGER,
  department_id TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Schedules Table
CREATE TABLE IF NOT EXISTS schedules (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  site_id TEXT,
  employee_id TEXT,
  shift_start TIMESTAMP,
  shift_end TIMESTAMP,
  break_duration INTEGER,
  location TEXT,
  status TEXT DEFAULT 'scheduled',
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Time Off Requests Table
CREATE TABLE IF NOT EXISTS time_off_requests (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  site_id TEXT,
  employee_id TEXT,
  request_type TEXT,
  start_date TIMESTAMP,
  end_date TIMESTAMP,
  reason TEXT,
  status TEXT DEFAULT 'pending',
  approved_by TEXT,
  approved_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Attendances Table
CREATE TABLE IF NOT EXISTS attendances (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  site_id TEXT,
  employee_id TEXT,
  clock_in TIMESTAMP,
  clock_out TIMESTAMP,
  break_duration INTEGER,
  total_hours DECIMAL(5,2),
  date DATE,
  status TEXT DEFAULT 'present',
  notes TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Add indexes for better performance
CREATE INDEX IF NOT EXISTS idx_payroll_runs_company_id ON payroll_runs(company_id);
CREATE INDEX IF NOT EXISTS idx_payroll_runs_employee_id ON payroll_runs(employee_id);
CREATE INDEX IF NOT EXISTS idx_employees_company_id ON employees(company_id);
CREATE INDEX IF NOT EXISTS idx_employees_site_id ON employees(site_id);
CREATE INDEX IF NOT EXISTS idx_departments_company_id ON departments(company_id);
CREATE INDEX IF NOT EXISTS idx_roles_company_id ON roles(company_id);
CREATE INDEX IF NOT EXISTS idx_schedules_employee_id ON schedules(employee_id);
CREATE INDEX IF NOT EXISTS idx_schedules_company_id ON schedules(company_id);
CREATE INDEX IF NOT EXISTS idx_time_off_requests_employee_id ON time_off_requests(employee_id);
CREATE INDEX IF NOT EXISTS idx_attendances_employee_id ON attendances(employee_id);
CREATE INDEX IF NOT EXISTS idx_attendances_date ON attendances(date);
