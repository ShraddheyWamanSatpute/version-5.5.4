"use client"

import React, { useEffect, useState } from "react"
import {
  Box,
  IconButton,
  Typography,
  Button,
} from "@mui/material"
import { alpha } from "@mui/material/styles"
import {
  ArrowBack as ArrowBackIcon,
  Chat as ChatIcon,
  InfoOutlined as InfoIcon,
} from "@mui/icons-material"
import { themeConfig } from "../../../app/theme/AppTheme"
import { useMessenger } from "../../../app/backend/context/MessengerContext"
import { useCompany } from "../../../app/backend/context/CompanyContext"
import ChatSidebar from "../../../app/frontend/components/messenger/ChatSidebar"
import ChatArea from "../../../app/frontend/components/messenger/ChatArea"
import NewChatDialog from "../../../app/frontend/components/messenger/NewChatDialog"
import ContactsManager from "../../../app/frontend/components/messenger/ContactsManager"
import EmptyStateCard from "../../../app/frontend/components/reusable/EmptyStateCard"

const chromeBg = themeConfig.brandColors.navy
const chromeFg = themeConfig.brandColors.offWhite

/**
 * WhatsApp-style mobile messenger:
 * - Full-screen chat list when no conversation is selected
 * - Full-screen conversation with back to list
 */
const MobileMessenger: React.FC = () => {
  const { state: messengerState, setActiveChat, refreshChats, createChat } = useMessenger()
  const { state: companyState, hasPermission } = useCompany()
  const [showNewChatDialog, setShowNewChatDialog] = useState(false)
  const [showContactsManager, setShowContactsManager] = useState(false)
  const [showChatInfo, setShowChatInfo] = useState(false)

  const activeChat = messengerState.activeChat

  useEffect(() => {
    setShowChatInfo(false)
  }, [activeChat?.id])
  const canView = hasPermission("messenger", "chat", "view")
  const canCreate = hasPermission("messenger", "chat", "edit")
  const canContacts = hasPermission("messenger", "contacts", "view")

  if (!companyState?.companyID) {
    return (
      <Box sx={{ p: 3, textAlign: "center" }}>
        <Typography variant="body1" color="text.secondary">
          Select a company to use messenger.
        </Typography>
      </Box>
    )
  }

  if (!canView) {
    return (
      <Box sx={{ p: 3, textAlign: "center" }}>
        <Typography variant="h6" gutterBottom>
          Access restricted
        </Typography>
        <Typography variant="body2" color="text.secondary">
          You don&apos;t have permission to use messenger.
        </Typography>
      </Box>
    )
  }

  const handleChatSelect = (chatId: string) => {
    setActiveChat(chatId)
  }

  const handleBackToList = () => {
    setActiveChat(null)
  }

  const handleChatCreated = async (chatId: string) => {
    await refreshChats(true)
    setActiveChat(chatId)
    setShowNewChatDialog(false)
  }

  const handleStartChatFromContacts = async (userId: string) => {
    const contactUser = messengerState.users?.find((user) => user.uid === userId)
    const contactName = contactUser
      ? `${contactUser.firstName || ""} ${contactUser.lastName || ""}`.trim() || contactUser.email
      : "Direct Chat"

    const chatId = await createChat(contactName, [userId], "direct", {
      isPrivate: true,
      isArchived: false,
    })
    if (!chatId) return
    await refreshChats(true)
    setActiveChat(chatId)
    setShowContactsManager(false)
  }

  const chatTopBar = activeChat ? (
    <Box
      sx={{
        px: 0.5,
        py: 0.75,
        pt: `calc(8px + env(safe-area-inset-top, 0px))`,
        display: "flex",
        alignItems: "center",
        gap: 0.25,
        bgcolor: chromeBg,
        color: chromeFg,
        flexShrink: 0,
        borderBottom: `1px solid ${alpha(chromeFg, 0.12)}`,
        minHeight: 52,
        width: "100%",
      }}
    >
      <IconButton
        size="medium"
        onClick={(e) => {
          e.stopPropagation()
          handleBackToList()
        }}
        sx={{ color: chromeFg }}
        aria-label="Back to chats"
      >
        <ArrowBackIcon />
      </IconButton>
      <Box
        role="button"
        tabIndex={0}
        onClick={() => setShowChatInfo(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            setShowChatInfo(true)
          }
        }}
        sx={{
          flex: 1,
          minWidth: 0,
          pr: 0.5,
          cursor: "pointer",
          "&:active": { opacity: 0.9 },
        }}
      >
        <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.25 }} noWrap>
          {activeChat.name || "Chat"}
        </Typography>
        <Typography
          variant="caption"
          sx={{ color: alpha(chromeFg, 0.75), display: "block", lineHeight: 1.2 }}
          noWrap
        >
          Tap for chat info
        </Typography>
      </Box>
      <IconButton
        size="medium"
        onClick={(e) => {
          e.stopPropagation()
          setShowChatInfo(true)
        }}
        sx={{ color: chromeFg, flexShrink: 0 }}
        aria-label="Chat info"
      >
        <InfoIcon />
      </IconButton>
    </Box>
  ) : null

  return (
    <Box
      sx={{
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        bgcolor: themeConfig.brandColors.offWhite,
        overflow: "hidden",
        pb: activeChat ? 0 : "calc(64px + env(safe-area-inset-bottom, 0px))",
      }}
    >
      {chatTopBar}

      <Box sx={{ flex: 1, minHeight: 0, overflow: "hidden", display: "flex", flexDirection: "column" }}>
        {activeChat ? (
          <ChatArea
            chat={activeChat}
            onBack={handleBackToList}
            showBackButton={false}
            hideHeader
            composerInsetBottom="calc(64px + env(safe-area-inset-bottom, 0px))"
            chatInfoOpen={showChatInfo}
            onChatInfoOpenChange={setShowChatInfo}
          />
        ) : messengerState.chats.length === 0 && !messengerState.isLoading ? (
          <Box
            sx={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              minHeight: 0,
              bgcolor: chromeBg,
            }}
          >
            <Box
              sx={{
                px: 1.5,
                pt: `calc(12px + env(safe-area-inset-top, 0px))`,
                pb: 1.25,
                color: chromeFg,
                flexShrink: 0,
              }}
            >
              <Typography variant="h6" sx={{ fontWeight: 700, fontSize: "1.125rem" }}>
                Messages
              </Typography>
            </Box>
            <Box
              sx={{
                flex: 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                p: 2,
                bgcolor: themeConfig.brandColors.offWhite,
                borderTopLeftRadius: 16,
                borderTopRightRadius: 16,
              }}
            >
              <EmptyStateCard
                icon={ChatIcon}
                title="No conversations yet"
                description="Start a new chat or open your contacts to message a colleague."
                action={
                  <Box
                    sx={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 1,
                      mt: 1,
                      width: "100%",
                      maxWidth: 280,
                    }}
                  >
                    {canCreate && (
                      <Button
                        variant="contained"
                        onClick={() => setShowNewChatDialog(true)}
                        sx={{
                          bgcolor: chromeBg,
                          color: chromeFg,
                          "&:hover": { bgcolor: themeConfig.colors.primary.light },
                        }}
                      >
                        New chat
                      </Button>
                    )}
                    {canContacts && (
                      <Button
                        variant="outlined"
                        onClick={() => setShowContactsManager(true)}
                        sx={{
                          borderColor: alpha(chromeBg, 0.35),
                          color: chromeBg,
                        }}
                      >
                        Contacts
                      </Button>
                    )}
                  </Box>
                }
              />
            </Box>
          </Box>
        ) : (
          <ChatSidebar
            embeddedMobile
            onChatSelect={handleChatSelect}
            onNewChat={canCreate ? () => setShowNewChatDialog(true) : () => {}}
            onShowContacts={canContacts ? () => setShowContactsManager(true) : () => {}}
            selectedChatId={undefined}
          />
        )}
      </Box>

      {canCreate && (
        <NewChatDialog
          open={showNewChatDialog}
          onClose={() => setShowNewChatDialog(false)}
          onChatCreated={handleChatCreated}
        />
      )}

      {canContacts && (
        <ContactsManager
          open={showContactsManager}
          onClose={() => setShowContactsManager(false)}
          onStartChat={handleStartChatFromContacts}
        />
      )}
    </Box>
  )
}

export default MobileMessenger
