/**
 * Mobile Providers
 *
 * ESS needs HR plus messenger/notifications (same backends as main app).
 */

"use client"

import React from "react"
import { HRProvider } from "../app/backend/context/HRContext"
import { NotificationsProvider } from "../app/backend/context/NotificationsContext"
import { MessengerProvider } from "../app/backend/context/MessengerContext"

interface MobileProvidersProps {
  children: React.ReactNode
}

const MobileProviders: React.FC<MobileProvidersProps> = ({ children }) => {
  return (
    <HRProvider>
      <NotificationsProvider>
        <MessengerProvider>{children}</MessengerProvider>
      </NotificationsProvider>
    </HRProvider>
  )
}

export default MobileProviders
