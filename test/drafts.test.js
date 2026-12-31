import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canResumeEntry, createDrafts, forReuse, guardDrafts, keepReuse, listingTarget, openEntry,
  positionKey, restoreIssue, viaEntry } from '../ui/drafts.js'
import { fileDoc, payload, rulesDoc } from '../ui/model.js'
import { alreadyAppended, reuseChange, undoReuse } from '../ui/reuse.js'
import { fileFormat } from '../lib/format.js'

const file = id => ({ kind: 'file', sessionId: 's', editing: true, text: 'draft',
  file: { path: `D:/repo/${id}`, directory: 'D:/repo', name: id, version: '1', id, text: 'base',
    scope: 'project', status: 'exists', size: 4, format: fileFormat('base') } })
const rule = { ...rulesDoc({ revision: 1, rules: [] }), rules: [{ id: 'a', name: 'A', text: 'B', enabled: true }], selected: 'a' }

test('11–12 规则、各文件草稿互不覆盖，别名使用核验过的入口和旧基准', () => {
  const s = createDrafts(), a = file('a'), b = file('b')
  for (const doc of [a, rule, b]) assert.equal(s.track(doc), true)
  assert.equal(s.last(), b)
  const alias = { path: 'd:\\Repo\\A', workspaceId: 'w', id: 'other', version: '2' }
  assert.equal(s.get({ file: alias }), a)
  const migrated = viaEntry(a, alias, 'new')
  assert.deepEqual(payload(migrated), { workspaceId: 'w', id: 'other', version: '1', text: 'draft' })
  assert.throws(() => viaEntry(a, b.file, 'x'), { code: 'INVALID_FILE' })
  s.track(migrated); assert.equal(s.entries.size, 3); assert.equal(s.last(), migrated)
})
test('13 每条规则独立恢复选中区域和滚动位置', () => {
  const s = createDrafts()
  s.remember(rule, { id: 'dpm-text', selectionStart: 2, selectionEnd: 8, scrollTop: 55 })
  assert.deepEqual(s.positions.get(positionKey(rule)), { start: 2, end: 8, top: 55 })
  assert.equal(s.positions.get(positionKey({ ...rule, selected: 'b' })), undefined)
})
test('14–15 八份上限不会驱逐；过期响应不能清除较新的草稿；最后一份移除才解除守卫', () => {
  const s = createDrafts(), docs = Array.from({ length: 8 }, (_, i) => file(String(i)))
  docs.forEach(d => s.track(d)); assert.equal(s.track(rule), false)
  assert.equal(s.track({ ...docs[0], text: 'edited' }), true)
  assert.equal(s.forget(docs[0]), false); assert.equal(s.get(docs[0]).text, 'edited')
  s.forget(docs[1]); assert.ok(s.track(rule)); assert.equal(s.entries.size, 8)
  let n = 0
  const event = { preventDefault: () => n++ }
  s.forget(rule); guardDrafts(s, event); assert.equal(n, 1)
  s.clear(); guardDrafts(s, event); assert.equal(n, 1)
})

test('16 重新载入只检查目标、基准和版本，不把草稿静默移到新基准', () => {
  const a = file('a')
  assert.equal(restoreIssue(a, a.file), null)
  assert.equal(restoreIssue(a, { ...a.file, version: null }), 'STALE_VERSION')
  assert.equal(restoreIssue(a, { ...a.file, text: 'other' }), 'STALE_VERSION')
  assert.equal(restoreIssue(a, file('b').file), 'INVALID_FILE')
  assert.equal(restoreIssue(rule, { revision: 2 }), 'STALE_RULES')
  assert.equal(a.file.version, '1'); assert.equal(a.text, 'draft')
})

test('14 放弃指定的本地草稿无需重读，不可读取的文件不占用剩余名额', () => {
  const shelf = createDrafts(), doc = file('unreadable')
  shelf.track(rule); shelf.track(doc)
  assert.equal(shelf.forget(doc), true)
  assert.equal(shelf.last(), rule); assert.equal(shelf.get(doc), undefined)
  assert.equal(shelf.forget(doc), false)
})

test('面板刷新保留当前未修改的文件或选中规则，初次进入才恢复最近的草稿', () => {
  const shelf = createDrafts(), a = file('a'), b = fileDoc({ ...file('b').file, status: 'exists' }, 's')
  const data = { revision: 2, rules: [rule.rules[0], { ...rule.rules[0], id: 'b' }] }
  shelf.track(a); shelf.track(b)
  assert.equal(listingTarget(shelf, data), a)
  assert.equal(listingTarget(shelf, data, b), b)
  const current = rulesDoc({ ...data, revision: 1 }, 'b')
  assert.deepEqual(listingTarget(shelf, data, current), rulesDoc(data, 'b'))
  assert.deepEqual(listingTarget(shelf, data, null), rulesDoc(data))
  shelf.track(rule); shelf.track(a)
  assert.equal(listingTarget(shelf, data, rule), rule)
  assert.equal(listingTarget(shelf, data, b), b)
  assert.deepEqual([...shelf.entries.values()], [rule, a])
})

test('跨会话从清单恢复共享草稿，复用回原文后同版刷新可撤销，切换会话、版本或入口不可继承', async () => {
  const source = file('source').file
  for (const scope of [{ scope: 'global' }, { scope: 'project', workspaceId: 'w' }]) {
    const shelf = createDrafts(), entry = Object.freeze({ ...file('target').file, ...scope })
    const original = { ...fileDoc(entry, 's1'), text: 'draft', proposal: 'token', proposedIn: 's1' }
    const saved = Object.freeze(reuseChange(original, source, 'append').after)
    shelf.track(saved)
    const before = forReuse(listingTarget(shelf, {}), 's2')
    assert.deepEqual(before, { ...saved, sessionId: 's2' })
    assert.equal(before.file, entry)
    assert.equal(shelf.get(before), saved)
    assert.ok(alreadyAppended(before, source))
    shelf.track(before)
    const change = reuseChange(before, source, 'replace', true)
    assert.equal(change.notice, 'reuseRestored')
    shelf.track(change.after)
    const active = listingTarget(shelf, {}, change.after)
    assert.equal(shelf.get(active), undefined)
    const refresh = async (sessionId, target = entry) => {
      const { next, issue } = await openEntry(shelf, target, sessionId, async () => structuredClone(target))
      assert.equal(issue, null)
      return keepReuse('reuse', active, next) ? active : next
    }
    assert.equal(undoReuse(await refresh('s2'), change), before)
    assert.equal(undoReuse(await refresh('s3'), change), null)
    assert.equal(undoReuse(await refresh('s2', { ...entry, version: '2' }), change), null)
    assert.equal(undoReuse(await refresh('s2', { ...entry, id: 'alias' }), change), null)
  }
})

test('进入复用区分无会话和切换中，不迁移会话限定入口、规则或同会话文档', () => {
  const local = file('local'), global = fileDoc({ ...local.file, scope: 'global' }, 's')
  assert.equal(forReuse(global, undefined), global)
  assert.equal(forReuse(global, 's'), global)
  const detached = forReuse(global, null)
  assert.equal(detached.sessionId, null)
  assert.equal(forReuse(detached, null), detached)
  for (const doc of [rule, local, fileDoc({ ...local.file, workspaceId: '' }, 's')]) {
    assert.equal(forReuse(doc, 'other'), doc)
    assert.equal(forReuse(doc, null), doc)
  }
  assert.throws(() => payload(forReuse(local, 'other'), 'other'), { code: 'sessionChanged' })
})

test('刷新失败后重新选择同一入口应重读；其他文件的失败不会导致当前文件切换', async () => {
  const entry = { ...file('a').file, scope: 'project', workspaceId: 'w', status: 'exists' }
  const doc = fileDoc(entry, 's')
  const failure = { file: entry, code: 'IO_ERROR', refresh: true }
  assert.equal(canResumeEntry(doc, entry, null), true)
  assert.equal(canResumeEntry(doc, entry, failure), false)
  assert.equal(canResumeEntry(doc, entry, { file: file('b').file }), true)
  assert.equal(canResumeEntry(doc, { ...entry, status: 'missing' }), false)
  assert.equal(canResumeEntry(doc, { ...entry, workspaceId: 'other' }), false)
  assert.equal(canResumeEntry(rule, entry, failure), false)
  const fresh = { ...entry, version: '2', text: 'new', size: 3 }
  const { next } = await openEntry(createDrafts(), entry, 's', async () => fresh)
  assert.equal(next.text, 'new'); assert.equal(doc.text, 'base')
})

test('打开另一项目失败或收到错目标时不影响原稿和合并；重试从命中入口读取最新文本', async () => {
  const shelf = createDrafts(), a = file('a')
  shelf.track(a); shelf.pause(a, { ...a.file, version: '2' }, { choices: [{ text: '手动' }] })
  const hit = { id: 'b', path: 'D:/repo/b', workspaceId: 'w', version: '1', line: 3, column: 2 }
  const fresh = { ...file('b').file, workspaceId: 'w', version: '2', text: 'new', size: 3 }
  for (const code of ['STALE_VERSION', 'FILE_ACCESS_DENIED', 'IO_ERROR']) {
    await assert.rejects(openEntry(shelf, hit, 's', async () => { throw { code } }), { code })
  }
  for (const patch of [{ scope: 'global' }, { id: 'a' }, { workspaceId: 'other' }, { path: a.file.path }]) {
    await assert.rejects(openEntry(shelf, hit, 's', async () => ({ ...fresh, ...patch })), { code: 'INVALID_FILE' })
  }
  const opened = await openEntry(shelf, hit, 's', async (op, input) => {
    assert.equal(op, 'readProjectFile'); assert.deepEqual(input, { workspaceId: 'w', id: 'b' })
    return fresh
  })
  assert.deepEqual(opened, { value: fresh, next: fileDoc(fresh, 's'), issue: null })
  assert.equal(shelf.last(), a); assert.equal(shelf.entries.size, 1)
  assert.equal(shelf.paused(a).state.choices[0].text, '手动')
})

test('从已验证的共用入口恢复草稿，外部变化不替换原始版本或误用旧会话', async () => {
  const shelf = createDrafts(), doc = file('shared')
  shelf.track(doc)
  const alias = { ...doc.file, scope: 'project', workspaceId: 'two', id: 'new-id', status: 'exists' }
  const { next, issue } = await openEntry(shelf, alias, 'new-session', async () => ({ ...alias, version: '2', text: 'external', size: 8 }))
  assert.equal(issue, 'STALE_VERSION'); assert.equal(next.sessionId, 'new-session')
  assert.equal(next.file.text, 'base'); assert.equal(shelf.get(next), doc)
  assert.deepEqual(payload(next), { workspaceId: 'two', id: 'new-id', version: '1', text: 'draft' })
  await assert.rejects(openEntry(shelf, alias, undefined, () => assert.fail()), { code: 'SESSION_UNAVAILABLE' })
})
