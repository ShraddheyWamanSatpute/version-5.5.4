// Manual Supabase implementation for the Finance module.
import type * as firebaseProvider from "../../providerContracts/Finance"
import type { Account, Bill, Budget, Contact, Transaction } from "../../interfaces/Finance"
import { authedDataFetch } from "./http"
import {
  approveJournalShared,
  createDimensionShared,
  createJournalShared,
  createOpeningBalanceShared,
  createPeriodLockShared,
  deleteDimensionShared,
  deleteJournalShared,
  deleteOpeningBalanceShared,
  deletePeriodLockShared,
  fetchDimensionsShared,
  fetchJournalsShared,
  fetchOpeningBalancesShared,
  fetchPeriodLocksShared,
  postJournalShared,
  reverseJournalShared,
  updateDimensionShared,
  updateJournalShared,
  updateOpeningBalanceShared,
  updatePeriodLockShared,
} from "./financeJournalShared"

const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue
    search.set(key, String(value))
  }
  const suffix = search.toString()
  return suffix ? `?${suffix}` : ""
}

const makeId = (prefix: string) =>
  `${prefix}_${globalThis.crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`}`

/** Ops-router stores finance entities in jsonb `payload`; flatten for the SPA. */
const flattenFinanceEntityRow = <T>(row: unknown): T => {
  if (!row || typeof row !== "object") return row as T
  const record = row as Record<string, unknown>
  const payload = record.payload
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return row as T
  const { payload: _ignored, ...rest } = record
  return {
    ...(payload as Record<string, unknown>),
    ...rest,
    id: String(record.id ?? (payload as Record<string, unknown>).id ?? ""),
  } as T
}

const normalizeFinanceBasePath = (basePath: string) => {
  const trimmed = String(basePath || "").replace(/\/+$/, "")
  if (!trimmed) return "finance"
  if (trimmed.endsWith("/data/finance") || trimmed.endsWith("/settings/finance") || trimmed.endsWith("/finance")) {
    return trimmed
  }
  return `${trimmed}/finance`
}

const financeStoreKeys = (basePath: string, collection: string, aliases: string[] = []) =>
  [collection, ...aliases]
    .filter((value, index, values) => value && values.indexOf(value) === index)
    .map((value) => `${normalizeFinanceBasePath(basePath)}/${value}`)

const normalizeFinanceStorePayload = (payload: any, collection: string): Record<string, any> => {
  if (Array.isArray(payload)) {
    return Object.fromEntries(
      payload.map((item) => {
        const id = String(item?.id || makeId(collection))
        return [id, { ...(item || {}), id }]
      }),
    )
  }
  if (payload && typeof payload === "object") {
    return Object.fromEntries(
      Object.entries(payload).map(([key, value]) => [String(key), { ...(value as any), id: String((value as any)?.id || key) }]),
    )
  }
  return {}
}

const readFinanceStore = async (basePath: string, collection: string, aliases: string[] = []): Promise<Record<string, any>> => {
  for (const key of financeStoreKeys(basePath, collection, aliases)) {
    const result: any = await authedDataFetch(`/settings/generic/${encodeURIComponent(key)}`, {
      method: "GET",
    }).catch(() => null)
    const normalized = normalizeFinanceStorePayload(result?.row?.payload, collection)
    if (Object.keys(normalized).length > 0) {
      return normalized
    }
  }
  return {}
}

const writeFinanceStore = async (basePath: string, collection: string, data: Record<string, any>, aliases: string[] = []) => {
  for (const key of financeStoreKeys(basePath, collection, aliases)) {
    await authedDataFetch(`/settings/generic/${encodeURIComponent(key)}`, {
      method: "PUT",
      body: JSON.stringify({ data }),
    })
  }
}

const listFinanceStore = async <T>(basePath: string, collection: string, aliases: string[] = []): Promise<T[]> =>
  Object.values(await readFinanceStore(basePath, collection, aliases)) as T[]

const createFinanceStoreItem = async <T extends { id?: string }>(
  basePath: string,
  collection: string,
  item: any,
  aliases: string[] = [],
): Promise<T> => {
  const current = await readFinanceStore(basePath, collection, aliases)
  const id = String(item?.id || makeId(collection))
  const next = {
    ...(item || {}),
    id,
    createdAt: item?.createdAt ?? Date.now(),
    updatedAt: item?.updatedAt ?? Date.now(),
  }
  current[id] = next
  await writeFinanceStore(basePath, collection, current, aliases)
  return next as T
}

const updateFinanceStoreItem = async <T>(
  basePath: string,
  collection: string,
  itemId: string,
  updates: any,
  aliases: string[] = [],
): Promise<T> => {
  const current = await readFinanceStore(basePath, collection, aliases)
  const existing = current[itemId] || { id: itemId }
  const next = {
    ...existing,
    ...(updates || {}),
    id: itemId,
    createdAt: existing.createdAt ?? Date.now(),
    updatedAt: Date.now(),
  }
  current[itemId] = next
  await writeFinanceStore(basePath, collection, current, aliases)
  return next as T
}

const deleteFinanceStoreItem = async (basePath: string, collection: string, itemId: string, aliases: string[] = []) => {
  const current = await readFinanceStore(basePath, collection, aliases)
  delete current[itemId]
  await writeFinanceStore(basePath, collection, current, aliases)
}

const readLegacyFinanceStore = async (basePath: string, collection: string): Promise<Record<string, any>> => {
  const legacyKey = `${String(basePath || "").replace(/\/+$/, "")}/finance/${collection}`
  const result: any = await authedDataFetch(`/settings/generic/${encodeURIComponent(legacyKey)}`, {
    method: "GET",
  }).catch(() => null)
  return normalizeFinanceStorePayload(result?.row?.payload, collection)
}

const DAILY_FORECAST_ALIASES = ["daily_forecasts"]

export const fetchAccounts: typeof firebaseProvider.fetchAccounts = async (basePath: string) => {
  const result = await authedDataFetch(`/finance/accounts${query({ basePath })}`, { method: "GET" })
  return (result?.rows || []) as Account[]
}

export const createAccount: typeof firebaseProvider.createAccount = async (basePath: string, account) => {
  const result = await authedDataFetch(`/finance/accounts`, {
    method: "POST",
    body: JSON.stringify({ basePath, data: account }),
  })
  return (result?.row || { ...account, id: String(result?.id || "") }) as Account
}

export const updateAccount: typeof firebaseProvider.updateAccount = async (basePath: string, accountId: string, updates) => {
  await authedDataFetch(`/finance/accounts/${encodeURIComponent(accountId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates }),
  })
}

export const deleteAccount: typeof firebaseProvider.deleteAccount = async (basePath: string, accountId: string) => {
  await authedDataFetch(`/finance/accounts/${encodeURIComponent(accountId)}${query({ basePath })}`, {
    method: "DELETE",
  })
}

export const fetchTransactions: typeof firebaseProvider.fetchTransactions = async (basePath: string) => {
  const result = await authedDataFetch(`/finance/transactions${query({ basePath })}`, { method: "GET" })
  return (result?.rows || []) as Transaction[]
}

export const createTransaction: typeof firebaseProvider.createTransaction = async (basePath: string, transaction) => {
  const result = await authedDataFetch(`/finance/transactions`, {
    method: "POST",
    body: JSON.stringify({ basePath, data: transaction }),
  })
  return (result?.row || { ...transaction, id: String(result?.id || "") }) as Transaction
}

export const fetchBills: typeof firebaseProvider.fetchBills = async (basePath: string) => {
  const result = await authedDataFetch(`/finance/bills${query({ basePath })}`, { method: "GET" })
  return (result?.rows || []) as Bill[]
}

export const createBill: typeof firebaseProvider.createBill = async (basePath: string, bill) => {
  const result = await authedDataFetch(`/finance/bills`, {
    method: "POST",
    body: JSON.stringify({ basePath, data: bill }),
  })
  return (result?.row || { ...bill, id: String(result?.id || "") }) as Bill
}

export const updateBill: typeof firebaseProvider.updateBill = async (basePath: string, billId: string, updates) => {
  await authedDataFetch(`/finance/bills/${encodeURIComponent(billId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates }),
  })
}

export const deleteBill: typeof firebaseProvider.deleteBill = async (basePath: string, billId: string) => {
  await authedDataFetch(`/finance/bills/${encodeURIComponent(billId)}${query({ basePath })}`, {
    method: "DELETE",
  })
}

export const fetchContacts: typeof firebaseProvider.fetchContacts = async (basePath: string) => {
  const result = await authedDataFetch(`/finance/contacts${query({ basePath })}`, { method: "GET" })
  return (result?.rows || []) as Contact[]
}

export const createContact: typeof firebaseProvider.createContact = async (basePath: string, contact) => {
  const result = await authedDataFetch(`/finance/contacts`, {
    method: "POST",
    body: JSON.stringify({ basePath, data: contact }),
  })
  return (result?.row || { ...contact, id: String(result?.id || "") }) as Contact
}

export const updateContact: typeof firebaseProvider.updateContact = async (
  basePath: string,
  contactId: string,
  updates,
) => {
  await authedDataFetch(`/finance/contacts/${encodeURIComponent(contactId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates }),
  })
}

export const deleteContact: typeof firebaseProvider.deleteContact = async (basePath: string, contactId: string) => {
  await authedDataFetch(`/finance/contacts/${encodeURIComponent(contactId)}${query({ basePath })}`, {
    method: "DELETE",
  })
}

export const fetchBudgets: typeof firebaseProvider.fetchBudgets = async (basePath: string) => {
  const result = await authedDataFetch(`/finance/budgets${query({ basePath })}`, { method: "GET" })
  return ((result?.rows || []) as unknown[]).map((row) => flattenFinanceEntityRow<Budget>(row))
}

export const createBudget: typeof firebaseProvider.createBudget = async (basePath: string, budget) => {
  const result = await authedDataFetch(`/finance/budgets`, {
    method: "POST",
    body: JSON.stringify({ basePath, data: budget }),
  })
  const row = result?.row || { ...budget, id: String(result?.id || "") }
  return flattenFinanceEntityRow<Budget>(row)
}

export const updateBudget: typeof firebaseProvider.updateBudget = async (basePath: string, budgetId: string, updates) => {
  await authedDataFetch(`/finance/budgets/${encodeURIComponent(budgetId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates }),
  })
}

export const deleteBudget: typeof firebaseProvider.deleteBudget = async (basePath: string, budgetId: string) => {
  await authedDataFetch(`/finance/budgets/${encodeURIComponent(budgetId)}${query({ basePath })}`, {
    method: "DELETE",
  })
}

export const fetchJournals: typeof firebaseProvider.fetchJournals = fetchJournalsShared

export const createJournal: typeof firebaseProvider.createJournal = createJournalShared as typeof firebaseProvider.createJournal

export const updateJournal: typeof firebaseProvider.updateJournal = updateJournalShared

export const deleteJournal: typeof firebaseProvider.deleteJournal = deleteJournalShared

export const approveJournal: typeof firebaseProvider.approveJournal = approveJournalShared

export const postJournal: typeof firebaseProvider.postJournal = postJournalShared

export const reverseJournal: typeof firebaseProvider.reverseJournal = reverseJournalShared as typeof firebaseProvider.reverseJournal

export const fetchDimensions: typeof firebaseProvider.fetchDimensions = fetchDimensionsShared

export const createDimension: typeof firebaseProvider.createDimension = createDimensionShared as typeof firebaseProvider.createDimension

export const updateDimension: typeof firebaseProvider.updateDimension = updateDimensionShared

export const deleteDimension: typeof firebaseProvider.deleteDimension = deleteDimensionShared

export const fetchPeriodLocks: typeof firebaseProvider.fetchPeriodLocks = fetchPeriodLocksShared

export const createPeriodLock: typeof firebaseProvider.createPeriodLock = createPeriodLockShared as typeof firebaseProvider.createPeriodLock

export const updatePeriodLock: typeof firebaseProvider.updatePeriodLock = updatePeriodLockShared

export const deletePeriodLock: typeof firebaseProvider.deletePeriodLock = deletePeriodLockShared

export const fetchOpeningBalances: typeof firebaseProvider.fetchOpeningBalances = fetchOpeningBalancesShared

export const createOpeningBalance: typeof firebaseProvider.createOpeningBalance =
  createOpeningBalanceShared as typeof firebaseProvider.createOpeningBalance

export const updateOpeningBalance: typeof firebaseProvider.updateOpeningBalance = updateOpeningBalanceShared

export const deleteOpeningBalance: typeof firebaseProvider.deleteOpeningBalance = deleteOpeningBalanceShared

// ===== FINANCE SETTINGS & INTEGRATIONS =====

export const fetchFinanceSettings: typeof firebaseProvider.fetchFinanceSettings = async (path: string) => {
  const result = await authedDataFetch(`/finance/settings${query({ path })}`, { method: "GET" })
  return result || null
}

export const saveFinanceSettings: typeof firebaseProvider.saveFinanceSettings = async (path: string, settings: any) => {
  const clean = Object.fromEntries(Object.entries(settings || {}).filter(([, v]) => v !== undefined))
  await authedDataFetch(`/finance/settings`, {
    method: "PUT",
    body: JSON.stringify({ path, settings: { ...clean, updatedAt: Date.now() } }),
  })
}

export const fetchFinanceIntegrations: typeof firebaseProvider.fetchFinanceIntegrations = async (path: string) => {
  const result = await authedDataFetch(`/finance/integrations${query({ path })}`, { method: "GET" })
  return result || {}
}

export const saveFinanceIntegration: typeof firebaseProvider.saveFinanceIntegration = async (path: string, integration: any) => {
  if (!path || !integration?.id) return
  const clean = Object.fromEntries(Object.entries(integration).filter(([, v]) => v !== undefined))
  await authedDataFetch(`/finance/integrations/${encodeURIComponent(integration.id)}`, {
    method: "PUT",
    body: JSON.stringify({ path, integration: clean }),
  })
}

export const fetchBankAccounts: typeof firebaseProvider.fetchBankAccounts = async (basePath: string) =>
  listFinanceStore(basePath, "bankAccounts")

export const createBankAccount: typeof firebaseProvider.createBankAccount = async (basePath: string, bankAccount: any) =>
  createFinanceStoreItem(basePath, "bankAccounts", bankAccount)

export const updateBankAccount: typeof firebaseProvider.updateBankAccount = async (
  basePath: string,
  bankAccountId: string,
  updates: any,
) => updateFinanceStoreItem(basePath, "bankAccounts", bankAccountId, updates)

export const deleteBankAccount: typeof firebaseProvider.deleteBankAccount = async (basePath: string, bankAccountId: string) =>
  deleteFinanceStoreItem(basePath, "bankAccounts", bankAccountId)

export const fetchDailyForecasts: typeof firebaseProvider.fetchDailyForecasts = async (basePath: string) =>
  Object.values({
    ...(await readLegacyFinanceStore(basePath, "dailyForecasts")),
    ...(await readFinanceStore(basePath, "dailyForecasts", DAILY_FORECAST_ALIASES)),
  })

export const upsertDailyForecast: typeof firebaseProvider.upsertDailyForecast = async (basePath: string, forecast: any) =>
  createFinanceStoreItem(basePath, "dailyForecasts", forecast, DAILY_FORECAST_ALIASES)

export const deleteDailyForecast: typeof firebaseProvider.deleteDailyForecast = async (basePath: string, forecastId: string) =>
  deleteFinanceStoreItem(basePath, "dailyForecasts", forecastId, DAILY_FORECAST_ALIASES)

export const fetchExpenses: typeof firebaseProvider.fetchExpenses = async (basePath: string) =>
  listFinanceStore(basePath, "expenses")

export const createExpense: typeof firebaseProvider.createExpense = async (basePath: string, expense: any) =>
  createFinanceStoreItem(basePath, "expenses", expense)

export const updateExpense: typeof firebaseProvider.updateExpense = async (
  basePath: string,
  expenseId: string,
  updates: any,
) => updateFinanceStoreItem(basePath, "expenses", expenseId, updates)

export const deleteExpense: typeof firebaseProvider.deleteExpense = async (basePath: string, expenseId: string) =>
  deleteFinanceStoreItem(basePath, "expenses", expenseId)

export const fetchInvoices: typeof firebaseProvider.fetchInvoices = async (basePath: string) => {
  const result = await authedDataFetch(`/finance/invoices${query({ basePath })}`, { method: "GET" })
  return (result?.rows || []) as any[]
}

export const createInvoice: typeof firebaseProvider.createInvoice = async (basePath: string, invoice: any) => {
  const result = await authedDataFetch(`/finance/invoices`, {
    method: "POST",
    body: JSON.stringify({ basePath, data: invoice }),
  })
  return (result?.row || { ...invoice, id: String(result?.id || "") }) as any
}

export const updateInvoice: typeof firebaseProvider.updateInvoice = async (
  basePath: string,
  invoiceId: string,
  updates: any,
) => {
  await authedDataFetch(`/finance/invoices/${encodeURIComponent(invoiceId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates }),
  })
}

export const deleteInvoice: typeof firebaseProvider.deleteInvoice = async (basePath: string, invoiceId: string) => {
  await authedDataFetch(`/finance/invoices/${encodeURIComponent(invoiceId)}${query({ basePath })}`, {
    method: "DELETE",
  })
}

export const fetchQuotes: typeof firebaseProvider.fetchQuotes = async (basePath: string) =>
  listFinanceStore(basePath, "quotes")

export const createQuote: typeof firebaseProvider.createQuote = async (basePath: string, quote: any) =>
  createFinanceStoreItem(basePath, "quotes", quote)

export const updateQuote: typeof firebaseProvider.updateQuote = async (basePath: string, quoteId: string, updates: any) =>
  updateFinanceStoreItem(basePath, "quotes", quoteId, updates)

export const deleteQuote: typeof firebaseProvider.deleteQuote = async (basePath: string, quoteId: string) =>
  deleteFinanceStoreItem(basePath, "quotes", quoteId)

export const fetchPayments: typeof firebaseProvider.fetchPayments = async (basePath: string) => {
  const result = await authedDataFetch(`/finance/payments${query({ basePath })}`, { method: "GET" })
  return (result?.rows || []) as any[]
}

export const createPayment: typeof firebaseProvider.createPayment = async (basePath: string, payment: any) => {
  const result = await authedDataFetch(`/finance/payments`, {
    method: "POST",
    body: JSON.stringify({ basePath, data: payment }),
  })
  return (result?.row || { ...payment, id: String(result?.id || "") }) as any
}

export const updatePayment: typeof firebaseProvider.updatePayment = async (
  basePath: string,
  paymentId: string,
  updates: any,
) => {
  await authedDataFetch(`/finance/payments/${encodeURIComponent(paymentId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates }),
  })
}

export const deletePayment: typeof firebaseProvider.deletePayment = async (basePath: string, paymentId: string) => {
  await authedDataFetch(`/finance/payments/${encodeURIComponent(paymentId)}${query({ basePath })}`, {
    method: "DELETE",
  })
}

export const fetchCreditNotes: typeof firebaseProvider.fetchCreditNotes = async (basePath: string) =>
  listFinanceStore(basePath, "creditNotes")

export const createCreditNote: typeof firebaseProvider.createCreditNote = async (basePath: string, creditNote: any) =>
  createFinanceStoreItem(basePath, "creditNotes", creditNote)

export const updateCreditNote: typeof firebaseProvider.updateCreditNote = async (
  basePath: string,
  creditNoteId: string,
  updates: any,
) => updateFinanceStoreItem(basePath, "creditNotes", creditNoteId, updates)

export const deleteCreditNote: typeof firebaseProvider.deleteCreditNote = async (basePath: string, creditNoteId: string) =>
  deleteFinanceStoreItem(basePath, "creditNotes", creditNoteId)

export const fetchPurchaseOrders: typeof firebaseProvider.fetchPurchaseOrders = async (basePath: string) =>
  listFinanceStore(basePath, "purchaseOrders")

export const createPurchaseOrder: typeof firebaseProvider.createPurchaseOrder = async (basePath: string, purchaseOrder: any) =>
  createFinanceStoreItem(basePath, "purchaseOrders", purchaseOrder)

export const updatePurchaseOrder: typeof firebaseProvider.updatePurchaseOrder = async (
  basePath: string,
  purchaseOrderId: string,
  updates: any,
) => updateFinanceStoreItem(basePath, "purchaseOrders", purchaseOrderId, updates)

export const deletePurchaseOrder: typeof firebaseProvider.deletePurchaseOrder = async (
  basePath: string,
  purchaseOrderId: string,
) => deleteFinanceStoreItem(basePath, "purchaseOrders", purchaseOrderId)

export const fetchTaxRates: typeof firebaseProvider.fetchTaxRates = async (basePath: string) =>
  listFinanceStore(basePath, "taxRates")

export const createTaxRate: typeof firebaseProvider.createTaxRate = async (basePath: string, taxRate: any) =>
  createFinanceStoreItem(basePath, "taxRates", taxRate)

export const updateTaxRate: typeof firebaseProvider.updateTaxRate = async (
  basePath: string,
  taxRateId: string,
  updates: any,
) => updateFinanceStoreItem(basePath, "taxRates", taxRateId, updates)

export const deleteTaxRate: typeof firebaseProvider.deleteTaxRate = async (basePath: string, taxRateId: string) =>
  deleteFinanceStoreItem(basePath, "taxRates", taxRateId)

export const fetchReports: typeof firebaseProvider.fetchReports = async (basePath: string) =>
  listFinanceStore(basePath, "reports")

export const saveReport: typeof firebaseProvider.saveReport = async (basePath: string, report: any) =>
  createFinanceStoreItem(basePath, "reports", report)

export const deleteReport: typeof firebaseProvider.deleteReport = async (basePath: string, reportId: string) =>
  deleteFinanceStoreItem(basePath, "reports", reportId)

export const fetchCurrencies: typeof firebaseProvider.fetchCurrencies = async (basePath: string) =>
  listFinanceStore(basePath, "currencies")

export const createCurrency: typeof firebaseProvider.createCurrency = async (basePath: string, currency: any) =>
  createFinanceStoreItem(basePath, "currencies", currency)

export const updateCurrency: typeof firebaseProvider.updateCurrency = async (basePath: string, currencyId: string, updates: any) =>
  updateFinanceStoreItem(basePath, "currencies", currencyId, updates)

export const deleteCurrency: typeof firebaseProvider.deleteCurrency = async (basePath: string, currencyId: string) =>
  deleteFinanceStoreItem(basePath, "currencies", currencyId)

export const fetchExchangeRates: typeof firebaseProvider.fetchExchangeRates = async (basePath: string) =>
  listFinanceStore(basePath, "exchangeRates")

export const createExchangeRate: typeof firebaseProvider.createExchangeRate = async (basePath: string, exchangeRate: any) =>
  createFinanceStoreItem(basePath, "exchangeRates", exchangeRate)

export const deleteExchangeRate: typeof firebaseProvider.deleteExchangeRate = async (basePath: string, exchangeRateId: string) =>
  deleteFinanceStoreItem(basePath, "exchangeRates", exchangeRateId)

export const fetchBankStatements: typeof firebaseProvider.fetchBankStatements = async (basePath: string) =>
  listFinanceStore(basePath, "bankStatements")

export const createBankStatement: typeof firebaseProvider.createBankStatement = async (basePath: string, statement: any) =>
  createFinanceStoreItem(basePath, "bankStatements", statement)

export const updateBankStatement: typeof firebaseProvider.updateBankStatement = async (
  basePath: string,
  statementId: string,
  updates: any,
) => updateFinanceStoreItem(basePath, "bankStatements", statementId, updates)

export const fetchBankRules: typeof firebaseProvider.fetchBankRules = async (basePath: string) =>
  listFinanceStore(basePath, "bankRules")

export const createBankRule: typeof firebaseProvider.createBankRule = async (basePath: string, bankRule: any) =>
  createFinanceStoreItem(basePath, "bankRules", bankRule)

export const updateBankRule: typeof firebaseProvider.updateBankRule = async (basePath: string, bankRuleId: string, updates: any) =>
  updateFinanceStoreItem(basePath, "bankRules", bankRuleId, updates)

export const deleteBankRule: typeof firebaseProvider.deleteBankRule = async (basePath: string, bankRuleId: string) =>
  deleteFinanceStoreItem(basePath, "bankRules", bankRuleId)

export const fetchBankTransfers: typeof firebaseProvider.fetchBankTransfers = async (basePath: string) =>
  listFinanceStore(basePath, "bankTransfers")

export const createBankTransfer: typeof firebaseProvider.createBankTransfer = async (basePath: string, bankTransfer: any) =>
  createFinanceStoreItem(basePath, "bankTransfers", bankTransfer)

export const updateBankTransfer: typeof firebaseProvider.updateBankTransfer = async (
  basePath: string,
  bankTransferId: string,
  updates: any,
) => updateFinanceStoreItem(basePath, "bankTransfers", bankTransferId, updates)

export const deleteBankTransfer: typeof firebaseProvider.deleteBankTransfer = async (
  basePath: string,
  bankTransferId: string,
) => deleteFinanceStoreItem(basePath, "bankTransfers", bankTransferId)

export const fetchClearingAccounts: typeof firebaseProvider.fetchClearingAccounts = async (basePath: string) =>
  listFinanceStore(basePath, "clearingAccounts")

export const createClearingAccount: typeof firebaseProvider.createClearingAccount = async (
  basePath: string,
  clearingAccount: any,
) => createFinanceStoreItem(basePath, "clearingAccounts", clearingAccount)

export const updateClearingAccount: typeof firebaseProvider.updateClearingAccount = async (
  basePath: string,
  clearingAccountId: string,
  updates: any,
) => updateFinanceStoreItem(basePath, "clearingAccounts", clearingAccountId, updates)

export const deleteClearingAccount: typeof firebaseProvider.deleteClearingAccount = async (
  basePath: string,
  clearingAccountId: string,
) => deleteFinanceStoreItem(basePath, "clearingAccounts", clearingAccountId)

export const fetchFXRevaluations: typeof firebaseProvider.fetchFXRevaluations = async (basePath: string) =>
  listFinanceStore(basePath, "fxRevaluations")

export const createFXRevaluation: typeof firebaseProvider.createFXRevaluation = async (basePath: string, fxRevaluation: any) =>
  createFinanceStoreItem(basePath, "fxRevaluations", fxRevaluation)

export const updateFXRevaluation: typeof firebaseProvider.updateFXRevaluation = async (
  basePath: string,
  fxRevaluationId: string,
  updates: any,
) => updateFinanceStoreItem(basePath, "fxRevaluations", fxRevaluationId, updates)

export const fetchJournalEntries: typeof firebaseProvider.fetchJournalEntries = async (basePath: string) =>
  listFinanceStore(basePath, "journalEntries")

export const createJournalEntry: typeof firebaseProvider.createJournalEntry = async (basePath: string, entry: any) =>
  createFinanceStoreItem(basePath, "journalEntries", entry)

export const updateJournalEntry: typeof firebaseProvider.updateJournalEntry = async (
  basePath: string,
  entryId: string,
  updates: any,
) => updateFinanceStoreItem(basePath, "journalEntries", entryId, updates)

export const deleteJournalEntry: typeof firebaseProvider.deleteJournalEntry = async (basePath: string, entryId: string) =>
  deleteFinanceStoreItem(basePath, "journalEntries", entryId)

export const fetchPaymentTerms: typeof firebaseProvider.fetchPaymentTerms = async (basePath: string) =>
  listFinanceStore(basePath, "paymentTerms")

export const createPaymentTerm: typeof firebaseProvider.createPaymentTerm = async (basePath: string, paymentTerm: any) =>
  createFinanceStoreItem(basePath, "paymentTerms", paymentTerm)

export const fetchBankReconciliations: typeof firebaseProvider.fetchBankReconciliations = async (basePath: string) =>
  listFinanceStore(basePath, "bankReconciliations")

export const createBankReconciliation: typeof firebaseProvider.createBankReconciliation = async (
  basePath: string,
  reconciliation: any,
) => createFinanceStoreItem(basePath, "bankReconciliations", reconciliation)

export const updateBankReconciliation: typeof firebaseProvider.updateBankReconciliation = async (
  basePath: string,
  reconciliationId: string,
  updates: any,
) => updateFinanceStoreItem(basePath, "bankReconciliations", reconciliationId, updates)
