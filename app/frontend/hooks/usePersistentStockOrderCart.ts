"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

export type StockOrderCartScope = {
  companyId: string
  siteId: string
  userId: string
}

function storageKeyFor(scope: StockOrderCartScope | null): string | null {
  if (!scope?.companyId) return null
  return `stock-order:cart:v1:${scope.companyId}:${scope.siteId}:${scope.userId}`
}

function readCart<T extends Record<string, unknown>>(key: string | null): Record<string, T> {
  if (!key || typeof window === "undefined") return {}
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    return parsed as Record<string, T>
  } catch {
    return {}
  }
}

function writeCart<T extends Record<string, unknown>>(key: string | null, cart: Record<string, T>) {
  if (!key || typeof window === "undefined") return
  try {
    if (Object.keys(cart).length === 0) {
      window.localStorage.removeItem(key)
    } else {
      window.localStorage.setItem(key, JSON.stringify(cart))
    }
  } catch {
    // Ignore quota / private-mode errors.
  }
}

export default function usePersistentStockOrderCart<T extends Record<string, unknown>>(
  scope: StockOrderCartScope | null,
) {
  const key = useMemo(() => storageKeyFor(scope), [scope?.companyId, scope?.siteId, scope?.userId])

  const [cart, setCartState] = useState<Record<string, T>>({})
  const loadedKeyRef = useRef<string | null>(null)

  useEffect(() => {
    if (!key) {
      setCartState({})
      loadedKeyRef.current = null
      return
    }
    setCartState(readCart<T>(key))
    loadedKeyRef.current = key
  }, [key])

  const setCart = useCallback(
    (updater: React.SetStateAction<Record<string, T>>) => {
      setCartState((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater
        if (key && loadedKeyRef.current === key) {
          writeCart(key, next)
        }
        return next
      })
    },
    [key],
  )

  const clearCart = useCallback(() => {
    setCartState({})
    if (key) writeCart(key, {})
    loadedKeyRef.current = key
  }, [key])

  return { cart, setCart, clearCart }
}
