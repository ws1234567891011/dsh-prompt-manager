import { exactRules, validRuleSnapshot } from '../lib/shared.js'
import { matchesStoredFile } from '../lib/format.js'
import { nonempty, validEntries, validWorkspaceId } from './project-state.js'

export const ruleSnapshot = ({ revision, rules }) => ({ revision, rules })
export const sameEntry = (a, b) => a.id === b.id && a.path === b.path && a.workspaceId === b.workspaceId && a.scope === b.scope
// Search hits may omit the directory. Metadata supplied by the original
// selector must still agree with the full record before changing editors.
export const matchesEntry = (entry, file) => sameEntry(entry, file) &&
  (entry.name === undefined || entry.name === file.name) && (entry.directory === undefined || entry.directory === file.directory)
export const sameVersion = (a, b) => a.version === b.version && a.text === b.text && a.status === b.status &&
  a.size === b.size && ['bom', 'eol', 'mixed', 'finalNewline'].every(key => a.format?.[key] === b.format?.[key])

export function validVersion(version) {
  return nonempty(version) && version.length <= 4096
}

export function validFileSnapshot(file) {
  if (!file || !validEntries([file], file.workspaceId)) return false
  if (file.status === 'missing') {
    return file.version === null && file.text === '' && file.format?.bom === false && file.format.eol === null &&
      file.format.finalNewline === false && file.format.mixed === undefined
  }
  return file.status === 'exists' && validVersion(file.version) && matchesStoredFile(file, file.text, file)
}

function validSuggestion(info) {
  if (info === null) return true
  if (!nonempty(info?.token)) return false
  return info.kind === 'rules' ? info.fileId === null : info.kind === 'file' && nonempty(info.fileId)
}

// A refresh must not replace a known-good list with a partial RPC response.
// Keep the panel's own async state (probes, retries, etc.) off the wire.
export function checkedListing(value, previous) {
  if (!validRuleSnapshot(value) || (previous && (value.revision < previous.revision ||
      (value.revision === previous.revision && !exactRules(value.rules, previous.rules))))) throw { code: 'SNAPSHOT_INVALID' }
  const { files, cwd, projectRoot, currentWorkspaceId, projectIssue, suggestion } = value
  if (!validEntries(files) || !files.some(file => file.scope === 'global') || !validSuggestion(suggestion) ||
      (currentWorkspaceId != null && !validWorkspaceId(currentWorkspaceId)) ||
      (projectIssue === null ? !nonempty(cwd) || !nonempty(projectRoot) ||
         !files.some(file => file.scope === 'project')
         : !['remote', 'unavailable', 'no-session'].includes(projectIssue) || cwd !== null || projectRoot !== null || currentWorkspaceId != null ||
          files.some(file => file.scope === 'project'))) throw { code: 'SNAPSHOT_INVALID' }
  return { ...ruleSnapshot(value), files, cwd, projectRoot, currentWorkspaceId, projectIssue, suggestion }
}
