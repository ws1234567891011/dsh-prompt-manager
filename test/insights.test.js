import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileFormat, formatSummary, MAX_FILE_BYTES, storedText } from '../lib/format.js'
import { assemble, MAX_ACTIVE_BYTES, MAX_TOTAL_BYTES, ruleProblem } from '../lib/shared.js'
import { fileInsights, insightLabels, ruleInsights } from '../ui/insights.js'

const rule = (id, name, text, enabled = true) => ({ id, name, text, enabled })

test('41 仅按组装时的非空启用正文判重，保留内部空白、大小写与多组次序，不修改草稿', () => {
  const rules = [rule('a', '甲', ' 复用\n文本 '), rule('b', '乙', '复用\n文本', false),
    rule('c', '丙', '复用\n文本\n'), rule('d', '丁', '复用\n 文本'), rule('e', '戊', '复用\n文本'),
    rule('f', '己', 'Text'), rule('g', '庚', 'text'), rule('h', '辛', 'Text'),
    rule('i', '', ' '), rule('j', '\t', '\n')]
  const before = structuredClone(rules)
  const { texts, names } = ruleInsights(rules, 'c')
  assert.deepEqual(texts.map(group => group.map(r => r.id)), [['a', 'c', 'e'], ['f', 'h']])
  assert.deepEqual(texts[0][1], { id: 'c', position: 3, name: '丙' })
  assert.deepEqual(names, [])
  assert.deepEqual(rules, before)
  assert.deepEqual(ruleInsights(rules.map(r => ({ ...r, enabled: false })), 'c').texts, [])
})

test('42 重名检查含未启用项，按去除首尾空白后的保存名称分组，定位保持原列表序号和 ID', () => {
  const rules = [rule('x', ' 同名\t', 'x'), rule('y', 'Other', 'y'), rule('z', '同名', 'z', false),
    rule('i', 'other', 'i'), rule('j', 'Other', 'j', false)]
  const { names, texts } = ruleInsights(rules, 'z')
  assert.deepEqual(names, [
    [{ id: 'x', position: 1, name: '同名' }, { id: 'z', position: 3, name: '同名' }],
    [{ id: 'y', position: 2, name: 'Other' }, { id: 'j', position: 5, name: 'Other' }],
  ])
  assert.deepEqual(texts, [])
  const reordered = ruleInsights([rules[2], rules[0]], 'x')
  assert.deepEqual(reordered.names[0].map(r => [r.id, r.position]), [['z', 1], ['x', 2]])
})

test('43 当前条及总量按原正文计字节，启用项按去首尾空白、跳过空项、加入间隔后的实际内容计', () => {
  const rules = [rule('a', 'A', ' 中🙂 '), rule('b', 'B', '关', false), rule('c', 'C', '\t'), rule('d', 'D', '\nA\n')]
  const info = ruleInsights(rules, 'b')
  assert.equal(info.single, 3)
  assert.equal(info.total, Buffer.byteLength(' 中🙂 关\t\nA\n'))
  assert.equal(info.active, Buffer.byteLength('中🙂\n\nA'))
  assert.equal(info.active, Buffer.byteLength(assemble(rules)))
  assert.equal(ruleInsights(rules, 'a').single, 9)
  assert.equal(ruleInsights(rules, 'missing').single, null)
  assert.deepEqual(ruleInsights([], null), { single: null, total: 0, active: 0, texts: [], names: [] })
})

test('43 两项容量边界与保存检查一致，一项超限不遮蔽另一项的统计', () => {
  const make = (a, b) => [rule('a', 'A', 'x'.repeat(MAX_ACTIVE_BYTES + a)),
    rule('b', 'B', 'y'.repeat(MAX_TOTAL_BYTES - MAX_ACTIVE_BYTES + b), false)]
  for (const [a, b, code] of [[0, 0, null], [1, -1, 'ACTIVE_LIMIT'], [0, 1, 'TOTAL_LIMIT'], [1, 1, 'TOTAL_LIMIT']]) {
    const rules = make(a, b), info = ruleInsights(rules, 'b')
    assert.equal(info.active, MAX_ACTIVE_BYTES + a)
    assert.equal(info.total, MAX_TOTAL_BYTES + a + b)
    assert.equal(ruleProblem(rules), code)
  }
})

test('44 UTF-8 BOM、LF/CRLF/CR、混合换行、空文件和末尾换行能完整往返，元数据无正文', () => {
  for (const [original, bom, eol, mixed, finalNewline] of [
    ['', false, null, false, false], ['\uFEFF', true, null, false, false], ['示例', false, null, false, false],
    ['\uFEFF示例\n🙂', true, 'LF', false, false], ['示例\r\n\r\n', false, 'CRLF', false, true],
    ['示例\r🙂\r', false, 'CR', false, true], ['\uFEFF示例\r\n🙂\n\r', true, 'CRLF', true, true],
    ['示例\r\n\n', false, 'CRLF', true, true], ['示例\r\n\r', false, 'CRLF', true, true],
    ['示例\r🙂\r\n', false, 'CR', true, true], ['示例\n\r\n🙂', false, 'LF', true, false],
  ]) {
    const serialized = JSON.stringify(fileFormat(original)), format = JSON.parse(serialized)
    assert.equal(serialized.includes('示例'), false)
    assert.deepEqual([format.bom, format.eol, !!format.mixed, format.finalNewline], [bom, eol, mixed, finalNewline])
    const normalized = original.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    assert.equal(storedText(format, normalized), original)
    assert.deepEqual(fileInsights(format, normalized), { bom, eol, mixed, finalNewline, size: Buffer.byteLength(original) })
  }
})

test('44 各种分隔符排列、补行、删行和末尾变更的结果在无歧义时保留原分隔符，所有结果均无损往返', () => {
  function reference(original, after) {
    const separators = original.matchAll(/\r\n?|\n/g)
    const fallback = original.match(/\r\n?|\n/)?.[0] ?? '\n'
    const bom = original.startsWith('\uFEFF') ? '\uFEFF' : ''
    return bom + after.replace(/\n/g, () => separators.next().value?.[0] ?? fallback)
  }
  let cases = ['']
  for (let count = 0; count <= 6; count++) {
    for (const body of cases) {
      const original = `\uFEFF${body}尾`
      const format = JSON.parse(JSON.stringify(fileFormat(original)))
      for (const after of ['', '首行', '🙂\n', '\n\n尾', '\uFEFF新\n', '新\n'.repeat(11)]) {
        const expected = reference(original, after)
        const actual = storedText(format, after)
        const normalized = s => s.slice(1).replace(/\r\n?/g, '\n')
        assert.equal(normalized(actual), after)
        if (normalized(expected) === after) assert.equal(actual, expected)
        assert.deepEqual(fileInsights(format, after), { ...formatSummary(actual), size: Buffer.byteLength(actual) })
      }
    }
    cases = cases.flatMap(body => ['\n', '\r\n', '\r'].map(ending => body + '行' + ending))
  }
})

test('44 单一换行用定长元数据，最密集混合换行每三个分隔符仅用一字节', () => {
  const count = MAX_FILE_BYTES
  assert.ok(JSON.stringify(fileFormat('\n'.repeat(count))).length < 100)
  const original = '\n'.repeat(count - 1) + '\r'
  const format = fileFormat(original)
  assert.equal(format.mixed.length, Math.ceil(count / 3))
  assert.ok(Buffer.byteLength(JSON.stringify(format)) < count / 3 + 100)
  assert.equal(storedText(format, '\n'.repeat(count)), original)
})

test('45 按保存格式统计字节，新增行用首种分隔符，改动后重新判断混合换行和末尾状态', () => {
  const format = fileFormat('\uFEFF甲\r\n乙\n丙\r')
  assert.deepEqual(fileInsights(format, '改\r\n尾'), {
    bom: true, eol: 'CRLF', mixed: false, finalNewline: false, size: Buffer.byteLength('\uFEFF改\r\n尾'),
  })
  const result = fileInsights(format, '头\n🙂\r\n中\r文\n')
  assert.deepEqual(result, { bom: true, eol: 'CRLF', mixed: true, finalNewline: true,
    size: Buffer.byteLength('\uFEFF头\r\n🙂\n中\r文\r\n') })
  assert.equal(fileInsights(format, '').size, 3)
  assert.equal(fileInsights(fileFormat(''), '').size, 0)
})

test('混合换行预检与实际保存一致：连续空行避免 CR/LF 合并，超出原映射时恢复首种分隔符', () => {
  for (const original of ['a\rb\nc', 'a\r\nb\nc', 'a\nb\rc', 'a\r\nb\r\nc\nd\r', '\r\nx\n'.repeat(262144)]) {
    const format = fileFormat(original)
    for (const text of ['\n\n', '\uFEFF\n\n\n\n', 'a\n\n\n\n\n\n\n🙂', 'a' + '\n'.repeat(300000)]) {
      const stored = storedText(format, text)
      assert.deepEqual(fileInsights(format, text), { ...formatSummary(stored), size: Buffer.byteLength(stored) })
    }
  }
})

test('大段连续空行预检按实际输出计量，区分合并保护与 CRLF 增量', () => {
  for (const original of ['\r\n', '\ra\nb\r\n', '\r\na\rb\n', '\na\r\nb\r', '\r']) {
    const format = fileFormat(original)
    const text = '\uFEFF🙂' + '\n'.repeat(350000) + '中'.repeat(240000) + '\n'
    const stored = storedText(format, text)
    const body = Buffer.byteLength(text), size = Buffer.byteLength(stored)
    assert.deepEqual(fileInsights(format, text), { ...formatSummary(stored), size, problem: 'insightFileOver',
      details: { over: size - MAX_FILE_BYTES, body, bom: 3, extra: size - body - 3 } })
  }
})

test('45 正好 1 MiB 可保存，多一个字节说明正文、BOM 和恢复换行各自的占用', () => {
  const format = fileFormat('\uFEFFa\r\nb\n')
  const text = 'x'.repeat(MAX_FILE_BYTES - 12) + '🙂\n\n\n'
  const exact = fileInsights(format, text)
  assert.equal(exact.size, MAX_FILE_BYTES)
  assert.equal(exact.problem, undefined)
  const over = fileInsights(format, text + 'x')
  assert.equal(over.problem, 'insightFileOver')
  assert.equal(over.size, MAX_FILE_BYTES + 1)
  assert.deepEqual(over.details, { over: 1, body: MAX_FILE_BYTES - 4, bom: 3, extra: 2 })
  const newFile = fileInsights(fileFormat(''), '中'.repeat(Math.ceil(MAX_FILE_BYTES / 3)))
  assert.equal(newFile.problem, 'insightFileOver')
  assert.equal(newFile.details.over, 2)
})

test('45 不完整元数据、空字符、无效 UTF-16、规范化前过长的输入不声称可安全写入', () => {
  const format = fileFormat('')
  assert.equal(fileInsights(undefined, 'a').problem, 'insightUnknown')
  for (const text of ['\0', '\uD800']) assert.deepEqual(fileInsights(format, text), { problem: 'INVALID_TEXT' })
  const long = fileInsights(format, '\r\n'.repeat(MAX_FILE_BYTES / 2 + 1))
  assert.equal(long.problem, 'insightInputLong')
  assert.equal(long.size, MAX_FILE_BYTES / 2 + 1)
})

test('自检提示有中英文两套文案且插值参数匹配', () => {
  const vars = text => (text.match(/\{\w+\}/g) || []).sort()
  for (const [key, [zh, en]] of Object.entries(insightLabels)) {
    assert.ok(zh && en, key)
    assert.deepEqual(vars(zh), vars(en), key)
  }
})
