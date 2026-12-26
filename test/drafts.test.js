import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDrafts, guardDrafts, positionKey, restoreIssue, viaEntry } from '../ui/drafts.js'
import { payload, rulesDoc } from '../ui/model.js'

const file = id => ({ kind: 'file', sessionId: 's', editing: true, text: 'draft',
  file: { path: `D:/repo/${id}`, version: '1', id, text: 'base' } })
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
