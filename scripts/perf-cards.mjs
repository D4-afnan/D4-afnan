// Turns two Lighthouse JSON reports (mobile + desktop) into three animated SVG
// cards for the profile README, and appends today's scores to history.json.
//
// usage: node scripts/perf-cards.mjs <mobile.json> <desktop.json> <history.json|-> <outDir>
//
// No dependencies on purpose: the workflow runs it straight after Lighthouse.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'

const [mobileFile, desktopFile, historyFile, outDir] = process.argv.slice(2)
mkdirSync(outDir, { recursive: true })

const SITE = 'contentstudio.io'
const GREEN = '#39d353'
const ORANGE = '#d29922'
const RED = '#f85149'
const MUTED = '#8b949e'

const mobile = JSON.parse(readFileSync(mobileFile, 'utf8'))
const desktop = JSON.parse(readFileSync(desktopFile, 'utf8'))
const today = new Date().toISOString().slice(0, 10)

const CATEGORIES = [
  ['performance', 'Performance'],
  ['accessibility', 'Accessibility'],
  ['best-practices', 'Best Practices'],
  ['seo', 'SEO'],
]
const score = (lhr, key) => Math.round((lhr.categories[key]?.score ?? 0) * 100)
const scoreColor = (s) => (s >= 90 ? GREEN : s >= 50 ? ORANGE : RED)

const BASE_STYLE = `
    text { font-family: ui-sans-serif, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif; }
    .h { fill: #e6edf3; font-size: 20px; font-weight: 700; }
    .s { fill: ${MUTED}; font-size: 13px; }
    .lbl { fill: #c9d1d9; font-size: 14px; font-weight: 600; }
    .fade { opacity: 0; animation: show .6s ease forwards; }
    .frame { animation: glow 4s ease-in-out infinite; }
    @keyframes show { to { opacity: 1; } }
    @keyframes glow { 50% { stroke-opacity: .35; } }`
const REDUCED = `
    @media (prefers-reduced-motion: reduce) {
      * { animation: none !important; }
      .fade { opacity: 1; }
      .ping { opacity: 0; }
      [style*="--to"] { stroke-dashoffset: var(--to) !important; }
      [style*="scaleX(0)"] { transform: none !important; }
      path[pathLength] { stroke-dashoffset: 0 !important; }
    }`
const frame = (w, h) => `
  <defs>
    <linearGradient id="edge" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${GREEN}"/><stop offset="1" stop-color="#0e4429"/>
    </linearGradient>
  </defs>
  <rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="14" fill="#0d1117"/>
  <rect class="frame" x="2" y="2" width="${w - 4}" height="${h - 4}" rx="14" fill="none" stroke="url(#edge)" stroke-width="2"/>`

// ── 1. Lighthouse category gauges ──────────────────────────────────────────
function scoresCard() {
  const W = 820, H = 300, R = 32, C = 2 * Math.PI * R
  const cols = [260, 400, 540, 680]
  const rows = [
    ['📱 Mobile', mobile, 145],
    ['🖥️ Desktop', desktop, 240],
  ]
  let body = ''
  CATEGORIES.forEach(([, name], i) => {
    body += `<text class="lbl" x="${cols[i]}" y="96" text-anchor="middle">${name}</text>`
  })
  rows.forEach(([label, lhr, y], r) => {
    body += `<text class="lbl" x="48" y="${y + 5}">${label}</text>`
    CATEGORIES.forEach(([key], i) => {
      const s = score(lhr, key)
      const col = scoreColor(s)
      const d = (0.2 + r * 0.3 + i * 0.12).toFixed(2)
      body += `
  <g transform="translate(${cols[i]} ${y})">
    <circle r="${R}" fill="${col}" fill-opacity=".1" stroke="#21262d" stroke-width="7"/>
    <circle r="${R}" fill="none" stroke="${col}" stroke-width="7" stroke-linecap="round" transform="rotate(-90)"
      stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${C.toFixed(2)}"
      style="--to:${(C * (1 - s / 100)).toFixed(2)};animation:arc 1.4s cubic-bezier(.22,1,.36,1) ${d}s forwards"/>
    <text class="fade" y="8" text-anchor="middle" fill="${col}" font-size="22" font-weight="800" style="animation-delay:${(+d + 0.6).toFixed(2)}s">${s}</text>
  </g>`
    })
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Lighthouse scores for ${SITE}">
  <style>${BASE_STYLE}
    @keyframes arc { to { stroke-dashoffset: var(--to); } }${REDUCED}
  </style>${frame(W, H)}
  <text class="h" x="410" y="42" text-anchor="middle">Lighthouse · ${SITE}</text>
  <text class="s" x="410" y="64" text-anchor="middle">Lab run on GitHub Actions, refreshed daily · last run ${today}</text>
  ${body}
</svg>
`
}

// ── 2. Mobile lab metrics against Lighthouse's thresholds ──────────────────
const METRICS = [
  ['first-contentful-paint', 'FCP', 'First Contentful Paint', 1800, 3000, 'ms'],
  ['largest-contentful-paint', 'LCP', 'Largest Contentful Paint', 2500, 4000, 'ms'],
  ['total-blocking-time', 'TBT', 'Total Blocking Time', 200, 600, 'ms'],
  ['cumulative-layout-shift', 'CLS', 'Cumulative Layout Shift', 0.1, 0.25, ''],
  ['speed-index', 'SI', 'Speed Index', 3400, 5800, 'ms'],
]
function fmt(v, unit) {
  if (unit !== 'ms') return v.toFixed(3)
  return v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`
}
function metricsCard() {
  const W = 820, H = 120 + METRICS.length * 46, X0 = 330, BW = 380
  let body = ''
  METRICS.forEach(([id, short, long, good, poor, unit], i) => {
    const v = mobile.audits[id]?.numericValue ?? 0
    const max = poor * 1.6
    const px = (n) => Math.min(n / max, 1) * BW
    const col = v <= good ? GREEN : v <= poor ? ORANGE : RED
    const y = 100 + i * 46
    const d = (0.2 + i * 0.15).toFixed(2)
    body += `
  <text x="48" y="${y + 6}" fill="${GREEN}" font-size="15" font-weight="800">${short}</text>
  <text class="s" x="96" y="${y + 6}">${long}</text>
  <rect x="${X0}" y="${y - 9}" width="${px(good).toFixed(1)}" height="18" rx="4" fill="${GREEN}" fill-opacity=".12"/>
  <rect x="${(X0 + px(good)).toFixed(1)}" y="${y - 9}" width="${(px(poor) - px(good)).toFixed(1)}" height="18" fill="${ORANGE}" fill-opacity=".12"/>
  <rect x="${(X0 + px(poor)).toFixed(1)}" y="${y - 9}" width="${(BW - px(poor)).toFixed(1)}" height="18" rx="4" fill="${RED}" fill-opacity=".12"/>
  <rect x="${X0}" y="${y - 5}" width="${Math.max(px(v), 3).toFixed(1)}" height="10" rx="5" fill="${col}"
    style="transform-box:fill-box;transform-origin:left;transform:scaleX(0);animation:grow 1.2s cubic-bezier(.22,1,.36,1) ${d}s forwards"/>
  <text class="fade" x="${X0 + BW + 18}" y="${y + 5}" fill="${col}" font-size="14" font-weight="700" style="animation-delay:${(+d + 0.8).toFixed(2)}s">${fmt(v, unit)}</text>`
  })
  const legendY = H - 22
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Mobile lab metrics for ${SITE}">
  <style>${BASE_STYLE}
    @keyframes grow { to { transform: scaleX(1); } }${REDUCED}
  </style>${frame(W, H)}
  <text class="h" x="410" y="42" text-anchor="middle">📱 Mobile lab metrics vs. Lighthouse thresholds</text>
  <text class="s" x="410" y="64" text-anchor="middle">${SITE} · last run ${today}</text>
  ${body}
  <g transform="translate(${X0} ${legendY})">
    <rect width="12" height="12" rx="3" fill="${GREEN}"/><text class="s" x="18" y="11">good</text>
    <rect x="80" width="12" height="12" rx="3" fill="${ORANGE}"/><text class="s" x="98" y="11">needs improvement</text>
    <rect x="240" width="12" height="12" rx="3" fill="${RED}"/><text class="s" x="258" y="11">poor</text>
  </g>
</svg>
`
}

// ── 3. Performance score over time ─────────────────────────────────────────
function loadHistory() {
  if (!historyFile || historyFile === '-' || !existsSync(historyFile)) return []
  try {
    const h = JSON.parse(readFileSync(historyFile, 'utf8'))
    return Array.isArray(h) ? h : []
  } catch {
    return []
  }
}
function historyCard(history) {
  const W = 820, H = 310, L = 70, R = 790, T = 90, B = 260
  const pts = history.slice(-30)
  const n = pts.length
  const xAt = (i) => (n === 1 ? (L + R) / 2 : L + (i * (R - L)) / (n - 1))
  const yAt = (s) => B - (s / 100) * (B - T)
  const line = (key) => pts.map((p, i) => `${i ? 'L' : 'M'}${xAt(i).toFixed(1)} ${yAt(p[key]).toFixed(1)}`).join(' ')
  const area = (key) => `${line(key)} L${xAt(n - 1).toFixed(1)} ${B} L${xAt(0).toFixed(1)} ${B} Z`

  let grid = ''
  for (const g of [0, 50, 90, 100]) {
    grid += `<line x1="${L}" x2="${R}" y1="${yAt(g)}" y2="${yAt(g)}" stroke="${g === 90 ? '#26a641' : '#21262d'}" ${g === 90 ? 'stroke-dasharray="4 5"' : ''}/>
  <text class="s" x="${L - 12}" y="${yAt(g) + 4}" text-anchor="end">${g}</text>`
  }
  const series = [
    ['mobile', GREEN, '📱 Mobile'],
    ['desktop', '#c9d1d9', '🖥️ Desktop'],
  ]
  let plot = ''
  series.forEach(([key, col], k) => {
    if (n > 1) {
      if (k === 0) plot += `<path d="${area(key)}" fill="url(#fillG)" class="fade" style="animation-delay:1.2s"/>`
      plot += `<path d="${line(key)}" fill="none" stroke="${col}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"
    pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" style="animation:draw 1.8s ease ${0.2 + k * 0.4}s forwards"/>`
    }
    const last = pts[n - 1]
    plot += `<circle cx="${xAt(n - 1).toFixed(1)}" cy="${yAt(last[key]).toFixed(1)}" r="5" fill="${col}" class="fade" style="animation-delay:${1.6 + k * 0.3}s"/>
  <circle cx="${xAt(n - 1).toFixed(1)}" cy="${yAt(last[key]).toFixed(1)}" r="5" fill="none" stroke="${col}" class="ping" style="animation-delay:${2 + k * 0.3}s"/>`
  })
  const note = n === 1 ? `<text class="s" x="${(L + R) / 2}" y="${B + 30}" text-anchor="middle">The line grows by one point every day</text>` : `
  <text class="s" x="${L}" y="${B + 24}">${pts[0].date}</text>
  <text class="s" x="${R}" y="${B + 24}" text-anchor="end">${pts[n - 1].date}</text>`
  const last = pts[n - 1]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Lighthouse performance score over time for ${SITE}">
  <defs>
    <linearGradient id="fillG" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${GREEN}" stop-opacity=".28"/><stop offset="1" stop-color="${GREEN}" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <style>${BASE_STYLE}
    .ping { transform-box: fill-box; transform-origin: center; opacity: 0; animation: ping 2.2s ease-out infinite; }
    @keyframes draw { to { stroke-dashoffset: 0; } }
    @keyframes ping { 0% { opacity: .8; transform: scale(1); } 100% { opacity: 0; transform: scale(3); } }${REDUCED}
  </style>${frame(W, H)}
  <text class="h" x="48" y="42">Performance score, day by day</text>
  <text class="s" x="48" y="64">${SITE} · last ${n} run${n === 1 ? '' : 's'} · dashed line = 90 (good)</text>
  <g transform="translate(560 36)">
    <rect width="12" height="12" rx="3" fill="${GREEN}"/><text class="lbl" x="18" y="11">Mobile ${last.mobile}</text>
    <rect x="120" width="12" height="12" rx="3" fill="#c9d1d9"/><text class="lbl" x="138" y="11">Desktop ${last.desktop}</text>
  </g>
  ${grid}
  ${plot}
  ${note}
</svg>
`
}

const history = loadHistory().filter((p) => p.date !== today)
history.push({ date: today, mobile: score(mobile, 'performance'), desktop: score(desktop, 'performance') })
const trimmed = history.slice(-90)

writeFileSync(`${outDir}/perf-scores.svg`, scoresCard())
writeFileSync(`${outDir}/perf-metrics.svg`, metricsCard())
writeFileSync(`${outDir}/perf-history.svg`, historyCard(trimmed))
writeFileSync(`${outDir}/history.json`, JSON.stringify(trimmed, null, 2) + '\n')
console.log('perf cards written', trimmed[trimmed.length - 1])
