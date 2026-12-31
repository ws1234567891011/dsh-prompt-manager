import { createHash } from 'node:crypto'
import { lstat as nativeLstat, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileFormat, MAX_FILE_BYTES as MAX_BYTES, storedText } from './format.js'

const NAMES = ['AGENTS.md', 'CLAUDE.md', 'AGENTS.local.md', 'CLAUDE.local.md']
const messages = {
  CANCELLED: '操作已取消。',
  INVALID_FILE: '指令文件不在当前可编辑范围，请刷新列表。',
  UNSAFE_PATH: '路径包含链接或指向范围外，无法安全操作。',
  NOT_FILE: '目标不是普通文件。',
  TOO_LARGE: '单个文件不得超过 1 MiB。',
  INVALID_TEXT: '仅支持有效的 UTF-8 文本，不能含空字符。',
  STALE_VERSION: '文件已在其他位置更改，请重新载入后再试。',
  READ_ONLY: '当前文件权限为只读。请在允许写入的本机会话中重新检查更改。',
  OUTSIDE_WORKSPACE: '目标不在允许写入的目录内。请选择有权写入目标目录的本机会话。',
  SESSION_UNAVAILABLE: '本机会话不可用或已切换至远程。请选定本机会话后重新检查更改。',
  POLICY_UNAVAILABLE: '无法确认当前文件权限。请检查会话状态后再试。',
  FILE_ACCESS_DENIED: '系统拒绝访问。请检查文件及上级目录的权限、只读属性和文件占用。',
  UNKNOWN_SAVE: '无法确认文件是否已经写入。请重新读取核对。',
  IO_ERROR: '文件操作失败，请检查路径和访问权限。',
}

function failure(code) {
  return Object.assign(new Error(messages[code]), { code })
}

function errorCode(error) {
  const code = error?.code
  if (Object.hasOwn(messages, code)) return code
  if (['FS_STALE_VERSION', 'FS_NOT_OBSERVED', 'FS_ALREADY_EXISTS', 'FS_NOT_FOUND', 'ENOENT', 'EEXIST'].includes(code)) return 'STALE_VERSION'
  if (code === 'FS_SANDBOX_DENIED') return 'OUTSIDE_WORKSPACE'
  if (['FS_PERMISSION_DENIED', 'EACCES', 'EPERM', 'EROFS'].includes(code)) return 'FILE_ACCESS_DENIED'
  if (['FS_NOT_REGULAR_FILE', 'FS_NOT_DIRECTORY', 'EISDIR', 'ENOTDIR'].includes(code)) return 'NOT_FILE'
  if (code === 'FS_TOO_LARGE') return 'TOO_LARGE'
  if (code === 'FS_NOT_TEXT') return 'INVALID_TEXT'
  if (code === 'ELOOP') return 'UNSAFE_PATH'
  return 'IO_ERROR'
}

function homePath(option, env, fallback) {
  const path = option ?? (env?.trim() ? env : fallback)
  if (path === '~') return homedir()
  return resolve(/^~[\\/]/.test(path) ? join(homedir(), path.slice(2)) : path)
}

function localPath(path) {
  return typeof path === 'string' && isAbsolute(path) && !path.includes('\0') &&
    (process.platform !== 'win32' || /^[a-z]:[\\/]/i.test(path))
}

function ancestors(dir) {
  const dirs = [dir]
  while (dir !== dirname(dir)) dirs.push(dir = dirname(dir))
  return dirs.reverse()
}

// Reject intermediate links too, including dangling links above not-yet-created homes.
async function checkDirectory(fs, path, allowMissing, signal) {
  if (!localPath(path)) throw failure('UNSAFE_PATH')
  for (const dir of ancestors(path)) {
    signal?.throwIfAborted()
    const entry = await fs.lstat(dir, undefined, signal)
    if (entry === undefined && allowMissing) {
      await checkCanonicalDirectory(dirname(dir))
      return
    }
    if (entry?.type !== 'directory') throw failure('UNSAFE_PATH')
  }
  await checkCanonicalDirectory(path)
}

// Some Windows runtimes report a junction as a plain directory in lstat.
// Check the existing parent even when the final file has not been created yet.
async function checkCanonicalDirectory(path) {
  if (process.platform === 'win32' && relative(path, await realpath(path)) !== '') throw failure('UNSAFE_PATH')
}

async function resolveExact(fs, path, signal) {
  const target = await fs.resolve(path, { signal })
  const canonical = fs.processPath(target)
  if (!localPath(canonical) || relative(path, canonical) !== '') throw failure('UNSAFE_PATH')
  return target
}

function sessionDirectory(ctx, sessionId) {
  if (!sessionId) return { projectIssue: 'no-session' }
  const session = ctx.sessions.get(sessionId)
  if (!session) return { projectIssue: 'unavailable' }
  if (ctx.workingDirectory.host(session)) return { projectIssue: 'remote' }
  const path = ctx.workingDirectory.get(session)
  return localPath(path) ? { cwd: resolve(path) } : { projectIssue: 'unavailable' }
}

// DSH 0.4 owns the directory in the environment, not on the Workspace.
// Do not fall back to an obsolete path when a modern record cannot be resolved.
function workspacePath(registry, workspace) {
  try {
    const modern = 'defaultEnvironmentId' in workspace || 'environments' in registry
    if (modern && (typeof workspace.defaultEnvironmentId !== 'string' || !workspace.defaultEnvironmentId)) return ''
    const path = modern ? registry.environments.mainDirectory(workspace.defaultEnvironmentId) : workspace.path
    return localPath(path) ? path : ''
  } catch { return '' }
}

// Bind a search selection to the directory displayed in the owner's index.
// This is a freshness check only; file access still rebuilds the allowlist.
function workspaceScope(id, path) {
  return path ? createHash('sha256').update(JSON.stringify([id, path])).digest('hex') : null
}

// Resolve the live policy at the write boundary, not when the editor opened or
// before the queue drained. Never substitute a workspace's path or widen a mode.
function writePolicy(ctx, sessionId) {
  let session
  if (sessionId !== null) {
    try {
      session = ctx.sessions.get(sessionId)
      if (!session || session.id !== sessionId || ctx.workingDirectory.host(session)) throw failure('SESSION_UNAVAILABLE')
    } catch { throw failure('SESSION_UNAVAILABLE') }
  }
  let policy
  try {
    const service = ctx.get('sandboxPolicy')
    policy = session ? service.resolve({ session }) : service.resolve()
  } catch { throw failure('POLICY_UNAVAILABLE') }
  if (!policy || policy.sessionId !== session?.id || !localPath(policy.workspaceRoot) ||
      !['read-only', 'workspace-write', 'danger-full-access'].includes(policy.mode)) throw failure('POLICY_UNAVAILABLE')
  if (policy.mode === 'read-only') throw failure('READ_ONLY')
  return policy
}

async function project(ctx, sessionId, workspace, signal) {
  const absent = { cwd: null, projectRoot: null, projectIssue: 'unavailable' }
  try {
    if (workspace && !localPath(workspace.path)) return absent
    const { cwd, projectIssue } = workspace ? { cwd: resolve(workspace.path) } : sessionDirectory(ctx, sessionId)
    if (projectIssue) return { ...absent, projectIssue }
    await checkDirectory(ctx.fs, cwd, false, signal)
    await resolveExact(ctx.fs, cwd, signal)
    // Worktrees can have a .git file rather than a directory. Only climb on confirmed absence.
    for (let dir = cwd; ; dir = dirname(dir)) {
      signal?.throwIfAborted()
      const marker = await ctx.fs.lstat(join(dir, '.git'), undefined, signal)
      if (marker && !['directory', 'file'].includes(marker.type)) return absent
      if (marker || dir === dirname(dir)) {
        return { cwd, projectRoot: marker ? dir : cwd, projectIssue: null }
      }
    }
  } catch {
    signal?.throwIfAborted()
    return absent
  }
}

function candidates(homes, sessionId, { cwd, projectRoot }, workspace) {
  const files = new Map()
  function add(scope, directory, name) {
    const path = join(directory, name)
    const key = process.platform === 'win32' ? path.toLowerCase() : path
    if (files.has(key)) return
    let identity = [scope, path]
    if (scope === 'project') {
      identity = workspace ? ['workspace', path, workspace.id, cwd, projectRoot] : [scope, path, sessionId, cwd, projectRoot]
    }
    const id = createHash('sha256').update(JSON.stringify(identity)).digest('hex')
    files.set(key, { id, scope, name, path, directory })
  }
  for (const dir of homes) add('global', dir, NAMES[0])
  if (projectRoot) {
    const chain = ancestors(cwd)
    for (const dir of chain.slice(chain.indexOf(projectRoot))) {
      for (const name of NAMES) add('project', dir, name)
    }
  }
  const entries = [...files.values()]
  if (!workspace) return entries
  // Retain the global paths in the deduplication set, but never grant them through a workspace ID.
  return entries.filter(f => f.scope === 'project').map(f => ({
    ...f, workspaceId: workspace.id, workspaceTitle: workspace.title,
  }))
}

async function inspect(fs, file, signal) {
  if (file.scope === 'global') await checkDirectory(fs, file.directory, true, signal)
  const entry = await fs.lstat(file.path, undefined, signal)
  if (entry?.type === 'symlink') throw failure('UNSAFE_PATH')
  if (entry && entry.type !== 'file') throw failure('NOT_FILE')
  const target = await resolveExact(fs, file.path, signal)
  const info = await fs.stat(target, signal)
  if (entry?.type !== info?.type) throw failure('STALE_VERSION')
  if (info === undefined) return { file: { ...file, status: 'missing' }, target, version: null }
  if (typeof info.version !== 'string' || !info.version) throw failure('IO_ERROR')
  // FsPathInfo does not expose link counts. Use host metadata only, never native content I/O.
  const stat = await nativeLstat(file.path)
  if (!stat.isFile() || stat.nlink !== 1) throw failure('UNSAFE_PATH')
  if (stat.size > MAX_BYTES || info.size > MAX_BYTES) throw failure('TOO_LARGE')
  return { file: { ...file, status: 'exists', size: stat.size }, target, version: info.version }
}

function normalize(text) {
  if (typeof text !== 'string' || text.includes('\0') || !text.isWellFormed()) throw failure('INVALID_TEXT')
  if (text.length > MAX_BYTES) throw failure('TOO_LARGE')
  return text.replace(/\r\n?/g, '\n')
}

function decode(bytes) {
  if (bytes.length > MAX_BYTES) throw failure('TOO_LARGE')
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    throw failure('INVALID_TEXT')
  }
}

export function createFileService(ctx, options = {}) {
  const homes = [
    homePath(options.dshHome, process.env.DSH_HOME, '~/.dsh'),
    homePath(options.agentsHome, process.env.DSH_AGENTS_HOME, '~/.agents'),
  ]

  async function describe(file, signal) {
    try {
      return (await inspect(ctx.fs, file, signal)).file
    } catch (error) {
      signal?.throwIfAborted()
      return { ...file, status: 'unavailable', reason: errorCode(error) }
    }
  }

  async function list(sessionId, signal) {
    const scope = await project(ctx, sessionId, undefined, signal)
    const files = await Promise.all(candidates(homes, sessionId, scope).map(file => describe(file, signal)))
    signal?.throwIfAborted()
    // Membership is a display hint, never a source of file permissions or a substitute for cwd.
    if (scope.cwd && ctx.workspaceRegistry?.environments) {
      try { scope.currentWorkspaceId = ctx.workspaceRegistry.resolveBySession(sessionId)?.id ?? null }
      catch { scope.currentWorkspaceId = null }
    }
    return { ...scope, files }
  }

  function registered(id) {
    if (typeof id !== 'string' || !id) throw failure('INVALID_FILE')
    const workspace = ctx.workspaceRegistry.get(id)
    if (!workspace || workspace.id !== id) throw failure('INVALID_FILE')
    return { id, path: workspacePath(ctx.workspaceRegistry, workspace), title: workspace.title }
  }

  // Only the initial index needs a full registry walk. Batches and searches
  // resolve fresh records by ID, without caching paths across requests.
  function indexProjects(ids) {
    const registry = ctx.workspaceRegistry
    const records = ids === undefined ? registry.list() : ids.flatMap(id => {
      const row = registry.get(id)
      return row?.id === id ? [row] : []
    })
    return records.map(workspace => {
      const { id, title } = workspace
      const path = workspacePath(registry, workspace)
      return { workspaceId: id, title, path, scopeKey: workspaceScope(id, path) }
    })
  }

  async function describeProject(workspaceId, signal) {
    signal?.throwIfAborted()
    const workspace = registered(workspaceId)
    const { id, path, title } = workspace
    const scope = await project(ctx, null, workspace, signal)
    const files = []
    for (const file of candidates(homes, null, scope, workspace)) {
      signal?.throwIfAborted()
      files.push(await describe(file, signal))
    }
    signal?.throwIfAborted()
    const current = ctx.workspaceRegistry.get(id)
    const currentPath = current && workspacePath(ctx.workspaceRegistry, current)
    const changed = current?.id !== id || !!(currentPath && path && currentPath !== path)
    const valid = !changed && currentPath === path && !scope.projectIssue
    return { workspaceId: id, title, path, projectRoot: valid ? scope.projectRoot : null,
      projectIssue: valid ? null : 'unavailable', files: valid ? files : [],
      ...(changed ? { scopeChanged: true } : (!path || !currentPath) && { scopeUnavailable: true }) }
  }

  async function listProjects(_sessionId, signal) {
    signal?.throwIfAborted()
    const workspaces = indexProjects()
    const results = new Array(workspaces.length)
    let next = 0
    // One outstanding metadata probe per worker; assignment by index preserves registry order.
    async function worker() {
      while (next < workspaces.length) {
        signal?.throwIfAborted()
        const index = next++
        const { workspaceId: id, path, title } = workspaces[index]
        try { results[index] = await describeProject(id, signal) } catch { signal?.throwIfAborted() }
        if (results[index]?.path !== path) results[index] = { workspaceId: id, title, path,
          projectRoot: null, projectIssue: 'unavailable', files: [] }
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, workspaces.length) }, worker))
    signal?.throwIfAborted()
    return results
  }

  // Rebuild the allowlist for every lookup. IDs are selectors, never paths or authority.
  async function lookup(sessionId, id, workspaceId, signal) {
    signal?.throwIfAborted()
    const workspace = workspaceId === undefined ? undefined : registered(workspaceId)
    const scope = await project(ctx, sessionId, workspace, signal)
    const file = candidates(homes, sessionId, scope, workspace).find(item => item.id === id)
    if (!file) throw failure('INVALID_FILE')
    const inspected = await inspect(ctx.fs, file, signal)
    if (workspace) {
      if (registered(workspaceId).path !== workspace.path) throw failure('INVALID_FILE')
    } else if (file.scope === 'project' && sessionDirectory(ctx, sessionId).cwd !== scope.cwd) {
      throw failure('INVALID_FILE')
    }
    return inspected
  }

  async function operate(action, sessionId, id, version, text, workspaceId, signal, maxBytes = MAX_BYTES) {
    let published = false
    try {
      if (!Number.isSafeInteger(maxBytes) || maxBytes < 0 || maxBytes > MAX_BYTES) throw failure('TOO_LARGE')
      const initial = await lookup(sessionId, id, workspaceId, signal)
      signal?.throwIfAborted()
      if (action !== 'read' && version !== initial.version) throw failure('STALE_VERSION')
      if (initial.file.size > maxBytes) throw failure('STALE_VERSION')
      // A short read can be valid UTF-8. It must never become a comparison
      // baseline, even when the file service still reports the same version.
      let original = ''
      if (initial.version !== null) {
        const raw = await ctx.fs.readBytes(initial.target, signal, maxBytes)
        signal?.throwIfAborted()
        if (raw.byteLength !== initial.file.size) throw failure('STALE_VERSION')
        original = decode(raw)
      }
      const before = normalize(original.replace(/^\uFEFF/, ''))
      const after = action === 'read' ? before : normalize(text)
      const format = fileFormat(original)
      const stored = action === 'read' || before === after ? original : storedText(format, after)
      if (normalize(stored.replace(/^\uFEFF/, '')) !== after) throw failure('INVALID_TEXT')
      const size = Buffer.byteLength(stored)
      if (size > MAX_BYTES) throw failure('TOO_LARGE')
      const savedFormat = stored === original ? format : fileFormat(stored)
      // Recheck the session, root, link chain and version after reading, before returning or publishing.
      const current = await lookup(sessionId, id, workspaceId, signal)
      signal?.throwIfAborted()
      if (current.version !== initial.version || current.file.size !== initial.file.size ||
          current.target.targetKey !== initial.target.targetKey) {
        throw failure('STALE_VERSION')
      }
      const change = initial.version === null ? 'create' : before === after ? 'unchanged' : 'update'
      if (action === 'preview') return { before, after, change, size, format: savedFormat }
      if (action === 'read' || change === 'unchanged') return { ...current.file, text: before, version: current.version, format }
      const guard = version === null ? { kind: 'createIfAbsent' } : { kind: 'replaceIfVersion', version }
      const bytes = Buffer.from(stored)
      const policy = writePolicy(ctx, sessionId)
      signal?.throwIfAborted()
      const result = await ctx.fs.writeBytes(current.target, bytes, guard, signal, policy)
      published = true
      if (typeof result?.version !== 'string' || !result.version) throw failure('IO_ERROR')
      // The host samples the version after publishing. Verify the bytes under that
      // version and re-authorize the original entry on both sides of the read.
      const written = await lookup(sessionId, id, workspaceId, signal)
      if (written.version !== result.version || written.target.targetKey !== current.target.targetKey) throw failure('STALE_VERSION')
      const actual = await ctx.fs.readBytes(written.target, signal, MAX_BYTES)
      const confirmed = await lookup(sessionId, id, workspaceId, signal)
      if (confirmed.version !== written.version || confirmed.target.targetKey !== written.target.targetKey ||
          written.file.size !== bytes.length || confirmed.file.size !== bytes.length ||
          !bytes.equals(actual)) throw failure('STALE_VERSION')
      return { ...confirmed.file, text: after, version: confirmed.version, format: savedFormat }
    } catch (error) {
      // A denial during verification is not a refusal of the write. Only a
      // positively observed conflict is conclusive once publication returned.
      if (published && error?.code !== 'STALE_VERSION') throw failure('UNKNOWN_SAVE')
      throw failure(signal?.aborted ? 'CANCELLED' : errorCode(error))
    }
  }

  return {
    list, indexProjects, describeProject,
    listProjects,
    read: (sessionId, id, workspaceId, signal, maxBytes) => operate('read', sessionId, id, undefined, undefined, workspaceId, signal, maxBytes),
    preview: (sessionId, id, version, text, workspaceId, signal) => operate('preview', sessionId, id, version, text, workspaceId, signal),
    save: (sessionId, id, version, text, workspaceId, signal) => operate('save', sessionId, id, version, text, workspaceId, signal),
  }
}
