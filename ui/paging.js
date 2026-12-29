import { lacksFinalNewline, whitespaceText } from './whitespace.js'

export const PAGE_SIZE = 8192

// A different target or snapshot must start at page one, even for identical text.
// Never use a (potentially megabyte-sized) body as a React key.
export function reviewKey(doc, latest) {
  const file = doc.file
  return JSON.stringify(file
    ? ['file', doc.sessionId, file.scope, file.workspaceId, file.id, file.path, file.version, !!latest, latest?.version]
    : ['rules', doc.revision, doc.selected, latest?.revision])
}

// Prefer complete lines, but keep both the page size and page count bounded for
// long lines, dense blank lines and mixed line endings. Offsets are UTF-16 units.
export function textPages(text) {
  const pages = []
  let start = 0
  while (text.length - start > PAGE_SIZE) {
    let end = start + PAGE_SIZE
    if ((text[end - 1] === '\r' && text[end] === '\n') ||
        (/[\uD800-\uDBFF]/.test(text[end - 1]) && /[\uDC00-\uDFFF]/.test(text[end]))) end--
    const chunk = text.slice(start, end)
    const newline = Math.max(chunk.lastIndexOf('\n'), chunk.lastIndexOf('\r'))
    if (newline >= PAGE_SIZE / 2) end = start + newline + 1
    pages.push({ text: text.slice(start, end) })
    start = end
  }
  pages.push({ text: text.slice(start) })

  // A split run of spaces is trailing only if it continues to a newline or EOF.
  // Propagate the answer backwards once, even for many pages of indentation.
  let blankToEol = true
  for (let i = pages.length - 1; i >= 0; i--) {
    const page = pages[i]
    page.blankToEol = blankToEol
    const openLine = lacksFinalNewline(page.text)
    page.continued = i > 0 && lacksFinalNewline(pages[i - 1].text)
    page.continues = i < pages.length - 1 && openLine
    page.noNewline = i === pages.length - 1 && openLine
    const first = page.text.search(/[^ \t]/)
    if (first !== -1) blankToEol = /[\r\n]/.test(page.text[first])
  }
  return pages
}

// Count only the visible page. A CRLF is one break, not two blank lines.
export function pageBlank(text) {
  if (!text || /[^ \t\r\n]/.test(text)) return null
  let breaks = 0, spaces = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === ' ' || text[i] === '\t') spaces++
    else if (text[i] !== '\n' || text[i - 1] !== '\r') breaks++
  }
  return { breaks, spaces }
}

export function pageText(page, show) {
  return whitespaceText(page.text, show, page.blankToEol)
}
