import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir, stat } from 'node:fs/promises'
import { dictionary } from '../ui/i18n.js'
import { againstLatest, changed, compare, fileDoc, fileEndpoint, fileTarget, filterProjects, mainSession, move, payload,
  projectGroups, ruleChanges, rulesDoc, summary, targetIssue, updateFileStatus } from '../ui/model.js'

const a = { id: '1', name: 'A', text: '  中文  ', enabled: true }
const b = { id: '2', name: 'B', text: 'next', enabled: true }
const off = { id: '3', name: 'C', text: 'omitted', enabled: false }

test('只定位主会话；不回退到其他标签、后台会话或任意工作区', () => {
  const other = { id: 'background', retainedBy: { sidebar: 1 } }
  const main = { id: 'selected', retainedBy: { mainView: 1 } }
  assert.equal(mainSession({ phase: 'pending', byId: {} }), undefined)
  assert.equal(mainSession({ phase: 'pending', byId: { main } }), undefined)
  assert.equal(mainSession({ phase: 'ready', byId: {} }), null)
  assert.equal(mainSession({ phase: 'ready', byId: { other, main } }), 'selected')
  assert.equal(mainSession({ byId: {} }), null)
  assert.equal(mainSession({ byId: { other } }), null)
  assert.equal(mainSession({ byId: { other, main } }), 'selected')
  const incoming = { id: 'incoming', retainedBy: { mainView: 1 } }
  assert.equal(mainSession({ byId: { main, incoming } }), undefined)
  assert.equal(mainSession({ byId: { incoming, main } }), undefined)
})

test('切换选中规则不改数据；排序、启停和未启用的改动均能在提交前辨认', () => {
  const doc = rulesDoc({ revision: 3, rules: [a, b, off] }, '2')
  assert.equal(doc.selected, '2')
  assert.equal(changed({ ...doc, selected: '1' }), false)
  assert.equal(move(doc.rules, 0, -1), doc.rules)
  assert.equal(move(doc.rules, 2, 1), doc.rules)
  const draft = { ...doc, rules: move(doc.rules, 0, 1) }
  assert.deepEqual(doc.rules, [a, b, off])
  assert.deepEqual(payload(draft), { revision: 3, rules: [b, a, off] })
  assert.equal(changed(draft), true)
  assert.deepEqual(summary(draft.rules), { active: 'next\n\n中文', bytes: 12, count: 2 })
  const disabledEdit = { ...doc, rules: [a, b, { ...off, text: 'changed' }] }
  assert.equal(changed(disabledEdit), true)
  assert.deepEqual(summary(doc.rules), summary(disabledEdit.rules))
  const [delta] = ruleChanges(disabledEdit.base, disabledEdit.rules)
  assert.equal(delta.from.position, 3)
  assert.equal(delta.from.enabled, false)
  assert.equal(delta.from.text, 'omitted')
  assert.equal(delta.to.text, 'changed')
  assert.deepEqual(ruleChanges(doc.base, draft.rules).map(({ from, to }) => [from.position, to.position]), [[2,1], [1,2]])
  assert.ok(changed({ ...doc, rules: [{ ...a, enabled: false }, b, off] }))
  assert.ok(changed({ ...doc, rules: [] }))
})

test('规则和文件的冲突对比不修改草稿；重设基准后携带最新版本', () => {
  const draft = { ...rulesDoc({ revision: 5, rules: [a] }), rules: [b] }
  const latest = { revision: 6, rules: [off] }
  assert.equal(ruleChanges(latest.rules, draft.rules).find(change => change.type === 'removed').from.text, 'omitted')
  assert.deepEqual(payload(againstLatest(draft, latest)), { revision: 6, rules: [b] })
  assert.equal(draft.revision, 5)
  const file = { id: 'id', path: 'some/path', text: '', version: null, status: 'missing' }
  const blank = fileDoc(file, 's')
  assert.equal(changed(blank), false)
  assert.equal(changed({ ...blank, editing: true }), true)
  const proposed = { ...blank, editing: true, text: 'my draft' }
  const external = { ...file, status: 'exists', text: 'external', version: '2' }
  assert.equal(againstLatest(proposed, external).file.text, 'external')
  assert.deepEqual(payload(againstLatest(proposed, external)), { sessionId: 's', id: 'id', text: 'my draft', version: '2' })
  assert.equal(proposed.file.version, null)
})

test('正文伪装成下一条标题也会同时列出正文变动和删除项', () => {
  const merged = { ...a, text: `${a.text}\n\n2. [关闭] C\n${off.text}` }
  const diff = ruleChanges([a, off], [merged])
  assert.deepEqual(diff.map(item => [item.id, item.type]), [['1', 'modified'], ['3', 'removed']])
  assert.deepEqual(ruleChanges([a], [a]), [])
  assert.equal(ruleChanges([], [a])[0].type, 'added')
})

function library() {
  const workspaces = ['A', 'B'].map(drive => {
    const path = drive + ':\\客户\\文档'
    return { workspaceId: drive, title: '同名项目', path, projectRoot: path,
      files: ['AGENTS.md', 'CLAUDE.md'].map((name, i) => ({
        id: drive + i, scope: 'project', name, workspaceId: drive, path: path + '\\' + name,
        status: i === 0 && drive === 'A' ? 'exists' : 'missing',
      })) }
  })
  workspaces.push({ workspaceId: 'C', title: '失效', path: 'C:\\moved', projectIssue: 'unavailable', files: [] })
  return { workspaces, cwd: 'b:/客户/文档', files: [{ id: 'local', scope: 'project', path: 'b:/客户/文档/AGENTS.md' }] }
}

test('当前目录置顶去重；同名、无会话、未登记目录与失效工作区不遗漏', () => {
  const listing = library()
  const groups = projectGroups(listing)
  assert.deepEqual(groups.map(g => g.workspaceId), ['B', 'A', 'C'])
  assert.equal(groups[0].current, true)
  assert.equal(groups[0].files[0].id, 'B0')
  assert.deepEqual(projectGroups({ ...listing, cwd: null }).map(g => g.workspaceId), ['A', 'B', 'C'])
  const local = projectGroups({ ...listing, cwd: 'D:/other' })
  assert.equal(local.length, 4)
  assert.equal(local[0].current, true)
  assert.equal(local[0].files[0].id, 'local')
  assert.equal(filterProjects(groups, '', false).length, 3)
  assert.equal(filterProjects(groups, '失效', false)[0].projectIssue, 'unavailable')
})

test('搜索项目名、路径及文件名并只看已有；过滤不污染原列表', () => {
  const groups = projectGroups(library())
  const matches = filterProjects(groups, ' 同名  a:/客户  agents.mD ', false)
  assert.deepEqual(matches.map(item => item.files.map(f => f.id)), [['A0']])
  assert.equal(filterProjects(groups, 'CLAUDE.MD', false).length, 2)
  assert.equal(filterProjects(groups, 'CLAUDE.MD', true).length, 0)
  assert.deepEqual(filterProjects(groups, '', true).map(g => [g.workspaceId, g.count]), [['A', 1]])
  assert.equal(groups[0].files.length, 2)
})

test('跨项目读写只依赖登记 ID；更换会话、注销、共享上级文件的状态更新', () => {
  const listing = library()
  const file = { ...listing.workspaces[0].files[0], text: 'old', version: 'v1' }
  const draft = { ...fileDoc(file, 's1'), text: 'next' }
  assert.equal(targetIssue(draft, listing, 's2'), null)
  assert.equal(targetIssue(draft, { workspaces: [] }, 's1'), 'workspaceChanged')
  assert.equal(targetIssue(fileDoc(listing.files[0], 's1'), listing, 's2'), 'sessionChanged')
  assert.deepEqual(fileTarget(file, 's3'), { workspaceId: 'A', id: 'A0' })
  assert.deepEqual(payload(draft), { workspaceId: 'A', id: 'A0', version: 'v1', text: 'next' })
  for (const op of ['read', 'preview', 'save']) {
    assert.equal(fileEndpoint(op, file), op + 'ProjectFile')
    assert.equal(fileEndpoint(op, listing.files[0]), op + 'File')
  }
  const next = updateFileStatus(listing, { ...listing.workspaces[1].files[0], text: 'private', status: 'exists', size: 7 })
  assert.equal(next.files[0].status, 'exists')
  assert.equal(next.files[0].id, 'local')
  assert.equal(next.workspaces[1].files[0].status, 'exists')
  assert.equal(next.workspaces[1].files[0].text, undefined)
  assert.equal(listing.workspaces[1].files[0].status, 'missing')
})

test('差异比较保留末尾换行与纯文本；超大内容回退完整对照', () => {
  const parts = compare('a\nb', 'a\nb\n')
  assert.deepEqual(parts.map(p => p.kind), ['context', 'del', 'add'])
  assert.deepEqual(compare('x', 'x'), [])
  assert.equal(compare('old', 'x'.repeat(300001)), null)
  assert.equal(compare('', '<not-html>')[0].text, '<not-html>')
})

test('安装清单、双语文案、入口、图标与客户端依赖完整', async () => {
  const root = new URL('../', import.meta.url)
  const read = path => readFile(new URL(path, root), 'utf8')
  const pkg = JSON.parse(await read('package.json'))
  const bundle = await read(pkg.exports['./client'])
  assert.ok(bundle.includes(`window.__ModuleLoader__.load({id:"${pkg.name}"`))
  assert.deepEqual([...new Set(Array.from(bundle.matchAll(/require\("([^"]+)"\)/g), m => m[1]))], ['react'])
  assert.ok(bundle.includes('sidebar.panellist') && bundle.includes('dsh-prompt-manager'))
  assert.ok((await read(pkg.dsh.bundle.patch)).includes(`name: '${pkg.name}'`))
  assert.equal(pkg.license, 'MIT')
  const icon = new URL(pkg.exports['./icon'], root)
  assert.ok((await stat(icon)).size <= 256 * 1024)
  assert.doesNotMatch(await read(icon), /<script|<foreignObject|\shref=/i)
  const components = (await readdir(new URL('ui/', root))).filter(file => file.endsWith('.jsx'))
  const sources = (await Promise.all(components.map(file => read('ui/' + file)))).join('\n')
  for (const locale of ['en', 'zh']) {
    const { meta } = JSON.parse(await read(`locale/${locale}.json`))
    assert.ok(meta.title && meta.description)
    for (const [, key] of sources.matchAll(/\bt\('([^']+)'[,)]/g)) assert.ok(dictionary[locale][key], key)
    assert.ok(Object.values(dictionary[locale]).every(Boolean))
  }
  for (const key of Object.keys(dictionary.en)) {
    const vars = s => (s.match(/\{\w+\}/g) ?? []).sort()
    assert.deepEqual(vars(dictionary.en[key]), vars(dictionary.zh[key]), key)
  }
})
