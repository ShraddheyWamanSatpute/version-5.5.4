#!/usr/bin/env node

/**
 * Interactive setup script for Supabase environment variables
 */

const fs = require('fs')
const path = require('path')

function setupEnvironment() {
  console.log('=== Supabase Environment Setup ===\n')
  
  console.log('I need your Supabase project credentials.')
  console.log('You can find these in your Supabase project dashboard:\n')
  console.log('1. Go to https://supabase.com/dashboard')
  console.log('2. Select your project')
  console.log('3. Go to Settings > API\n')
  
  const questions = [
    {
      name: 'supabaseUrl',
      prompt: 'Enter your Supabase Project URL (e.g., https://your-project-ref.supabase.co): ',
      example: 'https://abc123xyz.supabase.co'
    },
    {
      name: 'supabaseAnonKey', 
      prompt: 'Enter your Supabase Anon Public Key: ',
      example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'
    },
    {
      name: 'supabaseServiceKey',
      prompt: 'Enter your Supabase Service Role Key (keep secret!): ',
      example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'
    },
    {
      name: 'firebaseProjectId',
      prompt: 'Enter your Firebase Project ID: ',
      example: 'your-firebase-project'
    },
    {
      name: 'firebaseDatabaseUrl',
      prompt: 'Enter your Firebase Database URL: ',
      example: 'https://your-firebase-project-default-rtdb.firebaseio.com/'
    }
  ]
  
  const answers = {}
  
  // Simple interactive input (for Node.js environments)
  const readline = require('readline')
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  })
  
  function askQuestion(index) {
    if (index >= questions.length) {
      rl.close()
      generateEnvFile(answers)
      return
    }
    
    const question = questions[index]
    rl.question(`${question.prompt}\n`, (answer) => {
      if (!answer.trim()) {
        console.log('This field is required. Please try again.\n')
        askQuestion(index)
        return
      }
      answers[question.name] = answer.trim()
      askQuestion(index + 1)
    })
  }
  
  askQuestion(0)
}

function generateEnvFile(answers) {
  console.log('\n=== Creating .env.local file ===\n')
  
  const envContent = `# Supabase Configuration
VITE_SUPABASE_URL=${answers.supabaseUrl}
VITE_SUPABASE_ANON_KEY=${answers.supabaseAnonKey}
VITE_SUPABASE_SERVICE_ROLE_KEY=${answers.supabaseServiceKey}

# Data Provider Selection
VITE_DATA_PROVIDER=supabase

# Firebase Configuration (keep for authentication)
VITE_FIREBASE_PROJECT_ID=${answers.firebaseProjectId}
VITE_FIREBASE_DATABASE_URL=${answers.firebaseDatabaseUrl}
`
  
  const envPath = path.join(process.cwd(), '.env.local')
  
  // Backup existing .env.local if it exists
  if (fs.existsSync(envPath)) {
    const backupPath = path.join(process.cwd(), '.env.local.backup')
    fs.copyFileSync(envPath, backupPath)
    console.log(`Existing .env.local backed up to .env.local.backup`)
  }
  
  fs.writeFileSync(envPath, envContent)
  
  console.log('Environment variables configured successfully!')
  console.log(`File created: ${envPath}`)
  console.log('\nNext steps:')
  console.log('1. Restart your development server')
  console.log('2. Run the data migration script')
  console.log('3. Test the application')
  
  console.log('\n=== Verification ===')
  console.log('You can verify your setup by running:')
  console.log('node -e "console.log(process.env.VITE_SUPABASE_URL)"')
}

// For non-interactive environments, show instructions
if (process.stdin.isTTY) {
  setupEnvironment()
} else {
  console.log('=== Manual Environment Setup ===\n')
  console.log('Please create/update your .env.local file with these values:\n')
  console.log('# Supabase Configuration')
  console.log('VITE_SUPABASE_URL=https://your-project-ref.supabase.co')
  console.log('VITE_SUPABASE_ANON_KEY=your-anon-key')
  console.log('VITE_SUPABASE_SERVICE_ROLE_KEY=your-service-role-key')
  console.log('')
  console.log('# Data Provider Selection')
  console.log('VITE_DATA_PROVIDER=supabase')
  console.log('')
  console.log('# Firebase Configuration (keep for authentication)')
  console.log('VITE_FIREBASE_PROJECT_ID=your-firebase-project')
  console.log('VITE_FIREBASE_DATABASE_URL=https://your-firebase-project-default-rtdb.firebaseio.com/')
}
