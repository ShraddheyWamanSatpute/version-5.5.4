#!/usr/bin/env node

/**
 * Simple Firebase to Supabase Migration Script
 */

// Load environment variables
const path = require('path')
require('dotenv').config({ path: path.join(__dirname, '../../.env.local') })

const { createClient } = require('@supabase/supabase-js')

// Get environment variables
const supabaseUrl = process.env.VITE_SUPABASE_URL
const supabaseServiceKey = process.env.VITE_SUPABASE_SERVICE_ROLE_KEY
const firebaseProjectId = process.env.VITE_FIREBASE_PROJECT_ID
const firebaseDatabaseUrl = process.env.VITE_FIREBASE_DATABASE_URL

console.log('=== Environment Variables Check ===')
console.log('Supabase URL:', supabaseUrl ? 'SET' : 'MISSING')
console.log('Supabase Service Key:', supabaseServiceKey ? 'SET' : 'MISSING')
console.log('Firebase Project ID:', firebaseProjectId ? 'SET' : 'MISSING')
console.log('Firebase Database URL:', firebaseDatabaseUrl ? 'SET' : 'MISSING')

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('ERROR: Missing required Supabase environment variables')
  process.exit(1)
}

// Initialize Supabase client
const supabase = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
})

console.log('\n=== Testing Supabase Connection ===')

async function testSupabaseConnection() {
  try {
    const { data, error } = await supabase.from('companies').select('count')
    
    if (error) {
      console.error('Supabase connection error:', error)
      process.exit(1)
    }
    
    console.log('Supabase connection: SUCCESS')
    console.log('Companies table accessible:', data ? 'YES' : 'NO')
    
    return true
  } catch (error) {
    console.error('Supabase connection failed:', error.message)
    process.exit(1)
  }
}

async function main() {
  console.log('=== Simple Migration Test ===')
  
  // Test connection
  await testSupabaseConnection()
  
  console.log('\n=== Migration Ready ===')
  console.log('Environment variables loaded successfully')
  console.log('Supabase connection verified')
  console.log('Ready for full data migration')
  
  console.log('\nNext steps:')
  console.log('1. Run the full migration script')
  console.log('2. Or create test data to verify functionality')
}

main().catch(error => {
  console.error('Migration test failed:', error)
  process.exit(1)
})
