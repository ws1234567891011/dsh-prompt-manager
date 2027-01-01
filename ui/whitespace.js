import { compare, comparisonLines, MAX_DIFF_LENGTH } from './model.js'

export const whitespaceLabels = {
  diffWhitespace: ['显示制表符 (⇥) 和行尾空格 (·)', 'Show tabs (⇥) and trailing spaces (·)'],
  ruleWhitespace: ['显示换行和空白标记', 'Show line endings and whitespace'],
  ruleMarksKey: ['换行：\\r、\\n、\\r\\n。⇥ 表示制表符，· 表示行尾空格。原文中的标记会加前缀 \\。',
    'Line endings: \\r, \\n, \\r\\n. ⇥ marks a tab and · a trailing space. Literal markers are prefixed with \\.'],
  diffExpand: ['展开 {count} 行未改动的内容', 'Show unchanged lines ({count})'],
  diffCollapse: ['收起 {count} 行未改动的内容', 'Hide unchanged lines ({count})'],
}

// Emit a single string, not one element per marker. Only try the start of each run:
// otherwise a long indent followed by text can cause quadratic backtracking.
export function whitespaceText(text, show, blankToEol = true) {
  if (!show) return text
  return text.replace(/(?<![ \t])[ \t]+(?=[\r\n]|$)/g, (run, offset) =>
    !blankToEol && offset + run.length === text.length ? run : run.replaceAll(' ', '·')).replaceAll('\t', '⇥')
}

export const lacksFinalNewline = text => !!text && !/[\r\n]$/.test(text)

// Rules keep their raw endings, unlike the normalized file editor. Escape
// literal markers first and only transform a whole diff block or a visible page.
const breaks = { '\r': '\\r\n', '\n': '\\n\n', '\r\n': '\\r\\n\n' }
export function ruleMarks({ text, blankToEol }) {
  const escaped = text.replace(/[\\·⇥]/g, '\\$&')
    .replace(/[^\S \t\r\n]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
  return whitespaceText(escaped, true, blankToEol).replace(/\r\n?|\n/g, end => breaks[end])
}

// Names are single-line. Escape only user text, never generated separators.
export const displayName = (name, show) => show ? ruleMarks({ text: name }) : name

// Limit tokenization before comparing, even for a file made only of blank lines.
function tooManyLines(text) {
  let count = 0
  for (let i = 0; i < text.length; i++) {
    if ((text[i] === '\r' || (text[i] === '\n' && text[i - 1] !== '\r')) && ++count > 30000) return true
  }
  return false
}

// Preserve the compare() contract (null = full preview, [] = no changes). Each change
// keeps three lines of context on either side; an expanded fold is still one text block.
export function differenceBlocks(before, after, maxChange = Infinity) {
  if (before === after) return []
  if (before.length + after.length > MAX_DIFF_LENGTH || tooManyLines(before) || tooManyLines(after)) return null
  const parts = compare(before, after)
  if (!parts || parts.some(part => part.kind !== 'context' && part.text.length > maxChange)) return null
  return parts.flatMap((part, index) => {
    if (part.kind !== 'context') return [part]
    const lines = comparisonLines(part.text)
    const start = index === 0 ? 0 : 3
    const end = lines.length - (index === parts.length - 1 ? 0 : 3)
    if (end - start < 2) return [part]
    const blocks = []
    if (start) blocks.push({ kind: 'context', text: lines.slice(0, start).join('') })
    blocks.push({ kind: 'context', text: lines.slice(start, end).join(''), folded: end - start })
    if (end < lines.length) blocks.push({ kind: 'context', text: lines.slice(end).join('') })
    return blocks
  })
}
