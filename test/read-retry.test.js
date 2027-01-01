import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileFormat } from '../lib/format.js'
import { createDrafts, keepReuse, listingTarget, openEntry, readComparison, reloadComparison,
  reuseExitPlan, reuseReadGuard } from '../ui/drafts.js'
import { onlyReuseUndo } from '../ui/proposals.js'
import { locateHit } from '../ui/find.js'
import { planMerge, restoreMerge } from '../ui/merge.js'
import { fileDoc, payload } from '../ui/model.js'
import { canResumeEntry, fileReadPlan, keepReadError, readErrors, retryReadPlan, retryScope, shownReadErrors } from '../ui/read-retry.js'
import { reuseChange, undoReuse } from '../ui/reuse.js'

const row = { id: 'a', scope: 'project', name: 'A', directory: '/repo', path: '/repo/A', status: 'exists', size: 4 }
const base = { ...row, version: 'v1', text: 'base', format: fileFormat('base') }
const newer = { ...base, version: 'v2', text: 'external', size: 8 }
const source = { ...base, id: 'b', directory: '/other', path: '/other/A' }
const clean = fileDoc(base, 's'), draft = { ...clean, text: 'mine' }
const failed = { file: base, verify: true, code: 'STALE_VERSION' }
const hit = { id: row.id, workspaceId: 'w', path: row.path, version: 'v1', line: 2, column: 3 }

test('对比、采用和面板操作失败不挤掉任一文件的重试；临时提示不带入下次操作', () => {
  const other = { file: hit, code: 'INVALID_TEXT', search: { query: 'base', caseSensitive: true } }
  const both = readErrors(draft, { active: failed }, other)
  for (const label of ['compareFailed', 'adoptFailed', undefined]) {
    const operation = { label, code: 'IO_ERROR' }
    const errors = readErrors(draft, both, operation)
    assert.equal(errors.operation, operation)
    assert.equal(errors.active, failed)
    assert.equal(errors.request, other)
    assert.equal(retryReadPlan(draft, errors.request).search, other.search)
    assert.deepEqual(readErrors(draft, errors, null), both)
  }
})

test('同入口生成或取消合并不等于重读；成功重读只解除对应失败，换入口或重置时清空', () => {
  const request = { file: source, code: 'INVALID_TEXT' }, both = { active: failed, request }
  const merged = planMerge(draft, newer).resolve(['draft'])
  assert.equal(merged.text, draft.text)
  for (const next of [draft, merged]) {
    assert.deepEqual(shownReadErrors(draft, next, both), both)
    assert.deepEqual(shownReadErrors(draft, next, both, { accepted: newer }), { active: null, request })
    assert.deepEqual(shownReadErrors(draft, next, both, { reset: true }), {})
  }
  for (const next of [fileDoc(source, 's'), fileDoc(base, 'other'), fileDoc({ ...base, workspaceId: 'w' }, 's'),
    fileDoc({ ...base, directory: '/moved' }, 's'), { kind: 'rules' }]) {
    assert.deepEqual(shownReadErrors(draft, next, both, { accepted: next.file }), {})
  }
  const rules = { kind: 'rules' }
  assert.deepEqual(shownReadErrors(rules, { ...rules, selected: 'second' }, both), { active: null, request })
  assert.deepEqual(shownReadErrors(null, draft, both), {})
})

test('恢复旧会话的全局或登记稿后，采用和保存只解除本文件的失败；真正切换仍重置', async () => {
  const request = { file: source, code: 'INVALID_TEXT' }
  for (const attrs of [{ scope: 'global' }, { workspaceId: 'w' }]) {
    const original = { ...base, ...attrs }, fresh = { ...newer, ...attrs }
    const restored = { ...fileDoc(original, 'previous'), text: 'mine' }
    const both = { active: { ...failed, file: original }, request }
    for (const session of ['current', null]) {
      const { next } = await reloadComparison(restored, fresh, session, async () => fresh, true)
      assert.equal(next.sessionId, session)
      for (const result of [next, fileDoc({ ...fresh, text: 'mine', size: 4, version: 'v3' }, session)]) {
        assert.deepEqual(shownReadErrors(restored, result, both, { accepted: result.file }), { active: null, request })
        assert.deepEqual(shownReadErrors(restored, result, both, { reset: true }), {})
        const alias = fileDoc({ ...result.file, id: 'other' }, session)
        assert.deepEqual(shownReadErrors(restored, alias, both, { accepted: alias.file }), {})
      }
    }
  }
  await assert.rejects(reloadComparison(draft, newer, 'other', async () => newer, true), { code: 'sessionChanged' })
})

test('核对失败后继续输入，重选和重试都核对当前稿；成功读取才清除失败标记', async () => {
  const shelf = createDrafts(), edited = { ...draft, text: 'newer draft' }
  shelf.track(edited)
  const error = keepReadError(edited, failed), retry = retryReadPlan(edited, error)
  assert.deepEqual(retry, { action: 'verify', doc: edited, label: 'verifyFailed', reason: 'readChanged' })
  assert.equal(fileReadPlan(edited, row, error).doc, edited)
  await assert.rejects(readComparison(retry.doc, 's', async () => { throw { code: 'IO_ERROR' } }), { code: 'IO_ERROR' })
  assert.equal(keepReadError(edited, error), failed)
  const fresh = await readComparison(retry.doc, 's', async () => newer)
  assert.equal(keepReadError(edited, error, fresh), null)
  assert.equal(shelf.issue(edited, fresh), 'STALE_VERSION')
  assert.deepEqual(payload(shelf.get(edited)), { sessionId: 's', id: 'a', version: 'v1', text: 'newer draft' })
})

test('复用回原文或撤销后，标题描述原失败，重试动作跟随最新草稿', async () => {
  const change = reuseChange(draft, source, 'replace', true), active = change.after
  const retry = retryReadPlan(active, keepReadError(active, failed))
  assert.deepEqual(retry, { action: 'refresh', file: base, label: 'verifyFailed', reason: 'readChanged' })
  const { next } = await openEntry(createDrafts(), retry.file, 's', async () => structuredClone(base))
  assert.ok(keepReuse('reuse', active, next))
  const refresh = { file: base, refresh: true, code: 'IO_ERROR' }, restored = undoReuse(active, change)
  assert.equal(restored, draft)
  assert.deepEqual(retryReadPlan(restored, keepReadError(restored, refresh)),
    { action: 'verify', doc: draft, label: 'refreshFailed', reason: 'IO_ERROR' })
  assert.equal(fileReadPlan(restored, row, refresh).action, 'verify')
  assert.equal(retryReadPlan(restored, { file: row, code: 'IO_ERROR' }).label, 'openFailed')
})

test('唯一撤销点遇变版刷新、重试和搜索时留在原基准，只有明确返回后才接受新内容', async () => {
  for (const fresh of [newer, { ...base, version: 'v2', text: 'else' },
    { ...base, version: 'v2', size: 7, format: fileFormat('\uFEFFbase') },
    { ...row, version: null, status: 'missing', size: undefined, text: '', format: fileFormat('') }]) {
    const shelf = createDrafts(), change = reuseChange(draft, source, 'replace', true), active = change.after
    shelf.track(draft); shelf.track(active)
    const guard = onlyReuseUndo(active, change)
    assert.equal(guard, true)
    const { next, issue, value } = await openEntry(shelf, active.file, 's', async () => fresh)
    assert.equal(issue, null) // Clean on the shelf, but not safe to remount.
    for (const intent of ['refresh', 'open']) assert.equal(reuseReadGuard('reuse', active, next, guard, intent), 'reuseVersionChanged')
    const other = { file: source, code: 'IO_ERROR' }
    assert.deepEqual(readErrors(active, { active: failed, request: other }, null, value), { active: null, request: other })
    assert.equal(reuseReadGuard('reuse', active, next, guard, 'leaveReuse'), null)
    assert.equal(reuseReadGuard('reuse', active, next, false, 'refresh'), null)
    const original = undoReuse(active, change)
    assert.equal(original, draft)
    assert.equal(shelf.issue(original, value), 'STALE_VERSION')
    assert.equal(payload(original).version, 'v1')
    assert.equal(next.file, fresh)
  }
})

test('同版只在刷新时留用原对象；同路径搜索和别名跳转不消耗唯一撤销点', () => {
  const current = reuseChange(draft, source, 'replace', true).after
  const same = fileDoc(structuredClone(base), 's')
  assert.equal(reuseReadGuard('reuse', current, same, true, 'refresh'), null)
  assert.ok(keepReuse('reuse', current, same))
  assert.equal(reuseReadGuard('reuse', current, same, true, 'open'), 'reuseOpenUndo')
  const alias = fileDoc({ ...base, id: 'alias', workspaceId: 'w' }, 's')
  for (const intent of ['open', 'refresh']) assert.equal(reuseReadGuard('reuse', current, alias, true, intent), 'reuseOpenUndo')
  for (const other of [fileDoc(source, 's'), fileDoc(base, 'old')]) {
    assert.equal(reuseReadGuard('reuse', current, other, true, 'open'), null)
  }
  assert.equal(reuseReadGuard('edit', current, same, true, 'open'), null)
})

test('同路径别名读到变版或删除时优先提示版本变化，撤销仍绑定原入口和旧基准', async () => {
  const shelf = createDrafts(), change = reuseChange(draft, source, 'replace', true), active = change.after
  shelf.track(draft); shelf.track(active)
  const alias = { ...row, id: 'alias', workspaceId: 'w' }
  for (const fresh of [newer, { ...base, version: 'v2', text: 'else' }, { ...base, version: 'v2' },
    { ...row, version: null, status: 'missing', size: undefined, text: '', format: fileFormat('') }]) {
    const { next } = await openEntry(shelf, alias, 's', async () => ({ ...fresh, id: alias.id, workspaceId: alias.workspaceId }))
    for (const intent of ['open', 'refresh']) {
      assert.equal(reuseReadGuard('reuse', active, next, onlyReuseUndo(active, change), intent), 'reuseVersionChanged')
    }
    assert.deepEqual(payload(undoReuse(active, change)), { sessionId: 's', id: 'a', version: 'v1', text: 'mine' })
  }
})

test('只有明确返回编辑才放弃唯一撤销点；普通页签、重选复用和无待保护草稿分别处理', () => {
  for (const changed of [false, true]) {
    assert.equal(reuseExitPlan('edit', true, changed), 'protect')
    assert.equal(reuseExitPlan('edit', true, changed, false), 'protect')
    assert.equal(reuseExitPlan('edit', true, changed, true), changed ? 'reload' : 'switch')
    for (const explicit of [false, true]) {
      assert.equal(reuseExitPlan('diff', true, changed, explicit), 'protect')
      assert.equal(reuseExitPlan('reuse', true, changed, explicit), 'switch')
      for (const tab of ['edit', 'diff', 'reuse']) assert.equal(reuseExitPlan(tab, false, changed, explicit), 'switch')
    }
  }
})

test('列表失去原入口仍保留唯一撤销点，不依赖草稿架或新读取结果', () => {
  const shelf = createDrafts(), change = reuseChange(draft, source, 'replace', true), active = change.after
  shelf.track(draft); shelf.track(active)
  const listing = { files: [source], workspaces: [] }
  const current = listingTarget(shelf, listing, active)
  assert.equal(shelf.entries.size, 0)
  assert.equal(retryScope(current.file, listing), 'refresh')
  assert.equal(current, active)
  assert.equal(onlyReuseUndo(current, change), true)
  assert.equal(undoReuse(current, change), draft)
})

test('暂缓跳转和返回重读失败都保留另一文件的重试，撤销后重新核对的是原草稿', async () => {
  const shelf = createDrafts(), change = reuseChange(draft, source, 'replace', true), current = change.after
  const request = { file: source, code: 'IO_ERROR' }
  const operation = { code: reuseReadGuard('reuse', current, clean, onlyReuseUndo(current, change), 'open') }
  assert.equal(operation.code, 'reuseOpenUndo')
  const paused = readErrors(current, { active: failed, request }, operation, base)
  assert.deepEqual(paused, { active: null, request, operation })
  const { next, value } = await openEntry(shelf, current.file, 's', async () => newer)
  const onlyUndo = onlyReuseUndo(current, change)
  const guard = reuseReadGuard('reuse', current, next, onlyUndo, 'refresh')
  assert.equal(reuseExitPlan('edit', onlyUndo, guard === 'reuseVersionChanged', true), 'reload')
  const refreshed = readErrors(current, paused, null, value)
  assert.deepEqual(refreshed, { active: null, request })
  await assert.rejects(openEntry(shelf, current.file, 's', async () => { throw { code: 'IO_ERROR' } }), { code: 'IO_ERROR' })
  const refresh = { file: current.file, refresh: true, code: 'IO_ERROR' }
  const errors = readErrors(current, refreshed, refresh)
  assert.deepEqual(errors, { active: refresh, request })
  const restored = undoReuse(current, change)
  assert.equal(restored, draft)
  assert.equal(retryReadPlan(restored, errors.active).doc, draft)
  assert.equal(retryReadPlan(restored, errors.request).file, source)
})

test('新建空稿和清空原文都是编辑；核对保留复用撤销所需的对象身份', () => {
  const missing = { ...base, status: 'missing', size: undefined, text: '', version: null }
  const empty = { ...fileDoc(missing, 's'), editing: true }
  assert.equal(retryReadPlan(empty, { file: missing, refresh: true, code: 'IO_ERROR' }).doc, empty)
  assert.equal(fileReadPlan({ ...draft, text: '' }, row, failed).action, 'verify')
  const change = reuseChange(draft, { ...source, text: 'copy' }, 'replace', true)
  assert.equal(undoReuse(retryReadPlan(change.after, failed).doc, change), draft)
})

test('未修改的文件大小或状态变化后按完整基准刷新，拒绝同版本矛盾的正文', async () => {
  assert.equal(fileReadPlan(clean, row).action, 'resume')
  const resized = { ...row, size: newer.size }
  for (const file of [resized, { ...row, status: 'missing', size: undefined }]) {
    assert.deepEqual(fileReadPlan(clean, file), { action: 'refresh', file: base })
  }
  const { file } = fileReadPlan(clean, resized), shelf = createDrafts()
  await assert.rejects(openEntry(shelf, file, 's', async () => ({ ...newer, version: 'v1' })), { code: 'SNAPSHOT_INVALID' })
  assert.equal((await openEntry(shelf, file, 's', async () => newer)).next.text, newer.text)
})

test('不同入口不能继承或解除核对失败，也不能在别的草稿上重试刷新', () => {
  for (const patch of [{ id: 'b' }, { scope: 'global' }, { workspaceId: 'w' }, { path: '/else/A' }, { directory: '/else' }, { name: 'B' }]) {
    const file = { ...row, ...patch }, other = { ...failed, file }
    assert.ok(canResumeEntry(draft, row, other))
    assert.equal(keepReadError(draft, failed, file), failed)
    assert.equal(keepReadError(draft, other), null)
    assert.equal(retryReadPlan(draft, other), null)
    assert.equal(retryReadPlan(draft, { file, refresh: true, code: 'IO_ERROR' }), null)
    assert.equal(fileReadPlan(draft, file, failed).action, 'open')
  }
  assert.equal(retryReadPlan(draft, { code: 'IO_ERROR' }), null)
})

test('重试搜索命中保留原项目、行列、查询和大小写，即使编辑器已是同一目标', () => {
  const project = { ...base, workspaceId: 'w', text: 'base\nx base', size: 11, format: fileFormat('base\nx base') }
  const search = { query: 'base', caseSensitive: true }, problem = { file: hit, code: 'IO_ERROR', search }
  const current = fileDoc(project, 's')
  assert.equal(canResumeEntry(current, project, problem), false)
  for (const doc of [draft, current, { ...current, text: 'edited' }]) {
    const retry = retryReadPlan(doc, problem)
    assert.deepEqual(retry, { action: 'open', file: hit, search, label: 'openFailed', reason: 'IO_ERROR' })
    assert.equal(retry.file, hit) // 搜索列表按对象身份标记当前命中。
    assert.deepEqual(locateHit(retry.file, project.text, retry.search.query, retry.search.caseSensitive), { start: 7, end: 11 })
  }
})

test('核对保留暂停的手工合并，不在新版本重放输入', async () => {
  const shelf = createDrafts(), manual = { text: 'manual' }
  shelf.track(draft)
  shelf.pause(draft, newer, { plan: planMerge(draft, newer), choices: [manual], edits: [manual] })
  const { doc } = retryReadPlan(draft, failed)
  assert.equal(doc, draft)
  const fresh = await readComparison(doc, 's', async () => ({ ...newer, version: 'v3' }))
  assert.equal(shelf.issue(doc, fresh), 'mergeAdvanced')
  assert.equal(shelf.paused(doc, fresh), null)
  const saved = shelf.paused(doc, newer)
  assert.equal(restoreMerge(doc, saved.latest, saved.state).resolve(saved.state.choices).text, 'manual')
})

test('按失败入口选择恢复范围，不回退到同路径会话文件；无效 ID 优先刷新面板', () => {
  const file = { ...row, workspaceId: 'w', status: 'unavailable', size: undefined }
  const listing = patch => ({ files: [row], workspaces: [{ workspaceId: 'w', path: '/repo', files: [file], ...patch }] })
  assert.equal(retryScope(hit, listing()), 'file')
  assert.equal(retryScope(hit, listing({ scopeUnavailable: true })), 'project')
  assert.equal(retryScope(hit, listing({ pending: true, projectIssue: 'unavailable' })), 'wait')
  assert.equal(retryScope(hit, listing({ scopeChanged: true, projectIssue: 'unavailable' })), 'refresh')
  assert.equal(retryScope(hit, listing({ files: [{ ...file, path: '/new/A' }] })), 'refresh')
  assert.equal(retryScope(hit, { files: [row], workspaces: [], indexPending: true }), 'wait')
  assert.equal(retryScope(hit, { files: [row], workspaces: [] }), 'refresh')
  for (const patch of [{}, { pending: true }, { scopeUnavailable: true }]) {
    assert.equal(retryScope(hit, listing(patch), 'INVALID_FILE'), 'refresh')
  }
  assert.equal(retryScope(row, listing(), 'INVALID_FILE'), 'refresh')
})
