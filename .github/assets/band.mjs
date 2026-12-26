// Draws band.svg and band.pt-BR.svg, the moving picture at the top of each README, from the text blocks of that same README.
// Run it after changing one of them: node .github/assets/band.mjs
import { readFileSync, writeFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const SCENE_S = 5
const W = 8
const LINE = 21
const PAD = 20
const COLS = 104

// `alive`: the soft color of the theme, which the icon has while something is at work
const HUE = { text: '#e6e6e6', dim: '#8a8a8a', alive: '#b1b9f9', warn: '#ffc107', bad: '#ff6b80' }
const SHADES = { '█': 0.9, '▓': 0.62, '▒': 0.42, '░': 0.24 }
const BREATH = { '·': [0, 9], '✢': [1, 8], '✶': [2, 7], '✻': [3, 6], '✽': [4, 5] }

const PAGES = [
  {
    readme: 'README.md', svg: 'band.svg',
    pace: ['10% 23:30', '72% ⚠ out 22:10 ↺ 23:30'],
    title: 'The cockpit band: model, effort, quota and context above the prompt',
    captions: ['Model, effort, plan quota and context, above the prompt', 'At this pace the quota runs out before it resets', 'What needs you, and what is at work', 'What fills the context', 'What each model used'],
  },
  {
    readme: 'README.pt-BR.md', svg: 'band.pt-BR.svg',
    pace: ['10% 23:30', '72% ⚠ acaba 22:10 ↺ 23:30'],
    title: 'A faixa do cockpit: modelo, esforço, cota e contexto acima do prompt',
    captions: ['Modelo, esforço, cota do plano e contexto, acima do prompt', 'Neste ritmo, a cota acaba antes de renovar', 'O que precisa de você, e o que está rodando', 'O que enche o contexto', 'O que cada modelo usou'],
  },
]

const escape = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
const MODEL = /^(Opus|Sonnet|Haiku|Fable) [\d.]+$/
const TOKENS = /^[\d.,]+[kM]?$/
const BAR = /^[━╾─┿┽┼]{2}/
const AGE = /^(\d+[smhd]|\d+h\d\d)$/
const amount = text => Number.parseFloat(text.replace(',', '.')) * ({ k: 1e3, M: 1e6 }[text.at(-1)] ?? 1)
const familyOf = text => /Opus|Sonnet|Haiku|Fable/.exec(text)?.[0]

// A line cut where two spaces or more part its columns, each piece with the cell it starts at.
const fieldsOf = line => [...line.matchAll(/\S+(?: \S+)*/g)].map(m => ({ text: m[0], col: [...line.slice(0, m.index)].length }))

// Each kind of line, as pieces of text with the colors the mod gives them: session/draw.tsx for the band, work.ts, lens.ts and spend.ts for the rows.
// `isBreathing`: the icon of something at work.
function bandPieces(line) {
  // one thing at a time has a color: another session that waits, or else the quota that runs out
  const isWaiting = line.includes('◆')
  const isCalled = isWaiting || line.includes('⚠')
  const isWorking = /×\d/.test(line)
  return fieldsOf(line).flatMap(({ text, col }, k) => {
    const isHot = !isWaiting && text.includes('⚠')
    let at = col
    let isPast = false
    let isAfterName = false
    return text.split(' ').map((word, i) => {
      const piece = { text: word, col: at }
      at += [...word].length + 1
      if (k === 0) {
        // the icon is the state of the session: it breathes in color while something is at work, and gives the color up to what calls
        if (i === 0) return { ...piece, color: isCalled ? HUE.text : isWorking ? HUE.alive : HUE.dim, isBreathing: isWorking, isBold: isWorking }
        if (word === '◆') isPast = true
        if (/^[◔◑◕●◉]$/.test(word)) return { ...piece, color: HUE.dim }
        // the model in bold; what is alive beside it is lit, and not bold
        if (/^[×✗▪]/.test(word)) isAfterName = true
        return { ...piece, color: isPast ? HUE.warn : HUE.text, isBold: !isPast && !isAfterName }
      }
      if (word === '↺') isPast = true
      if (isHot && !isPast) return { ...piece, color: HUE.warn, isBold: i > 1 }
      return { ...piece, color: word.endsWith('%') || BAR.test(word) ? HUE.text : HUE.dim }
    })
  })
}

function workPieces(line, lines) {
  const fields = fieldsOf(line)
  const mark = /^([✗⚠✶▪✓◆▸]) (.+)$/.exec(fields[0]?.text ?? '')
  // the phase a workflow is at has no sign and is lit, unlike one to come, which has no count either
  const isPhaseOn = /^ {6}\S/.test(line) && fields.length > 1
  if (!mark) return fields.map((one, i) => ({ ...one, color: isPhaseOn && i === 0 ? HUE.text : HUE.dim }))
  const [{ col }, ...rest] = fields
  const model = rest.find(one => MODEL.test(one.text))
  const alert = { '✗': HUE.bad, '⚠': HUE.warn, '◆': HUE.warn }[mark[1]]
  // what is alive is lit; what is over is dim, its name too
  const isOver = mark[1] === '✓'
  const tint = alert ?? (isOver ? HUE.dim : HUE.text)
  const said = rest.filter(one => one !== model && !AGE.test(one.text) && !TOKENS.test(one.text))
  // the one that spends much more than the next stands out
  // one of an agent, and not of a whole phase
  const [first, second] = lines.filter(one => !/^ {4}✓|^ {2}✓ \d/.test(one)).flatMap(one => fieldsOf(one).slice(1).filter(f => TOKENS.test(f.text)).map(f => amount(f.text))).sort((a, b) => b - a)
  return [
    { text: mark[1], col, color: tint, isBreathing: mark[1] === '✶' },
    { text: mark[2], col: col + 2, color: isOver ? HUE.dim : HUE.text },
    ...rest.map(one => {
      if (one === model) return { ...one, color: HUE.dim }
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
  // what grew stands out, as the line of the cache does
  return [{ text: glyph, col: first.col, color: glyph === '❄' ? HUE.text : HUE.dim }, { text: name.join(' '), col: first.col + 2, color: HUE.text }, ...rest.map((one, i) => (one.text.startsWith('↑') ? { ...one, color: HUE.text, isBold: true } : { ...one, color: i === 0 ? HUE.text : HUE.dim }))]
}

function spendPieces(line, lines) {
  const family = familyOf(line)
  // the rows of the quota, the titles and the names of the windows
  if (!family) return fieldsOf(line).map((one, i) => ({ ...one, color: /^\d+%$/.test(one.text) || BAR.test(one.text) || (i === 4 && !one.text.startsWith('⚠')) ? HUE.text : one.text.startsWith('⚠') ? HUE.warn : HUE.dim, isBold: /^\d+%$/.test(one.text) }))
  const isMine = family === familyOf(lines[0])
  const tone = isMine ? HUE.text : HUE.dim
  let isUsed = false
  return fieldsOf(line).flatMap(one => {
    const icon = /^✶ (.+)$/.exec(one.text)
    if (icon) return [{ text: '✶', col: one.col, color: HUE.dim, isBreathing: true }, { text: icon[1], col: one.col + 2, color: tone, isBold: isMine }]
    if (BAR.test(one.text)) isUsed = /[━╾]/.test(one.text)
    if (MODEL.test(one.text) || BAR.test(one.text)) return [{ ...one, color: tone, isBold: MODEL.test(one.text) && isMine }]
    return [isUsed ? { ...one, color: HUE.text, isBold: true } : { ...one, color: HUE.dim }]
  })
}

function drawPiece({ text, col, color, isBold, isBreathing }, y) {
  const x = PAD + col * W
  // a run of plain letters is held to its cells, whatever font the reader has
  const held = [...text].length > 1 ? ` textLength="${[...text].length * W}" lengthAdjust="spacingAndGlyphs"` : ''
  const put = (what, extra = '') => `<text x="${x}" y="${y}" fill="${color}"${isBold ? ' font-weight="bold"' : ''}${held}${extra}>${escape(what)}</text>`
  if (isBreathing) return Object.keys(BREATH).map(glyph => put(glyph, ` class="b b${BREATH[glyph][0]}"`)).join('')
  if (text === '⚠') return put('⚠\uFE0E')
  if (BAR.test(text))
    return [...text].map((cell, i) => {
      const left = x + i * W
      // `┤` and `┥`: the line ends at the stroke, where the conversation is compacted
      const isEnd = '┤┥'.includes(cell)
      const thick = '━┿'.includes(cell) ? W : '╾┽┥'.includes(cell) ? W / 2 : 0
      const line = `<rect x="${left}" y="${y - 5}" width="${isEnd ? W / 2 : W}" height="1" fill="${thick ? color : HUE.dim}"/>${thick ? `<rect x="${left}" y="${y - 6}" width="${thick}" height="3" fill="${color}"/>` : ''}`
      return '┿┽┼┤┥'.includes(cell) ? `${line}<rect x="${left + W / 2 - 0.5}" y="${y - 11}" width="1" height="13" fill="${thick ? color : HUE.text}"/>` : line
    }).join('')
  if (/^[█▓▒░]/.test(text))
    return [...text].map((cell, i) => {
      if (SHADES[cell]) return `<rect x="${x + i * W}" y="${y - 11}" width="${W + 0.2}" height="14" fill="${HUE.text}" opacity="${SHADES[cell]}"/>`
      return `<text x="${x + i * W}" y="${y}" fill="${cell === '┆' ? HUE.text : HUE.dim}">${cell}</text>`
    }).join('')
  return put(text)
}

const KINDS = [bandPieces, bandPieces, workPieces, lensPieces, spendPieces]
const drawLine = (lines, k, scene, y) => (k === 0 ? bandPieces(lines[0]) : KINDS[scene](lines[k], lines)).map(piece => drawPiece(piece, y)).join('')

for (const page of PAGES) {
  const source = readFileSync(new URL(page.readme, root), 'utf8')
  const blocks = [...source.matchAll(/^```\n([\s\S]*?)^```$/gm)].map(m => m[1].trimEnd().split('\n')).filter(lines => lines[0].startsWith('✻'))
  if (blocks.length !== 4) throw new Error(`${page.readme}: 4 blocks of the band expected, ${blocks.length} found`)
  const paced = blocks[0].map(line => line.replace('╾┼────', '━━┿━╾─').replace(...page.pace))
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
