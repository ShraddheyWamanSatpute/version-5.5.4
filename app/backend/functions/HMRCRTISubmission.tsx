// Legacy module retained for compatibility.
// HMRC RTI submissions must run server-side (Supabase Edge Functions) because they require secrets and persistence.

const notSupported = (name: string) => {
  throw new Error(`[hmrc] ${name} is no longer available in the client bundle. Use Supabase Edge Functions.`)
}

export const submitFPSForPayrollRun = async () => notSupported("submitFPSForPayrollRun")
export const submitEPSForCompany = async () => notSupported("submitEPSForCompany")
export const submitEPS = async () => notSupported("submitEPS")

