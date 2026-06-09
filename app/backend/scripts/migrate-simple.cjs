#!/usr/bin/env node

/**
 * Simple Firebase to Supabase Migration Script
 * Only uses columns that exist in the schema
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

// Helper to transform data for different tables
function transformData(firebaseData, companyId, siteId, tableName) {
  if (!firebaseData || typeof firebaseData !== 'object') {
    return []
  }
  
  const records = []
  const now = Date.now()
  
  for (const [id, payload] of Object.entries(firebaseData)) {
    let record = {
      id,
      company_id: companyId,
      payload: payload || {},
      created_at: now,
      updated_at: now
    }
    
    // Add table-specific columns
    if (tableName.includes('supply_')) {
      record.site_id = siteId || null
      record.supply_path = `companies/${companyId}/sites/${siteId}/data/supply`
    } else if (tableName.includes('finance_')) {
      record.site_id = siteId || null
      record.base_path = `companies/${companyId}/sites/${siteId}/data/finance`
    } else if (tableName.includes('stock_') || tableName === 'purchase_orders' || tableName === 'par_level_profiles') {
      record.site_id = siteId || null
    } else if (tableName.includes('booking_') || tableName === 'bookings' || tableName === 'waitlist_entries' || tableName === 'booking_customers' || tableName === 'booking_tags' || tableName === 'floor_plans') {
      record.site_id = siteId || null
    } else if (tableName.includes('pos_') || tableName === 'pos_bills' || tableName === 'pos_bill_items' || tableName === 'pos_sales' || tableName === 'pos_payment_types' || tableName === 'pos_devices' || tableName === 'pos_tables' || tableName === 'pos_floor_plans' || tableName === 'pos_discounts' || tableName === 'pos_promotions') {
      record.site_id = siteId || null
    } else if (tableName.includes('notification') || tableName === 'notifications' || tableName === 'notification_reads' || tableName === 'notification_settings') {
      record.site_id = siteId || null
      if (tableName === 'notifications' || tableName === 'notification_reads' || tableName === 'notification_settings') {
        record.user_id = payload.userId || null
      }
    } else if (tableName.includes('conversation') || tableName === 'conversations' || tableName === 'conversation_members' || tableName === 'messages' || tableName === 'message_reactions' || tableName === 'draft_messages') {
      record.site_id = siteId || null
    } else if (tableName.includes('user_profiles') || tableName === 'personal_settings' || tableName === 'preferences' || tableName === 'business_settings') {
      record.site_id = siteId || null
      if (tableName !== 'business_settings') {
        record.user_id = payload.userId || null
      }
    } else if (tableName.includes('employees') || tableName === 'departments' || tableName === 'roles' || tableName === 'schedules' || tableName === 'time_off_requests' || tableName === 'attendances') {
      record.site_id = siteId || null
    }
    
    // Special handling for supply tables
    if (tableName === 'supply_client_invites') {
      record.code = payload.code || null
      record.expires_at = payload.expiresAt || null
      record.status = payload.status || 'pending'
    } else if (tableName === 'supply_supplier_connections') {
      record.customer_company_id = payload.customerCompanyId || null
      record.supplier_company_id = payload.supplierCompanyId || null
      record.linked_at = payload.linkedAt || now
    } else if (tableName === 'supply_settings') {
      record.section = payload.section || 'default'
      record.site_id = siteId || null
    }
    
    records.push(record)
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

// Migrate supply module
async function migrateSupply() {
  console.log('=== Migrating supply ===')
  
  const companies = await fetchFirebaseData('companies')
  if (!companies) {
    console.log('  No companies found')
    return
  }
  
  const companyIds = Object.keys(companies)
  console.log(`  Found ${companyIds.length} companies`)
  
  let totalMigrated = 0
  
  for (const companyId of companyIds) {
    const companyData = await fetchFirebaseData(`companies/${companyId}`)
    if (!companyData || !companyData.sites) {
      continue
    }
    
    const siteIds = Object.keys(companyData.sites)
    
    for (const siteId of siteIds) {
      const siteData = await fetchFirebaseData(`companies/${companyId}/sites/${siteId}/data`)
      if (!siteData || !siteData.supply) {
        continue
      }
      
      const supplyData = siteData.supply
      
      // Migrate each table
      const tables = {
        'clients': 'supply_clients',
        'orders': 'supply_orders', 
        'deliveries': 'supply_deliveries',
        'clientInvites': 'supply_client_invites',
        'supplierConnections': 'supply_supplier_connections',
        'settings': 'supply_settings'
      }
      
      for (const [firebaseKey, tableName] of Object.entries(tables)) {
        const firebaseData = supplyData[firebaseKey]
        if (!firebaseData) {
          continue
        }
        
        const records = transformData(firebaseData, companyId, siteId, tableName)
        const result = await insertData(tableName, records)
        
        if (result.error) {
          console.error(`    Error migrating ${firebaseKey}: ${result.error}`)
          stats.errors.push({ module: 'supply', table: tableName, error: result.error })
        } else {
          console.log(`    ${firebaseKey}: ${result.inserted} records`)
          totalMigrated += result.inserted
          stats.migratedRecords += result.inserted
        }
      }
    }
  }
  
  console.log(`  Total migrated for supply: ${totalMigrated} records`)
  stats.totalRecords += totalMigrated
}

// Migrate finance module
async function migrateFinance() {
  console.log('=== Migrating finance ===')
  
  const companies = await fetchFirebaseData('companies')
  if (!companies) return
  
  const companyIds = Object.keys(companies)
  let totalMigrated = 0
  
  for (const companyId of companyIds) {
    const companyData = await fetchFirebaseData(`companies/${companyId}`)
    if (!companyData || !companyData.sites) continue
    
    const siteIds = Object.keys(companyData.sites)
    
    for (const siteId of siteIds) {
      const siteData = await fetchFirebaseData(`companies/${companyId}/sites/${siteId}/data`)
      if (!siteData || !siteData.finance) continue
      
      const financeData = siteData.finance
      
      // Only migrate tables that exist in schema
      const tables = {
        'accounts': 'finance_accounts',
        'transactions': 'finance_transactions',
        'bills': 'finance_bills'
      }
      
      for (const [firebaseKey, tableName] of Object.entries(tables)) {
        const firebaseData = financeData[firebaseKey]
        if (!firebaseData) continue
        
        const records = transformData(firebaseData, companyId, siteId, tableName)
        const result = await insertData(tableName, records)
        
        if (result.error) {
          console.error(`    Error migrating ${firebaseKey}: ${result.error}`)
          stats.errors.push({ module: 'finance', table: tableName, error: result.error })
        } else {
          console.log(`    ${firebaseKey}: ${result.inserted} records`)
          totalMigrated += result.inserted
          stats.migratedRecords += result.inserted
        }
      }
    }
  }
  
  console.log(`  Total migrated for finance: ${totalMigrated} records`)
  stats.totalRecords += totalMigrated
}

// Migrate stock module
async function migrateStock() {
  console.log('=== Migrating stock ===')
  
  const companies = await fetchFirebaseData('companies')
  if (!companies) return
  
  const companyIds = Object.keys(companies)
  let totalMigrated = 0
  
  for (const companyId of companyIds) {
    const companyData = await fetchFirebaseData(`companies/${companyId}`)
    if (!companyData || !companyData.sites) continue
    
    const siteIds = Object.keys(companyData.sites)
    
    for (const siteId of siteIds) {
      const siteData = await fetchFirebaseData(`companies/${companyId}/sites/${siteId}/data`)
      if (!siteData || !siteData.stock) continue
      
      const stockData = siteData.stock
      
      // Only migrate tables that exist in schema
      const tables = {
        'products': 'stock_products',
        'items': 'stock_items',
        'counts': 'stock_counts'
      }
      
      for (const [firebaseKey, tableName] of Object.entries(tables)) {
        const firebaseData = stockData[firebaseKey]
        if (!firebaseData) continue
        
        const records = transformData(firebaseData, companyId, siteId, tableName)
        const result = await insertData(tableName, records)
        
        if (result.error) {
          console.error(`    Error migrating ${firebaseKey}: ${result.error}`)
          stats.errors.push({ module: 'stock', table: tableName, error: result.error })
        } else {
          console.log(`    ${firebaseKey}: ${result.inserted} records`)
          totalMigrated += result.inserted
          stats.migratedRecords += result.inserted
        }
      }
    }
  }
  
  console.log(`  Total migrated for stock: ${totalMigrated} records`)
  stats.totalRecords += totalMigrated
}

// Run migration
async function main() {
  console.log('=== Firebase to Supabase Migration (Simple) ===')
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
  await migrateSupply()
  console.log('')
  await migrateFinance()
  console.log('')
  await migrateStock()
  
  // Generate report
  const report = {
    timestamp: new Date().toISOString(),
    summary: {
      totalModules: 3,
      totalRecords: stats.totalRecords,
      migratedRecords: stats.migratedRecords,
      errors: stats.errors.length
    },
    errors: stats.errors
  }
  
  const reportPath = path.join(__dirname, 'migration-report-simple.json')
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2))
  
  console.log('\n=== Migration Report ===')
  console.log(`Modules: 3`)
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
