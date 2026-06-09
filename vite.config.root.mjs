import { defineConfig, loadEnv } from "vite"
import react from "@vitejs/plugin-react"
import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const resolveMuiEsmDeepImport = (source) => {
  const match = source.match(/^@mui\/(system|utils)\/(.+)$/)
  if (!match || source.includes("/esm/")) return null

  const [, packageName, rawSubpath] = match
  const subpath = rawSubpath.replace(/\.js$/, "")
  const basePath = path.resolve(__dirname, `node_modules/@mui/${packageName}/esm`, subpath)
  const filePath = `${basePath}.js`
  if (fs.existsSync(filePath)) return filePath

  const indexPath = path.join(basePath, "index.js")
  return fs.existsSync(indexPath) ? indexPath : null
}

const resolveMuiXInternalsEsmDeepImport = (source) => {
  const match = source.match(/^@mui\/x-internals\/(.+)$/)
  if (!match || source.includes("/esm/")) return null

  const [, rawSubpath] = match
  const subpath = rawSubpath.replace(/\.js$/, "")
  const basePath = path.resolve(__dirname, "node_modules/@mui/x-internals/esm", subpath)
  const filePath = `${basePath}.js`
  if (fs.existsSync(filePath)) return filePath

  const indexPath = path.join(basePath, "index.js")
  return fs.existsSync(indexPath) ? indexPath : null
}

const resolveDateFnsEsmDeepImport = (source) => {
  if (!source.startsWith("date-fns/") || source.startsWith("date-fns/esm/")) return null

  const subpath = source.replace(/^date-fns\//, "").replace(/\.js$/, "")
  const basePath = path.resolve(__dirname, "node_modules/date-fns/esm", subpath)
  const filePath = `${basePath}.js`
  if (fs.existsSync(filePath)) return filePath

  const indexPath = path.join(basePath, "index.js")
  return fs.existsSync(indexPath) ? indexPath : null
}

const useSyncExternalStoreShimPath = path.resolve(
  __dirname,
  "app/frontend/vendor/useSyncExternalStoreShim.ts",
)
const useSyncExternalStoreWithSelectorShimPath = path.resolve(
  __dirname,
  "app/frontend/vendor/useSyncExternalStoreWithSelectorShim.ts",
)

const muiEsmDeepImportPlugin = () => ({
  name: "esm-deep-imports",
  enforce: "pre",
  resolveId(source) {
    return (
      resolveMuiEsmDeepImport(source) ||
      resolveMuiXInternalsEsmDeepImport(source) ||
      resolveDateFnsEsmDeepImport(source)
    )
  },
})

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "")
  void env

  return {
    plugins: [muiEsmDeepImportPlugin(), react()],
    server: {
      port: 5173,
      host: true,
    },
    optimizeDeps: {
      include: [
        "react",
        "react-dom",
        "react-dom/client",
        "react/jsx-runtime",
        "react-router-dom",
        "scheduler",
        "prop-types",
        "react-is",
        "use-sync-external-store",
        "use-sync-external-store/shim",
        "use-sync-external-store/with-selector",
        "@emotion/react",
        "@emotion/styled",
        "@mui/material",
        "@mui/material/styles",
        "@mui/system",
        "@mui/system/colorManipulator",
        "@mui/system/createStyled",
        "@mui/utils",
        "@mui/utils/clamp",
        "@mui/utils/formatMuiErrorMessage",
        "@mui/private-theming",
        "@mui/styled-engine",
        "@mui/icons-material",
        "date-fns",
        "dayjs",
        "react-rnd",
        "react-draggable",
        "react-resizable",
        "react-chartjs-2",
        "chart.js",
        "recharts",
        "firebase/app",
        "firebase/auth",
        "firebase/firestore",
        "firebase/database",
        "firebase/storage",
        "firebase/functions",
        "firebase/analytics",
        "firebase/ai",
      ],
      exclude: [
        // Keep MUI X out of Vite's dev prebundle; prebundling can split it from
        // MUI styled-engine initialisation and break styled() at runtime.
        "@mui/x-data-grid",
        "@mui/x-date-pickers",
      ],
    },
    resolve: {
      dedupe: [
        "react",
        "react-dom",
        "scheduler",
        "firebase",
        "@firebase/app",
        "@firebase/component",
        "@firebase/util",
        "@emotion/react",
        "@emotion/styled",
        "@mui/material",
        "@mui/system",
        "@mui/base",
        "@mui/utils",
        "@mui/icons-material",
        "@mui/x-data-grid",
        "@mui/x-date-pickers",
        "@mui/x-internals",
        "@mui/private-theming",
        "@mui/styled-engine",
      ],
      alias: [
        {
          find: /^@\/(.*)$/,
          replacement: path.resolve(__dirname, "./yourstop/frontend/src/$1"),
        },
        {
          find: "use-sync-external-store/shim/with-selector",
          replacement: useSyncExternalStoreWithSelectorShimPath,
        },
        {
          find: "use-sync-external-store/shim",
          replacement: useSyncExternalStoreShimPath,
        },
        {
          find: "@",
          replacement: path.resolve(__dirname, "./app"),
        },
      ],
    },
    build: {
      outDir: "dist",
      emptyOutDir: true,
      chunkSizeWarningLimit: 1500,
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, "index.html"),
        },
        onwarn(warning, warn) {
          if (warning.code === "CHUNK_SIZE_LIMIT" || warning.code === "DYNAMIC_IMPORT_CONFLICT") return
          warn(warning)
        },
        output: {
          // Avoid a dedicated "react" + catch-all "vendor" split: it creates Rollup
          // circular chunks (vendor <-> react) and runtime CJS errors
          // ("Cannot set properties of undefined (setting 'exports')").
          // Keep only isolated heavy libs + single Firebase chunk (SDK registry).
          manualChunks(id) {
            if (id.includes("adminDemoCompany.ts") && !id.includes("adminDemoCompanyMeta")) {
              return "admin-demo-data"
            }
            if (!id.includes("node_modules")) return undefined
            if (id.includes("jspdf")) return "jspdf"
            if (id.includes("xlsx")) return "xlsx"
            if (id.includes("html2canvas")) return "html2canvas"
            if (id.includes("firebase") || id.includes("@firebase/")) return "firebase-all"
            return undefined
          },
        },
      },
    },
    define: {
      "process.env.BUILD_SECTION": JSON.stringify("root"),
    },
  }
})
