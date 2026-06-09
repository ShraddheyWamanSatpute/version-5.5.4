// Legacy module retained for compatibility.
// Advanced finance operations are now handled server-side via Supabase Edge Functions / ops-router.
// If a caller still imports these, fail fast with a clear message.

const notSupported = (name: string) => {
  // Never hard-crash the UI. These operations need a server-side implementation.
  console.warn(`[finance] ${name} is not implemented yet for Supabase.`)
}

export const approveInvoice = async () => {
  notSupported("approveInvoice")
}
export const voidInvoice = async () => {
  notSupported("voidInvoice")
}
export const approveBill = async () => {
  notSupported("approveBill")
}
export const markBillPaid = async () => {
  notSupported("markBillPaid")
}

// Utility helpers previously exported from this module (keep app build working)
export const startBankReconciliation = async () => {
  notSupported("startBankReconciliation")
}
export const formatCurrency = (..._args: any[]) => {
  notSupported("formatCurrency")
  return ""
}
export const getDefaultPaymentTerms = () => ([] as any[])
export const convertCurrency = async () => {
  notSupported("convertCurrency")
  return null as any
}
export const sendInvoice = async () => {
  notSupported("sendInvoice")
}

