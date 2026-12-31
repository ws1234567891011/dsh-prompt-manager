import { MAX_FILE_BYTES } from '../lib/format.js'
import { findPattern, SEARCH_LIMITS as max, SEARCH_SKIP_REASONS } from '../lib/shared.js'
import { nonempty, pathKey } from './project-state.js'
import { validVersion } from './snapshots.js'

const between = (n, min, limit) => Number.isSafeInteger(n) && n >= min && n <= limit
const selector = row => nonempty(row?.id) && nonempty(row.path)
const initial = { projects: 0, files: 0, bytes: 0, hits: 0, skipped: 0, duplicates: 0 }
const encoder = new TextEncoder()

// A clipped snippet may gain a leading ellipsis and one extra UTF-16 code unit
// on either side to keep a surrogate pair intact. Never highlight the ellipsis.
function highlight(hit, pattern, query) {
  const { line, column, snippet } = hit
  if (!between(line, 1, MAX_FILE_BYTES) || !between(column, 1, MAX_FILE_BYTES) ||
      !nonempty(snippet) || snippet.length > query.length + 2 * (max.margin + 2) ||
      /[\r\n]/.test(snippet) || !snippet.isWellFormed()) return null
  const before = column - 1
  const clipped = before > max.margin && snippet.startsWith('…')
  if (!clipped && before > max.margin && (before !== max.margin + 1 || snippet.codePointAt(0) <= 0xffff)) return null
  pattern.lastIndex = clipped ? 1 : 0
  const match = pattern.exec(snippet)
  if (!match) return null
  const expected = Math.min(before, max.margin + 1)
  if (match.index !== expected && !(clipped && before > expected && match.index === expected + 1 &&
      snippet.codePointAt(1) > 0xffff)) return null
  const end = pattern.lastIndex
  const trailing = snippet.length - end
  const cut = trailing > max.margin && snippet.endsWith('…')
  const right = trailing - Number(cut)
  if (right > max.margin && (right !== max.margin + 1 || snippet.codePointAt(end + max.margin - 1) <= 0xffff)) return null
  // Count the visible UTF-8 bytes, but not the ellipses added by the Host.
  // Each omitted UTF-16 unit and the truncated tail require at least one byte.
  const visible = snippet.slice(Number(clipped), snippet.length - Number(cut))
  const bytes = before - (match.index - Number(clipped)) + encoder.encode(visible).length + Number(cut)
  return { range: { start: match.index, end }, bytes }
}

function consistent(page, previous, total) {
  const { stats: s, hits, skipped, done, limit, limited } = page ?? {}
  if (!s || !Array.isArray(hits) || !Array.isArray(skipped) || typeof done !== 'boolean' ||
      limited !== (limit !== null) || (limited && !done) || s.totalProjects !== total ||
      !between(s.projects, Math.max(1, previous.projects), Math.min(total, previous.projects + max.batch)) ||
      !between(s.files, previous.files, Math.min(max.files, previous.files + max.batch)) ||
      !between(s.bytes, previous.bytes, Math.min(max.bytes, previous.bytes + (s.files - previous.files) * MAX_FILE_BYTES)) ||
      !between(s.duplicates, previous.duplicates, Number.MAX_SAFE_INTEGER) ||
      s.hits !== previous.hits + hits.length || s.hits > Math.min(s.bytes, max.hits) ||
      s.skipped !== previous.skipped + skipped.length || s.skipped > s.projects + s.files) return false
  const count = s.files - previous.files
  if (s.projects === previous.projects) {
    // Only a full file batch can leave a queue to be drained on the next page.
    if (!previous.canDrain || s.duplicates !== previous.duplicates || (!count && limit !== 'bytes')) return false
  } else if (s.projects !== Math.min(total, previous.projects + max.batch)) return false
  if (!done && s.projects === total && count < max.batch) return false
  if (s.hits === max.hits) return limit === 'hits'
  if (limit === 'bytes') return s.bytes === max.bytes || (s.bytes > max.bytes - MAX_FILE_BYTES &&
    count < max.batch && s.files < max.files)
  if (s.bytes === max.bytes) return false
  if (s.files === max.files) return limit === 'files'
  return limit === null && (!done || s.projects === total)
}

// The Host emits all hits in a file together, once, in line order. Check a page
// before publishing any part of it. A rejected page ends this collector's job.
export function searchPages({ workspaceIds, query, caseSensitive }) {
  const order = new Map([...new Set(workspaceIds)].map((id, i) => [id, i]))
  const pattern = findPattern(query, caseSensitive)
  const paths = new Set(), ids = new Set(), failed = new Set()
  let previous = initial, hits = [], skipped = [], firstProject = 0, closed = false
  function firstFile(row) {
    const key = pathKey(row.path)
    if (paths.has(key) || ids.has(row.id)) return false
    paths.add(key); ids.add(row.id)
    return true
  }
  return page => {
    if (closed) return null
    closed = true
    if (!consistent(page, previous, order.size)) return null
    const { stats, done, limit } = page
    if (stats.projects > previous.projects) firstProject = previous.projects
    const inScope = row => between(order.get(row?.workspaceId), firstProject, stats.projects - 1) && !failed.has(row.workspaceId)
    let lastProject = firstProject
    const projectSkips = new Set()
    const startCount = paths.size
    const next = []
    for (const row of page.skipped) {
      if (!inScope(row) || !SEARCH_SKIP_REASONS.includes(row.reason)) return null
      const { workspaceId, reason, id, path } = row
      if (id === undefined && path === undefined) {
        if (order.get(workspaceId) < previous.projects || projectSkips.has(workspaceId) || paths.size !== startCount) return null
        projectSkips.add(workspaceId)
        // An invalid candidate cannot carry a path, but other entries in the
        // same project may still be read. A failed probe has no such entries.
        if (reason !== 'INVALID_FILE') failed.add(workspaceId)
        next.push({ workspaceId, reason })
      } else {
        if (!selector(row) || !firstFile(row)) return null
        lastProject = Math.max(lastProject, order.get(workspaceId))
        next.push({ workspaceId, reason, id, path })
      }
    }
    const lines = []
    let last, fileBytes = 0, pageBytes = 0
    for (const row of page.hits) {
      if (!inScope(row) || !selector(row) || !validVersion(row.version) || !nonempty(row.name) ||
          (row.workspaceTitle != null && typeof row.workspaceTitle !== 'string')) return null
      const { workspaceId, workspaceTitle, id, path, name, version, line, column, snippet } = row
      const project = order.get(workspaceId)
      lastProject = Math.max(lastProject, project)
      if (last?.id === id) {
        if (last.path !== path || last.workspaceId !== workspaceId || last.version !== version ||
            last.workspaceTitle !== workspaceTitle || last.name !== name || last.line >= line) return null
      } else {
        if (!firstFile(row) || (last && project < order.get(last.workspaceId))) return null
        fileBytes = 0
      }
      const match = highlight(row, pattern, query)
      if (!match) return null
      const { range, bytes } = match
      const required = bytes + line - (last?.id === id ? last.line : 1)
      fileBytes += required
      pageBytes += required
      if (fileBytes > MAX_FILE_BYTES || pageBytes > stats.bytes - previous.bytes) return null
      // Never pass extra wire fields through to the file editor as selectors.
      lines.push({ workspaceId, workspaceTitle, id, path, name, version, line, column, snippet, range })
      last = row
    }
    const count = stats.files - previous.files
    if (paths.size - startCount > count) return null
    const { projects, totalProjects, files, bytes, hits: matched, skipped: omitted, duplicates } = stats
    const snapshot = { projects, totalProjects, files, bytes, hits: matched, skipped: omitted, duplicates }
    firstProject = lastProject
    previous = { ...snapshot, canDrain: count === max.batch }
    closed = done
    if (lines.length) hits = hits.concat(lines)
    if (next.length) skipped = skipped.concat(next)
    return { running: !done, stats: snapshot, limit, hits, skipped }
  }
}
