#!/usr/bin/env node
/* eslint-disable no-console */
const fs = require("node:fs")
const path = require("node:path")
const { spawnSync } = require("node:child_process")

const FUNCTIONS_DIR = path.join(__dirname, "..", "supabase", "functions")

/** Functions that use Supabase JWT verification (not Firebase header auth). */
const NO_VERIFY_JWT_OVERRIDES = {
  "lead-capture": false,
}

function discoverEdgeFunctions() {
  if (!fs.existsSync(FUNCTIONS_DIR)) return []
  return fs
    .readdirSync(FUNCTIONS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== "_shared")
    .filter((d) => fs.existsSync(path.join(FUNCTIONS_DIR, d.name, "index.ts")))
    .map((d) => ({
      name: d.name,
      noVerifyJwt: NO_VERIFY_JWT_OVERRIDES[d.name] ?? true,
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

function run(cmd, args, opts = {}) {
  const isWin = process.platform === "win32"
  const effectiveCmd = isWin && (cmd === "npm" || cmd === "npx") ? `${cmd}.cmd` : cmd
  const pretty = [cmd, ...args].join(" ")
  console.log(`\n$ ${pretty}`)
  // On Windows, npx.cmd must run with shell so child processes resolve correctly.
  const res = spawnSync(effectiveCmd, args, {
    stdio: "inherit",
    shell: isWin,
    ...opts,
  })
  if (res.status !== 0) process.exit(res.status ?? 1)
}

const argv = new Set(process.argv.slice(2))
if (argv.has("--help") || argv.has("-h")) {
  console.log(`
Usage:
  npm run deploy              # deploy Edge Functions
  npm run deploy:db           # apply DB migrations
  npm run deploy:full         # build + secrets + db + deploy

Options:
  --build     Build frontends before deploying (hosting is external)
  --secrets   Set Supabase Edge Function secrets from supabase/functions/env.edge.example
  --no-fns    Skip function deploys
  --db        Run supabase db push --linked

Note: \`lightspeed-k\` is included in default Edge deploys. For secrets, also see
  supabase/functions/env.lightspeed-k.example and supabase/scripts/deploy-lightspeed-k.ps1
`)
  process.exit(0)
}

const shouldBuild = argv.has("--build")
const shouldSetSecrets = argv.has("--secrets")
const shouldDb = argv.has("--db")
const skipFns = argv.has("--no-fns")

// Discover every folder under supabase/functions with index.ts (except _shared).
// Most functions use Firebase auth via `x-firebase-authorization` and need --no-verify-jwt.
const EDGE_FUNCTIONS = discoverEdgeFunctions()

if (shouldBuild) {
  // Build outputs (static hosting is still external to Supabase).
  // IMPORTANT (Windows): do NOT call npm build scripts because postbuild runs
  // `sync-hosting-dist.cjs` which can intermittently lock on Windows.
  run("npx", ["vite", "build", "--config", "vite.config.main-site.ts"])
  run("npx", ["vite", "build", "--config", "vite.config.app.ts"])
  run("npx", ["vite", "build", "--config", "vite.config.admin.ts"])
  run("npx", ["vite", "build", "--config", "vite.config.mobile.ts"])
}

// Apply DB migrations
if (shouldDb) run("npx", ["supabase", "db", "push", "--linked"])

// Set Edge secrets from example env file (optional)
if (shouldSetSecrets) {
  run("npx", ["supabase", "secrets", "set", "--env-file", "supabase/functions/env.edge.example"])
}

// Deploy Edge Functions
if (!skipFns) {
  if (EDGE_FUNCTIONS.length === 0) {
    console.error("\nNo Edge Functions found under supabase/functions/")
    process.exit(1)
  }
  console.log(`\nDeploying ${EDGE_FUNCTIONS.length} Edge Functions:`)
  console.log(EDGE_FUNCTIONS.map((f) => f.name).join(", "))
  for (const fn of EDGE_FUNCTIONS) {
    const args = ["supabase", "functions", "deploy", fn.name]
    if (fn.noVerifyJwt) args.push("--no-verify-jwt")
    run("npx", args)
  }
}

console.log("\nDone. Supabase DB + Edge Functions deployed.")

