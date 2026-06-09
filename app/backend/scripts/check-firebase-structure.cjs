#!/usr/bin/env node

/**
 * Check Firebase Project Structure and RTDB Data
 */

// Load environment variables
const path = require('path')
require('dotenv').config({ path: path.join(__dirname, '../../.env.local') })

const firebaseConfig = {
  apiKey: process.env.VITE_FIREBASE_API_KEY,
  authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: process.env.VITE_FIREBASE_DATABASE_URL,
  projectId: process.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.VITE_FIREBASE_APP_ID
}

console.log('=== Firebase Project Information ===')
console.log('Project ID:', firebaseConfig.projectId)
console.log('Database URL:', firebaseConfig.databaseURL)
console.log('Auth Domain:', firebaseConfig.authDomain)

// Check if databaseURL indicates RTDB
const isRTDB = firebaseConfig.databaseURL && 
  (firebaseConfig.databaseURL.includes('firebaseio.com') || 
   firebaseConfig.databaseURL.includes('rtdb'))

console.log('Database Type:', isRTDB ? 'Realtime Database (RTDB)' : 'Unknown/Not RTDB')

async function checkFirebaseStructure() {
  try {
    // Initialize Firebase Admin SDK to check structure
    const admin = require('firebase-admin')
    
    // Initialize with your config
    const serviceAccount = {
      "type": "service_account",
      "project_id": firebaseConfig.projectId,
      "private_key": "YOUR_PRIVATE_KEY_HERE", // This won't work without service account
      "client_email": "YOUR_CLIENT_EMAIL_HERE"
    }
    
    // Since we don't have service account, let's check via REST API
    console.log('\n=== Checking Firebase Database Structure ===')
    
    const https = require('https')
    const databaseURL = firebaseConfig.databaseURL
    
    // Try to access the root of the database
    const rootURL = `${databaseURL}/.json`
    
    console.log('Checking root:', rootURL)
    
    return new Promise((resolve, reject) => {
      const req = https.get(rootURL, (res) => {
        let data = ''
        
        res.on('data', (chunk) => {
          data += chunk
        })
        
        res.on('end', () => {
          try {
            const jsonData = JSON.parse(data)
            console.log('Firebase root data structure:')
            console.log(JSON.stringify(jsonData, null, 2))
            resolve(jsonData)
          } catch (error) {
            console.log('Raw response:', data)
            resolve({ raw: data })
          }
        })
      })
      
      req.on('error', (error) => {
        console.error('Error accessing Firebase:', error.message)
        reject(error)
      })
      
      req.setTimeout(10000, () => {
        req.destroy()
        reject(new Error('Request timeout'))
      })
    })
    
  } catch (error) {
    console.log('Firebase Admin SDK not available, trying REST API...')
    return checkViaREST()
  }
}

async function checkViaREST() {
  const https = require('https')
  const databaseURL = firebaseConfig.databaseURL
  
  // Check common paths
  const pathsToCheck = [
    '/',
    '/companies',
    '/companies/.keys',
    '/users',
    '/data'
  ]
  
  console.log('\n=== Checking Common Firebase Paths ===')
  
  for (const path of pathsToCheck) {
    try {
      const url = `${databaseURL}${path}.json`
      console.log(`\nChecking: ${url}`)
      
      const result = await new Promise((resolve, reject) => {
        const req = https.get(url, (res) => {
          let data = ''
          
          res.on('data', (chunk) => {
            data += chunk
          })
          
          res.on('end', () => {
            try {
              const jsonData = JSON.parse(data)
              resolve(jsonData)
            } catch (error) {
              resolve({ raw: data, status: res.statusCode })
            }
          })
        })
        
        req.on('error', reject)
        req.setTimeout(5000, () => {
          req.destroy()
          reject(new Error('Timeout'))
        })
      })
      
      if (result && typeof result === 'object' && !result.raw) {
        const keys = Object.keys(result)
        console.log(`  Found ${keys.length} keys: ${keys.slice(0, 5).join(', ')}${keys.length > 5 ? '...' : ''}`)
        
        // Show first few items
        let count = 0
        for (const [key, value] of Object.entries(result)) {
          if (count < 3) {
            console.log(`    ${key}: ${typeof value === 'object' ? '[Object]' : value}`)
            count++
          }
        }
      } else {
        console.log(`  Status: ${result.status || 'Unknown'}`)
      }
      
    } catch (error) {
      console.log(`  Error: ${error.message}`)
    }
  }
}

async function main() {
  console.log('=== Firebase Structure Verification ===\n')
  
  await checkFirebaseStructure()
  
  console.log('\n=== Summary ===')
  console.log('Project ID:', firebaseConfig.projectId)
  console.log('Database URL:', firebaseConfig.databaseURL)
  console.log('Is RTDB:', isRTDB)
  
  console.log('\n=== Next Steps ===')
  console.log('1. If data exists, update migration paths to match Firebase structure')
  console.log('2. If no data, create test data in Supabase')
  console.log('3. Test application with current setup')
}

main().catch(error => {
  console.error('Firebase structure check failed:', error)
  process.exit(1)
})
