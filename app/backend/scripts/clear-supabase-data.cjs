#!/usr/bin/env node
/**
 * Truncate all public app tables (fresh Supabase before RTDB import).
 * Uses Supabase CLI against the linked project.
 *
 * Usage:
 *   node app/backend/scripts/clear-supabase-data.cjs
 *   node app/backend/scripts/clear-supabase-data.cjs --dry-run
 */

const fs = require("fs")
const path = require("path")
const { execSync } = require("child_process")

const DRY_RUN = process.argv.includes("--dry-run")
const repoRoot = path.join(__dirname, "../../..")

const SQL = `
DO $$
DECLARE
  tables text;
BEGIN
  SELECT string_agg(format('%I.%I', schemaname, tablename), ', ')
  INTO tables
  FROM pg_tables
  WHERE schemaname = 'public';

  IF tables IS NOT NULL THEN
    EXECUTE 'TRUNCATE TABLE ' || tables || ' RESTART IDENTITY CASCADE';
  END IF;
END $$;
`

const sqlPath = path.join(repoRoot, "supabase", ".temp", "truncate-public.sql")
fs.mkdirSync(path.dirname(sqlPath), { recursive: true })
fs.writeFileSync(sqlPath, SQL.trim() + "\n", "utf8")

console.log("════════════════════════════════════════════════════════════")
console.log("  Clear Supabase public schema (TRUNCATE … CASCADE)")
console.log("════════════════════════════════════════════════════════════")

if (DRY_RUN) {
  console.log("[DRY] Would run:", sqlPath)
  process.exit(0)
}

try {
  execSync(`npx supabase db query --linked -f "${sqlPath}"`, {
    cwd: repoRoot,
    stdio: "inherit",
    shell: true,
  })
  console.log("✓ All public tables truncated")
} catch (e) {
  console.error("✗ Truncate failed:", e.message)
  process.exit(1)
}
