import { assemble } from '../lib/shared.js'
import { formatSummary, MAX_FILE_BYTES, storedText } from '../lib/format.js'

export const insightLabels = {
  insightBytes: ['UTF-8 字节', 'UTF-8 bytes'],
  insightSingle: ['本条正文', 'This rule'],
  insightAll: ['全部正文', 'All rule text'],
  insightActive: ['启用正文', 'Enabled text'],
  insightActiveHint: ['各条去除首尾空白后，以空行分隔。', 'Enabled text is trimmed per rule and joined with a blank line.'],
  insightOver: ['超出 {count} 字节', '{count} bytes over the limit'],
  insightTexts: ['已启用的正文重复：{count} 组', 'Duplicate enabled text: {count} groups'],
  insightNames: ['规则重名：{count} 组', 'Duplicate rule names: {count} groups'],
  insightGo: ['编辑第 {position} 条规则：{name}', 'Edit rule {position}: {name}'],
  insightBom: ['UTF-8（有 BOM）', 'UTF-8 with BOM'],
  insightPlain: ['UTF-8（无 BOM）', 'UTF-8 without BOM'],
  insightMixed: ['混合换行', 'Mixed line endings'],
  insightNoBreaks: ['无换行符', 'No line breaks'],
  insightFinal: ['末尾有换行', 'Final newline'],
  insightSize: ['保存后字节数', 'Bytes on save'],
  insightUnknown: ['缺少原文件格式，请重新读取以确认保存大小。', 'Reload the file to check its format and size on save.'],
  insightInputLong: ['原始输入过长，请缩短至 1 MiB 以内。', 'The original input is too long. Reduce it to at most 1 MiB.'],
  insightFileOver: ['超过 1 MiB 上限 {over} 字节。正文 {body} 字节，BOM 另占 {bom} 字节，恢复换行另占 {extra} 字节。',
    'Over the 1 MiB limit by {over} bytes. Text: {body} bytes, BOM: {bom} extra, restored line endings: {extra} extra.'],
}

const encoder = new TextEncoder()
const bytes = text => encoder.encode(text).length

// Keep IDs and unfiltered positions for navigation, never the body as a UI label.
function duplicates(rules, keyFor) {
  const groups = new Map()
  rules.forEach((rule, i) => {
    const key = keyFor(rule)
    if (!key) return
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push({ id: rule.id, position: i + 1, name: rule.name.trim() })
  })
  return [...groups.values()].filter(group => group.length > 1)
}

export function ruleInsights(rules, selected) {
  let single = null, total = 0
  for (const rule of rules) {
    const size = bytes(rule.text)
    if (rule.id === selected) single = size
    total += size
  }
  return {
    single, total, active: bytes(assemble(rules)),
    texts: duplicates(rules, rule => rule.enabled && rule.text.trim()),
    names: duplicates(rules, rule => rule.name.trim()),
  }
}

export function fileInsights(format, text) {
  if (!format) return { problem: 'insightUnknown' }
  if (text.includes('\0') || !text.isWellFormed()) return { problem: 'INVALID_TEXT' }
  const after = text.replace(/\r\n?/g, '\n')
  const stored = storedText(format, after)
  const size = bytes(stored)
  const info = { ...formatSummary(stored), size }
  if (size > MAX_FILE_BYTES) {
    const body = bytes(after), bom = info.bom ? 3 : 0
    return { ...info, problem: 'insightFileOver', details: { over: size - MAX_FILE_BYTES, body, bom, extra: size - body - bom } }
  }
  // The Host checks the input length before CRLF normalization as well.
  return text.length > MAX_FILE_BYTES ? { ...info, problem: 'insightInputLong' } : info
}
