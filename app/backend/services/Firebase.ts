/**
 * Firebase Services for App Section
 * 
 * This module initializes Firebase specifically for the /app section and provides
 * unified access to all Firebase services and utilities.
 * Each section has its own initialization to avoid code-splitting issues
 * where different chunks might use different Firebase SDK instances.
 */

// Firebase SDK imports
import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app"

// CRITICAL: Import service modules FIRST to register them before using getter functions
// These side-effect imports must come before importing getter functions
import "firebase/auth"
// Auth-only: DB/Storage/Functions/Firestore are migrated to Supabase.

// Now import getter functions after services are registered
import { getAuth, type Auth } from "firebase/auth"
// Note: We intentionally do not import firebase/database|firestore|functions here.

// Import additional Firebase functions and types for re-export
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, User, sendEmailVerification, signOut } from 'firebase/auth';
import { useAuthState } from "react-firebase-hooks/auth";
import { useDocument, useCollection, useCollectionData } from "react-firebase-hooks/firestore";

// Local imports
import { APP_KEYS } from "../config/keys"
import { debugLog, debugWarn } from "../utils/debugLog"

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

// Remove functionsRegion from config (server-side only)
const { functionsRegion, ...firebaseConfig } = config

// Initialize app - reuse existing app if available, otherwise create new
try {
  const existingApps = getApps()
  if (existingApps.length > 0) {
    // If app already exists, reuse it (another section may have initialized it)
    app = getApp()
  } else {
    // Initialize new app (default name)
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
let firestoreInstance: any
let databaseInstance: any
let storageInstance: ReturnType<typeof getStorage> | null
let functionsInstance: any
let aiInstance: any

try {
  authInstance = getAuth(app)
} catch (error: any) {
  console.error("[App] Failed to initialize Firebase Auth:", error)
  throw new Error(`Firebase Auth initialization failed: ${error?.message || "Unknown error"}`)
}

firestoreInstance = null as unknown as Firestore
databaseInstance = null as unknown as Database
storageInstance = null

// When using Supabase as the data provider, skip initializing Firebase Functions
// so that direct `httpsCallable(functions, ...)` call sites (which all guard with
// `if (functions)`) short-circuit instead of hitting CORS errors on un-deployed
// Cloud Functions. Route through callableProxy for Supabase-backed handlers.
functionsInstance = null
aiInstance = null

// Export services
export const auth: Auth = authInstance
export const firestore = firestoreInstance
export const database = databaseInstance
export const storage = storageInstance
export const functions = functionsInstance
export const ai = aiInstance

// Aliases
export const dbs = firestore
export const db = database
export const functionsApp = functions

export { app }
export default app

export { createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, sendEmailVerification, useAuthState, useDocument, signOut }
export type { User }

export const fetchTables = async () => {
  throw new Error("fetchTables is not available (Firebase DB removed).")
};