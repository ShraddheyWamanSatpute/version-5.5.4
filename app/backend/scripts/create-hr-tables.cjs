#!/usr/bin/env node

/**
 * Create missing HR tables in Supabase
 */

// Load environment variables
const path = require('path')
require('dotenv').config({ path: path.join(__dirname, '../../.env.local') })

const { createClient } = require('@supabase/supabase-js')

// Initialize Supabase client
const supabase = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.VITE_SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  }
)

// HR tables to create
const hrTables = [
  {
    name: 'payroll_runs',
    sql: `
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
    `
  },
  {
    name: 'employees',
    sql: `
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
    `
  },
  {
    name: 'departments',
    sql: `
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
    `
  },
  {
    name: 'roles',
    sql: `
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
    `
  },
  {
    name: 'schedules',
    sql: `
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
    `
  },
  {
    name: 'time_off_requests',
    sql: `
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
    `
  },
  {
    name: 'attendances',
    sql: `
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
    `
  }
]

async function createHRTables() {
  console.log('=== Creating HR Tables in Supabase ===\n')
  
  for (const table of hrTables) {
    try {
      console.log(`Creating table: ${table.name}`)
      
      const { error } = await supabase
        .rpc('exec_sql', { sql: table.sql })
      
      if (error) {
        // Try direct SQL execution if RPC fails
        console.log(`RPC failed, trying direct SQL for ${table.name}`)
        
        // For Supabase, we need to use the SQL editor or migrations
        console.log(`Table ${table.name} SQL (run manually in Supabase SQL Editor):`)
        console.log(table.sql)
        console.log('')
      } else {
        console.log(`  - ${table.name}: Created successfully`)
      }
    } catch (error) {
      console.error(`  - ${table.name}: Error - ${error.message}`)
    }
  }
  
  console.log('\n=== Summary ===')
  console.log('HR tables SQL generated above.')
  console.log('Run these SQL statements in Supabase SQL Editor:')
  console.log('https://supabase.com/dashboard/project/ggduppgucudyehetalcu/sql')
}

createHRTables()
