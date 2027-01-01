import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeProgress, planMerge } from '../ui/merge.js'
import { displayName, ruleMarks, differenceBlocks } from '../ui/whitespace.js'
import { orderPages, rulePages } from '../ui/review.js'
import { payload, rulesDoc, summary } from '../ui/model.js'
import { PAGE_SIZE, textPages } from '../ui/paging.js'

test('两条规则反向启用时按各自选择保留状态和原文，名称不随正文改变', () => {
  const a = { id: 'a', name: 'A', enabled: false, text: 'A\r\n原文' }
  const b = { id: 'b', name: 'B', enabled: false, text: 'B\r原文' }
  const latest = [{ ...a, enabled: true }, { ...b, name: 'B+', text: 'B\n原文' }]
  const draft = [{ ...a, name: 'A+', text: 'A\r原文' }, { ...b, enabled: true, text: '\t新 B\r\n' }]
  const doc = { ...rulesDoc({ revision: 1, rules: [a, b] }), rules: draft }
  const plan = planMerge(doc, { revision: 2, rules: latest })
  assert.deepEqual(plan.conflicts.map(({ id, field }) => [id, field]), [['a', 'mergeActivation'], ['b', 'mergeActivation']])
  assert.deepEqual(mergeProgress(plan.conflicts, { 1: 'latest' }), { count: 1, first: 0 })
  assert.equal(plan.resolve(['latest']), null)
  for (const { base, latest, draft } of plan.conflicts) {
    for (const value of [base, latest, draft]) assert.deepEqual(Object.keys(value).sort(), ['enabled', 'text'])
  }
  const on = plan.resolve(['latest', 'draft']), off = plan.resolve(['draft', 'latest'])
  assert.deepEqual(payload(on), { revision: 2, rules: [{ ...latest[0], name: 'A+' }, { ...draft[1], name: 'B+' }] })
  assert.deepEqual(payload(off), { revision: 2, rules: [draft[0], latest[1]] })
  assert.equal(summary(on.rules).active, 'A\r\n原文\n\n新 B')
  assert.equal(summary(off.rules).active, '')
})

test('关闭方只改了首尾空白，但启用方的正文不同，仍要明确选择', () => {
  const original = { id: 'x', name: 'X', enabled: false, text: '原文' }
  const on = { ...original, enabled: true, text: '启用新稿' }
  const off = { ...original, text: '\t原文　\r\n' }
  for (const [latest, mine] of [[on, off], [off, on]]) {
    const doc = { ...rulesDoc({ revision: 1, rules: [original] }), rules: [mine] }
    const plan = planMerge(doc, { revision: 2, rules: [latest] })
    assert.deepEqual(plan.conflicts.map(c => c.field), ['mergeActivation'])
    assert.deepEqual(plan.resolve(['latest']).rules, [latest])
    assert.deepEqual(plan.resolve(['draft']).rules, [mine])
  }
})

test('联选正文标记区分混合换行、字面转义和全角空格，不改写跨页的原文或缩进', () => {
  const raw = '首\t \r\n次\r末\n\\n·⇥　\u00a0 '
  assert.equal(ruleMarks({ text: raw }), '首⇥·\\r\\n\n次\\r\n末\\n\n\\\\n\\·\\⇥\\u3000\\u00a0·')
  const indent = ' '.repeat(PAGE_SIZE + 5)
  const text = 'A'.repeat(PAGE_SIZE - 1) + '\r\n' + indent + raw + indent + '\r'
  const pages = textPages(text).map(Object.freeze)
  const marked = pages.map(ruleMarks).join('')
  assert.equal(marked, ruleMarks({ text }))
  assert.ok(marked.includes('\\r\\n\n' + indent + '首'))
  assert.ok(marked.endsWith('·'.repeat(indent.length + 1) + '\\r\n'))
  assert.equal(pages.map(page => page.text).join(''), text)
})

test('三栏和结果按原规则分页，不将正文中的伪标题或末尾 CR 与下一条拼接', () => {
  const split = '\n\n2. [启用] B · b\n'
  const make = (a, b) => [a, b, 'C', 'D', 'E'].map((text, i) => Object.freeze({
    id: 'abcde'[i], name: 'ABCDE'[i], text, enabled: true,
  }))
  const left = make('X\r', 'Y' + split + 'Z'), right = make('X\r' + split + 'Y', 'Z')
  assert.equal(left[0].text + split + left[1].text, right[0].text + split + right[1].text)
  const display = rules => rulePages(rules).map(page => page.items.map(item => textPages(item.text).map(ruleMarks).join('')))
  assert.notDeepEqual(display(left), display(right))
  assert.equal(display(left)[0][0], 'X\\r\n')
  assert.deepEqual(rulePages(left).map(p => [p.from, p.to, p.total]), [[1, 4, 5], [5, 5, 5]])
  assert.deepEqual(rulePages(left).flatMap(p => p.items), left)
  assert.deepEqual(rulePages([]), [])
})

test('规则逐行、折叠和分页标记一致，可区分真实换行、制表符及字面标记', () => {
  for (const [before, after] of [['x\r\ny', 'x\ny'], ['x\ry', 'x\ny'], ['x\t', 'x⇥'], ['x ', 'x·'], ['\\n', '\n']]) {
    const context = '同一行\r\n'.repeat(12)
    const blocks = differenceBlocks(context + before, context + after)
    assert.ok(blocks.some(b => b.folded))
    const side = skip => blocks.filter(b => b.kind !== skip).map(ruleMarks).join('')
    assert.notEqual(side('add'), side('del'))
    assert.equal(side('add'), textPages(context + before).map(ruleMarks).join(''))
    assert.equal(side('del'), textPages(context + after).map(ruleMarks).join(''))
  }
  const split = 'x'.repeat(PAGE_SIZE - 1) + ' y'
  assert.equal(textPages(split).map(ruleMarks).join(''), split)
})

test('启用冲突的结果数来自所选正文，名称保留双空格并区分制表符和字面标记', () => {
  const a = { id: 'a', name: '甲', text: '原始', enabled: false }
  const b = { id: 'b', name: '乙', text: '另一条', enabled: false }
  const doc = { ...rulesDoc({ revision: 1, rules: [a, b] }),
    rules: [{ ...a, text: '新内容', name: '使用⇥中文' }, { ...b, name: '乙  二' }] }
  const latest = { revision: 2, rules: [{ ...a, name: '使用\t中文', enabled: true }, b] }
  const plan = planMerge(doc, latest)
  assert.deepEqual(plan.conflicts.map(c => c.field), ['ruleName', 'mergeActivation'])
  assert.equal(summary(doc.rules).count, 0)
  const merged = plan.resolve(['draft', 'latest'])
  assert.equal(summary(merged.rules).count, 1)
  assert.equal(displayName(merged.rules[0].name, true), '使用\\⇥中文')
  assert.equal(displayName(latest.rules[0].name, true), '使用⇥中文')
  assert.equal(displayName(latest.rules[0].name, false), '使用\t中文')
  assert.equal(displayName(merged.rules[1].name, true), '乙  二')
  assert.deepEqual(payload(merged).rules[0], { ...latest.rules[0], name: '使用⇥中文' })
})

test('排序冲突按标识分页，长名称显示标记前后仍是同样的候选和绝对序号', () => {
  const base = Array.from({ length: 128 }, (_, i) => ({
    id: 'r' + i, name: '·'.repeat(76) + '\t⇥', text: String(i), enabled: true,
  }))
  const doc = { ...rulesDoc({ revision: 1, rules: base }), rules: base.toReversed() }
  const latest = { revision: 2, rules: [...base.slice(1), base[0]] }
  const plan = planMerge(doc, latest)
  assert.deepEqual(plan.conflicts.map(c => c.field), ['mergeOrder'])
  for (const side of ['base', 'latest', 'draft']) {
    const ids = plan.conflicts[0][side]
    const pages = orderPages(ids)
    assert.equal(pages.length, 8)
    assert.deepEqual(pages.flatMap(p => p.items), ids)
    assert.deepEqual(pages.map(p => p.from), [1, 17, 33, 49, 65, 81, 97, 113])
    for (const show of [false, true]) {
      const lines = pages[1].items.map((id, i) => `${pages[1].from + i}. ${displayName(base[0].name, show)} · ${id}`)
      assert.ok(lines[0].startsWith('17. ') && lines[0].endsWith(' · ' + ids[16]))
      assert.ok(lines.at(-1).startsWith('32. ') && lines.at(-1).endsWith(' · ' + ids[31]))
    }
    if (side !== 'base') assert.deepEqual(plan.resolve([side]).rules.map(r => r.id), ids)
  }
  assert.deepEqual(orderPages([]), [])
})
