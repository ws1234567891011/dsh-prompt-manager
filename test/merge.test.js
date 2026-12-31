import test from 'node:test'
import assert from 'node:assert/strict'
import { fileDoc, rulesDoc, payload } from '../ui/model.js'
import { mergeDecision, mergeProgress, planMerge, restoreMerge } from '../ui/merge.js'
import { createDrafts, viaEntry, readComparison, reloadComparison } from '../ui/drafts.js'
import { fileFormat } from '../lib/format.js'

const rule = (id, extra = {}) => ({ id, name: id, enabled: false, text: id, ...extra })
const a = rule('a'), b = rule('b'), c = rule('c')
const original = { ...rulesDoc({ rules: [a, b, c], revision: 1 }, 'b'), proposal: 'token', proposedIn: 'chat' }
const rules = (remote, draft) => planMerge({ ...original, rules: draft }, { rules: remote, revision: 2 })
const file = { id: 'x', workspaceId: 'one', path: '/x', directory: '/', name: 'x', scope: 'project',
  status: 'exists', version: 'before', text: 'one\ntwo\nthree\n', size: 14, format: fileFormat('one\ntwo\nthree\n') }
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

test('规则删除与改名忽略名称首尾空白，正文空白仍是实际修改', () => {
  const padded = { ...b, name: '\t b　' }, renamed = { ...b, name: 'new' }
  const edited = { ...padded, text: ' b\n' }
  assert.deepEqual(rules([a, c], [a, padded, c]).resolve().rules, [a, c])
  assert.equal(rules([a, c], [a, edited, c]).conflicts[0].field, 'mergeRemove')
  assert.deepEqual(rules([a, renamed, c], [a, edited, c]).resolve().rules[1], { ...renamed, text: edited.text })
  const p = rules([{ ...renamed, text: 'b ' }], [{ ...edited, name: ' new ' }])
  assert.deepEqual(p.conflicts.map(x => x.field), ['ruleBody'])
  assert.deepEqual(p.resolve(['draft']).rules, [{ ...renamed, text: edited.text }])
  assert.equal(rules([b], [{ ...b, name: ' new ' }]).resolve().rules[0].name, ' new ')
  assert.deepEqual(rules([rule('x')], [rule('x', { name: ' x ' })]).resolve().rules, [rule('x')])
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

test('定位未解决的文件冲突遵循原文顺序；手动模式需要输入，但可以明确留空', () => {
  const plan = texts('1\ntwo\n3\n', 'ONE\ntwo\nTHREE\n')
  for (const [choices, count, first] of [
    [{}, 2, 0], [{ 1: 'latest' }, 1, 0], [['draft'], 1, 1], [['manual', 'draft'], 1, 0],
    [[{ text: '' }, 'manual'], 1, 1], [['latest', { text: 'custom' }], 0, -1], [[{ text: '' }, { text: '' }], 0, -1],
  ]) {
    assert.deepEqual(mergeProgress(plan.conflicts, choices), { count, first })
    assert.equal(!!plan.resolve(choices), !count)
  }
  assert.equal(plan.resolve([{ text: '' }, { text: '' }]).text, 'two\n')
})

test('规则冲突定位不将非法选择视为已解决；无冲突时可以直接生成草稿', () => {
  const plan = rules([{ ...a, name: 'other', text: 'other' }], [{ ...a, name: 'mine', text: 'mine' }])
  for (const bad of [undefined, null, 'manual', 'base', { text: '' }, { text: 'injected' }]) {
    const choices = ['latest', bad]
    assert.deepEqual(mergeProgress(plan.conflicts, choices), { count: 1, first: 1 })
    assert.equal(plan.resolve(choices), null)
  }
  const clean = texts('1\ntwo\nthree\n', 'one\ntwo\n3\n')
  assert.deepEqual(mergeProgress(clean.conflicts, {}), { count: 0, first: -1 })
  assert.equal(mergeDecision(clean.resolve()).label, 'mergeAccept')
})

test('暂停后恢复同一份冲突计划，定位跳过已处理项，不改动选择和手工输入', () => {
  const shelf = createDrafts(), doc = { ...fileDoc(file, 's'), text: 'ONE\ntwo\nTHREE\n' }
  const latest = { ...file, version: 'v2', text: '1\ntwo\n3\n' }
  const plan = planMerge(doc, latest), choices = Object.freeze({ 0: Object.freeze({ text: '首行\n' }), 1: 'manual' })
  shelf.track(doc); shelf.pause(doc, latest, { plan, choices })
  const saved = shelf.paused(doc, latest).state
  const restored = restoreMerge(doc, latest, saved)
  assert.deepEqual(mergeProgress(restored.conflicts, saved.choices), { count: 1, first: 1 })
  assert.equal(restored.resolve(saved.choices), null)
  assert.equal(restored.resolve({ ...saved.choices, 1: 'draft' }).text, '首行\ntwo\nTHREE\n')
  assert.equal(shelf.paused(doc).state.choices, choices)
  assert.equal(shelf.get(doc), doc)
})

test('ambiguity, moves, size and edit limits fall back to whole-file manual resolution', () => {
  for (const p of [texts('a\n', 'b\na\n', 'a\na\n'), texts('x'.repeat(300001), 'new'), texts('y\n'.repeat(520), 'new'),
    texts('two\nthree\none\n', '1\ntwo\nthree\n')]) {
    assert.equal(p.conflicts[0].field, 'mergeWhole')
    assert.equal(p.resolve(), null)
    assert.equal(p.resolve([{ text: 'manual' }]).text, 'manual')
  }
})

test('跨区块移入或移出末行遇到另一侧删改时，须确认全文并保留所选原文', () => {
  for (const base of ['A\nB\nC', 'A\nB\nC\n']) {
    for (const [move, change] of [
      ['B\nC\nA', 'B\nC'], ['B\nC\nA', 'X\nB\nC'], ['C\nA\nB', 'A\nB'], ['C\nA\nB\n', 'A\nB\nX\n'],
    ]) for (const [latest, draft] of [[move, change], [change, move]]) {
      const p = texts(latest, draft, base)
      assert.deepEqual(p.conflicts.map(x => x.field), ['mergeWhole'])
      assert.equal(p.resolve(), null)
      assert.equal(p.resolve(['latest']).text, latest)
      assert.equal(p.resolve(['draft']).text, draft)
    }
  }
  // The last edit also removes an A; it must not hide the earlier deletion.
  assert.equal(texts('X\nB\nA\nC', 'B\nC\nA', 'A\nB\nA\nC').conflicts[0].field, 'mergeWhole')
})

test('同一处增减末尾换行或空行不是移动，行内空白不作归一化', () => {
  assert.equal(texts('X\nB\nC', 'A\nB\nC\n', 'A\nB\nC').resolve().text, 'X\nB\nC\n')
  assert.equal(texts('X\nB\nC\n', 'A\nB\nC', 'A\nB\nC\n').resolve().text, 'X\nB\nC')
  assert.equal(texts('X\nB\nC', 'A\nB\nC\n\n', 'A\nB\nC').resolve().text, 'X\nB\nC\n\n')
  assert.equal(texts('A\nB\nX\nD', 'A\n\nB\nC\nD\n', 'A\nB\nC\nD').resolve().text, 'A\n\nB\nX\nD\n')
  assert.equal(texts('A\nZ\nC', 'B\nC\nA ', 'A\nB\nC').resolve().text, 'Z\nC\nA ')
})

test('从共享入口恢复移动冲突后，采用对比版本不会带回已删除的行', () => {
  const shelf = createDrafts(), doc = { ...fileDoc(file, 's'), text: 'two\nthree\none' }
  const text = 'two\nthree\n', latest = { ...file, version: '2', text, size: text.length, format: fileFormat(text) }
  shelf.track(doc); shelf.pause(doc, latest, { plan: planMerge(doc, latest), choices: ['latest'] })
  const alias = viaEntry(doc, { ...latest, id: 'alias', workspaceId: 'two' }, 'new')
  shelf.track(alias)
  const saved = shelf.paused(alias), plan = restoreMerge(alias, saved.latest, saved.state)
  const merged = plan.resolve(saved.state.choices)
  assert.deepEqual(payload(merged), { workspaceId: 'two', id: 'alias', version: '2', text })
  assert.equal(mergeDecision(merged).label, 'mergeAdopt')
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

test('切换文件和选中规则后恢复逐项选择，只保存规则快照，不把旧会话的目录或建议带到新会话', () => {
  const shelf = createDrafts()
  const doc = { ...original, rules: [rule('a', { name: 'mine', text: 'mine' }), b, c] }
  const latest = { revision: 2, rules: [rule('a', { name: 'remote', text: 'remote' }), b, c],
    cwd: '/old', files: [file], suggestion: { token: 'private' } }
  const plan = planMerge(doc, latest)
  shelf.track(doc); shelf.pause(doc, latest, { plan, choices: { 0: 'draft' }, edits: {} })
  shelf.track({ ...fileDoc(file, 'new'), text: 'another' })
  const next = { ...doc, selected: 'c' }
  shelf.track(next)
  const saved = shelf.paused(next)
  assert.deepEqual(saved.latest, { revision: 2, rules: latest.rules })
  assert.deepEqual(saved.state, { choices: { 0: 'draft' } })
  const restored = restoreMerge(next, saved.latest, saved.state)
  assert.equal(restored.resolve(saved.state.choices), null)
  const merged = restored.resolve({ ...saved.state.choices, 1: 'latest' })
  assert.equal(merged.selected, 'c'); assert.equal(merged.proposal, 'token')
  assert.equal('file' in merged, false); assert.equal('sessionId' in merged, false)
  assert.deepEqual(payload(merged), { revision: 2, rules: [rule('a', { name: 'mine', text: 'remote' }), b, c] })
  assert.equal(shelf.paused(next, { ...latest, revision: 3 }), null)
  assert.equal(shelf.paused(next, { ...latest, rules: [a, b, c] }), null)
  shelf.finish(doc); assert.ok(shelf.paused(next))
  shelf.finish(next); assert.equal(shelf.paused(next), null)
  assert.equal(shelf.get(next), next)
})

test('合并选择不跨规则版本、顺序、字段、建议或草稿替换复用，改回原内容也不会复活旧选择', () => {
  const shelf = createDrafts(), doc = { ...original, rules: [rule('a', { text: 'mine' }), b, c] }
  const latest = { revision: 2, rules: [rule('a', { text: 'remote' }), b, c] }
  const state = { plan: planMerge(doc, latest), choices: ['latest'] }
  for (const patch of [{ revision: 2 }, { proposal: 'other' }, { proposedIn: 'other' }, { base: [c, b, a] },
    { rules: [b, doc.rules[0], c] }, ...[{ name: ' a ' }, { enabled: true }, { text: 'new' }, { id: 'other' }]
      .map(fields => ({ rules: [{ ...doc.rules[0], ...fields }, b, c] }))]) {
    shelf.track(doc); shelf.pause(doc, latest, state)
    assert.ok(shelf.paused(doc))
    const edit = { ...doc, ...patch }
    assert.equal(shelf.paused(edit), null)
    shelf.track(edit); shelf.track(doc)
    assert.equal(shelf.paused(doc), null)
  }
  shelf.pause(doc, latest, state); shelf.forget(doc)
  assert.equal(shelf.paused(doc), null)
})

test('放弃前按当前入口重读，失败时不丢弃草稿或合并选择，不采纳越界和旧会话数据', async () => {
  const shelf = createDrafts()
  const doc = { ...original, rules: [rule('a', { text: 'mine' }), b, c] }
  const latest = { revision: 2, rules: [rule('a', { text: 'remote' }), b, c] }
  shelf.track(doc); shelf.pause(doc, latest, { choices: ['latest'] })
  await assert.rejects(readComparison(doc, 'new', async () => { throw Error('offline') }), /offline/)
  assert.equal(shelf.get(doc), doc); assert.ok(shelf.paused(doc))
  const fresh = await readComparison(doc, 'new', async (op, input) => {
    assert.equal(op, 'list'); assert.deepEqual(input, { sessionId: 'new' })
    return { ...latest, revision: 3, cwd: '/new', suggestion: { token: 'private' } }
  })
  assert.deepEqual(fresh, { revision: 3, rules: latest.rules })
  const draft = { ...fileDoc(file, 'old'), text: 'mine' }
  assert.deepEqual(await readComparison(draft, 'new', async (op, input) => {
    assert.equal(op, 'readProjectFile'); assert.deepEqual(input, { workspaceId: 'one', id: 'x' })
    return { ...file, version: '3' }
  }), { ...file, version: '3' })
  for (const patch of [{ id: 'other' }, { path: '/other' }, { workspaceId: 'other' }]) {
    await assert.rejects(readComparison(draft, 'new', async () => ({ ...file, ...patch })), { code: 'INVALID_FILE' })
  }
  await assert.rejects(readComparison({ ...draft, file: { ...file, scope: 'project', workspaceId: undefined } }, 'new',
    () => assert.fail()), { code: 'sessionChanged' })
})

test('无变化的规则、文件或已删除文件都必须确认采用；仍有更改时只生成草稿', () => {
  const plans = [rules([{ ...a, text: 'theirs' }], [{ ...a, text: 'mine' }]), texts('theirs', 'mine'),
    planMerge({ ...fileDoc(file, 's'), text: 'mine' }, { ...file, status: 'missing', text: '', version: null })]
  for (const plan of plans) {
    assert.equal(mergeDecision(plan.resolve()), null)
    assert.deepEqual(mergeDecision(plan.resolve(['latest'])),
      { label: 'mergeAdopt', hint: 'mergeSame', question: 'mergeAdoptQuestion' })
    assert.deepEqual(mergeDecision(plan.resolve(['latest']), true),
      { label: 'mergeAdopt', hint: 'mergeBlocked', question: 'mergeAdoptQuestion' })
    assert.deepEqual(mergeDecision(plan.resolve(['draft']), true), { label: 'mergeAccept', hint: 'mergeHint' })
    assert.deepEqual(mergeDecision(plan.resolve(['draft'])), { label: 'mergeAccept', hint: 'mergeHint' })
  }
})

test('采用对比版本只重读当前目标，版本或正文变化时保留手动编辑；主动重载可读取之后的版本', async () => {
  const shelf = createDrafts(), doc = { ...fileDoc(file, 's'), text: 'mine' }
  const latest = { ...file, text: 'theirs', size: 6, format: fileFormat('theirs'), version: 'v2' }
  const state = { plan: planMerge(doc, latest), choices: ['latest'], edits: [{ text: 'unsaved edit' }] }
  shelf.track(doc); shelf.pause(doc, latest, state)
  for (const newer of [{ ...latest, version: 'v3' }, { ...latest, version: 'v3', text: 'different', size: 9 }]) {
    assert.equal(shelf.issue(doc, newer), 'mergeAdvanced')
    await assert.rejects(reloadComparison(doc, latest, 's', async () => newer, true), { code: 'mergeAdvanced' })
    assert.equal(shelf.get(doc), doc)
    assert.equal(shelf.paused(doc).state.edits[0].text, 'unsaved edit')
    assert.deepEqual((await reloadComparison(doc, latest, 's', async () => newer)).next, fileDoc(newer, 's'))
  }
  const inconsistent = { ...latest, text: 'different', size: 9 }
  assert.equal(shelf.issue(doc, inconsistent), 'mergeAdvanced')
  for (const adopt of [true, false]) {
    await assert.rejects(reloadComparison(doc, latest, 's', async () => inconsistent, adopt), { code: 'SNAPSHOT_INVALID' })
    assert.equal(shelf.get(doc), doc)
    assert.equal(shelf.paused(doc).state.edits[0].text, 'unsaved edit')
  }
  const result = await reloadComparison(doc, latest, 's', async (op, args) => {
    assert.equal(op, 'readProjectFile'); assert.deepEqual(args, { id: file.id, workspaceId: file.workspaceId })
    return latest
  }, true)
  assert.deepEqual(result.next, fileDoc(latest, 's'))
  assert.equal(shelf.issue(doc, latest), null)
  assert.equal(shelf.issue(doc, { ...latest, id: 'other' }), 'INVALID_FILE')
})

test('采用规则快照核对版本和全部字段，禁止回退或沿用其他会话信息', async () => {
  const doc = { ...original, rules: [a, b] }, latest = { revision: 4, rules: [b, a] }
  const newer = { ...latest, revision: 5 }
  await assert.rejects(reloadComparison(doc, latest, 's', async () => newer, true), { code: 'mergeAdvanced' })
  assert.deepEqual((await reloadComparison(doc, latest, 's', async () => newer)).fresh, newer)
  for (const name of [' a ', 'renamed']) for (const adopt of [true, false]) {
    const value = { ...latest, rules: [b, { ...a, name }] }
    await assert.rejects(reloadComparison(doc, latest, 's', async () => value, adopt), { code: 'SNAPSHOT_INVALID' })
  }
  await assert.rejects(reloadComparison(doc, latest, 's', async () => ({ ...latest, revision: 3 })), { code: 'STORAGE_FAILED' })
  const result = await reloadComparison(doc, latest, 's', async () => ({ ...latest, cwd: '/old' }), true)
  assert.deepEqual(result, { fresh: latest, next: rulesDoc(latest, 'b') })
})
