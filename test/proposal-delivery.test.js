import assert from 'node:assert/strict'
import test from 'node:test'
import { fileFormat } from '../lib/format.js'
import { createManager, rpcHandler } from '../lib/manager.js'
import { createDrafts } from '../ui/drafts.js'
import { planMerge, restoreMerge } from '../ui/merge.js'
import { fileDoc, rulesDoc } from '../ui/model.js'
import { reviewProposal } from '../ui/proposals.js'

const sessionId = 'local', lifetime = 1_800_000
const stale = { code: 'STALE_PROPOSAL' }
const rules = text => [{ id: 'r', name: 'rule', text, enabled: true }]
const entry = { id: 'a'.repeat(64), name: 'AGENTS.md', directory: '/sample', path: '/sample/AGENTS.md',
  scope: 'project', status: 'exists', size: 4 }
const snapshot = (text, version) => ({ ...entry, text, version, format: fileFormat(text) })

async function setup(kind) {
  const stored = { revision: 2, rules: rules('live') }, file = snapshot('live', 'v2')
  const manager = createManager({ global: { get: () => stored } }, {
    list: async () => ({ files: [entry] }), read: async () => file,
    preview: async (_session, _id, _version, after) => ({ before: file.text, after }),
  })
  const rpc = rpcHandler(manager)
  async function call(name, input, role = 'owner') {
    const result = await rpc(name, input, undefined, { principal: { kind: role } })
    if (!result.ok) throw result.error
    return structuredClone(result.value)
  }
  const propose = text => manager.propose(sessionId, kind, kind === 'rules'
    ? { revision: stored.revision, rules: rules(text) } : { id: entry.id, version: file.version, text })
  const info = await propose('suggested'), panel = await call('list', { sessionId })
  const shelf = createDrafts(), latest = kind === 'rules' ? stored : file
  const mine = kind === 'rules' ? { ...rulesDoc({ revision: 1, rules: rules('base') }), rules: rules('mine') }
    : { ...fileDoc(snapshot('base', 'v1'), sessionId), text: 'mine' }
  shelf.track(mine)
  const choices = kind === 'rules' ? ['draft'] : [{ text: 'manual' }]
  shelf.pause(mine, latest, { plan: planMerge(mine, latest), choices })
  const state = shelf.paused(mine).state
  function retained() {
    assert.equal(shelf.get(mine), mine)
    const saved = shelf.paused(mine)
    assert.equal(saved?.state, state)
    const merged = restoreMerge(mine, saved.latest, state).resolve(state.choices)
    if (kind === 'rules') assert.deepEqual(merged.rules, rules('mine'))
    else assert.equal(merged.text, 'manual')
  }

  // Delay only delivery: the host has completed its work and the response is detached.
  const calls = []
  async function confirm(deliver, target = info) {
    let checking = false
    const { recheck } = await reviewProposal(shelf, sessionId, target, async (name, input) => {
      calls.push(name)
      assert.deepEqual(input, name === 'list' ? { sessionId } : { sessionId, token: target.token })
      const value = await call(name, input)
      return checking && deliver ? deliver(name, value) : value
    })
    checking = true
    return recheck(false)
  }
  return { stored, manager, call, calls, propose, info, panel, confirm, retained, shelf, mine }
}

for (const kind of ['file', 'rules']) {
  test(`${kind}：确认重读已完成，正文送达前撤销、替换或过期，旧面板不能接受`, async t => {
    let now = 1000
    t.mock.method(Date, 'now', () => now)
    for (const action of ['dismiss', 'replace', 'expire']) {
      const x = await setup(kind)
      await assert.rejects(x.confirm(async (name, value) => {
        if (name === 'suggestion') {
          if (action === 'dismiss') await x.call('dismiss', { sessionId, token: x.info.token })
          if (action === 'replace') await x.propose('suggested') // identical body, different token
          if (action === 'expire') now += lifetime
        }
        return value
      }), stale)
      assert.deepEqual(x.calls, ['list', 'suggestion', 'list', 'suggestion', 'confirmSuggestion'])
      assert.equal(x.panel.suggestion.token, x.info.token)
      x.retained()
    }
  })

  test(`${kind}：新确认先送达，迟到的旧回执不能替换草稿；仅新回执可接收一次`, async () => {
    const x = await setup(kind)
    const entered = Promise.withResolvers(), release = Promise.withResolvers()
    const first = x.confirm(async (name, value) => {
      if (name === 'confirmSuggestion') { entered.resolve(); await release.promise }
      return value
    })
    await entered.promise
    const replacement = await x.propose('newer')
    const panel = await x.call('list', { sessionId })
    const take = await x.confirm(null, replacement)
    release.resolve()
    const late = await first
    assert.throws(() => late(panel, false), stale)
    x.retained()
    const next = take(panel, false)
    assert.equal(next.proposal, replacement.token)
    assert.equal(kind === 'rules' ? next.rules[0].text : next.text, 'newer')
    assert.equal(x.shelf.paused(x.mine), null)
    assert.throws(() => take(panel, false), stale)
  })
}

test('规则正文送达前原修订已改变，主机不签发有效回执', async () => {
  const x = await setup('rules')
  await assert.rejects(x.confirm((name, value) => {
    if (name === 'suggestion') x.stored.revision++
    return value
  }), { code: 'STALE_RULES' })
  x.retained()
})

test('确认回执仅限所有者；无回执、错令牌或无效时长在复查阶段即拒绝', async () => {
  const x = await setup('file'), token = x.info.token
  assert.equal(x.manager.query.confirmSuggestion, undefined)
  await assert.rejects(x.call('confirmSuggestion', { sessionId, token }, 'guest'), { code: 'ACCESS_DENIED' })
  const other = await setup('file')
  const wrong = await other.call('confirmSuggestion', { sessionId, token: other.info.token })
  const invalid = [undefined, null, {}, wrong, { token },
    ...[-1, 0, 0.5, 1.5, '1', NaN, Infinity, lifetime + 1].map(remainingMs => ({ token, remainingMs }))]
  for (const receipt of invalid) {
    await assert.rejects(x.confirm((name, value) => name === 'confirmSuggestion' ? receipt : value), stale)
    x.retained()
  }
})

test('回执传输和接收等待均消耗有效期；任一时钟到期即不可接收', async t => {
  let wall = 1000, elapsed = 0
  t.mock.method(Date, 'now', () => wall)
  t.mock.method(performance, 'now', () => elapsed)
  for (const [clock, transit] of [['wall', 10], ['wall', 7], ['elapsed', 7]]) {
    const x = await setup('file')
    wall += lifetime - 10
    const take = await x.confirm((name, value) => {
      if (name === 'confirmSuggestion') {
        assert.deepEqual(value, { token: x.info.token, remainingMs: 10 })
        if (clock === 'wall') wall += transit
        else elapsed += transit
      }
      return value
    })
    if (clock === 'wall') wall += 10 - transit
    else elapsed += 10 - transit
    assert.throws(() => take(x.panel, false), stale)
    x.retained()
  }
  for (const ttl of [1, lifetime]) {
    const x = await setup('file')
    wall += lifetime - ttl
    const take = await x.confirm()
    wall += ttl - 1
    assert.equal(take(x.panel, false).proposal, x.info.token)
  }
})
