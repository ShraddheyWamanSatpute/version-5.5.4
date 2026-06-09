function escapeHtml(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")
}

export type ExpiryLabelPrintRow = { name: string; expiry: string; lot: string; barcode: string }

/** Stored yyyy-MM-dd → dd/MM/yyyy for labels and previews. */
export function formatStoredYmdAsDdMmYyyy(ymd: string): string {
  const raw = String(ymd || "").trim().slice(0, 10)
  if (!raw) return "—"
  if (raw.length < 10) return raw
  const [y, m, day] = raw.split("-")
  if (!y || !m || !day) return "—"
  return `${day.padStart(2, "0")}/${m.padStart(2, "0")}/${y}`
}

export type BarcodeLabelPrintRow = { name: string; barcode: string; format: string }

export function buildExpiryLabelPrintHtml(labels: ExpiryLabelPrintRow[], options?: { autoPrint?: boolean }): string {
  const script = options?.autoPrint ? `<script>window.onload=function(){window.print();};<\/script>` : ""
  const cells = labels
    .map(
      (l) => `<div class="label">
          <div class="name">${escapeHtml(l.name)}</div>
          <div class="meta">EXP: ${escapeHtml(l.expiry ? formatStoredYmdAsDdMmYyyy(l.expiry) : "—")}</div>
          <div class="meta">LOT: ${escapeHtml(l.lot || "—")}</div>
          <div class="barcode">${escapeHtml(l.barcode || "")}</div>
        </div>`,
    )
    .join("")
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Labels</title>
  <style>
    @page { margin: 6mm; }
    body { font-family: Arial, sans-serif; margin: 0; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6mm; }
    .label { border: 1px solid #000; padding: 4mm; height: 35mm; }
    .name { font-size: 12pt; font-weight: 700; line-height: 1.1; }
    .meta { margin-top: 2mm; font-size: 9pt; }
    .barcode { margin-top: 2mm; font-size: 10pt; letter-spacing: 0.5px; }
  </style>
</head>
<body>
  <div class="grid">
    ${cells}
  </div>
  ${script}
</body>
</html>`
}

export function buildBarcodeLabelPrintHtml(labels: BarcodeLabelPrintRow[], options?: { autoPrint?: boolean }): string {
  const script = options?.autoPrint ? `<script>window.onload=function(){window.print();};<\/script>` : ""
  const cells = labels
    .map(
      (l) => `<div class="label">
          <div class="name">${escapeHtml(l.name)}</div>
          <div class="meta">Format: ${escapeHtml(l.format || "auto")}</div>
          <div class="barcode">${escapeHtml(l.barcode || "")}</div>
        </div>`,
    )
    .join("")
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Labels</title>
  <style>
    @page { margin: 6mm; }
    body { font-family: Arial, sans-serif; margin: 0; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6mm; }
    .label { border: 1px solid #000; padding: 4mm; height: 34mm; }
    .name { font-size: 12pt; font-weight: 700; line-height: 1.1; }
    .meta { margin-top: 2mm; font-size: 8.5pt; color: #333; }
    .barcode { margin-top: 2mm; font-size: 10pt; letter-spacing: 0.5px; }
  </style>
</head>
<body>
  <div class="grid">
    ${cells}
  </div>
  ${script}
</body>
</html>`
}

/** Opens a minimal iframe, writes HTML, and triggers the browser print dialog. */
export function printLabelHtmlDocument(html: string): void {
  const iframe = document.createElement("iframe")
  iframe.setAttribute("aria-hidden", "true")
  iframe.setAttribute("title", "Print labels")
  Object.assign(iframe.style, {
    position: "fixed",
    right: "0",
    bottom: "0",
    width: "0",
    height: "0",
    border: "0",
    opacity: "0",
    pointerEvents: "none",
  })
  document.body.appendChild(iframe)
  const win = iframe.contentWindow
  const doc = iframe.contentDocument
  if (!win || !doc) {
    try {
      document.body.removeChild(iframe)
    } catch {
      // ignore
    }
    return
  }

  let printed = false
  const runPrint = () => {
    if (printed) return
    printed = true
    try {
      win.focus()
      win.print()
    } catch {
      // ignore
    }
    setTimeout(() => {
      try {
        document.body.removeChild(iframe)
      } catch {
        // ignore
      }
    }, 1000)
  }

  iframe.onload = runPrint
  doc.open()
  doc.write(html)
  doc.close()
  if (doc.readyState === "complete") {
    queueMicrotask(runPrint)
  }
}
