import test from 'node:test'
import assert from 'node:assert/strict'
import { createDrafts } from '../ui/drafts.js'
import { chooseMerge, mergeProgress, planMerge, restoreMerge } from '../ui/merge.js'
import { payload, rulesDoc, summary } from '../ui/model.js'

const rule = (id, enabled = false) => Object.freeze({ id, enabled, name: id, text: id })
const a = rule('A'), on = rule('A', true), b = rule('B', true), offB = rule('B')
const c = rule('C', true), d = rule('D'), x = rule('X', true)

for (const enabledBy of ['latest', 'draft']) {
  const movedBy = enabledBy === 'latest' ? 'draft' : 'latest'
  function compare(base, activated, other) {
    const versions = { [enabledBy]: activated, [movedBy]: other }
    const doc = { ...rulesDoc({ revision: 1, rules: base }), rules: versions.draft }
    const latest = { revision: 2, rules: versions.latest }
    return { doc, latest, plan: planMerge(doc, latest) }
  }

  test(`${enabledBy} 启用 A，另一侧将停用的 A 移过 B：必须明确选择生效顺序`, () => {
    const { plan } = compare([a, b], [on, b], [b, a])
    assert.deepEqual(plan.conflicts, [{ field: 'mergeOrder', base: ['A', 'B'],
      [enabledBy]: ['A', 'B'], [movedBy]: ['B', 'A'] }])
    for (const invalid of [undefined, 'base', 'manual', { text: 'A' }]) assert.equal(plan.resolve([invalid]), null)
    assert.equal(summary(plan.resolve([enabledBy]).rules).active, 'A\n\nB')
    assert.equal(summary(plan.resolve([movedBy]).rules).active, 'B\n\nA')
  })

  test(`${enabledBy} 选择启用正文后暂停，恢复时仍需单独确认顺序`, () => {
    const edited = { ...a, name: 'A+', text: '未启用\r\n改稿' }
    const { doc, latest, plan } = compare([a, b], [on, b], [b, edited])
    assert.deepEqual(plan.conflicts.map(c => c.field), ['mergeActivation', 'mergeOrder'])
    const shelf = createDrafts(), choices = Object.freeze({ 0: enabledBy })
    shelf.track(doc); shelf.pause(doc, latest, { plan, choices })
    const next = { ...doc, selected: 'B' }
    shelf.track(next)
    assert.equal(shelf.paused(next, { ...latest, rules: latest.rules.toReversed() }), null)
    const saved = shelf.paused(next, latest), restored = restoreMerge(next, saved.latest, saved.state)
    assert.deepEqual(restored.conflicts, plan.conflicts)
    assert.deepEqual(mergeProgress(restored.conflicts, saved.state.choices), { count: 1, first: 1 })
    assert.equal(restored.resolve(saved.state.choices), null)
    assert.equal(restored.resolve({ 1: enabledBy }), null)
    for (const body of [enabledBy, movedBy]) for (const order of [enabledBy, movedBy]) {
      const row = body === enabledBy ? { ...on, name: edited.name } : edited
      const merged = restored.resolve({ 0: body, 1: order })
      assert.deepEqual(payload(merged), { revision: 2, rules: order === enabledBy ? [row, b] : [b, row] })
      assert.equal(merged.selected, 'B')
      assert.deepEqual(merged.base, latest.rules)
    }
  })

  test(`${enabledBy} 改选启用状态会撤销旧顺序；改名、重复点击和暂停不影响其他选择`, () => {
    const active = { ...on, name: '启用名' }, edited = { ...a, name: '关闭名', text: '关着修改' }
    const { doc, latest, plan } = compare([a, b], [active, b], [b, edited])
    const { conflicts } = plan
    assert.deepEqual(conflicts.map(c => c.field), ['ruleName', 'mergeActivation', 'mergeOrder'])
    const old = Object.freeze({ 0: enabledBy, 1: movedBy, 2: movedBy })
    assert.equal(summary(plan.resolve(old).rules).active, 'B')
    assert.deepEqual(chooseMerge(conflicts, old, 1, movedBy), old)
    assert.equal(chooseMerge(conflicts, old, 0, movedBy)[2], movedBy)
    const choices = chooseMerge(conflicts, old, 1, enabledBy)
    assert.deepEqual(choices, { 0: enabledBy, 1: enabledBy })
    const shelf = createDrafts()
    shelf.track(doc); shelf.pause(doc, latest, { plan, choices })
    const saved = shelf.paused(doc, latest), restored = restoreMerge(doc, saved.latest, saved.state)
    assert.deepEqual(mergeProgress(restored.conflicts, saved.state.choices), { count: 1, first: 2 })
    assert.equal(restored.resolve(saved.state.choices), null)
    const next = chooseMerge(restored.conflicts, saved.state.choices, 2, movedBy)
    assert.deepEqual(restored.resolve(next).rules, [b, active])
    assert.equal(restored.resolve(chooseMerge(conflicts, next, 1, movedBy)), null)
    assert.equal(plan.resolve(chooseMerge(conflicts, { 0: movedBy, 2: enabledBy }, 1, enabledBy)), null)
  })

  test(`${enabledBy} 启用：同下标但相对次序反转、交叉启用和单侧新增都保留两种顺序`, () => {
    for (const [base, activated, other, first, second] of [
      [[b, a, c], [b, on, c], [c, a, b], [b, on, c], [c, on, b]],
      [[a, offB], [on, offB], [b, a], [on, b], [b, on]],
      [[a, b], [on, b], [x, b, a], [on, x, b], [x, b, on]],
    ]) {
      const { plan } = compare(base, activated, other)
      assert.deepEqual(plan.conflicts.map(c => c.field), ['mergeOrder'])
      assert.deepEqual(plan.resolve([enabledBy]).rules, first)
      assert.deepEqual(plan.resolve([movedBy]).rules, second)
    }
  })

  test(`${enabledBy} 启用：仅跨过停用项、仅启用方移动、双方同意或无关重排不增加冲突`, () => {
    for (const [base, activated, other, expected] of [
      [[a, d, b], [on, d, b], [d, a, b], [d, on, b]],
      [[a, b], [on, b], [offB, a], [offB, on]],
      [[a, b], [on, offB], [b, a], [offB, on]],
      [[a, b], [b, on], [a, b], [b, on]],
      [[a, b], [b, on], [b, a], [b, on]],
      [[a, b], [on, b], [b, on], [b, on]],
      [[a, b, c], [on, b, c], [a, c, b], [on, c, b]],
      [[a, b], [on, b], [x, a, b], [x, on, b]],
      [[a, b], [on, b], [a], [on]],
    ]) {
      const { plan } = compare(base, activated, other)
      assert.deepEqual(plan.conflicts, [])
      assert.deepEqual(plan.resolve().rules, expected)
    }
  })
}

test('同 ID 并发新增、删除冲突和排序并存：顺序只影响位置，改选保留项后也要复核', () => {
  const live = { ...x, name: '对比名', text: '甲' }, idle = { ...x, name: '草稿名', enabled: false, text: '乙' }
  const kept = { ...c, text: '已修改的 C' }
  const doc = { ...rulesDoc({ revision: 1, rules: [b, c] }, 'C'), rules: [b, idle] }
  const latest = { revision: 2, rules: [live, b, kept] }
  const plan = planMerge(doc, latest), { conflicts } = plan
  assert.deepEqual(conflicts.map(c => c.field), ['mergeRemove', 'ruleName', 'mergeActivation', 'mergeOrder'])
  for (const keep of ['draft', 'latest']) for (const body of ['draft', 'latest']) for (const order of ['draft', 'latest']) {
    const chosen = { 0: keep, 1: 'draft', 2: body, 3: order }
    const result = plan.resolve(chosen)
    const row = body === 'latest' ? { ...live, name: idle.name } : idle
    const rules = order === 'latest' ? [row, b] : [b, row]
    if (keep === 'latest') rules.push(kept)
    assert.deepEqual(payload(result), { revision: 2, rules })
    assert.equal(result.selected, keep === 'latest' ? 'C' : rules[0].id)
    assert.ok(!summary(result.rules).active.includes('乙'))
    const changed = chooseMerge(conflicts, chosen, 0, keep === 'draft' ? 'latest' : 'draft')
    assert.deepEqual(mergeProgress(conflicts, changed), { count: 1, first: 3 })
    assert.equal(plan.resolve(changed), null)
  }
})

test('同 ID 同正文并发新增只需选择启用状态；改变这一选择也要复核排序', () => {
  const doc = { ...rulesDoc({ revision: 1, rules: [b] }), rules: [b, a] }
  const plan = planMerge(doc, { revision: 2, rules: [on, b] })
  assert.deepEqual(plan.conflicts.map(c => c.field), ['mergeEnabled', 'mergeOrder'])
  const next = chooseMerge(plan.conflicts, ['draft', 'draft'], 0, 'latest')
  assert.deepEqual(next, { 0: 'latest' })
  assert.equal(plan.resolve(next), null)
  assert.deepEqual(plan.resolve(chooseMerge(plan.conflicts, next, 1, 'draft')).rules, [b, on])
})
