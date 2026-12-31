import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileFormat } from '../lib/format.js'
import { duplicateRule, previewBulk } from '../ui/bulk.js'
import { createDrafts, listingTarget } from '../ui/drafts.js'
import { fileDoc, move, rulesDoc } from '../ui/model.js'
import { problemDraft, reviewProblem } from '../ui/review.js'

function ruleDraft(patch = { text: '未保存\0正文' }) {
  const source = { id: 'source', name: '同名', text: '原文', enabled: false }
  const last = { ...source, id: 'last', text: '末条', enabled: true }
  const doc = rulesDoc({ revision: 17, rules: [source, last] }, source.id)
  return { ...doc, rules: [source, { ...source, id: 'new', ...patch }, last] }
}

for (const [action, patch, locate] of [
  ['复制', { name: '  ' }, doc => duplicateRule(doc, 'source', '（副本）', 'copy').target],
  ['批量启用', { text: '未保存\0正文' }, doc => previewBulk(doc, ['source'], true).target],
]) {
  test(`${action}报错后从文件切回未保存规则，按草稿原位置定位且不改写两份草稿`, () => {
    const doc = ruleDraft(patch), shelf = createDrafts()
    const file = { ...fileDoc({ id: 'new', path: '/demo/AGENTS.md', scope: 'project', status: 'exists',
      version: 'v5', text: 'base', format: fileFormat('base') }, 'session'), text: '文件\0草稿' }
    const before = structuredClone([doc, file])
    assert.ok(shelf.track(doc))
    const target = locate(doc)
    assert.deepEqual(target, reviewProblem(doc))
    assert.ok(shelf.track(file))
    const listing = { revision: 18, rules: doc.base }
    const active = listingTarget(shelf, listing)
    assert.equal(active, file)
    const fileProblem = reviewProblem(active)
    assert.ok(fileProblem)
    assert.equal(problemDraft(active, target), null)
    assert.equal(problemDraft(active, fileProblem), null)

    const restored = listingTarget(shelf, listing, null)
    assert.equal(restored, doc)
    assert.equal(problemDraft(restored, fileProblem), null)
    const next = problemDraft(restored, target)
    assert.deepEqual(next, { ...before[0], selected: 'new' })
    assert.equal(next.rules[target.index], doc.rules[1])
    assert.equal(next.base, doc.base)
    assert.equal(next.rules, doc.rules)
    assert.equal(shelf.get(doc), doc)
    assert.equal(shelf.last(), file)
    assert.deepEqual([...shelf.entries.values()], before)
  })
}

test('旧定位不能追随已修正、移动、移除或替换的行，也不能跳到同一行的新错误', () => {
  const doc = ruleDraft(), [source, bad, last] = doc.rules
  const { target } = previewBulk(doc, ['source'], true)
  assert.ok(target)
  for (const [reason, rules] of [
    ['已修正', [source, { ...bad, text: '已修正' }, last]],
    ['调序', move(doc.rules, 1, 1)],
    ['已移除', [source, last]],
    ['同位置同错误但 ID 不同', [source, { ...bad, id: 'other' }, last]],
    ['同字段但错误码不同', [source, { ...bad, text: ' ' }, last]],
    ['同错误码但字段不同', [source, { ...bad, name: '\ud800', text: '正文' }, last]],
    ['另有更早的错误', [{ ...source, text: '\0' }, bad, last]],
  ]) {
    const current = { ...doc, rules }, before = structuredClone(current)
    assert.equal(problemDraft(current, target), null, reason)
    assert.deepEqual(current, before, reason)
  }
  assert.equal(problemDraft(null, target), null)
  assert.equal(problemDraft(doc, undefined), null)
  assert.equal(problemDraft(doc, { ...target, field: 'unknown' }), null)
})

for (const [text, code] of [['正常', 'DUPLICATE_ID'], ['正文\0', 'INVALID_TEXT']]) {
  test(`重复 ID：校验返回 ${code} 时不选中任何同 ID 的规则`, () => {
    const doc = ruleDraft({ text }), [source, first, last] = doc.rules
    const current = { ...doc, rules: [source, first, { ...last, id: first.id }] }
    const before = structuredClone(current)
    const { target } = duplicateRule(current, source.id, '（副本）', 'copy')
    assert.equal(target.code, code)
    assert.deepEqual(target, reviewProblem(current))
    assert.equal(problemDraft(current, target), null)
    assert.deepEqual(current, before)
  })
}
