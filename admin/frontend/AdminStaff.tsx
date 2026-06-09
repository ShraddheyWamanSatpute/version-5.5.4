import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControl,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { useAdmin } from "../backend/context/AdminContext";
import { APP_KEYS } from "../backend/config/keys";
import { auth, db, onValue, push, ref, remove, set, update } from "../backend/services/Firebase";
import { collectionItemPath, removeCollectionItem, setCollectionItem, subscribeUnderPrefix } from "./shared/adminCollection";

const STAFF_EMPLOYEES_PREFIX = "admin/staffEmployees";
const STAFF_PREFIX = "admin/staff";
const STAFF_INVITES_PREFIX = "admin/staffInvites";
const STAFF_POSITIONS_PREFIX = "admin/staffPositions";

function itemsToMap(items: Array<{ id: string; value: any }>) {
  const out: Record<string, any> = {};
  for (const { id, value } of items) out[id] = value || {};
  return out;
}
import {
  ContentCopy as CopyIcon,
  Edit as EditIcon,
  Groups as StaffIcon,
  Send as SendIcon,
  Delete as DeleteIcon,
  PersonAdd as PersonAddIcon,
  WorkOutline as PositionsTabIcon,
} from "@mui/icons-material";
import { useLocation, useNavigate } from "react-router-dom";
import DataHeader from "../../app/frontend/components/reusable/DataHeader";
import CRUDModal, { isCrudModalHardDismiss, removeWorkspaceFormDraft } from "../../app/frontend/components/reusable/CRUDModal";
import EmptyStateCard from "../../app/frontend/components/reusable/EmptyStateCard";
import CollapsibleTabHeader from "../../app/frontend/components/reusable/CollapsibleTabHeader";
import StaffPositions, { buildEmptyOpsPermsMap, buildEmptyPagesMap } from "./staff/StaffPositions";
import { AdminPageShell, AdminSectionCard } from "./shared/AdminPageShell";

const POSITIONS_PATH = "admin/staffPositions";
const isLocalProxy = false;

type StaffRow = {
  employeeId: string;
  firstName: string;
  lastName: string;
  email: string;
  accountType: "staff" | "owner";
  position: string;
  positionId: string;
  status: "not_invited" | "invited" | "active";
  pages: Record<string, boolean>;
  opsPerms: Record<string, boolean>;
  inviteId?: string;
  inviteLink?: string;
  claimed?: boolean;
  claimedBy?: string;
  uid?: string;
  expiresAt?: number;
  createdAt: number;
};

type PositionRecord = {
  id?: string;
  name?: string;
  pages?: Record<string, boolean>;
  opsPerms?: Record<string, boolean>;
};

const ACCESS_TYPE_LABELS: Record<StaffRow["accountType"], string> = {
  staff: "Staff",
  owner: "Owner",
};

function buildFullPagesMap() {
  return Object.fromEntries(Object.keys(buildEmptyPagesMap()).map((key) => [key, true])) as Record<string, boolean>;
}

function buildFullOpsPermsMap() {
  return Object.fromEntries(Object.keys(buildEmptyOpsPermsMap()).map((key) => [key, true])) as Record<string, boolean>;
}

function resolveAccountType(raw: any): StaffRow["accountType"] {
  const value = String(raw?.accountType || raw?.accessType || raw?.role || "").trim().toLowerCase();
  if (value === "owner" || raw?.owner === true || raw?.isOwner === true || raw?.isAdmin === true) return "owner";
  return "staff";
}

export default function AdminStaff() {
  const {} = useAdmin();
  const location = useLocation();
  const navigate = useNavigate();
  const edgeBase = useMemo(() => {
    if (APP_KEYS.dataProvider !== "supabase") return "";
    const root = String(APP_KEYS.supabase?.url || "").trim().replace(/\/+$/, "");
    return root ? `${root}/functions/v1` : "";
  }, []);

  const edgeAuthHeaders = useCallback(async () => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("Not authenticated");
    return {
      apikey: String(APP_KEYS.supabase?.anonKey || ""),
      Authorization: `Bearer ${String(APP_KEYS.supabase?.anonKey || "")}`,
      "x-firebase-authorization": `Bearer ${token}`,
    } as Record<string, string>;
  }, []);

  const isSupabaseMode = APP_KEYS.dataProvider === "supabase" && Boolean(edgeBase) && !isLocalProxy;
  const [activeSection, setActiveSection] = useState(0);
  const [isTabsExpanded, setIsTabsExpanded] = useState(true);
  const lastRouteSyncPathRef = useRef<string>("");
  const suppressRouteSyncOnceRef = useRef<string>("");

  const cleanSearch = useMemo(() => {
    const params = new URLSearchParams(location.search || "");
    const s = params.toString();
    return s ? `?${s}` : "";
  }, [location.search]);

  const [employees, setEmployees] = useState<Record<string, any>>({});
  const [staff, setStaff] = useState<Record<string, any>>({});
  const [invites, setInvites] = useState<Record<string, any>>({});
  const [positionsById, setPositionsById] = useState<Record<string, PositionRecord>>({});
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [sortValue, setSortValue] = useState("name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");

  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);

  // Employee CRUD modal
  const [crudOpen, setCrudOpen] = useState(false);
  const [crudMode, setCrudMode] = useState<"create" | "edit" | "view">("create");
  const [selectedEmployee, setSelectedEmployee] = useState<StaffRow | null>(null);
  const [draft, setDraft] = useState({
    firstName: "",
    lastName: "",
    email: "",
    accountType: "staff" as StaffRow["accountType"],
    positionId: "",
  });

  // Invite modal
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteTarget, setInviteTarget] = useState<StaffRow | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [ownerInviteOpen, setOwnerInviteOpen] = useState(false);
  const [ownerInviteEmail, setOwnerInviteEmail] = useState("");
  const [ownerInviteLink, setOwnerInviteLink] = useState<string | null>(null);
  const [ownerInviteBusy, setOwnerInviteBusy] = useState(false);

  // Data loading
  useEffect(() => {
    const unsubs = [
      subscribeUnderPrefix(STAFF_EMPLOYEES_PREFIX, (items) => setEmployees(itemsToMap(items))),
      subscribeUnderPrefix(STAFF_PREFIX, (items) => setStaff(itemsToMap(items))),
      subscribeUnderPrefix(STAFF_INVITES_PREFIX, (items) => setInvites(itemsToMap(items))),
      subscribeUnderPrefix(STAFF_POSITIONS_PREFIX, (items) => setPositionsById(itemsToMap(items))),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  const positionOptions = useMemo(() => {
    return Object.entries(positionsById || {})
      .map(([id, raw]) => ({ id, name: String(raw?.name || "").trim() }))
      .filter((p) => p.name)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [positionsById]);

  const positionIdByName = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of positionOptions) map.set(p.name.toLowerCase(), p.id);
    return map;
  }, [positionOptions]);

  const resolvePositionPerms = useCallback(
    (positionId: string): { pages: Record<string, boolean>; opsPerms: Record<string, boolean>; name: string } => {
      const empty = { pages: buildEmptyPagesMap(), opsPerms: buildEmptyOpsPermsMap(), name: "" };
      if (!positionId) return empty;
      const raw = positionsById?.[positionId];
      if (!raw) return empty;
      return {
        name: String(raw?.name || "").trim(),
        pages: { ...buildEmptyPagesMap(), ...(raw?.pages || {}) },
        opsPerms: { ...buildEmptyOpsPermsMap(), ...(raw?.opsPerms || {}) },
      };
    },
    [positionsById],
  );

  const resolvePositionPermsByName = useCallback(
    (name: string) => {
      const id = positionIdByName.get(String(name || "").trim().toLowerCase()) || "";
      return resolvePositionPerms(id);
    },
    [positionIdByName, resolvePositionPerms],
  );

  const sectionTabs = useMemo(
    () => [
      { label: "Employees", slug: "employees", icon: <StaffIcon /> },
      { label: "Positions", slug: "positions", icon: <PositionsTabIcon /> },
    ],
    [],
  );

  const canonicalSegment = (slug: string) => {
    const raw = String(slug || "").trim();
    if (!raw) return "";
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  };

  useEffect(() => {
    if (activeSection >= sectionTabs.length) setActiveSection(0);
  }, [activeSection, sectionTabs.length]);

  useEffect(() => {
    const pathWithoutTrailingSlash = location.pathname.replace(/\/+$/, "");
    const pathLower = pathWithoutTrailingSlash.toLowerCase();
    const routeKey = `${pathLower}${location.search || ""}`.toLowerCase();

    const isSuppressed = suppressRouteSyncOnceRef.current === routeKey;
    if (isSuppressed) suppressRouteSyncOnceRef.current = "";

    if (lastRouteSyncPathRef.current === routeKey) return;
    lastRouteSyncPathRef.current = routeKey;

    const parts = pathWithoutTrailingSlash.split("/").filter(Boolean);
    const idx = parts.findIndex((p) => p.toLowerCase() === "staff");
    const tabFromPath = idx !== -1 ? String(parts[idx + 1] || "") : "";
    const tabNorm = tabFromPath.toLowerCase().replace(/-/g, "");

    if (tabFromPath) {
      const desired = canonicalSegment(tabFromPath);
      const desiredPath = `/Staff/${desired}${cleanSearch}`;
      const currentKey = `${pathWithoutTrailingSlash}${location.search || ""}`.toLowerCase();
      if (!isSuppressed && tabFromPath !== desired && currentKey !== desiredPath.toLowerCase()) {
        suppressRouteSyncOnceRef.current = desiredPath.toLowerCase();
        navigate(desiredPath, { replace: true });
        return;
      }
    }

    if (tabFromPath) {
      const matchedIndex = sectionTabs.findIndex(
        (t) => t.slug.toLowerCase() === tabNorm || t.slug.toLowerCase() === tabFromPath.toLowerCase(),
      );
      if (matchedIndex !== -1 && matchedIndex !== activeSection) {
        setActiveSection(matchedIndex);
        return;
      }
    }

    if (!tabFromPath && sectionTabs[0]) {
      const defaultPath = `/Staff/${canonicalSegment(sectionTabs[0].slug)}${cleanSearch}`;
      const defaultKey = defaultPath.toLowerCase();
      if (!isSuppressed && routeKey !== defaultKey) {
        suppressRouteSyncOnceRef.current = defaultKey;
        navigate(defaultPath, { replace: true });
      }
      if (activeSection !== 0) setActiveSection(0);
    }
  }, [activeSection, cleanSearch, location.pathname, location.search, navigate, sectionTabs]);

  const handleSectionTabChange = (_event: React.SyntheticEvent, newValue: number) => {
    setActiveSection(newValue);
    const selected = sectionTabs[newValue];
    if (!selected?.slug) return;
    const targetPath = `/Staff/${canonicalSegment(selected.slug)}${cleanSearch}`;
    const currentPath = location.pathname.replace(/\/+$/, "");
    const currentKey = `${currentPath}${location.search || ""}`.toLowerCase();
    const targetKey = targetPath.toLowerCase();
    if (currentKey !== targetKey) {
      suppressRouteSyncOnceRef.current = targetKey;
      navigate(targetPath);
    }
  };

  const toggleTabsExpanded = useCallback(() => {
    setIsTabsExpanded((p) => !p);
  }, []);

  // Build unified rows from employees + invites + active staff
  const allRows = useMemo<StaffRow[]>(() => {
    const rows: StaffRow[] = [];

    // Index invites by email for matching
    const inviteByEmail = new Map<string, { id: string; data: any }>();
    Object.entries(invites || {}).forEach(([id, inv]: any) => {
      const email = String(inv?.email || "").trim().toLowerCase();
      if (email) inviteByEmail.set(email, { id, data: inv });
    });

    // Index active staff by email
    const staffByEmail = new Map<string, { uid: string; data: any }>();
    Object.entries(staff || {}).forEach(([uid, s]: any) => {
      const email = String(s?.email || "").trim().toLowerCase();
      if (email) staffByEmail.set(email, { uid, data: s });
    });

    const seenEmails = new Set<string>();

    const permsFor = (positionId: string, positionName: string) => {
      if (positionId) {
        const byId = resolvePositionPerms(positionId);
        if (byId.pages || byId.opsPerms) return byId;
      }
      if (positionName) return resolvePositionPermsByName(positionName);
      return { pages: buildEmptyPagesMap(), opsPerms: buildEmptyOpsPermsMap(), name: positionName };
    };

    const accessFor = (primary: any) => {
      const accountType = resolveAccountType(primary);
      if (accountType === "owner") {
        return {
          accountType,
          pages: buildFullPagesMap(),
          opsPerms: buildFullOpsPermsMap(),
          name: "Owner",
        };
      }
      return null;
    };

    // Employees first
    Object.entries(employees || {}).forEach(([id, emp]: any) => {
      const email = String(emp?.email || "").trim().toLowerCase();
      seenEmails.add(email);

      const inv = email ? inviteByEmail.get(email) : undefined;
      const act = email ? staffByEmail.get(email) : undefined;

      let status: StaffRow["status"] = "not_invited";
      let inviteId: string | undefined;
      let claimed = false;
      let claimedBy: string | undefined;
      let uid: string | undefined;
      let expiresAt: number | undefined;

      if (act) {
        status = "active";
        uid = act.uid;
      } else if (inv) {
        status = "invited";
        inviteId = inv.id;
        claimed = Boolean(inv.data?.claimed);
        claimedBy = inv.data?.claimedBy || "";
        expiresAt = inv.data?.expiresAt || 0;
      }

      const positionId = String(emp?.positionId || "");
      const positionName = String(emp?.position || "");
      const accountAccess = accessFor(act?.data || inv?.data || emp);
      const { pages, opsPerms, name: resolvedName } = accountAccess || permsFor(positionId, positionName);
      const accountType = accountAccess?.accountType || resolveAccountType(emp);

      rows.push({
        employeeId: id,
        firstName: String(emp?.firstName || ""),
        lastName: String(emp?.lastName || ""),
        email: String(emp?.email || ""),
        accountType,
        position: resolvedName || positionName,
        positionId,
        status,
        pages,
        opsPerms,
        inviteId,
        claimed,
        claimedBy,
        uid,
        expiresAt,
        createdAt: Number(emp?.createdAt || 0),
      });
    });

    // Invites without a matching employee record
    Object.entries(invites || {}).forEach(([id, inv]: any) => {
      const email = String(inv?.email || "").trim().toLowerCase();
      if (seenEmails.has(email)) return;
      seenEmails.add(email);

      const act = email ? staffByEmail.get(email) : undefined;
      const positionId = String(inv?.positionId || "");
      const positionName = String(inv?.position || "");
      const accountAccess = accessFor(act?.data || inv);
      const { pages, opsPerms, name: resolvedName } = accountAccess || permsFor(positionId, positionName);
      const accountType = accountAccess?.accountType || resolveAccountType(inv);
      rows.push({
        employeeId: "",
        firstName: "",
        lastName: "",
        email: String(inv?.email || ""),
        accountType,
        position: resolvedName || positionName,
        positionId,
        status: act ? "active" : "invited",
        pages,
        opsPerms,
        inviteId: id,
        claimed: Boolean(inv?.claimed),
        claimedBy: inv?.claimedBy || "",
        uid: act?.uid,
        expiresAt: inv?.expiresAt || 0,
        createdAt: Number(inv?.createdAt || 0),
      });
    });

    // Active staff without employee or invite record
    Object.entries(staff || {}).forEach(([uid, s]: any) => {
      const email = String(s?.email || "").trim().toLowerCase();
      if (seenEmails.has(email)) return;
      seenEmails.add(email);
      const positionId = String(s?.positionId || "");
      const positionName = String(s?.position || "");
      const accountAccess = accessFor(s);
      const { pages, opsPerms, name: resolvedName } = accountAccess || permsFor(positionId, positionName);
      const accountType = accountAccess?.accountType || resolveAccountType(s);
      rows.push({
        employeeId: "",
        firstName: "",
        lastName: "",
        email: String(s?.email || ""),
        accountType,
        position: resolvedName || positionName,
        positionId,
        status: "active",
        pages,
        opsPerms,
        uid,
        createdAt: Number(s?.createdAt || 0),
      });
    });

    return rows;
  }, [employees, staff, invites, resolvePositionPerms, resolvePositionPermsByName]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = allRows
      .filter((r) => {
        if (statusFilter.length > 0 && !statusFilter.includes(r.status)) return false;
        if (!q) return true;
        return (
          r.email.toLowerCase().includes(q) ||
          r.firstName.toLowerCase().includes(q) ||
          r.lastName.toLowerCase().includes(q) ||
          r.position.toLowerCase().includes(q) ||
          r.accountType.includes(q) ||
          r.status.includes(q)
        );
      })
    const dir = sortDirection === "desc" ? -1 : 1;
    const statusOrder = { active: 0, invited: 1, not_invited: 2 } as const;
    const textFor = (row: StaffRow, key: string) => {
      if (key === "email") return row.email || "";
      if (key === "access") return row.accountType || "";
      if (key === "position") return row.position || "";
      if (key === "status") return row.status || "";
      return `${row.firstName} ${row.lastName}`.trim() || row.email || "";
    };
    return rows.sort((a, b) => {
      if (sortValue === "status") {
        const diff = statusOrder[a.status] - statusOrder[b.status];
        if (diff !== 0) return diff * dir;
      }
      if (sortValue === "permissions") {
        const diff = Object.values(a.pages || {}).filter(Boolean).length - Object.values(b.pages || {}).filter(Boolean).length;
        if (diff !== 0) return diff * dir;
      }
      if (sortValue === "createdAt") {
        const diff = Number(a.createdAt || 0) - Number(b.createdAt || 0);
        if (diff !== 0) return diff * dir;
      }
      return textFor(a, sortValue).localeCompare(textFor(b, sortValue)) * dir;
    });
  }, [allRows, search, sortDirection, sortValue, statusFilter]);

  const paginated = useMemo(() => {
    const start = page * rowsPerPage;
    return filtered.slice(start, start + rowsPerPage);
  }, [filtered, page, rowsPerPage]);

  const columns = [
    { key: "name", label: "Name" },
    { key: "email", label: "Email" },
    { key: "access", label: "Access" },
    { key: "position", label: "Position" },
    { key: "status", label: "Status" },
    { key: "permissions", label: "Permissions" },
    { key: "actions", label: "Actions" },
  ];

  const sortOptions = [
    { value: "name", label: "Name" },
    { value: "email", label: "Email" },
    { value: "access", label: "Access" },
    { value: "position", label: "Position" },
    { value: "status", label: "Status" },
    { value: "permissions", label: "Permissions" },
    { value: "createdAt", label: "Created" },
  ];

  // Employee CRUD
  const openCreate = useCallback(() => {
    setSelectedEmployee(null);
    setDraft({ firstName: "", lastName: "", email: "", accountType: "staff", positionId: "" });
    setCrudMode("create");
    setCrudOpen(true);
  }, []);

  const openView = useCallback((row: StaffRow) => {
    setSelectedEmployee(row);
    setDraft({
      firstName: row.firstName,
      lastName: row.lastName,
      email: row.email,
      accountType: row.accountType,
      positionId: row.positionId,
    });
    setCrudMode("view");
    setCrudOpen(true);
  }, []);

  const openEdit = useCallback((row: StaffRow) => {
    setSelectedEmployee(row);
    setDraft({
      firstName: row.firstName,
      lastName: row.lastName,
      email: row.email,
      accountType: row.accountType,
      positionId: row.positionId,
    });
    setCrudMode("edit");
    setCrudOpen(true);
  }, []);

  const saveEmployee = useCallback(async () => {
    const firstName = draft.firstName.trim();
    const lastName = draft.lastName.trim();
    const email = draft.email.trim();
    if (!firstName && !email) return;

    const modeSnapshot = crudMode;
    const itemLabelSnapshot = `${firstName} ${lastName}`.trim() || email;
    const now = Date.now();
    const positionId = draft.positionId || "";
    const resolved = resolvePositionPerms(positionId);
    const accountType = draft.accountType === "owner" ? "owner" : "staff";
    const isOwner = accountType === "owner";
    const positionName = isOwner ? (resolved.name || "Owner") : resolved.name;
    const pages = isOwner ? buildFullPagesMap() : resolved.pages;
    const opsPerms = isOwner ? buildFullOpsPermsMap() : resolved.opsPerms;
    const syncActiveStaffAccess = async (uid: string) => {
      if (!isSupabaseMode) return;
      const headers = { ...(await edgeAuthHeaders()), "Content-Type": "application/json" };
      const resp = await fetch(`${edgeBase}/admin-staff-invites`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          data: {
            action: "syncStaffAccess",
            uid,
            email,
            accountType,
            isOwner,
            positionId,
            position: positionName,
            pages,
            opsPerms,
          },
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.success) throw new Error(data?.error || "Failed to sync staff access");
    };

    if (selectedEmployee?.employeeId && crudMode === "edit") {
      await setCollectionItem(STAFF_EMPLOYEES_PREFIX, selectedEmployee.employeeId, {
        firstName,
        lastName,
        email,
        accountType,
        isOwner,
        positionId,
        position: positionName,
        updatedAt: now,
      });

      if (selectedEmployee.uid && selectedEmployee.status === "active") {
        await setCollectionItem(STAFF_PREFIX, selectedEmployee.uid, {
          ...(staff?.[selectedEmployee.uid] || {}),
          email: selectedEmployee.email || email,
          firstName,
          lastName,
          accountType,
          role: accountType,
          isOwner,
          ...(isOwner ? { isAdmin: true } : {}),
          positionId,
          position: positionName,
          pages,
          permissions: { ...(staff?.[selectedEmployee.uid]?.permissions || {}), ops: opsPerms },
          updatedAt: now,
        });
        await update(ref(db, `users/${selectedEmployee.uid}/adminStaff`), {
          active: true,
          accountType,
          role: accountType,
          isOwner,
          positionId,
          position: positionName,
          pages,
          permissions: { ops: opsPerms },
          updatedAt: now,
        });
        if (isOwner) await update(ref(db, `users/${selectedEmployee.uid}`), { isAdmin: true });
        await syncActiveStaffAccess(selectedEmployee.uid);
      }

      removeWorkspaceFormDraft(location.pathname, {
        crudEntity: "adminStaffModal1",
        crudMode: modeSnapshot,
        id: selectedEmployee.employeeId,
        itemLabel: itemLabelSnapshot,
      });
    } else if (selectedEmployee?.uid && crudMode === "edit") {
      await setCollectionItem(STAFF_PREFIX, selectedEmployee.uid, {
        ...(staff?.[selectedEmployee.uid] || {}),
        uid: selectedEmployee.uid,
        email: selectedEmployee.email || email,
        firstName,
        lastName,
        accountType,
        role: accountType,
        isOwner,
        ...(isOwner ? { isAdmin: true } : {}),
        positionId,
        position: positionName,
        pages,
        permissions: { ...(staff?.[selectedEmployee.uid]?.permissions || {}), ops: opsPerms },
        active: true,
        updatedAt: now,
      });
      await update(ref(db, `users/${selectedEmployee.uid}/adminStaff`), {
        active: true,
        accountType,
        role: accountType,
        isOwner,
        positionId,
        position: positionName,
        pages,
        permissions: { ops: opsPerms },
        updatedAt: now,
      });
      if (isOwner) await update(ref(db, `users/${selectedEmployee.uid}`), { isAdmin: true });
      await syncActiveStaffAccess(selectedEmployee.uid);

      removeWorkspaceFormDraft(location.pathname, {
        crudEntity: "adminStaffModal1",
        crudMode: modeSnapshot,
        id: selectedEmployee.uid,
        itemLabel: itemLabelSnapshot,
      });
    } else {
      const id = crypto.randomUUID();
      await setCollectionItem(STAFF_EMPLOYEES_PREFIX, id, {
        firstName,
        lastName,
        email,
        accountType,
        isOwner,
        positionId,
        position: positionName,
        createdAt: now,
        updatedAt: now,
      });
      removeWorkspaceFormDraft(location.pathname, {
        crudEntity: "adminStaffModal1",
        crudMode: modeSnapshot,
        id,
        itemLabel: itemLabelSnapshot,
      });
    }
    setCrudOpen(false);
  }, [crudMode, draft, edgeAuthHeaders, edgeBase, isSupabaseMode, location.pathname, resolvePositionPerms, selectedEmployee?.employeeId, selectedEmployee?.email, selectedEmployee?.status, selectedEmployee?.uid, staff]);

  const deleteEmployee = useCallback(async (row: StaffRow) => {
    if (!row.employeeId) return;
    if (!window.confirm(`Delete employee "${row.firstName} ${row.lastName}"?`)) return;
    await removeCollectionItem(STAFF_EMPLOYEES_PREFIX, row.employeeId);
  }, []);

  // Invite creation
  const openInviteModal = useCallback((row: StaffRow) => {
    setInviteTarget(row);
    setInviteLink(null);
    setInviteBusy(false);
    setInviteModalOpen(true);
  }, []);

  const createInvite = async () => {
    if (!inviteTarget) return;
    setInviteBusy(true);
    setInviteLink(null);
    try {
      const resolved = resolvePositionPerms(inviteTarget.positionId);
      const isOwner = inviteTarget.accountType === "owner";
      const pages = isOwner ? buildFullPagesMap() : resolved.pages;
      const opsPerms = isOwner ? buildFullOpsPermsMap() : resolved.opsPerms;
      if (APP_KEYS.dataProvider === "supabase" && isSupabaseMode) {
        const headers = { ...(await edgeAuthHeaders()), "Content-Type": "application/json" };
        const resp = await fetch(`${edgeBase}/admin-staff-invites`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            data: {
              action: "createInvite",
              email: inviteTarget.email.trim(),
              accountType: inviteTarget.accountType,
              isOwner,
              positionId: inviteTarget.positionId || "",
              position: isOwner ? (resolved.name || "Owner") : (resolved.name || inviteTarget.position),
              pages,
              opsPerms,
              expiresInHours: 168,
              appOrigin: window.location.origin,
            },
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data?.success) throw new Error(data?.error || "Failed to create invite");
        if (data?.link) setInviteLink(String(data.link));
        return;
      }
      throw new Error("Create invite is unavailable (Firebase Functions removed).");
    } finally {
      setInviteBusy(false);
    }
  };

  const openOwnerInviteModal = useCallback(() => {
    setOwnerInviteEmail("");
    setOwnerInviteLink(null);
    setOwnerInviteBusy(false);
    setOwnerInviteOpen(true);
  }, []);

  const createOwnerInvite = async () => {
    const email = ownerInviteEmail.trim().toLowerCase();
    if (!email) return;
    setOwnerInviteBusy(true);
    setOwnerInviteLink(null);
    try {
      const headers = { ...(await edgeAuthHeaders()), "Content-Type": "application/json" };
      const resp = await fetch(`${edgeBase}/admin-staff-invites`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          data: {
            action: "createInvite",
            email,
            accountType: "owner",
            isOwner: true,
            positionId: "",
            position: "Owner",
            pages: buildFullPagesMap(),
            opsPerms: buildFullOpsPermsMap(),
            expiresInHours: 168,
            appOrigin: window.location.origin,
          },
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.success) throw new Error(data?.error || "Failed to create owner invite");
      if (data?.link) setOwnerInviteLink(String(data.link));
    } finally {
      setOwnerInviteBusy(false);
    }
  };

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement("textarea");
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    }
  };

  const statusLabel = (row: StaffRow) => {
    if (row.status === "active") return "Active";
    if (row.status === "invited") {
      if (row.claimed) return "Claimed";
      if (row.expiresAt && row.expiresAt < Date.now()) return "Expired";
      return "Invited";
    }
    return "Not Invited";
  };

  const statusColor = (row: StaffRow): "success" | "warning" | "error" | "default" | "info" => {
    if (row.status === "active") return "success";
    if (row.status === "invited") {
      if (row.claimed) return "success";
      if (row.expiresAt && row.expiresAt < Date.now()) return "error";
      return "warning";
    }
    return "default";
  };

  const displayName = (row: StaffRow) => {
    const name = `${row.firstName} ${row.lastName}`.trim();
    return name || row.email || "—";
  };

  return (
    <AdminPageShell title="Staff" sx={{ height: "100%" }}>
      <AdminSectionCard flush sx={{ flex: 1 }}>
        <CollapsibleTabHeader
          layout="dataHeaderGap"
          tabs={sectionTabs}
          activeTab={activeSection}
          onTabChange={handleSectionTabChange}
          isExpanded={isTabsExpanded}
          onToggleExpanded={toggleTabsExpanded}
        />

        <Box sx={{ flexGrow: 1, overflow: "hidden", display: "flex", flexDirection: "column", minHeight: 0, width: "100%" }}>
          {activeSection === 0 ? (
            <>
              <DataHeader
                showDateControls={false}
                showDateTypeSelector={false}
                searchTerm={search}
                onSearchChange={(t) => {
                  setSearch(t);
                  setPage(0);
                }}
                searchPlaceholder="Search employees…"
                filters={[
                  {
                    label: "Status",
                    options: [
                      { id: "active", name: "Active" },
                      { id: "invited", name: "Invited" },
                      { id: "not_invited", name: "Not Invited" },
                    ],
                    selectedValues: statusFilter,
                    onSelectionChange: (values) => {
                      setStatusFilter(values as string[]);
                      setPage(0);
                    },
                  },
                ]}
                sortOptions={sortOptions}
                sortValue={sortValue}
                sortDirection={sortDirection}
                onSortChange={(value, direction) => {
                  setSortValue(value);
                  setSortDirection(direction);
                  setPage(0);
                }}
                onCreateNew={openCreate}
                createButtonLabel="Add Employee"
              />

              <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 1 }}>
                <Button variant="outlined" startIcon={<PersonAddIcon />} onClick={openOwnerInviteModal}>
                  Invite Owner
                </Button>
              </Box>

              <Paper
                sx={{
                  width: "100%",
                  overflow: "hidden",
                  display: "flex",
                  flexDirection: "column",
                  flex: 1,
                  minHeight: 0,
                  mt: 2,
                  boxShadow: "none",
                  borderRadius: 0,
                }}
              >
                <TableContainer sx={{ flex: 1, overflow: "auto" }}>
                  <Table stickyHeader size="small">
                    <TableHead>
                      <TableRow>
                        {columns.map((c) => (
                          <TableCell key={c.key}>
                            <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                              {c.label}
                            </Typography>
                          </TableCell>
                        ))}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {paginated.map((row) => (
                        <TableRow
                          key={row.employeeId || row.inviteId || row.uid || row.email}
                          hover
                          sx={{ cursor: "pointer" }}
                          onClick={() => openView(row)}
                        >
                          <TableCell>
                            <Typography fontWeight={700}>{displayName(row)}</Typography>
                          </TableCell>
                          {true ? (
                            <TableCell>
                              <Typography variant="body2">{row.email || "—"}</Typography>
                            </TableCell>
                          ) : null}
                          {true ? (
                            <TableCell>
                              <Chip
                                size="small"
                                label={ACCESS_TYPE_LABELS[row.accountType]}
                                color={row.accountType === "owner" ? "primary" : "default"}
                              />
                            </TableCell>
                          ) : null}
                          {true ? (
                            <TableCell>
                              <Typography variant="body2">{row.position || "—"}</Typography>
                            </TableCell>
                          ) : null}
                          {true ? (
                            <TableCell>
                              <Chip size="small" label={statusLabel(row)} color={statusColor(row)} />
                            </TableCell>
                          ) : null}
                          {true ? (
                            <TableCell>
                              {row.accountType === "owner" ? (
                                <Typography variant="body2" fontWeight={700}>
                                  Full access
                                </Typography>
                              ) : row.position ? (
                                <Typography variant="body2">
                                  {Object.values(row.pages || {}).filter(Boolean).length} pages
                                </Typography>
                              ) : (
                                <Typography variant="body2" color="text.secondary">
                                  —
                                </Typography>
                              )}
                            </TableCell>
                          ) : null}
                          {true ? (
                            <TableCell onClick={(e) => e.stopPropagation()}>
                              <Box sx={{ display: "flex", gap: 0.5 }}>
                                {row.status === "not_invited" && row.email ? (
                                  <IconButton size="small" title="Send Invite" onClick={() => openInviteModal(row)}>
                                    <SendIcon fontSize="small" />
                                  </IconButton>
                                ) : null}
                                {row.status === "invited" && row.inviteId ? (
                                  <>
                                    <IconButton
                                      size="small"
                                      title="Copy Invite Link"
                                      onClick={() => void copyToClipboard(`${window.location.origin}/AdminInvite/${row.inviteId}`)}
                                    >
                                      <CopyIcon fontSize="small" />
                                    </IconButton>
                                    <IconButton size="small" title="Resend Invite" onClick={() => openInviteModal(row)}>
                                      <SendIcon fontSize="small" />
                                    </IconButton>
                                  </>
                                ) : null}
                                {row.employeeId || row.uid ? (
                                  <IconButton size="small" title="Edit Employee" onClick={() => openEdit(row)}>
                                    <EditIcon fontSize="small" />
                                  </IconButton>
                                ) : null}
                              </Box>
                            </TableCell>
                          ) : null}
                        </TableRow>
                      ))}

                      {paginated.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={columns.length}
                            align="center"
                            sx={{ py: 4 }}
                          >
                            <EmptyStateCard
                              icon={StaffIcon}
                              title="No Employees Found"
                              description="Add an employee, then send them an invite to link their account."
                              cardSx={{ maxWidth: 560, mx: "auto" }}
                            />
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </TableBody>
                  </Table>
                </TableContainer>

                <Box sx={{ flexShrink: 0, borderTop: 1, borderColor: "divider" }}>
                  <TablePagination
                    rowsPerPageOptions={[10, 25, 50, 100]}
                    component="div"
                    count={filtered.length}
                    rowsPerPage={rowsPerPage}
                    page={page}
                    onPageChange={(_e, newPage) => setPage(newPage)}
                    onRowsPerPageChange={(event) => {
                      setRowsPerPage(parseInt(event.target.value, 10));
                      setPage(0);
                    }}
                  />
                </Box>
              </Paper>
            </>
          ) : (
            <StaffPositions positions={positionsById} />
          )}
        </Box>
      </AdminSectionCard>

      {/* Add / Edit / View Employee Modal */}
                        <CRUDModal
              open={crudOpen}
              onClose={(reason) => {
                setCrudOpen(false)
                if (isCrudModalHardDismiss(reason)) {
                  setSelectedEmployee(null)
                  setCrudMode("create")
                }
              }}
              workspaceFormShortcut={{
                crudEntity: "adminStaffModal1",
                crudMode: crudMode,
                id: selectedEmployee?.employeeId,
                itemLabel:
                  selectedEmployee
                    ? displayName(selectedEmployee)
                    : `${draft.firstName} ${draft.lastName}`.trim() || undefined,
              }}
              title={
                crudMode === "create"
                  ? "Add Employee"
                  : crudMode === "edit"
                    ? "Edit Employee"
                    : selectedEmployee
                      ? displayName(selectedEmployee)
                      : "Employee"
              }
              icon={<PersonAddIcon />}
              mode={crudMode}
              onEdit={crudMode === "view" && (selectedEmployee?.employeeId || selectedEmployee?.uid) ? () => setCrudMode("edit") : undefined}
              onSave={crudMode !== "view" ? saveEmployee : undefined}
              saveButtonText={crudMode === "create" ? "Add" : "Save"}
              topBarActions={crudMode === "view" && selectedEmployee ? (
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
              {selectedEmployee.status === "not_invited" && selectedEmployee.email ? (
                <Button size="small" variant="contained" startIcon={<SendIcon />} onClick={() => { setCrudOpen(false); openInviteModal(selectedEmployee); }}>
                  Send Invite
                </Button>
              ) : null}
              {selectedEmployee.status === "invited" && selectedEmployee.inviteId ? (
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<CopyIcon />}
                  onClick={() => void copyToClipboard(`${window.location.origin}/AdminInvite/${selectedEmployee.inviteId}`)}
                >
                  Copy Invite Link
                </Button>
              ) : null}
              {selectedEmployee.employeeId ? (
                <Button size="small" variant="outlined" color="error" startIcon={<DeleteIcon />} onClick={() => { deleteEmployee(selectedEmployee); setCrudOpen(false); }}>
                  Delete
                </Button>
              ) : null}
            </Box>
          ) : undefined}
      >
        <Grid container spacing={2}>
          <Grid item xs={12} md={6}>
            <TextField
              label="First Name"
              fullWidth
              value={draft.firstName}
              disabled={crudMode === "view"}
              onChange={(e) => setDraft((d) => ({ ...d, firstName: e.target.value }))}
            />
          </Grid>
          <Grid item xs={12} md={6}>
            <TextField
              label="Last Name"
              fullWidth
              value={draft.lastName}
              disabled={crudMode === "view"}
              onChange={(e) => setDraft((d) => ({ ...d, lastName: e.target.value }))}
            />
          </Grid>
          <Grid item xs={12} md={6}>
            <TextField
              label="Email"
              type="email"
              fullWidth
              value={draft.email}
              disabled={crudMode === "view"}
              onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))}
            />
          </Grid>
          <Grid item xs={12} md={6}>
            <FormControl fullWidth disabled={crudMode === "view"}>
              <InputLabel id="employee-access-label">Access Type</InputLabel>
              <Select
                labelId="employee-access-label"
                label="Access Type"
                value={draft.accountType}
                onChange={(e) => setDraft((d) => ({ ...d, accountType: String(e.target.value || "staff") as StaffRow["accountType"] }))}
              >
                <MenuItem value="staff">Staff</MenuItem>
                <MenuItem value="owner">Owner</MenuItem>
              </Select>
              <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, ml: 1.5 }}>
                Owners receive full admin and ops access.
              </Typography>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={6}>
            <FormControl fullWidth disabled={crudMode === "view"}>
              <InputLabel id="employee-position-label">Position</InputLabel>
              <Select
                labelId="employee-position-label"
                label="Position"
                value={draft.positionId}
                onChange={(e) => setDraft((d) => ({ ...d, positionId: String(e.target.value || "") }))}
                displayEmpty
                renderValue={(v) => {
                  const id = String(v || "")
                  if (!id) return <Typography color="text.secondary">No Position</Typography>
                  const found = positionOptions.find((p) => p.id === id)
                  return found?.name || "Unknown"
                }}
              >
                <MenuItem value="">
                  <em>No Position</em>
                </MenuItem>
                {positionOptions.map((p) => (
                  <MenuItem key={p.id} value={p.id}>
                    {p.name}
                  </MenuItem>
                ))}
              </Select>
              <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, ml: 1.5 }}>
                {draft.accountType === "owner"
                  ? "Position is optional for owners; owner access grants every admin page and ops permission."
                  : "Page and ops permissions are inherited from the selected position."}
              </Typography>
            </FormControl>
          </Grid>
          {crudMode === "view" && selectedEmployee ? (
            <Grid item xs={12}>
              <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}>
                <Box>
                  <Typography variant="caption" color="text.secondary">Access</Typography>
                  <Box>
                    <Chip
                      size="small"
                      label={ACCESS_TYPE_LABELS[selectedEmployee.accountType]}
                      color={selectedEmployee.accountType === "owner" ? "primary" : "default"}
                    />
                  </Box>
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">Status</Typography>
                  <Box><Chip size="small" label={statusLabel(selectedEmployee)} color={statusColor(selectedEmployee)} /></Box>
                </Box>
                {selectedEmployee.uid ? (
                  <Box>
                    <Typography variant="caption" color="text.secondary">Linked Account</Typography>
                    <Typography variant="body2">{selectedEmployee.uid}</Typography>
                  </Box>
                ) : null}
                {selectedEmployee.expiresAt && selectedEmployee.status === "invited" ? (
                  <Box>
                    <Typography variant="caption" color="text.secondary">Invite Expires</Typography>
                    <Typography variant="body2">{new Date(selectedEmployee.expiresAt).toLocaleString()}</Typography>
                  </Box>
                ) : null}
              </Box>
            </Grid>
          ) : null}
          {selectedEmployee && (draft.positionId || draft.accountType === "owner") ? (
            <Grid item xs={12}>
              <Box sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1.5 }}>
                <Typography variant="caption" color="text.secondary">
                  {draft.accountType === "owner" ? "Owner permissions" : "Inherited permissions"}
                </Typography>
                <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mt: 0.5 }}>
                  <Chip size="small" label={`${Object.values(selectedEmployee.pages || {}).filter(Boolean).length} admin pages`} />
                  <Chip size="small" label={`${Object.values(selectedEmployee.opsPerms || {}).filter(Boolean).length} ops permissions`} />
                </Box>
              </Box>
            </Grid>
          ) : null}
        </Grid>
      </CRUDModal>

      {/* Send Invite Modal */}
                        <CRUDModal
              open={inviteModalOpen}
              onClose={(reason) => {
                setInviteModalOpen(false)
                if (isCrudModalHardDismiss(reason)) {
                  const __workspaceOnClose = () => setInviteModalOpen(false)
                  if (typeof __workspaceOnClose === "function") {
                    __workspaceOnClose(reason)
                  }
                }
              }}
              workspaceFormShortcut={{
                crudEntity: "adminStaffModal2",
                crudMode: "create",
              }}
              title="Send Invite"
              subtitle={inviteTarget ? `${displayName(inviteTarget)} (${inviteTarget.email})` : undefined}
              icon={<SendIcon />}
              mode="create"
              onSave={async (...args) => {
                const __workspaceOnSave = createInvite
                if (typeof __workspaceOnSave !== "function") return undefined
                const result = await __workspaceOnSave(...args)
                removeWorkspaceFormDraft(location.pathname, {
                  crudEntity: "adminStaffModal2",
                  crudMode: "create",
                })
                return result
              }}
              saveButtonText={inviteBusy ? "Sending…" : "Send Invite"}
            >
        <Box sx={{ p: 0 }}>
          <Alert severity="info" sx={{ mb: 2 }}>
            This will generate an invite link. When the employee clicks it and signs in (or creates an account), their account will be linked with admin access.
          </Alert>

          {inviteTarget ? (
            <Box sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1.5, mb: 2 }}>
              <Typography variant="caption" color="text.secondary">
                Access
              </Typography>
              <Typography fontWeight={700}>
                {inviteTarget.accountType === "owner" ? "Owner" : inviteTarget.position || "— No Position —"}
              </Typography>
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mt: 0.75 }}>
                <Chip size="small" label={`${Object.values(inviteTarget.pages || {}).filter(Boolean).length} admin pages`} />
                <Chip size="small" label={`${Object.values(inviteTarget.opsPerms || {}).filter(Boolean).length} ops permissions`} />
              </Box>
              {inviteTarget.accountType !== "owner" && !inviteTarget.positionId ? (
                <Alert severity="warning" sx={{ mt: 1.5 }}>
                  This employee doesn't have a position assigned. They will be invited with no admin page access. Assign a position first to grant permissions.
                </Alert>
              ) : null}
            </Box>
          ) : null}

          {inviteLink ? (
            <Alert
              severity="success"
              sx={{ mt: 2 }}
              action={
                <IconButton size="small" onClick={() => void copyToClipboard(inviteLink)}>
                  <CopyIcon fontSize="small" />
                </IconButton>
              }
            >
              <Typography variant="body2" sx={{ wordBreak: "break-all" }}>
                {inviteLink}
              </Typography>
            </Alert>
          ) : null}
        </Box>
      </CRUDModal>

      {/* Invite Owner Modal */}
      <CRUDModal
        open={ownerInviteOpen}
        onClose={() => setOwnerInviteOpen(false)}
        workspaceFormShortcut={{
          crudEntity: "adminStaffOwnerInvite",
          crudMode: "create",
        }}
        title="Invite Owner"
        icon={<PersonAddIcon />}
        mode="create"
        onSave={async () => {
          await createOwnerInvite();
          removeWorkspaceFormDraft(location.pathname, {
            crudEntity: "adminStaffOwnerInvite",
            crudMode: "create",
          });
        }}
        saveButtonText={ownerInviteBusy ? "Sending..." : "Send Invite"}
      >
        <Box sx={{ p: 0 }}>
          <Alert severity="warning" sx={{ mb: 2 }}>
            Owners receive full admin page access, every ops permission, and super-admin access after claiming the invite.
          </Alert>
          <TextField
            label="Owner Email"
            type="email"
            fullWidth
            value={ownerInviteEmail}
            onChange={(e) => setOwnerInviteEmail(e.target.value)}
          />
          {ownerInviteLink ? (
            <Alert
              severity="success"
              sx={{ mt: 2 }}
              action={
                <IconButton size="small" onClick={() => void copyToClipboard(ownerInviteLink)}>
                  <CopyIcon fontSize="small" />
                </IconButton>
              }
            >
              <Typography variant="body2" sx={{ wordBreak: "break-all" }}>
                {ownerInviteLink}
              </Typography>
            </Alert>
          ) : null}
        </Box>
      </CRUDModal>
    </AdminPageShell>
  );
}
