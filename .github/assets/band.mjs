// Draws band.svg and band.pt-BR.svg, the moving picture at the top of each README, from the text blocks of that same README.
// Run it after changing one of them: node .github/assets/band.mjs
import { readFileSync, writeFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const SCENE_S = 5
const W = 8
const LINE = 21
const PAD = 20
const COLS = 98

const HUE = {
  text: '#e6e6e6', dim: '#8a8a8a', effort: '#b1b9f9', good: '#4eba65', warn: '#ffc107', bad: '#ff6b80',
  Opus: '#d77757', Sonnet: '#6a9bcc', Haiku: '#3fb8a5', Fable: '#e58bc0',
}
const BREATH = { '·': [0, 9], '✢': [1, 8], '✶': [2, 7], '✻': [3, 6], '✽': [4, 5] }

const PAGES = [
  {
    readme: 'README.md', svg: 'band.svg',
    pace: ['10% ↺ 23:30', '72% ⚠ out 22:10'],
    title: 'The cockpit band: model, effort, quota and context above the prompt',
    captions: ['Model, effort, plan quota and context, above the prompt', 'At this pace the quota runs out before it resets', 'What is at work, here and in the other sessions', 'What fills the context', 'What each model used'],
  },
  {
    readme: 'README.pt-BR.md', svg: 'band.pt-BR.svg',
    pace: ['10% ↺ 23:30', '72% ⚠ acaba 22:10'],
    title: 'A faixa do cockpit: modelo, esforço, cota e contexto acima do prompt',
    captions: ['Modelo, esforço, cota do plano e contexto, acima do prompt', 'Neste ritmo, a cota acaba antes de renovar', 'O que está rodando, aqui e nas outras sessões', 'O que enche o contexto', 'O que cada modelo usou'],
  },
]

const escape = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
const levelOf = percent => (percent >= 90 ? HUE.bad : percent >= 70 ? HUE.warn : HUE.good)
// each piece of text with a color of its own; everything else is plain or dim
const TOKEN = /[▰▱]+|[█▓▒░·┆]{6,}|[█▓▒░](?= )|(?:Opus|Sonnet|Haiku|Fable) [\d.]+|[◔◑◕●◉] \p{L}+|⚠ \p{L}+ [\d:]+|\d+%|↺ (?:\p{L}+ )?[\d:]+|✗1|✗|◆|✓|▸|▪|[✻✶]|\S+/gu

function drawLine(line, y, isBand) {
  const family = /Opus|Sonnet|Haiku|Fable/.exec(line)?.[0] ?? 'Opus'
  // what a row says takes the color of its mark, when that is one of alert
  const tone = isBand ? HUE.dim : /^ +✗/.test(line) ? HUE.bad : /^ +[✻◆]/.test(line) ? HUE.warn : HUE.text
  let isPastModel = false
  let out = ''
  const put = (text, col, color, extra = '') => {
    const n = [...text.replace('\uFE0E', '')].length
    // a run of plain letters is held to its cells, whatever font the reader has
    const held = n > 1 ? ` textLength="${n * W}" lengthAdjust="spacingAndGlyphs"` : ''
    out += `<text x="${PAD + col * W}" y="${y}" fill="${color}"${held}${extra}>${escape(text)}</text>`
  }
  for (const m of line.matchAll(TOKEN)) {
    const [text] = m
    const col = [...line.slice(0, m.index)].length
    if (/^[▰▱]/.test(text)) {
      const after = /^\s+(\d+)%/.exec(line.slice(m.index + text.length))
      const color = isBand && after ? levelOf(Number(after[1])) : isBand ? HUE.good : HUE[family]
      ;[...text].forEach((cell, i) => {
        const x = PAD + (col + i) * W
        out += `<path d="M${x + 2.5} ${y - 9}h5l-2 8h-5z" fill="${cell === '▰' ? color : 'none'}" stroke="${cell === '▰' ? color : HUE.dim}" stroke-width=".8"/>`
      })
    } else if (/^[█▓▒░]/.test(text)) {
      ;[...text].forEach((cell, i) => {
        const x = PAD + (col + i) * W
        const [fill, shade] = { '█': [HUE.Opus, 1], '▓': [HUE.effort, 0.75], '▒': [HUE.good, 0.55], '░': [HUE.dim, 0.4] }[cell] ?? []
        if (fill) out += `<rect x="${x}" y="${y - 11}" width="${W + 0.2}" height="14" fill="${fill}" opacity="${shade}"/>`
        else put(cell, col + i, cell === '┆' ? HUE.warn : HUE.dim)
      })
    } else if (/^[✻✶]$/.test(text)) {
      const isStuck = !isBand && text === '✻'
      const color = isStuck ? HUE.warn : HUE[family]
      if (isStuck) put(text, col, color)
      else for (const glyph of Object.keys(BREATH)) put(glyph, col, color, ` class="b b${BREATH[glyph][0]}"`)
    } else if (/^(Opus|Sonnet|Haiku|Fable)/.test(text)) {
      put(text, col, HUE[text.split(' ')[0]], isBand ? ' font-weight="bold"' : '')
      isPastModel = true
    }
    else if (/^[◔◑◕●◉]/.test(text)) put(text, col, HUE.effort)
    else if (/^⚠/.test(text)) {
      put('⚠\uFE0E', col, HUE.warn)
      put(text.slice(2), col + 2, HUE.warn)
    } else if (/^↺/.test(text)) {
      put('↺', col, HUE.dim)
      put(text.slice(2), col + 2, HUE.dim)
    } else if (/^\d+%$/.test(text) && isBand) put(text, col, levelOf(Number.parseInt(text, 10)))
    else if (/^✗/.test(text)) put(text, col, HUE.bad)
    else if (text === '◆') put(text, col, HUE.warn)
    else if (text === '✓') put(text, col, HUE.good)
    else if (/^×/.test(text)) put(text, col, HUE[family])
    else if (text === '▸') put(text, col, HUE.effort)
    else if (text === '▪') put(text, col, HUE.dim)
    else if (!isBand && /^↑/.test(text)) put(text, col, HUE[family])
    else put(text, col, isBand || isPastModel ? tone : HUE.text)
  }
  return out
}

for (const page of PAGES) {
  const source = readFileSync(new URL(page.readme, root), 'utf8')
  const blocks = [...source.matchAll(/^```\n([\s\S]*?)^```$/gm)].map(m => m[1].trimEnd().split('\n')).filter(lines => lines[0].startsWith('✻'))
  if (blocks.length !== 4) throw new Error(`${page.readme}: 4 blocks of the band expected, ${blocks.length} found`)
  const paced = blocks[0].map(line => line.replace('▰▱▱▱▱', '▰▰▰▰▱').replace(...page.pace))
  if (paced[0] === blocks[0][0] || !paced[0].includes('⚠')) throw new Error(`${page.readme}: the first block changed, and the pace scene with it`)
  const scenes = [blocks[0], paced, ...blocks.slice(1)]
  const total = scenes.length * SCENE_S
  const rows = Math.max(...scenes.map(lines => lines.length))
  const width = COLS * W + PAD * 2
  const bottom = PAD + 46 + rows * LINE
  const height = bottom + 48
  const part = 100 / scenes.length

  const drawn = scenes.map((lines, i) => {
    const top = bottom - lines.length * LINE + 6
    const body = lines.map((line, k) => drawLine(line, top + k * LINE, k === 0)).join('')
    // over a band with no rows open there is room to say it large
    const caption = lines.length === 1
      ? `<text x="${width / 2}" y="${top / 2 + 4}" fill="${HUE.text}" class="c l">${escape(page.captions[i])}</text>`
      : `<text x="${PAD}" y="${PAD + 14}" fill="${HUE.text}" class="c">${escape(page.captions[i])}</text>`
    return `<g class="s" style="animation-delay:${i * SCENE_S}s"${i ? ' opacity="0"' : ''}>${caption}${body}</g>`
  })
  const breaths = Object.values(BREATH).map(([a, b]) => {
    const on = (n, v) => `${n * 10}%{opacity:${v}}`
    const frames = Array.from({ length: 10 }, (_, n) => on(n, n === a || n === b ? 1 : 0)).join('')
    return `@keyframes b${a}{${frames}100%{opacity:${a === 0 ? 1 : 0}}}.b${a}{animation-name:b${a}}`
  }).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escape(page.title)}">
<title>${escape(page.title)}</title>
<style>
text{font:13px ui-monospace,SFMono-Regular,Menlo,Consolas,"DejaVu Sans Mono",monospace;white-space:pre}
.c{font:600 14px -apple-system,"Segoe UI",Helvetica,Arial,sans-serif}
.l{font-size:22px;text-anchor:middle}
.s{animation:s ${total}s step-end infinite}
@keyframes s{0%{opacity:1}${part}%{opacity:0}100%{opacity:0}}
.b{opacity:0;animation:1.2s step-end infinite}.b3{opacity:1}
${breaths}
.k{animation:k 1.2s step-end infinite}@keyframes k{50%{opacity:0}}
@media (prefers-reduced-motion:reduce){.s,.b,.k{animation:none}}
</style>
<rect width="${width}" height="${height}" rx="10" fill="#1b1b1d"/>
${drawn.join('\n')}
<path d="M${PAD} ${bottom - 4}H${width - PAD}M${PAD} ${bottom + 28}H${width - PAD}" stroke="#4a4a4e"/>
<text x="${PAD}" y="${bottom + 17}" fill="${HUE.dim}">❯</text><rect class="k" x="${PAD + 2 * W}" y="${bottom + 5}" width="${W}" height="15" fill="${HUE.dim}"/>
</svg>
`
  writeFileSync(new URL(page.svg, import.meta.url), svg)
  console.log(page.svg, svg.length, `${width}x${height}`)
}
