import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_ACTIVE_BYTES, MAX_NAME, MAX_RULES, MAX_TOTAL_BYTES } from '../lib/shared.js'
import { rulesDoc, summary } from '../ui/model.js'
import { bulkLabels, duplicateRule, filterRules, previewBulk, selectedRuleIds } from '../ui/bulk.js'

const a = { id: 'a', name: '中文 Code', text: '  😀  ', enabled: true }
const b = { id: 'b', name: '同名', text: ' 中文\nCode ', enabled: false }
const c = { id: 'c', name: '同名', text: '输出 [a.*b]', enabled: false }
const draft = (rules = [a, b, c]) => rulesDoc({ revision: 7, rules }, 'c')

test('名称和正文都可搜索，支持跨字段多词、忽略大小写、字面符号与状态交集，保留原序号', () => {
  const { rules } = draft()
  assert.deepEqual(filterRules(rules, ' 中文  cOde ').map(row => row.position), [1, 2])
  assert.deepEqual(filterRules(rules, '同名 code', 'off'), [{ rule: b, position: 2 }])
  assert.deepEqual(filterRules(rules, '同名', 'on'), [])
  assert.deepEqual(filterRules(rules, '[a.*b]'), [{ rule: c, position: 3 }])
  assert.deepEqual(filterRules(rules, '  ', 'on').map(row => row.rule), [a])
  assert.deepEqual(filterRules(rules).map(row => row.rule), [a, b, c])
})

test('只处理当前结果中已勾选的 ID，不重复、不按同名匹配、不包含隐藏或失效勾选', () => {
  const doc = draft()
  const visible = filterRules(doc.rules, '', 'off')
  const ids = selectedRuleIds(visible, new Set(['c', 'missing', 'a']))
  assert.deepEqual(ids, ['c'])
  assert.deepEqual(selectedRuleIds(visible, new Set(['c', 'b'])), ['b', 'c'])
  assert.deepEqual(selectedRuleIds([], new Set(['a'])), [])
  const next = previewBulk(doc, ids, true).confirm(doc, ids)
  assert.deepEqual(next.rules.map(r => r.enabled), [true, false, true])
})

test('启用前预览精确计入 UTF-8 与规则间空行；整批确认只更改目标开关并保留基准、版本和草稿属性', () => {
  const doc = { ...draft(), proposal: 'proposal', proposedIn: 's' }
  const before = structuredClone(doc)
  const ids = ['a', 'b']
  const review = previewBulk(doc, ids, true)
  assert.equal(review.problem, null)
  assert.equal(review.count, 2)
  assert.deepEqual(review.changes, [{ position: 2, id: 'b', name: '同名' }])
  assert.deepEqual(review.before, { count: 1, bytes: 4 })
  assert.deepEqual(review.after, { count: 2, bytes: Buffer.byteLength('😀\n\n中文\nCode') })
  assert.equal(review.totalBytes, Buffer.byteLength(a.text + b.text + c.text))
  assert.deepEqual(doc, before)
  const next = review.confirm({ ...doc }, [...ids])
  assert.deepEqual(next, { ...doc, rules: [a, { ...b, enabled: true }, c] })
  assert.equal(next.base, doc.base)
  assert.deepEqual(doc, before)
  assert.deepEqual(summary(next.rules).bytes, review.after.bytes)
  const disable = previewBulk(next, ids, false)
  assert.deepEqual(disable.after, { count: 0, bytes: 0 })
  assert.deepEqual(disable.confirm(next, ids).rules.map(rule => rule.enabled), [false, false, false])
})

test('旧预览不能覆盖正文、名称、顺序、状态、版本或勾选范围的变化', () => {
  const doc = draft(), ids = ['b', 'c']
  const review = previewBulk(doc, ids, true)
  for (const rules of [[b, a, c], [a, b], [a, b, c, { ...c, id: 'd' }],
    [{ ...a, text: '💡' }, b, c], [a, { ...b, name: '不同' }, c], [a, b, { ...c, enabled: true }]]) {
    assert.equal(review.confirm({ ...doc, rules }, ids), null)
  }
  assert.equal(review.confirm({ ...doc, revision: 8 }, ids), null)
  assert.equal(review.confirm(doc, ['b']), null)
  assert.equal(review.confirm(doc, ['a', 'b']), null)
  assert.equal(review.confirm({ ...doc, selected: 'a' }, ids).selected, 'a')
  const mutable = structuredClone(doc)
  const check = previewBulk(mutable, ids, true)
  mutable.rules[1].text = 'edited'
  assert.equal(check.confirm(mutable, ids), null)
})

test('字节预算可恰好用满，超一字节整批拒绝，关闭规则可修复已超限的草稿', () => {
  const boundary = { ...b, text: 'x'.repeat(MAX_ACTIVE_BYTES - 6) }
  const doc = draft([a, boundary, c]), ids = ['b']
  const exact = previewBulk(doc, ids, true)
  assert.equal(exact.after.bytes, MAX_ACTIVE_BYTES)
  assert.equal(exact.problem, null)
  const over = draft([a, boundary, { ...c, text: 'x' }])
  const both = ['b', 'c']
  const blocked = previewBulk(over, both, true)
  assert.equal(blocked.problem, 'ACTIVE_LIMIT')
  assert.equal(blocked.confirm(over, both), null)
  assert.deepEqual(over.rules.map(r => r.enabled), [true, false, false])
  const oneOver = draft([a, { ...boundary, text: boundary.text + 'x' }])
  assert.equal(previewBulk(oneOver, ids, true).after.bytes, MAX_ACTIVE_BYTES + 1)
  assert.equal(previewBulk(oneOver, ids, true).confirm(oneOver, ids), null)
  const invalid = { ...oneOver, rules: oneOver.rules.map(rule => ({ ...rule, enabled: true })) }
  assert.deepEqual(previewBulk(invalid, ids, false).confirm(invalid, ids).rules, oneOver.rules)
})

test('全组校验阻止无效勾选、无变化操作、重复 ID、空内容和超限正文；不产生部分草稿', () => {
  for (const [doc, ids, problem] of [
    [draft(), [], 'bulkUnchanged'], [draft(), ['a'], 'bulkUnchanged'],
    [draft(), ['b', 'b'], 'bulkStale'], [draft(), ['b', 'gone'], 'bulkStale'],
    [draft([b, b]), ['b'], 'DUPLICATE_ID'], [draft([b, { ...c, name: '  ' }]), ['b'], 'RULE_NAME'],
    [draft([b, { ...c, text: '\n' }]), ['b'], 'RULE_TEXT'], [draft([b, { ...c, text: '\0' }]), ['b'], 'INVALID_TEXT'],
    [draft([b, { ...c, text: 'x'.repeat(MAX_TOTAL_BYTES) }]), ['b'], 'TOTAL_LIMIT'],
  ]) {
    const before = structuredClone(doc)
    const review = previewBulk(doc, ids, true)
    assert.equal(review.problem, problem)
    assert.equal(review.confirm(doc, ids), null)
    assert.deepEqual(doc, before)
  }
})

test('复制只追加新 ID、默认关闭、选中新副本；长名称避免截断代理对，原文与基准不变', () => {
  for (const suffix of bulkLabels.bulkCopySuffix) {
    const source = { ...a, name: 'a'.repeat(MAX_NAME - suffix.length - 1) + '😀' }
    const doc = draft([source, c])
    const { doc: next } = duplicateRule(doc, 'a', suffix)
    assert.equal(next.rules.length, 3)
    assert.equal(next.base, doc.base)
    assert.equal(next.revision, doc.revision)
    assert.deepEqual(doc.rules, [source, c])
    const copy = next.rules.at(-1)
    assert.equal(next.selected, copy.id)
    assert.ok(!doc.rules.some(rule => rule.id === copy.id))
    assert.equal(copy.enabled, false)
    assert.ok(copy.name.endsWith(suffix) && copy.name.isWellFormed() && copy.name.length <= MAX_NAME)
    assert.equal(copy.text, source.text)
    assert.deepEqual(summary(next.rules), summary(doc.rules))
  }
})

test('复制最多 128 条，校验总字节、失效来源和新 ID 冲突（含已从草稿删除的基准项）', () => {
  const nearLimit = draft(Array.from({ length: MAX_RULES - 1 }, (_, i) => ({ ...c, id: String(i) })))
  const suffix = bulkLabels.bulkCopySuffix[0]
  const { doc: full } = duplicateRule(nearLimit, '0', suffix)
  assert.equal(full.rules.length, MAX_RULES)
  assert.deepEqual(duplicateRule(full, '0', suffix), { problem: 'RULE_LIMIT' })
  const tooBig = draft([{ ...c, text: '中'.repeat(Math.ceil(MAX_TOTAL_BYTES / 6)) }])
  assert.deepEqual(duplicateRule(tooBig, 'c', suffix), { problem: 'TOTAL_LIMIT' })
  assert.deepEqual(duplicateRule(draft(), 'gone', suffix), { problem: 'bulkStale' })
  assert.deepEqual(duplicateRule({ ...draft(), rules: [b, c] }, 'b', suffix, 'a'), { problem: 'DUPLICATE_ID' })
  assert.deepEqual(duplicateRule({ ...draft(), base: [a] }, 'b', suffix, 'c'), { problem: 'DUPLICATE_ID' })
})

test('规则批量管理双语词条的插值参数一致', () => {
  for (const [key, [zh, en]] of Object.entries(bulkLabels)) {
    assert.ok(zh && en, key)
    const vars = text => (text.match(/\{\w+\}/g) || []).sort()
    assert.deepEqual(vars(zh), vars(en), key)
  }
})
