import React from "react";
import { Alert, Box, Button, Card, CardContent, CircularProgress, Typography } from "@mui/material";
import { onAuthStateChanged, type User as FirebaseUser } from "firebase/auth";
import { useLocation, useNavigate } from "react-router-dom";
import { auth } from "../../backend/services/Firebase";
import { APP_KEYS } from "../../backend/config/keys";

const edgeBaseUrl = () => {
  const root = String(APP_KEYS.supabase?.url || "").trim().replace(/\/+$/, "");
  return root ? `${root}/functions/v1/admin-staff-invites` : "";
};

const AdminFounderBootstrap: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [firebaseUser, setFirebaseUser] = React.useState<FirebaseUser | null>(auth.currentUser);
  const [status, setStatus] = React.useState<"checking" | "signed-out" | "processing" | "success" | "error">("checking");
  const [message, setMessage] = React.useState("");
  const bootstrapKey = React.useMemo(() => new URLSearchParams(location.search).get("key") || "", [location.search]);

  React.useEffect(() => {
    return onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) setStatus("signed-out");
      else setStatus((current) => (current === "checking" || current === "signed-out" ? "processing" : current));
    });
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (!firebaseUser) return;
      if (!bootstrapKey) {
        setStatus("error");
        setMessage("This founder link is missing its key.");
        return;
      }

      const url = edgeBaseUrl();
      if (!url) {
        setStatus("error");
        setMessage("Supabase functions are not configured.");
        return;
      }

      setStatus("processing");
      try {
        const token = await firebaseUser.getIdToken(true);
        const anonKey = String(APP_KEYS.supabase?.anonKey || "");
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: anonKey,
            Authorization: `Bearer ${anonKey}`,
            "x-firebase-authorization": `Bearer ${token}`,
          },
          body: JSON.stringify({ data: { action: "founderBootstrap", bootstrapKey } }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data?.success) throw new Error(data?.error || `Request failed (${response.status})`);
        if (cancelled) return;
        setStatus("success");
        setMessage("Founder admin access is active.");
      } catch (error: any) {
        if (cancelled) return;
        setStatus("error");
        setMessage(error?.message || "Failed to activate founder access.");
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [bootstrapKey, firebaseUser]);

  const returnPath = `${location.pathname}${location.search}`;

  return (
    <Box sx={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", p: 3 }}>
      <Card sx={{ width: "100%", maxWidth: 560 }}>
        <CardContent>
          <Typography variant="h5" gutterBottom>
            Founder admin access
          </Typography>

          {status === "signed-out" && (
            <>
              <Alert severity="info" sx={{ mb: 2 }}>
                Sign in with the account that should become the 1Stop Founder admin.
              </Alert>
              <Button variant="contained" onClick={() => navigate(`/AdminLogin?next=${encodeURIComponent(returnPath)}`)}>
                Sign in
              </Button>
            </>
          )}

          {(status === "checking" || status === "processing") && (
            <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
              <CircularProgress size={24} />
              <Typography>{status === "checking" ? "Checking session..." : "Activating access..."}</Typography>
            </Box>
          )}

          {status === "success" && (
            <>
              <Alert severity="success" sx={{ mb: 2 }}>
                {message}
              </Alert>
              <Button variant="contained" onClick={() => navigate("/")}>
                Open admin area
              </Button>
            </>
          )}

          {status === "error" && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {message}
            </Alert>
          )}
        </CardContent>
      </Card>
    </Box>
  );
};

export default AdminFounderBootstrap;
