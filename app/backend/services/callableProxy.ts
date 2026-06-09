import { onAuthStateChanged } from "firebase/auth";

import { APP_KEYS } from "../config/keys";
import { auth } from "./Firebase";

type CallableEnvelope<T> = { data: T };

type CallableProxyError = Error & {
  status?: number;
  isAuthError?: boolean;
};

const AUTH_BLOCK_MS = 30_000;
const authBlockedUntilByCallable = new Map<string, number>();

// Clear auth blocks when auth state changes (user signed in/out).
onAuthStateChanged(auth, () => {
  authBlockedUntilByCallable.clear();
});

const parseJsonResponse = async (response: Response): Promise<any> => {
  const text = await response.text();
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

const edgeFunctionNameForCallable = (name: string): string => {
  // Keep a single mapping point so we can migrate incrementally.
  const map: Record<string, string> = {
    // HTTP router
    opsRouter: "ops-router",
    // Mailbox secrets (Edge function handles both actions)
    saveMailboxSecretSettings: "mailbox-secret-settings",
    getMailboxSecretSettingsStatus: "mailbox-secret-settings",
    listMailboxAccounts: "mailbox-secret-settings",
    deleteMailboxAccount: "mailbox-secret-settings",
    setDefaultMailboxAccount: "mailbox-secret-settings",
    // HR secure
    hrListEmployees: "hr-secure-data",
    hrGetEmployee: "hr-secure-data",
    hrUpsertEmployee: "hr-secure-data",
    hrDeleteEmployee: "hr-secure-data",
    hrListPayrolls: "hr-secure-data",
    hrGetPayroll: "hr-secure-data",
    hrSavePayroll: "hr-secure-data",
    // HMRC secure tokens
    hmrcSaveClientSecret: "hmrc-secure-tokens",
    hmrcGetConnectionStatus: "hmrc-secure-tokens",
    hmrcExchangeCodeAndStoreTokens: "hmrc-secure-tokens",
    hmrcRefreshAccessToken: "hmrc-secure-tokens",
    // HMRC tests (HTTP in Firebase; now Edge)
    testHMRCAPIConnection: "hmrc-tests",
    testHMRCEPSSubmission: "hmrc-tests",
    // OAuth status (used by Bookings integrations)
    checkOAuthStatus: "oauth-status",
    // Gmail send (Bookings contact replies)
    sendEmailWithGmail: "gmail-send",
    sendStockOrderEmail: "stock-order-email",
    sendHREmployeeStarterEmail: "hr-employee-invite-email",
    // Future migrations:
    // hrListEmployees: "hr-secure-data",
  };
  return map[name] || name;
};

const getEdgeBaseUrl = (): string => {
  const root = String(APP_KEYS.supabase.url || "")
    .trim()
    .replace(/\/+$/, "");
  if (!root) throw new Error("Missing Supabase URL");
  return `${root}/functions/v1`;
};

const callEdgeFunction = async <T = any>(
  name: string,
  data?: unknown,
): Promise<CallableEnvelope<T>> => {
  await waitForInitialAuthState();

  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    const err: CallableProxyError = new Error("Not signed in");
    err.status = 401;
    err.isAuthError = true;
    throw err;
  }

  const fn = edgeFunctionNameForCallable(name);
  const mailboxAction =
    name === "saveMailboxSecretSettings"
      ? "save"
      : name === "getMailboxSecretSettingsStatus"
        ? "getStatus"
        : name === "listMailboxAccounts"
          ? "list"
          : name === "deleteMailboxAccount"
            ? "delete"
            : name === "setDefaultMailboxAccount"
              ? "setDefault"
              : null;
  const mappedData = mailboxAction
    ? { ...(data as any), action: mailboxAction }
    : name.startsWith("hr")
      ? { ...(data as any), action: name }
      : name.startsWith("hmrc")
        ? { ...(data as any), action: name }
        : name.startsWith("testHMRC")
          ? { ...(data as any), action: name }
          : data;
  const res = await fetch(`${getEdgeBaseUrl()}/${encodeURIComponent(fn)}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      // Supabase edge gateway expects an API key header.
      apikey: String(APP_KEYS.supabase.anonKey || ""),
      // Supabase edge gateway expects a Supabase token in Authorization.
      Authorization: `Bearer ${String(APP_KEYS.supabase.anonKey || "")}`,
      // Preserve Firebase-auth semantics for the app.
      "x-firebase-authorization": `Bearer ${token}`,
    },
    body: JSON.stringify({ data: mappedData ?? null }),
  });

  const payload = await parseJsonResponse(res);
  if (!res.ok || payload?.error) {
    const msg =
      payload?.error?.message ||
      payload?.error ||
      `Request failed (${res.status})`;
    const err: CallableProxyError = new Error(String(msg));
    err.status = res.status;
    err.isAuthError = res.status === 401 || res.status === 403;
    throw err;
  }

  // Normalize to callable-style envelope
  return { data: (payload?.result ?? payload?.data ?? payload) as T };
};

const waitForInitialAuthState = async (): Promise<void> => {
  const authWithReady = auth as typeof auth & {
    authStateReady?: () => Promise<void>;
  };
  if (typeof authWithReady?.authStateReady === "function") {
    await authWithReady.authStateReady();
    return;
  }

  await new Promise<void>((resolve) => {
    const unsubscribe = onAuthStateChanged(auth, () => {
      unsubscribe();
      resolve();
    });
  });
};

export const callCallableProxy = async <T = any>(
  name: string,
  data?: unknown,
): Promise<CallableEnvelope<T>> => {
  void AUTH_BLOCK_MS; // retained for compatibility (auth block map cleared on auth change)
  // Firebase Cloud Functions are removed. All callables go through Supabase Edge.
  return await callEdgeFunction<T>(name, data);
};
