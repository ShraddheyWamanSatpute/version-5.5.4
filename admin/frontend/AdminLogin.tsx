import { useLocation } from "react-router-dom";
import Login from "../../app/frontend/pages/Login";

export default function AdminLogin() {
  const location = useLocation();
  const nextParam = new URLSearchParams(location.search).get("next") || "";
  const safeNextPath = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "";
  const inviteFlow = safeNextPath.toLowerCase().startsWith("/admininvite/");
  const founderFlow = safeNextPath.toLowerCase().startsWith("/founder") || safeNextPath.toLowerCase().startsWith("/adminfounder");
  const nextSuffix = safeNextPath ? `?next=${encodeURIComponent(safeNextPath)}` : "";

  return (
    <Login
      title="Admin Login"
      appName="Admin / Login"
      redirectTo={safeNextPath || "/"}
      registerPath={`/AdminRegister${nextSuffix}`}
      resetPath="/ResetPassword"
      requireAdmin={!inviteFlow && !founderFlow}
      showRememberMe={true}
      showRegisterLink={true}
      showResetLink={true}
    />
  );
}
