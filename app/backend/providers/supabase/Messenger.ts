import type * as firebaseProvider from "../../providerContracts/Messenger"
import type {
  Chat,
  ChatCategory,
  ChatNotification,
  ChatSettings,
  Contact,
  DraftMessage,
  Message,
} from "../../interfaces/Messenger"
import { authedDataFetch, createPollingSubscription } from "./http"
import { getCompanyUsersFromDb } from "./Company"
import {
  ADMIN_DEMO_COMPANY_ID,
  isAdminDemoBasePath,
  isAdminDemoCompanyId,
} from "./adminDemoCompanyMeta"
// IMPORTANT:
// Do not re-export the legacy RTDB module from Supabase providers.
// It can introduce circular imports via the generated data layer.

const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue
    search.set(key, String(value))
  }
  const suffix = search.toString()
  return suffix ? `?${suffix}` : ""
}

const parseBasePathScope = (basePath: string) => {
  const parts = basePath.split("/").filter(Boolean)
  let companyId = ""
  let siteId = ""
  let subsiteId = ""
  for (let i = 0; i < parts.length - 1; i++) {
    if (parts[i] === "companies") companyId = parts[i + 1] || ""
    if (parts[i] === "sites") siteId = parts[i + 1] || ""
    if (parts[i] === "subsites") subsiteId = parts[i + 1] || ""
  }
  return { companyId, siteId, subsiteId }
}

const fetchRows = async <T>(path: string): Promise<T[]> => {
  const result = await authedDataFetch(path, { method: "GET" })
  return (result?.rows || []) as T[]
}

const fetchRow = async <T>(path: string): Promise<T | null> => {
  const result = await authedDataFetch(path, { method: "GET" })
  return (result?.row || null) as T | null
}

export const createChat: typeof firebaseProvider.createChat = async (basePath: string, chat) => {
  // Legacy API uses "chat", but our table/resource is `conversations`.
  const result = await authedDataFetch(`/messenger/conversations`, {
    method: "POST",
    body: JSON.stringify({ basePath, data: chat }),
  })
  const row = (result?.row || null) as Chat | null
  const id = String(result?.id || row?.id || "").trim()
  if (!id) throw new Error("Messenger createChat: missing id in response")
  if (row) return { ...chat, ...row, id } as Chat
  return { ...chat, id } as Chat
}

export const getChat: typeof firebaseProvider.getChat = async (basePath: string, chatId: string) =>
  fetchRow<Chat>(`/messenger/conversations/${encodeURIComponent(chatId)}${query({ basePath })}`)

// Load chats for the current scope; merge company-scoped direct chats so both parties see DMs.
export const getUserChats: typeof firebaseProvider.getUserChats = async (basePath: string, userId: string) => {
  const rows = await fetchRows<Chat>(`/messenger/conversations${query({ basePath })}`)
  const scope = parseBasePathScope(basePath)
  const companyRoot = scope.companyId ? `companies/${scope.companyId}` : ""

  if (!companyRoot || companyRoot === basePath || !userId) return rows

  try {
    const companyRows = await fetchRows<Chat>(
      `/messenger/conversations${query({ basePath: companyRoot })}`,
    )
    const directForUser = companyRows.filter(
      (chat) =>
        chat?.type === "direct" &&
        Array.isArray(chat.participants) &&
        chat.participants.includes(userId),
    )
    const byId = new Map<string, Chat>()
    for (const chat of [...rows, ...directForUser]) {
      if (chat?.id) byId.set(chat.id, chat)
    }
    return Array.from(byId.values())
  } catch {
    return rows
  }
}

export const getCompanyChats: typeof firebaseProvider.getCompanyChats = async (basePath: string) =>
  fetchRows<Chat>(`/messenger/conversations${query({ basePath })}`)

export const getSiteChats: typeof firebaseProvider.getSiteChats = async (basePath: string, siteId: string) =>
  fetchRows<Chat>(`/messenger/conversations${query({ basePath, siteId })}`)

export const getDepartmentChats: typeof firebaseProvider.getDepartmentChats = async (
  basePath: string,
  departmentId: string,
) => fetchRows<Chat>(`/messenger/conversations${query({ basePath, departmentId })}`)

export const getRoleChats: typeof firebaseProvider.getRoleChats = async (basePath: string, roleId: string) =>
  fetchRows<Chat>(`/messenger/conversations${query({ basePath, roleId })}`)

export const updateChat: typeof firebaseProvider.updateChat = async (
  basePath: string,
  chatId: string,
  updates,
) => {
  await authedDataFetch(`/messenger/conversations/${encodeURIComponent(chatId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates }),
  })
}

export const deleteChat: typeof firebaseProvider.deleteChat = async (basePath: string, chatId: string) => {
  await authedDataFetch(`/messenger/conversations/${encodeURIComponent(chatId)}${query({ basePath })}`, {
    method: "DELETE",
  })
}

export const sendMessage: typeof firebaseProvider.sendMessage = async (basePath: string, message) => {
  const result = await authedDataFetch(`/messenger/messages`, {
    method: "POST",
    body: JSON.stringify({ basePath, data: message }),
  })
  return (result?.row || { ...message, id: result?.id }) as Message
}

export const getMessages: typeof firebaseProvider.getMessages = async (
  basePath: string,
  chatId: string,
  limit = 50,
) => fetchRows<Message>(`/messenger/messages${query({ basePath, chatId, limit })}`)

export const subscribeToMessages: typeof firebaseProvider.subscribeToMessages = (
  basePath: string,
  chatId: string,
  callback,
) =>
  createPollingSubscription(
    () => getMessages(basePath, chatId, 200),
    callback,
    undefined,
    5000,
  )

export const markMessageAsRead: typeof firebaseProvider.markMessageAsRead = async (
  basePath: string,
  chatId: string,
  messageId: string,
  userId: string,
) => {
  const existing = await fetchRow<Message>(`/messenger/messages/${encodeURIComponent(messageId)}${query({ basePath })}`)
  const readBy = Array.isArray((existing as any)?.readBy) ? (existing as any).readBy : []
  const nextReadBy = readBy.includes(userId) ? readBy : [...readBy, userId]
  await authedDataFetch(`/messenger/messages/${encodeURIComponent(messageId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates: { readBy: nextReadBy, chatId } }),
  })
}

export const addReactionToMessage: typeof firebaseProvider.addReactionToMessage = async (
  basePath: string,
  chatId: string,
  messageId: string,
  emoji: string,
  userId: string,
) => {
  const existing = await fetchRow<Message>(`/messenger/messages/${encodeURIComponent(messageId)}${query({ basePath })}`)
  const reactions = (existing as any)?.reactions && typeof (existing as any).reactions === "object" ? (existing as any).reactions : {}
  const current = Array.isArray(reactions[emoji]) ? reactions[emoji] : []
  const next = current.includes(userId) ? current : [...current, userId]
  await authedDataFetch(`/messenger/messages/${encodeURIComponent(messageId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates: { reactions: { ...reactions, [emoji]: next }, chatId } }),
  })
}

export const removeReactionFromMessage: typeof firebaseProvider.removeReactionFromMessage = async (
  basePath: string,
  chatId: string,
  messageId: string,
  emoji: string,
  userId: string,
) => {
  const existing = await fetchRow<Message>(`/messenger/messages/${encodeURIComponent(messageId)}${query({ basePath })}`)
  const reactions = (existing as any)?.reactions && typeof (existing as any).reactions === "object" ? (existing as any).reactions : {}
  const current = Array.isArray(reactions[emoji]) ? reactions[emoji] : []
  const next = current.filter((id: string) => id !== userId)
  await authedDataFetch(`/messenger/messages/${encodeURIComponent(messageId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates: { reactions: { ...reactions, [emoji]: next }, chatId } }),
  })
}

export const editMessage: typeof firebaseProvider.editMessage = async (
  basePath: string,
  chatId: string,
  messageId: string,
  newText: string,
  userId: string,
) => {
  await authedDataFetch(`/messenger/messages/${encodeURIComponent(messageId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates: { text: newText, isEdited: true, chatId, uid: userId } }),
  })
}

export const deleteMessage: typeof firebaseProvider.deleteMessage = async (
  basePath: string,
  chatId: string,
  messageId: string,
  userId: string,
) => {
  await authedDataFetch(`/messenger/messages/${encodeURIComponent(messageId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates: { isDeleted: true, chatId, uid: userId } }),
  })
}

export const pinMessage: typeof firebaseProvider.pinMessage = async (
  basePath: string,
  chatId: string,
  messageId: string,
) => {
  await authedDataFetch(`/messenger/messages/${encodeURIComponent(messageId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates: { isPinned: true, chatId } }),
  })
}

export const unpinMessage: typeof firebaseProvider.unpinMessage = async (
  basePath: string,
  chatId: string,
  messageId: string,
) => {
  await authedDataFetch(`/messenger/messages/${encodeURIComponent(messageId)}`, {
    method: "PATCH",
    body: JSON.stringify({ basePath, updates: { isPinned: false, chatId } }),
  })
}

export const searchMessages: typeof firebaseProvider.searchMessages = async (
  basePath: string,
  searchQuery: string,
  userId: string,
  chatId?: string,
) => {
  void userId
  const recent = chatId
    ? await getMessages(basePath, chatId, 200)
    : await fetchRows<Message>(`/messenger/messages${query({ basePath, limit: 200 })}`)
  const q = String(searchQuery || "").toLowerCase()
  if (!q) return []
  return recent.filter((m: any) => String(m?.text || "").toLowerCase().includes(q)).slice(0, 100)
}

export const createCategory: typeof firebaseProvider.createCategory = async (category) => {
  void category
  return ""
}

export const getCategories: typeof firebaseProvider.getCategories = async (companyId: string) => {
  // Surface the seeded admin-demo messenger categories so the categories
  // panel and category filters are not empty inside the demo tenant.
  if (isAdminDemoCompanyId(companyId)) {
    const result: any = await authedDataFetch(
      `/messenger/categories${query({ basePath: `companies/${ADMIN_DEMO_COMPANY_ID}` })}`,
      { method: "GET" },
    ).catch(() => null)
    const rows = Array.isArray(result?.rows) ? result.rows : []
    return rows.map((row: any) => ({
      id: String(row?.id || ""),
      name: String(row?.name || ""),
      companyId,
      description: row?.description || "",
      color: row?.color || "#3b82f6",
      icon: row?.icon || "chat",
      order: Number(row?.order || 0),
      isDefault: Boolean(row?.isDefault),
      createdAt: row?.createdAt || row?.created_at || new Date().toISOString(),
      updatedAt: row?.updatedAt || row?.updated_at || new Date().toISOString(),
    })) as ChatCategory[]
  }
  void companyId
  return []
}

export const updateCategory: typeof firebaseProvider.updateCategory = async (
  categoryId: string,
  companyId: string,
  updates,
) => {
  void categoryId
  void companyId
  void updates
}

export const deleteCategory: typeof firebaseProvider.deleteCategory = async (
  categoryId: string,
  companyId: string,
) => {
  void categoryId
  void companyId
}

export const updateUserStatus: typeof firebaseProvider.updateUserStatus = async (
  basePath: string,
  userId: string,
  status,
) => {
  void basePath
  void userId
  void status
}

export const getUserStatus: typeof firebaseProvider.getUserStatus = async (basePath: string, userId: string) => {
  void basePath
  void userId
  return null
}

export const getUserDetails: typeof firebaseProvider.getUserDetails = async (basePath: string, userId: string) => {
  void basePath
  void userId
  return null
}

export const getCompanyUsers: typeof firebaseProvider.getCompanyUsers = async (companyId: string) => {
  const rows = await getCompanyUsersFromDb(companyId)
  return rows.map((row: Record<string, unknown>) => {
    const uid = String(row.uid || row.userId || row.user_id || "").trim()
    return {
      uid,
      firstName: String(row.firstName || row.first_name || "").trim(),
      lastName: String(row.lastName || row.last_name || "").trim(),
      email: String(row.email || "").trim(),
      avatar: row.avatar ? String(row.avatar) : undefined,
      companyIds: companyId ? [companyId] : [],
      isActive: row.isActive !== false && row.is_active !== false,
      assignedSites: Array.isArray(row.assigned_sites)
        ? row.assigned_sites
        : Array.isArray(row.assignedSites)
          ? row.assignedSites
          : [],
      assignedSubsites: Array.isArray(row.assigned_subsites)
        ? row.assigned_subsites
        : Array.isArray(row.assignedSubsites)
          ? row.assignedSubsites
          : [],
    }
  })
}

export const getChatSettings: typeof firebaseProvider.getChatSettings = async (userId: string, chatId: string) =>
  (void userId, void chatId, null)

export const updateChatSettings: typeof firebaseProvider.updateChatSettings = async (
  userId: string,
  chatId: string,
  settings,
) => {
  void userId
  void chatId
  void settings
}

export const saveDraftMessage: typeof firebaseProvider.saveDraftMessage = async (
  userId: string,
  chatId: string,
  text: string,
  attachments,
) => {
  void userId
  void chatId
  void text
  void attachments
}

export const getDraftMessage: typeof firebaseProvider.getDraftMessage = async (userId: string, chatId: string) =>
  (void userId, void chatId, null)

export const deleteDraftMessage: typeof firebaseProvider.deleteDraftMessage = async (userId: string, chatId: string) => {
  void userId
  void chatId
}

export const getUserNotifications: typeof firebaseProvider.getUserNotifications = async (userId: string) =>
  (void userId, [])

export const markNotificationAsRead: typeof firebaseProvider.markNotificationAsRead = async (
  userId: string,
  notificationId: string,
) => {
  void userId
  void notificationId
}

export const markAllNotificationsAsRead: typeof firebaseProvider.markAllNotificationsAsRead = async (userId: string) => {
  void userId
}

export const subscribeToNotifications: typeof firebaseProvider.subscribeToNotifications = (userId: string, callback) =>
  createPollingSubscription(
    () => getUserNotifications(userId),
    callback,
    undefined,
    10000,
  )

export const fetchContacts: typeof firebaseProvider.fetchContacts = async (basePath: string) => {
  // Mirror the demo employees as messenger contacts so the contact list panel
  // is populated for the admin-demo tenant (the underlying contacts table is
  // not seeded with real rows, only employees).
  if (isAdminDemoBasePath(basePath)) {
    const result: any = await authedDataFetch(
      `/messenger/contacts${query({ basePath: `companies/${ADMIN_DEMO_COMPANY_ID}` })}`,
      { method: "GET" },
    ).catch(() => null)
    const rows = Array.isArray(result?.rows) ? result.rows : []
    return rows.map((row: any) => ({
      id: String(row?.id || ""),
      userId: String(row?.user_id || row?.userId || "admin-support"),
      contactUserId: String(row?.contact_user_id || row?.contactUserId || row?.id || ""),
      type: "work" as const,
      status: "accepted" as const,
      nickname: row?.nickname || row?.name || "",
      notes: row?.notes || "",
      isFavorite: Boolean(row?.isFavorite),
      createdAt: row?.createdAt || row?.created_at || new Date().toISOString(),
      updatedAt: row?.updatedAt || row?.updated_at || new Date().toISOString(),
    })) as Contact[]
  }
  void basePath
  return []
}

export const addContact: typeof firebaseProvider.addContact = async (basePath: string, contact) => {
  void basePath
  return { ...(contact as any), id: String((contact as any)?.id || "") } as Contact
}

export const updateContact: typeof firebaseProvider.updateContact = async (
  basePath: string,
  contactId: string,
  updates,
) => {
  void basePath
  void contactId
  void updates
}

export const deleteContact: typeof firebaseProvider.deleteContact = async (basePath: string, contactId: string) => {
  void basePath
  void contactId
}

export const subscribeToChats: typeof firebaseProvider.subscribeToChats = (basePath: string, userId: string, callback) =>
  createPollingSubscription(
    () => getUserChats(basePath, userId),
    callback,
    undefined,
    10000,
  )

export const subscribeToUserStatus: typeof firebaseProvider.subscribeToUserStatus = (
  basePath: string,
  userId: string,
  callback,
) =>
  createPollingSubscription(
    () => getUserStatus(basePath, userId),
    callback,
    undefined,
    10000,
  )
