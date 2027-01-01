import { diffArrays } from 'diff'
import { againstLatest, changed } from './model.js'

export const mergeLabels = {
  mergePaused: ['已恢复上次对比时的版本和选择。生成草稿后仍需重新检查。', 'Restored the versions and choices from your last comparison. Review the resulting draft again before saving.'],
  mergeSnapshot: ['对比时的版本', 'Compared version'],
  mergeAdvanced: ['对比后又有修改。可将改动生成草稿再与新版对比，或取消合并后重新对比。', 'The saved version changed again. Create a draft with your changes and compare again, or cancel this merge and start a fresh comparison.'],
  mergeResume: ['继续处理规则合并', 'Resume rule merge'],
  mergeInProgress: ['合并中', 'Merging'],
  mergeHit: ['已恢复此文件的合并。完成或取消合并后，再点搜索结果定位。', 'File merge restored. Finish or cancel the merge, then select the search result again to jump to it.'],
  mergeAdopt: ['采用对比版本', 'Use compared version'],
  mergeSame: ['合并结果与对比版本一致，无需写入。采用后将放弃原草稿和合并选择。', 'The result matches the compared version. No write is needed. Using it discards the original draft and merge choices.'],
  mergeBlocked: ['无法确认对比版本仍有效，暂不能采用。草稿和合并选择已保留，可取消合并后重新对比。', 'The compared version cannot be confirmed. Your draft and choices are kept. Cancel the merge to compare again.'],
  mergeAdoptQuestion: ['确认采用对比版本？重新核对版本成功后，将放弃原草稿、合并选择和暂存的手动编辑。', 'Use the compared version? Once verified, the original draft, choices and manual edits will be discarded.'],
  mergeAdopted: ['已重新核对并采用对比版本，无需保存。', 'Compared version verified and loaded. No save needed.'],
  mergeLocked: ['请先完成或取消合并，再新增、复制或批量修改规则。', 'Finish or cancel the merge before adding, duplicating or bulk editing rules.'],
  mergeReload: ['重新读取成功后，将放弃这份草稿和本次合并选择。继续？', 'Discard this draft and its merge choices after successfully reloading the saved version?'],
  mergeCancelQuestion: ['放弃本次合并选择和手动编辑？原草稿会保留。', 'Discard merge choices and manual edits? The original draft will be kept.'],
  mergeCancel: ['取消合并', 'Cancel merge'],
  mergeDrop: ['放弃合并', 'Discard merge'],
  mergeBase: ['原始版本', 'Original'], mergeDraft: ['我的草稿', 'My draft'],
  mergeAccept: ['生成合并草稿', 'Create merged draft'], mergeResult: ['合并结果预览', 'Preview merged draft'],
  mergeHint: ['只生成草稿，不会写入。请继续编辑并检查后再保存。', 'Creates a draft only. Edit and review it before saving.'],
  mergePending: ['还有 {count} 处冲突，请逐项选择。', 'Choose how to resolve each conflict ({count} left).'],
  mergeLocate: ['定位第 {index} 处', 'Go to conflict {index}'],
  mergeReady: ['没有未解决的冲突', 'No unresolved conflicts'], mergeBlank: ['（空）', '(empty)'],
  mergeActive: ['合并后启用 {count}/{total}', 'Enabled after merge: {count}/{total}'],
  mergeAbsent: ['（不存在）', '(absent)'], mergeEnabled: ['启用状态', 'Enabled state'],
  mergeActivation: ['启用状态与正文', 'Enabled state and rule text'],
  mergeActivationHint: ['启用状态和正文一起选，名称和顺序单独合并。显示空白标记可区分 \\r、\\n 和 \\r\\n。',
    'Choose state and text together. Name and order merge separately. Show whitespace to see \\r, \\n and \\r\\n.'],
  mergeCompared: ['对比版', 'Compared'], mergeRemove: ['删除与修改冲突', 'Deletion vs. change'],
  mergeOrder: ['规则顺序', 'Rule order'],
  mergeOrderHint: ['这里只选顺序，列出全部候选。已选删除的规则不会出现在结果中。改选保留或启用状态后，请重新确认顺序。',
    'Choose the order only. All candidates are listed, but removed rules stay out of the result. Confirm the order again if you change which rules to keep or enable.'],
  mergeRange: ['原文第 {from}–{to} 行', 'Original lines {from}–{to}'], mergeInsert: ['原文第 {line} 行之前插入', 'Insertion before original line {line}'],
  mergeManual: ['手动编辑', 'Edit manually'], mergeWhole: ['内容过大或无法可靠定位改动，请手动合并全文。', 'Too large or ambiguous for a reliable merge. Merge the full text manually.'],
  mergeManualNote: ['请编辑下方内容，注意保留需要的换行；如无需改动，请直接选择版本。', 'Edit the text below, including line breaks. To keep a version unchanged, choose it above.'],
  mergeCreated: ['文件已在别处创建，请核对全文。', 'This file was created elsewhere. Review the entire text.'],
  mergeDeleted: ['文件已在别处删除。保留内容后保存将重新创建文件。', 'This file was deleted elsewhere. Saving retained content will recreate it.'],
}

// A result identical to storage retires a draft (including hidden manual edits).
// The label and the confirmation must always agree on that consequence.
export function mergeDecision(merged, blockAdopt = false) {
  if (!merged) return null
  return changed(merged) ? { label: 'mergeAccept', hint: 'mergeHint' }
    : { label: 'mergeAdopt', hint: blockAdopt ? 'mergeBlocked' : 'mergeSame', question: 'mergeAdoptQuestion' }
}

// Selecting manual mode is not a resolution. An intentional empty edit is.
function resolved(conflict, choice) {
  return choice === 'latest' || choice === 'draft' || (conflict.editable && typeof choice?.text === 'string')
}

export function mergeProgress(conflicts, choices) {
  let count = 0, first = -1
  conflicts.forEach((conflict, i) => {
    if (resolved(conflict, choices[i])) return
    if (!count) first = i
    count++
  })
  return { count, first }
}

// An order chosen before the active set changed is no longer confirmed.
// Store the reset in the choices themselves so a paused merge cannot revive it.
export function chooseMerge(conflicts, choices, index, value) {
  const next = { ...choices, [index]: value }
  if (choices[index] !== value && ['mergeActivation', 'mergeEnabled', 'mergeRemove'].includes(conflicts[index].field)) {
    const order = conflicts.findIndex(c => c.field === 'mergeOrder')
    if (order >= 0) delete next[order]
  }
  return next
}

const fields = ['name', 'text', 'enabled']
// Match the dirty check (sameRules) without rewriting the chosen draft fields.
const sameField = (key, a, b) => key === 'name' ? a?.name.trim() === b?.name.trim() : a?.[key] === b?.[key]
const equalOrder = (a, b) => a.length === b.length && a.every((id, i) => id === b[i])

// Preserve the preferred order; place the other side's unique IDs before their next shared neighbour.
function weave(preferred, other) {
  const ids = preferred.slice()
  let at = ids.length
  for (let i = other.length - 1; i >= 0; i--) {
    const index = ids.indexOf(other[i])
    if (index < 0) ids.splice(at, 0, other[i])
    else at = index
  }
  return ids
}

function mergeRules(doc, latest, ask) {
  const [base, remote, draft] = [doc.base, latest.rules, doc.rules].map(list => new Map(list.map(r => [r.id, r])))
  const rows = new Map()
  for (const id of new Set([...base.keys(), ...remote.keys(), ...draft.keys()])) {
    const b = base.get(id), r = remote.get(id), d = draft.get(id)
    if (!r || !d) {
      if (!r && !d) continue
      if (!b) { rows.set(id, () => r ?? d); continue }
      const order = [...(r ? remote : draft).keys()]
      const ids = [...base.keys()].filter(key => order.includes(key))
      const moved = ids.some(key => (ids.indexOf(key) < ids.indexOf(id)) !== (order.indexOf(key) < order.indexOf(id)))
      if (moved || fields.some(key => !sameField(key, b, r ?? d))) rows.set(id, ask({ field: 'mergeRemove', id, base: b, latest: r, draft: d }))
      continue
    }
    function read(key, field) {
      if (sameField(key, r, d) || sameField(key, b, d)) return () => r[key]
      if (sameField(key, b, r)) return () => d[key]
      return ask({ field, id, base: b?.[key], latest: r[key], draft: d[key] })
    }
    const name = read('name', 'ruleName')
    const off = r.enabled ? d : r
    // Never apply an opt-in to text edited while off. Concurrent additions
    // have no original to inherit from; keep distinct new bodies intact too.
    const link = r.enabled !== d.enabled && (!b ? r.text !== d.text
      : !b.enabled && off.text !== b.text && r.text.trim() !== d.text.trim())
    if (link) {
      const pair = row => row && { enabled: row.enabled, text: row.text }
      const body = ask({ field: 'mergeActivation', id, base: pair(b), latest: pair(r), draft: pair(d) })
      rows.set(id, choices => ({ id, name: name(choices), ...body(choices) }))
    } else {
      const text = read('text', 'ruleBody'), enabled = read('enabled', 'mergeEnabled')
      rows.set(id, choices => ({ id, name: name(choices), text: text(choices), enabled: enabled(choices) }))
    }
  }
  const [b, r, d] = [base, remote, draft].map(map => [...map.keys()].filter(id => rows.has(id)))
  const left = weave(r, d), right = weave(d, r)
  function canYieldOrder(ids, side, other) {
    if (!equalOrder(ids, b.filter(id => side.has(id))) || ids.some(id => !other.has(id))) return false
    // An unchanged order still matters when this side enabled a rule the other
    // moved while off. Include possible opt-ins, but exclude definite opt-outs.
    const active = ids.filter(id => {
      const here = side.get(id).enabled, there = other.get(id).enabled
      return base.get(id).enabled ? here && there : here || there
    })
    const pos = new Map([...other.keys()].map((id, i) => [id, i]))
    return !active.some((id, i) => side.get(id).enabled && !other.get(id).enabled &&
      active.some((peer, j) => (i < j) !== (pos.get(id) < pos.get(peer))))
  }
  let order
  if (equalOrder(left, right) || canYieldOrder(d, draft, remote)) order = () => left
  else if (canYieldOrder(r, remote, draft)) order = () => right
  else order = ask({ field: 'mergeOrder', base: b, latest: left, draft: right })
  return choices => {
    const rules = order(choices).map(id => rows.get(id)(choices)).filter(Boolean)
    const selected = rules.find(r => r.id === doc.selected)?.id ?? rules[0]?.id ?? null
    return { ...againstLatest(doc, latest), rules, selected }
  }
}

// Line tokens include their terminators. Reject ambiguous alignments by comparing edits from both ends.
function edits(base, next, backwards) {
  const tokens = list => backwards ? list.slice().reverse() : list
  const parts = diffArrays(tokens(base), tokens(next), { timeout: 50, maxEditLength: 512 })
  if (!parts) return null
  let pos = 0, edit
  const changes = []
  for (const part of tokens(parts)) {
    if (!part.added && !part.removed) { pos += part.count; edit = null; continue }
    if (!edit) changes.push(edit = { start: pos, end: pos, text: '' })
    if (part.removed) edit.end = pos += part.count
    else edit.text += tokens(part.value).join('')
  }
  return changes
}

const lines = text => text.match(/[^\n]*\n|[^\n]+$/g) ?? []

// A moved line may gain or lose its LF at EOF. Within one edit that difference
// alone is just a newline change, not a separate deletion and reinsertion.
function hasMove(source, changes) {
  const removed = new Map()
  for (const edit of changes) for (const line of source.slice(edit.start, edit.end)) {
    if (!removed.has(line)) removed.set(line, new Set())
    removed.get(line).add(edit)
  }
  return changes.some(edit => lines(edit.text).some(line => {
    if (removed.has(line)) return true
    const owners = removed.get(line.endsWith('\n') ? line.slice(0, -1) : line + '\n')
    return owners && (owners.size > 1 || !owners.has(edit))
  }))
}

function mergeFile(doc, latest, ask) {
  const base = doc.file.text, draft = doc.text
  const result = text => ({ ...againstLatest(doc, latest), text })
  const manual = field => {
    const read = ask({ field, base: doc.file.version === null ? undefined : base,
      latest: latest.version === null ? undefined : latest.text, draft, editable: true })
    return choices => {
      const text = read(choices)
      return text === undefined ? { ...result(''), editing: false } : result(text)
    }
  }
  if (latest.version === null && doc.file.version !== null) return manual('mergeDeleted')
  if (doc.file.version === null && latest.version !== null && draft !== latest.text) return manual('mergeCreated')
  if (base.length + latest.text.length + draft.length > 300000) return manual('mergeWhole')
  if (latest.text === draft || latest.text === base || draft === base) return () => result(draft === base ? latest.text : draft)
  const source = lines(base), all = []
  for (const [side, text] of [['latest', latest.text], ['draft', draft]]) {
    const next = lines(text)
    if (Math.max(source.length, next.length) > 12000) return manual('mergeWhole')
    const changes = edits(source, next, false)
    if (!changes || JSON.stringify(changes) !== JSON.stringify(edits(source, next, true))) return manual('mergeWhole')
    if (hasMove(source, changes)) return manual('mergeWhole')
    all.push(...changes.map(change => ({ ...change, side })))
  }
  all.sort((a, b) => a.start - b.start || a.end - b.end)
  const slice = (from, to) => source.slice(from, to).join('')
  let cursor = 0, i = 0
  const chunks = []
  while (i < all.length) {
    const { start } = all[i]
    let end = start
    const group = []
    // Group transitive overlaps. Insertions on either boundary may change the meaning of a replacement.
    const overlaps = next => next.start < end || next.start === end && (next.end === end || group.at(-1).start === end)
    do {
      const change = all[i++]
      end = Math.max(end, change.end)
      group.push(change)
    } while (i < all.length && overlaps(all[i]))
    function apply(side) {
      let at = start, text = ''
      for (const e of group) if (e.side === side) { text += slice(at, e.start) + e.text; at = e.end }
      return text + slice(at, end)
    }
    const before = slice(cursor, start), original = slice(start, end), r = apply('latest'), d = apply('draft')
    const read = r === d || d === original ? () => r : r === original ? () => d
      : ask({ field: start === end ? 'mergeInsert' : 'mergeRange', start, end, base: original, latest: r, draft: d, editable: true })
    chunks.push(choices => before + read(choices))
    cursor = end
  }
  return choices => result(chunks.map(read => read(choices)).join('') + slice(cursor))
}

// A timed diff may fall back to a single hunk. Keep its original alignment on resume.
export function restoreMerge(doc, latest, saved) {
  if (!saved || doc.kind === 'rules') return planMerge(doc, latest)
  return { ...saved.plan, resolve(choices) {
    const merged = saved.plan.resolve(choices)
    return merged && { ...merged, sessionId: doc.sessionId, file: latest }
  } }
}

export function planMerge(doc, latest) {
  const conflicts = []
  const blocked = error => ({ error, conflicts, resolve: () => null })
  if (doc.kind === 'file') {
    if (['id', 'workspaceId', 'path'].some(key => doc.file[key] !== latest[key])) return blocked('INVALID_FILE')
  } else if ([doc.base, latest.rules, doc.rules].some(list => new Set(list.map(r => r.id)).size !== list.length)) return blocked('DUPLICATE_ID')
  const ask = conflict => {
    const index = conflicts.push(conflict) - 1
    return choices => typeof choices[index] === 'string' ? conflict[choices[index]] : choices[index].text
  }
  const build = (doc.kind === 'file' ? mergeFile : mergeRules)(doc, latest, ask)
  return { conflicts, resolve(choices = []) {
    if (conflicts.some((c, i) => !resolved(c, choices[i]))) return null
    return build(choices)
  } }
}
