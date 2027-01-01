import test from 'node:test'
import assert from 'node:assert/strict'
import { editRuleInput, editRuleText, ruleTextView as view } from '../ui/rule-text.js'
import { changed, move, payload, rulesDoc } from '../ui/model.js'
import { createDrafts } from '../ui/drafts.js'

const rule = (id, text) => ({ id, name: '同名', text, enabled: true })
const documentFor = (...rules) => rulesDoc({ revision: 1, rules })
const undo = 'historyUndo', redo = 'historyRedo'

// Model-level edits, not synthetic textarea or React events.
function edit({ doc, history }, value, end = value.length, type) {
  const row = doc.rules.find(r => r.id === doc.selected)
  const result = editRuleInput(history, doc, row, value, end, type)
  assert.equal(view(result.text), view(value))
  const rules = doc.rules.map(r => r === row ? { ...r, text: result.text } : r)
  return { doc: { ...doc, rules }, history: result.history, text: result.text }
}

test('仅换行建议：增删标点、无变化输入及重复撤销后仍是建议，不清空草稿或污染提交', () => {
  const doc = { ...documentFor(rule('a', 'A\r\nB')), proposal: 'test', proposedIn: 'local', rules: [rule('a', 'A\rB')] }
  const shelf = createDrafts()
  let state = edit({ doc }, 'A\nB!', 4, 'insertText')
  state = edit(state, 'A\nB', 3, 'deleteContentBackward')
  state = edit(state, 'A\nB', 3)
  assert.equal(state.text, 'A\rB')
  assert.equal(changed(state.doc), true)
  assert.ok(shelf.track(state.doc))
  assert.equal(shelf.get(doc), state.doc)
  assert.deepEqual(payload(state.doc), { revision: 1, rules: [rule('a', 'A\rB')] })
  state = edit(state, 'A\nB!', 4, undo)
  assert.equal(edit(state, 'A\nB', 3, undo).text, 'A\rB')
  assert.equal(edit(state, 'A\nB', 3, redo).text, 'A\rB')
})

test('删除建议原有的标点时不恢复旧换行，重新挂载和历史失效后仍保留真实差异', () => {
  for (const end of ['\r', '\n']) {
    const text = `A${end}B`, row = rule('a', text + '!')
    const doc = { ...documentFor(rule('a', 'A\r\nB')), proposal: 'token', proposedIn: 'local', rules: [row] }
    const shelf = createDrafts()
    const edited = edit({ doc }, 'A\nB!!')
    const restored = edit(edited, 'A\nB!', 4, 'deleteContentBackward')
    const huge = edit({ doc }, 'A\nB' + '!'.repeat(2_097_152))
    for (const start of [{ doc }, restored, { doc: restored.doc }, huge]) {
      const result = edit(start, 'A\nB', 3, 'deleteContentBackward')
      assert.equal(result.text, text)
      assert.equal(changed(result.doc), true)
      assert.ok(shelf.track(result.doc))
      assert.equal(shelf.get(doc), result.doc)
      assert.deepEqual(payload(result.doc).rules, [rule('a', text)])
    }
  }
})

test('建议换行不因第 64 次输入、超大粘贴或历史重置后的撤销和重做被替换为存档', () => {
  for (const end of ['\r', '\n']) {
    const text = `A${end}B`, shelf = createDrafts()
    const doc = { ...documentFor(rule('a', 'A\r\nB')), proposal: 'p', rules: [rule('a', text + '!')] }
    const expectDraft = state => {
      assert.equal(state.text, text)
      assert.equal(changed(state.doc), true)
      assert.ok(shelf.track(state.doc))
      assert.equal(shelf.get(doc), state.doc)
      assert.equal(payload(state.doc).rules[0].text, text)
    }
    const start = edit({ doc }, 'A\nB', 3, 'deleteContentBackward')
    let state = start
    for (let n = 1; n <= 65; n++) {
      state = edit(state, 'A\nB' + 'x'.repeat(n))
      if (n >= 63) expectDraft(edit(state, 'A\nB', 3, undo))
    }
    for (const length of [2_097_149, 2_097_150, 2_097_153]) {
      const large = edit(start, 'A\nB'.padEnd(length, 'x'))
      expectDraft(edit(large, 'A\nB', 3, undo))
    }
    let reversed = edit(start, 'A\nB!', 4, undo)
    for (let n = 1; n <= 64; n++) reversed = edit(reversed, 'A\nB!' + 'x'.repeat(n), n + 4, undo)
    assert.ok(!reversed.history.frames.includes(text))
    expectDraft(edit(reversed, 'A\nB', 3, redo))
  }
})

test('合并稿切回编辑器后删去标点，未触碰的换行差异仍保留', () => {
  const base = documentFor(rule('a', 'A\r\nB\nC'))
  const doc = { ...base, rules: [rule('a', 'A\rB\nC')] }
  const withMark = edit({ doc }, 'A\nB\nC!')
  for (const type of ['deleteContentBackward', undo, redo]) {
    const result = edit({ doc: withMark.doc }, 'A\nB\nC', 5, type)
    assert.equal(result.text, 'A\rB\nC')
    assert.equal(changed(result.doc), true)
  }
})

test('局部撤销/重做保留混合换行，成组撤销回存档并清除草稿', () => {
  const base = 'A\r\nB\rC\nD', draft = base + '!', shelf = createDrafts()
  let state = edit({ doc: documentFor(rule('a', base)) }, view(draft))
  state = edit(state, 'AB\nC\nD!', 1)
  assert.equal(state.text, 'AB\rC\nD!')
  state = edit(state, view(draft), 2, undo)
  assert.equal(state.text, draft)
  assert.ok(shelf.track(state.doc))
  state = edit(state, 'AB\nC\nD!', 1, redo)
  assert.equal(state.text, 'AB\rC\nD!')
  state = edit(state, view(base), 7, undo)
  assert.equal(state.text, base)
  assert.ok(shelf.track(state.doc))
  assert.equal(shelf.entries.size, 0)
  assert.equal(edit(state, view(draft), 8, redo).text, draft)
})

test('CR + LF 桥接：删除间隔后仍是两行；撤销恢复中间稿的裸 CR，重做恢复桥接', () => {
  const draft = '🙂\r字\n末!'
  let state = edit({ doc: documentFor(rule('a', draft.slice(0, -1))) }, view(draft))
  state = edit(state, '🙂\n\n末!', 3)
  assert.equal(state.text, '🙂\r\n\n末!')
  state = edit(state, view(draft), 4, undo)
  assert.equal(state.text, draft)
  assert.equal(edit(state, '🙂\n\n末!', 3, redo).text, '🙂\r\n\n末!')
})

test('撤销/重做遇到未记录的中间值，不抹掉前后仍可精确匹配的稿件', () => {
  const doc = documentFor(rule('a', 'A\r\nB'))
  let state = edit({ doc }, 'A\nB!')
  state = edit(state, 'A++B!', 3)
  state = edit(state, 'A+B!', 2, undo)
  state = edit(state, 'A\nB!', 2, undo)
  assert.equal(state.text, 'A\r\nB!')
  state = edit(state, 'AB!', 1, redo)
  assert.equal(edit(state, 'A++B!', 3, redo).text, 'A++B!')
  assert.equal(state.history.frames.at(-1), 'A++B!')
})

test('重复空行用 UTF-16 光标；只匹配指定方向，撤销后另行输入截断重做', () => {
  const original = '🙂\r\n\r末', value = '🙂\n末!'
  let state = edit({ doc: documentFor(rule('a', original)) }, view(original) + '!')
  state = edit(state, value, 2)
  assert.equal(state.text, '🙂\r末!')
  state = edit(state, '🙂末!', 2)
  state = edit(state, value, 3)
  assert.equal(state.text, '🙂\n末!')
  const middle = edit(state, '🙂末!', 2, undo)
  assert.equal(edit(middle, value, 3, undo).text, '🙂\r末!')
  assert.equal(edit(middle, value, 3, redo).text, '🙂\n末!')
  const branch = edit(middle, '🙂末!?')
  assert.equal(branch.history.frames.length, 5)
  assert.equal(edit(branch, '🙂末!', 2, undo).text, '🙂末!')
})

test('同名规则各自有独立历史；换位、改名不清空，更换规则、基准、建议或正文后失效', () => {
  const a = rule('a', 'A\r\nB'), b = rule('b', 'A\rB')
  let state = edit({ doc: documentFor(a, b) }, 'A\nB!')
  state = edit(state, 'AB!', 1)
  let other = edit({ doc: { ...state.doc, selected: 'b', rules: move(state.doc.rules, 0, 1) } }, 'A\nB!')
  other = edit(other, 'AB!', 1)
  assert.equal(edit(other, 'A\nB!', 2, undo).text, 'A\rB!')
  assert.equal(edit({ ...other, history: state.history }, 'A\nB!', 2, undo).text, 'A\nB!')
  state.doc = { ...other.doc, selected: 'a', rules: other.doc.rules.map(r => ({ ...r, name: '新名' })) }
  assert.equal(edit(state, 'A\nB!', 2, undo).text, 'A\r\nB!')
  for (const patch of [{ base: [a, b] }, { revision: 2 }, { proposal: 'new' }, { proposedIn: 'other' }, { rules: [rule('a', 'A+B!')] }]) {
    assert.equal(edit({ ...state, doc: { ...state.doc, ...patch } }, 'A\nB!', 2, undo).text, 'A\nB!')
  }
})

test('复用同一基准：同周期可撤销到 LF 中间稿，放弃或新编辑周期不得命中旧帧', () => {
  const listing = { revision: 1, rules: [rule('a', 'A\r\nB')] }, shelf = createDrafts()
  const doc = { ...rulesDoc(listing), rules: [{ ...listing.rules[0], name: '改名' }] }
  let state = edit({ doc }, 'AB', 1)
  state = edit(state, 'AB!')
  state = edit(state, 'A\nB!', 2)
  assert.equal(state.text, 'A\nB!')
  state = edit(state, 'A\nB', 3)
  assert.equal(state.text, 'A\r\nB')
  assert.ok(shelf.track(state.doc))
  const back = edit(state, 'A\nB!', 4, undo)
  assert.equal(back.text, 'A\nB!')
  assert.equal(edit(back, 'A\nB', 3, redo).text, 'A\r\nB')

  const resumed = shelf.get(doc)
  assert.equal(resumed, state.doc)
  assert.ok(shelf.forget(resumed))
  // New editor with the very same dirty draft; or discard with the very
  // same base array, including the case where a stale history was supplied.
  for (const start of [{ doc: resumed }, { doc: rulesDoc(listing), history: state.history }]) {
    assert.equal(start.doc.base, doc.base)
    const fresh = edit(start, 'A\nB!x')
    assert.equal(edit(fresh, 'A\nB!', 4, undo).text, 'A\r\nB!')
  }
})

test('他规则编辑 65 次不影响本编辑器的建议起点；外部改写后不得复活旧 CR', () => {
  const a = rule('a', 'A\r\nB'), b = rule('b', 'B')
  const doc = { ...documentFor(a, b), proposal: 'p', rules: [rule('a', 'A\rB'), b] }
  const state = edit({ doc }, 'AB', 1)
  let other = { doc: { ...state.doc, selected: 'b' } }
  for (let i = 0; i < 65; i++) other = edit(other, String(i))
  assert.equal(other.history.frames.length, 64)
  assert.equal(edit(state, 'A\nB', 2, undo).text, 'A\rB')
  const external = { ...doc, rules: [rule('a', 'A+B'), other.doc.rules[1]] }
  for (const history of [undefined, state.history, other.history]) {
    assert.equal(edit({ doc: external, history }, 'A\nB', 2, undo).text, 'A\r\nB')
  }
})

test('容量限制涵盖当前帧和重做帧；淘汰中间稿后恢复建议，超大当前稿不留孤立起点', () => {
  const doc = { ...documentFor(rule('a', 'A\r\nB')), rules: [rule('a', 'A\rB')] }
  let state = { doc }
  for (let n = 0; n < 80; n++) state = edit(state, 'A\nB' + n)
  assert.equal(state.history.frames.length, 64)
  assert.equal(state.history.at, 63)
  assert.equal(edit(state, 'A\nB').text, 'A\rB')
  state = edit(state, 'A\nB16', 5, undo)
  assert.equal(state.history.at, 0)
  assert.equal(edit(state, 'A\nB79', 5, redo).text, 'A\rB79')
  state = edit(state, 'A\nB15', 5, undo)
  assert.equal(state.history.frames.length, 64)
  assert.equal(state.history.frames.at(-1), 'A\rB78')
  const big = 'x'.repeat(256 * 1024)
  for (let n = 0; n < 12; n++) state = edit(state, big + n)
  assert.equal(state.history.frames.length, 7)
  assert.ok(state.history.frames.reduce((n, text) => n + text.length, 0) <= 2097152)
  assert.equal(edit(state, 'A\nB', 2, undo).text, 'A\rB')
  state = edit(state, 'x'.repeat(2097153))
  assert.equal(state.text.length, 2097153)
  assert.equal(state.history, undefined)
  state = edit(state, 'AB')
  assert.equal(state.history.anchor, undefined)
  assert.equal(edit(state, 'A\nB', 2, undo).text, 'A\r\nB')
})

test('兼容四参 API：无历史时仍可恢复完整基准、保留纯 LF 和重复空行光标差异', () => {
  assert.equal(editRuleText('AB', 'A\nB', 2, 'A\r\nB'), 'A\r\nB')
  assert.equal(editRuleText('A\nB', 'A\nB', 2, 'A\rB'), 'A\nB')
  assert.equal(editRuleText('🙂\r\n\r末', '🙂\n末', 3), '🙂\r\n末')
  const raw = ' \r\n甲\r旧\n乙\r\n\t'
  assert.equal(view(raw), ' \n甲\n旧\n乙\n\t')
  assert.equal(editRuleText(raw, ' \n甲\n新\r\n行\n乙\n\t', 7), ' \r\n甲\r新\n行\n乙\r\n\t')
  assert.equal(editRuleText('甲\r乙', '甲\n\n乙', 3), '甲\r\n\n乙')
  for (const hint of [undefined, -1, 0, 1.5, 100]) {
    assert.equal(editRuleText('前\r\n改\r后', '前\n新\n后', hint), '前\r\n新\r后')
  }
})
