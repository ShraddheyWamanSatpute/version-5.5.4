// Legacy module retained for compatibility.
// Messenger operations are now handled via the data layer (Supabase provider).
export * from "../data/Messenger"

import {
  getUserChats,
  fetchContacts,
  getCategories,
  getCompanyUsers,
  getChatSettings,
  updateChat,
  markMessageAsRead,
  addReactionToMessage,
  removeReactionFromMessage,
  updateUserStatus,
  updateCategory,
  saveDraftMessage,
  getDraftMessage,
  getMessages,
  subscribeToMessages,
} from "../data/Messenger"

// Back-compat aliases expected by `MessengerContext`
export const fetchUserChats = getUserChats
export const fetchUserContacts = fetchContacts
export const fetchCategories = getCategories
export const fetchCompanyUsers = getCompanyUsers
export const fetchChatSettings = getChatSettings
export const updateChatDetails = updateChat

export const markAsRead = markMessageAsRead
export const addReaction = addReactionToMessage
export const removeReaction = removeReactionFromMessage
export const setUserStatus = updateUserStatus
export const updateCategoryDetails = updateCategory
export const saveDraft = saveDraftMessage
export const getDraft = getDraftMessage
export const fetchMessages = getMessages
export const listenToMessages = subscribeToMessages

// Not implemented yet (previously RTDB fanout semantics)
export const listenToChatList = (onChange?: () => void) => {
  // Supabase implementation: we currently do not maintain a dedicated realtime channel
  // for a per-user chat index. Return a safe unsubscribe and trigger an initial refresh.
  try {
    if (typeof onChange === "function") Promise.resolve().then(onChange)
  } catch {
    // ignore
  }
  return () => {}
}
export const fetchContactInvitations = async () => []
export const sendContactInvitation = async () => ""
export const acceptContactInvitation = async () => {}
export const declineContactInvitation = async () => {}
export const removeContact = async () => {}

