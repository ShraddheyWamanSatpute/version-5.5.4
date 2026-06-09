import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const resolveMuiEsmDeepImport = (source: string): string | null => {
  const match = source.match(/^@mui\/(system|utils)\/(.+)$/)
  if (!match || source.includes('/esm/')) return null

  const [, packageName, rawSubpath] = match
  const subpath = rawSubpath.replace(/\.js$/, '')
  const basePath = path.resolve(__dirname, `node_modules/@mui/${packageName}/esm`, subpath)
  const filePath = `${basePath}.js`
  if (fs.existsSync(filePath)) return filePath

  const indexPath = path.join(basePath, 'index.js')
  return fs.existsSync(indexPath) ? indexPath : null
}

const resolveMuiXInternalsEsmDeepImport = (source: string): string | null => {
  const match = source.match(/^@mui\/x-internals\/(.+)$/)
  if (!match || source.includes('/esm/')) return null

  const [, rawSubpath] = match
  const subpath = rawSubpath.replace(/\.js$/, '')
  const basePath = path.resolve(__dirname, 'node_modules/@mui/x-internals/esm', subpath)
  const filePath = `${basePath}.js`
  if (fs.existsSync(filePath)) return filePath

  const indexPath = path.join(basePath, 'index.js')
  return fs.existsSync(indexPath) ? indexPath : null
}

const resolveDateFnsEsmDeepImport = (source: string): string | null => {
  if (!source.startsWith('date-fns/') || source.startsWith('date-fns/esm/')) return null

  const subpath = source.replace(/^date-fns\//, '').replace(/\.js$/, '')
  const basePath = path.resolve(__dirname, 'node_modules/date-fns/esm', subpath)
  const filePath = `${basePath}.js`
  if (fs.existsSync(filePath)) return filePath

  const indexPath = path.join(basePath, 'index.js')
  return fs.existsSync(indexPath) ? indexPath : null
}

const useSyncExternalStoreShimPath = path.resolve(
  __dirname,
  'app/frontend/vendor/useSyncExternalStoreShim.ts',
)
const useSyncExternalStoreWithSelectorShimPath = path.resolve(
  __dirname,
  'app/frontend/vendor/useSyncExternalStoreWithSelectorShim.ts',
)

const muiEsmDeepImportPlugin = () => ({
  name: 'esm-deep-imports',
  enforce: 'pre' as const,
  resolveId(source: string) {
    return (
      resolveMuiEsmDeepImport(source) ||
      resolveMuiXInternalsEsmDeepImport(source) ||
      resolveDateFnsEsmDeepImport(source)
    )
  },
})

// Vite config for building App section (/App routes)
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "")

  return {
    plugins: [muiEsmDeepImportPlugin(), react()],
    server: {
    },
    optimizeDeps: {
      // Ensure Firebase subpath imports are pre-bundled consistently in dev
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
        // Vite's dev prebundle can split MUI X from MUI styled-engine in a way
        // that leaves @mui/material/styles styled uninitialised at runtime.
        "@mui/x-data-grid",
        "@mui/x-date-pickers",
      ],
    },
    resolve: {
      // Prevent multiple Firebase copies across chunks
      // Also dedupe MUI/Emotion to ensure ThemeProvider + useTheme share the same context
      // (prevents falling back to default MUI blue when multiple copies are bundled in dev).
      dedupe: [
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
        // YourStop @/ alias
        {
          find: /^@\/(.*)$/,
          replacement: path.resolve(__dirname, './yourstop/frontend/src/$1'),
        },
        {
          find: 'use-sync-external-store/shim/with-selector',
          replacement: useSyncExternalStoreWithSelectorShimPath,
        },
        {
          find: 'use-sync-external-store/shim',
          replacement: useSyncExternalStoreShimPath,
        },
        // General @/ alias for main app
        { 
          find: '@', 
          replacement: path.resolve(__dirname, './app') 
        },
      ],
    },
    build: {
      outDir: 'dist',
      emptyOutDir: false, // Don't clear dist, as other sections may be there
      // This is a warning threshold only (in kB); large lazy chunks may still exist.
      chunkSizeWarningLimit: 1500,
      rollupOptions: {
        input: {
          app: path.resolve(__dirname, 'index.html'),
        },
        onwarn(warning, warn) {
          // Keep build output clean; we already control chunking intentionally.
          if (warning.code === 'CHUNK_SIZE_LIMIT' || warning.code === 'DYNAMIC_IMPORT_CONFLICT') return
          warn(warning)
        },
        output: {
          manualChunks(id) {
            // Heavy admin-demo seeded dataset. Pin it to its own chunk so it
            // can be dynamically imported once a platform admin actually opens
            // the demo tenant — production users never download it.
            if (id.includes("adminDemoCompany.ts") && !id.includes("adminDemoCompanyMeta")) {
              return "admin-demo-data"
            }

            if (!id.includes("node_modules")) return undefined

          // Heavy, optional export libs
          if (id.includes("jspdf")) return "jspdf"
          if (id.includes("xlsx")) return "xlsx"
          if (id.includes("html2canvas")) return "html2canvas"
          if (id.includes("pdfjs-dist")) return "pdfjs"

          // Framework / router — keep scheduler + use-sync-external-store with React
          // Framework/runtime libs stay in vendor to avoid circular manual chunks.
          if (
            id.includes("/react/") ||
            id.includes("/react-dom/") ||
            id.includes("/scheduler/") ||
            id.includes("/use-sync-external-store/") ||
            id.includes("loose-envify") ||
            id.includes("object-assign")
          ) {
            return "vendor"
          }
          if (id.includes("react-router")) return "router"

          // CRITICAL: Keep ALL Firebase code in ONE chunk.
          // Splitting Firebase across chunks can lead to "Service X is not available"
          // when different chunks load different registries.
          if (id.includes("firebase") || id.includes("@firebase/")) return "firebase-all"

          // UI libraries
          // Keep MUI core/system/styled-engine/private-theming and Emotion in vendor.
          // Splitting these from vendor created a production cycle:
          // vendor -> mui-system/mui -> vendor, which could leave React undefined
          // for early MUI helper chunks on deployed builds.
          if (id.includes("@mui/icons-material")) return "mui-icons"
          if (id.includes("@mui/x-date-pickers")) return "mui-x-date-pickers"
          if (id.includes("@mui/x-")) return "mui-x"
          if (id.includes("@mui/") || id.includes("@emotion/")) return "vendor"

          // Date libs
          if (id.includes("date-fns")) return "date-fns"
          if (id.includes("dayjs")) return "dayjs"
          if (id.includes("moment")) return "moment"

          // Charts / editors / misc heavy deps
          // IMPORTANT: Do NOT force recharts/d3 into a dedicated chunk (can contribute to circular deps).
          if (id.includes("monaco-editor")) return "monaco"

          // Other heavy UI/libs that often end up in the leftover vendor chunk
          if (id.includes("emoji-picker-react")) return "emoji-picker"
          if (id.includes("chart.js") || id.includes("/chartjs-") || id.includes("@kurkle/color")) return "chartjs"
          if (id.includes("react-color") || id.includes("react-colorful") || id.includes("tinycolor")) return "color"
          if (id.includes("@floating-ui/") || id.includes("/floating-ui/")) return "floating-ui"
          if (id.includes("@popperjs/") || id.includes("/popperjs/")) return "popper"

          // Other top-level deps
          if (id.includes("@chakra-ui/") || id.includes("/chakra-ui/")) return "chakra"
          if (id.includes("framer-motion")) return "framer"
          if (id.includes("react-big-calendar")) return "calendar"
          if (id.includes("lucide-react")) return "lucide"
          if (id.includes("qrcode.react") || id.includes("qrcode")) return "qrcode"

            return "vendor"
          },
        },
      },
    },
    define: {
      'process.env.BUILD_SECTION': JSON.stringify('app'),
    },
  }
})
