export const findLabels = {
  findTitle: ['搜索项目正文', 'Search project contents'],
  findChoose: ['勾选要搜索的项目', 'Select projects to search'],
  findChosen: ['已选 {count} 个项目', 'Projects selected: {count}'],
  findClear: ['清空勾选', 'Deselect all'],
  findFilter: ['筛选项目名称或路径', 'Filter by project name or path'],
  findNoProjects: ['没有可搜索的已登记项目。', 'No registered projects to search.'],
  findNoOptions: ['没有匹配的项目。', 'No matching projects.'],
  findMore: ['显示更多项目（剩余 {count}）', 'Show more projects ({count} left)'],
  findMax: ['一次最多勾选 2048 个项目。', 'Select up to 2,048 projects per search.'],
  findScopeChanged: ['已选项目已移除或移动。请点击面板内的「刷新」，核对目录后重新勾选。', 'A selected project moved or was removed. Use Refresh in this panel, check the paths and select again.'],
  findScopeUnavailable: ['暂时无法核对部分项目的目录，已保留这些项目的勾选。请重试、刷新或取消勾选不可用的项目。', 'Some folders could not be verified. Those projects remain selected. Retry, refresh or deselect unavailable projects.'],
  findQuery: ['搜索已保存的指令文件', 'Search saved instruction files'],
  findInvalid: ['请输入非空的单行文本，最多 256 个字符。', 'Enter nonblank, single-line text (up to 256 characters).'],
  findCase: ['区分大小写', 'Match case'], findStart: ['搜索', 'Search'],
  findHint: ['按原文查找，每行只列首处。上限：128 个文件、16 MiB、200 行。', 'Literal search, first match per line. Limits: 128 files, 16 MiB, 200 lines.'],
  findSearching: ['正在搜索…', 'Searching…'], findStopped: ['已停止搜索。', 'Search stopped.'],
  findExpired: ['搜索已中断或过期，请重新搜索。', 'Search interrupted or expired. Search again.'],
  findFailed: ['搜索失败，请检查连接和项目范围后重试。', 'Search failed. Check the connection and selected projects, then retry.'],
  findStats: ['项目 {projects}/{total} · 文件 {files} · 命中 {hits} 行', 'Projects {projects}/{total} · Files {files} · Matching lines {hits}'],
  findNone: ['在已检查的文件中没有匹配。', 'No matches in the files checked.'],
  findDuplicates: ['已忽略 {count} 个重复文件。', 'Duplicate files ignored: {count}.'],
  findSkipped: ['跳过 {count} 项，查看原因', 'Skipped: {count} — show reasons'],
  findChanged: ['文件在搜索时发生变化。', 'File changed during search.'],
  findFiles: ['已达 128 个文件上限，结果可能不完整。', '128-file limit reached. Results may be incomplete.'],
  findBytes: ['受 16 MiB 读取上限限制，结果可能不完整。', 'Search stopped at the 16 MiB read budget. Results may be incomplete.'],
  findHits: ['仅显示前 200 行命中，请缩小范围。', 'Showing the first 200 matching lines. Narrow the search.'],
  findPosition: ['第 {line} 行，第 {column} 列', 'Line {line}, column {column}'],
}

// Match the Host's single-line, literal /u search. Never lowercase the body:
// case conversion can change its UTF-16 length, invalidating textarea offsets.
export function validFindQuery(query) {
  return typeof query === 'string' && query.length <= 256 && !!query.trim() && !/[\r\n\0\uD800-\uDFFF]/u.test(query)
}

export function findPattern(query, caseSensitive) {
  return new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), caseSensitive ? 'gu' : 'giu')
}

export function locateHit(hit, text, query, caseSensitive = false, trustCoordinates = true) {
  if (!validFindQuery(query) || typeof text !== 'string' || !Number.isSafeInteger(hit?.line) || hit.line < 1 ||
      !Number.isSafeInteger(hit.column) || hit.column < 1) return null
  const pattern = findPattern(query, caseSensitive)
  // Another occurrence may have moved into exactly the original position.
  if (trustCoordinates) {
    let rowStart = 0
    for (let line = 1; line < hit.line; line++) {
      rowStart = text.indexOf('\n', rowStart) + 1
      if (!rowStart) break
    }
    if (rowStart || hit.line === 1) {
      const start = rowStart + hit.column - 1
      const newline = text.indexOf('\n', rowStart)
      if (start < (newline === -1 ? text.length : newline)) {
        pattern.lastIndex = start
        const match = pattern.exec(text)
        if (match?.index === start) return { start, end: start + match[0].length }
      }
    }
  }
  // If the coordinates went stale, even two overlapping occurrences are ambiguous.
  pattern.lastIndex = 0
  const only = pattern.exec(text)
  if (!only) return null
  const start = only.index
  pattern.lastIndex = start + (text.codePointAt(start) > 0xffff ? 2 : 1)
  return pattern.exec(text) ? null : { start, end: start + only[0].length }
}

// The current session's directory is not a search target unless it is registered.
export function findProjects(listing) {
  const projects = new Map()
  if (!listing?.registryError) for (const item of listing?.workspaces ?? []) {
    const id = item.workspaceId
    if (typeof id === 'string' && id && id.length <= 512 && !item.scopeChanged && !projects.has(id)) projects.set(id, item)
  }
  return projects
}

export const scopeUnavailable = item => !item.path || !!item.scopeUnavailable

export function selectedProjects(projects, checked, retainUnavailable = false) {
  return [...checked].filter(([id, path]) => {
    const item = projects.get(id)
    return item && (!item.path || item.path === path) && (retainUnavailable || !scopeUnavailable(item))
  }).map(([id]) => id)
}

// An empty intermediate index isn't evidence that projects were removed.
// Keep the selection, but don't allow a new query until the index is authoritative.
export function searchScope(listing, projects, checked) {
  if (listing.indexPending) return { workspaceIds: [], status: 'loading' }
  if (listing.registryError) return { workspaceIds: [], status: 'registryError' }
  const workspaceIds = selectedProjects(projects, checked, true)
  if (workspaceIds.length !== checked.size) return { workspaceIds, status: 'findScopeChanged' }
  if (workspaceIds.some(id => scopeUnavailable(projects.get(id)))) return { workspaceIds: [], status: 'findScopeUnavailable' }
  return { workspaceIds, status: null }
}

// After dropping a moved project, a remaining offline selection may still block
// the search. Keep the first warning visible alongside the second, never old hits.
export function scopeResult(previous, status) {
  return status === 'findScopeChanged' || (status === 'findScopeUnavailable' && previous.error === 'findScopeChanged')
    ? { error: 'findScopeChanged' } : {}
}

export function groupHits(hits) {
  const groups = new Map(), files = new Map()
  for (const hit of hits) {
    const key = /^[a-z]:[\\/]|^\\\\/i.test(hit.path) ? hit.path.replaceAll('\\', '/').toLowerCase() : hit.path
    if (!files.has(key)) {
      const file = { path: hit.path, lines: new Map() }
      files.set(key, file)
      if (!groups.has(hit.workspaceId)) groups.set(hit.workspaceId, [])
      groups.get(hit.workspaceId).push(file)
    }
    const { lines } = files.get(key)
    if (!lines.has(hit.line)) lines.set(hit.line, hit)
  }
  return groups
}

// Invalidate locally before any RPC. If searchStart is still in flight, its eventual
// token must also be released, without ever asking for its first page.
export function createFindRunner() {
  let active = null
  async function release(job) {
    try { await job.call('searchCancel', { token: job.token }) }
    catch { /* A disconnected Host also expires idle tokens. */ }
  }
  function cancel() {
    const job = active
    active = null
    if (job?.token) void release(job)
  }
  async function run(call, input, publish) {
    cancel()
    const job = active = { call }
    publish({ running: true })
    try {
      const { token } = await call('searchStart', input)
      if (!token || typeof token !== 'string') throw new Error('Invalid search token')
      job.token = token
      if (active !== job) return release(job)
      let hits = [], skipped = []
      while (active === job) {
        const page = await call('searchNext', { token })
        if (active !== job) return
        if (typeof page.done !== 'boolean' || !page.stats || !Array.isArray(page.hits) || !Array.isArray(page.skipped)) {
          throw new Error('Invalid search page')
        }
        hits = hits.concat(page.hits)
        skipped = skipped.concat(page.skipped)
        if (page.done) active = null
        publish({ running: !page.done, stats: page.stats, limit: page.limit, hits, skipped })
      }
    } catch (error) {
      if (active !== job) return
      cancel()
      if (error?.code === 'INVALID_FILE' || error?.code === 'SEARCH_UNAVAILABLE') {
        const moved = error.code === 'INVALID_FILE'
        const result = { error: moved ? 'findScopeChanged' : 'findScopeUnavailable' }
        for (const key of moved ? ['changedWorkspaceIds', 'unavailableWorkspaceIds'] : ['unavailableWorkspaceIds']) {
          if (!Array.isArray(error.details?.[key])) continue
          const ids = new Set(error.details[key])
          const affected = input.workspaceIds.filter(id => ids.has(id))
          if (affected.length) result[key] = affected
        }
        publish(result)
      } else {
        publish({ error: error?.code === 'CANCELLED' ? 'findExpired'
          : error?.code === 'ACCESS_DENIED' ? 'ACCESS_DENIED' : 'findFailed' })
      }
    }
  }
  return { run, cancel }
}
