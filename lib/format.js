// Shared by the Host writer and the browser's draft size check. Inputs are decoded UTF-8.
export const MAX_FILE_BYTES = 1024 * 1024

const endings = ['', '\n', '\r\n', '\r']
const names = [null, 'LF', 'CRLF', 'CR']
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

// Inspect the actual stored text without building a second separator map in the editor.
export function formatSummary(text) {
  const first = text.match(/\r\n?|\n/)?.[0] ?? ''
  const mixed = first === '\r\n' ? /\r(?!\n)|(?:^|[^\r])\n/.test(text)
    : first === '\n' ? text.includes('\r') : first === '\r' && text.includes('\n')
  return { bom: text.startsWith('\uFEFF'), eol: names[endings.indexOf(first)], mixed, finalNewline: /[\r\n]$/.test(text) }
}

export function fileFormat(original) {
  const { mixed, ...format } = formatSummary(original)
  if (!mixed) return format
  // Only mixed files need a map. Three 2-bit separators per JSON-safe character;
  // padding uses zero, meaning the same first-separator fallback as added lines.
  let packed = '', bits = 0, shift = 0
  for (const [ending] of original.matchAll(/\r\n?|\n/g)) {
    bits |= endings.indexOf(ending) << shift
    shift += 2
    if (shift === 6) {
      packed += alphabet[bits]
      bits = shift = 0
    }
  }
  if (shift) packed += alphabet[bits]
  return { ...format, mixed: packed }
}

// Each reader walks one normalized draft in order. Both measurement and writing
// must resolve ambiguous blank lines and new lines beyond the map identically.
function mappedEndings(mixed, fallback) {
  let line = 0, bits = 0, lastCR = -2
  return offset => {
    if (line % 3 === 0) bits = alphabet.indexOf(mixed[line / 3] ?? alphabet[0])
    let ending = endings[bits & 3] || fallback
    // A blank line must never turn two adjacent separators into a single CRLF.
    if (ending === '\n' && lastCR === offset - 1) ending = '\r'
    if (ending === '\r') lastCR = offset
    bits >>>= 2
    line++
    return ending
  }
}

// `after` is LF-normalized. Only CRLF adds bytes to the UTF-8 body. Inspect
// separators directly instead of constructing another full string per candidate.
export function storedLayout(format, after) {
  return layout(format, after)
}

// While checking a receipt, compare the packed output in the same pass as
// measurement. Do not rebuild the file or allocate one match per line break.
function layout({ bom, eol, mixed }, after, expectedMap) {
  const fallback = endings[names.indexOf(eol)] || '\n'
  let first = '', varied = false, extra = 0
  if (expectedMap !== undefined && !mixed) return null
  if (!mixed && fallback !== '\r\n') {
    if (after.includes('\n')) first = fallback
  } else {
    const next = mixed && mappedEndings(mixed, fallback)
    let line = 0, bits = 0
    for (let i = 0; i < after.length; i++) {
      if (after.charCodeAt(i) !== 10) continue
      const ending = next ? next(i) : fallback
      if (expectedMap !== undefined) {
        if (line % 3 === 0) bits = alphabet.indexOf(expectedMap[line / 3] ?? '')
        if (bits < 0 || endings[bits & 3] !== ending) return null
        bits >>>= 2
        line++
      }
      if (!first) first = ending
      else if (ending !== first) varied = true
      if (ending === '\r\n') extra++
    }
    // Unused high bits must be zero; trailing groups are not valid padding.
    if (expectedMap !== undefined && (bits || expectedMap.length !== Math.ceil(line / 3))) return null
  }
  return { bom: bom || after.startsWith('\uFEFF'), eol: names[endings.indexOf(first)],
    mixed: varied, finalNewline: after.endsWith('\n'), extra }
}

const validFormat = value => typeof value?.bom === 'boolean' && names.includes(value.eol) &&
  typeof value.finalNewline === 'boolean' && (value.mixed === undefined ||
    (typeof value.mixed === 'string' && value.mixed.length > 0 && value.mixed.length <= Math.ceil(MAX_FILE_BYTES / 3)))
const encoder = new TextEncoder()

// For a fresh read, the input and output formats are the same. For a preview
// or write, the input map belongs to the original, not the edited text.
export function matchesStoredFile(file, text, value) {
  if (!validFormat(file?.format) || !validFormat(value?.format) || !Number.isSafeInteger(value.size) ||
      value.size < 0 || value.size > MAX_FILE_BYTES || typeof text !== 'string' || text.length > value.size ||
      !text.isWellFormed() || /[\r\0]/.test(text)) return false
  const actual = value.format
  const expected = layout(file.format, text, actual.mixed)
  return !!expected && actual.bom === expected.bom && actual.eol === expected.eol &&
    actual.finalNewline === expected.finalNewline && (actual.mixed !== undefined) === expected.mixed &&
    value.size === encoder.encode(text).length + (expected.bom ? 3 : 0) + expected.extra
}

// `after` has already been normalized to LF. Do not trim or force a final newline.
export function storedText({ bom, eol, mixed }, after) {
  const fallback = endings[names.indexOf(eol)] || '\n'
  let text = after
  if (mixed) {
    const next = mappedEndings(mixed, fallback)
    text = after.replace(/\n/g, (_, offset) => next(offset))
  } else if (fallback !== '\n') text = after.replaceAll('\n', fallback)
  return bom || after.startsWith('\uFEFF') ? '\uFEFF' + text : text
}
