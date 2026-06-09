"use client";

import type React from "react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Container,
  TextField,
  Button,
  FormControlLabel,
  Checkbox,
  Typography,
  Card,
  CardContent,
  Box,
  CircularProgress,
} from "@mui/material";
import { useSettings } from "../../backend/context/SettingsContext";
import { getUserData } from "../../backend/data/Settings"
import { APP_KEYS } from "../../backend/config/keys"
import { auth } from "../../backend/services/Firebase"

type LoginProps = {
  title?: string
  appName?: string
  redirectTo?: string
  registerPath?: string
  resetPath?: string
  requireAdmin?: boolean
  showRememberMe?: boolean
  showRegisterLink?: boolean
  showResetLink?: boolean
}

const fetchAdminFlagsFromSupabase = async (): Promise<{ isAdmin?: boolean; oneStopAdmin?: boolean; adminStaff?: { active?: boolean } } | null> => {
  const root = String(APP_KEYS.supabase?.url || "").trim().replace(/\/+$/, "")
  const anonKey = String(APP_KEYS.supabase?.anonKey || "").trim()
  if (!root || !anonKey) return null
  const token = await auth.currentUser?.getIdToken().catch(() => null)
  if (!token) return null
  const response = await fetch(`${root}/functions/v1/admin-staff-invites`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      "x-firebase-authorization": `Bearer ${token}`,
    },
    body: JSON.stringify({ data: { action: "getCurrentAccess" } }),
  })
  if (!response.ok) return null
  const data = await response.json().catch(() => null)
  return data?.user && typeof data.user === "object" ? data.user : null
}

const Login: React.FC<LoginProps> = ({
  title = "Log In",
  appName = "1 Stop",
  redirectTo,
  registerPath = "/Register",
  resetPath = "/ResetPassword",
  requireAdmin = false,
  showRememberMe = true,
  showRegisterLink = true,
  showResetLink = true,
}) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [keepSignedIn, setKeepSignedIn] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const { login, logout, resendVerificationEmailToEmail } = useSettings();
  const navigate = useNavigate();
  const nextParam = new URLSearchParams(window.location.search).get("next") || "";
  const safeNextPath = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "";

  const toRouterPath = (path: string) => {
    const currentPath = window.location.pathname
    if (currentPath.startsWith("/Mobile")) {
      return path.startsWith("/Mobile/") ? path.replace(/^\/Mobile/, "") : path
    }
    if (currentPath.startsWith("/ESS")) {
      return path.startsWith("/ESS/") ? path.replace(/^\/ESS/, "") : path
    }
    return path
  }

  const resendVerification = async () => {
    if (!email) {
      setMessage("Please enter your email first.")
      return
    }
    setIsLoading(true)
    setMessage("")
    try {
      // Firebase Functions removed: do a signed-in resend if possible.
      // If the user just attempted login and got EMAIL_NOT_VERIFIED, they should still be signed in.
      await resendVerificationEmailToEmail(email)
      setMessage("Verification email sent. Please check your inbox/spam and try logging in again.")
    } catch (err: any) {
      setMessage(err?.message || "Failed to resend verification email.")
    } finally {
      setIsLoading(false)
    }
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setMessage("");

    try {
      if (!email || !password) {
        throw new Error("Email and Password are required.");
      }

      // Step 1: Verify credentials only - this is fast
      const { uid } = await login(email, password);

      // Step 2: If admin required, check access
      if (requireAdmin) {
        if (!uid) {
          try {
            await logout();
          } catch {
            // ignore
          }
          throw new Error("Admin login failed: missing user session.");
        }

        const [userData, adminFlags] = await Promise.all([
          getUserData(uid).catch(() => null),
          fetchAdminFlagsFromSupabase().catch(() => null),
        ])

        const hasAdminAccess =
          Boolean((userData as any)?.isAdmin) ||
          Boolean((userData as any)?.oneStopAdmin) ||
          Boolean((userData as any)?.adminStaff?.active) ||
          Boolean(adminFlags?.isAdmin) ||
          Boolean(adminFlags?.oneStopAdmin) ||
          Boolean(adminFlags?.adminStaff?.active);
        
        if (!hasAdminAccess) {
          try {
            await logout();
          } catch {
            // ignore
          }
          throw new Error("This account does not have admin access.");
        }
        
        // Mark as admin user in localStorage for faster subsequent checks
        localStorage.setItem("isAdminUser", "true");
      }
      
      // Step 3: Credentials verified - redirect immediately
      // Data loading happens in background via onAuthStateChanged
      // The target page will show loading state while data initializes
      setMessage("Redirecting...");
      setIsLoading(false);
      
      if (keepSignedIn) {
        localStorage.setItem("keepSignedIn", "true");
      }

      if (safeNextPath || redirectTo) {
        navigate(toRouterPath(safeNextPath || redirectTo || "/"));
        return;
      }
      
      // Check if we're on mobile route and redirect accordingly
      const currentPath = window.location.pathname;
      if (currentPath.startsWith("/Mobile")) {
        navigate("/Dashboard");
      } else if (currentPath.startsWith("/ESS")) {
        navigate("/Dashboard");
      } else {
        navigate("/");
      }
    } catch (error) {
      setIsLoading(false);
      setMessage(
        error instanceof Error ? error.message : "An unknown error occurred."
      );
    }
  };

  const showResendVerification = message.includes("EMAIL_NOT_VERIFIED") || message.toLowerCase().includes("isn’t verified") || message.toLowerCase().includes("isn't verified")

  return (
    <Container maxWidth="sm">
      <Card sx={{ marginTop: 8, padding: 3 }}>
        <CardContent>
          <Box sx={{ display: "flex", justifyContent: "center", mb: 4 }}>
            <Typography variant="h4" component="h1" sx={{ fontWeight: "bold" }}>
              {appName}
            </Typography>
          </Box>
          <Typography variant="h5" gutterBottom>
            {title}
          </Typography>
          <form onSubmit={handleLogin}>
            <TextField
              fullWidth
              margin="normal"
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <TextField
              fullWidth
              margin="normal"
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            {showRememberMe ? (
              <FormControlLabel
                control={
                  <Checkbox
                    checked={keepSignedIn}
                    onChange={(e) => setKeepSignedIn(e.target.checked)}
                  />
                }
                label="Remember Me"
              />
            ) : null}
            <Button
              fullWidth
              variant="contained"
              type="submit"
              disabled={isLoading}
              sx={{ marginTop: 2 }}
            >
              {isLoading ? <CircularProgress size={24} /> : "Log In"}
            </Button>
            {showResendVerification ? (
              <Button
                fullWidth
                variant="outlined"
                onClick={resendVerification}
                disabled={isLoading}
                sx={{ marginTop: 1 }}
              >
                Resend verification email
              </Button>
            ) : null}
            {showRegisterLink ? (
              <Button
                fullWidth
                variant="text"
                onClick={() => navigate(registerPath)}
                sx={{ marginTop: 1 }}
              >
                Create Account
              </Button>
            ) : null}
            {showResetLink ? (
              <Button
                fullWidth
                variant="text"
                onClick={() => navigate(resetPath)}
              >
                Forgot Password
              </Button>
            ) : null}
            {message && (
              <Typography
                sx={{
                  marginTop: 2,
                  color: message.toLowerCase().includes("successful") ? "success.main" : "error.main",
                }}
              >
                {message}
              </Typography>
            )}
          </form>
        </CardContent>
      </Card>
    </Container>
  );
};

export default Login;
