// Unit tests for the pure authorization helpers.
// Run from supabase/functions/:  deno test _shared/authz_test.ts
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts"
import {
  readAuthzMode,
  firstCompanyId,
  isSelfUserScoped,
  isMissingTableError,
  isSiteInviteUsable,
  isEmployeeJoinCodeUsable,
} from "./authz.ts"

const NOW = 1_000_000

const envFrom = (v: string | undefined) => (k: string) => (k === "OPS_AUTHZ_ENFORCE" ? v : undefined)

Deno.test("readAuthzMode defaults to log when unset/blank/unknown", () => {
  assertEquals(readAuthzMode(envFrom(undefined)), "log")
  assertEquals(readAuthzMode(envFrom("")), "log")
  assertEquals(readAuthzMode(envFrom("whatever")), "log")
})

Deno.test("readAuthzMode parses on/off variants case-insensitively", () => {
  for (const v of ["on", "ON", "enforce", "true", "1"]) assertEquals(readAuthzMode(envFrom(v)), "on")
  for (const v of ["off", "OFF", "disabled", "false", "0"]) assertEquals(readAuthzMode(envFrom(v)), "off")
  assertEquals(readAuthzMode(envFrom("log")), "log")
})

Deno.test("firstCompanyId returns first non-empty trimmed candidate", () => {
  assertEquals(firstCompanyId(null, undefined, "", "  ", "c123"), "c123")
  assertEquals(firstCompanyId("  abc  ", "def"), "abc")
  assertEquals(firstCompanyId(null, undefined, ""), null)
  assertEquals(firstCompanyId(), null)
})

Deno.test("isSelfUserScoped: own user with no company scope is self", () => {
  assertEquals(
    isSelfUserScoped({ uid: "u1", companyId: null, requestUserId: "u1" }),
    true,
  )
})

Deno.test("isSelfUserScoped: own user row id on a user-scoped table is self", () => {
  assertEquals(
    isSelfUserScoped({ uid: "u1", companyId: null, rowId: "u1", userScopedTable: true }),
    true,
  )
  // rowId match only counts when the table is user-scoped
  assertEquals(
    isSelfUserScoped({ uid: "u1", companyId: null, rowId: "u1", userScopedTable: false }),
    false,
  )
})

Deno.test("isSelfUserScoped: a resolvable company scope always wins (no bypass)", () => {
  // userId=self + a company scope present => NOT self-scoped => company gate applies
  assertEquals(
    isSelfUserScoped({ uid: "u1", companyId: "victimCo", requestUserId: "u1" }),
    false,
  )
})

Deno.test("isSelfUserScoped: another user's id is never self", () => {
  assertEquals(isSelfUserScoped({ uid: "u1", companyId: null, requestUserId: "u2" }), false)
  assertEquals(isSelfUserScoped({ uid: "", companyId: null, requestUserId: "" }), false)
})

Deno.test("isSiteInviteUsable: valid pending invite for the company", () => {
  assertEquals(isSiteInviteUsable({ company_id: "c1", status: "pending", expires_at: NOW + 1000 }, "c1", NOW), true)
  // empty status counts as pending
  assertEquals(isSiteInviteUsable({ company_id: "c1", expires_at: NOW + 1000 }, "c1", NOW), true)
  // no expiry => no expiry check
  assertEquals(isSiteInviteUsable({ company_id: "c1", status: "pending" }, "c1", NOW), true)
})

Deno.test("isSiteInviteUsable: rejects wrong company, expired, or consumed", () => {
  assertEquals(isSiteInviteUsable({ company_id: "other", status: "pending" }, "c1", NOW), false)
  assertEquals(isSiteInviteUsable({ company_id: "c1", status: "pending", expires_at: NOW - 1 }, "c1", NOW), false)
  assertEquals(isSiteInviteUsable({ company_id: "c1", status: "accepted" }, "c1", NOW), false)
  assertEquals(isSiteInviteUsable(null, "c1", NOW), false)
  assertEquals(isSiteInviteUsable({ company_id: "c1", status: "pending" }, "", NOW), false)
})

Deno.test("isEmployeeJoinCodeUsable: valid non-revoked code for the company", () => {
  assertEquals(isEmployeeJoinCodeUsable({ company_id: "c1", expires_at: NOW + 1000 }, "c1", NOW), true)
  assertEquals(isEmployeeJoinCodeUsable({ company_id: "c1" }, "c1", NOW), true)
})

Deno.test("isEmployeeJoinCodeUsable: rejects wrong company, revoked, or expired", () => {
  assertEquals(isEmployeeJoinCodeUsable({ company_id: "other" }, "c1", NOW), false)
  assertEquals(isEmployeeJoinCodeUsable({ company_id: "c1", revoked: true }, "c1", NOW), false)
  assertEquals(isEmployeeJoinCodeUsable({ company_id: "c1", expires_at: NOW - 1 }, "c1", NOW), false)
  assertEquals(isEmployeeJoinCodeUsable(null, "c1", NOW), false)
})

Deno.test("isMissingTableError recognizes PostgREST/PG codes and messages", () => {
  assertEquals(isMissingTableError({ code: "PGRST205" }), true)
  assertEquals(isMissingTableError({ code: "42P01" }), true)
  assertEquals(isMissingTableError({ message: 'relation "x" does not exist' }), true)
  assertEquals(isMissingTableError({ message: "Could not find the table" }), true)
  assertEquals(isMissingTableError({ message: "permission denied" }), false)
  assertEquals(isMissingTableError(null), false)
})
