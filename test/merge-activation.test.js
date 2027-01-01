import test from 'node:test'
import assert from 'node:assert/strict'
import { createDrafts } from '../ui/drafts.js'
import { mergeDecision, mergeProgress, planMerge, restoreMerge } from '../ui/merge.js'
import { payload, rulesDoc, summary } from '../ui/model.js'

const base = Object.freeze({ id: 'a', name: 'A', enabled: false, text: '\t原文\r\n第二行　\n' })
const on = Object.freeze({ ...base, enabled: true })
const revised = Object.freeze({ ...on, text: '　已核对\r\n  保留缩进\t\r' })
const off = Object.freeze({ ...base, text: '\r\n  未启用\r旧稿\n新稿　' })
const plan = (latest, draft, before = base) => planMerge(
  { ...rulesDoc({ revision: 1, rules: [before] }), rules: [draft] }, { revision: 2, rules: [latest] })
const fields = p => p.conflicts.map(c => c.field)

for (const side of ['latest', 'draft']) {
  for (const active of [on, revised]) {
    test(`${side} 启用，${active === on ? '仅停用方' : '双方'}改正文：启用状态和原文必须一起选`, () => {
      const [latest, draft] = side === 'latest' ? [active, off] : [off, active]
      const p = plan(latest, draft)
      assert.deepEqual(fields(p), ['mergeActivation'])
      assert.equal(p.conflicts[0].id, base.id)
      assert.equal(p.resolve(), null)
      for (const choice of [undefined, null, 'base', 'manual', { text: off.text }, off]) {
        assert.deepEqual(mergeProgress(p.conflicts, [choice]), { count: 1, first: 0 })
        assert.equal(p.resolve([choice]), null)
      }
      for (const [choice, expected] of [['latest', latest], ['draft', draft]]) {
        const merged = p.resolve([choice])
        assert.deepEqual(payload(merged), { revision: 2, rules: [expected] })
        assert.deepEqual(merged.base, [latest])
        assert.equal(summary(merged.rules).active, expected.enabled ? active.text.trim() : '')
        assert.equal(mergeDecision(merged).label, choice === 'latest' ? 'mergeAdopt' : 'mergeAccept')
      }
    })
  }
}

test('仅一方改名时，另一方的启用选择不覆盖名称，也不默认启用停用稿', () => {
  const named = { ...off, name: '新名称' }, p = plan(on, named)
  assert.equal(p.resolve(), null)
  assert.deepEqual(p.resolve(['latest']).rules, [{ ...on, name: named.name }])
  assert.deepEqual(p.resolve(['draft']).rules, [named])
})

test('暂停后按原索引恢复启用选择，名称和顺序可以分别取另一侧', () => {
  const b = { ...base, id: 'b', name: 'B' }, c = { ...base, id: 'c', name: 'C' }
  const mine = { ...off, name: '草稿名' }, remote = { ...revised, name: '新名称' }
  const doc = { ...rulesDoc({ revision: 1, rules: [base, b, c] }), rules: [mine, c, b] }
  const latest = { revision: 2, rules: [b, remote, c] }
  const shelf = createDrafts(), p = planMerge(doc, latest)
  const choices = {}
  p.conflicts.forEach(({ field }, i) => {
    if (field === 'mergeActivation') choices[i] = 'draft'
    if (field === 'ruleName') choices[i] = 'latest'
  })
  Object.freeze(choices)
  shelf.track(doc); shelf.pause(doc, latest, { plan: p, choices })
  const next = { ...doc, selected: 'c' }
  shelf.track(next)
  assert.equal(shelf.paused(next, { ...latest, revision: 3 }), null)
  assert.equal(shelf.paused(next, { ...latest, rules: [b, { ...remote, text: remote.text.trim() }, c] }), null)
  const saved = shelf.paused(next, latest)
  assert.deepEqual(saved.state, { choices })
  const resumed = restoreMerge(next, saved.latest, saved.state)
  assert.deepEqual(fields(resumed).sort(), ['mergeActivation', 'mergeOrder', 'ruleName'])
  assert.deepEqual(fields(resumed), fields(p))
  const order = fields(resumed).indexOf('mergeOrder')
  assert.deepEqual(mergeProgress(resumed.conflicts, saved.state.choices), { count: 1, first: order })
  assert.equal(resumed.resolve(saved.state.choices), null)
  const merged = resumed.resolve({ ...saved.state.choices, [order]: 'latest' })
  assert.deepEqual(payload(merged), { revision: 2, rules: [b, { ...mine, name: remote.name }, c] })
  assert.equal(merged.selected, 'c')
  assert.equal(summary(merged.rules).active, '')
  assert.equal(shelf.get(next), next)
})

test('正文内部换行不同不能按 trim 后相同处理', () => {
  const inside = { ...base, text: base.text.replace('\r\n', '\n') }
  assert.deepEqual(fields(plan(on, inside)), ['mergeActivation'])
})

test('双方正文仅首尾空白不同不触发联选，也不裁剪保存的原文', () => {
  const padded = { ...base, text: `　${base.text}\t` }
  for (const p of [plan(on, padded), plan(padded, on)]) {
    assert.deepEqual(fields(p), [])
    assert.deepEqual(p.resolve().rules, [{ ...padded, enabled: true }])
  }
  const similar = { ...off, text: revised.text.trim() }
  const p = plan(revised, similar)
  assert.deepEqual(fields(p), ['ruleBody'])
  assert.deepEqual(p.resolve(['latest']).rules, [revised])
  assert.deepEqual(p.resolve(['draft']).rules, [{ ...similar, enabled: true }])
})

test('停用方没改正文、双方正文相同或原本已启用，不增加冲突', () => {
  const renamed = { ...base, name: '改名' }
  for (const p of [plan(revised, renamed), plan(renamed, revised)]) {
    assert.deepEqual(fields(p), [])
    assert.deepEqual(p.resolve().rules, [{ ...revised, name: renamed.name }])
  }
  assert.deepEqual(plan(revised, { ...off, text: revised.text }).resolve().rules, [revised])
  assert.deepEqual(plan(on, off, on).resolve().rules, [off])
  const p = plan(revised, off, on)
  assert.deepEqual(fields(p), ['ruleBody'])
  assert.deepEqual(p.resolve(['latest']).rules, [{ ...revised, enabled: false }])
})

test('同向启停、同正文并发新建和删除仍沿用原有冲突类型', () => {
  for (const enabled of [true, false]) {
    assert.deepEqual(fields(plan({ ...revised, enabled }, { ...off, enabled })), ['ruleBody'])
  }
  const latest = { revision: 2, rules: [revised] }
  const created = planMerge({ ...rulesDoc({ revision: 1, rules: [] }), rules: [{ ...revised, enabled: false }] }, latest)
  assert.deepEqual(fields(created), ['mergeEnabled'])
  const removed = planMerge({ ...rulesDoc({ revision: 1, rules: [base] }), rules: [] }, latest)
  assert.deepEqual(fields(removed), ['mergeRemove'])
})

test('双方新增同 ID 但正文和启用状态不同：原版缺席，不能分选出从未启用的正文', () => {
  for (const [remote, mine] of [[revised, off], [off, revised]]) {
    const doc = { ...rulesDoc({ revision: 1, rules: [] }), rules: [mine] }
    const latest = { revision: 2, rules: [remote] }
    const p = planMerge(doc, latest)
    assert.deepEqual(fields(p), ['mergeActivation'])
    assert.equal(p.conflicts[0].base, undefined)
    assert.equal(p.resolve(), null)
    assert.equal(p.resolve([{ text: off.text, enabled: true }]), null)
    for (const [selected, expected] of [['latest', remote], ['draft', mine]]) {
      const result = p.resolve([selected])
      assert.deepEqual(payload(result), { revision: 2, rules: [expected] })
      assert.equal(summary(result.rules).active, expected.enabled ? revised.text.trim() : '')
    }
  }
})
