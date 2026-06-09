// Mobile keeps Firebase for Auth only. DB/Storage/Firestore are migrated to Supabase.

import { auth, app } from "../../firebase/config"
import type { User } from "firebase/auth"
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  signOut,
} from "firebase/auth"
import { useAuthState } from "react-firebase-hooks/auth"

export { auth, app }
export type { User }
export { createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, sendEmailVerification, signOut, useAuthState }
