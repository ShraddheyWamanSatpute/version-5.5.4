"use client"

import React, { useCallback, useEffect, useMemo, useState } from "react"
import { alpha } from "@mui/material/styles"
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  Grid,
  IconButton,
  LinearProgress,
  Paper,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  Tabs,
  Tooltip,
  Typography,
} from "@mui/material"
import {
  Article as ContentIcon,
  AttachMoney as MoneyIcon,
  Assignment as TaskIcon,
  Business as BusinessIcon,
  Campaign as CampaignIcon,
  CloudQueue as CloudIcon,
  Dashboard as DashboardIcon,
  Folder as ProjectIcon,
  Groups as GroupsIcon,
  Mail as MailIcon,
  NoteAlt as NoteIcon,
  OpenInNew as OpenInNewIcon,
  People as PeopleIcon,
  QrCode2 as QrIcon,
  Refresh as RefreshIcon,
  Storage as StorageIcon,
  TableChart as TableChartIcon,
  VpnKey as AuthIcon,
} from "@mui/icons-material"
import { useNavigate } from "react-router-dom"
import DataHeader from "../../../app/frontend/components/reusable/DataHeader"
import EmptyStateCard from "../../../app/frontend/components/reusable/EmptyStateCard"
import { themeConfig } from "../../../app/backend/context/AppTheme"
import { APP_KEYS } from "../../backend/config/keys"
import { auth, db, onValue, ref } from "../../backend/services/Firebase"
import { useAdmin } from "../../backend/context/AdminContext"
import { AdminPageShell } from "../shared/AdminPageShell"

type ActivityRow = {
  id: string
  type: string
  label: string
  status?: string
  updatedAt: number
  href?: string
}

type DateType = "day" | "week" | "month" | "year" | "all" | "custom"

type ServerUsage = {
  ok?: boolean
  generatedAt?: number
  database?: { size?: { bytes?: number; pretty?: string; error?: string } }
  tables?: {
    sizes?: Array<{ schema_name: string; table_name: string; total_bytes: number; total_pretty: string; row_estimate: number }> | { error?: string }
    counts?: Array<{ table: string; rows: number | null; error?: string }>
  }
  auth?: {
    source?: string
    total?: number
    confirmed?: number
    last_24h?: number
    last_7d?: number
    last_30d?: number
    created_7d?: number
    created_30d?: number
    error?: string
  }
  adminKv?: { breakdown?: Array<{ prefix: string; rows: number; total_bytes: number }> | { error?: string } }
  storage?: {
    buckets?: Array<{ name: string; objects: number; total_bytes: number }>
    total_objects?: number
    total_bytes?: number
    error?: string
  }
}

const formatBytes = (bytes: number | null | undefined): string => {
  const n = Number(bytes || 0)
  if (!Number.isFinite(n) || n <= 0) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB"]
  let i = 0
  let v = n
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(v < 10 && i > 0 ? 2 : v < 100 ? 1 : 0)} ${units[i]}`
}

const formatNumber = (n: number | null | undefined): string => {
  const v = Number(n || 0)
  if (!Number.isFinite(v)) return "—"
  return v.toLocaleString()
}

const formatCurrency = (n: number): string => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const toMs = (value: any): number => {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string") {
    const t = Date.parse(value)
    return Number.isFinite(t) ? t : 0
  }
  return 0
}

const objToArray = (val: any): Array<{ id: string; raw: any }> => {
  const obj = val && typeof val === "object" ? val : {}
  return Object.entries(obj).map(([id, raw]) => ({ id, raw }))
}

const countKeys = (val: any) => {
  if (!val || typeof val !== "object") return 0
  return Object.keys(val).length
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0)
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999)
const startOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0)
const endOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999)
const startOfYear = (d: Date) => new Date(d.getFullYear(), 0, 1, 0, 0, 0, 0)
const endOfYear = (d: Date) => new Date(d.getFullYear(), 11, 31, 23, 59, 59, 999)
const startOfWeekMonday = (d: Date) => {
  const day = d.getDay() // 0=Sun..6=Sat
  const diff = (day + 6) % 7 // 0 if Monday, 6 if Sunday
  const out = new Date(d)
  out.setDate(d.getDate() - diff)
  return startOfDay(out)
}
const endOfWeekMonday = (d: Date) => {
  const s = startOfWeekMonday(d)
  const out = new Date(s)
  out.setDate(s.getDate() + 6)
  return endOfDay(out)
}

const StatTile = ({
  label,
  value,
  icon,
}: {
  label: string
  value: string
  icon: React.ReactNode
}) => {
  return (
    <Paper
      sx={{
        p: 2,
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 2,
        height: "100%",
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
        <Box
          sx={{
            width: 40,
            height: 40,
            borderRadius: 2,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            bgcolor: alpha(themeConfig.brandColors.navy, 0.08),
            color: themeConfig.brandColors.navy,
          }}
        >
          {icon}
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h6" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
            {value}
          </Typography>
          <Typography variant="body2" color="text.secondary" noWrap>
            {label}
          </Typography>
        </Box>
      </Box>
    </Paper>
  )
}

export default function AnalyticsPage() {
  const navigate = useNavigate()
  const { state } = useAdmin()
  const uid = state.user?.uid || ""

  const edgeBase = useMemo(() => {
    if (APP_KEYS.dataProvider !== "supabase") return ""
    const root = String(APP_KEYS.supabase?.url || "").trim().replace(/\/+$/, "")
    return root ? `${root}/functions/v1` : ""
  }, [])

  const isSupabaseMode = APP_KEYS.dataProvider === "supabase" && Boolean(edgeBase)

  const edgeAuthHeaders = useMemo(() => {
    return async () => {
      const token =
        (await auth.currentUser?.getIdToken().catch(() => null)) ||
        (await new Promise<string | null>((resolve) => {
          const timeout = window.setTimeout(() => {
            unsubscribe()
            resolve(null)
          }, 8000)
          const unsubscribe = auth.onAuthStateChanged(async (user) => {
            window.clearTimeout(timeout)
            unsubscribe()
            if (!user) return resolve(null)
            resolve((await user.getIdToken().catch(() => null)) || null)
          })
        }))
      if (!token) throw new Error("Not authenticated")
      return {
        apikey: String(APP_KEYS.supabase?.anonKey || ""),
        Authorization: `Bearer ${String(APP_KEYS.supabase?.anonKey || "")}`,
        "x-firebase-authorization": `Bearer ${token}`,
      } as Record<string, string>
    }
  }, [])

  // Header controls (date + filters)
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date())
  const [dateType, setDateType] = useState<DateType>("month")
  const [customStartDate, setCustomStartDate] = useState<Date>(() => startOfMonth(new Date()))
  const [customEndDate, setCustomEndDate] = useState<Date>(() => endOfMonth(new Date()))
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [typeFilter, setTypeFilter] = useState<string[]>([])
  const [statusFilter, setStatusFilter] = useState<string[]>([])

  const [crmCompanies, setCrmCompanies] = useState<Record<string, any>>({})
  const [companies, setCompanies] = useState<Record<string, any>>({})
  const [clients, setClients] = useState<Record<string, any>>({})
  const [contacts, setContacts] = useState<Record<string, any>>({})
  const [tasks, setTasks] = useState<Record<string, any>>({})
  const [projects, setProjects] = useState<Record<string, any>>({})
  const [notes, setNotes] = useState<Record<string, any>>({})
  const [leads, setLeads] = useState<Record<string, any>>({})
  const [marketingEvents, setMarketingEvents] = useState<Record<string, any>>({})
  const [contentPosts, setContentPosts] = useState<Record<string, any>>({})
  const [staff, setStaff] = useState<Record<string, any>>({})
  const [staffInvites, setStaffInvites] = useState<Record<string, any>>({})
  const [emailMessages, setEmailMessages] = useState<Record<string, any>>({})
  const [emailOutbox, setEmailOutbox] = useState<Record<string, any>>({})

  const [activityPage, setActivityPage] = useState(0)
  const [activityRowsPerPage, setActivityRowsPerPage] = useState(10)

  const [tab, setTab] = useState<"overview" | "records" | "server" | "costs" | "activity">("overview")

  // Server / infrastructure usage (loaded on demand from analytics-usage edge fn)
  const [usage, setUsage] = useState<ServerUsage | null>(null)
  const [usageLoading, setUsageLoading] = useState(false)
  const [usageError, setUsageError] = useState<string | null>(null)
  const [usageLoadedAt, setUsageLoadedAt] = useState<number | null>(null)

  const fetchUsage = useCallback(async () => {
    if (!isSupabaseMode) {
      setUsageError("Server analytics require Supabase mode.")
      return
    }
    setUsageLoading(true)
    setUsageError(null)
    try {
      const headers = await edgeAuthHeaders()
      const resp = await fetch(`${edgeBase}/analytics-usage`, { method: "GET", headers })
      const data = await resp.json().catch(() => ({}))
      if (!resp.ok || data?.ok === false) {
        throw new Error(String(data?.error || `Request failed (${resp.status})`))
      }
      setUsage(data as ServerUsage)
      setUsageLoadedAt(Date.now())
    } catch (e: any) {
      setUsageError(String(e?.message || e || "Failed to load server usage"))
    } finally {
      setUsageLoading(false)
    }
  }, [edgeAuthHeaders, edgeBase, isSupabaseMode])

  // Auto-load server usage the first time the user opens the Server or Costs tab.
  useEffect(() => {
    if ((tab === "server" || tab === "costs") && !usage && !usageLoading && !usageError) {
      void fetchUsage()
    }
  }, [tab, usage, usageLoading, usageError, fetchUsage])

  useEffect(() => {
    if (APP_KEYS.dataProvider === "supabase" && isSupabaseMode) {
      let cancelled = false
      ;(async () => {
        const headers = { ...(await edgeAuthHeaders()), "Content-Type": "application/json" }
        const { listUnderPrefix } = await import("../shared/adminCollection")
        const kvList = async (prefix: string) => {
          const items = await listUnderPrefix(prefix.replace(/\/items$/, ""))
          const out: Record<string, any> = {}
          for (const { id, value } of items) out[id] = value || {}
          return out
        }

        const [companiesResp, clients, contacts, tasks, projects, notes, leads, marketingEvents, contentPosts, staff, staffInvites] =
          await Promise.all([
            fetch(`${edgeBase}/ops-router/data/company/companies`, { method: "GET", headers }),
            kvList("admin/crm/clients"),
            kvList("admin/crm/contacts"),
            kvList("admin/tasks"),
            kvList("admin/projects"),
            kvList("admin/notes"),
            kvList("admin/leads"),
            kvList("admin/marketing"),
            kvList("admin/content/posts"),
            kvList("admin/staff"),
            kvList("admin/staffInvites"),
          ])

        const companiesData = await companiesResp.json().catch(() => ({}))
        const rowsIn = Array.isArray(companiesData?.rows) ? companiesData.rows : []
        const companyMap: Record<string, any> = {}
        for (const r of rowsIn) {
          const id = String(r?.id || "")
          if (!id) continue
          companyMap[id] = r?.payload && typeof r.payload === "object" ? r.payload : {}
        }

        if (cancelled) return
        setCrmCompanies({})
        setCompanies(companyMap)
        setClients(clients)
        setContacts(contacts)
        setTasks(tasks)
        setProjects(projects)
        setNotes(notes)
        setLeads(leads)
        setMarketingEvents(marketingEvents)
        setContentPosts(contentPosts)
        setStaff(staff)
        setStaffInvites(staffInvites)
      })().catch(() => null)

      if (uid) {
        ;(async () => {
          try {
            const headers = { ...(await edgeAuthHeaders()), "Content-Type": "application/json" }
            const [msgResp, outboxResp] = await Promise.all([
              fetch(`${edgeBase}/admin-email`, {
                method: "POST",
                headers,
                body: JSON.stringify({ data: { action: "listMessages" } }),
              }),
              fetch(`${edgeBase}/admin-email`, {
                method: "POST",
                headers,
                body: JSON.stringify({ data: { action: "listOutbox" } }),
              }),
            ])
            const [msgData, outData] = await Promise.all([msgResp.json().catch(() => ({})), outboxResp.json().catch(() => ({}))])
            const msgMap: Record<string, any> = {}
            for (const m of Array.isArray(msgData?.messages) ? msgData.messages : []) msgMap[String(m?.id || crypto.randomUUID())] = m
            const outMap: Record<string, any> = {}
            for (const it of Array.isArray(outData?.items) ? outData.items : []) outMap[String(it?.id || crypto.randomUUID())] = it
            if (!cancelled) {
              setEmailMessages(msgMap)
              setEmailOutbox(outMap)
            }
          } catch {
            if (!cancelled) {
              setEmailMessages({})
              setEmailOutbox({})
            }
          }
        })()
      } else {
        setEmailMessages({})
        setEmailOutbox({})
      }

      return () => {
        cancelled = true
      }
    }

    const unsubs: Array<() => void> = []

    unsubs.push(
      onValue(ref(db, "admin/crm/companies"), (snap) => setCrmCompanies(snap.val() || {})),
      onValue(ref(db, "companies"), (snap) => setCompanies(snap.val() || {})),
      onValue(ref(db, "admin/crm/clients"), (snap) => setClients(snap.val() || {})),
      onValue(ref(db, "admin/crm/contacts"), (snap) => setContacts(snap.val() || {})),
      onValue(ref(db, "admin/tasks"), (snap) => setTasks(snap.val() || {})),
      onValue(ref(db, "admin/projects"), (snap) => setProjects(snap.val() || {})),
      onValue(ref(db, "admin/notes"), (snap) => setNotes(snap.val() || {})),
      onValue(ref(db, "admin/leads"), (snap) => setLeads(snap.val() || {})),
      onValue(ref(db, "admin/marketing"), (snap) => setMarketingEvents(snap.val() || {})),
      onValue(ref(db, "admin/content/posts"), (snap) => setContentPosts(snap.val() || {})),
      onValue(ref(db, "admin/staff"), (snap) => setStaff(snap.val() || {})),
      onValue(ref(db, "admin/staffInvites"), (snap) => setStaffInvites(snap.val() || {})),
    )

    if (uid) {
      unsubs.push(
        onValue(ref(db, `admin/email/users/${uid}/messages`), (snap) => setEmailMessages(snap.val() || {})),
        onValue(ref(db, `admin/email/users/${uid}/outbox`), (snap) => setEmailOutbox(snap.val() || {})),
      )
    } else {
      setEmailMessages({})
      setEmailOutbox({})
    }

    return () => {
      unsubs.forEach((u) => {
        try {
          u()
        } catch {
          // ignore
        }
      })
    }
  }, [edgeAuthHeaders, edgeBase, isSupabaseMode, uid])

  const dateWindow = useMemo(() => {
    if (dateType === "all") return { startMs: 0, endMs: Number.POSITIVE_INFINITY }
    if (dateType === "custom") return { startMs: +startOfDay(customStartDate), endMs: +endOfDay(customEndDate) }
    if (dateType === "day") return { startMs: +startOfDay(currentDate), endMs: +endOfDay(currentDate) }
    if (dateType === "week") return { startMs: +startOfWeekMonday(currentDate), endMs: +endOfWeekMonday(currentDate) }
    if (dateType === "month") return { startMs: +startOfMonth(currentDate), endMs: +endOfMonth(currentDate) }
    if (dateType === "year") return { startMs: +startOfYear(currentDate), endMs: +endOfYear(currentDate) }
    return { startMs: 0, endMs: Number.POSITIVE_INFINITY }
  }, [currentDate, dateType, customStartDate, customEndDate])

  const inWindow = useMemo(() => {
    return (ts: number) => ts >= dateWindow.startMs && ts <= dateWindow.endMs
  }, [dateWindow.endMs, dateWindow.startMs])

  const mergedCompaniesCount = useMemo(() => {
    // Prefer CRM companies if present, but merge to avoid double counting.
    const merged: Record<string, any> = {}
    Object.entries(companies || {}).forEach(([id, v]) => (merged[id] = v))
    Object.entries(crmCompanies || {}).forEach(([id, v]) => (merged[id] = v))
    return Object.keys(merged).length
  }, [companies, crmCompanies])

  const mergedCompaniesUpdatedInRange = useMemo(() => {
    const merged: Record<string, any> = {}
    Object.entries(companies || {}).forEach(([id, v]) => (merged[id] = v))
    Object.entries(crmCompanies || {}).forEach(([id, v]) => (merged[id] = v))
    return objToArray(merged).filter(({ raw }) => {
      const updatedAt = Math.max(
        toMs(raw?.updatedAt),
        toMs(raw?.companyUpdated),
        toMs(raw?.timestamp),
        toMs(raw?.createdAt),
        0,
      )
      return updatedAt > 0 && inWindow(updatedAt)
    }).length
  }, [companies, crmCompanies, inWindow])

  const clientsUpdatedInRange = useMemo(() => {
    return objToArray(clients).filter(({ raw }) => {
      const updatedAt = Math.max(toMs(raw?.updatedAt), toMs(raw?.createdAt), toMs(raw?.timestamp), 0)
      return updatedAt > 0 && inWindow(updatedAt)
    }).length
  }, [clients, inWindow])

  const contactsUpdatedInRange = useMemo(() => {
    return objToArray(contacts).filter(({ raw }) => {
      const updatedAt = Math.max(toMs(raw?.updatedAt), toMs(raw?.createdAt), toMs(raw?.timestamp), 0)
      return updatedAt > 0 && inWindow(updatedAt)
    }).length
  }, [contacts, inWindow])

  const notesUpdatedInRange = useMemo(() => {
    return objToArray(notes).filter(({ raw }) => {
      const updatedAt = Math.max(toMs(raw?.updatedAt), toMs(raw?.timestamp), toMs(raw?.createdAt), 0)
      return updatedAt > 0 && inWindow(updatedAt)
    }).length
  }, [notes, inWindow])

  const leadsUpdatedInRange = useMemo(() => {
    return objToArray(leads).filter(({ raw }) => {
      const updatedAt = Math.max(toMs(raw?.updatedAt), toMs(raw?.timestamp), toMs(raw?.createdAt), 0)
      return updatedAt > 0 && inWindow(updatedAt)
    }).length
  }, [leads, inWindow])

  const tasksInRange = useMemo(() => {
    return objToArray(tasks).filter(({ raw }) => {
      const updatedAt = Math.max(toMs(raw?.updatedAt), toMs(raw?.createdAt), toMs(raw?.timestamp), 0)
      return updatedAt > 0 && inWindow(updatedAt)
    })
  }, [tasks, inWindow])

  const taskStatusCounts = useMemo(() => {
    const counts: Record<string, number> = { todo: 0, in_progress: 0, blocked: 0, done: 0 }
    objToArray(tasks).forEach(({ raw }) => {
      const s = String(raw?.status || "todo")
      counts[s] = (counts[s] || 0) + 1
    })
    return counts
  }, [tasks])

  const taskStatusCountsInRange = useMemo(() => {
    const counts: Record<string, number> = { todo: 0, in_progress: 0, blocked: 0, done: 0 }
    tasksInRange.forEach(({ raw }) => {
      const s = String(raw?.status || "todo")
      counts[s] = (counts[s] || 0) + 1
    })
    return counts
  }, [tasksInRange])

  const projectsInRange = useMemo(() => {
    return objToArray(projects).filter(({ raw }) => {
      const updatedAt = Math.max(toMs(raw?.updatedAt), toMs(raw?.createdAt), toMs(raw?.timestamp), 0)
      return updatedAt > 0 && inWindow(updatedAt)
    })
  }, [projects, inWindow])

  const projectStatusCounts = useMemo(() => {
    const counts: Record<string, number> = { active: 0, on_hold: 0, completed: 0 }
    objToArray(projects).forEach(({ raw }) => {
      const s = String(raw?.status || "active")
      counts[s] = (counts[s] || 0) + 1
    })
    return counts
  }, [projects])

  const projectStatusCountsInRange = useMemo(() => {
    const counts: Record<string, number> = { active: 0, on_hold: 0, completed: 0 }
    projectsInRange.forEach(({ raw }) => {
      const s = String(raw?.status || "active")
      counts[s] = (counts[s] || 0) + 1
    })
    return counts
  }, [projectsInRange])

  const emailCounts = useMemo(() => {
    const msgs = objToArray(emailMessages).map((x) => x.raw)
    const out = objToArray(emailOutbox).map((x) => x.raw)
    const inbox = msgs.length
    const queued = out.filter((m) => String(m?.status || "").toLowerCase() === "queued").length
    const failed = out.filter((m) => String(m?.status || "").toLowerCase() === "failed").length
    return { inbox, queued, failed }
  }, [emailMessages, emailOutbox])

  const inboxUpdatedInRange = useMemo(() => {
    const msgs = objToArray(emailMessages).map((x) => x.raw)
    return msgs.filter((m) => {
      const updatedAt = Math.max(toMs(m?.receivedAt), toMs(m?.updatedAt), toMs(m?.createdAt), 0)
      return updatedAt > 0 && inWindow(updatedAt)
    }).length
  }, [emailMessages, inWindow])

  const contentCounts = useMemo(() => {
    const posts = objToArray(contentPosts).map((x) => x.raw)
    const scheduled = posts.filter((p) => String(p?.status || "").toLowerCase() === "scheduled").length
    const published = posts.filter((p) => String(p?.status || "").toLowerCase() === "published").length
    return { scheduled, published }
  }, [contentPosts])

  const contentCountsInRange = useMemo(() => {
    const posts = objToArray(contentPosts).map((x) => x.raw).filter((p) => {
      const updatedAt = Math.max(toMs(p?.updatedAt), toMs(p?.timestamp), toMs(p?.createdAt), 0)
      return updatedAt > 0 && inWindow(updatedAt)
    })
    const scheduled = posts.filter((p) => String(p?.status || "").toLowerCase() === "scheduled").length
    const published = posts.filter((p) => String(p?.status || "").toLowerCase() === "published").length
    return { scheduled, published }
  }, [contentPosts, inWindow])

  const marketingCounts = useMemo(() => {
    const events = objToArray(marketingEvents).map((x) => x.raw)
    const active = events.filter((e) => String(e?.status || "").toLowerCase() === "active").length
    return { total: events.length, active }
  }, [marketingEvents])

  const marketingCountsInRange = useMemo(() => {
    const events = objToArray(marketingEvents).map((x) => x.raw).filter((e) => {
      const updatedAt = Math.max(toMs(e?.updatedAt), toMs(e?.timestamp), toMs(e?.createdAt), 0)
      return updatedAt > 0 && inWindow(updatedAt)
    })
    const active = events.filter((e) => String(e?.status || "").toLowerCase() === "active").length
    return { total: events.length, active }
  }, [marketingEvents, inWindow])

  const recentActivity = useMemo((): ActivityRow[] => {
    const rows: ActivityRow[] = []

    // Companies (supports both schemas)
    objToArray({ ...(companies || {}), ...(crmCompanies || {}) }).forEach(({ id, raw }) => {
      const label = String(raw?.companyName || raw?.name || raw?.title || "Company")
      const updatedAt = Math.max(toMs(raw?.updatedAt), toMs(raw?.companyUpdated), toMs(raw?.timestamp), toMs(raw?.createdAt), 0)
      if (updatedAt > 0) {
        rows.push({
          id: `company:${id}`,
          type: "Company",
          label,
          updatedAt,
          href: "/CRM/Companies",
        })
      }
    })

    objToArray(clients).forEach(({ id, raw }) => {
      const label = String(raw?.name || "Client")
      const updatedAt = Math.max(toMs(raw?.updatedAt), toMs(raw?.createdAt), toMs(raw?.timestamp), 0)
      rows.push({
        id: `client:${id}`,
        type: "Client",
        label,
        status: raw?.status ? String(raw.status) : undefined,
        updatedAt,
        href: "/CRM/Clients",
      })
    })

    objToArray(contacts).forEach(({ id, raw }) => {
      const label = String(raw?.name || "Contact")
      const updatedAt = Math.max(toMs(raw?.updatedAt), toMs(raw?.createdAt), toMs(raw?.timestamp), 0)
      rows.push({
        id: `contact:${id}`,
        type: "Contact",
        label,
        status: raw?.status ? String(raw.status) : undefined,
        updatedAt,
        href: "/CRM/Contacts",
      })
    })

    objToArray(tasks).forEach(({ id, raw }) => {
      const label = String(raw?.title || "Task")
      const updatedAt = Math.max(toMs(raw?.updatedAt), toMs(raw?.createdAt), toMs(raw?.timestamp), 0)
      rows.push({
        id: `task:${id}`,
        type: "Task",
        label,
        status: raw?.status ? String(raw.status) : undefined,
        updatedAt,
        href: `/Tasks/Tasks?taskId=${encodeURIComponent(id)}`,
      })
    })

    objToArray(projects).forEach(({ id, raw }) => {
      const label = String(raw?.name || "Project")
      const updatedAt = Math.max(toMs(raw?.updatedAt), toMs(raw?.createdAt), toMs(raw?.timestamp), 0)
      rows.push({
        id: `project:${id}`,
        type: "Project",
        label,
        status: raw?.status ? String(raw.status) : undefined,
        updatedAt,
        href: `/Tasks/Projects?projectId=${encodeURIComponent(id)}`,
      })
    })

    objToArray(notes).forEach(({ id, raw }) => {
      const label = String(raw?.title || "Note")
      const updatedAt = Math.max(toMs(raw?.updatedAt), toMs(raw?.timestamp), toMs(raw?.createdAt), 0)
      rows.push({
        id: `note:${id}`,
        type: "Note",
        label,
        status: raw?.category ? String(raw.category) : undefined,
        updatedAt,
        href: `/Tasks/Notes?noteId=${encodeURIComponent(id)}`,
      })
    })

    objToArray(leads).forEach(({ id, raw }) => {
      const label = String(raw?.name || raw?.fullName || raw?.email || "Lead")
      const updatedAt = Math.max(toMs(raw?.updatedAt), toMs(raw?.timestamp), toMs(raw?.createdAt), 0)
      rows.push({
        id: `lead:${id}`,
        type: "Lead",
        label,
        status: raw?.status ? String(raw.status) : undefined,
        updatedAt,
        href: "/CRM/QR",
      })
    })

    objToArray(marketingEvents).forEach(({ id, raw }) => {
      const label = String(raw?.name || "Campaign")
      const updatedAt = Math.max(toMs(raw?.updatedAt), toMs(raw?.timestamp), toMs(raw?.createdAt), 0)
      rows.push({
        id: `marketing:${id}`,
        type: "Marketing",
        label,
        status: raw?.status ? String(raw.status) : undefined,
        updatedAt,
        href: "/Marketing/Marketing",
      })
    })

    objToArray(contentPosts).forEach(({ id, raw }) => {
      const label = String(raw?.title || raw?.content || "Content")
      const updatedAt = Math.max(toMs(raw?.updatedAt), toMs(raw?.timestamp), toMs(raw?.createdAt), 0)
      rows.push({
        id: `content:${id}`,
        type: "Content",
        label,
        status: raw?.status ? String(raw.status) : undefined,
        updatedAt,
        href: "/Marketing/Content",
      })
    })

    rows.sort((a, b) => b.updatedAt - a.updatedAt)
    return rows.filter((r) => r.updatedAt > 0).slice(0, 200)
  }, [companies, crmCompanies, clients, contacts, tasks, projects, notes, leads, marketingEvents, contentPosts])

  const filteredActivity = useMemo(() => {
    const typeSet = new Set((typeFilter || []).map((s) => s.toLowerCase()).filter(Boolean))
    const statusSet = new Set((statusFilter || []).map((s) => s.toLowerCase()).filter(Boolean))

    const out = recentActivity.filter((r) => {
      if (!inWindow(r.updatedAt)) return false
      if (typeSet.size > 0 && !typeSet.has(String(r.type || "").toLowerCase())) return false
      if (statusSet.size > 0) {
        const s = String(r.status || "").toLowerCase()
        if (!s || !statusSet.has(s)) return false
      }
      return true
    })

    return out
  }, [inWindow, recentActivity, statusFilter, typeFilter])

  const activityTypeOptions = useMemo(() => {
    const types = Array.from(new Set(recentActivity.map((r) => String(r.type || "").trim()).filter(Boolean)))
    types.sort((a, b) => a.localeCompare(b))
    return types.map((t) => ({ id: t, name: t }))
  }, [recentActivity])

  const activityStatusOptions = useMemo(() => {
    const statuses = Array.from(new Set(recentActivity.map((r) => String(r.status || "").trim()).filter(Boolean)))
    statuses.sort((a, b) => a.localeCompare(b))
    return statuses.map((s) => ({ id: s, name: s }))
  }, [recentActivity])

  const activityPageRows = useMemo(() => {
    const start = activityPage * activityRowsPerPage
    const end = start + activityRowsPerPage
    return filteredActivity.slice(start, end)
  }, [filteredActivity, activityPage, activityRowsPerPage])

  return (
    <AdminPageShell
      title="Analytics"
      description="The upgraded admin reporting pages now use the same 1Stop shell, while keeping date controls and activity reporting close to the live metrics."
      metrics={[
        { label: "Companies", value: mergedCompaniesCount, icon: <BusinessIcon fontSize="small" /> },
        { label: "Clients", value: countKeys(clients), icon: <PeopleIcon fontSize="small" /> },
        { label: "Inbox emails", value: emailCounts.inbox, icon: <MailIcon fontSize="small" /> },
        { label: "Staff invites", value: countKeys(staffInvites), icon: <GroupsIcon fontSize="small" /> },
      ]}
    >
    <Box>
      <Tabs
        value={tab}
        onChange={(_e, v) => setTab(v)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{ borderBottom: 1, borderColor: "divider", mb: 2, "& .MuiTab-root": { textTransform: "none", fontWeight: 600 } }}
      >
        <Tab value="overview" label="Overview" icon={<DashboardIcon fontSize="small" />} iconPosition="start" />
        <Tab value="records" label="Records" icon={<TableChartIcon fontSize="small" />} iconPosition="start" />
        <Tab value="server" label="Server" icon={<StorageIcon fontSize="small" />} iconPosition="start" />
        <Tab value="costs" label="Costs" icon={<MoneyIcon fontSize="small" />} iconPosition="start" />
        <Tab value="activity" label="Activity" icon={<OpenInNewIcon fontSize="small" />} iconPosition="start" />
      </Tabs>

      {tab === "overview" ? (
      <Box>
      <DataHeader
        title=""
        currentDate={currentDate}
        onDateChange={(d) => {
          setCurrentDate(d)
          setActivityPage(0)
        }}
        dateType={dateType}
        onDateTypeChange={(t) => {
          setDateType(t as DateType)
          setActivityPage(0)
        }}
        showDateControls
        showDateTypeSelector
        availableDateTypes={["day", "week", "month", "year", "all", "custom"]}
        customStartDate={customStartDate}
        customEndDate={customEndDate}
        onCustomDateRangeChange={(start, end) => {
          setCustomStartDate(start)
          setCustomEndDate(end)
          setActivityPage(0)
        }}
        filters={[
          {
            label: "Type",
            options: activityTypeOptions,
            selectedValues: typeFilter,
            onSelectionChange: (values) => {
              setTypeFilter(values)
              setActivityPage(0)
            },
          },
          {
            label: "Status",
            options: activityStatusOptions,
            selectedValues: statusFilter,
            onSelectionChange: (values) => {
              setStatusFilter(values)
              setActivityPage(0)
            },
          },
        ]}
        filtersExpanded={filtersExpanded}
        onFiltersToggle={() => setFiltersExpanded((v) => !v)}
        singleRow
      />

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={12} sm={6} md={3}>
          <StatTile
            label={dateType === "all" ? "Companies" : "Companies (updated)"}
            value={String(dateType === "all" ? mergedCompaniesCount : mergedCompaniesUpdatedInRange)}
            icon={<BusinessIcon />}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatTile
            label={dateType === "all" ? "Clients" : "Clients (updated)"}
            value={String(dateType === "all" ? countKeys(clients) : clientsUpdatedInRange)}
            icon={<PeopleIcon />}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatTile
            label={dateType === "all" ? "Contacts" : "Contacts (updated)"}
            value={String(dateType === "all" ? countKeys(contacts) : contactsUpdatedInRange)}
            icon={<PeopleIcon />}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatTile
            label={dateType === "all" ? "Leads (QR)" : "Leads (updated)"}
            value={String(dateType === "all" ? countKeys(leads) : leadsUpdatedInRange)}
            icon={<QrIcon />}
          />
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <StatTile
            label={dateType === "all" ? "Open Tasks" : "Open Tasks (updated)"}
            value={String(
              dateType === "all"
                ? (taskStatusCounts.todo || 0) + (taskStatusCounts.in_progress || 0) + (taskStatusCounts.blocked || 0)
                : (taskStatusCountsInRange.todo || 0) +
                    (taskStatusCountsInRange.in_progress || 0) +
                    (taskStatusCountsInRange.blocked || 0),
            )}
            icon={<TaskIcon />}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatTile
            label={dateType === "all" ? "Active Projects" : "Active Projects (updated)"}
            value={String(dateType === "all" ? projectStatusCounts.active || 0 : projectStatusCountsInRange.active || 0)}
            icon={<ProjectIcon />}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatTile
            label={dateType === "all" ? "Notes" : "Notes (updated)"}
            value={String(dateType === "all" ? countKeys(notes) : notesUpdatedInRange)}
            icon={<NoteIcon />}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatTile
            label={dateType === "all" ? "Emails (Inbox)" : "Emails (in range)"}
            value={String(dateType === "all" ? emailCounts.inbox : inboxUpdatedInRange)}
            icon={<MailIcon />}
          />
        </Grid>
      </Grid>

      <Grid container spacing={2}>
        <Grid item xs={12}>
          <Paper sx={{ borderRadius: 2, overflow: "hidden", border: "1px solid", borderColor: "divider" }}>
            <Box sx={{ px: 2, py: 1.5, borderBottom: "1px solid", borderColor: "divider" }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                Status breakdown
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Workload and pipeline at a glance.
              </Typography>
            </Box>
            <TableContainer>
              <Table stickyHeader size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Area</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">
                      Count
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {Object.entries(dateType === "all" ? taskStatusCounts : taskStatusCountsInRange).map(([status, count]) => (
                    <TableRow key={`tasks:${status}`} hover>
                      <TableCell>Tasks</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={String(status || "").split("_").join(" ")}
                          sx={{
                            bgcolor: alpha(themeConfig.brandColors.navy, 0.08),
                            color: themeConfig.brandColors.navy,
                            textTransform: "capitalize",
                          }}
                        />
                      </TableCell>
                      <TableCell align="right">{count}</TableCell>
                    </TableRow>
                  ))}
                  {Object.entries(dateType === "all" ? projectStatusCounts : projectStatusCountsInRange).map(([status, count]) => (
                    <TableRow key={`projects:${status}`} hover>
                      <TableCell>Projects</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={status.replace(/_/g, " ")}
                          sx={{
                            bgcolor: alpha(themeConfig.brandColors.navy, 0.08),
                            color: themeConfig.brandColors.navy,
                            textTransform: "capitalize",
                          }}
                        />
                      </TableCell>
                      <TableCell align="right">{count}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow hover>
                    <TableCell>Marketing</TableCell>
                    <TableCell>
                      <Chip size="small" label="Active campaigns" icon={<CampaignIcon fontSize="small" />} />
                    </TableCell>
                    <TableCell align="right">{dateType === "all" ? marketingCounts.active : marketingCountsInRange.active}</TableCell>
                  </TableRow>
                  <TableRow hover>
                    <TableCell>Content</TableCell>
                    <TableCell>
                      <Chip size="small" label="Scheduled posts" icon={<ContentIcon fontSize="small" />} />
                    </TableCell>
                    <TableCell align="right">{dateType === "all" ? contentCounts.scheduled : contentCountsInRange.scheduled}</TableCell>
                  </TableRow>
                  <TableRow hover>
                    <TableCell>Staff</TableCell>
                    <TableCell>
                      <Chip size="small" label="Active staff" icon={<GroupsIcon fontSize="small" />} />
                    </TableCell>
                    <TableCell align="right">{countKeys(staff)}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </Grid>
      </Grid>

      <Box sx={{ mt: 2, color: "text.secondary" }}>
        <Typography variant="caption">
          Email stats are shown for the currently logged-in admin user. All other counts are pulled directly from admin RTDB/Supabase collections.
        </Typography>
      </Box>
    </Box>
    ) : null}

    {/* ── Activity Tab ── */}
    {tab === "activity" ? (
      <Box>
        <DataHeader
          title=""
          currentDate={currentDate}
          onDateChange={(d) => {
            setCurrentDate(d)
            setActivityPage(0)
          }}
          dateType={dateType}
          onDateTypeChange={(t) => {
            setDateType(t as DateType)
            setActivityPage(0)
          }}
          showDateControls
          showDateTypeSelector
          availableDateTypes={["day", "week", "month", "year", "all", "custom"]}
          customStartDate={customStartDate}
          customEndDate={customEndDate}
          onCustomDateRangeChange={(start, end) => {
            setCustomStartDate(start)
            setCustomEndDate(end)
            setActivityPage(0)
          }}
          filters={[
            {
              label: "Type",
              options: activityTypeOptions,
              selectedValues: typeFilter,
              onSelectionChange: (values) => {
                setTypeFilter(values)
                setActivityPage(0)
              },
            },
            {
              label: "Status",
              options: activityStatusOptions,
              selectedValues: statusFilter,
              onSelectionChange: (values) => {
                setStatusFilter(values)
                setActivityPage(0)
              },
            },
          ]}
          filtersExpanded={filtersExpanded}
          onFiltersToggle={() => setFiltersExpanded((v) => !v)}
          singleRow
        />
        <Paper sx={{ borderRadius: 2, overflow: "hidden", border: "1px solid", borderColor: "divider" }}>
            <Box sx={{ px: 2, py: 1.5, borderBottom: "1px solid", borderColor: "divider" }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                Recent activity
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Latest updates across CRM, Organisation, Marketing and QR.
              </Typography>
            </Box>

            {filteredActivity.length === 0 ? (
              <Box sx={{ p: 2 }}>
                <EmptyStateCard
                  title="No activity in this range"
                  description="Try switching to All Time or widening the date range."
                />
              </Box>
            ) : (
              <>
                <TableContainer>
                  <Table stickyHeader size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell sx={{ fontWeight: 700 }}>Type</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>Item</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>Updated</TableCell>
                        <TableCell sx={{ fontWeight: 700 }} align="right">
                          Open
                        </TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {activityPageRows.map((row) => (
                        <TableRow key={row.id} hover>
                          <TableCell>{row.type}</TableCell>
                          <TableCell sx={{ maxWidth: 340 }}>
                            <Typography variant="body2" noWrap title={row.label}>
                              {row.label}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            {row.status ? (
                              <Chip
                                size="small"
                                label={row.status}
                                sx={{
                                  bgcolor: alpha(themeConfig.brandColors.navy, 0.08),
                                  color: themeConfig.brandColors.navy,
                                  textTransform: "capitalize",
                                }}
                              />
                            ) : (
                              <Typography variant="body2" color="text.secondary">
                                —
                              </Typography>
                            )}
                          </TableCell>
                          <TableCell>
                            {row.updatedAt ? new Date(row.updatedAt).toLocaleString() : "—"}
                          </TableCell>
                          <TableCell align="right">
                            {row.href ? (
                              <Tooltip title="Open">
                                <IconButton size="small" onClick={() => navigate(row.href!)}>
                                  <OpenInNewIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            ) : (
                              <Typography variant="body2" color="text.secondary">
                                —
                              </Typography>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>

                <TablePagination
                  component="div"
                  count={filteredActivity.length}
                  page={activityPage}
                  onPageChange={(_e, p) => setActivityPage(p)}
                  rowsPerPage={activityRowsPerPage}
                  onRowsPerPageChange={(e) => {
                    setActivityRowsPerPage(parseInt(e.target.value, 10))
                    setActivityPage(0)
                  }}
                  rowsPerPageOptions={[5, 10, 25]}
                />
              </>
            )}
          </Paper>
        </Box>
      ) : null}

      {tab === "records" ? (
        <RecordsTab
          inWindow={inWindow}
          dateLabel={dateType === "all" ? "All time" : "In range"}
          rows={[
            { name: "Companies", icon: <BusinessIcon fontSize="small" />, data: { ...(companies || {}), ...(crmCompanies || {}) }, href: "/CRM/Companies" },
            { name: "Clients", icon: <PeopleIcon fontSize="small" />, data: clients, href: "/CRM/Clients" },
            { name: "Contacts", icon: <PeopleIcon fontSize="small" />, data: contacts, href: "/CRM/Contacts" },
            { name: "Leads (QR)", icon: <QrIcon fontSize="small" />, data: leads, href: "/CRM/QR" },
            { name: "Projects", icon: <ProjectIcon fontSize="small" />, data: projects, href: "/Tasks/Projects" },
            { name: "Tasks", icon: <TaskIcon fontSize="small" />, data: tasks, href: "/Tasks/Tasks" },
            { name: "Notes", icon: <NoteIcon fontSize="small" />, data: notes, href: "/Tasks/Notes" },
            { name: "Marketing", icon: <CampaignIcon fontSize="small" />, data: marketingEvents, href: "/Marketing/Marketing" },
            { name: "Content posts", icon: <ContentIcon fontSize="small" />, data: contentPosts, href: "/Marketing/Content" },
            { name: "Staff", icon: <GroupsIcon fontSize="small" />, data: staff, href: "/Staff/Employees" },
            { name: "Staff invites", icon: <GroupsIcon fontSize="small" />, data: staffInvites, href: "/Staff/Employees" },
            { name: "Email — inbox (you)", icon: <MailIcon fontSize="small" />, data: emailMessages, href: "/Email/Inbox" },
            { name: "Email — outbox (you)", icon: <MailIcon fontSize="small" />, data: emailOutbox, href: "/Email/Outbox" },
          ]}
          onOpen={(href) => navigate(href)}
        />
      ) : null}

      {tab === "server" ? (
        <ServerTab
          usage={usage}
          loading={usageLoading}
          error={usageError}
          onRefresh={fetchUsage}
          loadedAt={usageLoadedAt}
          isSupabaseMode={isSupabaseMode}
        />
      ) : null}

      {tab === "costs" ? (
        <CostsTab
          usage={usage}
          loading={usageLoading}
          error={usageError}
          onRefresh={fetchUsage}
          isSupabaseMode={isSupabaseMode}
          recordCounts={{
            companies: mergedCompaniesCount,
            clients: countKeys(clients),
            contacts: countKeys(contacts),
            tasks: countKeys(tasks),
            projects: countKeys(projects),
            notes: countKeys(notes),
            leads: countKeys(leads),
            marketing: countKeys(marketingEvents),
            content: countKeys(contentPosts),
            staff: countKeys(staff),
            staffInvites: countKeys(staffInvites),
          }}
        />
      ) : null}
    </Box>
    </AdminPageShell>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Records tab
// ─────────────────────────────────────────────────────────────────────────────

type RecordsRow = {
  name: string
  icon: React.ReactNode
  data: Record<string, any>
  href: string
}

function RecordsTab({
  rows,
  inWindow,
  dateLabel,
  onOpen,
}: {
  rows: RecordsRow[]
  inWindow: (ts: number) => boolean
  dateLabel: string
  onOpen: (href: string) => void
}) {
  const enriched = useMemo(() => {
    return rows.map((row) => {
      const entries = Object.entries(row.data || {})
      let lastUpdated = 0
      let inRange = 0
      entries.forEach(([, raw]: [string, any]) => {
        const u = Math.max(toMs(raw?.updatedAt), toMs(raw?.timestamp), toMs(raw?.createdAt), toMs(raw?.receivedAt), 0)
        if (u > lastUpdated) lastUpdated = u
        if (u > 0 && inWindow(u)) inRange += 1
      })
      return { ...row, total: entries.length, lastUpdated, inRange }
    })
  }, [rows, inWindow])

  const totalRecords = enriched.reduce((s, r) => s + r.total, 0)

  return (
    <Box>
      <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ mb: 2 }}>
        <StatTile label="Total records" value={formatNumber(totalRecords)} icon={<TableChartIcon />} />
        <StatTile label="Tracked collections" value={String(enriched.length)} icon={<StorageIcon />} />
        <StatTile
          label="Most recently updated"
          value={(() => {
            const max = enriched.reduce((acc, r) => (r.lastUpdated > acc ? r.lastUpdated : acc), 0)
            return max ? new Date(max).toLocaleString() : "—"
          })()}
          icon={<RefreshIcon />}
        />
      </Stack>

      <Paper sx={{ borderRadius: 2, overflow: "hidden", border: "1px solid", borderColor: "divider" }}>
        <TableContainer>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontWeight: 700 }}>Collection</TableCell>
                <TableCell sx={{ fontWeight: 700 }} align="right">Total</TableCell>
                <TableCell sx={{ fontWeight: 700 }} align="right">{dateLabel}</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Last updated</TableCell>
                <TableCell sx={{ fontWeight: 700 }} align="right">Open</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {enriched.map((row) => (
                <TableRow key={row.name} hover>
                  <TableCell>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Box sx={{ color: "text.secondary", display: "flex" }}>{row.icon}</Box>
                      <Typography variant="body2" fontWeight={600}>{row.name}</Typography>
                    </Stack>
                  </TableCell>
                  <TableCell align="right">{formatNumber(row.total)}</TableCell>
                  <TableCell align="right">{formatNumber(row.inRange)}</TableCell>
                  <TableCell>{row.lastUpdated ? new Date(row.lastUpdated).toLocaleString() : "—"}</TableCell>
                  <TableCell align="right">
                    <Tooltip title="Open">
                      <IconButton size="small" onClick={() => onOpen(row.href)}>
                        <OpenInNewIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
    </Box>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Server tab
// ─────────────────────────────────────────────────────────────────────────────

function ServerTab({
  usage,
  loading,
  error,
  onRefresh,
  loadedAt,
  isSupabaseMode,
}: {
  usage: ServerUsage | null
  loading: boolean
  error: string | null
  onRefresh: () => void
  loadedAt: number | null
  isSupabaseMode: boolean
}) {
  if (!isSupabaseMode) {
    return <Alert severity="info">Server analytics require Supabase mode. Switch the app data provider to Supabase to see usage metrics.</Alert>
  }
  const dbBytes = Number(usage?.database?.size?.bytes || 0)
  const dbPretty = usage?.database?.size?.pretty || formatBytes(dbBytes)
  const dbCapBytes = 8 * 1024 * 1024 * 1024 // Supabase Pro: 8 GB included
  const dbPct = dbBytes > 0 ? Math.min(100, (dbBytes / dbCapBytes) * 100) : 0

  const storageBytes = Number(usage?.storage?.total_bytes || 0)
  const storageCapBytes = 100 * 1024 * 1024 * 1024 // 100 GB included
  const storagePct = storageBytes > 0 ? Math.min(100, (storageBytes / storageCapBytes) * 100) : 0

  const authTotal = Number(usage?.auth?.total || 0)
  const authMau = Number(usage?.auth?.last_30d || 0)
  const authCap = 50_000 // Firebase Auth free MAU
  const authPct = authMau > 0 ? Math.min(100, (authMau / authCap) * 100) : 0

  const tableSizes = Array.isArray(usage?.tables?.sizes) ? usage!.tables!.sizes as any[] : []
  const tableCounts = Array.isArray(usage?.tables?.counts) ? usage!.tables!.counts as any[] : []
  const kvBreakdown = Array.isArray(usage?.adminKv?.breakdown) ? usage!.adminKv!.breakdown as any[] : []
  const storageBuckets = Array.isArray(usage?.storage?.buckets) ? usage!.storage!.buckets as any[] : []

  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="body2" color="text.secondary">
          {loadedAt ? `Last refreshed ${new Date(loadedAt).toLocaleString()}` : "Not yet loaded"}
        </Typography>
        <Box sx={{ flex: 1 }} />
        <Button size="small" variant="outlined" startIcon={<RefreshIcon />} onClick={onRefresh} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </Button>
      </Stack>

      {loading ? <LinearProgress sx={{ mb: 2 }} /> : null}
      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={12} md={4}>
          <UsageCard title="Database" icon={<StorageIcon />} value={dbPretty} caption={`of ${formatBytes(dbCapBytes)} included (Pro)`} percent={dbPct} />
        </Grid>
        <Grid item xs={12} md={4}>
          <UsageCard title="Storage" icon={<CloudIcon />} value={formatBytes(storageBytes)} caption={`of ${formatBytes(storageCapBytes)} included (Pro)`} percent={storagePct} />
        </Grid>
        <Grid item xs={12} md={4}>
          <UsageCard title="Firebase Auth users" icon={<AuthIcon />} value={formatNumber(authTotal)} caption={`${formatNumber(authMau)} active in 30d / ${formatNumber(authCap)} free MAU`} percent={authPct} />
        </Grid>
      </Grid>

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={6} sm={3}>
          <StatTile label="Firebase Auth confirmed" value={formatNumber(usage?.auth?.confirmed)} icon={<AuthIcon />} />
        </Grid>
        <Grid item xs={6} sm={3}>
          <StatTile label="Firebase sign-ins (24h)" value={formatNumber(usage?.auth?.last_24h)} icon={<AuthIcon />} />
        </Grid>
        <Grid item xs={6} sm={3}>
          <StatTile label="Firebase sign-ins (7d)" value={formatNumber(usage?.auth?.last_7d)} icon={<AuthIcon />} />
        </Grid>
        <Grid item xs={6} sm={3}>
          <StatTile label="New users (30d)" value={formatNumber(usage?.auth?.created_30d)} icon={<AuthIcon />} />
        </Grid>
      </Grid>

      <Grid container spacing={2}>
        <Grid item xs={12} md={6}>
          <Paper sx={{ borderRadius: 2, overflow: "hidden", border: "1px solid", borderColor: "divider", height: "100%" }}>
            <Box sx={{ px: 2, py: 1.5, borderBottom: "1px solid", borderColor: "divider" }}>
              <Typography variant="subtitle1" fontWeight={700}>Top tables by size</Typography>
              <Typography variant="body2" color="text.secondary">Postgres size including indexes/toast.</Typography>
            </Box>
            <TableContainer>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Table</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Rows (est.)</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Size</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {tableSizes.length === 0 && !loading ? (
                    <TableRow><TableCell colSpan={3}><Typography variant="body2" color="text.secondary">No data yet — refresh to load.</Typography></TableCell></TableRow>
                  ) : null}
                  {tableSizes.map((t: any) => (
                    <TableRow key={`${t.schema_name}.${t.table_name}`} hover>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{t.table_name}</Typography>
                        <Typography variant="caption" color="text.secondary">{t.schema_name}</Typography>
                      </TableCell>
                      <TableCell align="right">{formatNumber(t.row_estimate)}</TableCell>
                      <TableCell align="right">{t.total_pretty || formatBytes(t.total_bytes)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </Grid>

        <Grid item xs={12} md={6}>
          <Paper sx={{ borderRadius: 2, overflow: "hidden", border: "1px solid", borderColor: "divider", height: "100%" }}>
            <Box sx={{ px: 2, py: 1.5, borderBottom: "1px solid", borderColor: "divider" }}>
              <Typography variant="subtitle1" fontWeight={700}>Admin KV by prefix</Typography>
              <Typography variant="body2" color="text.secondary">Where data sits inside <code>admin_kv</code> (admin/&lt;prefix&gt;/…).</Typography>
            </Box>
            <TableContainer>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Prefix</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Rows</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Size</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {kvBreakdown.length === 0 && !loading ? (
                    <TableRow><TableCell colSpan={3}><Typography variant="body2" color="text.secondary">No data yet — refresh to load.</Typography></TableCell></TableRow>
                  ) : null}
                  {kvBreakdown.map((row: any) => (
                    <TableRow key={row.prefix} hover>
                      <TableCell>{row.prefix}</TableCell>
                      <TableCell align="right">{formatNumber(row.rows)}</TableCell>
                      <TableCell align="right">{formatBytes(row.total_bytes)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </Grid>

        <Grid item xs={12} md={6}>
          <Paper sx={{ borderRadius: 2, overflow: "hidden", border: "1px solid", borderColor: "divider", height: "100%" }}>
            <Box sx={{ px: 2, py: 1.5, borderBottom: "1px solid", borderColor: "divider" }}>
              <Typography variant="subtitle1" fontWeight={700}>Row counts (key tables)</Typography>
            </Box>
            <TableContainer>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Table</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Rows</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {tableCounts.map((t: any) => (
                    <TableRow key={t.table} hover>
                      <TableCell>{t.table}</TableCell>
                      <TableCell align="right">{t.rows === null ? <Tooltip title={t.error || "n/a"}><Typography variant="body2" color="text.secondary">—</Typography></Tooltip> : formatNumber(t.rows)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </Grid>

        <Grid item xs={12} md={6}>
          <Paper sx={{ borderRadius: 2, overflow: "hidden", border: "1px solid", borderColor: "divider", height: "100%" }}>
            <Box sx={{ px: 2, py: 1.5, borderBottom: "1px solid", borderColor: "divider" }}>
              <Typography variant="subtitle1" fontWeight={700}>Storage buckets</Typography>
            </Box>
            <TableContainer>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Bucket</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Objects</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Size</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {storageBuckets.length === 0 && !loading ? (
                    <TableRow><TableCell colSpan={3}><Typography variant="body2" color="text.secondary">No storage data yet.</Typography></TableCell></TableRow>
                  ) : null}
                  {storageBuckets.map((b: any) => (
                    <TableRow key={b.name} hover>
                      <TableCell>{b.name}</TableCell>
                      <TableCell align="right">{formatNumber(b.objects)}</TableCell>
                      <TableCell align="right">{formatBytes(b.total_bytes)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </Grid>
      </Grid>
    </Box>
  )
}

function UsageCard({ title, icon, value, caption, percent }: { title: string; icon: React.ReactNode; value: string; caption: string; percent: number }) {
  return (
    <Paper sx={{ p: 2, border: "1px solid", borderColor: "divider", borderRadius: 2, height: "100%" }}>
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1 }}>
        <Box sx={{ width: 36, height: 36, borderRadius: 2, display: "flex", alignItems: "center", justifyContent: "center", bgcolor: alpha(themeConfig.brandColors.navy, 0.08), color: themeConfig.brandColors.navy }}>{icon}</Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle2" fontWeight={700}>{title}</Typography>
          <Typography variant="caption" color="text.secondary">{caption}</Typography>
        </Box>
      </Stack>
      <Typography variant="h5" fontWeight={800} sx={{ mb: 1 }}>{value}</Typography>
      <LinearProgress
        variant="determinate"
        value={Math.max(0, Math.min(100, percent))}
        sx={{ height: 8, borderRadius: 999, "& .MuiLinearProgress-bar": { backgroundColor: percent > 80 ? "error.main" : percent > 60 ? "warning.main" : themeConfig.brandColors.navy } }}
      />
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
        {percent.toFixed(percent < 1 ? 2 : 1)}% used
      </Typography>
    </Paper>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Costs tab
// ─────────────────────────────────────────────────────────────────────────────

function CostsTab({
  usage,
  loading,
  error,
  onRefresh,
  isSupabaseMode,
  recordCounts,
}: {
  usage: ServerUsage | null
  loading: boolean
  error: string | null
  onRefresh: () => void
  isSupabaseMode: boolean
  recordCounts: Record<string, number>
}) {
  if (!isSupabaseMode) {
    return <Alert severity="info">Cost estimates require Supabase mode for live usage data. The base monthly costs are shown below regardless.</Alert>
  }

  const dbBytes = Number(usage?.database?.size?.bytes || 0)
  const dbGB = dbBytes / (1024 ** 3)
  const storageBytes = Number(usage?.storage?.total_bytes || 0)
  const storageGB = storageBytes / (1024 ** 3)
  const mau = Number(usage?.auth?.last_30d || 0)

  // Supabase Pro pricing (https://supabase.com/pricing) — included tiers below, overage rates after.
  const supabaseBase = 25
  const dbIncluded = 8
  const dbOverage = Math.max(0, dbGB - dbIncluded) * 0.125 // $0.125 / GB / month
  const storageIncluded = 100
  const storageOverage = Math.max(0, storageGB - storageIncluded) * 0.021 // $0.021 / GB / month
  const mauIncluded = 50_000

  const supabaseTotal = supabaseBase + dbOverage + storageOverage

  // Firebase: Authentication identity platform on Spark/Blaze. Free up to 50k MAU.
  const firebaseAuthBase = 0
  const firebaseAuthOverage = mau > 50_000 ? (mau - 50_000) * 0.0055 : 0
  const firebaseTotal = firebaseAuthBase + firebaseAuthOverage

  // Hosting (Firebase Hosting or equivalent) — fixed estimate placeholder.
  const hostingTotal = 0 // Firebase Hosting Spark free tier covers most projects

  // Resend / email — assumed free tier (3 000 / month). Show as $0 with a hint.
  const resendTotal = 0

  // Gemini / AI — we can't measure usage from the client; surfaced as "Not tracked".

  const totalKnown = supabaseTotal + firebaseTotal + hostingTotal + resendTotal

  const rows = [
    {
      service: "Supabase Pro",
      base: supabaseBase,
      overage: dbOverage + storageOverage,
      total: supabaseTotal,
      detail: `DB ${dbGB.toFixed(2)} GB / 8 GB � Storage ${storageGB.toFixed(2)} GB / 100 GB`,
    },
    {
      service: "Firebase Authentication",
      base: 0,
      overage: firebaseAuthOverage,
      total: firebaseTotal,
      detail: `${formatNumber(mau)} MAU (free up to ${formatNumber(mauIncluded)}, $0.0055 / MAU after)`,
    },
    {
      service: "Hosting (Firebase Hosting)",
      base: 0,
      overage: 0,
      total: hostingTotal,
      detail: "Spark plan free tier (10 GB storage, 360 MB/day egress).",
    },
    {
      service: "Email (Resend)",
      base: 0,
      overage: 0,
      total: resendTotal,
      detail: "Free tier (3 000 emails / month). Outbox queue counts visible in Email module.",
    },
  ]

  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="body2" color="text.secondary">
          Estimates based on live Supabase and Firebase usage with published list prices. Re-fetch usage to refresh.
        </Typography>
        <Box sx={{ flex: 1 }} />
        <Button size="small" variant="outlined" startIcon={<RefreshIcon />} onClick={onRefresh} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh usage"}
        </Button>
      </Stack>

      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
      {loading && !usage ? (
        <Stack alignItems="center" sx={{ py: 4 }}>
          <CircularProgress size={28} />
          <Typography variant="caption" color="text.secondary" sx={{ mt: 1 }}>Loading usage…</Typography>
        </Stack>
      ) : null}

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={12} md={4}>
          <StatTile label="Estimated monthly cost" value={formatCurrency(totalKnown)} icon={<MoneyIcon />} />
        </Grid>
        <Grid item xs={12} md={4}>
          <StatTile label="Supabase (incl. overage)" value={formatCurrency(supabaseTotal)} icon={<StorageIcon />} />
        </Grid>
        <Grid item xs={12} md={4}>
          <StatTile label="Auth (over 50k MAU)" value={formatCurrency(firebaseTotal)} icon={<AuthIcon />} />
        </Grid>
      </Grid>

      <Paper sx={{ borderRadius: 2, overflow: "hidden", border: "1px solid", borderColor: "divider" }}>
        <TableContainer>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontWeight: 700 }}>Service</TableCell>
                <TableCell sx={{ fontWeight: 700 }} align="right">Base</TableCell>
                <TableCell sx={{ fontWeight: 700 }} align="right">Overage</TableCell>
                <TableCell sx={{ fontWeight: 700 }} align="right">Total</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Detail</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.service} hover>
                  <TableCell><Typography variant="body2" fontWeight={600}>{r.service}</Typography></TableCell>
                  <TableCell align="right">{formatCurrency(r.base)}</TableCell>
                  <TableCell align="right">{formatCurrency(r.overage)}</TableCell>
                  <TableCell align="right"><Typography variant="body2" fontWeight={700}>{formatCurrency(r.total)}</Typography></TableCell>
                  <TableCell><Typography variant="caption" color="text.secondary">{r.detail}</Typography></TableCell>
                </TableRow>
              ))}
              <TableRow>
                <TableCell><Typography variant="body2" fontWeight={700}>AI / LLM calls</Typography></TableCell>
                <TableCell align="right">—</TableCell>
                <TableCell align="right">—</TableCell>
                <TableCell align="right">—</TableCell>
                <TableCell><Typography variant="caption" color="text.secondary">Not tracked. Wire OpenAI / Gemini billing into <code>analytics-usage</code> to surface here.</Typography></TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={{ borderTop: 2, borderColor: "divider" }}><Typography variant="body2" fontWeight={800}>Total (known services)</Typography></TableCell>
                <TableCell align="right" sx={{ borderTop: 2, borderColor: "divider" }} />
                <TableCell align="right" sx={{ borderTop: 2, borderColor: "divider" }} />
                <TableCell align="right" sx={{ borderTop: 2, borderColor: "divider" }}><Typography variant="body2" fontWeight={800}>{formatCurrency(totalKnown)}</Typography></TableCell>
                <TableCell sx={{ borderTop: 2, borderColor: "divider" }} />
              </TableRow>
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <Box sx={{ mt: 2 }}>
        <Divider sx={{ mb: 1 }} />
        <Typography variant="caption" color="text.secondary">
          Records snapshot — companies {formatNumber(recordCounts.companies)} · clients {formatNumber(recordCounts.clients)} · contacts {formatNumber(recordCounts.contacts)} · tasks {formatNumber(recordCounts.tasks)} · projects {formatNumber(recordCounts.projects)} · notes {formatNumber(recordCounts.notes)} · leads {formatNumber(recordCounts.leads)} · marketing {formatNumber(recordCounts.marketing)} · content {formatNumber(recordCounts.content)} · staff {formatNumber(recordCounts.staff)} · invites {formatNumber(recordCounts.staffInvites)}.
        </Typography>
      </Box>
    </Box>
  )
}


