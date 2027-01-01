import test from 'node:test'
import assert from 'node:assert/strict'
import { createManager, rpcHandler } from '../lib/manager.js'
import { fileFormat } from '../lib/format.js'
import { createDrafts } from '../ui/drafts.js'
import { fileDoc, rulesDoc } from '../ui/model.js'
import { reviewProposal } from '../ui/proposals.js'

const sessionId = 'local'
const rules = text => [{ id: 'r', name: 'rule', text, enabled: true }]

async function setup(kind, text = 'suggested', missing = false) {
  const stored = { revision: 3, rules: rules('base') }
  const file = { id: 'a'.repeat(64), path: '/sample/AGENTS.md', scope: 'project',
    name: 'AGENTS.md', directory: '/sample', format: fileFormat(missing ? '' : 'base'), ...(!missing && { size: 4 }),
    status: missing ? 'missing' : 'exists', version: missing ? null : 'before', text: missing ? '' : 'base' }
  const manager = createManager({ global: { get: () => stored } }, {
    list: async () => ({ files: [{ ...file }] }), read: async () => ({ ...file }),
    preview: async (_session, _id, _version, after) => ({ before: file.text, after }),
  })
  const rpc = rpcHandler(manager)
  const calls = []
  async function call(name, input) {
    calls.push(name)
    assert.ok(['list', 'suggestion', 'confirmSuggestion'].includes(name))
    assert.equal(input.sessionId, sessionId)
    const result = await rpc(name, input, undefined, { principal: { kind: 'owner' } })
    if (!result.ok) throw result.error
    return structuredClone(result.value)
  }
  const propose = value => manager.propose(sessionId, kind, kind === 'rules'
    ? { revision: stored.revision, rules: rules(value) } : { id: file.id, version: file.version, text: value })
  const info = await propose(text)
  const shelf = createDrafts()
  const mine = kind === 'rules' ? { ...rulesDoc(stored), rules: rules('mine') }
    : { ...fileDoc({ ...file }, sessionId), text: 'mine', editing: true }
  shelf.track(mine)
  const pause = value => shelf.pause(mine, kind === 'rules' ? { ...stored, revision: 4 }
    : { ...file, version: 'other' }, { choices: [{ text: value }] })
  pause('manual')
  const review = (invoke = call) => reviewProposal(shelf, sessionId, info, invoke)
  return { stored, file, propose, shelf, mine, info, pause, review, call, manager, calls }
}

for (const kind of ['rules', 'file']) {
  test(`${kind}: 确认时复查原建议，撤销、替换、基准更新和断连均不清除草稿及手工合并`, async () => {
    for (const action of ['dismiss', 'replace', 'advance', 'offline']) {
      const x = await setup(kind)
      let offline = false
      const preview = await x.review((name, input) => {
        if (offline) throw Error('disconnected')
        return x.call(name, input)
      })
      if (action === 'dismiss') await x.manager.owner.dismiss({ sessionId, token: x.info.token })
      if (action === 'replace') await x.propose('replacement')
      if (action === 'advance') { x.stored.revision++; x.file.version = 'new' }
      if (action === 'offline') offline = true
      await assert.rejects(preview.recheck(), offline ? /disconnected/ : { code: action !== 'advance' ? 'STALE_PROPOSAL'
        : kind === 'rules' ? 'STALE_RULES' : 'STALE_VERSION' })
      assert.equal(x.shelf.get(x.mine), x.mine)
      assert.equal(x.shelf.paused(x.mine).state.choices[0].text, 'manual')
    }
  })

  test(`${kind}: 30 分钟到期后不能再确认，复核不延长建议有效期`, async t => {
    const clock = t.mock.method(Date, 'now', () => 1000)
    const x = await setup(kind)
    clock.mock.mockImplementation(() => 1000 + 1800000 - 1)
    const preview = await x.review()
    clock.mock.mockImplementation(() => 1000 + 1800000)
    await assert.rejects(preview.recheck(), { code: 'STALE_PROPOSAL' })
    assert.equal(x.shelf.get(x.mine), x.mine)
    assert.ok(x.shelf.paused(x.mine))
  })

  test(`${kind}: 复核期间修改、删除、增加草稿或更改合并选择，不采用迟到结果`, async () => {
    for (const action of ['edit', 'discard', 'add', 'merge']) {
      const x = await setup(kind)
      if (action === 'add') x.shelf.forget(x.mine)
      const { recheck } = await x.review()
      const reread = recheck()
      if (action === 'edit' || action === 'add') x.shelf.track({ ...x.mine })
      if (action === 'discard') x.shelf.forget(x.mine)
      if (action === 'merge') x.pause('newer')
      const current = x.shelf.get(x.mine)
      const take = await reread
      assert.throws(take, { code: 'proposalDraftChanged' })
      assert.equal(x.shelf.get(x.mine), current)
      if (action === 'merge') assert.equal(x.shelf.paused(x.mine).state.choices[0].text, 'newer')
    }
  })

  test(`${kind}: 核验成功也不自动应用；只有当前页面接收后才生成待检查草稿，不写盘`, async () => {
    const x = await setup(kind)
    const { preview, previous, recheck } = await x.review()
    assert.equal(previous, x.mine)
    assert.equal(preview.proposal, undefined)
    const pending = recheck()
    await assert.rejects(recheck(), { code: 'STALE_PROPOSAL' })
    const take = await pending
    assert.equal(x.shelf.get(x.mine), x.mine)
    assert.ok(x.shelf.paused(x.mine))
    const next = take()
    assert.deepEqual(next, { ...preview, proposedIn: sessionId, proposal: x.info.token })
    assert.equal(x.shelf.track(next), true)
    assert.equal(x.shelf.paused(next), null)
    assert.deepEqual(x.calls, ['list', 'suggestion', 'list', 'suggestion', 'confirmSuggestion'])
    assert.equal(x.stored.revision, 3)
    assert.equal(x.file.text, 'base')
  })

  test(`${kind}: 无变化的建议仅供查看，即使目标已有草稿也不替换`, async () => {
    const x = await setup(kind, 'base')
    assert.equal((await x.review()).recheck, null)
    assert.equal(x.shelf.get(x.mine), x.mine)
    assert.ok(x.shelf.paused(x.mine))
  })
}

test('预览建议的基准不能比原草稿更旧，同版本也不能替换成另一份原文', async () => {
  for (const kind of ['rules', 'file']) {
    const x = await setup(kind)
    await assert.rejects(x.review(async (name, input) => {
      const result = await x.call(name, input)
      if (kind === 'rules' && name === 'list') result.rules[0].text = 'different'
      if (kind === 'file' && name === 'suggestion') result.file.text = 'else'
      return result
    }), { code: 'STALE_PROPOSAL' })
    assert.equal(x.shelf.get(x.mine), x.mine)
    assert.equal(x.shelf.paused(x.mine).state.choices[0].text, 'manual')
  }
  const x = await setup('rules')
  x.shelf.track({ ...x.mine, revision: x.stored.revision + 1 })
  await assert.rejects(x.review(), { code: 'STALE_PROPOSAL' })
})

test('新建空文件不是无变化；错会话或错目标不能确认，原建议不会自动改绑', async () => {
  const x = await setup('file', '', true)
  const { recheck } = await x.review()
  assert.equal((await recheck())().file.version, null)
  for (const other of [undefined, null, 'other']) {
    await assert.rejects(reviewProposal(x.shelf, other, x.info, async (op, arg) =>
      (await rpcHandler(x.manager)(op, arg, undefined, { principal: { kind: 'owner' } })).value), { code: 'STALE_PROPOSAL' })
  }
})

test('文件建议必须对应完整且唯一的本地入口；短缺的目录信息不能当作检索命中处理', async () => {
  const x = await setup('file')
  const f = x.file
  for (const files of [null, [], [f, f], [f, { ...f, id: 'alias' }], ...[
    { name: undefined }, { directory: undefined }, { workspaceId: 'elsewhere' }, { status: 'missing' }, { size: f.size + 1 },
  ].map(patch => [{ ...f, ...patch }])]) {
    await assert.rejects(x.review(async (name, input) => {
      const reply = await x.call(name, input)
      return name === 'list' ? { ...reply, files } : reply
    }), { code: 'STALE_PROPOSAL' })
    assert.equal(x.shelf.get(x.mine), x.mine)
    assert.equal(x.shelf.paused(x.mine).state.choices[0].text, 'manual')
  }
})

test('即使令牌与版本不变，也不接受目标、原始内容、建议正文或规则字段变化', async () => {
  for (const kind of ['rules', 'file']) {
    const mutations = kind === 'rules'
      ? [value => { value.draft.rules[0].enabled = false }, value => { value.draft.rules[0].name += ' ' },
        value => { value.draft.rules[0].text = 'other' }]
      : [value => { value.file.path = '/other' }, value => { value.file.text = 'other' },
        value => { value.text = 'other' }, value => { value.file.workspaceId = 'w' }]
    for (const mutate of mutations) {
      const x = await setup(kind)
      let confirming = false
      const { recheck } = await x.review(async (name, input) => {
        const value = await x.call(name, input)
        if (confirming && name === 'suggestion') mutate(value)
        return value
      })
      confirming = true
      await assert.rejects(recheck(), { code: 'STALE_PROPOSAL' })
      assert.equal(x.shelf.get(x.mine), x.mine)
      assert.ok(x.shelf.paused(x.mine))
    }
  }
})
