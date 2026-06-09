/**
 * Admin Section Firebase Initialization
 * 
 * This module initializes Firebase specifically for the /admin section.
 * Each section has its own initialization to avoid code-splitting issues.
 */

import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app"

// CRITICAL: Import service modules FIRST to register them before using getter functions
import "firebase/auth"

// Now import getter functions after services are registered
import { getAuth, type Auth } from "firebase/auth"

import { APP_KEYS } from "../../app/backend/config/keys"

// Initialize Firebase app for this section
let app: FirebaseApp

const config = APP_KEYS.firebase
if (!config) {
  throw new Error("Firebase configuration (APP_KEYS.firebase) is undefined")
}
if (!config.apiKey) {
  throw new Error("Firebase configuration is missing apiKey")
}
if (!config.projectId) {
  throw new Error("Firebase configuration is missing projectId")
}

// Remove functionsRegion from config
const { functionsRegion, ...firebaseConfig } = config

try {
  const existingApps = getApps()
  if (existingApps.length > 0) {
    app = getApp()
  } else {
    app = initializeApp(firebaseConfig)
  }
} catch (e: any) {
  if (e?.code === "app/duplicate-app") {
    app = getApp()
  } else {
    throw e
  }
}

// Initialize services
let authInstance: Auth

try {
  authInstance = getAuth(app)
} catch (error: any) {
  console.error("[Admin] Failed to initialize Firebase Auth:", error)
  throw new Error(`Firebase Auth initialization failed: ${error?.message || "Unknown error"}`)
}

// Export services
export const auth: Auth = authInstance

export { app }
export default app
