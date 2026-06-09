#!/usr/bin/env node

/**
 * Fixed Firebase to Supabase Migration Script
 * Uses correct Firebase structure: companies/companyId/sites/siteId/data/module
 */

// Load environment variables
const fs = require('fs')
const path = require('path')
require('dotenv').config({ path: path.join(__dirname, '../../.env.local') })

const { createClient } = require('@supabase/supabase-js')

// Configuration
const CONFIG = {
  supabaseUrl: process.env.VITE_SUPABASE_URL,
  supabaseServiceKey: process.env.VITE_SUPABASE_SERVICE_ROLE_KEY,
  firebaseProjectId: process.env.VITE_FIREBASE_PROJECT_ID,
  firebaseDatabaseUrl: process.env.VITE_FIREBASE_DATABASE_URL
}

// Initialize Supabase client
const supabase = createClient(CONFIG.supabaseUrl, CONFIG.supabaseServiceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
})

// Table mappings
const TABLE_MAPPINGS = {
  supply: {
    clients: 'supply_clients',
    orders: 'supply_orders',
    deliveries: 'supply_deliveries',
    clientInvites: 'supply_client_invites',
    supplierConnections: 'supply_supplier_connections',
    settings: 'supply_settings'
  },
  finance: {
    accounts: 'finance_accounts',
    transactions: 'finance_transactions',
    bills: 'finance_bills',
    invoices: 'finance_invoices',
    contacts: 'finance_contacts',
    budgets: 'finance_budgets',
    payments: 'finance_payments',
    bankAccounts: 'finance_bank_accounts',
    exchangeRates: 'finance_exchange_rates'
  },
  stock: {
    products: 'stock_products',
    items: 'stock_items',
    counts: 'stock_counts',
    transfers: 'stock_transfers',
    locations: 'stock_locations',
    suppliers: 'stock_suppliers',
    purchaseOrders: 'purchase_orders',
    parLevelProfiles: 'par_level_profiles'
  },
  hrs: {
    employees: 'employees',
    departments: 'departments',
    roles: 'roles',
    schedules: 'schedules',
    timeOffRequests: 'time_off_requests',
    attendances: 'attendances',
    trainings: 'trainings',
    benefits: 'benefits',
    payrollRuns: 'payroll_runs',
    performanceReviews: 'performance_reviews'
  },
  bookings: {
    bookings: 'bookings',
    tables: 'booking_tables',
    statuses: 'booking_statuses',
    types: 'booking_types',
    waitlistEntries: 'waitlist_entries',
    customers: 'booking_customers',
    tags: 'booking_tags',
    floorPlans: 'floor_plans'
  },
  pos: {
    bills: 'pos_bills',
    billItems: 'pos_bill_items',
    sales: 'pos_sales',
    paymentTypes: 'pos_payment_types',
    devices: 'pos_devices',
    tables: 'pos_tables',
    floorPlans: 'pos_floor_plans',
    discounts: 'pos_discounts',
    promotions: 'pos_promotions'
  },
  notifications: {
    notifications: 'notifications',
    reads: 'notification_reads',
    settings: 'notification_settings'
  },
  messenger: {
    conversations: 'conversations',
    members: 'conversation_members',
    messages: 'messages',
    reactions: 'message_reactions',
    drafts: 'draft_messages'
  },
  settings: {
    profiles: 'user_profiles',
    personal: 'personal_settings',
    preferences: 'preferences',
    business: 'business_settings'
  }
}

// Migration statistics
const stats = {
  totalModules: 0,
  totalRecords: 0,
  migratedRecords: 0,
  errors: []
}

// Helper to fetch Firebase data
async function fetchFirebaseData(path) {
  const https = require('https')
  const url = `${CONFIG.firebaseDatabaseUrl}/${path}.json`
  
  return new Promise((resolve, reject) => {
    const req = https.get(url, (res) => {
      let data = ''
      res.on('data', (chunk) => data += chunk)
      res.on('end', () => {
        try {
          const jsonData = JSON.parse(data)
          resolve(jsonData)
        } catch (error) {
          resolve(null)
        }
      })
    })
    req.on('error', reject)
    req.setTimeout(10000, () => {
      req.destroy()
      reject(new Error('Request timeout'))
    })
  })
}

// Helper to transform Firebase data to Supabase format
function transformData(firebaseData, companyId, siteId, subsiteId, basePath) {
  if (!firebaseData || typeof firebaseData !== 'object') {
    return []
  }
  
  const records = []
  const now = Date.now()
  
  for (const [id, payload] of Object.entries(firebaseData)) {
    records.push({
      id,
      company_id: companyId,
      site_id: siteId || null,
      subsite_id: subsiteId || null,
      base_path: basePath || null,
      supply_path: basePath || null,
      section: null,
      code: null,
      expires_at: null,
      status: null,
      customer_company_id: null,
      supplier_company_id: null,
      linked_at: null,
      user_id: null,
      payload: payload || {},
      created_at: now,
      updated_at: now
    })
  }
  
  return records
}

// Helper to insert data into Supabase
async function insertData(tableName, records) {
  if (records.length === 0) {
    return { inserted: 0, error: null }
  }
  
  try {
    const { data, error } = await supabase
      .from(tableName)
      .upsert(records, { onConflict: 'id' })
    
    if (error) {
      return { inserted: 0, error: error.message }
    }
    
    return { inserted: records.length, error: null }
  } catch (error) {
    return { inserted: 0, error: error.message }
  }
}

// Main migration function
async function migrateModule(moduleName, tableMappings) {
  console.log(`=== Migrating ${moduleName} ===`)
  
  // Get all companies
  const companies = await fetchFirebaseData('companies')
  if (!companies) {
    console.log(`  No companies found`)
    return
  }
  
  const companyIds = Object.keys(companies)
  console.log(`  Found ${companyIds.length} companies`)
  
  let totalMigrated = 0
  
  for (const companyId of companyIds) {
    // Get sites for this company
    const companyData = await fetchFirebaseData(`companies/${companyId}`)
    if (!companyData || !companyData.sites) {
      continue
    }
    
    const siteIds = Object.keys(companyData.sites)
    console.log(`  Company ${companyId}: ${siteIds.length} sites`)
    
    for (const siteId of siteIds) {
      // Get data for this site
      const siteData = await fetchFirebaseData(`companies/${companyId}/sites/${siteId}/data`)
      if (!siteData) {
        continue
      }
      
      // Check if module exists for this site
      const moduleData = siteData[moduleName]
      if (!moduleData) {
        continue
      }
      
      console.log(`    Site ${siteId}: Found ${moduleName} data`)
      
      // Migrate each table in the module
      for (const [firebaseKey, tableName] of Object.entries(tableMappings)) {
        const firebaseData = moduleData[firebaseKey]
        if (!firebaseData) {
          continue
        }
        
        const records = transformData(firebaseData, companyId, siteId, null, `companies/${companyId}/sites/${siteId}/data/${moduleName}`)
        const result = await insertData(tableName, records)
        
        if (result.error) {
          console.error(`      Error migrating ${firebaseKey}: ${result.error}`)
          stats.errors.push({ module: moduleName, table: tableName, error: result.error })
        } else {
          console.log(`      ${firebaseKey}: ${result.inserted} records`)
          totalMigrated += result.inserted
          stats.migratedRecords += result.inserted
        }
      }
    }
  }
  
  console.log(`  Total migrated for ${moduleName}: ${totalMigrated} records`)
  stats.totalRecords += totalMigrated
}

// Run migration
async function main() {
  console.log('=== Firebase to Supabase Migration (Fixed) ===')
  console.log('Supabase URL:', CONFIG.supabaseUrl)
  console.log('Firebase Project:', CONFIG.firebaseProjectId)
  
  // Test Supabase connection
  try {
    const { data, error } = await supabase.from('companies').select('count')
    if (error) {
      console.error('Supabase connection error:', error)
      process.exit(1)
    }
    console.log('Successfully connected to Supabase\n')
  } catch (error) {
    console.error('Supabase connection failed:', error.message)
    process.exit(1)
  }
  
  // Migrate modules
  const modules = Object.keys(TABLE_MAPPINGS)
  stats.totalModules = modules.length
  
  for (const module of modules) {
    await migrateModule(module, TABLE_MAPPINGS[module])
    console.log('')
  }
  
  // Generate report
  const report = {
    timestamp: new Date().toISOString(),
    summary: {
      totalModules: stats.totalModules,
      totalRecords: stats.totalRecords,
      migratedRecords: stats.migratedRecords,
      errors: stats.errors.length
    },
    errors: stats.errors
  }
  
  const reportPath = path.join(__dirname, 'migration-report-fixed.json')
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2))
  
  console.log('=== Migration Report ===')
  console.log(`Modules: ${stats.totalModules}`)
  console.log(`Records: ${stats.totalRecords}`)
  console.log(`Migrated: ${stats.migratedRecords}`)
  console.log(`Errors: ${stats.errors.length}`)
  console.log(`Report saved to: ${reportPath}`)
  
  if (stats.errors.length > 0) {
    console.log('\nErrors encountered:')
    stats.errors.forEach(err => console.log(`  ${err.module}.${err.table}: ${err.error}`))
  }
  
  console.log('\n=== Migration Complete ===')
}

// Run migration
main().catch(error => {
  console.error('Migration failed:', error)
  process.exit(1)
})
