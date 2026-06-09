// Legacy module retained for compatibility.
// Report generation should be implemented via Supabase (server-side) if needed.

const notSupported = (name: string) => {
  console.warn(`[finance] ${name} report is not implemented yet for Supabase.`)
}

export const generateProfitLoss = async () => (notSupported("generateProfitLoss"), null)
export const generateBalanceSheet = async () => (notSupported("generateBalanceSheet"), null)
export const generateCashFlow = async () => (notSupported("generateCashFlow"), null)
export const generateTrialBalance = async () => (notSupported("generateTrialBalance"), null)
export const generateGeneralLedger = async () => (notSupported("generateGeneralLedger"), null)
export const generateARAging = async () => (notSupported("generateARAging"), null)
export const generateAPAging = async () => (notSupported("generateAPAging"), null)
export const generateTaxReport = async () => (notSupported("generateTaxReport"), null)

