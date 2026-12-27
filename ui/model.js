import { diffLines } from 'diff'
import { assemble, sameRules } from '../lib/shared.js'

export function mainSession(state) {
  // An initial snapshot or a navigation handoff is NOT the sessionless
  // state. Do not use a retained view or the deployment fallback yet.
  if (state.phase === 'pending') return undefined
  const views = Object.values(state.byId).filter(item => (item.retainedBy.mainView ?? 0) > 0)
  return views.length > 1 ? undefined : views[0]?.id ?? null
}

export const pathKey = path => /^[a-z]:[\\/]/i.test(path) ? path.replaceAll('\\', '/').toLowerCase() : path
export const leaf = path => path.split(/[\\/]/).filter(Boolean).at(-1) || path

export function currentProject(workspaces, cwd, currentWorkspaceId) {
  if (!cwd || currentWorkspaceId === null) return
  const key = pathKey(cwd)
  const matches = item => !item.scopeChanged && !item.scopeUnavailable && pathKey(item.path) === key
  if (currentWorkspaceId !== undefined) return workspaces.find(item => item.workspaceId === currentWorkspaceId && matches(item))
  // Only legacy hosts can infer membership from a unique directory match.
  const candidates = workspaces.filter(matches)
  return candidates.length === 1 ? candidates[0] : undefined
}

// Pin the current directory without listing it twice. An unregistered worktree is session-bound.
export function projectGroups({ workspaces = [], cwd, currentWorkspaceId, projectRoot, files }) {
  const current = currentProject(workspaces, cwd, currentWorkspaceId)
  const groups = workspaces.map(item => ({ ...item, key: `workspace:${item.workspaceId}`, current: item === current }))
  if (current) {
    const first = groups.find(group => group.current)
    if (first.pending || first.projectIssue) {
      first.projectRoot = projectRoot; first.files = files.filter(file => file.scope === 'project')
      first.retry = !!first.projectIssue; first.projectIssue = null; first.sessionOnly = true
    }
    return [first, ...groups.filter(group => !group.current)]
  }
  if (!cwd) return groups
  return [{ key: `session:${cwd}`, current: true, sessionOnly: true, path: cwd, title: leaf(cwd), projectRoot,
    files: files.filter(file => file.scope === 'project') }, ...groups]
}

export function filterProjects(groups, query, existingOnly) {
  const terms = query.trim().toLowerCase().replaceAll('\\', '/').split(/\s+/).filter(Boolean)
  return groups.flatMap(group => {
    const project = `${group.title}\n${group.path}`.toLowerCase().replaceAll('\\', '/')
    const files = group.files.filter(file => {
      if (existingOnly && file.status !== 'exists') return false
      const path = file.path.toLowerCase().replaceAll('\\', '/')
      return terms.every(term => project.includes(term) || path.includes(term))
    })
    if (!files.length && (existingOnly || !terms.every(term => project.includes(term)))) return []
    return [{ ...group, files, count: group.files.filter(f => f.status === 'exists').length }]
  })
}

export function fileTarget(file, sessionId) {
  return file.workspaceId ? { workspaceId: file.workspaceId, id: file.id } : { sessionId, id: file.id }
}

export function fileEndpoint(action, file) {
  return action + (file.workspaceId ? 'ProjectFile' : 'File')
}

export function updateFileStatus(listing, value) {
  // A Git-root instruction can appear under more than one registered directory.
  const recent = new Map(listing.recent)
  recent.set(pathKey(value.path), { status: value.status, size: value.size, reason: value.reason })
  const update = files => files.map(file => pathKey(file.path) !== pathKey(value.path) || (file.status === 'unavailable' && file.id !== value.id) ? file
    : { ...file, status: value.status, size: value.size, reason: value.reason })
  return { ...listing, recent, files: update(listing.files),
    workspaces: listing.workspaces.map(group => ({ ...group, files: update(group.files) })) }
}

export function targetIssue(doc, listing, sessionId) {
  const file = doc?.file
  if (file?.scope !== 'project') return null
  if (!file.workspaceId) return sessionId !== doc.sessionId ? 'sessionChanged' : null
  const group = listing?.workspaces.find(item => item.workspaceId === file.workspaceId)
  if (group?.scopeChanged) return 'workspaceChanged'
  if (group?.pending || (!group && listing?.indexPending)) return 'loading'
  return group?.files.some(item => item.id === file.id && item.status !== 'unavailable') ? null : 'workspaceChanged'
}

export function rulesDoc({ revision, rules }, selected) {
  return { kind: 'rules', revision, base: rules, rules,
    selected: rules.find(r => r.id === selected)?.id ?? rules[0]?.id ?? null }
}

export function fileDoc(file, sessionId) {
  return { kind: 'file', file, sessionId, editing: file.status === 'exists', text: file.text }
}

export function changed(doc) {
  if (!doc) return false
  if (doc.kind === 'file') return doc.editing && (doc.file.version === null || doc.text !== doc.file.text)
  return !sameRules(doc.base, doc.rules)
}

export function reviewed(doc, preview) {
  if (doc.kind === 'rules') return { ...doc, rules: preview.rules }
  return { ...doc, text: preview.after }
}

export function destructive(doc) {
  if (doc.kind === 'rules') return !!assemble(doc.base) && !assemble(doc.rules)
  return doc.file.version !== null && doc.file.text.length > 0 && !doc.text.trim()
}

export function payload(doc, sessionId = doc.sessionId) {
  if (doc.kind === 'rules') return { revision: doc.revision, rules: doc.rules }
  if (!doc.file.workspaceId && doc.file.scope !== 'global' && doc.sessionId !== sessionId) throw { code: 'sessionChanged' }
  return { ...fileTarget(doc.file, sessionId), version: doc.file.version, text: doc.text }
}

export function move(rules, index, by) {
  const next = rules.slice()
  if (index < 0 || index >= next.length || !next[index + by]) return rules
  next.splice(index + by, 0, next.splice(index, 1)[0])
  return next
}

// Compare rule identities before diffing their bodies. Text that looks like a title cannot hide a deletion.
export function ruleChanges(before, after) {
  const index = rules => new Map(rules.map((rule, i) => [rule.id, { ...rule, position: i + 1 }]))
  const old = index(before), next = index(after)
  const changes = []
  for (const id of new Set([...next.keys(), ...old.keys()])) {
    const from = old.get(id), to = next.get(id)
    if (from && to && ['position', 'enabled', 'name', 'text'].every(key => from[key] === to[key])) continue
    changes.push({ id, from, to, type: !from ? 'added' : !to ? 'removed' : 'modified' })
  }
  return changes
}

export function againstLatest(doc, latest) {
  if (doc.kind === 'file') return { ...doc, file: latest, editing: true }
  return { ...doc, base: latest.rules, revision: latest.revision }
}

export function summary(rules) {
  const active = assemble(rules)
  return { active, bytes: new TextEncoder().encode(active).length, count: rules.filter(r => r.enabled).length }
}

export function compare(before, after) {
  if (before === after) return []
  // Avoid a quadratic change set or a huge token array for machine-generated documents.
  if (before.length + after.length > 300000) return null
  const parts = diffLines(before, after, { timeout: 80, maxEditLength: 512 })
  return parts?.map(part => ({ kind: part.added ? 'add' : part.removed ? 'del' : 'context', text: part.value })) ?? null
}
