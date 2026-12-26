import test from 'node:test'
import assert from 'node:assert/strict'
import { fileDoc, rulesDoc, payload } from '../ui/model.js'
import { planMerge, restoreMerge } from '../ui/merge.js'
import { createDrafts, viaEntry } from '../ui/drafts.js'

const rule = (id, extra = {}) => ({ id, name: id, enabled: false, text: id, ...extra })
const a = rule('a'), b = rule('b'), c = rule('c')
const original = { ...rulesDoc({ rules: [a, b, c], revision: 1 }, 'b'), proposal: 'token', proposedIn: 'chat' }
const rules = (remote, draft) => planMerge({ ...original, rules: draft }, { rules: remote, revision: 2 })
const file = { id: 'x', workspaceId: 'one', path: '/x', status: 'exists', version: 'before', text: 'one\ntwo\nthree\n' }
const texts = (remote, draft, base = file.text) => planMerge({ ...fileDoc({ ...file, text: base }, 'chat'), proposal: 'token', text: draft },
  { ...file, text: remote, version: 'new' })

test('merge rule fields and one-sided reorders; use latest baseline without changing the original', () => {
  const remote = [b, { ...a, name: 'new' }, c]
  const doc = rules(remote, [{ ...a, text: 'body', enabled: true }, b, c]).resolve()
  assert.deepEqual(doc, { ...original, base: remote, revision: 2, rules: [b, rule('a', { name: 'new', text: 'body', enabled: true }), c] })
  assert.deepEqual(a, rule('a'))
})

test('independent field conflicts need valid choices, including concurrently created IDs', () => {
  const p = rules([{ ...a, name: 'n', text: 't' }, rule('z')], [{ ...a, name: 'N', text: 'T' }, rule('z', { enabled: true })])
  assert.deepEqual(p.conflicts.map(x => x.field), ['ruleName', 'ruleBody', 'mergeEnabled'])
  assert.equal(p.resolve(['latest']), null)
  assert.equal(p.resolve(['latest', { text: 'invalid' }, 'draft']), null)
  assert.deepEqual(p.resolve(['latest', 'draft', 'draft']).rules, [rule('a', { name: 'n', text: 'T' }), rule('z', { enabled: true })])
})

test('delete vs edit or move is explicit; unchanged deletions are removed and selection is repaired', () => {
  const p = rules([a, c], [a, { ...b, text: 'changed' }, c])
  assert.equal(p.conflicts[0].field, 'mergeRemove')
  assert.equal(p.resolve(['latest']).selected, 'a')
  assert.equal(p.resolve(['draft']).rules[1].text, 'changed')
  assert.equal(rules([b, a, c], [a, c]).resolve(), null)
  assert.deepEqual(rules([a, c], [a, b]).resolve().rules, [a])
  assert.equal(rules([], [a, b, c]).resolve().selected, null)
  assert.equal(rules([a, a], [a]).error, 'DUPLICATE_ID')
})

test('order choice never drops additions; insertions in separate gaps merge automatically', () => {
  const x = rule('x'), y = rule('y')
  const p = rules([b, a, x, c], [a, y, c, b])
  assert.equal(p.conflicts[0].field, 'mergeOrder')
  assert.deepEqual(p.resolve(['draft']).rules, [a, y, x, c, b])
  assert.deepEqual(p.resolve(['latest']).rules, [b, a, x, y, c])
  assert.deepEqual(rules([a, x, b, c], [a, b, y, c]).resolve().rules, [a, x, b, y, c])
})

test('merge adjacent and identical edits without duplicating lines or adding a final newline', () => {
  const doc = texts('1\ntwo\nthree\n', 'one\n2\nthree').resolve()
  assert.deepEqual(payload(doc), { id: 'x', workspaceId: 'one', version: 'new', text: '1\n2\nthree' })
  assert.equal(doc.file.text, '1\ntwo\nthree\n')
  assert.equal(doc.proposal, 'token'); assert.equal(doc.sessionId, 'chat'); assert.ok(doc.editing)
  assert.equal(texts('1\ntwo\n3\n', '1\ntwo\nthree\n').resolve().text, '1\ntwo\n3\n')
  assert.equal(texts('one\nthree\n', 'one\ntwo\nthree\n4').resolve().text, 'one\nthree\n4')
})

test('conflicts resolve per hunk; a shared insertion point and transitive overlaps cannot merge silently', () => {
  const p = texts('1\ntwo\n3\n', 'ONE\ntwo\nTHREE\n')
  assert.deepEqual(p.conflicts.map(x => x.start), [0, 2])
  assert.equal(p.resolve(['draft']), null)
  assert.equal(p.resolve(['other', 'draft']), null)
  assert.equal(p.resolve(['manual', 'draft']), null)
  assert.equal(p.resolve(['latest', 'draft']).text, '1\ntwo\nTHREE\n')
  assert.equal(p.resolve([{ text: '' }, { text: 'end' }]).text, 'two\nend')
  assert.equal(texts('one\nx\ntwo\nthree\n', 'one\ny\ntwo\nthree\n').conflicts[0].field, 'mergeInsert')
  const overlap = texts('1\ntwo\n3\n', 'all')
  assert.equal(overlap.conflicts.length, 1)
  assert.equal(overlap.resolve(['latest']).text, '1\ntwo\n3\n')
})

test('ambiguity, moves, size and edit limits fall back to whole-file manual resolution', () => {
  for (const p of [texts('a\n', 'b\na\n', 'a\na\n'), texts('x'.repeat(300001), 'new'), texts('y\n'.repeat(520), 'new'),
    texts('two\nthree\none\n', '1\ntwo\nthree\n')]) {
    assert.equal(p.conflicts[0].field, 'mergeWhole')
    assert.equal(p.resolve(), null)
    assert.equal(p.resolve([{ text: 'manual' }]).text, 'manual')
  }
})

test('file creation/deletion need confirmation, and a different project is never accepted', () => {
  const missing = { ...file, status: 'missing', version: null, text: '' }
  const doc = { ...fileDoc(file, 'chat'), text: 'change' }
  const deletion = planMerge(doc, missing)
  assert.equal(deletion.resolve(), null)
  assert.equal(deletion.resolve(['draft']).file.version, null)
  assert.equal(deletion.resolve(['latest']).editing, false)
  assert.equal(planMerge({ ...doc, file: missing }, file).conflicts[0].field, 'mergeCreated')
  const other = planMerge(doc, { ...file, workspaceId: 'other' })
  assert.equal(other.error, 'INVALID_FILE'); assert.equal(other.resolve(['draft']), null)
})

test('手工编辑绑定原始草稿与对比版本；跨入口恢复也不会采用未见过的磁盘版本', () => {
  const shelf = createDrafts(), doc = { ...fileDoc(file, 's'), text: 'mine' }
  const latest = { ...file, version: '2', text: 'other' }
  const state = { plan: planMerge(doc, latest), choices: [{ text: 'manual' }] }
  shelf.track(doc); shelf.pause(doc, latest, state)
  const alias = viaEntry(doc, { ...latest, id: 'alias', workspaceId: 'two', version: '3' }, 'new')
  shelf.track(alias)
  const saved = shelf.paused(alias)
  assert.equal(saved.latest.version, '2')
  const merged = restoreMerge(alias, saved.latest, saved.state).resolve(saved.state.choices)
  assert.deepEqual(payload(merged), { workspaceId: 'two', id: 'alias', version: '2', text: 'manual' })
  assert.equal(shelf.paused({ ...alias, text: 'new draft' }), null)
  shelf.finish(alias); assert.equal(shelf.paused(doc), null)
  shelf.pause(alias, saved.latest, state); shelf.forget(alias); assert.equal(shelf.paused(alias), null)
})
