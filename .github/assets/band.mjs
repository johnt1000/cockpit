// Draws band.svg and band.pt-BR.svg, the moving picture at the top of each README, from the text blocks of that same README.
// Run it after changing one of them: node .github/assets/band.mjs
import { readFileSync, writeFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const SCENE_S = 5
const W = 8
const LINE = 21
const PAD = 20
const COLS = 99

const HUE = {
  text: '#e6e6e6', dim: '#8a8a8a', effort: '#b1b9f9', good: '#4eba65', warn: '#ffc107', bad: '#ff6b80',
  Opus: '#d77757', Sonnet: '#6a9bcc', Haiku: '#3fb8a5', Fable: '#e58bc0',
}
const SHADES = { '█': [HUE.Opus, 1], '▓': [HUE.effort, 0.75], '▒': [HUE.good, 0.55], '░': [HUE.dim, 0.4] }
const BREATH = { '·': [0, 9], '✢': [1, 8], '✶': [2, 7], '✻': [3, 6], '✽': [4, 5] }

const PAGES = [
  {
    readme: 'README.md', svg: 'band.svg',
    pace: ['10% ↺ 23:30', '72% ⚠ out 22:10 ↺ 23:30'],
    title: 'The cockpit band: model, effort, quota and context above the prompt',
    captions: ['Model, effort, plan quota and context, above the prompt', 'At this pace the quota runs out before it resets', 'What is at work, here and in the other sessions', 'What fills the context', 'What each model used'],
  },
  {
    readme: 'README.pt-BR.md', svg: 'band.pt-BR.svg',
    pace: ['10% ↺ 23:30', '72% ⚠ acaba 22:10 ↺ 23:30'],
    title: 'A faixa do cockpit: modelo, esforço, cota e contexto acima do prompt',
    captions: ['Modelo, esforço, cota do plano e contexto, acima do prompt', 'Neste ritmo, a cota acaba antes de renovar', 'O que está rodando, aqui e nas outras sessões', 'O que enche o contexto', 'O que cada modelo usou'],
  },
]

const escape = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
const levelOf = percent => (percent >= 90 ? HUE.bad : percent >= 70 ? HUE.warn : HUE.good)
const MODEL = /^(Opus|Sonnet|Haiku|Fable) [\d.]+$/
const TOKENS = /^[\d.,]+[kM]?$/
const AGE = /^(\d+[smhd]|\d+h\d\d)$/
const amount = text => Number.parseFloat(text.replace(',', '.')) * ({ k: 1e3, M: 1e6 }[text.at(-1)] ?? 1)
const familyOf = text => /Opus|Sonnet|Haiku|Fable/.exec(text)?.[0]

// A line cut where two spaces or more part its columns, each piece with the cell it starts at.
const fieldsOf = line => [...line.matchAll(/\S+(?: \S+)*/g)].map(m => ({ text: m[0], col: [...line.slice(0, m.index)].length }))

// Each kind of line, as pieces of text with the colors the mod gives them: session/draw.tsx for the band, work.ts, lens.ts and spend.ts for the rows.
// `isBreathing`: the icon of something at work.
function bandPieces(line) {
  const family = HUE[familyOf(line)]
  return fieldsOf(line).flatMap(({ text, col }, k) => {
    const words = text.split(' ')
    const level = /(\d+)%/.exec(text)
    const color = level ? levelOf(Number(level[1])) : family
    let at = col
    let isWarning = false
    let isWaiting = false
    return words.map((word, i) => {
      const piece = { text: word, col: at }
      at += [...word].length + 1
      if (k === 0 && i === 0) return { ...piece, color: family, isBold: true, isBreathing: true }
      if (word === '◆') isWaiting = true
      if (k === 0) return { ...piece, color: isWaiting ? HUE.warn : word.startsWith('✗') ? HUE.bad : family, isBold: !isWaiting && !/^[×✗]/.test(word) }
      if (!level) return { ...piece, color: HUE.effort }
      if (/^[⚠↺]/.test(word)) isWarning = word === '⚠'
      if (isWarning) return { ...piece, color: HUE.warn }
      if (i === 0 || /^[▰▱]/.test(word)) return { ...piece, color }
      return word.endsWith('%') ? { ...piece, color, isBold: true } : { ...piece, color: HUE.dim }
    })
  })
}

function workPieces(line, lines) {
  const fields = fieldsOf(line)
  const mark = /^([✗⚠✶▪✓◆▸]) (.+)$/.exec(fields[0]?.text ?? '')
  if (!mark) return fields.map(one => ({ ...one, color: HUE.dim }))
  const [{ col }, ...rest] = fields
  const model = rest.find(one => MODEL.test(one.text))
  const alert = { '✗': HUE.bad, '⚠': HUE.warn, '◆': HUE.warn }[mark[1]]
  const tint = alert ?? { '✓': HUE.good, '▪': HUE.dim, '▸': HUE.effort }[mark[1]] ?? HUE[familyOf(model.text)]
  const said = rest.filter(one => one !== model && !AGE.test(one.text) && !TOKENS.test(one.text))
  // the one that spends much more than the next stands out
  const [first, second] = lines.flatMap(one => fieldsOf(one).slice(1).filter(f => TOKENS.test(f.text)).map(f => amount(f.text))).sort((a, b) => b - a)
  return [
    { text: mark[1], col, color: tint, isBreathing: mark[1] === '✶' },
    { text: mark[2], col: col + 2, color: HUE.text },
    ...rest.map(one => {
      if (one === model) return { ...one, color: HUE[familyOf(one.text)] }
      if (said.includes(one)) return { ...one, color: alert ?? (said.length > 1 && one === said[0] ? HUE.text : HUE.dim) }
      const isHeavy = TOKENS.test(one.text) && amount(one.text) === first && first >= second * 1.5
      return isHeavy ? { ...one, color: HUE.text, isBold: true } : { ...one, color: HUE.dim }
    }),
  ]
}

function lensPieces(line) {
  const [first, ...rest] = fieldsOf(line)
  if (!first) return []
  // the bar, then the room left
  if (/^[█▓▒░]{2}/.test(first.text)) return [{ ...first, color: HUE.dim }, ...rest.map(one => ({ ...one, color: HUE.dim }))]
  const [glyph, ...name] = first.text.split(' ')
  return [{ text: glyph, col: first.col, color: HUE.dim }, { text: name.join(' '), col: first.col + 2, color: HUE.text }, ...rest.map((one, i) => ({ ...one, color: i === 0 ? HUE.text : HUE.dim }))]
}

function spendPieces(line, lines) {
  const fields = fieldsOf(line)
  const family = HUE[familyOf(line)]
  if (!family) return fields.map(one => ({ ...one, color: HUE.dim }))
  const mine = familyOf(lines[0])
  let cells = ''
  return fields.flatMap(one => {
    const icon = /^✶ (.+)$/.exec(one.text)
    const isMine = familyOf(one.text) === mine
    if (icon) return [{ text: '✶', col: one.col, color: family, isBold: true, isBreathing: true }, { text: icon[1], col: one.col + 2, color: family, isBold: isMine }]
    if (/^[▰▱]/.test(one.text)) cells = one.text
    if (MODEL.test(one.text) || /^[▰▱↑]/.test(one.text)) return [{ ...one, color: family, isBold: MODEL.test(one.text) && isMine }]
    return [cells.startsWith('▰') ? { ...one, color: HUE.text, isBold: true } : { ...one, color: HUE.dim }]
  })
}

function drawPiece({ text, col, color, isBold, isBreathing }, y) {
  const x = PAD + col * W
  // a run of plain letters is held to its cells, whatever font the reader has
  const held = [...text].length > 1 ? ` textLength="${[...text].length * W}" lengthAdjust="spacingAndGlyphs"` : ''
  const put = (what, extra = '') => `<text x="${x}" y="${y}" fill="${color}"${isBold ? ' font-weight="bold"' : ''}${held}${extra}>${escape(what)}</text>`
  if (isBreathing) return Object.keys(BREATH).map(glyph => put(glyph, ` class="b b${BREATH[glyph][0]}"`)).join('')
  if (text === '⚠') return put('⚠\uFE0E')
  if (/^[▰▱]/.test(text))
    return [...text].map((cell, i) => `<path d="M${x + i * W + 2.5} ${y - 9}h5l-2 8h-5z" fill="${cell === '▰' ? color : 'none'}" stroke="${cell === '▰' ? color : HUE.dim}" stroke-width=".8"/>`).join('')
  if (/^[█▓▒░]/.test(text))
    return [...text].map((cell, i) => {
      const [fill, shade] = SHADES[cell] ?? []
      if (fill) return `<rect x="${x + i * W}" y="${y - 11}" width="${W + 0.2}" height="14" fill="${fill}" opacity="${shade}"/>`
      return `<text x="${x + i * W}" y="${y}" fill="${cell === '┆' ? HUE.warn : HUE.dim}">${cell}</text>`
    }).join('')
  return put(text)
}

const KINDS = [bandPieces, bandPieces, workPieces, lensPieces, spendPieces]
const drawLine = (lines, k, scene, y) => (k === 0 ? bandPieces(lines[0]) : KINDS[scene](lines[k], lines)).map(piece => drawPiece(piece, y)).join('')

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
    const body = lines.map((_, k) => drawLine(lines, k, i, top + k * LINE)).join('')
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
