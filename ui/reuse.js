import { MAX_FILE_BYTES } from '../lib/format.js'
import { fileInsights } from './insights.js'
import { changed, compare, fileDoc, fileEndpoint, fileTarget, pathKey, projectGroups, targetIssue } from './model.js'
import { textPages } from './paging.js'
import { matchesEntry, sameEntry, sameVersion, validFileSnapshot, validVersion } from './snapshots.js'

export const reuseLabels = {
  reuse: ['对比复用', 'Compare & reuse'],
  reuseFrom: ['来源项目或全局目录', 'Source project or global files'],
  reuseChoose: ['请选择…', 'Select…'],
  reuseSource: ['来源文件（只读）', 'Source file (read-only)'],
  reuseReload: ['重新读取来源', 'Reload source'],
  reuseTarget: ['目标草稿', 'Target draft'],
  reuseEmpty: ['没有可读取的已有文件。', 'No existing files are available to read.'],
  reusePartial: ['部分项目或文件暂时不可用。可继续使用已列出的来源，或返回列表重试。', 'Some projects or files are unavailable. Use a listed source or return to the list to retry.'],
  reuseSame: ['来源和目标是同一个文件，请另选来源。', 'Source and target are the same file. Choose another source.'],
  reuseEqual: ['来源与当前草稿的内容相同。', 'The source matches the current draft.'],
  reuseBlank: ['来源没有正文，不能用于追加或替换。', 'The source is blank and cannot be appended or used as a replacement.'],
  reuseLost: ['来源已移除或不可用，请重新选择。', 'The source was removed or is unavailable. Choose another file.'],
  reuseChanged: ['来源已更改，草稿未变。请重新读取并核对差异。', 'The source changed. Your draft is intact. Reload and review the changes.'],
  reuseCompare: ['目标草稿 → 来源文件', 'Target draft → source file'],
  reuseStats: ['新增 {add} 行，删除 {del} 行', '{add} lines added, {del} removed'],
  reuseBlankLines: ['空行：{count} 行', 'Blank lines: {count}'],
  reusePosition: ['第 {index} / {total} 处差异', 'Change {index} of {total}'],
  reusePrev: ['上一处差异', 'Previous change'], reuseNext: ['下一处差异', 'Next change'],
  reuseLarge: ['改为全文对照，不统计行数。长文本可分别翻页。', 'Showing both versions without line counts. Long texts have separate page controls.'],
  reusePage: ['第 {index} / {total} 页', 'Page {index} of {total}'],
  reuseJumpPage: ['跳转到指定页', 'Go to page'],
  reusePrevPage: ['上一页', 'Previous page'], reuseNextPage: ['下一页', 'Next page'],
  reuseAppend: ['追加到草稿', 'Append to draft'], reuseReplace: ['替换草稿', 'Replace draft'],
  reuseAppendBytes: ['追加后 {bytes} 字节', 'After appending: {bytes} bytes'],
  reuseReplaceBytes: ['替换后 {bytes} 字节', 'After replacing: {bytes} bytes'],
  reuseBudget: ['按目标文件格式计算，最多 1 MiB。', 'Based on the target file format. Limit: 1 MiB.'],
  reuseLong: ['追加后将超过 1 MiB，无法追加。', 'Appending would exceed 1 MiB.'],
  reuseReplaceLong: ['替换后将超过 1 MiB，无法替换。', 'Replacing would exceed 1 MiB.'],
  reuseInvalidDraft: ['目标草稿含无效字符，无法追加。请返回编辑修正。', 'Cannot append to a draft with invalid characters. Return to the editor to fix the draft.'],
  reuseQuestion: ['用来源全文替换目标草稿，包括尚未保存的修改？不会写入磁盘。', 'Replace the entire target draft, including unsaved edits, with the source text? Neither file will be written.'],
  reuseAppendDone: ['已追加到目标草稿，尚未保存。', 'Appended to the target draft. Not saved.'],
  reuseAlreadyAppended: ['此版本的来源文件已追加到当前草稿。', 'This version of the source file is already in the draft.'],
  reuseReplaceDone: ['已替换目标草稿，尚未保存。', 'Replaced the target draft. Not saved.'],
  reuseRestored: ['已恢复为上次读取的内容，无需保存。离开此页前可撤销。', 'Restored the last read version. No save is needed. You can undo before leaving this page.'],
  reuseVersionChanged: ['文件已在别处更改，未替换当前内容。点「撤销上次复用」找回原草稿并对比新版；点「返回编辑」重新读取，读取成功后将放弃撤销。', 'The file changed elsewhere. Undo last reuse to recover your draft and compare, or choose Back to editor to reload. A successful reload discards undo.'],
  reuseOpenUndo: ['暂未跳转。点「撤销上次复用」保留原草稿，或点「返回编辑」放弃撤销，然后再打开该项。', 'Navigation paused. Undo last reuse to keep your draft, or choose Back to editor to discard undo. Then open this item again.'],
  reuseEntryUndo: ['原入口暂不可用，未替换当前内容。请先点「撤销上次复用」找回草稿，再从可用入口打开同一路径。', 'The original entry is unavailable. Nothing was replaced. Undo last reuse to recover your draft, then reopen the same path from an available entry.'],
  reuseUndo: ['撤销上次复用', 'Undo last reuse'], reuseUndone: ['已还原复用前的草稿。', 'Previous draft restored.'],
  reuseNote: ['只修改目标草稿。可在此撤销上一次复用，返回编辑后再检查和保存。', 'Only the target draft changes. Undo the last reuse here, or return to the editor to review and save.'],
  reuseReturn: ['返回编辑', 'Back to editor'],
  returnToReuse: ['返回复用', 'Back to reuse'],
}

// Workspace-specific IDs can refer to the same shared ancestor on disk.
export function sameFile(a, b) {
  return a.id === b.id || pathKey(a.path) === pathKey(b.path)
}

export function reuseGroups(listing, sessionId, selectedKey) {
  const global = { key: 'global', files: listing.files.filter(file => file.scope === 'global' && !file.workspaceId) }
  const sessionKey = `session:${listing.cwd}`
  return [global, ...projectGroups(listing)].flatMap(group => {
    if (group.projectIssue) return []
    // Keep an active session selection through index loading, retries and completion.
    // Once probed, only paths still listed as readable in BOTH views may stay pinned.
    if (group.sessionOnly || (group.current && selectedKey === sessionKey)) {
      if (!sessionId || listing.projectIssue) return []
      const available = group.sessionOnly ? null : new Set(group.files.filter(file => file.scope === 'project' &&
        file.workspaceId === group.workspaceId && file.status === 'exists').map(file => pathKey(file.path)))
      const files = listing.files.filter(file => file.scope === 'project' && file.workspaceId === undefined &&
        file.status === 'exists' && (!available || available.has(pathKey(file.path))))
      if (files.length) return [{ ...group, key: sessionKey, path: listing.cwd, workspaceId: undefined, sessionOnly: true, files }]
      if (group.sessionOnly) return []
    }
    const files = group.files.filter(file => file.status === 'exists' && file.workspaceId === group.workspaceId &&
      (group.key === 'global' || file.scope === 'project'))
    return files.length ? [{ ...group, files }] : []
  })
}

export function reuseStatus({ registryError, indexPending, workspaces = [], files }, groups) {
  if (registryError) return 'registryError'
  if (indexPending || workspaces.some(item => item.pending)) return 'loadingProjects'
  const unavailable = file => file.status === 'unavailable'
  if (files.some(unavailable) || workspaces.some(item => item.projectIssue || item.files.some(unavailable))) return 'reusePartial'
  return groups.length ? null : 'reuseEmpty'
}

export function reuseTargetIssue(doc, listing, sessionId) {
  if (doc?.kind !== 'file' || !doc.editing || !listing) return 'INVALID_FILE'
  const issue = targetIssue(doc, listing, sessionId)
  if (issue) return issue
  const { file } = doc
  const group = file.workspaceId ? listing.workspaces.find(g => g.workspaceId === file.workspaceId) : listing
  if (file.scope === 'project' && (group?.projectIssue || (!file.workspaceId && !sessionId))) return 'INVALID_FILE'
  const entry = group?.files.find(item => sameEntry(item, file))
  if (!entry || entry.status === 'unavailable') return 'INVALID_FILE'
  return entry.status === (file.version === null ? 'missing' : 'exists') ? null : 'STALE_VERSION'
}

// Background probes for other projects must not reset this comparison.
export function sourceKey(file) {
  return file && JSON.stringify([file.workspaceId, file.scope, file.id, file.path, file.status])
}

function textIssue(text) {
  if (typeof text !== 'string' || text.includes('\0') || !text.isWellFormed()) return 'INVALID_TEXT'
  return text.length > MAX_FILE_BYTES || new TextEncoder().encode(text).length > MAX_FILE_BYTES ? 'TOO_LARGE' : null
}

// Both the preview and the final version check resolve an ID through the library.
// A late success or error must not affect a different selection or an unmounted editor.
export function createReuseReader() {
  let sequence = 0
  return {
    cancel() { sequence++ },
    async read({ doc, listing, sessionId, groupKey, call }, id, preview) {
      const ticket = ++sequence
      const issue = reuseTargetIssue(doc, listing, sessionId)
      if (issue) return { error: issue }
      const groups = reuseGroups(listing, sessionId, groupKey)
      const file = groups.filter(group => groupKey === undefined || groupKey === group.key)
        .flatMap(group => group.files).find(item => item.id === id)
      if (!file || (preview && !matchesEntry(file, preview))) return { error: 'reuseLost' }
      if (sameFile(doc.file, file)) return { error: 'reuseSame' }
      try {
        const value = await call(fileEndpoint('read', file), fileTarget(file, sessionId))
        if (sequence !== ticket) return null
        if (!value || !matchesEntry(file, value) || value.status !== 'exists' || !validVersion(value.version)) {
          return { error: 'reuseLost' }
        }
        if (preview && !sameVersion(value, preview)) return { error: 'reuseChanged' }
        return validFileSnapshot(value) ? { file: value } : { error: 'SNAPSHOT_INVALID' }
      } catch (err) {
        if (sequence !== ticket) return null
        const known = ['INVALID_FILE', 'UNSAFE_PATH', 'NOT_FILE', 'TOO_LARGE', 'INVALID_TEXT', 'ACCESS_DENIED', 'FILE_ACCESS_DENIED', 'IO_ERROR', 'CANCELLED']
        return { error: err?.code === 'STALE_VERSION' ? 'reuseChanged' : known.includes(err?.code) ? err.code : 'INTERNAL' }
      }
    },
  }
}

// Keep user whitespace verbatim. Add only the missing newline(s) for a Markdown paragraph break.
function appendText(before, after) {
  if (!before || before.endsWith('\n\n') || after.startsWith('\n\n')) return before + after
  const count = Number(before.endsWith('\n')) + Number(after.startsWith('\n'))
  return before + '\n'.repeat(2 - count) + after
}

function candidate(format, text, tooLarge) {
  // Legacy hosts did not send the target format. Keep the plain UTF-8 guard without claiming a stored size.
  const { problem, size } = format ? fileInsights(format, text) : { problem: textIssue(text) }
  const issue = !problem ? null : problem === 'INVALID_TEXT' ? problem : tooLarge
  return { text: issue ? null : text, issue, size }
}

// Unlike sourceKey (the authorized entry), an append belongs to a shared file version.
const appends = Symbol('appends')
const versionKey = file => JSON.stringify([pathKey(file.path), file.version])

// Review and switching entries can copy a draft without changing its content.
function appendedSources(doc) {
  const state = doc?.[appends]
  if (state && state.text === doc.text && state.target === versionKey(doc.file)) return state.sources
}

export function alreadyAppended(doc, source) {
  return !!source && !!appendedSources(doc)?.has(versionKey(source))
}

export function reusePlan(doc, source) {
  if (doc?.kind !== 'file' || !doc.editing || source?.status !== 'exists') return { issue: 'INVALID_FILE' }
  if (sameFile(doc.file, source)) return { issue: 'reuseSame' }
  if (doc.text === source.text) return { issue: 'reuseEqual' }
  const issue = textIssue(source.text)
  if (issue) return { issue }
  if (!source.text.trim()) return { issue: 'reuseBlank' }
  // Mixed line endings are positional. Measuring the source separately and adding sizes is not equivalent.
  const replace = candidate(doc.file.format, source.text, 'reuseReplaceLong')
  const append = alreadyAppended(doc, source) ? { text: null, issue: 'reuseAlreadyAppended' }
    : doc.text.length > MAX_FILE_BYTES ? { text: null, issue: 'reuseLong' }
    : candidate(doc.file.format, appendText(doc.text, source.text), 'reuseLong')
  return {
    append: append.text, appendIssue: append.issue, appendBytes: append.size,
    replace: replace.text, replaceIssue: replace.issue, replaceBytes: replace.size,
  }
}

export function reuseChange(doc, source, action, confirmed = false) {
  if (action !== 'append' && !(action === 'replace' && confirmed === true)) return null
  const text = reusePlan(doc, source)[action]
  if (typeof text !== 'string') return null
  const draft = { ...doc, text }
  const dirty = changed(draft)
  const after = dirty ? draft : fileDoc(doc.file, doc.sessionId)
  // Copy only the source keys, not the undo chain. Never modify the prior draft.
  if (action === 'append') {
    after[appends] = { target: versionKey(doc.file), text, sources: new Set(appendedSources(doc)).add(versionKey(source)) }
  } else delete after[appends]
  const notice = !dirty ? 'reuseRestored' : action === 'append' ? 'reuseAppendDone' : 'reuseReplaceDone'
  return { before: doc, after, sourceId: source.id, sourceVersion: source.version, action, notice }
}

export function undoReuse(doc, change) {
  return change && change.after === doc ? change.before : null
}

function lineCount(text) {
  if (!text) return 0
  let count = text.endsWith('\n') ? 0 : 1
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') count++
  return count
}

export function reuseDifference(target, source) {
  if (target === source) return { parts: [], add: 0, del: 0, total: 0 }
  if (target.length + source.length > 300000 || lineCount(target) + lineCount(source) > 30000) return null
  const parts = compare(target, source)
  if (!parts) return null
  const result = { add: 0, del: 0, total: 0 }
  result.parts = parts.map(({ kind, text }, index) => {
    if (kind === 'context') return { kind, text }
    const lines = lineCount(text)
    result[kind] += lines
    const start = index === 0 || parts[index - 1].kind === 'context'
    if (start) result.total++
    return { kind, text, hunk: result.total - 1, start, blankLines: /^[\r\n]+$/.test(text) ? lines : 0 }
  })
  return result
}

// Keep the plain-string API for consumers that do not render whitespace markers.
export function reusePages(text) {
  return textPages(text).map(page => page.text)
}
