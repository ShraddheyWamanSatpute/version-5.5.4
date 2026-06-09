#!/usr/bin/env node
/* eslint-disable no-console */
const fs = require("node:fs")
const path = require("node:path")
const { spawnSync } = require("node:child_process")

const repoRoot = path.resolve(__dirname, "..")

/** Legacy per-section outputs (vite.config.ts base=/App etc.) — must not be deployed. */
function removeLegacySectionDirs() {
  for (const dir of ["App", "Admin", "ESS"]) {
    const target = path.join(repoRoot, "dist", dir)
    if (!fs.existsSync(target)) continue
    fs.rmSync(target, { recursive: true, force: true })
    console.log(`Removed legacy dist/${dir}`)
  }
}

function cleanDist() {
  const dist = path.join(repoRoot, "dist")
  if (!fs.existsSync(dist)) return
  fs.rmSync(dist, { recursive: true, force: true })
  console.log("Cleaned dist/")
}

function run(cmd, args) {
  const isWin = process.platform === "win32"
  console.log(`\n$ ${[cmd, ...args].join(" ")}`)
  // On Windows, calling `.cmd` shims via spawnSync(shell:false) can error with EINVAL in some setups.
  // Use cmd.exe explicitly for stability.
  const quote = (s) => (/[ \t"]/g.test(s) ? `"${String(s).replaceAll('"', '\\"')}"` : String(s))
  const res = isWin
    ? spawnSync("cmd.exe", ["/d", "/s", "/c", [cmd, ...args].map(quote).join(" ")], { stdio: "inherit", shell: false })
    : spawnSync(cmd, args, { stdio: "inherit", shell: false })
  if (res.error) {
    console.error(`\nFailed to run: ${cmd}`)
    console.error(res.error)
    process.exit(1)
  }
  if (res.status !== 0) process.exit(res.status ?? 1)
}

const argv = process.argv.slice(2)
if (argv.includes("--help") || argv.includes("-h")) {
  console.log(`
Usage:
  npm run deploy:test
  npm run deploy:live

Options:
  --test           Deploy to Firebase project alias "test" (default)
  --live           Deploy to Firebase project alias "live"
  --root-config    Use repo-root firebase.json instead of app/firebase.json
`)
  process.exit(0)
}
const project = argv.includes("--live") ? "live" : "test"
// Use repo-root firebase.json since it defines hosting targets (test/live).
const cfg = "firebase.json"

// One unified build (same as `npm run dev`). Multiple sequential section builds
// stomp the same dist/assets with incompatible manualChunks (react in vendor vs
// react-*.js), which breaks hard refresh on /App/* ("Od is not a function").
cleanDist()
run("npx", ["vite", "build", "--config", "vite.config.root.mjs"])
run("node", ["app/backend/scripts/write-version.cjs"])
removeLegacySectionDirs()

// Deploy hosting only (no Firebase Functions / DB).
run("npx", ["firebase-tools@latest", "deploy", "--project", project, "--config", cfg, "--only", `hosting:${project}`])

console.log(`\nDone. Firebase Hosting deployed (${project}).`)

