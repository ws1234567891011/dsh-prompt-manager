import { randomUUID } from 'node:crypto'
import { normalize } from 'node:path'
import { z } from 'zod'

const MAX_FILES = 128, MAX_BYTES = 16 * 1024 * 1024, MAX_HITS = 200
const BATCH = 4, MAX_JOBS = 4, TIMEOUT = 120_000
const startInput = z.strictObject({
  workspaceIds: z.array(z.string().min(1).max(512)).min(1).max(2048),
  scopeKeys: z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(2048).optional(),
  query: z.string().min(1).max(256).refine(s => s.trim() !== '' && !/[\r\n\0]/.test(s) && s.isWellFormed()),
  caseSensitive: z.boolean().default(false),
})
const tokenInput = z.strictObject({ token: z.uuid() })
const reasons = new Set(['INVALID_FILE', 'UNSAFE_PATH', 'NOT_FILE', 'TOO_LARGE', 'INVALID_TEXT',
  'STALE_VERSION', 'ACCESS_DENIED', 'FILE_ACCESS_DENIED', 'IO_ERROR'])

function fail(code) {
  throw Object.assign(new Error(code), { code })
}

function check(signal) {
  if (signal?.aborted) fail('CANCELLED')
}

function parse(schema, input) {
  const result = schema.safeParse(input)
  if (!result.success) fail('INVALID_REQUEST')
  return result.data
}

// Only a confirmed removal or move invalidates a checkbox. An unavailable
// registry must stop the query too, but must not change the user's selection.
export class SearchScopeError extends Error {
  constructor(changed = [], unavailable = []) {
    const ids = [...new Set(changed)]
    super(ids.length ? '已选项目已移除或移动，请刷新列表。' : '暂时无法确认项目目录，请刷新后重试。')
    this.code = ids.length ? 'INVALID_FILE' : 'SEARCH_UNAVAILABLE'
    this.details = { changedWorkspaceIds: ids }
    if (unavailable.length) this.details.unavailableWorkspaceIds = [...new Set(unavailable)]
  }
}

async function verifyScope(files, expected, signal) {
  const ids = [...new Set(expected.map(item => item.workspaceId))]
  let index
  try { index = await files.indexProjects(ids) } catch {
    check(signal)
    throw new SearchScopeError()
  }
  check(signal)
  const registered = new Map(index.map(item => [item.workspaceId, item]))
  const selected = new Map(), changed = [], unavailable = []
  for (const { workspaceId, path, scopeKey } of expected) {
    const item = registered.get(workspaceId)
    if (!item && /[\\/]/.test(workspaceId)) fail('INVALID_REQUEST')
    if (!item || item.scopeChanged || (path && item.path && item.path !== path) ||
        (item.scopeKey && item.scopeKey !== scopeKey)) changed.push(workspaceId)
    else if (!item.path || !item.scopeKey || item.scopeUnavailable) unavailable.push(workspaceId)
    else selected.set(workspaceId, { workspaceId, path: item.path, scopeKey })
  }
  if (changed.length || unavailable.length) throw new SearchScopeError(changed, unavailable)
  return selected
}

function skip(output, workspaceId, reason, file) {
  output.skipped.push({ workspaceId, ...(file && { id: file.id, path: file.path }),
    reason: reasons.has(reason) ? reason : 'IO_ERROR' })
}

// Only paths returned by the file service are considered. It canonicalizes each path,
// rejects links and checks the workspace again on read; this key grants no authority.
function pathKey(path) {
  const key = normalize(path)
  return process.platform === 'win32' ? key.toLowerCase() : key
}

async function probe(files, project, signal) {
  check(signal)
  try {
    const group = await files.describeProject(project.workspaceId, signal)
    if (group.scopeChanged || group.workspaceId !== project.workspaceId || (group.path && group.path !== project.path) ||
        (group.scopeKey && group.scopeKey !== project.scopeKey)) return { changed: true }
    if (!group.path || group.scopeUnavailable) return { unresolved: true }
    if (group.projectIssue) return { reason: 'IO_ERROR' }
    return { files: group.files }
  } catch (error) {
    check(signal)
    return { reason: error?.code || 'IO_ERROR' }
  }
}

async function open(files, file, signal) {
  check(signal)
  try {
    // Reserve the entire on-disk size, including BOM and CRLF. A concurrent grow must
    // fail at the byte reader rather than letting multiple reads overrun the budget.
    const current = await files.read(null, file.id, file.workspaceId, signal, file.size)
    if (current.workspaceId !== file.workspaceId || current.id !== file.id || current.path !== file.path ||
        current.scope !== 'project' || current.status !== 'exists' || !current.version || current.size !== file.size ||
        Buffer.byteLength(current.text) > file.size) return { reason: 'STALE_VERSION' }
    return { current }
  } catch (error) {
    check(signal)
    return { reason: error?.code || 'IO_ERROR' }
  }
}

function snippet(text, start, end, match) {
  let left = Math.max(start, match.index - 48)
  let right = Math.min(end, match.index + match[0].length + 48)
  if (left > start && /[\uDC00-\uDFFF]/.test(text[left])) left--
  if (right < end && /[\uD800-\uDBFF]/.test(text[right - 1])) right++
  return (left > start ? '…' : '') + text.slice(left, right) + (right < end ? '…' : '')
}

// The file service returns LF-normalized text. Jump to the next line after a hit;
// do not allocate an array of lines for a 1 MiB file full of newlines.
function matchLines(job, file, hits) {
  const { text, id, workspaceId, workspaceTitle, name, path, version } = file
  const pattern = job.pattern
  let start = 0, line = 1
  while (start < text.length) {
    pattern.lastIndex = start
    const match = pattern.exec(text)
    if (!match) break
    let end = text.indexOf('\n', start)
    while (end !== -1 && end < match.index) {
      line++
      start = end + 1
      end = text.indexOf('\n', start)
    }
    if (end === -1) end = text.length
    hits.push({ id, workspaceId, workspaceTitle, name, path, version, line,
      column: match.index - start + 1, snippet: snippet(text, start, end, match) })
    if (++job.stats.hits === MAX_HITS) {
      job.limit = 'hits'
      break
    }
    start = end + 1
    line++
  }
}

async function advance(files, job, projects) {
  const { stats, signal, pending } = job
  const output = { hits: [], skipped: [] }
  if (!pending.length) {
    const groups = await Promise.all(projects.map(item => probe(files, item, signal)))
    check(signal)
    const changed = projects.filter((_, i) => groups[i].changed).map(item => item.workspaceId)
    const unavailable = projects.filter((_, i) => groups[i].unresolved).map(item => item.workspaceId)
    if (changed.length || unavailable.length) throw new SearchScopeError(changed, unavailable)
    stats.projects += projects.length
    for (const [i, group] of groups.entries()) {
      if (job.seen.size === MAX_FILES) break
      const { workspaceId } = projects[i]
      if (group.reason) {
        skip(output, workspaceId, group.reason)
        continue
      }
      for (const file of group.files) {
        if (job.seen.size === MAX_FILES) break
        if (file.status === 'missing') continue
        if (file.scope !== 'project' || file.workspaceId !== workspaceId) {
          skip(output, workspaceId, 'INVALID_FILE')
          continue
        }
        // Bound the queue as well as the reads, even for deeply nested or inaccessible trees.
        const { id, path, status, size, reason } = file
        const key = pathKey(path)
        if (job.seen.has(key)) { stats.duplicates++; continue }
        job.seen.add(key)
        job.tracked.add(projects[i])
        pending.push({ workspaceId, id, path, status, size, reason })
      }
    }
  }

  const batch = []
  for (const file of pending.splice(0, BATCH)) {
    stats.files++
    if (file.status !== 'exists') { skip(output, file.workspaceId, file.reason, file); continue }
    if (!Number.isSafeInteger(file.size) || file.size < 0 || file.size > 1024 * 1024) {
      skip(output, file.workspaceId, 'TOO_LARGE', file)
      continue
    }
    if (stats.bytes + file.size > MAX_BYTES) { job.limit = 'bytes'; break }
    stats.bytes += file.size
    if (file.size) batch.push(file)
    if (stats.bytes === MAX_BYTES) { job.limit = 'bytes'; break }
  }
  if (!job.limit && stats.files === MAX_FILES) job.limit = 'files'

  const results = await Promise.all(batch.map(file => open(files, file, signal)))
  check(signal)
  for (const [i, result] of results.entries()) {
    if (result.reason) skip(output, batch[i].workspaceId, result.reason, batch[i])
    else if (job.limit !== 'hits') matchLines(job, result.current, output.hits)
  }
  stats.skipped += output.skipped.length
  const limited = job.limit !== null
  const done = limited || (!pending.length && stats.projects === stats.totalProjects)
  return { ...output, stats: { ...stats }, done, limited, limit: job.limit }
}

// A search is scoped to this owner endpoint set. Between calls retain only selectors,
// metadata, an escaped query and counters; no bodies, hits or error objects are cached.
export function searchEndpoints(files, disposeSignal) {
  const jobs = new Map()

  function release(token) {
    const job = jobs.get(token)
    if (!job) return false
    jobs.delete(token)
    clearTimeout(job.timer)
    job.controller.abort()
    return true
  }

  function arm(token, job) {
    clearTimeout(job.timer)
    job.timer = setTimeout(() => release(token), TIMEOUT)
    job.timer.unref()
  }

  disposeSignal?.addEventListener('abort', () => {
    for (const token of jobs.keys()) release(token)
  }, { once: true })

  async function searchStart(input, signal) {
    check(disposeSignal)
    check(signal)
    const { workspaceIds, scopeKeys, query, caseSensitive } = parse(startInput, input)
    if (scopeKeys && scopeKeys.length !== workspaceIds.length) fail('INVALID_REQUEST')
    const selected = await verifyScope(files, workspaceIds.map((workspaceId, i) => ({ workspaceId, scopeKey: scopeKeys?.[i] })), signal)
    check(disposeSignal)
    check(signal)
    if (jobs.size >= MAX_JOBS) fail('INVALID_REQUEST')
    const projects = [...selected.values()]
    const literal = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const controller = new AbortController()
    const job = {
      projects, pattern: new RegExp(literal, caseSensitive ? 'gu' : 'giu'), controller, signal: controller.signal,
      seen: new Set(), tracked: new Set(), pending: [], busy: false, limit: null,
      stats: { projects: 0, totalProjects: projects.length, files: 0, bytes: 0, hits: 0, skipped: 0, duplicates: 0 },
    }
    const token = randomUUID()
    jobs.set(token, job)
    arm(token, job)
    return { token }
  }

  async function searchNext(input, signal) {
    const { token } = parse(tokenInput, input)
    const job = jobs.get(token)
    if (!job) fail('CANCELLED')
    if (job.busy) fail('INVALID_REQUEST')
    job.busy = true
    const cancel = () => release(token)
    signal?.addEventListener('abort', cancel, { once: true })
    try {
      check(signal)
      // Recheck prior file owners even when this page only drains the queue.
      // Bound intermediate checks by the file budget + current batch; validate
      // the entire selection again before declaring the search complete.
      const start = job.stats.projects
      const projects = job.pending.length ? [] : job.projects.slice(start, start + BATCH)
      const watching = [...job.tracked, ...projects]
      await verifyScope(files, watching, job.signal)
      check(job.signal)
      const result = await advance(files, job, projects)
      check(job.signal)
      await verifyScope(files, result.done ? job.projects : watching, job.signal)
      check(job.signal)
      if (result.done) release(token)
      else arm(token, job)
      return result
    } catch (error) {
      release(token)
      throw error
    } finally {
      signal?.removeEventListener('abort', cancel)
      job.busy = false
    }
  }

  async function searchCancel(input) {
    const { token } = parse(tokenInput, input)
    return { cancelled: release(token) }
  }

  return { searchStart, searchNext, searchCancel }
}
