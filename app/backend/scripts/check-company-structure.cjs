#!/usr/bin/env node

/**
 * Check Firebase Company Structure to Fix Migration Paths
 */

// Load environment variables
const path = require('path')
require('dotenv').config({ path: path.join(__dirname, '../../.env.local') })

const databaseURL = process.env.VITE_FIREBASE_DATABASE_URL

async function checkCompanyStructure() {
  const https = require('https')
  
  // Get first company ID
  const companiesURL = `${databaseURL}/companies.json`
  
  try {
    console.log('=== Getting Company List ===')
    
    const companies = await new Promise((resolve, reject) => {
      const req = https.get(companiesURL, (res) => {
        let data = ''
        res.on('data', (chunk) => data += chunk)
        res.on('end', () => {
          try {
            const jsonData = JSON.parse(data)
            resolve(jsonData)
          } catch (error) {
            resolve({ raw: data })
          }
        })
      })
      req.on('error', reject)
      req.setTimeout(5000, () => {
        req.destroy()
        reject(new Error('Timeout'))
      })
    })
    
    if (companies && typeof companies === 'object' && !companies.raw) {
      const companyIds = Object.keys(companies)
      console.log(`Found ${companyIds.length} companies:`)
      companyIds.forEach(id => console.log(`  - ${id}`))
      
      // Check structure of first company
      const firstCompanyId = companyIds[0]
      console.log(`\n=== Checking Structure of Company: ${firstCompanyId} ===`)
      
      const companyURL = `${databaseURL}/companies/${firstCompanyId}.json`
      const companyData = await new Promise((resolve, reject) => {
        const req = https.get(companyURL, (res) => {
          let data = ''
          res.on('data', (chunk) => data += chunk)
          res.on('end', () => {
            try {
              const jsonData = JSON.parse(data)
              resolve(jsonData)
            } catch (error) {
              resolve({ raw: data })
            }
          })
        })
        req.on('error', reject)
        req.setTimeout(5000, () => {
          req.destroy()
          reject(new Error('Timeout'))
        })
      })
      
      if (companyData && typeof companyData === 'object' && !companyData.raw) {
        console.log('Company structure:')
        console.log(JSON.stringify(companyData, null, 2))
        
        // Look for data paths
        const dataKeys = Object.keys(companyData)
        console.log('\nTop-level keys:', dataKeys)
        
        // Check if there's a 'data' folder
        if (companyData.data) {
          console.log('\n=== Found Data Folder ===')
          console.log('Data structure:')
          console.log(JSON.stringify(companyData.data, null, 2))
          
          if (companyData.data.supply) {
            console.log('\n=== Supply Module Found ===')
            console.log('Supply structure:')
            console.log(JSON.stringify(companyData.data.supply, null, 2))
          }
        } else {
          console.log('\n=== No Data Folder Found ===')
          console.log('Checking for module folders directly...')
          
          // Check for common modules
          const modules = ['supply', 'finance', 'stock', 'hrs', 'bookings', 'pos', 'settings']
          for (const module of modules) {
            if (companyData[module]) {
              console.log(`Found ${module} module with ${Object.keys(companyData[module]).length} keys`)
            }
          }
        }
      }
    }
    
  } catch (error) {
    console.error('Error checking company structure:', error.message)
  }
}

checkCompanyStructure()
