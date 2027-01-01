// Generated from ui/ by npm run build.
window.__ModuleLoader__.load({id:"@ws1234567891011/dsh-prompt-manager",factory(require){
const module={exports:{}};
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// ui/index.jsx
var index_exports = {};
__export(index_exports, {
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(index_exports);
var import_react9 = __toESM(require("react"), 1);

// lib/shared.js
var CHANNEL = "/ws-dsh-prompt-manager";
var MAX_RULES = 128;
var MAX_NAME = 80;
var MAX_ACTIVE_BYTES = 65536;
var MAX_TOTAL_BYTES = 524288;
var RULE_ID = /^[A-Za-z0-9_-]{1,80}$/;
var SEARCH_LIMITS = Object.freeze({
  projects: 2048,
  files: 128,
  bytes: 16 * 1024 * 1024,
  hits: 200,
  batch: 4,
  query: 256,
  margin: 48
});
var SEARCH_SKIP_REASONS = Object.freeze([
  "INVALID_FILE",
  "UNSAFE_PATH",
  "NOT_FILE",
  "TOO_LARGE",
  "INVALID_TEXT",
  "STALE_VERSION",
  "ACCESS_DENIED",
  "FILE_ACCESS_DENIED",
  "IO_ERROR"
]);
function findPattern(query, caseSensitive) {
  return new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), caseSensitive ? "gu" : "giu");
}
function assemble(rules) {
  return rules.filter((rule) => rule.enabled).map((rule) => rule.text.trim()).filter(Boolean).join("\n\n");
}
function sameRules(a, b) {
  return a.length === b.length && a.every((rule, i) => rule.id === b[i].id && rule.enabled === b[i].enabled && rule.name.trim() === b[i].name.trim() && rule.text === b[i].text);
}
function exactRules(a, b) {
  return a === b || Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((r, i) => r && b[i] && r.id === b[i].id && r.name === b[i].name && r.enabled === b[i].enabled && r.text === b[i].text);
}
function validRuleSnapshot(value) {
  if (!Number.isSafeInteger(value?.revision) || value.revision < 0 || !Array.isArray(value.rules) || value.rules.length > MAX_RULES) return false;
  for (const row of value.rules) {
    if (typeof row?.id !== "string" || !RULE_ID.test(row.id) || typeof row.enabled !== "boolean" || typeof row.name !== "string" || row.name.length > MAX_NAME || row.name !== row.name.trim() || typeof row.text !== "string" || row.text.length > MAX_TOTAL_BYTES || Object.keys(row).length !== 4) return false;
  }
  return !ruleProblem(value.rules);
}
function ruleProblem(rules) {
  return ruleViolation(rules)?.code ?? null;
}
function ruleViolation(rules) {
  if (rules.length > MAX_RULES) return { code: "RULE_LIMIT", index: MAX_RULES, field: "name" };
  const seen = /* @__PURE__ */ new Set();
  let bytes2 = 0, active = 0, over = null;
  const encoder4 = new TextEncoder();
  for (const [index, rule] of rules.entries()) {
    if (seen.has(rule.id)) return { code: "DUPLICATE_ID", index, field: "name" };
    seen.add(rule.id);
    const name = rule.name.trim();
    if (!name || name.length > MAX_NAME || /[\r\n\0]/.test(name)) return { code: "RULE_NAME", index, field: "name" };
    const body = rule.text.trim();
    if (!body) return { code: "RULE_TEXT", index, field: "text" };
    if (!rule.name.isWellFormed()) return { code: "INVALID_TEXT", index, field: "name" };
    if (!rule.text.isWellFormed() || rule.text.includes("\0")) return { code: "INVALID_TEXT", index, field: "text" };
    bytes2 += encoder4.encode(rule.text).length;
    if (bytes2 > MAX_TOTAL_BYTES) return { code: "TOTAL_LIMIT", index, field: "text" };
    if (rule.enabled) {
      active += (active ? 2 : 0) + encoder4.encode(body).length;
      if (active > MAX_ACTIVE_BYTES) over ??= { code: "ACTIVE_LIMIT", index, field: "text" };
    }
  }
  return over;
}

// node_modules/diff/libesm/diff/base.js
var Diff = class {
  diff(oldStr, newStr, options = {}) {
    let callback;
    if (typeof options === "function") {
      callback = options;
      options = {};
    } else if ("callback" in options) {
      callback = options.callback;
    }
    const oldString = this.castInput(oldStr, options);
    const newString = this.castInput(newStr, options);
    const oldTokens = this.removeEmpty(this.tokenize(oldString, options));
    const newTokens = this.removeEmpty(this.tokenize(newString, options));
    return this.diffWithOptionsObj(oldTokens, newTokens, options, callback);
  }
  diffWithOptionsObj(oldTokens, newTokens, options, callback) {
    var _a;
    const done = (value) => {
      value = this.postProcess(value, options);
      if (callback) {
        setTimeout(function() {
          callback(value);
        }, 0);
        return void 0;
      } else {
        return value;
      }
    };
    const newLen = newTokens.length, oldLen = oldTokens.length;
    let editLength = 1;
    let maxEditLength = newLen + oldLen;
    if (options.maxEditLength != null) {
      maxEditLength = Math.min(maxEditLength, options.maxEditLength);
    }
    const maxExecutionTime = (_a = options.timeout) !== null && _a !== void 0 ? _a : Infinity;
    const abortAfterTimestamp = Date.now() + maxExecutionTime;
    const bestPath = [{ oldPos: -1, lastComponent: void 0 }];
    let newPos = this.extractCommon(bestPath[0], newTokens, oldTokens, 0, options);
    if (bestPath[0].oldPos + 1 >= oldLen && newPos + 1 >= newLen) {
      return done(this.buildValues(bestPath[0].lastComponent, newTokens, oldTokens));
    }
    let minDiagonalToConsider = -Infinity, maxDiagonalToConsider = Infinity;
    const execEditLength = () => {
      for (let diagonalPath = Math.max(minDiagonalToConsider, -editLength); diagonalPath <= Math.min(maxDiagonalToConsider, editLength); diagonalPath += 2) {
        let basePath;
        const removePath = bestPath[diagonalPath - 1], addPath = bestPath[diagonalPath + 1];
        if (removePath) {
          bestPath[diagonalPath - 1] = void 0;
        }
        let canAdd = false;
        if (addPath) {
          const addPathNewPos = addPath.oldPos - diagonalPath;
          canAdd = addPath && 0 <= addPathNewPos && addPathNewPos < newLen;
        }
        const canRemove = removePath && removePath.oldPos + 1 < oldLen;
        if (!canAdd && !canRemove) {
          bestPath[diagonalPath] = void 0;
          continue;
        }
        if (!canRemove || canAdd && removePath.oldPos < addPath.oldPos) {
          basePath = this.addToPath(addPath, true, false, 0, options);
        } else {
          basePath = this.addToPath(removePath, false, true, 1, options);
        }
        newPos = this.extractCommon(basePath, newTokens, oldTokens, diagonalPath, options);
        if (basePath.oldPos + 1 >= oldLen && newPos + 1 >= newLen) {
          return done(this.buildValues(basePath.lastComponent, newTokens, oldTokens)) || true;
        } else {
          bestPath[diagonalPath] = basePath;
          if (basePath.oldPos + 1 >= oldLen) {
            maxDiagonalToConsider = Math.min(maxDiagonalToConsider, diagonalPath - 1);
          }
          if (newPos + 1 >= newLen) {
            minDiagonalToConsider = Math.max(minDiagonalToConsider, diagonalPath + 1);
          }
        }
      }
      editLength++;
    };
    if (callback) {
      (function exec() {
        setTimeout(function() {
          if (editLength > maxEditLength || Date.now() > abortAfterTimestamp) {
            return callback(void 0);
          }
          if (!execEditLength()) {
            exec();
          }
        }, 0);
      })();
    } else {
      while (editLength <= maxEditLength && Date.now() <= abortAfterTimestamp) {
        const ret = execEditLength();
        if (ret) {
          return ret;
        }
      }
    }
  }
  addToPath(path, added, removed, oldPosInc, options) {
    const last = path.lastComponent;
    if (last && !options.oneChangePerToken && last.added === added && last.removed === removed) {
      return {
        oldPos: path.oldPos + oldPosInc,
        lastComponent: { count: last.count + 1, added, removed, previousComponent: last.previousComponent }
      };
    } else {
      return {
        oldPos: path.oldPos + oldPosInc,
        lastComponent: { count: 1, added, removed, previousComponent: last }
      };
    }
  }
  extractCommon(basePath, newTokens, oldTokens, diagonalPath, options) {
    const newLen = newTokens.length, oldLen = oldTokens.length;
    let oldPos = basePath.oldPos, newPos = oldPos - diagonalPath, commonCount = 0;
    while (newPos + 1 < newLen && oldPos + 1 < oldLen && this.equals(oldTokens[oldPos + 1], newTokens[newPos + 1], options)) {
      newPos++;
      oldPos++;
      commonCount++;
      if (options.oneChangePerToken) {
        basePath.lastComponent = { count: 1, previousComponent: basePath.lastComponent, added: false, removed: false };
      }
    }
    if (commonCount && !options.oneChangePerToken) {
      basePath.lastComponent = { count: commonCount, previousComponent: basePath.lastComponent, added: false, removed: false };
    }
    basePath.oldPos = oldPos;
    return newPos;
  }
  equals(left, right, options) {
    if (options.comparator) {
      return options.comparator(left, right);
    } else {
      return left === right || !!options.ignoreCase && left.toLowerCase() === right.toLowerCase();
    }
  }
  removeEmpty(array) {
    const ret = [];
    for (let i = 0; i < array.length; i++) {
      if (array[i]) {
        ret.push(array[i]);
      }
    }
    return ret;
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  castInput(value, options) {
    return value;
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  tokenize(value, options) {
    return Array.from(value);
  }
  join(chars) {
    return chars.join("");
  }
  postProcess(changeObjects, options) {
    return changeObjects;
  }
  get useLongestToken() {
    return false;
  }
  buildValues(lastComponent, newTokens, oldTokens) {
    const components = [];
    let nextComponent;
    while (lastComponent) {
      components.push(lastComponent);
      nextComponent = lastComponent.previousComponent;
      delete lastComponent.previousComponent;
      lastComponent = nextComponent;
    }
    components.reverse();
    const componentLen = components.length;
    let componentPos = 0, newPos = 0, oldPos = 0;
    for (; componentPos < componentLen; componentPos++) {
      const component = components[componentPos];
      if (!component.removed) {
        if (!component.added && this.useLongestToken) {
          let value = newTokens.slice(newPos, newPos + component.count);
          value = value.map(function(value2, i) {
            const oldValue = oldTokens[oldPos + i];
            return oldValue.length > value2.length ? oldValue : value2;
          });
          component.value = this.join(value);
        } else {
          component.value = this.join(newTokens.slice(newPos, newPos + component.count));
        }
        newPos += component.count;
        if (!component.added) {
          oldPos += component.count;
        }
      } else {
        component.value = this.join(oldTokens.slice(oldPos, oldPos + component.count));
        oldPos += component.count;
      }
    }
    return components;
  }
};

// node_modules/diff/libesm/diff/array.js
var ArrayDiff = class extends Diff {
  tokenize(value) {
    return value.slice();
  }
  join(value) {
    return value;
  }
  removeEmpty(value) {
    return value;
  }
};
var arrayDiff = new ArrayDiff();
function diffArrays(oldArr, newArr, options) {
  return arrayDiff.diff(oldArr, newArr, options);
}

// lib/format.js
var MAX_FILE_BYTES = 1024 * 1024;
var endings = ["", "\n", "\r\n", "\r"];
var names = [null, "LF", "CRLF", "CR"];
var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
function mappedEndings(mixed, fallback) {
  let line = 0, bits = 0, lastCR = -2;
  return (offset) => {
    if (line % 3 === 0) bits = alphabet.indexOf(mixed[line / 3] ?? alphabet[0]);
    let ending = endings[bits & 3] || fallback;
    if (ending === "\n" && lastCR === offset - 1) ending = "\r";
    if (ending === "\r") lastCR = offset;
    bits >>>= 2;
    line++;
    return ending;
  };
}
function storedLayout(format, after) {
  return layout(format, after);
}
function layout({ bom, eol, mixed }, after, expectedMap) {
  const fallback = endings[names.indexOf(eol)] || "\n";
  let first = "", varied = false, extra = 0;
  if (expectedMap !== void 0 && !mixed) return null;
  if (!mixed && fallback !== "\r\n") {
    if (after.includes("\n")) first = fallback;
  } else {
    const next = mixed && mappedEndings(mixed, fallback);
    let line = 0, bits = 0;
    for (let i = 0; i < after.length; i++) {
      if (after.charCodeAt(i) !== 10) continue;
      const ending = next ? next(i) : fallback;
      if (expectedMap !== void 0) {
        if (line % 3 === 0) bits = alphabet.indexOf(expectedMap[line / 3] ?? "");
        if (bits < 0 || endings[bits & 3] !== ending) return null;
        bits >>>= 2;
        line++;
      }
      if (!first) first = ending;
      else if (ending !== first) varied = true;
      if (ending === "\r\n") extra++;
    }
    if (expectedMap !== void 0 && (bits || expectedMap.length !== Math.ceil(line / 3))) return null;
  }
  return {
    bom: bom || after.startsWith("\uFEFF"),
    eol: names[endings.indexOf(first)],
    mixed: varied,
    finalNewline: after.endsWith("\n"),
    extra
  };
}
var validFormat = (value) => typeof value?.bom === "boolean" && names.includes(value.eol) && typeof value.finalNewline === "boolean" && (value.mixed === void 0 || typeof value.mixed === "string" && value.mixed.length > 0 && value.mixed.length <= Math.ceil(MAX_FILE_BYTES / 3));
var encoder = new TextEncoder();
function matchesStoredFile(file, text, value) {
  if (!validFormat(file?.format) || !validFormat(value?.format) || !Number.isSafeInteger(value.size) || value.size < 0 || value.size > MAX_FILE_BYTES || typeof text !== "string" || text.length > value.size || !text.isWellFormed() || /[\r\0]/.test(text)) return false;
  const actual = value.format;
  const expected = layout(file.format, text, actual.mixed);
  return !!expected && actual.bom === expected.bom && actual.eol === expected.eol && actual.finalNewline === expected.finalNewline && actual.mixed !== void 0 === expected.mixed && value.size === encoder.encode(text).length + (expected.bom ? 3 : 0) + expected.extra;
}

// ui/project-state.js
var pathKey = (path) => /^[a-z]:[\\/]/i.test(path) ? path.replaceAll("\\", "/").toLowerCase() : path;
var nonempty = (value) => typeof value === "string" && value.length > 0 && !value.includes("\0");
var validWorkspaceId = (id) => nonempty(id) && id.length <= 512;
var portableEntry = (file) => file.scope === "global" || file.scope === "project" && validWorkspaceId(file.workspaceId);
var sameEntry = (a, b) => a.id === b.id && a.path === b.path && a.workspaceId === b.workspaceId && a.scope === b.scope;
var matchesEntry = (entry, file) => sameEntry(entry, file) && (entry.name === void 0 || entry.name === file.name) && (entry.directory === void 0 || entry.directory === file.directory);
var validInfo = (row) => validWorkspaceId(row?.workspaceId) && (row.title == null || typeof row.title === "string") && (row.path === "" || nonempty(row.path)) && (row.scopeKey == null || nonempty(row.scopeKey));
function projectIndex(rows, scopeGeneration) {
  if (!Array.isArray(rows)) throw { code: "registryError" };
  const index = /* @__PURE__ */ new Map();
  for (const row of rows) {
    if (!validInfo(row) || index.has(row.workspaceId)) throw { code: "registryError" };
    const { workspaceId, title, path, scopeKey } = row;
    index.set(workspaceId, {
      workspaceId,
      title,
      path,
      scopeKey,
      scopeGeneration,
      files: [],
      pending: true,
      ...!path && { invalidated: {} }
    });
  }
  return [...index.values()];
}
function validEntries(files, workspaceId) {
  if (!Array.isArray(files) || workspaceId !== void 0 && !validWorkspaceId(workspaceId)) return false;
  const ids = /* @__PURE__ */ new Set(), paths2 = /* @__PURE__ */ new Set();
  for (const file of files) {
    if (!file || file.workspaceId !== workspaceId || file.scope !== "project" && (workspaceId || file.scope !== "global") || !nonempty(file.id) || file.workspaceTitle != null && typeof file.workspaceTitle !== "string" || !nonempty(file.path) || !nonempty(file.directory) || !nonempty(file.name) || ids.has(file.id) || paths2.has(pathKey(file.path))) return false;
    if (file.status === "exists") {
      if (!Number.isSafeInteger(file.size) || file.size < 0 || file.size > MAX_FILE_BYTES) return false;
    } else if (!["missing", "unavailable"].includes(file.status) || file.size !== void 0) return false;
    if (file.reason != null && !nonempty(file.reason)) return false;
    ids.add(file.id);
    paths2.add(pathKey(file.path));
  }
  return true;
}
function beginGroups(listing, request) {
  if (!listing || listing.indexPending) return listing;
  const ids = new Set(request.workspaceIds);
  const order = (listing.projectOrder ?? 0) + 1;
  const probe = { request, order };
  const workspaces = listing.workspaces.map((item) => {
    if (!ids.has(item.workspaceId) || item.scopeChanged || !request.retry && (item.scopeUnavailable || item.retryOrder != null)) return item;
    return { ...item, pending: true, probe, ...request.retry && { retryOrder: order } };
  });
  return { ...listing, projectOrder: order, workspaces };
}
function failed(item, moved, offline) {
  const result = { ...item, probe: void 0, pending: false, files: [], projectRoot: null, projectIssue: "unavailable" };
  if (moved || offline) result.invalidated = {};
  if (moved) {
    result.scopeChanged = true;
    delete result.scopeUnavailable;
  } else if (offline) result.scopeUnavailable = true;
  return result;
}
function invalidateProjects(listing, searched, { changedWorkspaceIds = [], unavailableWorkspaceIds = [] }) {
  if (!listing || listing.indexPending) return listing;
  const moved = new Set(changedWorkspaceIds), offline = new Set(unavailableWorkspaceIds);
  let changed2 = false;
  const workspaces = listing.workspaces.map((item) => {
    const { workspaceId } = item, old = searched.get(workspaceId);
    if (!old || item.scopeChanged || !moved.has(workspaceId) && !offline.has(workspaceId) || old.path !== item.path || old.scopeKey !== item.scopeKey || old.scopeGeneration !== item.scopeGeneration || old.invalidated !== item.invalidated || old.retryOrder !== item.retryOrder) return item;
    changed2 = true;
    return failed(item, moved.has(workspaceId), offline.has(workspaceId));
  });
  return changed2 ? { ...listing, workspaces, recent: workspaces.some((item) => item.probe) ? listing.recent : void 0 } : listing;
}
function applyGroups(listing, rows, request) {
  if (!listing || listing.indexPending) return listing;
  const results = /* @__PURE__ */ new Map();
  if (Array.isArray(rows)) for (const row of rows) {
    const id = row?.workspaceId;
    if (request.workspaceIds.includes(id)) results.set(id, results.has(id) ? null : row);
  }
  const observed = [];
  let order;
  const workspaces = listing.workspaces.map((item) => {
    if (!item.probe || item.probe.request !== request) return item;
    order = item.probe.order;
    const row = results.get(item.workspaceId);
    if (!row) return failed(item);
    if (row.scopeChanged === true || row.scopeUnavailable === true) return failed(item, row.scopeChanged === true, row.scopeUnavailable === true);
    if (!validInfo(row)) return failed(item);
    const moved = item.path && row.path && item.path !== row.path || item.scopeKey && row.scopeKey && item.scopeKey !== row.scopeKey;
    if (moved || row.projectIssue || !row.path || item.scopeUnavailable && item.scopeKey && !row.scopeKey || !nonempty(row.projectRoot) || !validEntries(row.files, item.workspaceId)) return failed(item, moved);
    const { workspaceId, title, path, projectRoot } = row;
    const confirmed = item.probe.confirmed;
    const files = !confirmed ? row.files : row.files.map((file) => {
      if (file.status !== "unavailable" || !confirmed.has(file.id) || !matchesEntry(file, confirmed.get(file.id))) return file;
      const newer = listing.recent?.get(pathKey(file.path));
      return newer?.order > order ? withStatus(file, newer) : file;
    });
    observed.push(...files);
    return {
      workspaceId,
      title,
      path,
      projectRoot,
      files,
      pending: false,
      scopeKey: row.scopeKey ?? item.scopeKey,
      scopeGeneration: item.scopeGeneration,
      invalidated: item.invalidated,
      retryOrder: item.retryOrder
    };
  });
  return order === void 0 ? listing : synchronize({ ...listing, workspaces }, observed, order);
}
function updateFileStatus(listing, value) {
  if (!listing || value.status !== "exists" && value.status !== "missing") return listing;
  const order = (listing.projectOrder ?? 0) + 1;
  return synchronize({ ...listing, projectOrder: order }, [value], order, value);
}
function withStatus(file, { status, size }) {
  const next = { ...file, status, size };
  delete next.reason;
  return next;
}
function synchronize(listing, observed, order, confirmed) {
  const updates = /* @__PURE__ */ new Map();
  for (const { path, status, size } of observed) {
    if (status !== "exists" && status !== "missing") continue;
    const key = pathKey(path), newer = listing.recent?.get(key);
    updates.set(key, newer?.order > order ? newer : { order, status, size: status === "exists" ? size : void 0 });
  }
  const recent = listing.workspaces.some((item) => item.probe) ? new Map(listing.recent) : void 0;
  if (recent) for (const [key, value] of updates) recent.set(key, value);
  function sync(files) {
    if (!files?.length || !updates.size) return files;
    let next;
    for (const [i, file] of files.entries()) {
      if (file.status === "unavailable" && (!confirmed || !matchesEntry(file, confirmed))) continue;
      const value = updates.get(pathKey(file.path));
      if (!value || file.status === value.status && file.size === value.size) continue;
      next ??= files.slice();
      next[i] = withStatus(file, value);
    }
    return next ?? files;
  }
  const workspaces = listing.workspaces.map((item) => {
    const files = sync(item.files);
    if (item.probe && confirmed?.scope === "project" && confirmed.workspaceId === item.workspaceId) {
      const { id, path, scope, workspaceId, name, directory } = confirmed;
      const entries = new Map(item.probe.confirmed).set(id, { id, path, scope, workspaceId, name, directory });
      return { ...item, files, probe: { ...item.probe, confirmed: entries } };
    }
    return files === item.files ? item : { ...item, files };
  });
  return { ...listing, recent, files: sync(listing.files), workspaces };
}

// ui/model.js
function mainSession(state) {
  if (state.phase === "pending") return void 0;
  const views = Object.values(state.byId).filter((item) => (item.retainedBy.mainView ?? 0) > 0);
  return views.length > 1 ? void 0 : views[0]?.id ?? null;
}
var leaf = (path) => path.split(/[\\/]/).filter(Boolean).at(-1) || path;
function currentProject(workspaces, cwd, currentWorkspaceId) {
  if (!cwd || currentWorkspaceId === null) return;
  const key = pathKey(cwd);
  const matches = (item) => !item.scopeChanged && !item.scopeUnavailable && pathKey(item.path) === key;
  if (currentWorkspaceId !== void 0) return workspaces.find((item) => item.workspaceId === currentWorkspaceId && matches(item));
  const candidates = workspaces.filter(matches);
  return candidates.length === 1 ? candidates[0] : void 0;
}
function projectGroups({ workspaces = [], cwd, currentWorkspaceId, projectRoot, files }) {
  const current = currentProject(workspaces, cwd, currentWorkspaceId);
  const groups = workspaces.map((item) => ({ ...item, key: `workspace:${item.workspaceId}`, current: item === current }));
  if (current) {
    const first = groups.find((group) => group.current);
    if (first.pending || first.projectIssue) {
      first.projectRoot = projectRoot;
      first.files = files.filter((file) => file.scope === "project");
      first.retry = !!first.projectIssue;
      first.projectIssue = null;
      first.sessionOnly = true;
    }
    return [first, ...groups.filter((group) => !group.current)];
  }
  if (!cwd) return groups;
  return [{
    key: `session:${cwd}`,
    current: true,
    sessionOnly: true,
    path: cwd,
    title: leaf(cwd),
    projectRoot,
    files: files.filter((file) => file.scope === "project")
  }, ...groups];
}
function filterProjects(groups, query, existingOnly) {
  const terms = query.trim().toLowerCase().replaceAll("\\", "/").split(/\s+/).filter(Boolean);
  return groups.flatMap((group) => {
    const project = `${group.title}
${group.path}`.toLowerCase().replaceAll("\\", "/");
    const files = group.files.filter((file) => {
      if (existingOnly && file.status !== "exists") return false;
      const path = file.path.toLowerCase().replaceAll("\\", "/");
      return terms.every((term) => project.includes(term) || path.includes(term));
    });
    if (!files.length && (existingOnly || !terms.every((term) => project.includes(term)))) return [];
    return [{ ...group, files, count: group.files.filter((f) => f.status === "exists").length }];
  });
}
function fileTarget(file, sessionId) {
  return file.workspaceId ? { workspaceId: file.workspaceId, id: file.id } : { sessionId, id: file.id };
}
function fileEndpoint(action, file) {
  return action + (file.workspaceId ? "ProjectFile" : "File");
}
function targetEntry(file, listing) {
  const group = file.workspaceId ? listing?.workspaces?.find((item) => item.workspaceId === file.workspaceId) : listing;
  return { group, entry: group?.files?.find((item) => item.id === file.id) };
}
function targetIssue(doc, listing, sessionId) {
  const file = doc?.file;
  if (!file) return null;
  const local = file.scope === "project" && !file.workspaceId;
  if (local && sessionId !== doc.sessionId) return "sessionChanged";
  const { group, entry } = targetEntry(file, listing);
  if (file.workspaceId) {
    if (group?.scopeChanged) return "workspaceChanged";
    if (group?.pending || !group && listing?.indexPending) return "loading";
    if (group?.scopeUnavailable || group?.projectIssue || !entry || entry.status === "unavailable") return "workspaceChanged";
  }
  if (!entry || !matchesEntry(file, entry) || !["exists", "missing"].includes(entry.status) || local && (!sessionId || listing.projectIssue)) return "INVALID_FILE";
  return null;
}
function rulesDoc({ revision, rules }, selected) {
  return {
    kind: "rules",
    revision,
    base: rules,
    rules,
    selected: rules.find((r) => r.id === selected)?.id ?? rules[0]?.id ?? null
  };
}
function fileDoc(file, sessionId) {
  return { kind: "file", file, sessionId, editing: file.status === "exists", text: file.text };
}
function changed(doc) {
  if (!doc) return false;
  if (doc.kind === "file") return doc.editing && (doc.file.version === null || doc.text !== doc.file.text);
  return !sameRules(doc.base, doc.rules);
}
function reviewed(doc, preview) {
  const mismatch = () => {
    throw { code: "PREVIEW_MISMATCH" };
  };
  if (!preview || typeof preview !== "object") mismatch();
  if (doc.kind === "rules") {
    const rules = doc.rules.map((rule) => ({ ...rule, name: rule.name.trim() }));
    const change2 = sameRules(doc.base, rules) ? "unchanged" : "update";
    if (preview.change !== change2 || preview.before !== assemble(doc.base) || preview.after !== assemble(rules) || !exactRules(rules, preview.rules)) mismatch();
    return { ...doc, rules };
  }
  const { file } = doc, text = doc.text.replace(/\r\n?/g, "\n");
  const change = file.version === null ? "create" : file.text === text ? "unchanged" : "update";
  if (preview.change !== change || preview.before !== file.text || preview.after !== text || !matchesStoredFile(file, text, preview)) mismatch();
  return { ...doc, text };
}
function destructive(doc) {
  if (doc.kind === "rules") return !!assemble(doc.base) && !assemble(doc.rules);
  return doc.file.version !== null && doc.file.text.length > 0 && !doc.text.trim();
}
function payload(doc, sessionId = doc.sessionId) {
  if (doc.kind === "rules") return { revision: doc.revision, rules: doc.rules };
  if (!doc.file.workspaceId && doc.file.scope !== "global" && doc.sessionId !== sessionId) throw { code: "sessionChanged" };
  return { ...fileTarget(doc.file, sessionId), version: doc.file.version, text: doc.text };
}
function move(rules, index, by) {
  const next = rules.slice();
  if (index < 0 || index >= next.length || !next[index + by]) return rules;
  next.splice(index + by, 0, next.splice(index, 1)[0]);
  return next;
}
function ruleChanges(before, after) {
  const index = (rules) => new Map(rules.map((rule, i) => [rule.id, { ...rule, position: i + 1 }]));
  const old = index(before), next = index(after);
  const changes = [];
  for (const id of /* @__PURE__ */ new Set([...next.keys(), ...old.keys()])) {
    const from = old.get(id), to = next.get(id);
    if (from && to && ["position", "enabled", "name", "text"].every((key) => from[key] === to[key])) continue;
    changes.push({ id, from, to, type: !from ? "added" : !to ? "removed" : "modified" });
  }
  return changes;
}
function againstLatest(doc, latest) {
  if (doc.kind === "file") return { ...doc, file: latest, editing: true };
  return { ...doc, base: latest.rules, revision: latest.revision };
}
function summary(rules) {
  const active = assemble(rules);
  return { active, bytes: new TextEncoder().encode(active).length, count: rules.filter((r) => r.enabled).length };
}
var MAX_DIFF_LENGTH = 3e5;
var comparisonLines = (text) => text.match(/[^\r\n]*(?:\r\n?|\n)|[^\r\n]+$/g) ?? [];
function compare(before, after) {
  if (before === after) return [];
  if (before.length + after.length > MAX_DIFF_LENGTH) return null;
  const parts = diffArrays(comparisonLines(before), comparisonLines(after), { timeout: 80, maxEditLength: 512 });
  return parts?.map((part) => ({ kind: part.added ? "add" : part.removed ? "del" : "context", text: part.value.join("") })) ?? null;
}

// ui/components.jsx
var import_react5 = __toESM(require("react"), 1);

// ui/PagedText.jsx
var import_react = __toESM(require("react"), 1);

// ui/whitespace.js
var whitespaceLabels = {
  diffWhitespace: ["显示制表符 (⇥) 和行尾空格 (·)", "Show tabs (⇥) and trailing spaces (·)"],
  ruleWhitespace: ["显示换行和空白标记", "Show line endings and whitespace"],
  ruleMarksKey: [
    "换行：\\r、\\n、\\r\\n。⇥ 表示制表符，· 表示行尾空格。原文中的标记会加前缀 \\。",
    "Line endings: \\r, \\n, \\r\\n. ⇥ marks a tab and · a trailing space. Literal markers are prefixed with \\."
  ],
  diffExpand: ["展开 {count} 行未改动的内容", "Show unchanged lines ({count})"],
  diffCollapse: ["收起 {count} 行未改动的内容", "Hide unchanged lines ({count})"]
};
function whitespaceText(text, show, blankToEol = true) {
  if (!show) return text;
  return text.replace(/(?<![ \t])[ \t]+(?=[\r\n]|$)/g, (run, offset) => !blankToEol && offset + run.length === text.length ? run : run.replaceAll(" ", "·")).replaceAll("	", "⇥");
}
var lacksFinalNewline = (text) => !!text && !/[\r\n]$/.test(text);
var breaks = { "\r": "\\r\n", "\n": "\\n\n", "\r\n": "\\r\\n\n" };
function ruleMarks({ text, blankToEol }) {
  const escaped = text.replace(/[\\·⇥]/g, "\\$&").replace(/[^\S \t\r\n]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  return whitespaceText(escaped, true, blankToEol).replace(/\r\n?|\n/g, (end) => breaks[end]);
}
var displayName = (name, show) => show ? ruleMarks({ text: name }) : name;
function tooManyLines(text) {
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    if ((text[i] === "\r" || text[i] === "\n" && text[i - 1] !== "\r") && ++count > 3e4) return true;
  }
  return false;
}
function differenceBlocks(before, after, maxChange = Infinity) {
  if (before === after) return [];
  if (before.length + after.length > MAX_DIFF_LENGTH || tooManyLines(before) || tooManyLines(after)) return null;
  const parts = compare(before, after);
  if (!parts || parts.some((part) => part.kind !== "context" && part.text.length > maxChange)) return null;
  return parts.flatMap((part, index) => {
    if (part.kind !== "context") return [part];
    const lines2 = comparisonLines(part.text);
    const start = index === 0 ? 0 : 3;
    const end = lines2.length - (index === parts.length - 1 ? 0 : 3);
    if (end - start < 2) return [part];
    const blocks = [];
    if (start) blocks.push({ kind: "context", text: lines2.slice(0, start).join("") });
    blocks.push({ kind: "context", text: lines2.slice(start, end).join(""), folded: end - start });
    if (end < lines2.length) blocks.push({ kind: "context", text: lines2.slice(end).join("") });
    return blocks;
  });
}

// ui/paging.js
var PAGE_SIZE = 8192;
var segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("en", { granularity: "grapheme" }) : null;
function reviewKey(doc, latest) {
  const file = doc.file;
  return JSON.stringify(file ? ["file", doc.sessionId, file.scope, file.workspaceId, file.id, file.path, file.version, !!latest, latest?.version] : ["rules", doc.revision, doc.selected, latest?.revision]);
}
function textPages(text) {
  const pages = [];
  let start = 0;
  while (text.length - start > PAGE_SIZE) {
    let end = start + PAGE_SIZE;
    if (text[end - 1] === "\r" && text[end] === "\n" || /[\uD800-\uDBFF]/.test(text[end - 1]) && /[\uDC00-\uDFFF]/.test(text[end])) end--;
    const chunk = text.slice(start, end);
    const newline = Math.max(chunk.lastIndexOf("\n"), chunk.lastIndexOf("\r"));
    if (newline >= PAGE_SIZE / 2) end = start + newline + 1;
    else if (segmenter && (text.charCodeAt(end - 1) > 127 || text.charCodeAt(end) > 127)) {
      const boundary = segmenter.segment(text.slice(start, end + 2)).containing(end - start).index;
      if (boundary > 0) end = start + boundary;
      else {
        const component = chunk.lastIndexOf("‍") + 1;
        if (component >= PAGE_SIZE - 32) end = start + component;
      }
    }
    pages.push({ text: text.slice(start, end) });
    start = end;
  }
  pages.push({ text: text.slice(start) });
  let blankToEol = true;
  for (let i = pages.length - 1; i >= 0; i--) {
    const page = pages[i];
    page.blankToEol = blankToEol;
    const openLine = lacksFinalNewline(page.text);
    page.continued = i > 0 && lacksFinalNewline(pages[i - 1].text);
    page.continues = i < pages.length - 1 && openLine;
    page.noNewline = i === pages.length - 1 && openLine;
    const first = page.text.search(/[^ \t]/);
    if (first !== -1) blankToEol = /[\r\n]/.test(page.text[first]);
  }
  return pages;
}
function pageBlank(text) {
  if (!text || /[^ \t\r\n]/.test(text)) return null;
  let breaks2 = 0, spaces = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === " " || text[i] === "	") spaces++;
    else if (text[i] !== "\n" || text[i - 1] !== "\r") breaks2++;
  }
  return { breaks: breaks2, spaces };
}
function pageText(page, show) {
  return whitespaceText(page.text, show, page.blankToEol);
}

// ui/PagedText.jsx
function WhitespaceToggle({ show, setShow, t, rules = false, legend = true }) {
  return /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("button", { type: "button", className: "dpm-button dpm-whitespace", "aria-pressed": show, onClick: () => setShow(!show) }, show && "✓ ", t(rules ? "ruleWhitespace" : "diffWhitespace")), rules && show && legend && /* @__PURE__ */ import_react.default.createElement("small", { className: "dpm-page-hint" }, t("ruleMarksKey")));
}
function PageControls({ pages, current, setPage, label, t }) {
  const position = (index) => t("reusePage", { index: index + 1, total: pages.length });
  function step(by, key, arrow) {
    const next = current + by;
    const disabled = next < 0 || next >= pages.length;
    return /* @__PURE__ */ import_react.default.createElement(
      "button",
      {
        type: "button",
        className: "dpm-button",
        title: t(key),
        "aria-label": `${label} · ${t(key)}`,
        "aria-disabled": disabled,
        onClick: () => !disabled && setPage(next)
      },
      arrow
    );
  }
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-pager", role: "group", "aria-label": label }, /* @__PURE__ */ import_react.default.createElement("select", { "aria-label": `${label} · ${t("reuseJumpPage")}`, value: current, onChange: (e) => setPage(Number(e.target.value)) }, pages.map((_, i) => /* @__PURE__ */ import_react.default.createElement("option", { key: i, value: i }, position(i)))), step(-1, "reusePrevPage", "‹"), step(1, "reuseNextPage", "›"), /* @__PURE__ */ import_react.default.createElement("span", { "aria-live": "polite", "aria-atomic": "true" }, label, " · ", position(current)));
}
function PagedText({ text, label, show = false, markEnd = true, rule = false, t }) {
  const pages = (0, import_react.useMemo)(() => textPages(text), [text]);
  const [index, setPage] = (0, import_react.useState)(0);
  const view = (0, import_react.useRef)(null);
  (0, import_react.useLayoutEffect)(() => {
    setPage(0);
    view.current.scrollTop = 0;
  }, [text]);
  const current = Math.min(index, pages.length - 1);
  const page = pages[current];
  const display = (0, import_react.useMemo)(() => show && rule ? ruleMarks(page) : pageText(page, show), [page, show, rule]);
  const blank = (0, import_react.useMemo)(() => pageBlank(page.text), [page]);
  const hint = [
    page.continued && t("pageContinued"),
    blank && t("pageBlank", blank),
    page.continues && t("pageContinues")
  ].filter(Boolean).join(" · ");
  return /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, pages.length > 1 && /* @__PURE__ */ import_react.default.createElement(PageControls, { ...{ pages, current, setPage, label, t } }), hint && /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-page-hint" }, hint), /* @__PURE__ */ import_react.default.createElement("pre", { key: current, ref: view, className: "dpm-page-text", tabIndex: 0, "aria-label": hint ? `${label} · ${hint}` : label }, display, markEnd && page.noNewline && /* @__PURE__ */ import_react.default.createElement("em", { className: "dpm-diff-end" }, " ↵ ", t("newline"))));
}

// ui/insights.js
var insightLabels = {
  insightBytes: ["UTF-8 字节", "UTF-8 bytes"],
  insightSingle: ["本条正文", "This rule"],
  insightAll: ["全部正文", "All rule text"],
  insightActive: ["启用正文", "Enabled text"],
  insightActiveHint: ["各条去除首尾空白后，以空行分隔。", "Enabled text is trimmed per rule and joined with a blank line."],
  insightOver: ["超出 {count} 字节", "{count} bytes over the limit"],
  insightTexts: ["已启用的正文重复：{count} 组", "Duplicate enabled text: {count} groups"],
  insightNames: ["规则重名：{count} 组", "Duplicate rule names: {count} groups"],
  insightGo: ["编辑第 {position} 条规则：{name}", "Edit rule {position}: {name}"],
  insightBom: ["UTF-8（有 BOM）", "UTF-8 with BOM"],
  insightPlain: ["UTF-8（无 BOM）", "UTF-8 without BOM"],
  insightMixed: ["混合换行", "Mixed line endings"],
  insightNoBreaks: ["无换行符", "No line breaks"],
  insightFinal: ["末尾有换行", "Final newline"],
  insightSize: ["保存后字节数", "Bytes on save"],
  insightUnknown: ["缺少原文件格式，请重新读取以确认保存大小。", "Reload the file to check its format and size on save."],
  insightInputLong: ["原始输入过长，请缩短至 1 MiB 以内。", "The original input is too long. Reduce it to at most 1 MiB."],
  insightFileOver: [
    "超过 1 MiB 上限 {over} 字节。正文 {body} 字节，BOM 另占 {bom} 字节，恢复换行另占 {extra} 字节。",
    "Over the 1 MiB limit by {over} bytes. Text: {body} bytes, BOM: {bom} extra, restored line endings: {extra} extra."
  ]
};
var encoder2 = new TextEncoder();
var bytes = (text) => encoder2.encode(text).length;
function duplicates(rules, keyFor) {
  const groups = /* @__PURE__ */ new Map();
  rules.forEach((rule, i) => {
    const key = keyFor(rule);
    if (!key) return;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ id: rule.id, position: i + 1, name: rule.name.trim() });
  });
  return [...groups.values()].filter((group) => group.length > 1);
}
function ruleInsights(rules, selected) {
  let single = null, total = 0;
  for (const rule of rules) {
    const size = bytes(rule.text);
    if (rule.id === selected) single = size;
    total += size;
  }
  return {
    single,
    total,
    active: bytes(assemble(rules)),
    texts: duplicates(rules, (rule) => rule.enabled && rule.text.trim()),
    names: duplicates(rules, (rule) => rule.name.trim())
  };
}
function fileInsights(format, text) {
  if (!format) return { problem: "insightUnknown" };
  if (text.includes("\0") || !text.isWellFormed()) return { problem: "INVALID_TEXT" };
  const after = text.replace(/\r\n?/g, "\n");
  const { extra, ...layout2 } = storedLayout(format, after);
  const body = bytes(after), bom = layout2.bom ? 3 : 0;
  const size = body + bom + extra;
  const info = { ...layout2, size };
  if (size > MAX_FILE_BYTES) {
    return { ...info, problem: "insightFileOver", details: { over: size - MAX_FILE_BYTES, body, bom, extra } };
  }
  return text.length > MAX_FILE_BYTES ? { ...info, problem: "insightInputLong" } : info;
}

// ui/review.js
function reviewStamp({ doc, listing, sessionId, latest }, shelf) {
  if (!doc || !listing || sessionId === void 0 || shelf.get(doc) !== doc || targetIssue(doc, listing, sessionId)) return null;
  const { entry, group } = doc.file ? targetEntry(doc.file, listing) : {};
  return {
    doc,
    sessionId,
    latest,
    merge: shelf.paused(doc)?.state,
    entry,
    context: doc.file ? listing.projectIssue : listing.revision,
    directory: group?.path,
    scope: group?.scopeKey,
    generation: group?.scopeGeneration,
    retry: group?.retryOrder,
    invalidated: group?.invalidated
  };
}
function currentReview(stamp, view, shelf) {
  if (!stamp || !view) return false;
  const now = reviewStamp(view, shelf);
  return !!now && Object.keys(now).every((key) => stamp[key] === now[key]);
}
function acceptPreview(stamp, view, shelf, preview) {
  if (!currentReview(stamp, view, shelf) || stamp.latest || stamp.merge) throw { code: "reviewExpired" };
  const doc = reviewed(stamp.doc, preview);
  if (!shelf.track(doc)) throw { code: "DRAFT_LIMIT" };
  const canSave = changed(doc) && !(doc.file && view.listing.projectIssue === "remote");
  return { doc, checked: canSave ? { ...stamp, doc } : null };
}
function entryConflict(doc, listing) {
  if (!doc?.file) return false;
  const { entry } = targetEntry(doc.file, listing);
  return entry?.status === (doc.file.version === null ? "exists" : "missing");
}
function checkedAction(stamp, view, shelf) {
  if (!stamp || stamp !== view?.checked || view.busy || view.conflict || view.latest || !currentReview(stamp, view, shelf)) return null;
  const { doc, listing, mode } = view;
  return saveAction(doc, stamp.doc, mode, doc.file && (listing.projectIssue === "remote" || entryConflict(doc, listing)));
}
function saveAction(doc, checked, mode, blocked) {
  if (!doc || checked !== doc || mode !== "diff" || blocked) return null;
  return doc.kind === "rules" ? "apply" : doc.file.version === null ? "createFile" : "save";
}
function reviewProblem(doc) {
  if (doc.kind === "rules") {
    const issue = ruleViolation(doc.rules);
    return issue && { ...issue, id: doc.rules[issue.index].id };
  }
  const { problem } = fileInsights(doc.file.format, doc.text);
  if (!problem || problem === "insightUnknown") return null;
  return { code: problem === "INVALID_TEXT" ? problem : "TOO_LARGE", field: "text" };
}
function problemDraft(doc, problem) {
  if (doc?.kind !== "rules" || !problem) return null;
  const current = reviewProblem(doc);
  if (!current || ["code", "index", "field", "id"].some((key) => current[key] !== problem[key])) return null;
  if (doc.rules.some((rule, index) => index !== current.index && rule.id === current.id)) return null;
  return { ...doc, selected: current.id };
}
var RULE_PAGE_SIZE = 4;
var rulePages = (rows) => pagesOf(rows, RULE_PAGE_SIZE);
var orderPages = (ids) => pagesOf(ids, 16);
function pagesOf(rows, size) {
  const pages = [];
  for (let i = 0; i < rows.length; i += size) {
    const items = rows.slice(i, i + size);
    pages.push({ items, from: i + 1, to: i + items.length, total: rows.length });
  }
  return pages;
}
function ruleReview(before, after) {
  const changes = ruleChanges(before, after);
  const counts = { added: 0, modified: 0, shifted: 0, removed: 0 };
  for (const change of changes) {
    const { from, to } = change;
    if (from && to && from.enabled === to.enabled && from.name === to.name && from.text === to.text) change.type = "shifted";
    counts[change.type]++;
  }
  const firstRemoval = changes.findIndex((change) => change.type === "removed");
  return { pages: rulePages(changes), counts, firstRemoval };
}
function reviewShortcut(event, blocked, review) {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
  event.preventDefault();
  event.stopPropagation();
  if (blocked || event.repeat || event.altKey || event.shiftKey || event.isComposing || event.nativeEvent?.isComposing) return;
  review();
}
var listTargets = (kind) => [
  kind === "rules" ? ".dpm-rule-item .dpm-row[aria-pressed=true]" : ".dpm-file-row[aria-pressed=true]",
  ".dpm-draft-row[aria-pressed=true]",
  ...kind === "rules" ? [".dpm-rules input[type=search]", ".dpm-add"] : [".dpm-project-toggle[data-selected=true]", ".dpm-projects input[type=search]"]
];
function focusFirst(root, targets, block = "nearest") {
  if (!root?.isConnected) return;
  for (const target of targets) {
    const item = typeof target === "string" ? root.querySelector(target) : target;
    if (!item || !root.contains(item) || item.matches(":disabled") || !item.getClientRects().length) continue;
    item.focus({ preventScroll: true });
    if (!item.matches(":focus")) continue;
    item.scrollIntoView({ block, inline: "nearest" });
    return;
  }
}
function openDialog(node, trigger) {
  const root = node.closest(".dpm-root"), page = node.ownerDocument;
  const previous = trigger ?? page.activeElement;
  node.showModal();
  return () => {
    node.close();
    queueMicrotask(() => {
      if (!root?.isConnected || page.querySelector("dialog[open]")) return;
      if (page.activeElement !== page.body && page.activeElement !== previous) return;
      focusFirst(root, [previous, ".dpm-editor [aria-pressed=true]", ".dpm-row[aria-pressed=true]", ".dpm-head button:not(.back)"]);
    });
  };
}

// ui/TextDifference.jsx
var import_react2 = __toESM(require("react"), 1);

// ui/whitespace.css
var whitespace_default = ".dpm-diff-tools { font-size: 13px; }\n.dpm-root .dpm-diff-tools .dpm-button[aria-pressed=true] {\n  color: var(--brand); border-color: var(--brand); background: var(--accent);\n}\n.dpm-root .dpm-diff-fold {\n  display: block; width: 100%; padding: 5px 10px; text-align: start; white-space: normal;\n  color: var(--brand); background: var(--accent); font: 13px/1.6 var(--mono); user-select: none;\n}\n.dpm-root .dpm-diff-fold:hover { text-decoration: underline; }\n.dpm-root .dpm-diff-end { color: var(--muted); font-size: 11px; user-select: none; }\n.dpm-root .dpm-diff-tools ~ pre:focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; }\n@media (pointer: coarse) {\n  .dpm-root .dpm-diff-fold { min-height: 42px; }\n}\n";

// ui/TextDifference.jsx
function Text({ text, show, rule, t, changed: changed2 = true }) {
  const value = (0, import_react2.useMemo)(() => rule && show ? ruleMarks({ text }) : whitespaceText(text, show), [text, show, rule]);
  return /* @__PURE__ */ import_react2.default.createElement(import_react2.default.Fragment, null, value, changed2 && lacksFinalNewline(text) && /* @__PURE__ */ import_react2.default.createElement("em", { className: "dpm-diff-end" }, " ↵ ", t("newline")));
}
function DiffMark({ kind, t }) {
  if (kind === "context") return /* @__PURE__ */ import_react2.default.createElement("b", { "aria-hidden": "true" }, " ");
  return /* @__PURE__ */ import_react2.default.createElement("b", { role: "img", "aria-label": t(kind === "add" ? "diffAdded" : "diffRemoved") }, kind === "add" ? "+" : "−");
}
function TextDifference({ before, after, conflict, suggestion, label, marks, t }) {
  const rule = !!marks;
  const blocks = (0, import_react2.useMemo)(() => differenceBlocks(before, after, rule ? PAGE_SIZE : Infinity), [before, after, rule]);
  const [local, setLocal] = (0, import_react2.useState)(false);
  const { show, setShow } = marks ?? { show: local, setShow: setLocal };
  const [state, setState] = (0, import_react2.useState)({});
  if (blocks && !blocks.length) return /* @__PURE__ */ import_react2.default.createElement("div", { className: "dpm-empty" }, t("noChanges"));
  const base = t(conflict ? "latest" : "before");
  const result = t(suggestion ? "agentSuggestion" : "after");
  const describe = (side) => label ? `${label} · ${side}` : side;
  const folds = blocks?.filter((block) => block.folded) ?? [];
  const open = state.blocks === blocks ? state.open : /* @__PURE__ */ new Set();
  const allOpen = open.size === folds.length;
  function toggle(block) {
    const next = new Set(open);
    if (!next.delete(block)) next.add(block);
    setState({ blocks, open: next });
  }
  return /* @__PURE__ */ import_react2.default.createElement("div", { className: blocks ? "dpm-form" : "dpm-comparison" }, /* @__PURE__ */ import_react2.default.createElement("style", null, whitespace_default), /* @__PURE__ */ import_react2.default.createElement("div", { className: "dpm-line dpm-diff-tools" }, blocks ? /* @__PURE__ */ import_react2.default.createElement(import_react2.default.Fragment, null, /* @__PURE__ */ import_react2.default.createElement("span", { className: "dpm-red" }, "− ", base), /* @__PURE__ */ import_react2.default.createElement("span", { className: "dpm-green" }, "＋ ", result)) : /* @__PURE__ */ import_react2.default.createElement("p", null, t("fullComparison")), /* @__PURE__ */ import_react2.default.createElement("span", { className: "dpm-flex" }), folds.length > 0 && /* @__PURE__ */ import_react2.default.createElement(
    "button",
    {
      type: "button",
      className: "dpm-button",
      onClick: () => setState({ blocks, open: new Set(allOpen ? [] : folds) })
    },
    t(allOpen ? "collapseAll" : "expandAll")
  ), /* @__PURE__ */ import_react2.default.createElement(WhitespaceToggle, { rules: rule, ...{ show, setShow, t } })), !blocks ? /* @__PURE__ */ import_react2.default.createElement(import_react2.default.Fragment, null, (!label || before) && /* @__PURE__ */ import_react2.default.createElement(import_react2.default.Fragment, null, /* @__PURE__ */ import_react2.default.createElement("h3", null, base), /* @__PURE__ */ import_react2.default.createElement(PagedText, { text: before, label: describe(base), ...{ show, rule, t } })), (!label || after) && /* @__PURE__ */ import_react2.default.createElement(import_react2.default.Fragment, null, /* @__PURE__ */ import_react2.default.createElement("h3", null, result), /* @__PURE__ */ import_react2.default.createElement(PagedText, { text: after, label: describe(result), ...{ show, rule, t } }))) : /* @__PURE__ */ import_react2.default.createElement("pre", { tabIndex: 0, "aria-label": describe(t("diff")), className: "dpm-pre dpm-diff" }, blocks.map((block, i) => {
    const { kind, text, folded } = block;
    const expanded = open.has(block);
    return /* @__PURE__ */ import_react2.default.createElement(import_react2.default.Fragment, { key: i }, folded && /* @__PURE__ */ import_react2.default.createElement("button", { type: "button", className: "dpm-diff-fold", "aria-expanded": expanded, onClick: () => toggle(block) }, /* @__PURE__ */ import_react2.default.createElement("span", { "aria-hidden": "true" }, expanded ? "▾ " : "▸ "), t(expanded ? "diffCollapse" : "diffExpand", { count: folded })), (!folded || expanded) && /* @__PURE__ */ import_react2.default.createElement("span", { className: kind }, /* @__PURE__ */ import_react2.default.createElement(DiffMark, { kind, t }), /* @__PURE__ */ import_react2.default.createElement("span", null, /* @__PURE__ */ import_react2.default.createElement(Text, { changed: kind !== "context", ...{ text, show, rule, t } }))));
  })));
}

// ui/navigation.js
function projectBatches(index, cwd, active, currentWorkspaceId) {
  const current = currentProject(index, cwd, currentWorkspaceId)?.workspaceId;
  const priority = (id) => id === active || id === current ? 0 : 1;
  const ordered = [...new Set(index.map((item) => item.workspaceId))].sort((a, b) => priority(a) - priority(b));
  const batches = [];
  for (let i = 0; i < ordered.length; ) {
    const batch2 = ordered.slice(i, i + (i ? 16 : 4));
    batches.push(batch2);
    i += batch2.length;
  }
  return batches;
}
async function fetchBatch(call, workspaceIds) {
  try {
    return (await call("projectBatch", { workspaceIds })).workspaces;
  } catch {
    return workspaceIds.map((workspaceId) => ({ workspaceId, projectIssue: "unavailable", files: [] }));
  }
}
function visibleGroups(groups, query, status, sort, drafts) {
  const visible2 = filterProjects(groups, query, false).flatMap((group) => {
    if (status === "all") return [group];
    const files = group.files.filter((file) => status === "dirty" ? drafts.has(pathKey(file.path)) : file.status === status);
    const retry = status === "unavailable" && (group.projectIssue || group.retry);
    return files.length || retry ? [{ ...group, files }] : [];
  });
  return visible2.sort((a, b) => Number(b.current) - Number(a.current) || (sort === "count" ? b.count - a.count : 0) || (a.title || a.path).localeCompare(b.title || b.path) || a.path.localeCompare(b.path));
}
function sharedBy(listing, file) {
  if (file?.scope !== "project") return [];
  const key = pathKey(file.path);
  return projectGroups(listing).filter((group) => group.files.some((f) => pathKey(f.path) === key));
}

// ui/ProjectSearch.jsx
var import_react3 = __toESM(require("react"), 1);

// ui/snapshots.js
var ruleSnapshot = ({ revision, rules }) => ({ revision, rules });
var sameVersion = (a, b) => a.version === b.version && a.text === b.text && a.status === b.status && a.size === b.size && ["bom", "eol", "mixed", "finalNewline"].every((key) => a.format?.[key] === b.format?.[key]);
function validVersion(version) {
  return nonempty(version) && version.length <= 4096;
}
function validFileSnapshot(file) {
  if (!file || !validEntries([file], file.workspaceId)) return false;
  if (file.status === "missing") {
    return file.version === null && file.text === "" && file.format?.bom === false && file.format.eol === null && file.format.finalNewline === false && file.format.mixed === void 0;
  }
  return file.status === "exists" && validVersion(file.version) && matchesStoredFile(file, file.text, file);
}
function validSuggestion(info) {
  if (info === null) return true;
  if (!nonempty(info?.token)) return false;
  return info.kind === "rules" ? info.fileId === null : info.kind === "file" && nonempty(info.fileId);
}
function checkedListing(value, previous) {
  if (!validRuleSnapshot(value) || previous && (value.revision < previous.revision || value.revision === previous.revision && !exactRules(value.rules, previous.rules))) throw { code: "SNAPSHOT_INVALID" };
  const { files, cwd, projectRoot, currentWorkspaceId, projectIssue, suggestion } = value;
  if (!validEntries(files) || !files.some((file) => file.scope === "global") || !validSuggestion(suggestion) || currentWorkspaceId != null && !validWorkspaceId(currentWorkspaceId) || (projectIssue === null ? !nonempty(cwd) || !nonempty(projectRoot) || !files.some((file) => file.scope === "project") : !["remote", "unavailable", "no-session"].includes(projectIssue) || cwd !== null || projectRoot !== null || currentWorkspaceId != null || files.some((file) => file.scope === "project"))) throw { code: "SNAPSHOT_INVALID" };
  return { ...ruleSnapshot(value), files, cwd, projectRoot, currentWorkspaceId, projectIssue, suggestion };
}

// ui/search-pages.js
var between = (n, min, limit) => Number.isSafeInteger(n) && n >= min && n <= limit;
var selector = (row) => nonempty(row?.id) && nonempty(row.path);
var initial = { projects: 0, files: 0, bytes: 0, hits: 0, skipped: 0, duplicates: 0 };
var encoder3 = new TextEncoder();
function highlight(hit, pattern, query) {
  const { line, column, snippet } = hit;
  if (!between(line, 1, MAX_FILE_BYTES) || !between(column, 1, MAX_FILE_BYTES) || !nonempty(snippet) || snippet.length > query.length + 2 * (SEARCH_LIMITS.margin + 2) || /[\r\n]/.test(snippet) || !snippet.isWellFormed()) return null;
  const before = column - 1;
  const clipped = before > SEARCH_LIMITS.margin && snippet.startsWith("…");
  if (!clipped && before > SEARCH_LIMITS.margin && (before !== SEARCH_LIMITS.margin + 1 || snippet.codePointAt(0) <= 65535)) return null;
  pattern.lastIndex = clipped ? 1 : 0;
  const match = pattern.exec(snippet);
  if (!match) return null;
  const expected = Math.min(before, SEARCH_LIMITS.margin + 1);
  if (match.index !== expected && !(clipped && before > expected && match.index === expected + 1 && snippet.codePointAt(1) > 65535)) return null;
  const end = pattern.lastIndex;
  const trailing = snippet.length - end;
  const cut = trailing > SEARCH_LIMITS.margin && snippet.endsWith("…");
  const right = trailing - Number(cut);
  if (right > SEARCH_LIMITS.margin && (right !== SEARCH_LIMITS.margin + 1 || snippet.codePointAt(end + SEARCH_LIMITS.margin - 1) <= 65535)) return null;
  const visible2 = snippet.slice(Number(clipped), snippet.length - Number(cut));
  const bytes2 = before - (match.index - Number(clipped)) + encoder3.encode(visible2).length + Number(cut);
  return { range: { start: match.index, end }, bytes: bytes2 };
}
function consistent(page, previous, total) {
  const { stats: s, hits, skipped, done, limit, limited } = page ?? {};
  if (!s || !Array.isArray(hits) || !Array.isArray(skipped) || typeof done !== "boolean" || limited !== (limit !== null) || limited && !done || s.totalProjects !== total || !between(s.projects, Math.max(1, previous.projects), Math.min(total, previous.projects + SEARCH_LIMITS.batch)) || !between(s.files, previous.files, Math.min(SEARCH_LIMITS.files, previous.files + SEARCH_LIMITS.batch)) || !between(s.bytes, previous.bytes, Math.min(SEARCH_LIMITS.bytes, previous.bytes + (s.files - previous.files) * MAX_FILE_BYTES)) || !between(s.duplicates, previous.duplicates, Number.MAX_SAFE_INTEGER) || s.hits !== previous.hits + hits.length || s.hits > Math.min(s.bytes, SEARCH_LIMITS.hits) || s.skipped !== previous.skipped + skipped.length || s.skipped > s.projects + s.files) return false;
  const count = s.files - previous.files;
  if (s.projects === previous.projects) {
    if (!previous.canDrain || s.duplicates !== previous.duplicates || !count && limit !== "bytes") return false;
  } else if (s.projects !== Math.min(total, previous.projects + SEARCH_LIMITS.batch)) return false;
  if (!done && s.projects === total && count < SEARCH_LIMITS.batch) return false;
  if (s.hits === SEARCH_LIMITS.hits) return limit === "hits";
  if (limit === "bytes") return s.bytes === SEARCH_LIMITS.bytes || s.bytes > SEARCH_LIMITS.bytes - MAX_FILE_BYTES && count < SEARCH_LIMITS.batch && s.files < SEARCH_LIMITS.files;
  if (s.bytes === SEARCH_LIMITS.bytes) return false;
  if (s.files === SEARCH_LIMITS.files) return limit === "files";
  return limit === null && (!done || s.projects === total);
}
function searchPages({ workspaceIds, query, caseSensitive }) {
  const order = new Map([...new Set(workspaceIds)].map((id, i) => [id, i]));
  const pattern = findPattern(query, caseSensitive);
  const paths2 = /* @__PURE__ */ new Set(), ids = /* @__PURE__ */ new Set(), failed2 = /* @__PURE__ */ new Set();
  let previous = initial, hits = [], skipped = [], firstProject = 0, closed = false;
  function firstFile(row) {
    const key = pathKey(row.path);
    if (paths2.has(key) || ids.has(row.id)) return false;
    paths2.add(key);
    ids.add(row.id);
    return true;
  }
  return (page) => {
    if (closed) return null;
    closed = true;
    if (!consistent(page, previous, order.size)) return null;
    const { stats, done, limit } = page;
    if (stats.projects > previous.projects) firstProject = previous.projects;
    const inScope = (row) => between(order.get(row?.workspaceId), firstProject, stats.projects - 1) && !failed2.has(row.workspaceId);
    let lastProject = firstProject;
    const projectSkips = /* @__PURE__ */ new Set();
    const startCount = paths2.size;
    const next = [];
    for (const row of page.skipped) {
      if (!inScope(row) || !SEARCH_SKIP_REASONS.includes(row.reason)) return null;
      const { workspaceId, reason, id, path } = row;
      if (id === void 0 && path === void 0) {
        if (order.get(workspaceId) < previous.projects || projectSkips.has(workspaceId) || paths2.size !== startCount) return null;
        projectSkips.add(workspaceId);
        if (reason !== "INVALID_FILE") failed2.add(workspaceId);
        next.push({ workspaceId, reason });
      } else {
        if (!selector(row) || !firstFile(row)) return null;
        lastProject = Math.max(lastProject, order.get(workspaceId));
        next.push({ workspaceId, reason, id, path });
      }
    }
    const lines2 = [];
    let last, fileBytes = 0, pageBytes = 0;
    for (const row of page.hits) {
      if (!inScope(row) || !selector(row) || !validVersion(row.version) || !nonempty(row.name) || row.workspaceTitle != null && typeof row.workspaceTitle !== "string") return null;
      const { workspaceId, workspaceTitle, id, path, name, version, line, column, snippet } = row;
      const project = order.get(workspaceId);
      lastProject = Math.max(lastProject, project);
      if (last?.id === id) {
        if (last.path !== path || last.workspaceId !== workspaceId || last.version !== version || last.workspaceTitle !== workspaceTitle || last.name !== name || last.line >= line) return null;
      } else {
        if (!firstFile(row) || last && project < order.get(last.workspaceId)) return null;
        fileBytes = 0;
      }
      const match = highlight(row, pattern, query);
      if (!match) return null;
      const { range, bytes: bytes3 } = match;
      const required = bytes3 + line - (last?.id === id ? last.line : 1);
      fileBytes += required;
      pageBytes += required;
      if (fileBytes > MAX_FILE_BYTES || pageBytes > stats.bytes - previous.bytes) return null;
      lines2.push({ workspaceId, workspaceTitle, id, path, name, version, line, column, snippet, range });
      last = row;
    }
    const count = stats.files - previous.files;
    if (paths2.size - startCount > count) return null;
    const { projects, totalProjects, files, bytes: bytes2, hits: matched, skipped: omitted, duplicates: duplicates2 } = stats;
    const snapshot = { projects, totalProjects, files, bytes: bytes2, hits: matched, skipped: omitted, duplicates: duplicates2 };
    firstProject = lastProject;
    previous = { ...snapshot, canDrain: count === SEARCH_LIMITS.batch };
    closed = done;
    if (lines2.length) hits = hits.concat(lines2);
    if (next.length) skipped = skipped.concat(next);
    return { running: !done, stats: snapshot, limit, hits, skipped };
  };
}

// ui/find.js
var findLabels = {
  findTitle: ["搜索项目正文", "Search project contents"],
  findChoose: ["勾选要搜索的项目", "Select projects to search"],
  findChosen: ["已选 {count} 个项目", "Projects selected: {count}"],
  findClear: ["清空勾选", "Deselect all"],
  findFilter: ["筛选项目名称或路径", "Filter by project name or path"],
  findNoProjects: ["没有可搜索的已登记项目。", "No registered projects to search."],
  findNoOptions: ["没有匹配的项目。", "No matching projects."],
  findMore: ["显示更多项目（剩余 {count}）", "Show more projects ({count} left)"],
  findMax: ["一次最多勾选 2048 个项目。", "Select up to 2,048 projects per search."],
  findScopeChanged: ["已选项目已移除或移动。请点击面板内的「刷新」，核对目录后重新勾选。", "A selected project moved or was removed. Use Refresh in this panel, check the paths and select again."],
  findScopeUnavailable: ["暂时无法核对部分项目的目录，已保留这些项目的勾选。请重试、刷新或取消勾选不可用的项目。", "Some folders could not be verified. Those projects remain selected. Retry, refresh or deselect unavailable projects."],
  findQuery: ["搜索已保存的指令文件", "Search saved instruction files"],
  findInvalid: ["请输入非空的单行文本，最多 256 个字符。", "Enter nonblank, single-line text (up to 256 characters)."],
  findCase: ["区分大小写", "Match case"],
  findStart: ["搜索", "Search"],
  findHint: ["只查已保存的正文，不含草稿。每行列首处匹配，最多 128 个文件、16 MiB、200 行。", "Saved text only, not drafts. First match per line. Limits: 128 files, 16 MiB, 200 lines."],
  findNeedProjects: ["请先在上方勾选要搜索的项目。", "Select at least one project above to search."],
  findSearching: ["正在搜索…", "Searching…"],
  findStopped: ["已停止搜索。", "Search stopped."],
  findExpired: ["搜索已中断或过期，请重新搜索。", "Search interrupted or expired. Search again."],
  findIncomplete: ["搜索结果不完整或前后不一致，已清除本次结果。请重新搜索。", "Search results were incomplete or inconsistent. Results cleared. Search again."],
  findFailed: ["搜索失败，请检查连接和项目范围后重试。", "Search failed. Check the connection and selected projects, then retry."],
  findStats: ["项目 {projects}/{total} · 已检查 {files} 个文件 · 命中 {hits} 行", "Projects {projects}/{total} · Files checked: {files} · Matching lines: {hits}"],
  findHitStats: ["项目 {projects}/{total} · 命中 {hits} 行", "Projects {projects}/{total} · Matching lines: {hits}"],
  findNone: ["在已检查的文件中没有匹配。", "No matches in the files checked."],
  findPartial: ["部分内容未检查，结果可能不完整。", "Some content was not checked. Results may be incomplete."],
  findNoFiles: ["所选项目中没有已保存的指令文件。", "No saved instruction files in the selected projects."],
  findNoChecks: ["未能检查任何文件，请查看跳过原因。", "No files could be checked. See the skipped items for details."],
  findDuplicates: ["已忽略 {count} 个重复文件。", "Duplicate files ignored: {count}."],
  findSkipped: ["跳过 {count} 项，查看原因", "Skipped: {count} — show reasons"],
  findChanged: ["文件在搜索时发生变化。", "File changed during search."],
  findFiles: ["已达 128 个候选文件上限（含跳过的文件），结果可能不完整。", "128 candidate files reached, including skipped files. Results may be incomplete."],
  findBytes: ["受 16 MiB 读取上限限制，结果可能不完整。", "Search stopped at the 16 MiB read budget. Results may be incomplete."],
  findHits: ["仅显示前 200 行命中，请缩小范围。", "Showing the first 200 matching lines. Narrow the search."],
  findPosition: ["第 {line} 行，第 {column} 列", "Line {line}, column {column}"]
};
function validFindQuery(query) {
  return typeof query === "string" && query.length <= SEARCH_LIMITS.query && !!query.trim() && !/[\r\n\0\uD800-\uDFFF]/u.test(query);
}
function searchSummary({ stats, skipped, running, limit }) {
  if (!stats) return {};
  if (limit === "hits") return { label: "findHitStats" };
  const files = stats.files - skipped.filter((row) => row.id !== void 0).length;
  const empty = running || stats.hits ? null : files ? "findNone" : skipped.length ? "findNoChecks" : "findNoFiles";
  return { label: "findStats", files, empty, partial: !running && files > 0 && skipped.length > 0 };
}
function locateHit(hit, text, query, caseSensitive = false, trustCoordinates = true) {
  if (!validFindQuery(query) || typeof text !== "string" || !Number.isSafeInteger(hit?.line) || hit.line < 1 || !Number.isSafeInteger(hit.column) || hit.column < 1) return null;
  const pattern = findPattern(query, caseSensitive);
  if (trustCoordinates) {
    let rowStart = 0;
    for (let line = 1; line < hit.line; line++) {
      rowStart = text.indexOf("\n", rowStart) + 1;
      if (!rowStart) break;
    }
    if (rowStart || hit.line === 1) {
      const start2 = rowStart + hit.column - 1;
      const newline = text.indexOf("\n", rowStart);
      if (start2 < (newline === -1 ? text.length : newline)) {
        pattern.lastIndex = start2;
        const match = pattern.exec(text);
        if (match?.index === start2) return { start: start2, end: start2 + match[0].length };
      }
    }
  }
  pattern.lastIndex = 0;
  const only = pattern.exec(text);
  if (!only) return null;
  const start = only.index;
  pattern.lastIndex = start + (text.codePointAt(start) > 65535 ? 2 : 1);
  return pattern.exec(text) ? null : { start, end: start + only[0].length };
}
function findProjects(listing) {
  const projects = /* @__PURE__ */ new Map();
  if (!listing?.registryError) for (const item of listing?.workspaces ?? []) {
    const id = item.workspaceId;
    if (typeof id === "string" && id && id.length <= 512 && !item.scopeChanged && !projects.has(id)) projects.set(id, item);
  }
  return projects;
}
var scopeUnavailable = (item) => !item.path || !!item.scopeUnavailable;
function selectedProjects(projects, checked, retainUnavailable = false) {
  return [...checked].filter(([id, path]) => {
    const item = projects.get(id);
    return item && (!item.path || item.path === path) && (retainUnavailable || !scopeUnavailable(item));
  }).map(([id]) => id);
}
function searchScope(listing, projects, checked) {
  if (listing.indexPending) return { workspaceIds: [], status: "loading" };
  if (listing.registryError) return { workspaceIds: [], status: "registryError" };
  const workspaceIds = selectedProjects(projects, checked, true);
  if (workspaceIds.length !== checked.size) return { workspaceIds, status: "findScopeChanged" };
  if (workspaceIds.some((id) => scopeUnavailable(projects.get(id)))) return { workspaceIds: [], status: "findScopeUnavailable" };
  return { workspaceIds, status: null };
}
function scopeResult(previous, status) {
  return status === "findScopeChanged" || status === "findScopeUnavailable" && previous.error === "findScopeChanged" ? { error: "findScopeChanged" } : {};
}
function groupHits(hits) {
  const groups = /* @__PURE__ */ new Map(), files = /* @__PURE__ */ new Map();
  for (const hit of hits) {
    const key = /^[a-z]:[\\/]|^\\\\/i.test(hit.path) ? hit.path.replaceAll("\\", "/").toLowerCase() : hit.path;
    if (!files.has(key)) {
      const file = { path: hit.path, lines: /* @__PURE__ */ new Map() };
      files.set(key, file);
      if (!groups.has(hit.workspaceId)) groups.set(hit.workspaceId, []);
      groups.get(hit.workspaceId).push(file);
    }
    const { lines: lines2 } = files.get(key);
    if (!lines2.has(hit.line)) lines2.set(hit.line, hit);
  }
  return groups;
}
function createFindRunner() {
  let active = null;
  async function release(job) {
    try {
      await job.call("searchCancel", { token: job.token });
    } catch {
    }
  }
  function cancel() {
    const job = active;
    active = null;
    if (job?.token) void release(job);
  }
  async function run(call, input, publish) {
    cancel();
    const job = active = { call };
    publish({ running: true });
    try {
      const { token } = await call("searchStart", input);
      if (!token || typeof token !== "string") throw new Error("Invalid search token");
      job.token = token;
      if (active !== job) return release(job);
      const collect = searchPages(input);
      while (active === job) {
        const page = await call("searchNext", { token });
        if (active !== job) return;
        const result = collect(page);
        if (!result) {
          cancel();
          publish({ error: "findIncomplete" });
          return;
        }
        if (!result.running) active = null;
        publish(result);
      }
    } catch (error) {
      if (active !== job) return;
      cancel();
      if (error?.code === "INVALID_FILE" || error?.code === "SEARCH_UNAVAILABLE") {
        const moved = error.code === "INVALID_FILE";
        const result = { error: moved ? "findScopeChanged" : "findScopeUnavailable" };
        for (const key of moved ? ["changedWorkspaceIds", "unavailableWorkspaceIds"] : ["unavailableWorkspaceIds"]) {
          if (!Array.isArray(error.details?.[key])) continue;
          const ids = new Set(error.details[key]);
          const affected = input.workspaceIds.filter((id) => ids.has(id));
          if (affected.length) result[key] = affected;
        }
        publish(result);
      } else {
        publish({ error: error?.code === "CANCELLED" ? "findExpired" : error?.code === "ACCESS_DENIED" ? "ACCESS_DENIED" : "findFailed" });
      }
    }
  }
  return { run, cancel };
}

// ui/find.css
var find_default = ".dpm-find { font-size: 13px; overflow-wrap: anywhere; }\n.dpm-find summary { padding: 6px 9px; cursor: pointer; border-radius: 8px; font-weight: 550; }\n.dpm-find summary:focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; }\n.dpm-find summary::marker { color: var(--muted); }\n.dpm-find-scope { margin-bottom: 6px; }\n.dpm-find-scope > summary { color: var(--brand); font-weight: 500; }\n.dpm-root .dpm-find .dpm-search input[type=search] { padding-inline-start: 9px; }\n.dpm-find-options, .dpm-find-skipped, .dpm-find-results { overflow-y: auto; max-height: 172px; }\n.dpm-find-options { margin: 5px 0; }\n.dpm-find-options label {\n  display: grid; grid-template-columns: auto minmax(0,1fr) auto; align-items: center;\n  gap: 1px 7px; padding: 6px 9px; border-radius: 8px; cursor: pointer;\n}\n.dpm-root .dpm-find-options input { margin: 0; accent-color: var(--brand); }\n.dpm-root .dpm-find-scope button { padding: 5px 9px; font-size: 12px; color: var(--brand); }\n.dpm-root .dpm-find .dpm-project-options button { min-height: 30px; padding: 4px 12px; background: var(--accent); border-radius: 8px; }\n.dpm-root .dpm-find p { font-size: 12px; padding-block: 3px; }\n.dpm-root .dpm-find .dpm-find-hint { font-size: 11px; }\n.dpm-find .dpm-loading { padding: 5px 9px; }\n.dpm-find .dpm-loading progress { min-width: 0; }\n.dpm-root .dpm-find .dpm-find-warning { color: var(--warn); }\n.dpm-find-results { max-height: clamp(200px, 42vh, 480px); margin-top: 6px; }\n.dpm-find-results details + details { margin-top: 5px; border-top: 1px solid var(--border); }\n.dpm-find-file { margin: 0 0 6px 9px; border-left: 1px solid var(--line); padding-left: 4px; }\n.dpm-find-file > bdi { display: block; padding: 3px 6px; font-size: 11px; color: var(--muted); }\n.dpm-root .dpm-find-file .dpm-row { display: block; padding: 6px; }\n.dpm-root .dpm-find-file .dpm-row[aria-current=true] { background: var(--accent); box-shadow: inset 3px 0 var(--brand); }\n.dpm-find-hint strong { color: var(--ink); }\n.dpm-find-file .dpm-row small { display: block; color: var(--brand); font-variant-numeric: tabular-nums; }\n.dpm-find-file .dpm-row > span { font: 12px/1.6 var(--mono); white-space: pre-wrap; tab-size: 4; }\n.dpm-find-file mark { color: var(--ink); background: color-mix(in srgb, var(--brand) 25%, transparent); border-radius: 3px; }\n@media (hover: hover) {\n  .dpm-find summary:hover, .dpm-find-options label:hover { background: var(--soft); }\n  .dpm-root .dpm-find button:not(:disabled):hover { background: var(--soft); }\n}\n@media (pointer: coarse) {\n  .dpm-root .dpm-find .dpm-project-options button, .dpm-root .dpm-find button, .dpm-find summary { min-height: 42px; }\n}\n";

// ui/ProjectSearch.jsx
var batch = 40;
var limits = { hits: "findHits", files: "findFiles", bytes: "findBytes" };
function Scope({ t, projects, checked, change, scope, running }) {
  const [filter, setFilter] = (0, import_react3.useState)("");
  const [count, setCount] = (0, import_react3.useState)(batch);
  const visible2 = (0, import_react3.useMemo)(() => {
    const term = filter.trim().toLowerCase().replaceAll("\\", "/");
    return [...projects.values()].filter((item) => !term || `${item.title ?? ""}
${item.path || checked.get(item.workspaceId) || ""}`.toLowerCase().replaceAll("\\", "/").includes(term));
  }, [projects, checked, filter]);
  function toggle({ workspaceId, path }) {
    const next = new Map(checked);
    if (next.has(workspaceId)) next.delete(workspaceId);
    else next.set(workspaceId, path);
    change(next);
  }
  return /* @__PURE__ */ import_react3.default.createElement("details", { className: "dpm-find-scope", ref: scope }, /* @__PURE__ */ import_react3.default.createElement("summary", null, checked.size ? t("findChosen", { count: checked.size }) : t("findChoose")), (filter || projects.size > 6) && /* @__PURE__ */ import_react3.default.createElement("div", { className: "dpm-search" }, /* @__PURE__ */ import_react3.default.createElement(
    "input",
    {
      type: "search",
      value: filter,
      placeholder: t("findFilter"),
      "aria-label": t("findFilter"),
      onChange: (event) => {
        setFilter(event.target.value);
        setCount(batch);
      }
    }
  )), /* @__PURE__ */ import_react3.default.createElement("div", { className: "dpm-find-options", role: "group", "aria-label": t("findChoose") }, visible2.slice(0, count).map((item) => {
    const selected = checked.has(item.workspaceId);
    const path = item.path || checked.get(item.workspaceId);
    const unavailable = scopeUnavailable(item);
    return /* @__PURE__ */ import_react3.default.createElement("label", { key: item.workspaceId, title: path }, /* @__PURE__ */ import_react3.default.createElement(
      "input",
      {
        type: "checkbox",
        disabled: running || !selected && (unavailable || checked.size >= SEARCH_LIMITS.projects),
        checked: selected,
        onChange: () => toggle(item)
      }
    ), /* @__PURE__ */ import_react3.default.createElement("span", { className: "dpm-name" }, item.title || path || item.workspaceId), unavailable && /* @__PURE__ */ import_react3.default.createElement("small", { className: "unavailable" }, t("unavailable")), /* @__PURE__ */ import_react3.default.createElement("span", { className: "dpm-project-path", dir: "rtl" }, /* @__PURE__ */ import_react3.default.createElement("bdi", { dir: "ltr" }, path)));
  }), !visible2.length && /* @__PURE__ */ import_react3.default.createElement("p", null, t("findNoOptions")), visible2.length > count && /* @__PURE__ */ import_react3.default.createElement("button", { type: "button", onClick: () => setCount(count + batch) }, t("findMore", { count: visible2.length - count }))), checked.size >= SEARCH_LIMITS.projects && /* @__PURE__ */ import_react3.default.createElement("p", null, t("findMax")), checked.size > 0 && /* @__PURE__ */ import_react3.default.createElement("button", { type: "button", disabled: running, onClick: () => change(/* @__PURE__ */ new Map()) }, t("findClear")));
}
function Snippet({ hit: { snippet, range: { start, end } } }) {
  return /* @__PURE__ */ import_react3.default.createElement(import_react3.default.Fragment, null, snippet.slice(0, start), /* @__PURE__ */ import_react3.default.createElement("mark", null, snippet.slice(start, end)), snippet.slice(end));
}
function Results({ t, result, projects, query, caseSensitive, onHit, currentHit }) {
  const { stats, running, limit, hits, skipped } = result;
  const summary2 = (0, import_react3.useMemo)(() => searchSummary(result), [result]);
  const groups = (0, import_react3.useMemo)(() => groupHits(hits ?? []), [hits]);
  const measuring = stats && stats.projects < stats.totalProjects;
  return /* @__PURE__ */ import_react3.default.createElement(import_react3.default.Fragment, null, /* @__PURE__ */ import_react3.default.createElement("div", { role: "status" }, running && /* @__PURE__ */ import_react3.default.createElement("div", { className: "dpm-loading" }, t("findSearching"), /* @__PURE__ */ import_react3.default.createElement("progress", { "aria-label": t("findSearching"), value: measuring ? stats.projects : void 0, max: stats?.totalProjects })), stats && /* @__PURE__ */ import_react3.default.createElement("p", null, t(summary2.label, { projects: stats.projects, total: stats.totalProjects, files: summary2.files, hits: stats.hits })), stats?.duplicates > 0 && /* @__PURE__ */ import_react3.default.createElement("p", null, t("findDuplicates", { count: stats.duplicates })), limit && /* @__PURE__ */ import_react3.default.createElement("p", { className: "dpm-find-warning" }, t(limits[limit])), result.note && /* @__PURE__ */ import_react3.default.createElement("p", null, t(result.note)), summary2.empty && /* @__PURE__ */ import_react3.default.createElement("p", null, t(summary2.empty)), summary2.partial && !limit && /* @__PURE__ */ import_react3.default.createElement("p", { className: "dpm-find-warning" }, t("findPartial"))), result.error && /* @__PURE__ */ import_react3.default.createElement("p", { role: "alert", className: "dpm-red" }, t(result.error)), skipped?.length > 0 && /* @__PURE__ */ import_react3.default.createElement("details", null, /* @__PURE__ */ import_react3.default.createElement("summary", null, t("findSkipped", { count: skipped.length })), /* @__PURE__ */ import_react3.default.createElement("div", { className: "dpm-find-skipped", tabIndex: 0 }, skipped.map(({ workspaceId, path, reason }, i) => /* @__PURE__ */ import_react3.default.createElement("p", { key: i }, /* @__PURE__ */ import_react3.default.createElement("bdi", { dir: "ltr" }, path || projects.get(workspaceId)?.path || workspaceId), " · ", t(reason === "STALE_VERSION" ? "findChanged" : reason))))), groups.size > 0 && /* @__PURE__ */ import_react3.default.createElement("div", { className: "dpm-find-results" }, [...groups].map(([id, files]) => {
    const project = projects.get(id);
    return /* @__PURE__ */ import_react3.default.createElement("details", { key: id, open: true }, /* @__PURE__ */ import_react3.default.createElement("summary", { title: project?.path }, project?.title || project?.path || id), files.map(({ path, lines: lines2 }) => /* @__PURE__ */ import_react3.default.createElement("div", { className: "dpm-find-file", key: path }, /* @__PURE__ */ import_react3.default.createElement("bdi", { dir: "ltr" }, path), [...lines2.values()].map((hit) => /* @__PURE__ */ import_react3.default.createElement(
      "button",
      {
        type: "button",
        key: hit.line,
        className: "dpm-row",
        "aria-current": hit === currentHit ? "true" : void 0,
        onClick: () => onHit(hit, query, caseSensitive)
      },
      /* @__PURE__ */ import_react3.default.createElement("small", null, t("findPosition", { line: hit.line, column: hit.column })),
      /* @__PURE__ */ import_react3.default.createElement("span", { dir: "auto" }, /* @__PURE__ */ import_react3.default.createElement(Snippet, { hit }))
    )))));
  })));
}
function ProjectSearch({ t, listing, call, onHit, onScopeChange, currentHit }) {
  const runner = (0, import_react3.useMemo)(createFindRunner, []);
  const scope = (0, import_react3.useRef)(null);
  const [checked, setChecked] = (0, import_react3.useState)(() => /* @__PURE__ */ new Map());
  const [query, setQuery] = (0, import_react3.useState)("");
  const [caseSensitive, setCaseSensitive] = (0, import_react3.useState)(false);
  const [result, setResult] = (0, import_react3.useState)({});
  const projects = (0, import_react3.useMemo)(() => findProjects(listing), [listing]);
  const { workspaceIds, status } = (0, import_react3.useMemo)(() => searchScope(listing, projects, checked), [listing, projects, checked]);
  const running = !!result.running;
  const valid = validFindQuery(query);
  const ready = valid && workspaceIds.length > 0 && !status && !running;
  (0, import_react3.useLayoutEffect)(() => runner.cancel, [runner]);
  (0, import_react3.useLayoutEffect)(() => {
    if (!status) return;
    runner.cancel();
    if (status === "findScopeChanged") {
      setChecked(new Map(workspaceIds.map((id) => [id, checked.get(id)])));
    }
    setResult((previous) => scopeResult(previous, status));
  }, [runner, workspaceIds, checked, status]);
  function search(event) {
    event.preventDefault();
    if (!ready) return;
    scope.current.open = false;
    const scopeKeys = workspaceIds.map((id) => projects.get(id).scopeKey);
    void runner.run(call, { workspaceIds, scopeKeys, query, caseSensitive }, (next) => {
      setResult(next);
      if (next.changedWorkspaceIds || next.unavailableWorkspaceIds) onScopeChange(projects, next);
    });
  }
  function cancel(event) {
    event.preventDefault();
    runner.cancel();
    setResult({ note: "findStopped" });
  }
  return /* @__PURE__ */ import_react3.default.createElement("section", { className: "dpm-group dpm-find", onKeyDown: (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      event.stopPropagation();
    }
  } }, /* @__PURE__ */ import_react3.default.createElement("style", null, find_default), /* @__PURE__ */ import_react3.default.createElement("h3", null, t("findTitle")), !projects.size ? /* @__PURE__ */ import_react3.default.createElement("p", { role: "status" }, t(status ?? result.error ?? "findNoProjects")) : /* @__PURE__ */ import_react3.default.createElement(import_react3.default.Fragment, null, /* @__PURE__ */ import_react3.default.createElement(Scope, { ...{ t, projects, checked, scope, running }, change: (next) => {
    setChecked(next);
    setResult({});
  } }), /* @__PURE__ */ import_react3.default.createElement("form", { role: "search", "aria-label": t("findTitle"), onSubmit: search }, /* @__PURE__ */ import_react3.default.createElement("div", { className: "dpm-search" }, /* @__PURE__ */ import_react3.default.createElement(
    "input",
    {
      type: "search",
      placeholder: t("findQuery"),
      "aria-label": t("findQuery"),
      value: query,
      autoComplete: "off",
      spellCheck: false,
      readOnly: running,
      "aria-invalid": !!query && !valid,
      "aria-describedby": query && !valid ? "dpm-find-invalid" : query || checked.size ? "dpm-find-hint" : void 0,
      onChange: (event) => {
        setQuery(event.target.value);
        setResult({});
      }
    }
  )), query && !valid && /* @__PURE__ */ import_react3.default.createElement("p", { id: "dpm-find-invalid", className: "dpm-red" }, t("findInvalid")), /* @__PURE__ */ import_react3.default.createElement("div", { className: "dpm-project-options" }, /* @__PURE__ */ import_react3.default.createElement("label", null, /* @__PURE__ */ import_react3.default.createElement(
    "input",
    {
      type: "checkbox",
      checked: caseSensitive,
      disabled: running,
      onChange: (event) => {
        setCaseSensitive(event.target.checked);
        setResult({});
      }
    }
  ), t("findCase")), /* @__PURE__ */ import_react3.default.createElement("button", { type: running ? "button" : "submit", onClick: running ? cancel : void 0, disabled: !running && !ready }, t(running ? "cancel" : "findStart")))), (query || checked.size > 0) && /* @__PURE__ */ import_react3.default.createElement("p", { id: "dpm-find-hint", className: "dpm-find-hint" }, valid && !checked.size && /* @__PURE__ */ import_react3.default.createElement("strong", null, t("findNeedProjects"), " "), t("findHint")), status === "findScopeUnavailable" && /* @__PURE__ */ import_react3.default.createElement("p", { role: "alert", className: "dpm-red" }, t(status)), /* @__PURE__ */ import_react3.default.createElement(Results, { ...{ t, result, projects, query, caseSensitive, onHit, currentHit } })));
}

// ui/RuleList.jsx
var import_react4 = __toESM(require("react"), 1);

// ui/bulk.js
var bulkLabels = {
  bulkSearch: ["搜索规则名称或正文", "Search rule names or text"],
  bulkStatus: ["按启用状态筛选", "Filter by rule status"],
  bulkAll: ["全部", "All"],
  bulkOn: ["已启用", "Enabled"],
  bulkOff: ["已关闭", "Disabled"],
  bulkEmpty: ["没有符合条件的规则。", "No matching rules."],
  bulkReset: ["清除筛选", "Clear filters"],
  bulkSelect: ["勾选第 {position} 条：{name}", "Select rule {position}: {name}"],
  bulkSelectAll: ["全选当前结果（{count}）", "Select all results ({count})"],
  bulkSelected: ["已选 {count} 条", "{count} selected"],
  bulkScope: ["更改搜索或筛选条件会清空勾选。", "Changing the search or filter clears the selection."],
  bulkEnable: ["预览启用", "Review enabling"],
  bulkDisable: ["预览关闭", "Review disabling"],
  bulkEnableTitle: ["批量启用规则", "Enable selected rules"],
  bulkDisableTitle: ["批量关闭规则", "Disable selected rules"],
  bulkImpact: ["已选 {count} 条，将更改 {changes} 条，其余保持不变。", "Of {count} selected, {changes} will change. The rest stay as they are."],
  bulkActive: ["启用条数", "Enabled rules"],
  bulkBytes: ["启用正文（UTF-8 字节）", "Enabled text (UTF-8 bytes)"],
  bulkTotal: ["全部正文（UTF-8 字节）", "All text (UTF-8 bytes)"],
  bulkDraftOnly: ["只修改草稿，保存整组规则后才会生效。", "Only the draft changes. Save the rule set to apply it."],
  bulkConfirm: ["确认修改草稿", "Update draft"],
  bulkStale: ["规则或勾选范围已变更，请重新预览。", "The rules or selection changed. Review again."],
  bulkUnchanged: ["没有需要更改的规则。", "No rules would change."],
  bulkCopy: ["复制第 {position} 条：{name}（副本默认关闭）", "Duplicate rule {position}: {name} (disabled copy)"],
  bulkCopySuffix: ["（副本）", " (copy)"],
  bulkDraftProblem: ["当前草稿第 {position} 条 · {field}：{reason}", "Draft rule {position} · {field}: {reason}"],
  bulkDraftHidden: ["当前草稿第 {position} 条（已被筛选隐藏）· {field}：{reason}", "Draft rule {position} (filtered out) · {field}: {reason}"],
  bulkLocate: ["定位第 {position} 条", "Go to rule {position}"],
  bulkReveal: ["清除筛选并定位第 {position} 条", "Clear filters and go to rule {position}"],
  bulkLocateFailed: ["无法定位，请重新检查草稿。", "Could not locate the field. Review the draft again."],
  bulkEnableLimit: [
    "启用所选规则后，启用正文将超过 {limit} KiB。请减少勾选或缩短正文。",
    "Enabling this selection would exceed the {limit} KiB limit. Select fewer rules or shorten the text."
  ],
  bulkCopyLimit: [
    "复制后全部正文将超过 {limit} KiB。请先缩短正文。",
    "A copy would exceed the {limit} KiB total text limit. Shorten the text first."
  ]
};
function filterRules(rules, query = "", status = "all") {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  return rules.flatMap((rule, index) => {
    if (status !== "all" && rule.enabled !== (status === "on")) return [];
    if (terms.length) {
      const content = `${rule.name}
${rule.text}`.toLowerCase();
      if (!terms.every((term) => content.includes(term))) return [];
    }
    return [{ rule, position: index + 1 }];
  });
}
function selectedRuleIds(visible2, checked) {
  return visible2.filter(({ rule }) => checked.has(rule.id)).map(({ rule }) => rule.id);
}
function activeUsage(rules) {
  const { count, bytes: bytes2 } = summary(rules);
  return { count, bytes: bytes2 };
}
function validateChange(doc, rules) {
  const problem = ruleProblem(rules);
  if (!problem) return null;
  const target = reviewProblem({ kind: "rules", rules: doc.rules });
  return target?.code === problem ? { problem, target } : { problem };
}
function bulkFeedback(t, { problem, target }, visible2) {
  if (!target) {
    if (problem === "ACTIVE_LIMIT") return { message: t("bulkEnableLimit", { limit: MAX_ACTIVE_BYTES / 1024 }) };
    if (problem === "TOTAL_LIMIT") return { message: t("bulkCopyLimit", { limit: MAX_TOTAL_BYTES / 1024 }) };
    return { message: t(problem) };
  }
  const position = target.index + 1;
  const hidden = !visible2.some((row) => row.position === position && row.rule.id === target.id);
  const field = t(target.field === "name" ? "ruleName" : "ruleBody");
  return {
    hidden,
    message: t(hidden ? "bulkDraftHidden" : "bulkDraftProblem", { position, field, reason: t(problem) }),
    action: t(hidden ? "bulkReveal" : "bulkLocate", { position })
  };
}
function previewBulk(doc, ids, enabled) {
  const selected = new Set(ids);
  const changes = [];
  const encoder4 = new TextEncoder();
  let totalBytes = 0, found = 0;
  const rules = doc.rules.map((rule, index) => {
    totalBytes += encoder4.encode(rule.text).length;
    if (!selected.has(rule.id)) return rule;
    found++;
    if (rule.enabled === enabled) return rule;
    changes.push({ position: index + 1, id: rule.id, name: rule.name });
    return { ...rule, enabled };
  });
  const violation = validateChange(doc, rules);
  const problem = violation?.problem || (typeof enabled !== "boolean" ? "INVALID_REQUEST" : found !== selected.size || ids.length !== selected.size ? "bulkStale" : !changes.length ? "bulkUnchanged" : null);
  const stamp = (draft, selection) => JSON.stringify([draft.revision, draft.rules, selection]);
  const reviewed2 = stamp(doc, ids);
  const current = (draft, selection) => reviewed2 === stamp(draft, selection);
  return {
    enabled,
    changes,
    count: ids.length,
    before: activeUsage(doc.rules),
    after: activeUsage(rules),
    totalBytes,
    problem,
    target: violation?.target,
    current,
    confirm(draft, selection) {
      if (problem || !current(draft, selection)) return null;
      return { ...draft, rules };
    }
  };
}
function duplicateRule(doc, sourceId, suffix, newId = crypto.randomUUID()) {
  if (doc.rules.length >= MAX_RULES) return { problem: "RULE_LIMIT" };
  const source = doc.rules.find((rule) => rule.id === sourceId);
  if (!source) return { problem: "bulkStale" };
  if (doc.base.some((rule) => rule.id === newId)) return { problem: "DUPLICATE_ID" };
  const name = source.name.trim().slice(0, MAX_NAME - suffix.length).replace(/[\uD800-\uDBFF]$/, "") + suffix;
  const rules = [...doc.rules, { id: newId, name, text: source.text, enabled: false }];
  return validateChange(doc, rules) ?? { doc: { ...doc, rules, selected: newId } };
}

// ui/bulk.css
var bulk_default = ".dpm-rule-status { display: flex; flex-wrap: wrap; gap: 2px; margin: 7px 6px 0; padding: 3px; border-radius: 9px; background: var(--soft); }\n.dpm-root .dpm-rule-status button {\n  flex: 1; font-size: 12px; min-height: 28px; padding: 3px 6px; border-radius: 7px; color: var(--muted);\n}\n.dpm-root .dpm-rule-status button[aria-pressed=true] { background: var(--paper); color: var(--brand); font-weight: 550; }\n.dpm-rule-bulk { position: sticky; top: 0; z-index: 1; padding: 5px 6px; font-size: 12px; background: var(--surface); }\n.dpm-rule-bulk .dpm-line { justify-content: space-between; gap: 4px; }\n.dpm-rule-bulk [role=status] { color: var(--brand); }\n.dpm-rule-bulk small { display: block; font-size: 11px; margin: 0 0 6px; }\n.dpm-root .dpm-rule-bulk .dpm-button { flex: 1 1 auto; font-size: 12px; padding: 4px 6px; }\n.dpm-bulk-problem { margin-block: 6px 12px; }\n.dpm-rule-bulk .dpm-bulk-problem p { padding: 4px 2px; margin-bottom: 4px; }\n.dpm-bulk-problem p:focus-visible { outline: 2px solid var(--brand); outline-offset: 1px; }\n.dpm-rule-bulk:has(.dpm-bulk-problem .dpm-button) { position: static; }\n.dpm-rule-bulk .dpm-bulk-problem .dpm-button { width: 100%; }\n.dpm-rules label { cursor: pointer; display: flex; align-items: center; gap: 5px; min-height: 30px; }\n.dpm-root .dpm-rules input[type=checkbox] { accent-color: var(--brand); margin: 0; cursor: pointer; width: 15px; height: 15px; }\n.dpm-rules input[type=checkbox]:focus-visible, .dpm-bulk-review ul:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }\n.dpm-rule-item { display: grid; grid-template-columns: 28px minmax(0,1fr) 32px; align-items: center; }\n.dpm-rule-item :is(input,button) { scroll-margin-top: 140px; }\n.dpm-rule-item label, .dpm-root .dpm-copy-rule { justify-content: center; min-height: 32px; }\n.dpm-root .dpm-copy-rule { display: flex; align-items: center; color: var(--muted); border-radius: 8px; }\n.dpm-root .dpm-rule-item .dpm-row { padding-inline: 5px; gap: 5px; min-width: 0; }\n.dpm-rule-item .dpm-number { width: auto; min-width: 1.4em; }\n.dpm-rules .dpm-bulk-review { max-height: 88vh; width: min(480px, 94vw); padding: clamp(14px, 4vw, 22px); }\n.dpm-rules .dpm-bulk-review p { margin: 8px 0 12px; font-size: 13px; padding: 0; }\n.dpm-bulk-review dl, .dpm-bulk-review ul { margin: 0 0 12px; padding: 0; font-size: 13px; }\n.dpm-bulk-review dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); gap: 6px; }\n.dpm-bulk-review dt { color: var(--muted); }\n.dpm-bulk-review dd { font-variant-numeric: tabular-nums; margin: 0; overflow-wrap: anywhere; }\n.dpm-bulk-review ul { list-style: none; max-height: 30vh; overflow: auto; border-block: 1px solid var(--border); }\n.dpm-bulk-review li { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 6px 0; overflow-wrap: anywhere; }\n.dpm-bulk-review li small { flex: none; }\n@media (hover: hover) {\n  .dpm-root .dpm-copy-rule:not(:disabled):hover { background: var(--soft); color: var(--brand); }\n  .dpm-root .dpm-rule-status button:hover { color: var(--ink); }\n}\n@media (pointer: coarse) {\n  .dpm-rule-item { grid-template-columns: 36px minmax(0,1fr) 40px; }\n  .dpm-root .dpm-rules :is(label, .dpm-copy-rule, .dpm-rule-status button, .dpm-button) { min-height: 42px; }\n}\n";

// ui/RuleList.jsx
function BulkProblem({ t, result, visible: visible2, locate, inline = false }) {
  const alert = (0, import_react4.useRef)(null);
  const [failed2, setFailed] = (0, import_react4.useState)(null);
  const { message, action, hidden } = bulkFeedback(t, result, visible2);
  (0, import_react4.useLayoutEffect)(() => {
    if (inline && result.problem !== "bulkStale") alert.current?.focus();
  }, [inline, result]);
  return /* @__PURE__ */ import_react4.default.createElement("div", { className: "dpm-bulk-problem" }, /* @__PURE__ */ import_react4.default.createElement("p", { ref: alert, tabIndex: inline ? -1 : void 0, role: "alert", "aria-atomic": "true", id: "dpm-bulk-error", className: "dpm-red" }, message, failed2 === result && ` ${t("bulkLocateFailed")}`), action && /* @__PURE__ */ import_react4.default.createElement(
    "button",
    {
      type: "button",
      className: "dpm-button",
      "aria-describedby": "dpm-bulk-error",
      onClick: () => {
        if (!locate(result.target, hidden)) setFailed(result);
      }
    },
    action
  ));
}
function BulkReview({ t, review, total, cancel, confirm, visible: visible2, locate }) {
  const ref = (0, import_react4.useRef)(null);
  (0, import_react4.useLayoutEffect)(() => openDialog(ref.current), []);
  const { before, after, totalBytes, enabled, changes, count, problem } = review;
  const title = t(enabled ? "bulkEnableTitle" : "bulkDisableTitle");
  return /* @__PURE__ */ import_react4.default.createElement(
    "dialog",
    {
      className: "dpm-confirm dpm-bulk-review",
      ref,
      "aria-label": title,
      onCancel: cancel,
      "aria-describedby": problem ? "dpm-bulk-error" : void 0,
      onKeyDown: (event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
          event.preventDefault();
          event.stopPropagation();
        }
      }
    },
    /* @__PURE__ */ import_react4.default.createElement("h2", null, title),
    /* @__PURE__ */ import_react4.default.createElement("p", null, t("bulkImpact", { count, changes: changes.length })),
    /* @__PURE__ */ import_react4.default.createElement("dl", null, /* @__PURE__ */ import_react4.default.createElement("dt", null, t("bulkActive")), /* @__PURE__ */ import_react4.default.createElement("dd", null, before.count, " → ", after.count, " / ", total), /* @__PURE__ */ import_react4.default.createElement("dt", null, t("bulkBytes")), /* @__PURE__ */ import_react4.default.createElement("dd", { className: after.bytes > MAX_ACTIVE_BYTES ? "dpm-red" : "" }, before.bytes, " → ", after.bytes, " / ", MAX_ACTIVE_BYTES), /* @__PURE__ */ import_react4.default.createElement("dt", null, t("bulkTotal")), /* @__PURE__ */ import_react4.default.createElement("dd", { className: totalBytes > MAX_TOTAL_BYTES ? "dpm-red" : "" }, totalBytes, " / ", MAX_TOTAL_BYTES)),
    !!changes.length && /* @__PURE__ */ import_react4.default.createElement("ul", { tabIndex: 0, "aria-label": title }, changes.map(({ position, name }) => /* @__PURE__ */ import_react4.default.createElement("li", { key: position }, /* @__PURE__ */ import_react4.default.createElement("span", null, position, ". ", name || t("unnamed")), /* @__PURE__ */ import_react4.default.createElement("small", null, t(enabled ? "off" : "on"), " → ", t(enabled ? "on" : "off"))))),
    problem ? /* @__PURE__ */ import_react4.default.createElement(BulkProblem, { ...{ t, visible: visible2, locate }, result: review }) : /* @__PURE__ */ import_react4.default.createElement("p", null, t("bulkDraftOnly")),
    /* @__PURE__ */ import_react4.default.createElement("div", { className: "dpm-line" }, /* @__PURE__ */ import_react4.default.createElement("button", { type: "button", className: "dpm-button", onClick: cancel }, t("cancel")), /* @__PURE__ */ import_react4.default.createElement("button", { type: "button", className: "dpm-button primary", disabled: !!problem, onClick: confirm }, t("bulkConfirm")))
  );
}
function RuleList({ t, rulesDoc: rulesDoc2, active, select, add, onChange, mergingRules, locateProblem }) {
  const { rules, selected, revision } = rulesDoc2;
  const [query, setQuery] = (0, import_react4.useState)("");
  const [status, setStatus] = (0, import_react4.useState)("all");
  const [checked, setChecked] = (0, import_react4.useState)(() => /* @__PURE__ */ new Set());
  const [review, setReview] = (0, import_react4.useState)(null);
  const [problem, setProblem] = (0, import_react4.useState)(null);
  const visible2 = (0, import_react4.useMemo)(() => filterRules(rules, query, status), [rules, query, status]);
  const ids = (0, import_react4.useMemo)(() => selectedRuleIds(visible2, checked), [visible2, checked]);
  const all = (0, import_react4.useRef)(null);
  const full = rules.length >= MAX_RULES;
  const filtering = !!query.trim() || status !== "all";
  const stale2 = review && !review.current(rulesDoc2, ids);
  (0, import_react4.useLayoutEffect)(() => {
    setProblem(null);
  }, [rules, revision, mergingRules]);
  (0, import_react4.useLayoutEffect)(() => {
    if (all.current) all.current.indeterminate = ids.length > 0 && ids.length < visible2.length;
    if (ids.length < checked.size) setChecked(new Set(ids));
    if (stale2) {
      setReview(null);
      setProblem({ problem: "bulkStale" });
    }
  }, [ids, visible2, checked, stale2]);
  (0, import_react4.useLayoutEffect)(() => {
    setChecked(/* @__PURE__ */ new Set());
    setReview(null);
  }, [revision, mergingRules]);
  function filter(nextQuery = "", nextStatus = "all") {
    setQuery(nextQuery);
    setStatus(nextStatus);
    setChecked(/* @__PURE__ */ new Set());
    setProblem(null);
    setReview(null);
  }
  function checkAll(value) {
    setChecked(new Set(value ? visible2.map(({ rule }) => rule.id) : []));
    setProblem(null);
  }
  function toggle(id) {
    const next = new Set(checked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setChecked(next);
    setProblem(null);
  }
  function preview(enabled) {
    setProblem(null);
    setReview(previewBulk(rulesDoc2, ids, enabled));
  }
  function locate(target, hidden) {
    if (review && !review.current(rulesDoc2, ids)) return false;
    if (!locateProblem(target)) return false;
    if (hidden) filter();
    else {
      setProblem(null);
      setReview(null);
    }
    return true;
  }
  function confirm() {
    const next = review.confirm(rulesDoc2, ids);
    setReview(null);
    if (!next) {
      setProblem({ problem: "bulkStale" });
      return;
    }
    if (onChange(next)) setChecked(/* @__PURE__ */ new Set());
  }
  function copy(id) {
    const result = duplicateRule(rulesDoc2, id, t("bulkCopySuffix"));
    if (result.problem) {
      setProblem(result);
      return;
    }
    if (onChange(result.doc)) setChecked(/* @__PURE__ */ new Set());
  }
  if (mergingRules) return /* @__PURE__ */ import_react4.default.createElement("section", { className: "dpm-group dpm-rules" }, /* @__PURE__ */ import_react4.default.createElement("h3", null, t("rules")), /* @__PURE__ */ import_react4.default.createElement("button", { type: "button", className: "dpm-row dpm-add", "aria-pressed": active, onClick: () => select(selected) }, t("mergeResume")), /* @__PURE__ */ import_react4.default.createElement("p", null, t("mergeLocked")));
  return /* @__PURE__ */ import_react4.default.createElement("section", { className: "dpm-group dpm-rules" }, /* @__PURE__ */ import_react4.default.createElement("style", null, bulk_default), /* @__PURE__ */ import_react4.default.createElement("h3", null, t("rules"), /* @__PURE__ */ import_react4.default.createElement("span", { "aria-live": "polite" }, filtering ? `${visible2.length} / ${rules.length}` : rules.length)), (!!rules.length || filtering) && /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("div", { className: "dpm-search" }, /* @__PURE__ */ import_react4.default.createElement("svg", { width: "15", height: "15", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", "aria-hidden": "true" }, /* @__PURE__ */ import_react4.default.createElement("circle", { cx: "10", cy: "10", r: "7" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "m15 15 6 6" })), /* @__PURE__ */ import_react4.default.createElement(
    "input",
    {
      type: "search",
      placeholder: t("bulkSearch"),
      "aria-label": t("bulkSearch"),
      value: query,
      onChange: (event) => filter(event.target.value, status)
    }
  )), /* @__PURE__ */ import_react4.default.createElement("div", { className: "dpm-rule-status", role: "group", "aria-label": t("bulkStatus") }, [["all", "bulkAll"], ["on", "bulkOn"], ["off", "bulkOff"]].map(([key, label]) => /* @__PURE__ */ import_react4.default.createElement(
    "button",
    {
      key,
      type: "button",
      "aria-pressed": key === status,
      onClick: () => {
        if (status !== key) filter(query, key);
      }
    },
    t(label)
  )))), (!!visible2.length || problem) && /* @__PURE__ */ import_react4.default.createElement("div", { className: "dpm-rule-bulk" }, !!visible2.length && /* @__PURE__ */ import_react4.default.createElement("div", { className: "dpm-line" }, /* @__PURE__ */ import_react4.default.createElement("label", null, /* @__PURE__ */ import_react4.default.createElement(
    "input",
    {
      type: "checkbox",
      ref: all,
      checked: ids.length === visible2.length,
      onChange: (event) => checkAll(event.target.checked)
    }
  ), t("bulkSelectAll", { count: visible2.length })), /* @__PURE__ */ import_react4.default.createElement("span", { role: "status" }, t("bulkSelected", { count: ids.length }))), !!ids.length && /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("small", null, t("bulkScope")), /* @__PURE__ */ import_react4.default.createElement("div", { className: "dpm-line" }, /* @__PURE__ */ import_react4.default.createElement("button", { type: "button", className: "dpm-button", onClick: () => preview(true) }, t("bulkEnable")), /* @__PURE__ */ import_react4.default.createElement("button", { type: "button", className: "dpm-button", onClick: () => preview(false) }, t("bulkDisable")))), problem && /* @__PURE__ */ import_react4.default.createElement(BulkProblem, { ...{ t, visible: visible2, locate }, result: problem, inline: true })), visible2.map(({ rule, position }) => {
    const name = rule.name || t("unnamed");
    const copyLabel = t("bulkCopy", { position, name });
    return /* @__PURE__ */ import_react4.default.createElement("div", { className: "dpm-rule-item", key: rule.id }, /* @__PURE__ */ import_react4.default.createElement("label", null, /* @__PURE__ */ import_react4.default.createElement(
      "input",
      {
        type: "checkbox",
        checked: checked.has(rule.id),
        "aria-label": t("bulkSelect", { position, name }),
        onChange: () => toggle(rule.id)
      }
    )), /* @__PURE__ */ import_react4.default.createElement(
      "button",
      {
        type: "button",
        className: "dpm-row",
        "aria-pressed": active && selected === rule.id,
        onClick: () => select(rule.id),
        title: name
      },
      /* @__PURE__ */ import_react4.default.createElement("span", { className: "dpm-number" }, position),
      /* @__PURE__ */ import_react4.default.createElement("span", { className: "dpm-name" }, name),
      /* @__PURE__ */ import_react4.default.createElement("small", { className: rule.enabled ? "enabled" : "" }, t(rule.enabled ? "on" : "off"))
    ), /* @__PURE__ */ import_react4.default.createElement(
      "button",
      {
        type: "button",
        className: "dpm-copy-rule",
        onClick: () => copy(rule.id),
        disabled: full,
        "aria-label": copyLabel,
        title: full ? t("RULE_LIMIT") : copyLabel
      },
      /* @__PURE__ */ import_react4.default.createElement("svg", { width: "15", height: "15", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", "aria-hidden": "true" }, /* @__PURE__ */ import_react4.default.createElement("rect", { x: "8", y: "8", width: "13", height: "13", rx: "2" }), /* @__PURE__ */ import_react4.default.createElement("path", { d: "M16 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2" }))
    ));
  }), filtering && !visible2.length && /* @__PURE__ */ import_react4.default.createElement("p", null, t("bulkEmpty")), filtering && /* @__PURE__ */ import_react4.default.createElement("button", { type: "button", className: "dpm-row", onClick: () => filter() }, t("bulkReset")), full && /* @__PURE__ */ import_react4.default.createElement("p", null, t("RULE_LIMIT")), /* @__PURE__ */ import_react4.default.createElement("button", { type: "button", className: "dpm-row dpm-add", disabled: full, onClick: () => {
    if (add()) setChecked(/* @__PURE__ */ new Set());
  } }, /* @__PURE__ */ import_react4.default.createElement("svg", { width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", "aria-hidden": "true" }, /* @__PURE__ */ import_react4.default.createElement("path", { d: "M5 12h14M12 5v14" })), t("newRule")), /* @__PURE__ */ import_react4.default.createElement("button", { type: "button", className: "dpm-row", onClick: () => select(selected ?? rules[0]?.id, "preview") }, /* @__PURE__ */ import_react4.default.createElement("svg", { width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", "aria-hidden": "true" }, /* @__PURE__ */ import_react4.default.createElement("path", { d: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" }), /* @__PURE__ */ import_react4.default.createElement("circle", { cx: "12", cy: "12", r: "3" })), t("preview")), review && !stale2 && /* @__PURE__ */ import_react4.default.createElement(BulkReview, { ...{ t, review, visible: visible2, locate, confirm }, total: rules.length, cancel: () => setReview(null) }));
}

// ui/rule-text.js
function ruleTextView(raw) {
  return raw.replace(/\r\n?/g, "\n");
}
var visible = (unit) => unit === "\r" ? "\n" : unit;
function commonHead(raw, view, rawEnd = raw.length, end = view.length) {
  let i = 0, j = 0;
  while (i < rawEnd && j < end && visible(raw[i]) === view[j]) {
    i += raw.startsWith("\r\n", i) ? 2 : 1;
    j++;
  }
  return [i, j];
}
function sameView(raw, view) {
  if (raw.length < view.length || raw.length > 2 * view.length) return false;
  if (!raw.includes("\r")) return raw === view;
  const [i, j] = commonHead(raw, view);
  return i === raw.length && j === view.length;
}
function editRuleText(raw, value, selectionEnd, base) {
  const next = ruleTextView(value);
  if (typeof base === "string" && base !== raw && sameView(base, next)) {
    return sameView(raw, next) ? raw : base;
  }
  if (!raw.includes("\r")) return next;
  let rawEnd = raw.length, end = next.length;
  function keepTail(rawStart2, start2) {
    while (rawEnd > rawStart2 && end > start2 && visible(raw[rawEnd - 1]) === next[end - 1]) {
      rawEnd -= raw[rawEnd - 1] === "\n" && raw[rawEnd - 2] === "\r" ? 2 : 1;
      end--;
    }
  }
  if (Number.isSafeInteger(selectionEnd) && selectionEnd >= 0) keepTail(0, selectionEnd);
  const [rawStart, start] = commonHead(raw, next, rawEnd, end);
  keepTail(rawStart, start);
  if (rawStart === rawEnd && start === end) return raw;
  const inserted = next.slice(start, end), suffix = raw.slice(rawEnd);
  const bridge = raw[rawStart - 1] === "\r" && (inserted || suffix)[0] === "\n" ? "\n" : "";
  return raw.slice(0, rawStart) + bridge + inserted + suffix;
}
function editRuleInput(history, { base, rules, revision, proposal, proposedIn }, { id, text: raw }, value, selectionEnd, inputType) {
  const next = ruleTextView(value);
  const same = history && rules !== base && history.id === id && history.base === base && history.revision === revision && history.proposal === proposal && history.proposedIn === proposedIn && history.frames[history.at] === raw;
  let { frames, at, anchor } = same ? history : { frames: [raw], at: 0, anchor: raw };
  if (!sameView(raw, next)) {
    const undo = inputType === "historyUndo", redo = inputType === "historyRedo";
    const hit = undo ? frames.findLastIndex((text2, i) => i < at && sameView(text2, next)) : redo ? frames.findIndex((text2, i) => i > at && sameView(text2, next)) : -1;
    if (hit >= 0) at = hit;
    else {
      const origin = anchor !== void 0 && sameView(anchor, next) ? anchor : !/[\r\n]/.test(raw) && (!proposal || undo) ? base.find((rule) => rule.id === id)?.text : void 0;
      const text2 = editRuleText(raw, next, selectionEnd, origin);
      if (!undo) at++;
      frames = [...frames.slice(0, at), text2, ...undo || redo ? frames.slice(at) : []];
    }
  }
  const text = frames[at], maxUnits = 2097152;
  if (text.length > maxUnits) return { text, history: void 0 };
  if (anchor?.length > 524288) anchor = void 0;
  let lo = 0, hi = frames.length, size = frames.reduce((n, frame) => n + frame.length, 0);
  while (hi - lo > 64 || size > maxUnits) {
    if (at - lo > hi - 1 - at) size -= frames[lo++].length;
    else size -= frames[--hi].length;
  }
  return { text, history: { id, base, revision, proposal, proposedIn, anchor, frames: frames.slice(lo, hi), at: at - lo } };
}

// ui/read-retry.js
var fileSelector = (file) => file.workspaceId && !file.scope ? { ...file, scope: "project" } : file;
var targetsDoc = (doc, file) => !!doc?.file && !!file && matchesEntry(fileSelector(file), fileSelector(doc.file));
var revoked = (group) => !group?.path || group.scopeChanged || group.scopeUnavailable || group.projectIssue;
function bindFileRead(file, listing) {
  if (!file.workspaceId) return () => {
  };
  const { group: start, entry: original } = targetEntry(file, listing);
  const indexing = !!listing?.indexPending;
  return (value, current) => {
    if (indexing && current?.indexPending) return;
    const { group, entry } = targetEntry(file, current);
    if (revoked(group) || current.registryError || !indexing && revoked(start) || start && (start.path !== group.path || start.scopeKey !== group.scopeKey || start.scopeGeneration !== group.scopeGeneration) || start?.invalidated !== group.invalidated || start?.retryOrder !== group.retryOrder || original && !matchesEntry(original, value) || (entry ? !matchesEntry(entry, value) : original || !group.pending)) {
      throw { code: "workspaceChanged" };
    }
  };
}
function updateSavedStatus(listing, value, stamp) {
  if (!stamp?.entry || !matchesEntry(stamp.entry, value)) return listing;
  const { group, entry } = targetEntry(value, listing);
  if (!entry || !matchesEntry(entry, value) || entry.status === "unavailable" || listing.projectIssue !== stamp.context) return listing;
  if (value.workspaceId && (revoked(group) || group.pending || group.path !== stamp.directory || group.scopeKey !== stamp.scope || group.scopeGeneration !== stamp.generation || group.invalidated !== stamp.invalidated || group.retryOrder !== stamp.retry)) return listing;
  return updateFileStatus(listing, value);
}
function retryScope(file, listing, code) {
  if (!file || !listing || code === "INVALID_FILE") return "refresh";
  const { group, entry } = targetEntry(file, listing);
  if (file.workspaceId) {
    if (group?.scopeChanged || listing.registryError) return "refresh";
    if (group?.pending || !group && listing.indexPending) return "wait";
    if (group?.scopeUnavailable || group?.projectIssue) return "project";
  } else if (file.scope === "project" && listing.projectIssue) return "refresh";
  return entry && matchesEntry(fileSelector(file), entry) ? "file" : "refresh";
}
function keepReadError(doc, error, accepted) {
  return targetsDoc(doc, error?.file) && !targetsDoc(doc, accepted) ? error : null;
}
function readErrors(doc, previous, request, accepted) {
  const active = keepReadError(doc, previous.active, accepted);
  const other = previous.request?.file;
  const pending = other && !targetsDoc(doc, other) && !targetsDoc({ file: accepted }, other) ? previous.request : null;
  if (request && !request.file) return { active, request: pending, operation: request };
  if (request?.verify || request?.refresh || targetsDoc(doc, request?.file)) return { active: request, request: pending };
  return { active, request: request ?? pending };
}
function shownReadErrors(current, next, previous, { accepted, reset } = {}) {
  if (reset || !current || current.kind !== next.kind) return {};
  if (next.file && (!targetsDoc(current, next.file) || current.sessionId !== next.sessionId && !portableEntry(next.file))) return {};
  return readErrors(next, previous, null, accepted);
}
function deferredRead(doc, active) {
  return keepReadError(doc, active) ?? { file: doc.file, deferred: true, code: "readPending" };
}
function canResumeEntry(doc, file, error) {
  return targetsDoc(doc, file) && !keepReadError(doc, error) && doc.file.status === file.status && doc.file.size === file.size;
}
function fileReadPlan(doc, file, error, search) {
  if (search || !targetsDoc(doc, file)) return { action: "open", file, search };
  if (canResumeEntry(doc, file, error)) return { action: "resume" };
  return changed(doc) ? { action: "verify", doc } : { action: "refresh", file: doc.file };
}
var readReason = (code) => code === "STALE_VERSION" ? "readChanged" : code;
function retryReadPlan(doc, error) {
  if (!error?.file || (error.verify || error.refresh || error.deferred) && !targetsDoc(doc, error.file)) return null;
  const label = error.deferred ? "notVerified" : error.verify ? "verifyFailed" : error.refresh ? "refreshFailed" : "openFailed";
  return { ...fileReadPlan(doc, error.file, error, error.search), label, reason: readReason(error.code) };
}
function readRecovery(doc, listing, issue, failure) {
  const plan = retryReadPlan(doc, failure);
  if (!plan && (!doc?.file || !issue || issue === "sessionChanged")) return null;
  const file = plan ? failure.file : doc.file;
  const { group, entry } = targetEntry(file, listing);
  const scope = retryScope(file, listing, plan ? failure.code : void 0);
  const retry = plan ?? fileReadPlan(doc, file, { file });
  const reason = readReason(failure?.deferred && issue && scope !== "file" ? issue : plan?.reason ?? (scope === "file" ? entry.reason || "IO_ERROR" : issue));
  const label = plan?.label ?? "entryUnavailable";
  const action = scope === "file" ? { open: "retryOpen", refresh: "retryRefresh", verify: "retryVerify" }[retry.action] : { refresh: "refreshPanel", project: "retryProject", wait: "loading" }[scope];
  const project = file.workspaceId && (file.workspaceTitle || group?.title || group?.path || file.workspaceId);
  return { retry, scope, action, label, reason, file, project };
}

// ui/drafts.js
var MAX_DRAFTS = 8;
var draftKey = (doc) => doc.kind === "rules" ? "rules" : pathKey(doc.file.path);
var positionKey = (doc) => doc?.kind === "rules" ? `rules:${doc.selected}` : doc && draftKey(doc);
function sameDraft(a, b) {
  if (a.kind !== b.kind || a.proposal !== b.proposal || a.proposedIn !== b.proposedIn) return false;
  if (a.kind === "rules") return a.revision === b.revision && exactRules(a.base, b.base) && exactRules(a.rules, b.rules);
  return a.text === b.text && sameVersion(a.file, b.file);
}
async function readComparison(doc, sessionId, call) {
  if (sessionId === void 0) throw { code: "SESSION_UNAVAILABLE" };
  if (doc.kind === "rules") {
    const value2 = await call("list", { sessionId });
    if (!validRuleSnapshot(value2) || value2.revision === doc.revision && !exactRules(value2.rules, doc.base)) {
      throw { code: "SNAPSHOT_INVALID" };
    }
    if (value2.revision < doc.revision) throw { code: "STORAGE_FAILED" };
    return ruleSnapshot(value2);
  }
  const file = doc.file;
  if (!file.workspaceId && file.scope === "project" && doc.sessionId !== sessionId) throw { code: "sessionChanged" };
  const value = await call(fileEndpoint("read", file), fileTarget(file, sessionId));
  if (!value || !matchesEntry(file, value)) throw { code: "INVALID_FILE" };
  if (!validFileSnapshot(value) || typeof file.text === "string" && value.version === file.version && !sameVersion(file, value)) {
    throw { code: "SNAPSHOT_INVALID" };
  }
  return value;
}
function listingTarget(shelf, listing, active = shelf.last()) {
  if (active?.file) return shelf.get(active) ?? active;
  return shelf.entries.get("rules") ?? rulesDoc(listing, active?.selected);
}
function forReuse(doc, sessionId) {
  if (doc?.kind !== "file" || sessionId === void 0 || doc.sessionId === sessionId) return doc;
  return portableEntry(doc.file) ? { ...doc, sessionId } : doc;
}
function keepReuse(mode, doc, next) {
  return mode === "reuse" && !!doc?.file && !!next.file && doc.editing && next.editing && doc.sessionId === next.sessionId && sameEntry(doc.file, next.file) && sameDraft(doc, next);
}
function reuseReadGuard(mode, doc, next, onlyUndo, intent) {
  if (!onlyUndo || mode !== "reuse" || intent === "leaveReuse" || !doc?.file || !next.file || doc.sessionId !== next.sessionId || draftKey(doc) !== draftKey(next)) return null;
  if (!sameVersion(doc.file, next.file)) return "reuseVersionChanged";
  if (!sameEntry(doc.file, next.file)) return "reuseOpenUndo";
  if (!keepReuse(mode, doc, next)) return "reuseVersionChanged";
  return intent === "refresh" ? null : "reuseOpenUndo";
}
function reuseExitPlan(tab, onlyUndo, versionChanged, explicitReturn) {
  if (tab === "reuse" || !onlyUndo) return "switch";
  if (!explicitReturn || tab !== "edit") return "protect";
  return versionChanged ? "reload" : "switch";
}
async function openEntry(shelf, file, sessionId, call) {
  const entry = fileSelector(file);
  const value = await readComparison({ kind: "file", file: entry, sessionId }, sessionId, call);
  const draft = shelf.get({ file: value });
  if (draft && draft.file.version === value.version && !sameVersion(draft.file, value)) throw { code: "SNAPSHOT_INVALID" };
  const next = draft ? viaEntry(draft, value, sessionId) : fileDoc(value, sessionId);
  return { value, next, issue: draft ? shelf.issue(next, value) : null };
}
async function reloadComparison(doc, compared, sessionId, call, keepResult = false) {
  const fresh = await readComparison(doc, sessionId, call);
  if (doc.kind === "rules" && fresh.revision < compared.revision) throw { code: "STORAGE_FAILED" };
  const rules = doc.kind === "rules";
  const sameId = rules ? fresh.revision === compared.revision : fresh.version === compared.version;
  const identical = rules ? exactRules(fresh.rules, compared.rules) : sameVersion(fresh, compared);
  if (sameId && !identical) throw { code: "SNAPSHOT_INVALID" };
  if (keepResult && !sameId) throw { code: "mergeAdvanced" };
  return { fresh, next: doc.kind === "rules" ? rulesDoc(fresh, doc.selected) : fileDoc(fresh, sessionId) };
}
function createDrafts() {
  const entries = /* @__PURE__ */ new Map(), positions = /* @__PURE__ */ new Map(), merges = /* @__PURE__ */ new Map();
  function forget(doc) {
    const key = draftKey(doc);
    if (entries.get(key) !== doc) return false;
    entries.delete(key);
    merges.delete(key);
    if (key === "rules") {
      for (const name of positions.keys()) if (name.startsWith("rules:")) positions.delete(name);
    } else positions.delete(key);
    return true;
  }
  function paused(doc, comparison) {
    const saved = merges.get(draftKey(doc));
    if (!saved || !sameDraft(saved.doc, doc)) return null;
    const { latest, state } = saved;
    if (doc.kind === "rules") {
      if (comparison && (latest.revision !== comparison.revision || !exactRules(latest.rules, comparison.rules))) return null;
      return { latest, state };
    }
    if (comparison && (!sameEntry(doc.file, comparison) || !sameVersion(latest, comparison))) return null;
    const { id, scope, path, directory, workspaceId, workspaceTitle } = doc.file;
    return { latest: { ...latest, id, scope, path, directory, workspaceId, workspaceTitle }, state };
  }
  return {
    entries,
    positions,
    forget,
    paused,
    // Retain the exact comparison snapshot, never replay hunk indexes on a new version.
    pause(doc, latest, state) {
      const key = draftKey(doc);
      if (entries.get(key) !== doc) return;
      if (doc.kind === "rules") merges.set(key, { doc, latest: ruleSnapshot(latest), state: { choices: state.choices } });
      else if (sameEntry(doc.file, latest)) merges.set(key, { doc, latest, state });
    },
    issue(doc, fresh) {
      if (doc.kind === "file" && !sameEntry(doc.file, fresh)) return "INVALID_FILE";
      if (!paused(doc)) return restoreIssue(doc, fresh);
      return paused(doc, fresh) ? null : "mergeAdvanced";
    },
    finish(doc) {
      const key = draftKey(doc);
      if (entries.get(key) === doc) merges.delete(key);
    },
    get: (doc) => entries.get(draftKey(doc)),
    last: () => Array.from(entries.values()).at(-1),
    track(doc) {
      const key = draftKey(doc);
      if (!changed(doc)) {
        if (entries.has(key)) forget(entries.get(key));
        return true;
      }
      if (entries.size >= MAX_DRAFTS && !entries.has(key)) return false;
      if (merges.has(key) && !sameDraft(merges.get(key).doc, doc)) merges.delete(key);
      entries.delete(key);
      entries.set(key, doc);
      return true;
    },
    remember(doc, element) {
      if (!doc || element.id !== "dpm-text") return;
      const key = positionKey(doc);
      positions.delete(key);
      positions.set(key, { start: element.selectionStart, end: element.selectionEnd, top: element.scrollTop });
      if (positions.size > 256) positions.delete(positions.keys().next().value);
    },
    clear() {
      entries.clear();
      positions.clear();
      merges.clear();
    }
  };
}
function viaEntry(draft, file, sessionId) {
  if (pathKey(draft.file.path) !== pathKey(file.path)) throw { code: "INVALID_FILE" };
  const { id, scope, path, directory, workspaceId, workspaceTitle } = file;
  return { ...draft, sessionId, file: { ...draft.file, id, scope, path, directory, workspaceId, workspaceTitle } };
}
function guardDrafts(shelf, event) {
  if (!shelf.entries.size) return;
  event.preventDefault();
  event.returnValue = "";
}
function restoreIssue(doc, latest) {
  if (doc.kind === "rules") return doc.revision === latest.revision && exactRules(doc.base, latest.rules) ? null : "STALE_RULES";
  if (draftKey(doc) !== pathKey(latest.path) || doc.file.id !== latest.id || doc.file.workspaceId !== latest.workspaceId) return "INVALID_FILE";
  return sameVersion(doc.file, latest) ? null : "STALE_VERSION";
}

// ui/components.jsx
var paths = {
  prompt: "M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 3v-3.25A2 2 0 0 1 3 16V6a2 2 0 0 1 2-2Z M7 8l3 3-3 3m6 0h4",
  add: "M5 12h14M12 5v14",
  refresh: "M20 10a8 8 0 1 0-1.8 7M20 4v6h-6",
  file: "M13 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9l-6-6Zm0 0v6h6M9 13h6m-6 4h4",
  up: "m6 15 6-6 6 6",
  down: "m6 9 6 6 6-6",
  back: "m14 6-6 6 6 6",
  remove: "M4 6h16m-11 0V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7",
  eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Zm13 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z",
  folder: "M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z",
  search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Zm-2.3 5.3 5.3 5.3",
  right: "m9 6 6 6-6 6"
};
function Icon({ name = "prompt", size = 16 }) {
  return /* @__PURE__ */ import_react5.default.createElement(
    "svg",
    {
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.8",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true"
    },
    /* @__PURE__ */ import_react5.default.createElement("path", { d: paths[name] })
  );
}
function Button({ icon, children, label, variant = "", ...rest }) {
  return /* @__PURE__ */ import_react5.default.createElement("button", { type: "button", className: "dpm-button " + variant, "aria-label": label, title: label, ...rest }, icon && /* @__PURE__ */ import_react5.default.createElement(Icon, { name: icon }), children);
}
function FileRows({ files, group, t, selected, selectFile }) {
  const nested = group && group.projectRoot !== group.path;
  return files.map((file, i) => {
    const relative = nested && file.directory.slice(group.projectRoot.length).replace(/^[\\/]/, "");
    return /* @__PURE__ */ import_react5.default.createElement(import_react5.default.Fragment, { key: file.id }, nested && file.directory !== files[i - 1]?.directory && /* @__PURE__ */ import_react5.default.createElement("div", { className: "dpm-folder", title: file.directory }, /* @__PURE__ */ import_react5.default.createElement(Icon, { name: "folder", size: 14 }), /* @__PURE__ */ import_react5.default.createElement("span", null, relative || leaf(file.directory))), /* @__PURE__ */ import_react5.default.createElement(
      "button",
      {
        type: "button",
        className: "dpm-row dpm-file-row",
        title: file.path + (file.reason ? " · " + t(file.reason) : ""),
        "aria-pressed": selected === file.id,
        onClick: () => selectFile(file)
      },
      /* @__PURE__ */ import_react5.default.createElement(Icon, { name: "file" }),
      /* @__PURE__ */ import_react5.default.createElement("span", { className: "dpm-name" }, group ? "" : leaf(file.directory) + "/", file.name),
      /* @__PURE__ */ import_react5.default.createElement("small", { className: file.status }, t(file.status))
    ));
  });
}
function Projects({ t, listing, selected, selectFile, retryProject, drafts }) {
  const [query, setQuery] = import_react5.default.useState("");
  const [status, setStatus] = import_react5.default.useState("all");
  const [sort, setSort] = import_react5.default.useState("name");
  const [overrides, setOverrides] = import_react5.default.useState({});
  const groups = import_react5.default.useMemo(() => projectGroups(listing), [listing]);
  const signature = JSON.stringify([...drafts.keys()].sort());
  const visible2 = import_react5.default.useMemo(() => visibleGroups(groups, query, status, sort, drafts), [groups, query, status, sort, signature]);
  const filtering = !!query.trim() || status !== "all";
  const loading = listing.indexPending || groups.some((group) => group.pending);
  const expanded = (group) => overrides[group.key] ?? (filtering || group.current || group.files.some((f) => f.id === selected));
  const expandable = visible2.filter((group) => !group.projectIssue && group.files.length);
  const allOpen = expandable.every(expanded);
  function toggleAll() {
    setOverrides(Object.fromEntries(expandable.map((group) => [group.key, !allOpen])));
  }
  return /* @__PURE__ */ import_react5.default.createElement("section", { className: "dpm-group dpm-projects" }, /* @__PURE__ */ import_react5.default.createElement("h3", null, t("projects"), /* @__PURE__ */ import_react5.default.createElement("span", { "aria-live": "polite" }, filtering ? `${visible2.length} / ${groups.length}` : groups.length)), /* @__PURE__ */ import_react5.default.createElement("div", { className: "dpm-search" }, /* @__PURE__ */ import_react5.default.createElement(Icon, { name: "search", size: 15 }), /* @__PURE__ */ import_react5.default.createElement(
    "input",
    {
      type: "search",
      placeholder: t("searchProjects"),
      "aria-label": t("searchProjects"),
      value: query,
      onChange: (event) => {
        setQuery(event.target.value);
        setOverrides({});
      }
    }
  )), /* @__PURE__ */ import_react5.default.createElement("div", { className: "dpm-project-options" }, /* @__PURE__ */ import_react5.default.createElement("select", { "aria-label": t("filterStatus"), value: status, onChange: (e) => {
    setStatus(e.target.value);
    setOverrides({});
  } }, ["all", "exists", "missing", "unavailable", "dirty"].map((key) => /* @__PURE__ */ import_react5.default.createElement("option", { value: key, key }, t(key)))), /* @__PURE__ */ import_react5.default.createElement("select", { "aria-label": t("sortBy"), value: sort, onChange: (e) => setSort(e.target.value) }, /* @__PURE__ */ import_react5.default.createElement("option", { value: "name" }, t("byName")), /* @__PURE__ */ import_react5.default.createElement("option", { value: "count" }, t("byCount"))), expandable.length > 0 && /* @__PURE__ */ import_react5.default.createElement("button", { type: "button", onClick: toggleAll }, t(allOpen ? "collapseAll" : "expandAll"))), loading && /* @__PURE__ */ import_react5.default.createElement("p", { role: "status" }, t("loadingProjects")), listing.registryError && /* @__PURE__ */ import_react5.default.createElement("p", { role: "alert", className: "dpm-red" }, t("registryError")), listing.projectIssue === "remote" && /* @__PURE__ */ import_react5.default.createElement("p", null, t("project-remote")), visible2.map((group) => {
    const open = expanded(group) && !group.projectIssue && group.files.length > 0;
    const active = group.files.some((file) => file.id === selected);
    return /* @__PURE__ */ import_react5.default.createElement("div", { key: group.key, className: "dpm-project" }, /* @__PURE__ */ import_react5.default.createElement(
      "button",
      {
        type: "button",
        className: "dpm-project-toggle",
        title: `${group.title}
${group.path}`,
        "aria-expanded": open,
        "data-selected": active,
        disabled: !!group.projectIssue || !group.files.length,
        onClick: () => setOverrides({ ...overrides, [group.key]: !open })
      },
      /* @__PURE__ */ import_react5.default.createElement(Icon, { size: 14, name: open ? "down" : "right" }),
      /* @__PURE__ */ import_react5.default.createElement("span", { className: "dpm-project-heading" }, /* @__PURE__ */ import_react5.default.createElement("span", { className: "dpm-project-name" }, group.title || leaf(group.path)), group.current && /* @__PURE__ */ import_react5.default.createElement("small", null, t(group.sessionOnly ? "sessionEntry" : "current"))),
      /* @__PURE__ */ import_react5.default.createElement("small", { className: group.projectIssue || group.retry || status === "unavailable" ? "unavailable" : group.count ? "exists" : "" }, group.pending ? t("loading") : group.retry ? t("projectReadFailed") : group.projectIssue ? t("unavailable") : status === "unavailable" ? t("unavailableCount", { count: group.files.length }) : t("existingCount", { count: group.count })),
      /* @__PURE__ */ import_react5.default.createElement("span", { className: "dpm-project-path", dir: "rtl" }, /* @__PURE__ */ import_react5.default.createElement("bdi", { dir: "ltr" }, group.path))
    ), group.scopeChanged ? /* @__PURE__ */ import_react5.default.createElement("p", null, t("projectMoved")) : group.workspaceId && !group.pending && (group.retry || group.projectIssue || group.files.some((f) => f.status === "unavailable")) && /* @__PURE__ */ import_react5.default.createElement(Button, { onClick: () => retryProject(group.workspaceId) }, t("retryProject")), open && /* @__PURE__ */ import_react5.default.createElement("div", { className: "dpm-project-files" }, /* @__PURE__ */ import_react5.default.createElement(FileRows, { ...{ group, selected, selectFile, t }, files: group.files })));
  }), !visible2.length && !listing.registryError && !loading && /* @__PURE__ */ import_react5.default.createElement("p", null, t(groups.length ? "noMatches" : "noProjects")), groups.length > 0 && /* @__PURE__ */ import_react5.default.createElement("p", { className: "dpm-hint" }, t("projectHint")));
}
function Library({ t, listing, doc, select, selectFile, add, ruleDraft, mergingRules, editRules, locateProblem, drafts, isMerging, resume, retryProject, call, onHit, onScopeChange, currentHit }) {
  return /* @__PURE__ */ import_react5.default.createElement("nav", { className: "dpm-library", "aria-label": t("title") }, !!drafts.size && /* @__PURE__ */ import_react5.default.createElement("section", { className: "dpm-group" }, /* @__PURE__ */ import_react5.default.createElement("h3", null, t("dirty"), /* @__PURE__ */ import_react5.default.createElement("span", null, drafts.size, " / ", MAX_DRAFTS)), Array.from(drafts, ([key, draft]) => /* @__PURE__ */ import_react5.default.createElement(
    "button",
    {
      type: "button",
      key,
      className: "dpm-row dpm-draft-row",
      "aria-pressed": key === draftKey(doc),
      title: draft.file?.path ?? t("rules"),
      onClick: () => resume(draft)
    },
    /* @__PURE__ */ import_react5.default.createElement(Icon, { name: draft.file ? "file" : "prompt" }),
    /* @__PURE__ */ import_react5.default.createElement("span", { className: "dpm-name", dir: "rtl" }, /* @__PURE__ */ import_react5.default.createElement("bdi", { dir: "ltr" }, draft.file?.path ?? t("rules"))),
    isMerging(draft) && /* @__PURE__ */ import_react5.default.createElement("small", null, t("mergeInProgress"))
  )), /* @__PURE__ */ import_react5.default.createElement("p", null, t("draftNote"))), /* @__PURE__ */ import_react5.default.createElement(RuleList, { ...{ t, select, add, mergingRules, locateProblem }, active: doc.kind === "rules", rulesDoc: ruleDraft, onChange: editRules }), /* @__PURE__ */ import_react5.default.createElement("section", { className: "dpm-group" }, /* @__PURE__ */ import_react5.default.createElement("h3", null, t("global")), /* @__PURE__ */ import_react5.default.createElement(FileRows, { t, files: listing.files.filter((file) => file.scope === "global"), selected: doc.file?.id, selectFile })), /* @__PURE__ */ import_react5.default.createElement(ProjectSearch, { ...{ t, listing, call, onHit, onScopeChange, currentHit } }), /* @__PURE__ */ import_react5.default.createElement(Projects, { ...{ t, listing, selectFile, drafts, retryProject }, selected: doc.file?.id }));
}
function validation(field, invalid) {
  return field === invalid ? { "aria-invalid": true, "aria-describedby": "dpm-error" } : {};
}
function RuleEditor({ t, doc, update, add, confirm, invalid }) {
  const history = import_react5.default.useRef(null);
  const index = doc.rules.findIndex((r) => r.id === doc.selected);
  const rule = doc.rules[index];
  if (!rule) return /* @__PURE__ */ import_react5.default.createElement("div", { className: "dpm-empty" }, /* @__PURE__ */ import_react5.default.createElement("div", { className: "dpm-mark" }, /* @__PURE__ */ import_react5.default.createElement(Icon, { size: 28 })), /* @__PURE__ */ import_react5.default.createElement("h2", null, t("empty")), /* @__PURE__ */ import_react5.default.createElement("p", null, t(doc.base.length ? "noRulesLeft" : "intro")), /* @__PURE__ */ import_react5.default.createElement(Button, { variant: "primary", icon: "add", onClick: add }, t("first")), !doc.base.length && /* @__PURE__ */ import_react5.default.createElement("p", null, t("emptyFiles")));
  const change = (patch) => update({ ...doc, rules: doc.rules.map((r) => r === rule ? { ...r, ...patch } : r) });
  const reorder = (by) => update({ ...doc, rules: move(doc.rules, index, by) });
  function remove() {
    confirm(t("removeQ", { position: index + 1, name: rule.name || t("unnamed") }), t("remove"), () => {
      const rules = doc.rules.filter((r) => r !== rule);
      update({ ...doc, rules, selected: (rules[index] ?? rules.at(-1))?.id ?? null });
    });
  }
  return /* @__PURE__ */ import_react5.default.createElement("div", { className: "dpm-form" }, /* @__PURE__ */ import_react5.default.createElement("div", { className: "dpm-line" }, /* @__PURE__ */ import_react5.default.createElement("label", { htmlFor: "dpm-name" }, t("ruleName")), /* @__PURE__ */ import_react5.default.createElement("span", { className: "dpm-flex" }), /* @__PURE__ */ import_react5.default.createElement(
    "button",
    {
      type: "button",
      role: "switch",
      "aria-checked": rule.enabled,
      className: "dpm-toggle",
      onClick: () => change({ enabled: !rule.enabled })
    },
    t(rule.enabled ? "on" : "off"),
    /* @__PURE__ */ import_react5.default.createElement("span", null)
  ), /* @__PURE__ */ import_react5.default.createElement(Button, { label: t("up"), icon: "up", disabled: !index, onClick: () => reorder(-1) }), /* @__PURE__ */ import_react5.default.createElement(Button, { label: t("down"), icon: "down", disabled: index === doc.rules.length - 1, onClick: () => reorder(1) }), /* @__PURE__ */ import_react5.default.createElement(Button, { label: t("remove"), icon: "remove", variant: "danger-icon", onClick: remove })), /* @__PURE__ */ import_react5.default.createElement(
    "input",
    {
      id: "dpm-name",
      type: "text",
      value: rule.name,
      autoFocus: !rule.name,
      ...validation("name", invalid),
      placeholder: t("nameHint"),
      onChange: (event) => change({ name: event.target.value })
    }
  ), /* @__PURE__ */ import_react5.default.createElement("label", { htmlFor: "dpm-text" }, t("ruleBody")), /* @__PURE__ */ import_react5.default.createElement(
    "textarea",
    {
      id: "dpm-text",
      value: ruleTextView(rule.text),
      spellCheck: false,
      placeholder: t("ruleHint"),
      ...validation("text", invalid),
      onChange: (event) => {
        const { value, selectionEnd } = event.currentTarget;
        const result = editRuleInput(history.current, doc, rule, value, selectionEnd, event.nativeEvent?.inputType);
        if (change({ text: result.text })) history.current = result.history;
      }
    }
  ), /* @__PURE__ */ import_react5.default.createElement("small", null, t("chars", { n: rule.text.length })));
}
function FileEditor({ t, doc, update, invalid }) {
  if (!doc.editing) return /* @__PURE__ */ import_react5.default.createElement("div", { className: "dpm-empty" }, /* @__PURE__ */ import_react5.default.createElement(Icon, { name: "file", size: 30 }), /* @__PURE__ */ import_react5.default.createElement("h2", null, t("missing")), /* @__PURE__ */ import_react5.default.createElement("p", null, t("missingNote")), /* @__PURE__ */ import_react5.default.createElement(Button, { variant: "primary", icon: "add", onClick: () => update({ ...doc, editing: true }) }, t("create")));
  return /* @__PURE__ */ import_react5.default.createElement("div", { className: "dpm-form" }, /* @__PURE__ */ import_react5.default.createElement("label", { htmlFor: "dpm-text" }, t("fileBody")), /* @__PURE__ */ import_react5.default.createElement(
    "textarea",
    {
      id: "dpm-text",
      spellCheck: false,
      autoFocus: doc.file.version === null,
      value: doc.text,
      ...validation("text", invalid),
      placeholder: t("fileHint"),
      onChange: (event) => update({ ...doc, text: event.target.value })
    }
  ), /* @__PURE__ */ import_react5.default.createElement("small", null, t("chars", { n: doc.text.length })));
}
function PromptPreview({ rules, t }) {
  const { active } = summary(rules);
  return /* @__PURE__ */ import_react5.default.createElement("div", { className: "dpm-form" }, /* @__PURE__ */ import_react5.default.createElement("p", null, t("previewNote")), /* @__PURE__ */ import_react5.default.createElement(PagedText, { label: t("preview"), text: active || t("previewEmpty"), markEnd: false, t }));
}
function RuleChange({ item: { from, to }, label, first, conflict, suggestion, t }) {
  const [show, setShow] = import_react5.default.useState(false);
  const heading = (r) => `${r.position}. [${t(r.enabled ? "on" : "off")}] ${displayName(r.name, show) || t("unnamed")}`;
  return /* @__PURE__ */ import_react5.default.createElement("section", null, /* @__PURE__ */ import_react5.default.createElement("h3", { tabIndex: -1, "data-first-removal": first || void 0 }, label), from && /* @__PURE__ */ import_react5.default.createElement("div", { className: "dpm-red" }, "− ", /* @__PURE__ */ import_react5.default.createElement("bdi", null, heading(from))), to && /* @__PURE__ */ import_react5.default.createElement("div", { className: "dpm-green" }, "＋ ", /* @__PURE__ */ import_react5.default.createElement("bdi", null, heading(to))), from?.text !== to?.text ? /* @__PURE__ */ import_react5.default.createElement(
    TextDifference,
    {
      before: from?.text ?? "",
      after: to?.text ?? "",
      marks: { show, setShow },
      ...{ label, conflict, suggestion, t }
    }
  ) : /* @__PURE__ */ import_react5.default.createElement(import_react5.default.Fragment, null, /* @__PURE__ */ import_react5.default.createElement("small", null, t("reviewUnchangedText")), /* @__PURE__ */ import_react5.default.createElement("div", { className: "dpm-line" }, /* @__PURE__ */ import_react5.default.createElement(WhitespaceToggle, { rules: true, ...{ show, setShow, t } })), /* @__PURE__ */ import_react5.default.createElement(PagedText, { label: `${label} · ${t("ruleBody")}`, text: to.text, rule: true, markEnd: show, ...{ show, t } })));
}
function Difference({ doc, latest, suggestion = false, t }) {
  if (doc.kind === "file" && doc.editing && (latest ?? doc.file).version === null && doc.text === "") {
    return /* @__PURE__ */ import_react5.default.createElement("div", { className: "dpm-empty" }, t("emptyFile"));
  }
  const key = reviewKey(doc, latest);
  const labels2 = { conflict: !!latest, suggestion, t };
  if (doc.kind === "file") return /* @__PURE__ */ import_react5.default.createElement(TextDifference, { key, before: latest?.text ?? doc.file.text, after: doc.text, ...labels2 });
  return /* @__PURE__ */ import_react5.default.createElement(RuleDifference, { key, before: latest?.rules ?? doc.base, after: doc.rules, ...labels2 });
}
function RuleDifference({ before, after, t, conflict, suggestion }) {
  const { pages, counts, firstRemoval } = import_react5.default.useMemo(() => ruleReview(before, after), [before, after]);
  const [position, setPosition] = import_react5.default.useState(null);
  const list = import_react5.default.useRef(null);
  const current = position?.pages === pages ? position.index : 0;
  const page = pages[current];
  import_react5.default.useLayoutEffect(() => {
    if (position?.pages === pages && position.locate) focusFirst(list.current, ["[data-first-removal]"], "start");
  }, [pages, position]);
  if (!page) return /* @__PURE__ */ import_react5.default.createElement("div", { className: "dpm-empty" }, t("noChanges"));
  return /* @__PURE__ */ import_react5.default.createElement(import_react5.default.Fragment, null, (pages.length > 1 || firstRemoval > 0) && /* @__PURE__ */ import_react5.default.createElement("div", { className: "dpm-rule-pages" }, /* @__PURE__ */ import_react5.default.createElement("div", { className: "dpm-line" }, /* @__PURE__ */ import_react5.default.createElement("strong", { role: "status", "aria-atomic": "true" }, t("reviewRange", { from: page.from, to: page.to, total: page.total })), /* @__PURE__ */ import_react5.default.createElement("small", null, t("reviewCounts", counts)), firstRemoval > 0 && /* @__PURE__ */ import_react5.default.createElement(Button, { onClick: () => setPosition({ pages, index: Math.floor(firstRemoval / RULE_PAGE_SIZE), locate: true }) }, t("reviewFirstRemoval"))), pages.length > 1 && /* @__PURE__ */ import_react5.default.createElement(import_react5.default.Fragment, null, /* @__PURE__ */ import_react5.default.createElement(PageControls, { ...{ pages, current, t }, setPage: (index) => setPosition({ pages, index }), label: t("reviewRules") }), /* @__PURE__ */ import_react5.default.createElement("small", null, t(suggestion ? "reviewAllSuggested" : "reviewAllRules")))), /* @__PURE__ */ import_react5.default.createElement("div", { key: current, ref: list, className: "dpm-rule-diffs" }, page.items.map((item, i) => /* @__PURE__ */ import_react5.default.createElement(
    RuleChange,
    {
      key: item.id,
      first: page.from + i - 1 === firstRemoval,
      label: t("reviewItem", { index: page.from + i, type: t(item.type) }),
      ...{ item, conflict, suggestion, t }
    }
  ))));
}

// ui/merge.js
var mergeLabels = {
  mergePaused: ["已恢复上次对比时的版本和选择。生成草稿后仍需重新检查。", "Restored the versions and choices from your last comparison. Review the resulting draft again before saving."],
  mergeSnapshot: ["对比时的版本", "Compared version"],
  mergeAdvanced: ["对比后又有修改。可将改动生成草稿再与新版对比，或取消合并后重新对比。", "The saved version changed again. Create a draft with your changes and compare again, or cancel this merge and start a fresh comparison."],
  mergeResume: ["继续处理规则合并", "Resume rule merge"],
  mergeInProgress: ["合并中", "Merging"],
  mergeHit: ["已恢复此文件的合并。完成或取消合并后，再点搜索结果定位。", "File merge restored. Finish or cancel the merge, then select the search result again to jump to it."],
  mergeAdopt: ["采用对比版本", "Use compared version"],
  mergeSame: ["合并结果与对比版本一致，无需写入。采用后将放弃原草稿和合并选择。", "The result matches the compared version. No write is needed. Using it discards the original draft and merge choices."],
  mergeBlocked: ["无法确认对比版本仍有效，暂不能采用。草稿和合并选择已保留，可取消合并后重新对比。", "The compared version cannot be confirmed. Your draft and choices are kept. Cancel the merge to compare again."],
  mergeAdoptQuestion: ["确认采用对比版本？重新核对版本成功后，将放弃原草稿、合并选择和暂存的手动编辑。", "Use the compared version? Once verified, the original draft, choices and manual edits will be discarded."],
  mergeAdopted: ["已重新核对并采用对比版本，无需保存。", "Compared version verified and loaded. No save needed."],
  mergeLocked: ["请先完成或取消合并，再新增、复制或批量修改规则。", "Finish or cancel the merge before adding, duplicating or bulk editing rules."],
  mergeReload: ["重新读取成功后，将放弃这份草稿和本次合并选择。继续？", "Discard this draft and its merge choices after successfully reloading the saved version?"],
  mergeCancelQuestion: ["放弃本次合并选择和手动编辑？原草稿会保留。", "Discard merge choices and manual edits? The original draft will be kept."],
  mergeCancel: ["取消合并", "Cancel merge"],
  mergeDrop: ["放弃合并", "Discard merge"],
  mergeBase: ["原始版本", "Original"],
  mergeDraft: ["我的草稿", "My draft"],
  mergeAccept: ["生成合并草稿", "Create merged draft"],
  mergeResult: ["合并结果预览", "Preview merged draft"],
  mergeHint: ["只生成草稿，不会写入。请继续编辑并检查后再保存。", "Creates a draft only. Edit and review it before saving."],
  mergePending: ["还有 {count} 处冲突，请逐项选择。", "Choose how to resolve each conflict ({count} left)."],
  mergeLocate: ["定位第 {index} 处", "Go to conflict {index}"],
  mergeReady: ["没有未解决的冲突", "No unresolved conflicts"],
  mergeBlank: ["（空）", "(empty)"],
  mergeActive: ["合并后启用 {count}/{total}", "Enabled after merge: {count}/{total}"],
  mergeAbsent: ["（不存在）", "(absent)"],
  mergeEnabled: ["启用状态", "Enabled state"],
  mergeActivation: ["启用状态与正文", "Enabled state and rule text"],
  mergeActivationHint: [
    "启用状态和正文一起选，名称和顺序单独合并。显示空白标记可区分 \\r、\\n 和 \\r\\n。",
    "Choose state and text together. Name and order merge separately. Show whitespace to see \\r, \\n and \\r\\n."
  ],
  mergeCompared: ["对比版", "Compared"],
  mergeRemove: ["删除与修改冲突", "Deletion vs. change"],
  mergeOrder: ["规则顺序", "Rule order"],
  mergeOrderHint: [
    "这里只选顺序，列出全部候选。已选删除的规则不会出现在结果中。改选保留或启用状态后，请重新确认顺序。",
    "Choose the order only. All candidates are listed, but removed rules stay out of the result. Confirm the order again if you change which rules to keep or enable."
  ],
  mergeRange: ["原文第 {from}–{to} 行", "Original lines {from}–{to}"],
  mergeInsert: ["原文第 {line} 行之前插入", "Insertion before original line {line}"],
  mergeManual: ["手动编辑", "Edit manually"],
  mergeWhole: ["内容过大或无法可靠定位改动，请手动合并全文。", "Too large or ambiguous for a reliable merge. Merge the full text manually."],
  mergeManualNote: ["请编辑下方内容，注意保留需要的换行；如无需改动，请直接选择版本。", "Edit the text below, including line breaks. To keep a version unchanged, choose it above."],
  mergeCreated: ["文件已在别处创建，请核对全文。", "This file was created elsewhere. Review the entire text."],
  mergeDeleted: ["文件已在别处删除。保留内容后保存将重新创建文件。", "This file was deleted elsewhere. Saving retained content will recreate it."]
};
function mergeDecision(merged, blockAdopt = false) {
  if (!merged) return null;
  return changed(merged) ? { label: "mergeAccept", hint: "mergeHint" } : { label: "mergeAdopt", hint: blockAdopt ? "mergeBlocked" : "mergeSame", question: "mergeAdoptQuestion" };
}
function resolved(conflict, choice) {
  return choice === "latest" || choice === "draft" || conflict.editable && typeof choice?.text === "string";
}
function mergeProgress(conflicts, choices) {
  let count = 0, first = -1;
  conflicts.forEach((conflict, i) => {
    if (resolved(conflict, choices[i])) return;
    if (!count) first = i;
    count++;
  });
  return { count, first };
}
function chooseMerge(conflicts, choices, index, value) {
  const next = { ...choices, [index]: value };
  if (choices[index] !== value && ["mergeActivation", "mergeEnabled", "mergeRemove"].includes(conflicts[index].field)) {
    const order = conflicts.findIndex((c) => c.field === "mergeOrder");
    if (order >= 0) delete next[order];
  }
  return next;
}
var fields = ["name", "text", "enabled"];
var sameField = (key, a, b) => key === "name" ? a?.name.trim() === b?.name.trim() : a?.[key] === b?.[key];
var equalOrder = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);
function weave(preferred, other) {
  const ids = preferred.slice();
  let at = ids.length;
  for (let i = other.length - 1; i >= 0; i--) {
    const index = ids.indexOf(other[i]);
    if (index < 0) ids.splice(at, 0, other[i]);
    else at = index;
  }
  return ids;
}
function mergeRules(doc, latest, ask) {
  const [base, remote, draft] = [doc.base, latest.rules, doc.rules].map((list) => new Map(list.map((r2) => [r2.id, r2])));
  const rows = /* @__PURE__ */ new Map();
  for (const id of /* @__PURE__ */ new Set([...base.keys(), ...remote.keys(), ...draft.keys()])) {
    let read = function(key, field) {
      if (sameField(key, r2, d2) || sameField(key, b2, d2)) return () => r2[key];
      if (sameField(key, b2, r2)) return () => d2[key];
      return ask({ field, id, base: b2?.[key], latest: r2[key], draft: d2[key] });
    };
    const b2 = base.get(id), r2 = remote.get(id), d2 = draft.get(id);
    if (!r2 || !d2) {
      if (!r2 && !d2) continue;
      if (!b2) {
        rows.set(id, () => r2 ?? d2);
        continue;
      }
      const order2 = [...(r2 ? remote : draft).keys()];
      const ids = [...base.keys()].filter((key) => order2.includes(key));
      const moved = ids.some((key) => ids.indexOf(key) < ids.indexOf(id) !== order2.indexOf(key) < order2.indexOf(id));
      if (moved || fields.some((key) => !sameField(key, b2, r2 ?? d2))) rows.set(id, ask({ field: "mergeRemove", id, base: b2, latest: r2, draft: d2 }));
      continue;
    }
    const name = read("name", "ruleName");
    const off = r2.enabled ? d2 : r2;
    const link = r2.enabled !== d2.enabled && (!b2 ? r2.text !== d2.text : !b2.enabled && off.text !== b2.text && r2.text.trim() !== d2.text.trim());
    if (link) {
      const pair = (row) => row && { enabled: row.enabled, text: row.text };
      const body = ask({ field: "mergeActivation", id, base: pair(b2), latest: pair(r2), draft: pair(d2) });
      rows.set(id, (choices) => ({ id, name: name(choices), ...body(choices) }));
    } else {
      const text = read("text", "ruleBody"), enabled = read("enabled", "mergeEnabled");
      rows.set(id, (choices) => ({ id, name: name(choices), text: text(choices), enabled: enabled(choices) }));
    }
  }
  const [b, r, d] = [base, remote, draft].map((map) => [...map.keys()].filter((id) => rows.has(id)));
  const left = weave(r, d), right = weave(d, r);
  function canYieldOrder(ids, side, other) {
    if (!equalOrder(ids, b.filter((id) => side.has(id))) || ids.some((id) => !other.has(id))) return false;
    const active = ids.filter((id) => {
      const here = side.get(id).enabled, there = other.get(id).enabled;
      return base.get(id).enabled ? here && there : here || there;
    });
    const pos = new Map([...other.keys()].map((id, i) => [id, i]));
    return !active.some((id, i) => side.get(id).enabled && !other.get(id).enabled && active.some((peer, j) => i < j !== pos.get(id) < pos.get(peer)));
  }
  let order;
  if (equalOrder(left, right) || canYieldOrder(d, draft, remote)) order = () => left;
  else if (canYieldOrder(r, remote, draft)) order = () => right;
  else order = ask({ field: "mergeOrder", base: b, latest: left, draft: right });
  return (choices) => {
    const rules = order(choices).map((id) => rows.get(id)(choices)).filter(Boolean);
    const selected = rules.find((r2) => r2.id === doc.selected)?.id ?? rules[0]?.id ?? null;
    return { ...againstLatest(doc, latest), rules, selected };
  };
}
function edits(base, next, backwards) {
  const tokens = (list) => backwards ? list.slice().reverse() : list;
  const parts = diffArrays(tokens(base), tokens(next), { timeout: 50, maxEditLength: 512 });
  if (!parts) return null;
  let pos = 0, edit;
  const changes = [];
  for (const part of tokens(parts)) {
    if (!part.added && !part.removed) {
      pos += part.count;
      edit = null;
      continue;
    }
    if (!edit) changes.push(edit = { start: pos, end: pos, text: "" });
    if (part.removed) edit.end = pos += part.count;
    else edit.text += tokens(part.value).join("");
  }
  return changes;
}
var lines = (text) => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
function hasMove(source, changes) {
  const removed = /* @__PURE__ */ new Map();
  for (const edit of changes) for (const line of source.slice(edit.start, edit.end)) {
    if (!removed.has(line)) removed.set(line, /* @__PURE__ */ new Set());
    removed.get(line).add(edit);
  }
  return changes.some((edit) => lines(edit.text).some((line) => {
    if (removed.has(line)) return true;
    const owners = removed.get(line.endsWith("\n") ? line.slice(0, -1) : line + "\n");
    return owners && (owners.size > 1 || !owners.has(edit));
  }));
}
function mergeFile(doc, latest, ask) {
  const base = doc.file.text, draft = doc.text;
  const result = (text) => ({ ...againstLatest(doc, latest), text });
  const manual = (field) => {
    const read = ask({
      field,
      base: doc.file.version === null ? void 0 : base,
      latest: latest.version === null ? void 0 : latest.text,
      draft,
      editable: true
    });
    return (choices) => {
      const text = read(choices);
      return text === void 0 ? { ...result(""), editing: false } : result(text);
    };
  };
  if (latest.version === null && doc.file.version !== null) return manual("mergeDeleted");
  if (doc.file.version === null && latest.version !== null && draft !== latest.text) return manual("mergeCreated");
  if (base.length + latest.text.length + draft.length > 3e5) return manual("mergeWhole");
  if (latest.text === draft || latest.text === base || draft === base) return () => result(draft === base ? latest.text : draft);
  const source = lines(base), all = [];
  for (const [side, text] of [["latest", latest.text], ["draft", draft]]) {
    const next = lines(text);
    if (Math.max(source.length, next.length) > 12e3) return manual("mergeWhole");
    const changes = edits(source, next, false);
    if (!changes || JSON.stringify(changes) !== JSON.stringify(edits(source, next, true))) return manual("mergeWhole");
    if (hasMove(source, changes)) return manual("mergeWhole");
    all.push(...changes.map((change) => ({ ...change, side })));
  }
  all.sort((a, b) => a.start - b.start || a.end - b.end);
  const slice = (from, to) => source.slice(from, to).join("");
  let cursor = 0, i = 0;
  const chunks = [];
  while (i < all.length) {
    let apply2 = function(side) {
      let at = start, text = "";
      for (const e of group) if (e.side === side) {
        text += slice(at, e.start) + e.text;
        at = e.end;
      }
      return text + slice(at, end);
    };
    const { start } = all[i];
    let end = start;
    const group = [];
    const overlaps = (next) => next.start < end || next.start === end && (next.end === end || group.at(-1).start === end);
    do {
      const change = all[i++];
      end = Math.max(end, change.end);
      group.push(change);
    } while (i < all.length && overlaps(all[i]));
    const before = slice(cursor, start), original = slice(start, end), r = apply2("latest"), d = apply2("draft");
    const read = r === d || d === original ? () => r : r === original ? () => d : ask({ field: start === end ? "mergeInsert" : "mergeRange", start, end, base: original, latest: r, draft: d, editable: true });
    chunks.push((choices) => before + read(choices));
    cursor = end;
  }
  return (choices) => result(chunks.map((read) => read(choices)).join("") + slice(cursor));
}
function restoreMerge(doc, latest, saved) {
  if (!saved || doc.kind === "rules") return planMerge(doc, latest);
  return { ...saved.plan, resolve(choices) {
    const merged = saved.plan.resolve(choices);
    return merged && { ...merged, sessionId: doc.sessionId, file: latest };
  } };
}
function planMerge(doc, latest) {
  const conflicts = [];
  const blocked = (error) => ({ error, conflicts, resolve: () => null });
  if (doc.kind === "file") {
    if (["id", "workspaceId", "path"].some((key) => doc.file[key] !== latest[key])) return blocked("INVALID_FILE");
  } else if ([doc.base, latest.rules, doc.rules].some((list) => new Set(list.map((r) => r.id)).size !== list.length)) return blocked("DUPLICATE_ID");
  const ask = (conflict) => {
    const index = conflicts.push(conflict) - 1;
    return (choices) => typeof choices[index] === "string" ? conflict[choices[index]] : choices[index].text;
  };
  const build = (doc.kind === "file" ? mergeFile : mergeRules)(doc, latest, ask);
  return { conflicts, resolve(choices = []) {
    if (conflicts.some((c, i) => !resolved(c, choices[i]))) return null;
    return build(choices);
  } };
}

// ui/reuse.js
var reuseLabels = {
  reuse: ["对比复用", "Compare & reuse"],
  reuseFrom: ["来源项目或全局目录", "Source project or global files"],
  reuseChoose: ["请选择…", "Select…"],
  reuseSource: ["来源文件（只读）", "Source file (read-only)"],
  reuseReload: ["重新读取来源", "Reload source"],
  reuseTarget: ["目标草稿", "Target draft"],
  reuseEmpty: ["没有可读取的已有文件。", "No existing files are available to read."],
  reusePartial: ["部分项目或文件暂时不可用。可继续使用已列出的来源，或返回列表重试。", "Some projects or files are unavailable. Use a listed source or return to the list to retry."],
  reuseSame: ["来源和目标是同一个文件，请另选来源。", "Source and target are the same file. Choose another source."],
  reuseEqual: ["来源与当前草稿的内容相同。", "The source matches the current draft."],
  reuseBlank: ["来源没有正文，不能用于追加或替换。", "The source is blank and cannot be appended or used as a replacement."],
  reuseLost: ["来源已移除或不可用，请重新选择。", "The source was removed or is unavailable. Choose another file."],
  reuseChanged: ["来源已更改，草稿未变。请重新读取并核对差异。", "The source changed. Your draft is intact. Reload and review the changes."],
  reuseCompare: ["目标草稿 → 来源文件", "Target draft → source file"],
  reuseStats: ["新增 {add} 行，删除 {del} 行", "{add} lines added, {del} removed"],
  reuseBlankLines: ["空行：{count} 行", "Blank lines: {count}"],
  reusePosition: ["第 {index} / {total} 处差异", "Change {index} of {total}"],
  reusePrev: ["上一处差异", "Previous change"],
  reuseNext: ["下一处差异", "Next change"],
  reuseLarge: ["改为全文对照，不统计行数。长文本可分别翻页。", "Showing both versions without line counts. Long texts have separate page controls."],
  reusePage: ["第 {index} / {total} 页", "Page {index} of {total}"],
  reuseJumpPage: ["跳转到指定页", "Go to page"],
  reusePrevPage: ["上一页", "Previous page"],
  reuseNextPage: ["下一页", "Next page"],
  reuseAppend: ["追加到草稿", "Append to draft"],
  reuseReplace: ["替换草稿", "Replace draft"],
  reuseAppendBytes: ["追加后 {bytes} 字节", "After appending: {bytes} bytes"],
  reuseReplaceBytes: ["替换后 {bytes} 字节", "After replacing: {bytes} bytes"],
  reuseBudget: ["按目标文件格式计算，最多 1 MiB。", "Based on the target file format. Limit: 1 MiB."],
  reuseLong: ["追加后将超过 1 MiB，无法追加。", "Appending would exceed 1 MiB."],
  reuseReplaceLong: ["替换后将超过 1 MiB，无法替换。", "Replacing would exceed 1 MiB."],
  reuseInvalidDraft: ["目标草稿含无效字符，无法追加。请返回编辑修正。", "Cannot append to a draft with invalid characters. Return to the editor to fix the draft."],
  reuseQuestion: ["用来源全文替换目标草稿，包括尚未保存的修改？不会写入磁盘。", "Replace the entire target draft, including unsaved edits, with the source text? Neither file will be written."],
  reuseAppendDone: ["已追加到目标草稿，尚未保存。", "Appended to the target draft. Not saved."],
  reuseAlreadyAppended: ["此版本的来源文件已追加到当前草稿。", "This version of the source file is already in the draft."],
  reuseReplaceDone: ["已替换目标草稿，尚未保存。", "Replaced the target draft. Not saved."],
  reuseRestored: ["已恢复为上次读取的内容，无需保存。离开此页前可撤销。", "Restored the last read version. No save is needed. You can undo before leaving this page."],
  reuseVersionChanged: ["文件已在别处更改，未替换当前内容。点「撤销上次复用」找回原草稿并对比新版；点「返回编辑」重新读取，读取成功后将放弃撤销。", "The file changed elsewhere. Undo last reuse to recover your draft and compare, or choose Back to editor to reload. A successful reload discards undo."],
  reuseOpenUndo: ["暂未跳转。点「撤销上次复用」保留原草稿，或点「返回编辑」放弃撤销，然后再打开该项。", "Navigation paused. Undo last reuse to keep your draft, or choose Back to editor to discard undo. Then open this item again."],
  reuseEntryUndo: ["原入口暂不可用，未替换当前内容。请先点「撤销上次复用」找回草稿，再从可用入口打开同一路径。", "The original entry is unavailable. Nothing was replaced. Undo last reuse to recover your draft, then reopen the same path from an available entry."],
  reuseUndo: ["撤销上次复用", "Undo last reuse"],
  reuseUndone: ["已还原复用前的草稿。", "Previous draft restored."],
  reuseNote: ["只修改目标草稿。可在此撤销上一次复用，返回编辑后再检查和保存。", "Only the target draft changes. Undo the last reuse here, or return to the editor to review and save."],
  reuseReturn: ["返回编辑", "Back to editor"],
  returnToReuse: ["返回复用", "Back to reuse"]
};
function sameFile(a, b) {
  return a.id === b.id || pathKey(a.path) === pathKey(b.path);
}
function reuseGroups(listing, sessionId, selectedKey) {
  const global = { key: "global", files: listing.files.filter((file) => file.scope === "global" && !file.workspaceId) };
  const sessionKey = `session:${listing.cwd}`;
  return [global, ...projectGroups(listing)].flatMap((group) => {
    if (group.projectIssue) return [];
    if (group.sessionOnly || group.current && selectedKey === sessionKey) {
      if (!sessionId || listing.projectIssue) return [];
      const available = group.sessionOnly ? null : new Set(group.files.filter((file) => file.scope === "project" && file.workspaceId === group.workspaceId && file.status === "exists").map((file) => pathKey(file.path)));
      const files2 = listing.files.filter((file) => file.scope === "project" && file.workspaceId === void 0 && file.status === "exists" && (!available || available.has(pathKey(file.path))));
      if (files2.length) return [{ ...group, key: sessionKey, path: listing.cwd, workspaceId: void 0, sessionOnly: true, files: files2 }];
      if (group.sessionOnly) return [];
    }
    const files = group.files.filter((file) => file.status === "exists" && file.workspaceId === group.workspaceId && (group.key === "global" || file.scope === "project"));
    return files.length ? [{ ...group, files }] : [];
  });
}
function reuseStatus({ registryError, indexPending, workspaces = [], files }, groups) {
  if (registryError) return "registryError";
  if (indexPending || workspaces.some((item) => item.pending)) return "loadingProjects";
  const unavailable = (file) => file.status === "unavailable";
  if (files.some(unavailable) || workspaces.some((item) => item.projectIssue || item.files.some(unavailable))) return "reusePartial";
  return groups.length ? null : "reuseEmpty";
}
function reuseTargetIssue(doc, listing, sessionId) {
  if (doc?.kind !== "file" || !doc.editing || !listing) return "INVALID_FILE";
  const issue = targetIssue(doc, listing, sessionId);
  if (issue) return issue;
  const { file } = doc;
  const group = file.workspaceId ? listing.workspaces.find((g) => g.workspaceId === file.workspaceId) : listing;
  if (file.scope === "project" && (group?.projectIssue || !file.workspaceId && !sessionId)) return "INVALID_FILE";
  const entry = group?.files.find((item) => sameEntry(item, file));
  if (!entry || entry.status === "unavailable") return "INVALID_FILE";
  return entry.status === (file.version === null ? "missing" : "exists") ? null : "STALE_VERSION";
}
function sourceKey(file) {
  return file && JSON.stringify([file.workspaceId, file.scope, file.id, file.path, file.status]);
}
function textIssue(text) {
  if (typeof text !== "string" || text.includes("\0") || !text.isWellFormed()) return "INVALID_TEXT";
  return text.length > MAX_FILE_BYTES || new TextEncoder().encode(text).length > MAX_FILE_BYTES ? "TOO_LARGE" : null;
}
function createReuseReader() {
  let sequence = 0;
  return {
    cancel() {
      sequence++;
    },
    async read({ doc, listing, sessionId, groupKey, call }, id, preview) {
      const ticket = ++sequence;
      const issue = reuseTargetIssue(doc, listing, sessionId);
      if (issue) return { error: issue };
      const groups = reuseGroups(listing, sessionId, groupKey);
      const file = groups.filter((group) => groupKey === void 0 || groupKey === group.key).flatMap((group) => group.files).find((item) => item.id === id);
      if (!file || preview && !matchesEntry(file, preview)) return { error: "reuseLost" };
      if (sameFile(doc.file, file)) return { error: "reuseSame" };
      try {
        const value = await call(fileEndpoint("read", file), fileTarget(file, sessionId));
        if (sequence !== ticket) return null;
        if (!value || !matchesEntry(file, value) || value.status !== "exists" || !validVersion(value.version)) {
          return { error: "reuseLost" };
        }
        if (preview && !sameVersion(value, preview)) return { error: "reuseChanged" };
        return validFileSnapshot(value) ? { file: value } : { error: "SNAPSHOT_INVALID" };
      } catch (err) {
        if (sequence !== ticket) return null;
        const known = ["INVALID_FILE", "UNSAFE_PATH", "NOT_FILE", "TOO_LARGE", "INVALID_TEXT", "ACCESS_DENIED", "FILE_ACCESS_DENIED", "IO_ERROR", "CANCELLED"];
        return { error: err?.code === "STALE_VERSION" ? "reuseChanged" : known.includes(err?.code) ? err.code : "INTERNAL" };
      }
    }
  };
}
function appendText(before, after) {
  if (!before || before.endsWith("\n\n") || after.startsWith("\n\n")) return before + after;
  const count = Number(before.endsWith("\n")) + Number(after.startsWith("\n"));
  return before + "\n".repeat(2 - count) + after;
}
function candidate(format, text, tooLarge) {
  const { problem, size } = format ? fileInsights(format, text) : { problem: textIssue(text) };
  const issue = !problem ? null : problem === "INVALID_TEXT" ? problem : tooLarge;
  return { text: issue ? null : text, issue, size };
}
var appends = /* @__PURE__ */ Symbol("appends");
var versionKey = (file) => JSON.stringify([pathKey(file.path), file.version]);
function appendedSources(doc) {
  const state = doc?.[appends];
  if (state && state.text === doc.text && state.target === versionKey(doc.file)) return state.sources;
}
function alreadyAppended(doc, source) {
  return !!source && !!appendedSources(doc)?.has(versionKey(source));
}
function reusePlan(doc, source) {
  if (doc?.kind !== "file" || !doc.editing || source?.status !== "exists") return { issue: "INVALID_FILE" };
  if (sameFile(doc.file, source)) return { issue: "reuseSame" };
  if (doc.text === source.text) return { issue: "reuseEqual" };
  const issue = textIssue(source.text);
  if (issue) return { issue };
  if (!source.text.trim()) return { issue: "reuseBlank" };
  const replace = candidate(doc.file.format, source.text, "reuseReplaceLong");
  const append = alreadyAppended(doc, source) ? { text: null, issue: "reuseAlreadyAppended" } : doc.text.length > MAX_FILE_BYTES ? { text: null, issue: "reuseLong" } : candidate(doc.file.format, appendText(doc.text, source.text), "reuseLong");
  return {
    append: append.text,
    appendIssue: append.issue,
    appendBytes: append.size,
    replace: replace.text,
    replaceIssue: replace.issue,
    replaceBytes: replace.size
  };
}
function reuseChange(doc, source, action, confirmed = false) {
  if (action !== "append" && !(action === "replace" && confirmed === true)) return null;
  const text = reusePlan(doc, source)[action];
  if (typeof text !== "string") return null;
  const draft = { ...doc, text };
  const dirty = changed(draft);
  const after = dirty ? draft : fileDoc(doc.file, doc.sessionId);
  if (action === "append") {
    after[appends] = { target: versionKey(doc.file), text, sources: new Set(appendedSources(doc)).add(versionKey(source)) };
  } else delete after[appends];
  const notice = !dirty ? "reuseRestored" : action === "append" ? "reuseAppendDone" : "reuseReplaceDone";
  return { before: doc, after, sourceId: source.id, sourceVersion: source.version, action, notice };
}
function undoReuse(doc, change) {
  return change && change.after === doc ? change.before : null;
}
function lineCount(text) {
  if (!text) return 0;
  let count = text.endsWith("\n") ? 0 : 1;
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") count++;
  return count;
}
function reuseDifference(target, source) {
  if (target === source) return { parts: [], add: 0, del: 0, total: 0 };
  if (target.length + source.length > 3e5 || lineCount(target) + lineCount(source) > 3e4) return null;
  const parts = compare(target, source);
  if (!parts) return null;
  const result = { add: 0, del: 0, total: 0 };
  result.parts = parts.map(({ kind, text }, index) => {
    if (kind === "context") return { kind, text };
    const lines2 = lineCount(text);
    result[kind] += lines2;
    const start = index === 0 || parts[index - 1].kind === "context";
    if (start) result.total++;
    return { kind, text, hunk: result.total - 1, start, blankLines: /^[\r\n]+$/.test(text) ? lines2 : 0 };
  });
  return result;
}

// ui/i18n.js
var labels = {
  sessionEntry: ["当前会话入口", "Session only"],
  sessionBound: ["此入口绑定原会话。请核对原会话的写入权限，或在有权限的本机会话中从「所有项目」重新打开同一路径。草稿会保留。", "This entry is tied to its original session. Check its write permissions, or reopen the same path under All projects from an authorized local session. Your draft is kept."],
  ...mergeLabels,
  ...findLabels,
  ...reuseLabels,
  ...bulkLabels,
  ...insightLabels,
  ...whitespaceLabels,
  reviewShortcut: ["Ctrl / ⌘ + S 仅检查，不会保存。", "Ctrl / ⌘ + S reviews changes only. It never saves."],
  reviewReady: ["检查完成。请核对更改，确认后点击「{action}」。", "Review the changes, then select “{action}” to confirm."],
  reviewRules: ["规则变更", "Rule changes"],
  reviewRange: ["第 {from}–{to} 项，共 {total} 项变更", "Changes {from}–{to} of {total}"],
  reviewCounts: ["新增 {added} · 修改 {modified} · 仅位置变化 {shifted} · 删除 {removed}", "{added} added · {modified} modified · {shifted} position only · {removed} removed"],
  shifted: ["仅位置变化", "Position change only"],
  reviewItem: ["变更 {index} · {type}", "Change {index} · {type}"],
  reviewFirstRemoval: ["查看首个删除项", "Go to first removal"],
  reviewAllRules: ["保存会应用整组规则，不仅是本页。", "Saving applies the entire rule set, not just this page."],
  reviewAllSuggested: ["载入会将整组建议放入草稿，不仅是本页。", "Loading places the entire suggestion in the draft, not just this page."],
  reviewUnchangedText: ["正文未变", "Text unchanged"],
  PREVIEW_MISMATCH: ["检查结果不完整或与草稿不符。原稿已保留，请重新检查。", "The review was incomplete or did not match your draft. Your draft is intact. Review again."],
  SNAPSHOT_INVALID: ["读取结果不完整，或同一版本的内容不一致。未替换草稿或合并选择。请在面板内重试或刷新。", "The response was incomplete or inconsistent with the same version. Your draft and merge choices were not replaced. Retry or refresh within this panel."],
  reviewExpired: ["保存目标已变化，草稿已保留。请核对目标并重新检查。", "The save target changed. Your draft is intact. Verify the target and review again."],
  remoteFile: ["当前是远程会话。可查看本机文件、编辑草稿和对比内容；请切到有权限的本机会话，重新检查后保存。", "This session is remote. You can view local files, edit drafts and compare changes. Switch to an authorized local session and review again to save."],
  hitGone: ["文件或草稿已变更，无法确定匹配位置。请核对当前正文；重新搜索只查已保存的文件。", "The file or draft changed and the match is unclear. Check the current text. A new search only checks saved files."],
  hitMoved: ["内容与检索时不同，已在当前文本中重新定位。", "The content has changed. The match was located again in the current text."],
  nav: ["提示词", "Prompts"],
  title: ["提示词管理", "Prompt manager"],
  rules: ["系统规则", "System rules"],
  global: ["全局文件", "Global files"],
  project: ["当前项目", "Current project"],
  refresh: ["刷新", "Refresh"],
  retry: ["重试", "Retry"],
  loading: ["正在读取…", "Loading…"],
  saving: ["正在保存…", "Saving…"],
  openFailed: ["未能打开以下文件，编辑区未切换：", "Could not open this file. The editor has not switched:"],
  refreshFailed: ["上次刷新文件失败，未替换编辑区内容：", "The last refresh failed. The editor was not replaced:"],
  verifyFailed: ["上次未能核对文件版本，已保留草稿：", "Could not verify the file version. Your draft was kept:"],
  compareFailed: ["未能读取最新版，草稿已保留。", "Could not load the latest version. Your draft is intact."],
  adoptFailed: ["未能重新核对版本，草稿和合并选择已保留。", "Could not recheck the version. Your draft and merge choices are intact."],
  entryUnavailable: ["当前文件暂时无法核对：", "Cannot currently verify this file:"],
  retryOpen: ["重试打开", "Retry opening"],
  retryVerify: ["重新核对草稿", "Recheck draft"],
  retryRefresh: ["重新读取文件", "Reload file"],
  refreshPanel: ["刷新面板", "Refresh panel"],
  waitingProject: ["正在核对项目目录…", "Checking the project folder…"],
  notVerified: ["尚未核对文件版本：", "File version not checked yet:"],
  readPending: ["项目目录已就绪，请再核对文件内容。", "The folder is ready. Check the file contents before continuing."],
  readChanged: ["读取时文件发生了变化，请重试。", "The file changed while being read. Try again."],
  working: ["正在处理…", "Working…"],
  back: ["列表", "List"],
  dirty: ["未保存", "Unsaved"],
  exists: ["已有", "Exists"],
  missing: ["未创建", "Missing"],
  unavailable: ["不可用", "Unavailable"],
  projects: ["所有项目", "All projects"],
  current: ["当前", "Current"],
  searchProjects: ["搜索项目、路径或文件名", "Search projects, paths or files"],
  existingCount: ["已有 {count}", "{count} existing"],
  all: ["全部状态", "All statuses"],
  unavailableCount: ["不可用 {count}", "{count} unavailable"],
  projectReadFailed: ["登记项目读取失败", "Project read failed"],
  filterStatus: ["筛选文件状态", "Filter files by status"],
  sortBy: ["项目排序", "Sort projects"],
  byName: ["按项目名", "By name"],
  byCount: ["按已有数量", "By file count"],
  retryProject: ["重试此项目", "Retry this project"],
  loadingProjects: ["正在分批读取项目列表…", "Loading project metadata in batches…"],
  sharedFile: ["已发现 {count} 个项目共用此路径，保存会同时影响它们。", "This path is shared by {count} known projects. Saving affects all of them."],
  collapseAll: ["全部收起", "Collapse all"],
  expandAll: ["全部展开", "Expand all"],
  projectHint: ["列出 DSH 已登记的工作区和当前本地目录。", "Includes registered workspaces and the current local directory."],
  noMatches: ["没有匹配的文件，请调整搜索或筛选条件。", "No matching files. Adjust your search or filters."],
  noProjects: ["暂无项目。在 DSH 添加工作区后，点击刷新。", "No projects yet. Add a workspace in DSH and refresh."],
  registryError: ["工作区列表暂时不可用，请刷新重试。", "The workspace list is unavailable. Refresh to retry."],
  projectMoved: ["项目已移除或移动。上方是原目录，请点击面板内的「刷新」更新列表。", "Project moved or removed. The old directory is shown above. Use Refresh in this panel to update the list."],
  "project-remote": ["仅列出本机项目，不访问远程文件。", "Only local projects are listed. Remote files are not accessed."],
  workspaceChanged: ["项目已移除、路径改变或暂时不可用。已保留草稿，不能写入其他项目。", "The project was removed, moved or is unavailable. The draft is kept and cannot be saved to another project."],
  added: ["新增规则", "Added rule"],
  removed: ["删除规则", "Removed rule"],
  modified: ["修改规则", "Modified rule"],
  draftNote: ["草稿只暂存在当前窗口，关闭或重新加载后可能丢失。", "Drafts live in this window only and may be lost on close or reload."],
  DRAFT_LIMIT: ["已有 8 份草稿。请先保存或放弃其中一份，再编辑新目标。", "All eight draft slots are full. Save or discard one before editing another target."],
  close: ["关闭", "Close"],
  useProposal: ["载入为草稿", "Load as draft"],
  replaceDraft: ["用建议替换草稿", "Replace draft with suggestion"],
  reviewTarget: ["建议修改：{target}（仅预览）", "Suggested changes to {target} (preview only)"],
  reviewReplacement: ["{target}：此处对比已保存内容与 Agent 建议，未展示你的草稿。载入建议将替换该草稿。", "{target}: comparing the saved version with the agent suggestion. Your draft is not shown. Loading the suggestion will replace it."],
  agentSuggestion: ["Agent 建议", "Agent suggestion"],
  proposalUnchanged: ["建议与已保存的 {target} 一致，无需载入。现有草稿不变。", "The suggestion matches the saved version of {target}. Your draft will not change."],
  replaceProposalQ: ["用建议替换 {target} 的草稿？替换后会丢弃该草稿的合并选择和手动编辑，不会直接保存。", "Replace the draft for {target}? This discards its merge choices and manual edits without saving to storage."],
  proposalDraftChanged: ["预览后草稿或合并选择已变化，未替换。请重新查看建议。", "Your draft or merge choices changed since preview. Nothing was replaced. Review the suggestion again."],
  proposalBaseChanged: ["建议依据的原文已更新，未替换草稿。请让 Agent 读取新版后重新提出建议。", "The original has changed. Your draft is intact. Ask the agent to read the latest version and suggest changes again."],
  proposalUnavailable: ["暂时无法核对建议对应的文件，未替换草稿。请稍后重新查看建议。", "The file could not be checked. Your draft is intact. Review the suggestion again later."],
  newRule: ["新建规则", "New rule"],
  first: ["创建第一条规则", "Create your first rule"],
  unnamed: ["未命名规则", "Untitled rule"],
  empty: ["还没有自定义系统规则", "No custom system rules yet"],
  intro: ["把常用要求分成几条，按需启用。只有启用的正文会按列表顺序加入系统提示词。", "Split your preferences into rules. Only enabled text is added to the system prompt, in list order."],
  emptyFiles: ["要修改指令文件？请从「全局文件」或「所有项目」中选择。", "To edit instructions, choose a file under Global files or All projects."],
  scope: ["所有适用会话", "All eligible sessions"],
  ruleName: ["规则名称", "Rule name"],
  nameHint: ["例如：回答语言", "Example: Response language"],
  ruleBody: ["规则正文", "Rule text"],
  ruleHint: ["例如：默认使用简体中文回答，代码中的标识符保持原样。", "Example: Reply in English and preserve identifiers in code."],
  fileBody: ["文件正文", "File content"],
  fileHint: ["输入 Markdown 格式的项目或全局指令…", "Write your Markdown instructions…"],
  on: ["启用", "Enabled"],
  off: ["关闭", "Off"],
  up: ["上移", "Move up"],
  down: ["下移", "Move down"],
  remove: ["删除规则", "Delete rule"],
  removeQ: ["从草稿中删除第 {position} 条规则「{name}」？保存整组规则后才会生效。", "Remove rule {position} “{name}” from the draft? This takes effect only when you save the rule set."],
  noRulesLeft: ["保存后将移除全部自定义系统规则。", "Saving will remove all custom system rules."],
  cancel: ["取消", "Cancel"],
  discard: ["放弃更改", "Discard changes"],
  revokeAll: ["将撤回全部已启用的自定义指令。确认保存？", "Remove all active custom instructions and save?"],
  clearConfirm: ["确认清空文件内容？{path}", "Clear the contents of {path}?"],
  discardQ: ["有未保存的更改。放弃这份草稿并继续？", "Discard this unsaved draft and continue?"],
  edit: ["编辑", "Edit"],
  diff: ["更改对比", "Changes"],
  preview: ["应用预览", "Prompt preview"],
  previewNote: ["仅显示本插件启用的正文，不含规则名称、指令文件或 DSH 内置提示词。", "Only the enabled text from this plugin is shown. Names, files and built-in instructions are excluded."],
  previewEmpty: ["没有启用的正文，不会添加自定义系统提示词。", "No enabled text. No custom instructions will be added."],
  rulesNote: ["保存整组规则。已启用的正文从下次组装提示词起生效，独占提示词的预设除外。", "Saves all rules. Enabled text applies at the next prompt assembly except in exclusive presets."],
  active: ["已启用 {count}/{total}", "{count}/{total} enabled"],
  chars: ["{n} 字符", "{n} characters"],
  fileNote: ["保存会按当前会话的文件权限直接修改上方文件。", "Saving edits the file above using the current session’s file permissions."],
  defaultPolicyNote: ["未选择会话。保存会按 DSH 默认文件权限直接修改上方文件。", "No session selected. Saving edits the file above using the default DSH file permissions."],
  switchingSession: ["正在切换会话，草稿暂存于本窗口…", "Switching sessions. Drafts stay in this window…"],
  create: ["开始创建", "Start creating"],
  missingNote: ["这个位置还没有指令文件。编辑后点击「创建文件」才会写入磁盘。", "No file exists here yet. Nothing is written until you choose Create file."],
  check: ["检查更改", "Review changes"],
  apply: ["保存并应用", "Save and apply"],
  save: ["保存文件", "Save file"],
  createFile: ["创建文件", "Create file"],
  savedRules: ["已保存系统规则。", "System rules saved."],
  savedFile: ["已写入文件。当前会话可能尚未刷新。", "File saved. The current session may not have refreshed yet."],
  verifiedSave: ["已重新读取，确认保存内容与草稿一致。", "A fresh read confirmed that the saved content matches your draft."],
  SAVE_BUSY: ["上一笔保存仍在进行，本次未提交。检查结果已保留，请稍后再点保存。", "Another save is in progress. This request was not sent. Your review is intact; press Save again later."],
  UNKNOWN_SAVE: ["无法确认保存结果。草稿已保留，请重新检查；不会自动重试。", "Save not confirmed. Your draft has been kept. Review again; no automatic retries."],
  noChanges: ["没有文本变化", "No text changes"],
  emptyFile: ["将创建一个空文件。", "This will create an empty file."],
  clearFile: ["将清空此文件的全部内容。", "This will clear the entire file."],
  before: ["已保存", "Saved"],
  after: ["当前草稿", "Draft"],
  latest: ["最新版本", "Latest version"],
  newline: ["末尾无换行", "No final newline"],
  diffAdded: ["新增内容", "Added text"],
  diffRemoved: ["删除内容", "Removed text"],
  pageContinued: ["接上页同一行", "Line continued from previous page"],
  pageContinues: ["本行未完，续下页", "Line continues on next page"],
  pageBlank: ["本页仅含空白：换行 {breaks} 处，空格或制表符 {spaces} 个", "Whitespace only: {breaks} line breaks, {spaces} spaces or tabs"],
  fullComparison: ["改动较多，请分别核对两个版本。较长的内容可独立翻页。", "Review each version separately. Longer texts have independent page controls."],
  checkLatest: ["与最新版对比", "Compare with latest"],
  useLatest: ["放弃草稿，使用新版", "Discard draft and reload"],
  sessionChanged: ["会话已切换。请返回原会话，或从「所有项目」重新打开同一路径，再检查更改。草稿仍在本窗口。", "Session changed. Return to the original session or reopen the same path under All projects, then review again. The draft stays in this window."],
  proposal: ["本会话有一份 Agent 修改建议，尚未应用。", "This session has an unapplied agent suggestion."],
  viewProposal: ["查看建议", "Review suggestion"],
  dismiss: ["忽略", "Dismiss"],
  proposalDraft: ["这是 Agent 建议的草稿。请核对所有更改，再决定是否保存。", "This draft came from an agent. Check every change before saving."],
  proposalReuseUndo: ["未载入建议。要保留复用前的草稿，请点「撤销上次复用」；要放弃这份草稿，请点「返回编辑」。之后可重新查看建议。", "Suggestion not loaded. Select “Undo last reuse” to restore your previous draft, or “Back to editor” to discard it. Then review the suggestion again."],
  INVALID_REQUEST: ["内容或请求格式不正确，请检查后重试。", "Invalid input. Check your changes and retry."],
  ACCESS_DENIED: ["仅 DSH 所有者可管理提示词。请检查当前连接身份。", "Only the DSH owner can manage prompts. Check your connection identity."],
  READ_ONLY: ["当前文件权限为只读。请核对本机会话的写入权限，再检查更改。草稿仍在本窗口。", "File access is read-only. Check the local session’s write permissions and review again. The draft stays in this window."],
  OUTSIDE_WORKSPACE: ["文件在可写范围之外。请核对本机会话的工作目录和授权目录，再检查更改。草稿仍在本窗口。", "The file is outside writable directories. Check the local session’s workspace and authorized directories, then review again. The draft stays in this window."],
  SESSION_UNAVAILABLE: ["会话未激活、不可用或在远程运行。请切到已激活的本机会话，核对文件入口后重新检查。草稿仍在本窗口。", "Session inactive, unavailable or remote. Switch to an active local session, check the file entry and review again. Your draft stays in this window."],
  POLICY_UNAVAILABLE: ["无法核实文件权限，未写入。请检查会话状态，再检查更改。", "File permissions could not be verified. Nothing was written. Check the session and review again."],
  FILE_ACCESS_DENIED: ["操作系统拒绝访问。请检查文件和上级目录的权限、只读属性，以及文件是否被占用。", "The operating system denied access. Check file and parent directory permissions, read-only attributes and file locks."],
  INVALID_FILE: ["文件不在当前范围。请核对会话和目录，点击面板内的「刷新」。", "File out of scope. Check the session and directory, then use Refresh in the panel."],
  UNSAFE_PATH: ["路径包含链接或指向范围外。", "Linked or out-of-scope path."],
  NOT_FILE: ["目标不是普通文件。", "Not a regular file."],
  TOO_LARGE: ["单个文件不能超过 1 MiB。", "File exceeds 1 MiB."],
  INVALID_TEXT: ["仅支持不含空字符的有效 UTF-8 文本。", "Valid UTF-8 text without null characters is required."],
  STALE_VERSION: ["文件版本或内容已改变，请重新对照后再保存。", "The file version or content changed. Compare again before saving."],
  STALE_RULES: ["其他窗口已更改规则，草稿仍保留。", "Another window changed the rules. Your draft is intact."],
  STALE_PROPOSAL: ["建议已失效或原内容已变化，草稿未替换。请点击面板内的「刷新」重新查看。", "The suggestion expired or the original changed. Your draft was not replaced. Use Refresh in this panel to review again."],
  IO_ERROR: ["无法操作此文件，请检查路径和权限。", "File operation failed. Check the path and permissions."],
  STORAGE_FAILED: ["规则存储不可用，未确认保存成功。请重新读取。", "Rule storage is unavailable. Reload to verify the saved state."],
  RULE_NAME: ["请填写 1 至 80 个字符的单行名称。", "Enter a single-line name of 1–80 characters."],
  RULE_TEXT: ["请填写规则正文。", "Enter rule text."],
  RULE_LIMIT: ["最多 128 条规则。", "Maximum 128 rules."],
  DUPLICATE_ID: ["规则标识重复。", "Duplicate rule ID."],
  ACTIVE_LIMIT: ["启用的正文合计不能超过 64 KiB。", "Enabled text exceeds 64 KiB."],
  TOTAL_LIMIT: ["所有规则正文合计不能超过 512 KiB。", "Total rule text exceeds 512 KiB."],
  CANCELLED: ["操作已取消。", "Cancelled."],
  INTERNAL: ["无法确认操作结果。请检查连接并重新读取。", "Unable to confirm the result. Check your connection and reload."]
};
var dictionary = Object.fromEntries(["zh", "en"].map((locale, i) => [
  locale,
  Object.fromEntries(Object.entries(labels).map(([key, pair]) => [key, pair[i]]))
]));

// ui/save.js
var refusals = /* @__PURE__ */ new Set([
  "STALE_RULES",
  "STALE_VERSION",
  "INVALID_FILE",
  "ACCESS_DENIED",
  "INVALID_REQUEST",
  "INVALID_TEXT",
  "UNSAFE_PATH",
  "NOT_FILE",
  "TOO_LARGE",
  "SESSION_UNAVAILABLE",
  "POLICY_UNAVAILABLE",
  "OUTSIDE_WORKSPACE",
  "READ_ONLY",
  "FILE_ACCESS_DENIED",
  "RULE_LIMIT",
  "RULE_NAME",
  "RULE_TEXT",
  "DUPLICATE_ID",
  "TOTAL_LIMIT",
  "ACTIVE_LIMIT"
]);
function outcome(doc, value) {
  if (!value || typeof value !== "object") return "unknown";
  if (doc.kind === "rules") {
    if (!validRuleSnapshot(value) || value.revision < doc.revision) return "unknown";
    if (value.revision === doc.revision) return exactRules(doc.base, value.rules) ? "unchanged" : "unknown";
    return value.revision === doc.revision + 1 && exactRules(doc.rules, value.rules) ? "match" : "conflict";
  }
  const { file, text } = doc;
  if (!sameEntry(file, value) || typeof value.text !== "string" || value.name !== file.name || value.directory !== file.directory || value.workspaceTitle != null && typeof value.workspaceTitle !== "string") return "unknown";
  if (value.version === file.version) return "unchanged";
  if (value.version === null && value.status === "missing") return "conflict";
  if (!validVersion(value.version) || value.status !== "exists" || !value.format) return "unknown";
  if (value.text !== text) return "conflict";
  return matchesStoredFile(file, text, value) ? "match" : "conflict";
}
async function commitDraft(doc, sessionId, call) {
  if (sessionId === void 0) throw { code: "SESSION_UNAVAILABLE" };
  const rules = doc.kind === "rules";
  const input = payload(doc, sessionId);
  if (!rules && doc.file.workspaceId && sessionId !== null) input.policySessionId = sessionId;
  let failure;
  try {
    const value = await call(rules ? "saveRules" : fileEndpoint("save", doc.file), input);
    if (outcome(doc, value) === "match") return { value: rules ? ruleSnapshot(value) : value, verified: false };
  } catch (error) {
    if (refusals.has(error?.code)) throw error;
    failure = error?.code;
  }
  let fresh, state;
  try {
    fresh = rules ? await call("list", { sessionId }) : await call(fileEndpoint("read", doc.file), fileTarget(doc.file, sessionId));
    state = outcome(doc, fresh);
  } catch {
    throw { code: "UNKNOWN_SAVE" };
  }
  if (state === "match") return { value: rules ? ruleSnapshot(fresh) : fresh, verified: true };
  if (state === "conflict") throw { code: rules ? "STALE_RULES" : "STALE_VERSION" };
  if (state === "unchanged" && rules && failure === "STORAGE_FAILED") throw { code: failure };
  throw { code: "UNKNOWN_SAVE" };
}
function singleFlight() {
  let pending = false;
  return async (task, onBusy) => {
    if (pending) return onBusy?.();
    pending = true;
    try {
      return await task();
    } finally {
      pending = false;
    }
  };
}

// ui/proposals.js
function stale() {
  throw { code: "STALE_PROPOSAL" };
}
function onlyReuseUndo(doc, change) {
  return !!doc?.file && !changed(doc) && changed(undoReuse(doc, change));
}
function localEntry(listing, file) {
  if (!file || !validEntries(listing?.files) || file.scope === "project" && listing.projectIssue) return;
  return listing.files.find((entry) => matchesEntry(entry, file));
}
async function confirmDelivery(call, sessionId, token) {
  const start = performance.now(), wall = Date.now();
  const receipt = await call("confirmSuggestion", { sessionId, token });
  const ttl = receipt?.remainingMs;
  if (receipt?.token !== token || !Number.isSafeInteger(ttl) || ttl < 1 || ttl > 18e5) stale();
  return () => {
    if (Math.max(performance.now() - start, Date.now() - wall) >= ttl) stale();
  };
}
async function reviewProposal(shelf, sessionId, info, call) {
  const { token, kind, fileId } = info ?? {};
  if (!sessionId || !token || !["file", "rules"].includes(kind)) stale();
  function checkToken(listing) {
    const current = listing?.suggestion;
    if (current?.token !== token || current.kind !== kind || current.fileId !== fileId) stale();
  }
  async function read() {
    const listing = await call("list", { sessionId });
    checkToken(listing);
    const value = await call("suggestion", { sessionId, token });
    if (value?.kind !== kind) stale();
    if (kind === "rules") {
      if (!validRuleSnapshot(listing) || !validRuleSnapshot(value.draft) || value.draft.revision !== listing.revision) stale();
      return { ...rulesDoc(value.draft), base: listing.rules };
    }
    const file = value.file;
    const entry = localEntry(listing, file);
    if (entry?.id === fileId && entry.status === "unavailable") throw { code: "proposalUnavailable" };
    if (!entry || entry.id !== fileId || entry.status !== file.status || entry.size !== file.size || !validFileSnapshot(file) || typeof value.text !== "string" || value.text.length > MAX_FILE_BYTES || value.text.includes("\r") || fileInsights(file.format, value.text).problem) stale();
    return { ...fileDoc(file, sessionId), text: value.text, editing: true };
  }
  const preview = await read();
  const previous = shelf.get(preview);
  if (kind === "rules" && previous && (preview.revision < previous.revision || preview.revision === previous.revision && !exactRules(preview.base, previous.base))) stale();
  if (kind === "file" && previous && previous.file.version === preview.file.version && !sameVersion(previous.file, preview.file)) stale();
  const merge = previous && shelf.paused(previous)?.state;
  function guard(reuseUndo) {
    if (reuseUndo) throw { code: "proposalReuseUndo" };
    if (shelf.get(preview) !== previous || previous && shelf.paused(previous)?.state !== merge) {
      throw { code: "proposalDraftChanged" };
    }
  }
  let started = false;
  async function recheck(reuseUndo) {
    if (started) stale();
    started = true;
    guard(reuseUndo);
    const next = await read();
    if (!sameDraft(preview, next) || kind === "file" && !matchesEntry(preview.file, next.file)) stale();
    const checkLifetime = await confirmDelivery(call, sessionId, token);
    let taken = false;
    return function take(panel, currentUndo) {
      if (taken) stale();
      taken = true;
      guard(currentUndo);
      if (!previous && shelf.entries.size >= MAX_DRAFTS) throw { code: "DRAFT_LIMIT" };
      if (arguments.length) {
        if (kind === "file" && !localEntry(panel, next.file)) throw { code: "INVALID_FILE" };
        checkToken(panel);
        if (kind === "rules" && (!validRuleSnapshot(panel) || panel.revision > next.revision || panel.revision === next.revision && !exactRules(panel.rules, next.base))) stale();
      }
      checkLifetime();
      if (previous) shelf.finish(previous);
      return { ...next, proposal: token, proposedIn: sessionId };
    };
  }
  return { preview, previous, recheck: changed(preview) ? recheck : null };
}

// ui/Merge.jsx
var import_react6 = __toESM(require("react"), 1);

// ui/merge.css
var merge_default = ".dpm-merge {\n  display: flex; flex-direction: column; flex: 1; min-height: 0;\n  container: dpm-merge / inline-size; font-size: 13px;\n}\n/* Scroll the comparison, not the actions. No overlay can obscure a focused control. */\n.dpm-merge-scroll {\n  flex: 1; min-height: 120px; overflow: auto; scroll-padding: 6px;\n  display: flex; flex-direction: column; gap: 12px; padding: 4px 8px 12px 4px;\n}\n.dpm-merge-scroll > * { flex: none; }\n.dpm-editor .dpm-merge-footer { flex: none; gap: 8px; padding-top: 10px; border-top: 1px solid var(--line); }\n.dpm-merge-footer strong { color: var(--ink); }\n.dpm-merge-footer .dpm-button:first-child { margin-inline-end: auto; }\n.dpm-merge-item:focus, .dpm-merge summary:focus-visible { outline: 2px solid var(--brand); outline-offset: 1px; }\n.dpm-root .dpm-merge-item { min-width: 0; padding: 8px 12px 12px; border: 1px solid var(--line); border-radius: 12px; }\n.dpm-merge-item legend { padding-inline: 5px; overflow-wrap: anywhere; font-weight: 550; }\n.dpm-merge-columns { display: grid; gap: 8px; grid-template-columns: repeat(3, minmax(0, 1fr)); }\n.dpm-merge-columns > div { min-width: 0; display: flex; flex-direction: column; gap: 6px; }\n.dpm-merge-columns h3 { display: flex; min-height: 32px; align-items: center; }\n.dpm-merge-rule { display: grid; gap: 4px; min-width: 0; grid-template-columns: minmax(0, 1fr); margin-block: 6px; }\n.dpm-merge-rule strong { overflow-wrap: anywhere; font-size: 12px; color: var(--ink); }\n.dpm-merge-rule + .dpm-merge-rule { border-top: 1px solid var(--border); padding-top: 8px; }\n.dpm-root .dpm-editor .dpm-merge pre { min-height: 3.6em; max-height: 32vh; flex: auto; padding: 8px; font-size: 12px; }\n.dpm-root .dpm-editor .dpm-merge-item pre { max-height: 20vh; }\n.dpm-root .dpm-merge-item > :is(button,textarea) { margin-top: 8px; }\n.dpm-root .dpm-merge-item textarea { resize: vertical; height: 24vh; }\n.dpm-root .dpm-merge-item button[aria-pressed=true] { border-color: var(--brand); color: var(--brand); background: var(--accent); }\n.dpm-merge summary { padding-block: 6px; color: var(--brand); cursor: pointer; }\n@container dpm-merge (max-width: 620px) {\n  .dpm-merge-columns { grid-template-columns: minmax(0, 1fr); }\n}\n@container dpm-merge (max-width: 480px) {\n  .dpm-merge-footer .dpm-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }\n  .dpm-merge-footer .dpm-button:first-child { margin: 0; }\n  .dpm-merge-footer .dpm-button:last-child { grid-column: 1/-1; }\n}\n";

// ui/Merge.jsx
var sides = [["base", "mergeBase"], ["latest", "mergeSnapshot"], ["draft", "mergeDraft"]];
var noChoices = {};
function RuleCard({ item, number, label, show, t }) {
  const title = `${number ? number + ". " : ""}[${t(item.enabled ? "on" : "off")}] ${displayName(item.name, show) || t("unnamed")} · ${item.id}`;
  return /* @__PURE__ */ import_react6.default.createElement("div", { className: "dpm-merge-rule" }, /* @__PURE__ */ import_react6.default.createElement("strong", null, /* @__PURE__ */ import_react6.default.createElement("bdi", null, title)), item.text ? /* @__PURE__ */ import_react6.default.createElement(PagedText, { text: item.text, label: `${label} · ${title}`, rule: true, markEnd: show, ...{ show, t } }) : /* @__PURE__ */ import_react6.default.createElement("pre", null, t("mergeBlank")));
}
function RuleGroup({ rules, label, show, t, identify }) {
  const order = typeof rules[0] === "string";
  const pages = (0, import_react6.useMemo)(() => order ? orderPages(rules) : rulePages(rules), [order, rules]);
  const [position, setPosition] = (0, import_react6.useState)(null);
  const current = position?.pages === pages ? position.index : 0;
  const page = pages[current];
  if (!page) return /* @__PURE__ */ import_react6.default.createElement("pre", null, t("mergeBlank"));
  return /* @__PURE__ */ import_react6.default.createElement(import_react6.default.Fragment, null, pages.length > 1 && /* @__PURE__ */ import_react6.default.createElement(PageControls, { ...{ pages, current, label, t }, setPage: (index) => setPosition({ pages, index }) }), order ? /* @__PURE__ */ import_react6.default.createElement("pre", { key: current, className: "dpm-page-text", tabIndex: 0, "aria-label": label }, page.items.map((id, i) => `${page.from + i}. ${identify(id)}`).join("\n")) : page.items.map((item, i) => /* @__PURE__ */ import_react6.default.createElement(RuleCard, { key: item.id, number: page.from + i, ...{ item, label, show, t } })));
}
function Columns({ values, t, render, choice, choose }) {
  const activation = values.field === "mergeActivation";
  return /* @__PURE__ */ import_react6.default.createElement("div", { className: "dpm-merge-columns" }, sides.map(([side, label]) => {
    const value = values[side];
    const title = activation && value ? `${t(side === "latest" ? "mergeCompared" : label)} · ${t(value.enabled ? "on" : "off")}` : t(label);
    return /* @__PURE__ */ import_react6.default.createElement("div", { key: side }, choose && side !== "base" ? /* @__PURE__ */ import_react6.default.createElement(Button, { "aria-pressed": choice === side, onClick: () => choose(side) }, choice === side && "✓ ", title) : /* @__PURE__ */ import_react6.default.createElement("h3", null, title), render(activation ? value?.text : value, title, activation || values.field === "ruleBody"));
  }));
}
function Merge({ doc, latest, t, shelf, onAccept, blockAdopt, header, children }) {
  const saved = (0, import_react6.useMemo)(() => shelf.paused(doc, latest)?.state, [shelf, doc, latest]);
  const plan = (0, import_react6.useMemo)(() => restoreMerge(doc, latest, saved), [doc, latest, saved]);
  const [state, setState] = (0, import_react6.useState)({});
  const [show, setShow] = (0, import_react6.useState)(false);
  const unresolved = (0, import_react6.useRef)(null);
  const current = state.plan === plan ? state : saved;
  const choices = current?.choices ?? noChoices, edits2 = current?.edits ?? {};
  const merged = (0, import_react6.useMemo)(() => plan.resolve(choices), [plan, choices]);
  const decision = mergeDecision(merged, blockAdopt);
  const { count, first } = mergeProgress(plan.conflicts, choices);
  if (plan.error) return /* @__PURE__ */ import_react6.default.createElement(import_react6.default.Fragment, null, header, /* @__PURE__ */ import_react6.default.createElement("p", { role: "alert", className: "dpm-red" }, t(plan.error)), /* @__PURE__ */ import_react6.default.createElement("div", { className: "dpm-line dpm-actions" }, children));
  function locate() {
    const item = unresolved.current;
    if (!item) return;
    const field = item.querySelector("textarea");
    const target = field ?? item;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: field ? "nearest" : "start", inline: "nearest" });
  }
  function revealPreview({ currentTarget }) {
    if (currentTarget.open) currentTarget.scrollIntoView({ block: "start", inline: "nearest", container: "nearest" });
  }
  const files = doc.kind === "file";
  const columns = files ? {
    base: doc.file.version === null ? void 0 : doc.file.text,
    latest: latest.version === null ? void 0 : latest.text,
    draft: doc.text
  } : { base: doc.base, latest: latest.rules, draft: doc.rules };
  const names2 = /* @__PURE__ */ new Map();
  if (!files) for (const { id, name } of [...doc.base, ...latest.rules, ...doc.rules]) {
    const title = name.trim();
    names2.set(id, names2.has(id) && names2.get(id) !== title ? "" : title);
  }
  const identify = (id) => names2.get(id) ? `${displayName(names2.get(id), show)} · ${id}` : id;
  function render(value, label, body = false) {
    if (value === void 0) return /* @__PURE__ */ import_react6.default.createElement("pre", null, t("mergeAbsent"));
    if (Array.isArray(value)) return /* @__PURE__ */ import_react6.default.createElement(RuleGroup, { rules: value, ...{ label, show, identify, t } });
    if (typeof value === "object") return /* @__PURE__ */ import_react6.default.createElement(RuleCard, { item: value, ...{ label, show, t } });
    else if (typeof value === "boolean") value = t(value ? "on" : "off");
    if (!value) return /* @__PURE__ */ import_react6.default.createElement("pre", null, t("mergeBlank"));
    return /* @__PURE__ */ import_react6.default.createElement(PagedText, { text: value, markEnd: files || body, rule: !files, ...{ show, label, t } });
  }
  function renderConflict(conflict, i) {
    const { field, id, start, end } = conflict;
    const choice = choices[i], manual = conflict.editable && (choice === "manual" || typeof choice?.text === "string");
    const heading = start === void 0 ? t(field) : t(field, { from: start + 1, to: end, line: start + 1 });
    const choose = (value) => {
      const next = {
        plan,
        choices: chooseMerge(plan.conflicts, choices, i, value),
        edits: typeof value === "object" ? { ...edits2, [i]: value } : edits2
      };
      setState(next);
      shelf.pause(doc, latest, { ...next, plan: saved?.plan ?? plan });
    };
    return /* @__PURE__ */ import_react6.default.createElement("fieldset", { key: i, className: "dpm-merge-item", tabIndex: -1, "data-unresolved": i === first || void 0, ref: i === first ? unresolved : null }, /* @__PURE__ */ import_react6.default.createElement("legend", null, i + 1, ". ", id && `${identify(id)} / `, heading), field === "mergeActivation" && /* @__PURE__ */ import_react6.default.createElement("p", null, t("mergeActivationHint")), ["mergeActivation", "ruleBody", "mergeRemove", "ruleName", "mergeOrder"].includes(field) && /* @__PURE__ */ import_react6.default.createElement("div", { className: "dpm-line" }, /* @__PURE__ */ import_react6.default.createElement(WhitespaceToggle, { rules: true, legend: false, ...{ show, setShow, t } })), field === "mergeOrder" && /* @__PURE__ */ import_react6.default.createElement("p", null, t("mergeOrderHint")), /* @__PURE__ */ import_react6.default.createElement(Columns, { values: conflict, ...{ t, render, choice, choose } }), conflict.editable && /* @__PURE__ */ import_react6.default.createElement(Button, { "aria-pressed": manual, onClick: () => choose(edits2[i] ?? "manual") }, manual && "✓ ", t("mergeManual")), manual && /* @__PURE__ */ import_react6.default.createElement(import_react6.default.Fragment, null, /* @__PURE__ */ import_react6.default.createElement("p", null, t("mergeManualNote")), /* @__PURE__ */ import_react6.default.createElement(
      "textarea",
      {
        "aria-label": `${t("mergeManual")} · ${heading}`,
        spellCheck: false,
        value: choice.text ?? conflict.draft,
        onChange: (event) => choose({ text: event.target.value })
      }
    )));
  }
  return /* @__PURE__ */ import_react6.default.createElement("section", { key: reviewKey(doc, latest), className: "dpm-merge" }, /* @__PURE__ */ import_react6.default.createElement("style", null, merge_default), /* @__PURE__ */ import_react6.default.createElement("div", { className: "dpm-merge-scroll" }, header, saved && /* @__PURE__ */ import_react6.default.createElement("p", { role: "status" }, t("mergePaused")), /* @__PURE__ */ import_react6.default.createElement("div", { className: "dpm-line" }, /* @__PURE__ */ import_react6.default.createElement(WhitespaceToggle, { rules: !files, ...{ show, setShow, t } })), !(files && plan.conflicts.length && plan.conflicts[0].start === void 0) && /* @__PURE__ */ import_react6.default.createElement(Columns, { values: columns, ...{ t, render } }), plan.conflicts.map(renderConflict), merged && /* @__PURE__ */ import_react6.default.createElement("details", { onToggle: revealPreview }, /* @__PURE__ */ import_react6.default.createElement("summary", { className: "dpm-merge-preview" }, t("mergeResult")), !files && /* @__PURE__ */ import_react6.default.createElement("div", { className: "dpm-line" }, /* @__PURE__ */ import_react6.default.createElement(WhitespaceToggle, { rules: true, ...{ show, setShow, t } })), render(files ? merged.editing ? merged.text : void 0 : merged.rules, t("mergeResult")))), /* @__PURE__ */ import_react6.default.createElement("footer", { className: "dpm-merge-footer" }, /* @__PURE__ */ import_react6.default.createElement("div", { role: "status", "aria-atomic": "true" }, count ? /* @__PURE__ */ import_react6.default.createElement("strong", null, t("mergePending", { count })) : /* @__PURE__ */ import_react6.default.createElement("p", null, /* @__PURE__ */ import_react6.default.createElement("strong", null, files ? t("mergeReady") : t("mergeActive", {
    count: merged.rules.filter((rule) => rule.enabled).length,
    total: merged.rules.length
  })), " · ", t(decision.hint))), /* @__PURE__ */ import_react6.default.createElement("div", { className: "dpm-line dpm-actions" }, children, count ? /* @__PURE__ */ import_react6.default.createElement(Button, { variant: "primary", onClick: locate }, t("mergeLocate", { index: first + 1 })) : /* @__PURE__ */ import_react6.default.createElement(
    Button,
    {
      variant: decision.question ? "" : "primary",
      disabled: !!decision.question && blockAdopt,
      onClick: () => onAccept(merged)
    },
    t(decision.label)
  ))));
}

// ui/Reuse.jsx
var import_react7 = __toESM(require("react"), 1);

// ui/reuse.css
var reuse_default = ".dpm-reuse {\n  display: flex; flex: 1 0 auto; min-width: 0; flex-direction: column; gap: 10px;\n  font-size: 13px; container: dpm-reuse / inline-size;\n}\n.dpm-reuse bdi {\n  display: block; min-width: 0; font: 13px/1.5 var(--mono); color: var(--muted);\n  overflow-wrap: anywhere; white-space: pre-wrap; user-select: text;\n}\n.dpm-reuse .dpm-reuse-pick {\n  display: grid; align-items: end; gap: 8px; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;\n}\n.dpm-reuse .dpm-reuse-pick label { display: grid; gap: 4px; font-weight: 550; min-width: 0; }\n.dpm-reuse .dpm-reuse-pick select {\n  min-width: 0; width: 100%; padding: 5px 8px; height: 34px; border-radius: 8px;\n  font: inherit; font-weight: 400; color: var(--ink); background: var(--surface);\n  border: 1px solid var(--line); text-overflow: ellipsis; cursor: pointer;\n}\n.dpm-reuse select:disabled { cursor: not-allowed; opacity: .52; }\n.dpm-reuse :is(select,pre):focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; }\n.dpm-root .dpm-editor .dpm-reuse pre { min-height: 170px; max-height: 48vh; flex: 1 1 28vh; }\n.dpm-reuse .dpm-diff > span[data-current=true] { box-shadow: inset 3px 0 var(--brand); }\n.dpm-reuse .dpm-reuse-fallback { display: grid; gap: 12px; grid-template-columns: repeat(2, minmax(0, 1fr)); }\n.dpm-reuse .dpm-reuse-pages { display: flex; flex-direction: column; gap: 6px; min-width: 0; }\n.dpm-reuse .dpm-confirm { max-height: 84vh; overflow-y: auto; }\n@container dpm-reuse (max-width: 520px) {\n  .dpm-reuse .dpm-reuse-pick { grid-template-columns: minmax(0, 1fr) auto; }\n  .dpm-reuse .dpm-reuse-pick label:first-child { grid-column: 1 / -1; }\n  .dpm-reuse .dpm-reuse-fallback { grid-template-columns: minmax(0, 1fr); }\n}\n@media (pointer: coarse) {\n  .dpm-reuse .dpm-reuse-pick select { height: 42px; font-size: 16px; }\n}\n";

// ui/Reuse.jsx
function Comparison({ target, source, t }) {
  const diff = (0, import_react7.useMemo)(() => reuseDifference(target, source), [target, source]);
  const [index, setIndex] = (0, import_react7.useState)(0);
  const [show, setShow] = (0, import_react7.useState)(false);
  const view = (0, import_react7.useRef)(null), mark = (0, import_react7.useRef)(null);
  (0, import_react7.useLayoutEffect)(() => {
    setIndex(0);
  }, [diff]);
  (0, import_react7.useLayoutEffect)(() => {
    if (!view.current || !mark.current) return;
    const box = view.current;
    box.scrollTop += mark.current.getBoundingClientRect().top - box.getBoundingClientRect().top - 32;
  }, [diff, index]);
  if (!diff) return /* @__PURE__ */ import_react7.default.createElement(import_react7.default.Fragment, null, /* @__PURE__ */ import_react7.default.createElement("div", { className: "dpm-line" }, /* @__PURE__ */ import_react7.default.createElement("p", { className: "dpm-flex" }, t("reuseLarge")), /* @__PURE__ */ import_react7.default.createElement(WhitespaceToggle, { ...{ show, setShow, t } })), /* @__PURE__ */ import_react7.default.createElement("div", { className: "dpm-reuse-fallback" }, /* @__PURE__ */ import_react7.default.createElement("div", { className: "dpm-reuse-pages" }, /* @__PURE__ */ import_react7.default.createElement("strong", null, t("reuseTarget")), /* @__PURE__ */ import_react7.default.createElement(PagedText, { label: t("reuseTarget"), text: target, ...{ show, t } })), /* @__PURE__ */ import_react7.default.createElement("div", { className: "dpm-reuse-pages" }, /* @__PURE__ */ import_react7.default.createElement("strong", null, t("reuseSource")), /* @__PURE__ */ import_react7.default.createElement(PagedText, { label: t("reuseSource"), text: source, ...{ show, t } }))));
  if (!diff.total) return null;
  return /* @__PURE__ */ import_react7.default.createElement(import_react7.default.Fragment, null, /* @__PURE__ */ import_react7.default.createElement("div", { className: "dpm-line" }, /* @__PURE__ */ import_react7.default.createElement("strong", null, t("reuseCompare")), /* @__PURE__ */ import_react7.default.createElement("span", null, t("reuseStats", { add: diff.add, del: diff.del })), /* @__PURE__ */ import_react7.default.createElement("span", { className: "dpm-flex" }), /* @__PURE__ */ import_react7.default.createElement(WhitespaceToggle, { ...{ show, setShow, t } }), /* @__PURE__ */ import_react7.default.createElement(
    Button,
    {
      icon: "up",
      label: t("reusePrev"),
      disabled: diff.total < 2,
      onClick: () => setIndex((index + diff.total - 1) % diff.total)
    }
  ), /* @__PURE__ */ import_react7.default.createElement("span", { "aria-live": "polite" }, t("reusePosition", { index: index + 1, total: diff.total })), /* @__PURE__ */ import_react7.default.createElement(
    Button,
    {
      icon: "down",
      label: t("reuseNext"),
      disabled: diff.total < 2,
      onClick: () => setIndex((index + 1) % diff.total)
    }
  )), /* @__PURE__ */ import_react7.default.createElement("pre", { className: "dpm-diff", ref: view, tabIndex: 0, "aria-label": t("reuseCompare") }, diff.parts.map(({ kind, text, start, hunk, blankLines }, i) => /* @__PURE__ */ import_react7.default.createElement("span", { key: i, className: kind, "data-current": index === hunk, ref: start && index === hunk ? mark : null }, /* @__PURE__ */ import_react7.default.createElement(DiffMark, { kind, t }), /* @__PURE__ */ import_react7.default.createElement("span", null, whitespaceText(text, show), lacksFinalNewline(text) && kind !== "context" && /* @__PURE__ */ import_react7.default.createElement("em", null, " ↵ ", t("newline"))), !!blankLines && /* @__PURE__ */ import_react7.default.createElement("em", null, t("reuseBlankLines", { count: blankLines }))))));
}
function ReuseBudget({ plan, notice, t }) {
  function outcome2(label, bytes2, issue) {
    if (bytes2 == null && !issue) return null;
    return /* @__PURE__ */ import_react7.default.createElement("span", { className: issue ? "dpm-red" : void 0 }, bytes2 != null && t(label, { bytes: bytes2 }), bytes2 > MAX_FILE_BYTES ? ` · ${t("insightOver", { count: bytes2 - MAX_FILE_BYTES })}` : issue && t(issue === "INVALID_TEXT" ? "reuseInvalidDraft" : issue));
  }
  return /* @__PURE__ */ import_react7.default.createElement("div", { className: "dpm-line", role: "status", "aria-atomic": "true" }, /* @__PURE__ */ import_react7.default.createElement("small", null, t(plan.replaceBytes == null ? "insightUnknown" : "reuseBudget")), outcome2("reuseReplaceBytes", plan.replaceBytes, plan.replaceIssue), plan.appendIssue === "reuseAlreadyAppended" ? (!notice || notice === "reuseUndone") && /* @__PURE__ */ import_react7.default.createElement("small", null, t(plan.appendIssue)) : outcome2("reuseAppendBytes", plan.appendBytes, plan.appendIssue));
}
function ConfirmReplace({ target, source, t, close, accept }) {
  const dialog = (0, import_react7.useRef)(null);
  (0, import_react7.useLayoutEffect)(() => openDialog(dialog.current), []);
  return /* @__PURE__ */ import_react7.default.createElement("dialog", { className: "dpm-confirm", ref: dialog, "aria-label": t("reuseReplace"), onCancel: close }, /* @__PURE__ */ import_react7.default.createElement("p", null, t("reuseQuestion")), /* @__PURE__ */ import_react7.default.createElement("p", null, t("reuseSource"), /* @__PURE__ */ import_react7.default.createElement("bdi", { dir: "ltr" }, source)), /* @__PURE__ */ import_react7.default.createElement("p", null, t("reuseTarget"), /* @__PURE__ */ import_react7.default.createElement("bdi", { dir: "ltr" }, target)), /* @__PURE__ */ import_react7.default.createElement("div", { className: "dpm-line" }, /* @__PURE__ */ import_react7.default.createElement(Button, { onClick: close }, t("cancel")), /* @__PURE__ */ import_react7.default.createElement(Button, { variant: "danger", onClick: accept }, t("reuseReplace"))));
}
function Reuse(props) {
  const { doc, sessionId } = props;
  const file = doc.file;
  const key = JSON.stringify([sessionId, doc.sessionId, file.workspaceId, file.id, file.path, file.version]);
  return /* @__PURE__ */ import_react7.default.createElement(ReuseEditor, { key, ...props });
}
function ReuseEditor({ doc, listing, t, sessionId, call, update, onClose, busy, conflict, issue: panelIssue, inEditor, reuseUndo }) {
  const [reader] = (0, import_react7.useState)(createReuseReader);
  const [groupKey, setGroupKey] = (0, import_react7.useState)("");
  const groups = (0, import_react7.useMemo)(() => reuseGroups(listing, sessionId, groupKey), [listing, sessionId, groupKey]);
  const status = (0, import_react7.useMemo)(() => reuseStatus(listing, groups), [listing, groups]);
  const [id, setId] = (0, import_react7.useState)("");
  const [source, setSource] = (0, import_react7.useState)(null);
  const [pending, setPending] = (0, import_react7.useState)(false);
  const [error, setError] = (0, import_react7.useState)(null);
  const [notice, setNotice] = (0, import_react7.useState)(null);
  const [question, setQuestion] = (0, import_react7.useState)(false);
  const [change, setChange] = (0, import_react7.useState)(null);
  const group = groups.find((item) => item.key === groupKey);
  const selected = group?.files.find((item) => item.id === id);
  const issue = conflict ? "STALE_VERSION" : reuseTargetIssue(doc, listing, sessionId);
  const invalid = issue || (id && !selected ? "reuseLost" : selected && sameFile(doc.file, selected) ? "reuseSame" : null);
  const plan = (0, import_react7.useMemo)(() => source && reusePlan(doc, source), [doc, source]);
  const previous = undoReuse(doc, change);
  const ready = !invalid && !pending && source && source.id === selected?.id && !plan.issue;
  const canReplace = ready && plan.replace != null;
  (0, import_react7.useLayoutEffect)(() => {
    reuseUndo.current = onlyReuseUndo(doc, change);
    return () => {
      reuseUndo.current = false;
    };
  }, [reuseUndo, doc, change]);
  (0, import_react7.useLayoutEffect)(() => {
    setPending(false);
    setQuestion(false);
    return () => reader.cancel();
  }, [reader, doc, busy, inEditor]);
  const selectedKey = sourceKey(selected);
  (0, import_react7.useLayoutEffect)(() => {
    if (!id || !invalid && selectedKey === sourceKey(source ?? selected)) return;
    reader.cancel();
    setPending(false);
    setQuestion(false);
    setSource(null);
    setError(null);
  }, [reader, id, invalid, selectedKey, source]);
  function reset() {
    reader.cancel();
    setId("");
    setSource(null);
    setError(null);
    setPending(false);
    setNotice(null);
    setQuestion(false);
  }
  async function read(nextId, action, confirmed = false) {
    setQuestion(false);
    setError(null);
    setNotice(null);
    setPending(true);
    if (!action) setSource(null);
    const result = await reader.read({ doc, listing, sessionId, groupKey, call }, nextId, action ? source : null);
    if (!result) return;
    setPending(false);
    if (result.error) {
      setSource(null);
      setError(result.error);
      return;
    }
    setSource(result.file);
    if (!action) return;
    const next = reuseChange(doc, result.file, action, confirmed);
    if (!next || !update(next.after)) return;
    setChange(next);
    setNotice(next.notice);
  }
  function undo(event) {
    if (!previous || pending || busy) return;
    if (!update(previous)) return;
    focusFirst(event.currentTarget.closest(".dpm-reuse"), ["[data-reuse-return]"]);
    setChange(null);
    setNotice("reuseUndone");
  }
  return /* @__PURE__ */ import_react7.default.createElement("section", { className: "dpm-reuse", "aria-label": t("reuse"), onKeyDown: (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      event.stopPropagation();
    }
  } }, /* @__PURE__ */ import_react7.default.createElement("style", null, reuse_default), /* @__PURE__ */ import_react7.default.createElement("div", { className: "dpm-line" }, /* @__PURE__ */ import_react7.default.createElement("strong", null, t("reuseTarget")), /* @__PURE__ */ import_react7.default.createElement("bdi", { dir: "ltr", className: "dpm-flex" }, doc.file.path), /* @__PURE__ */ import_react7.default.createElement(Button, { "data-reuse-return": "", icon: "back", onClick: () => {
    reader.cancel();
    onClose();
  } }, t("reuseReturn"))), /* @__PURE__ */ import_react7.default.createElement("div", { className: "dpm-reuse-pick" }, /* @__PURE__ */ import_react7.default.createElement("label", null, t("reuseFrom"), /* @__PURE__ */ import_react7.default.createElement(
    "select",
    {
      value: group?.key ?? "",
      disabled: !groups.length || !!issue,
      onChange: (event) => {
        reset();
        setGroupKey(event.target.value);
      }
    },
    /* @__PURE__ */ import_react7.default.createElement("option", { value: "" }, t("reuseChoose")),
    groups.map((item) => /* @__PURE__ */ import_react7.default.createElement("option", { value: item.key, key: item.key }, item.key === "global" ? t("global") : [item.current && t(item.sessionOnly ? "sessionEntry" : "current"), item.title, item.path].filter(Boolean).join(" · ")))
  )), /* @__PURE__ */ import_react7.default.createElement("label", null, t("reuseSource"), /* @__PURE__ */ import_react7.default.createElement("select", { value: selected?.id ?? "", disabled: !group || !!issue, onChange: (event) => {
    const value = event.target.value;
    reset();
    setId(value);
    if (value) void read(value);
  } }, /* @__PURE__ */ import_react7.default.createElement("option", { value: "" }, t("reuseChoose")), group?.files.map((item) => /* @__PURE__ */ import_react7.default.createElement("option", { value: item.id, key: item.id }, item.path)))), /* @__PURE__ */ import_react7.default.createElement(Button, { label: t("reuseReload"), icon: "refresh", disabled: !selected || !!invalid || pending, onClick: () => read(id) })), selected && /* @__PURE__ */ import_react7.default.createElement("bdi", { dir: "ltr" }, selected.path), status && /* @__PURE__ */ import_react7.default.createElement("p", { role: "status", className: status === "registryError" ? "dpm-red" : "dpm-hint" }, t(status)), pending && /* @__PURE__ */ import_react7.default.createElement("div", { role: "status", className: "dpm-loading" }, /* @__PURE__ */ import_react7.default.createElement("progress", { "aria-label": t("loading") }), t("loading")), !panelIssue && !conflict && (invalid || error) && /* @__PURE__ */ import_react7.default.createElement("div", { className: "dpm-message error", role: "alert" }, t(invalid || error)), !invalid && !source && !pending && selected && /* @__PURE__ */ import_react7.default.createElement("div", { className: "dpm-line" }, /* @__PURE__ */ import_react7.default.createElement(Button, { onClick: () => read(id) }, t("reuseReload"))), notice && !(issue && notice === "reuseRestored") && /* @__PURE__ */ import_react7.default.createElement("div", { className: "dpm-message ok", role: "status" }, t(notice)), !invalid && source && /* @__PURE__ */ import_react7.default.createElement(import_react7.default.Fragment, null, plan.issue && /* @__PURE__ */ import_react7.default.createElement("p", { role: "status" }, t(plan.issue)), (!plan.issue || plan.issue === "reuseBlank") && /* @__PURE__ */ import_react7.default.createElement(
    Comparison,
    {
      key: JSON.stringify([selectedKey, source.version]),
      target: doc.text,
      source: source.text,
      t
    }
  ), !plan.issue && /* @__PURE__ */ import_react7.default.createElement(ReuseBudget, { ...{ plan, notice, t } })), /* @__PURE__ */ import_react7.default.createElement("p", null, t("reuseNote")), /* @__PURE__ */ import_react7.default.createElement("div", { className: "dpm-line" }, previous && /* @__PURE__ */ import_react7.default.createElement(Button, { "data-reuse-undo": "", disabled: pending, onClick: undo }, t("reuseUndo")), /* @__PURE__ */ import_react7.default.createElement("span", { className: "dpm-flex" }), /* @__PURE__ */ import_react7.default.createElement(Button, { disabled: !canReplace, onClick: () => setQuestion(true) }, t("reuseReplace")), /* @__PURE__ */ import_react7.default.createElement(
    Button,
    {
      icon: "add",
      variant: "primary",
      disabled: !ready || plan.append == null,
      onClick: () => read(id, "append")
    },
    t("reuseAppend")
  )), question && canReplace && /* @__PURE__ */ import_react7.default.createElement(
    ConfirmReplace,
    {
      target: doc.file.path,
      source: source.path,
      t,
      close: () => setQuestion(false),
      accept: () => read(id, "replace", true)
    }
  ));
}

// ui/Insights.jsx
var import_react8 = __toESM(require("react"), 1);

// ui/insights.css
var insights_default = ".dpm-insights {\n  flex: none; min-width: 0; color: var(--muted); font-size: 12px;\n  font-variant-numeric: tabular-nums; overflow-wrap: anywhere;\n}\n.dpm-insight-line, .dpm-insight-line dl, .dpm-insight-line dl > div, .dpm-insight-duplicates li {\n  display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 14px; margin: 0;\n}\n.dpm-insight-line dl > div { gap: 0 5px; }\n.dpm-insight-line dd, .dpm-insight-line strong { margin: 0; font-weight: 500; }\n.dpm-insight-line div:not(.dpm-red) dd, .dpm-insight-line strong { color: var(--ink); }\n.dpm-insight-duplicates summary { cursor: pointer; padding: 4px 0; color: var(--warn); width: fit-content; }\n.dpm-insight-duplicates summary:focus-visible { outline: 2px solid var(--brand); outline-offset: 1px; }\n.dpm-insight-duplicates ul { padding: 0; margin: 0; max-height: 9em; overflow: auto; }\n.dpm-insight-duplicates li { gap: 3px; padding: 3px 0; }\n.dpm-insight-duplicates li + li { border-top: 1px solid var(--border); }\n.dpm-root .dpm-insight-duplicates button {\n  padding: 3px 7px; max-width: 100%; overflow: hidden; white-space: nowrap;\n  text-overflow: ellipsis; color: var(--brand); border-radius: 6px; background: var(--surface);\n}\n.dpm-root .dpm-insight-duplicates button[aria-current=true] { background: var(--accent); font-weight: 600; }\n@media (hover: hover) {\n  .dpm-root .dpm-insight-duplicates button:hover { text-decoration: underline; }\n}\n@media (pointer: coarse) {\n  .dpm-root .dpm-insight-duplicates :is(button,summary) { min-height: 40px; padding-block: 10px; }\n}\n";

// ui/Insights.jsx
function Budget({ t, label, value, limit, title }) {
  if (value == null) return null;
  const over = limit && value > limit;
  return /* @__PURE__ */ import_react8.default.createElement("div", { title, className: over ? "dpm-red" : "" }, /* @__PURE__ */ import_react8.default.createElement("dt", null, label), /* @__PURE__ */ import_react8.default.createElement("dd", null, value, limit && ` / ${limit}`), over && /* @__PURE__ */ import_react8.default.createElement("dd", { role: "status" }, t("insightOver", { count: value - limit })));
}
function Duplicates({ t, label, groups, selected, select }) {
  if (!groups.length) return null;
  return /* @__PURE__ */ import_react8.default.createElement("details", { className: "dpm-insight-duplicates" }, /* @__PURE__ */ import_react8.default.createElement("summary", null, t(label, { count: groups.length })), /* @__PURE__ */ import_react8.default.createElement("ul", null, groups.map((group) => /* @__PURE__ */ import_react8.default.createElement("li", { key: group[0].id }, group.map(({ id, position, name }) => {
    const display = name || t("unnamed");
    const action = t("insightGo", { position, name: display });
    return /* @__PURE__ */ import_react8.default.createElement(
      "button",
      {
        key: id,
        type: "button",
        "aria-current": id === selected,
        title: action,
        "aria-label": action,
        onClick: () => select(id)
      },
      position,
      ". ",
      /* @__PURE__ */ import_react8.default.createElement("bdi", null, display)
    );
  })))));
}
function RuleInsights({ t, doc: { rules, selected }, select }) {
  const { single, total, active, texts, names: names2 } = (0, import_react8.useMemo)(() => ruleInsights(rules, selected), [rules, selected]);
  return /* @__PURE__ */ import_react8.default.createElement(import_react8.default.Fragment, null, /* @__PURE__ */ import_react8.default.createElement("div", { className: "dpm-insight-line" }, /* @__PURE__ */ import_react8.default.createElement("span", null, t("insightBytes")), /* @__PURE__ */ import_react8.default.createElement("dl", null, /* @__PURE__ */ import_react8.default.createElement(Budget, { t, label: t("insightSingle"), value: single }), /* @__PURE__ */ import_react8.default.createElement(Budget, { t, label: t("insightAll"), value: total, limit: MAX_TOTAL_BYTES }), /* @__PURE__ */ import_react8.default.createElement(Budget, { t, label: t("insightActive"), value: active, limit: MAX_ACTIVE_BYTES, title: t("insightActiveHint") }))), /* @__PURE__ */ import_react8.default.createElement(Duplicates, { ...{ t, selected, select }, label: "insightTexts", groups: texts }), /* @__PURE__ */ import_react8.default.createElement(Duplicates, { ...{ t, selected, select }, label: "insightNames", groups: names2 }));
}
function FileInsights({ t, doc: { file, text } }) {
  const info = (0, import_react8.useMemo)(() => fileInsights(file.format, text), [file.format, text]);
  return /* @__PURE__ */ import_react8.default.createElement(import_react8.default.Fragment, null, info.size != null && /* @__PURE__ */ import_react8.default.createElement("div", { className: "dpm-insight-line" }, /* @__PURE__ */ import_react8.default.createElement("span", null, t(info.bom ? "insightBom" : "insightPlain")), /* @__PURE__ */ import_react8.default.createElement("span", null, info.mixed ? t("insightMixed") : info.eol || t("insightNoBreaks")), /* @__PURE__ */ import_react8.default.createElement("span", null, t(info.finalNewline ? "insightFinal" : "newline")), /* @__PURE__ */ import_react8.default.createElement("span", null, t("insightSize"), " ", /* @__PURE__ */ import_react8.default.createElement("strong", null, info.size, " / ", MAX_FILE_BYTES))), info.problem && /* @__PURE__ */ import_react8.default.createElement("div", { role: "status", className: "dpm-red" }, t(info.problem, info.details)));
}
function Insights({ t, doc, select }) {
  const rules = doc.kind === "rules";
  if (rules ? !doc.rules.length : !doc.editing) return null;
  return /* @__PURE__ */ import_react8.default.createElement("div", { className: "dpm-insights" }, /* @__PURE__ */ import_react8.default.createElement("style", null, insights_default), rules ? /* @__PURE__ */ import_react8.default.createElement(RuleInsights, { ...{ t, doc, select } }) : /* @__PURE__ */ import_react8.default.createElement(FileInsights, { ...{ t, doc } }));
}

// ui/style.css
var style_default = ".dpm-root {\n  --ink: var(--dsw-alias-label-primary);\n  --muted: var(--dsw-alias-label-secondary);\n  --paper: var(--dsw-alias-bg-base);\n  --surface: var(--dsw-alias-bg-layer-1);\n  --soft: var(--dsw-alias-bg-layer-2);\n  --border: var(--dsw-alias-border-l1);\n  --line: var(--dsw-alias-border-l2);\n  --brand: var(--dsw-alias-brand-primary);\n  --accent: color-mix(in srgb, var(--brand) 10%, transparent);\n  /* Keep the original state tints, but pull small text toward the host's text color. */\n  --green: color-mix(in srgb, var(--dsw-alias-state-success-primary) 48%, var(--ink));\n  --red: color-mix(in srgb, var(--dsw-alias-state-error-primary) 58%, var(--ink));\n  --warn: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 48%, var(--ink));\n  --mono: var(--dsh-font-family-code, ui-monospace, monospace);\n  container: prompt-page / inline-size;\n  height: 100%; width: 100%; min-width: 0; min-height: 0;\n  overflow: auto; color: var(--ink); background: var(--paper);\n  font-size: 14px; line-height: 1.55;\n}\n.dpm-root *, .dpm-root *::before, .dpm-root *::after { box-sizing: border-box; }\n.dpm-root :is(h1,h2,h3,p,pre,fieldset) { margin: 0; }\n.dpm-root :is(button,input,textarea) { font: inherit; color: inherit; margin: 0; }\n.dpm-root button { border: 0; background: none; cursor: pointer; padding: 0; -webkit-app-region: no-drag; }\n.dpm-root :is(button,input,textarea):disabled { opacity: .52; cursor: not-allowed; }\n.dpm-root button:focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; }\n.dpm-root h1 { font-size: 24px; line-height: 1.3; font-weight: 650; letter-spacing: -.02em; }\n.dpm-root h2 { font-size: 18px; font-weight: 600; overflow-wrap: anywhere; }\n.dpm-root h3 { font-size: 13px; font-weight: 600; }\n.dpm-root :is(p,small,.dpm-path) { color: var(--muted); font-size: 13px; overflow-wrap: anywhere; }\n.dpm-root svg { flex-shrink: 0; display: block; }\n.dpm-page {\n  display: flex; flex-direction: column; gap: 14px;\n  height: 100%; min-height: 520px; margin-inline: auto; max-width: 1240px;\n  padding: max(24px, var(--dsh-frame-top-clearance, 0px)) clamp(20px, 3.4cqw, 48px) 28px;\n}\n.dpm-line, .dpm-message, .dpm-button, .dpm-folder, .dpm-toggle { display: flex; align-items: center; gap: 8px; }\n.dpm-line, .dpm-message { flex-wrap: wrap; }\n.dpm-flex { flex: 1; }\n.dpm-head { min-height: 38px; padding-inline-start: var(--dsh-frame-leading-clearance, 0px); }\n.dpm-dirty { font-size: 12px; font-weight: 550; color: var(--warn); }\n.dpm-root .dpm-button {\n  justify-content: center; min-height: 32px; padding: 5px 12px; gap: 6px;\n  border: 1px solid var(--line); border-radius: 9px; font-size: 13px; font-weight: 500;\n  background: var(--surface); color: var(--ink); overflow-wrap: anywhere;\n}\n.dpm-root .dpm-button[aria-label] { width: 32px; padding-inline: 0; }\n.dpm-root .dpm-button.primary, .dpm-root .dpm-button.danger { color: var(--paper); background: var(--brand); border-color: transparent; }\n.dpm-root .dpm-button.danger { background: var(--red); }\n.dpm-root .dpm-button:is(.primary,.danger):focus-visible { outline-color: currentColor; outline-offset: -4px; }\n.dpm-root .dpm-button.back { display: none; }\n.dpm-root .dpm-message { font-size: 13px; padding: 9px 12px; border-radius: 10px; background: var(--accent); overflow-wrap: anywhere; }\n.dpm-root .dpm-message.ok { color: var(--green); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 9%, transparent); }\n.dpm-root .dpm-message.error { color: var(--red); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, transparent); }\n.dpm-root .dpm-message.warn { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 11%, transparent); }\n.dpm-loading { display: flex; align-items: center; gap: 10px; font-size: 13px; color: var(--muted); }\n.dpm-loading progress { flex: 1; height: 4px; accent-color: var(--brand); }\n.dpm-wait { overflow-wrap: anywhere; }\n.dpm-wait progress { min-width: 36px; }\n.dpm-retry > span { flex: 1 1 19rem; min-width: 0; user-select: text; }\n.dpm-retry bdi[dir=ltr] { font-family: var(--mono); }\n.dpm-root .dpm-work {\n  display: grid; grid-template-columns: clamp(258px, 30%, 340px) minmax(0,1fr); grid-template-rows: minmax(0,1fr);\n  flex: 1; min-inline-size: 0; min-height: 340px; padding: 0;\n  border: 1px solid var(--border); border-radius: 16px; overflow: hidden;\n}\n.dpm-library { min-height: 0; overflow-y: auto; padding: 18px 10px; border-right: 1px solid var(--border); background: var(--surface); }\n.dpm-group + .dpm-group { border-top: 1px solid var(--border); padding-top: 16px; margin-top: 16px; }\n.dpm-group h3 { display: flex; justify-content: space-between; align-items: center; padding: 0 10px 8px; }\n.dpm-group h3 span, .dpm-number, .dpm-folder { color: var(--muted); font-size: 12px; font-weight: 400; }\n.dpm-number { text-align: center; width: 16px; flex-shrink: 0; font-variant-numeric: tabular-nums; }\n.dpm-group p, .dpm-folder { padding: 5px 10px; }\n.dpm-folder { margin-top: 5px; overflow-wrap: anywhere; }\n.dpm-root .dpm-row {\n  width: 100%; display: flex; align-items: center; gap: 7px; padding: 9px 10px;\n  text-align: start; border-radius: 9px; min-height: 38px; font-size: 13px;\n}\n.dpm-row svg { color: var(--muted); }\n.dpm-root .dpm-row[aria-pressed=true] { background: var(--accent); font-weight: 550; }\n.dpm-root .dpm-row[aria-pressed=true] :is(svg,.dpm-name,.dpm-number), .dpm-root .dpm-add, .dpm-add svg { color: var(--brand); }\n.dpm-name { min-width: 0; flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }\n.dpm-row small { font-weight: 400; font-size: 11px; }\n.dpm-root :is(.enabled,.exists,.dpm-green) { color: var(--green); }\n.dpm-root :is(.unavailable,.dpm-red) { color: var(--red); }\n.dpm-editor {\n  display: flex; flex-direction: column; min-width: 0; min-height: 0; gap: 12px;\n  padding: clamp(18px, 2.4cqw, 30px); overflow: auto;\n}\n.dpm-meta { gap: 8px 12px; }\n.dpm-meta small { font-size: 12px; }\n.dpm-stats { margin-left: auto; font-variant-numeric: tabular-nums; }\n.dpm-path { font-family: var(--mono); user-select: text; margin-top: -6px; }\n.dpm-tabs { display: flex; flex-wrap: wrap; gap: 14px; border-bottom: 1px solid var(--border); }\n.dpm-root .dpm-tabs button { padding: 6px 2px 9px; font-size: 13px; color: var(--muted); border-bottom: 2px solid transparent; }\n.dpm-root .dpm-tabs button[aria-pressed=true] { color: var(--brand); font-weight: 600; border-color: var(--brand); }\n.dpm-form, .dpm-comparison, .dpm-empty { flex: 1; display: flex; flex-direction: column; gap: 9px; min-height: 172px; }\n.dpm-form:has(input) { min-height: 270px; }\n.dpm-form label { font-weight: 550; font-size: 13px; }\n.dpm-root :is(input:not([type=checkbox]),textarea), .dpm-root :is(.dpm-editor,.dpm-review) pre {\n  width: 100%; border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px;\n  color: var(--ink); background: var(--paper); font-size: 14px; outline: none;\n}\n.dpm-root input { margin-bottom: 5px; }\n.dpm-root :is(input,textarea):focus { border-color: var(--brand); box-shadow: 0 0 0 3px var(--accent); }\n.dpm-root :is(input,textarea)::placeholder { color: var(--muted); }\n.dpm-root textarea, .dpm-root :is(.dpm-editor,.dpm-review) pre {\n  flex: 1; min-height: 100px; resize: none; overflow: auto; user-select: text;\n  font: 14px/1.75 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; tab-size: 4;\n}\n.dpm-form > small { text-align: end; font-size: 12px; }\n.dpm-root .dpm-toggle { font-size: 13px; padding: 5px 4px; }\n.dpm-toggle span { display: flex; width: 32px; padding: 3px; border-radius: 20px; background: var(--dsw-alias-state-idle-primary); }\n.dpm-toggle span::after { content: ''; height: 14px; width: 14px; border-radius: 50%; background: var(--paper); }\n.dpm-toggle[aria-checked=true] span { background: var(--brand); justify-content: flex-end; }\n.dpm-editor .dpm-empty { align-items: center; text-align: center; justify-content: center; min-height: min-content; gap: 14px; padding: 18px 0; }\n.dpm-empty p { max-width: 38em; }\n.dpm-mark { color: var(--brand); padding: 14px; border-radius: 16px; background: var(--accent); }\n.dpm-comparison { overflow: auto; min-height: 250px; }\n.dpm-root :is(.dpm-editor,.dpm-review) pre.dpm-diff { padding: 0; }\n.dpm-diff > span { display: flex; }\n.dpm-diff > span > span { min-width: 0; min-height: 1.75em; padding: 0 8px; }\n.dpm-diff b { flex: none; text-align: center; width: 26px; user-select: none; }\n.dpm-diff em { font-size: 11px; color: var(--muted); }\n.dpm-diff .del { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); }\n.dpm-diff .del b { color: var(--red); }\n.dpm-diff .add { background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent); }\n.dpm-diff .add b { color: var(--green); }\n.dpm-editor footer { display: flex; flex-direction: column; gap: 12px; }\n.dpm-actions, .dpm-confirm .dpm-line { justify-content: flex-end; }\n.dpm-actions .dpm-button { min-height: 36px; padding-inline: 16px; }\n.dpm-confirm { background: var(--dsw-alias-bg-overlay); color: var(--ink); width: min(420px, 90vw); padding: 22px; border: 1px solid var(--line); border-radius: 16px; margin: auto; }\n.dpm-confirm::backdrop { background: color-mix(in srgb, var(--dsw-alias-label-primary) 24%, transparent); }\n.dpm-confirm p { color: var(--ink); font-size: 15px; margin-bottom: 20px; }\n.dpm-root .dpm-search { position: relative; margin: 0 6px; }\n.dpm-search svg { position: absolute; left: 9px; top: 50%; transform: translateY(-50%); color: var(--muted); pointer-events: none; }\n.dpm-root .dpm-search input[type=search] { margin: 0; padding: 7px 8px 7px 30px; font-size: 13px; border-radius: 8px; }\n.dpm-project-options, .dpm-project-options label { display: flex; align-items: center; gap: 6px; }\n.dpm-project-options { padding: 7px 9px 6px; font-size: 12px; justify-content: space-between; flex-wrap: wrap; }\n.dpm-project-options label { cursor: pointer; color: var(--muted); }\n.dpm-root .dpm-project-options input { margin: 0; accent-color: var(--brand); cursor: pointer; }\n.dpm-root .dpm-project-options button { padding: 4px 0; color: var(--brand); }\n.dpm-project-options select { font: inherit; color: var(--ink); background: var(--paper); border: 1px solid var(--line); border-radius: 8px; padding: 6px; max-width: 100%; }\n.dpm-shared { color: var(--warn); font-size: 13px; }\n.dpm-shared summary { cursor: pointer; }\n.dpm-root .dpm-project-toggle {\n  display: grid; align-items: center; gap: 2px 6px; grid-template-columns: 14px minmax(0,1fr) auto;\n  font-size: 13px; width: 100%; border-radius: 9px; padding: 8px; text-align: left;\n}\n.dpm-project-toggle svg { color: var(--muted); }\n.dpm-root .dpm-project-toggle[disabled] { opacity: 1; }\n.dpm-project-toggle[disabled] > svg { visibility: hidden; }\n.dpm-project-heading { display: flex; align-items: center; gap: 6px; min-width: 0; }\n.dpm-project-name, .dpm-project-path { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.dpm-project-name { font-weight: 550; }\n.dpm-project-path { grid-column: 2/-1; font-size: 11px; text-align: left; color: var(--muted); }\n.dpm-project-toggle small, .dpm-projects .dpm-hint { font-size: 11px; }\n.dpm-project-heading small { color: var(--brand); background: var(--accent); border-radius: 5px; padding: 0 5px; flex: none; }\n.dpm-project-toggle[data-selected=true] .dpm-project-name { color: var(--brand); }\n.dpm-project-files { margin: 1px 0 6px 14px; padding-left: 4px; border-left: 1px solid var(--line); }\n.dpm-project-files .dpm-row { padding: 7px 6px; min-height: 34px; }\n.dpm-rule-pages { display: flex; flex: none; flex-direction: column; gap: 5px; font-size: 13px; }\n.dpm-confirm .dpm-rule-pages .dpm-line { justify-content: flex-start; }\n.dpm-rule-diffs { display: flex; flex-direction: column; gap: 16px; overflow-y: auto; min-height: 150px; flex: 1; }\n.dpm-rule-diffs section { display: flex; flex: none; flex-direction: column; gap: 5px; overflow-wrap: anywhere; }\n.dpm-rule-diffs section + section { border-top: 1px solid var(--border); padding-top: 12px; }\n.dpm-rule-diffs bdi, .dpm-merge-rule bdi, .dpm-merge-item legend { white-space: pre-wrap; tab-size: 4; }\n.dpm-rule-diffs h3:focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; }\n.dpm-rule-diffs :is(.dpm-form,.dpm-comparison) { min-height: auto; flex: none; padding-top: 6px; }\n.dpm-root :is(.dpm-editor,.dpm-review) .dpm-rule-diffs pre { flex: none; min-height: auto; max-height: 40vh; }\n.dpm-confirm.dpm-review[open] { display: flex; flex-direction: column; gap: 16px; width: min(740px, 94vw); max-height: 84vh; }\n.dpm-review #dpm-question { margin: 0; }\n.dpm-review > .dpm-line { flex: none; }\n@media (hover: hover) {\n  .dpm-root .dpm-project-toggle:not(:disabled):hover { background: var(--soft); }\n  .dpm-root :is(.dpm-row,.dpm-button):not(:disabled):not([aria-pressed=true]):hover { background: var(--soft); color: var(--ink); }\n  .dpm-root .dpm-button:is(.primary,.danger):not(:disabled):hover { background: color-mix(in srgb, var(--brand) 87%, var(--ink)); color: var(--paper); }\n  .dpm-root .dpm-button.danger-icon:not(:disabled):hover { color: var(--red); }\n  .dpm-root .dpm-button.danger:not(:disabled):hover { background: color-mix(in srgb, var(--red) 87%, var(--ink)); }\n}\n@media (pointer: coarse) {\n  .dpm-root :is(input:not([type=checkbox]),textarea), .dpm-root .dpm-search input[type=search] { font-size: 16px; }\n  .dpm-root :is(.dpm-button,.dpm-row,.dpm-toggle) { min-height: 42px; }\n}\n@container prompt-page (max-width: 740px) {\n  .dpm-page { padding-inline: 14px; padding-bottom: 14px; gap: 10px; }\n  .dpm-root h1 { font-size: 20px; }\n  .dpm-root .dpm-work { grid-template-columns: minmax(0, 1fr); border-radius: 12px; }\n  .dpm-root .dpm-button.back { display: flex; }\n  .dpm-work[data-editor=true] .dpm-library, .dpm-work[data-editor=false] .dpm-editor { display: none; }\n  .dpm-library { border: none; }\n  .dpm-editor { padding: 14px; }\n  .dpm-stats { margin-left: 0; }\n  .dpm-actions .dpm-button { padding-inline: 10px; }\n}\n";

// ui/paging.css
var paging_default = ".dpm-pager {\n  display: flex; flex-wrap: wrap; flex: none; gap: 4px; align-items: center; min-width: 0; width: 100%;\n  position: relative; font-size: 13px; container: dpm-pager / inline-size;\n}\n.dpm-pager > span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }\n.dpm-root .dpm-pager select {\n  min-width: 0; min-height: 32px; padding: 4px; border: 1px solid var(--line); border-radius: 8px;\n  background: var(--surface); color: var(--ink); cursor: pointer; font: inherit; font-variant-numeric: tabular-nums;\n}\n.dpm-root .dpm-pager .dpm-button { flex: none; font-size: 20px; padding-block: 0; line-height: 1; }\n.dpm-root .dpm-pager .dpm-button[aria-disabled=true] { cursor: not-allowed; opacity: .52; }\n.dpm-root .dpm-pager select:focus-visible, .dpm-root pre.dpm-page-text:focus-visible {\n  outline: 2px solid var(--brand); outline-offset: -2px;\n}\n.dpm-root .dpm-whitespace[aria-pressed=true] { color: var(--brand); border-color: var(--brand); background: var(--accent); }\n.dpm-root .dpm-page-hint { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; flex: none; user-select: none; }\n.dpm-root .dpm-page-text .dpm-diff-end { color: var(--muted); font-size: 11px; user-select: none; }\n.dpm-root .dpm-rule-diffs pre.dpm-page-text { max-height: 40vh; }\n@container dpm-pager (max-width: 240px) {\n  .dpm-root .dpm-pager select { width: 100%; }\n  .dpm-root .dpm-pager .dpm-button { flex: 1; }\n}\n@media (pointer: coarse) {\n  .dpm-root .dpm-pager select { min-height: 42px; font-size: 16px; }\n  .dpm-root .dpm-pager .dpm-button { width: 42px; }\n}\n";

// ui/index.jsx
var ID = "ws-dsh-prompt-manager";
var conflictCodes = ["STALE_RULES", "STALE_VERSION"];
var mergeTargets = [
  ".dpm-merge-item[data-unresolved] textarea",
  ".dpm-merge-item[data-unresolved]",
  ".dpm-merge-preview",
  ".dpm-merge .dpm-whitespace"
];
var errorCode = (error) => Object.hasOwn(dictionary.en, error?.code) ? error.code : "INTERNAL";
function Confirm({ question, close, t }) {
  const ref = (0, import_react9.useRef)(null);
  (0, import_react9.useLayoutEffect)(() => openDialog(ref.current, question.trigger), [question]);
  return /* @__PURE__ */ import_react9.default.createElement("dialog", { ref, className: "dpm-confirm" + (question.preview ? " dpm-review" : ""), "aria-labelledby": "dpm-question", onCancel: close }, /* @__PURE__ */ import_react9.default.createElement("p", { id: "dpm-question" }, question.message), question.preview && /* @__PURE__ */ import_react9.default.createElement(Difference, { t, doc: question.preview, suggestion: true }), /* @__PURE__ */ import_react9.default.createElement("div", { className: "dpm-line" }, /* @__PURE__ */ import_react9.default.createElement(Button, { onClick: close }, t(question.preview ? "close" : "cancel")), question.action && /* @__PURE__ */ import_react9.default.createElement(Button, { variant: question.safe ? "primary" : "danger", onClick: () => {
    close();
    question.action();
  } }, question.label)));
}
function ReadNotice({ t, recovery, retry, id }) {
  const { scope, project, file, action, reason, label, retry: plan } = recovery;
  const origin = project || t(file.scope === "global" ? "global" : "sessionEntry");
  if (scope === "wait") return /* @__PURE__ */ import_react9.default.createElement("div", { role: "status", className: "dpm-loading dpm-wait" }, /* @__PURE__ */ import_react9.default.createElement("progress", { "aria-label": t("waitingProject") }), /* @__PURE__ */ import_react9.default.createElement("span", null, t("waitingProject"), " ", /* @__PURE__ */ import_react9.default.createElement("bdi", null, origin), " · ", /* @__PURE__ */ import_react9.default.createElement("bdi", { dir: "ltr" }, file.path)));
  return /* @__PURE__ */ import_react9.default.createElement("div", { className: "dpm-message error dpm-retry", role: "alert", "aria-atomic": "true" }, /* @__PURE__ */ import_react9.default.createElement("span", { id }, t(label), " ", /* @__PURE__ */ import_react9.default.createElement("bdi", null, origin), " · ", /* @__PURE__ */ import_react9.default.createElement("bdi", { dir: "ltr" }, file.path), plan.search && /* @__PURE__ */ import_react9.default.createElement(import_react9.default.Fragment, null, " · ", t("findPosition", { line: file.line, column: file.column })), /* @__PURE__ */ import_react9.default.createElement("br", null), t(errorCode({ code: reason }))), /* @__PURE__ */ import_react9.default.createElement(Button, { "aria-describedby": id, onClick: (event) => retry(recovery, event.currentTarget) }, t(action)));
}
function Page({ t, useSessions, call, memory }) {
  const sessionId = useSessions(mainSession);
  const [listing, renderListing] = (0, import_react9.useState)(null);
  const directory = (0, import_react9.useRef)(null);
  function setListing(update2) {
    const next = typeof update2 === "function" ? update2(directory.current) : update2;
    directory.current = next;
    renderListing(next);
  }
  const [doc, setDoc] = (0, import_react9.useState)(null);
  const [ruleEpoch, setRuleEpoch] = (0, import_react9.useState)(0);
  const reuseUndo = (0, import_react9.useRef)(false);
  const [mode, setMode] = (0, import_react9.useState)("edit");
  const [inEditor, setInEditor] = (0, import_react9.useState)(false);
  const [busy, setBusy] = (0, import_react9.useState)("loading");
  const [error, setError] = (0, import_react9.useState)(null);
  const [{ active: readError, request: requestError, operation }, setFailures] = (0, import_react9.useState)({});
  function setRequestError(request, owner = doc) {
    setFailures((previous) => readErrors(owner, previous, request));
  }
  const [notice, setNotice] = (0, import_react9.useState)(null);
  const [latest, setLatest] = (0, import_react9.useState)(null);
  const [question, setQuestion] = (0, import_react9.useState)(null);
  const [checked, setChecked] = (0, import_react9.useState)(null);
  const sequence = (0, import_react9.useRef)(0);
  const registry = (0, import_react9.useRef)(0);
  const editor = (0, import_react9.useRef)(null);
  const returning = (0, import_react9.useRef)(false);
  const returnToText = (0, import_react9.useRef)(false);
  const reviewFocus = (0, import_react9.useRef)(null);
  const retryFocus = (0, import_react9.useRef)(null);
  const [validation2, setValidation] = (0, import_react9.useState)(null);
  const jump = (0, import_react9.useRef)(null);
  const [currentHit, setCurrentHit] = (0, import_react9.useState)(null);
  const shelf = memory.shelf;
  const dirty = changed(doc);
  const isRule = doc?.kind === "rules";
  const issue = targetIssue(doc, listing, sessionId);
  const failedRead = readRecovery(doc, listing, null, requestError);
  const currentRead = issue !== "sessionChanged" && readRecovery(doc, listing, issue, readError);
  const remoteFile = doc?.file && listing?.projectIssue === "remote";
  const invalid = validation2?.doc === doc && validation2?.code === error ? validation2?.field : null;
  const externalChange = dirty && !issue && !latest && entryConflict(doc, listing);
  const conflict = externalChange || conflictCodes.includes(error) && dirty;
  const enabled = isRule && doc.rules.filter((rule) => rule.enabled).length;
  const view = { doc, listing, sessionId, latest, checked, mode, busy, conflict };
  const live = (0, import_react9.useRef)(null);
  const currentView = () => live.current && { ...live.current, listing: directory.current };
  (0, import_react9.useLayoutEffect)(() => {
    live.current = view;
    const expired = checked && !currentReview(checked, view, shelf);
    const close = question?.stamp && !currentReview(question.stamp, view, shelf);
    if (expired || close) {
      setChecked(null);
      setNotice(null);
      if (close) setQuestion(null);
      if (!issue && !conflict && !busy) setError("reviewExpired");
    }
    return () => {
      live.current = null;
    };
  });
  const cursor = positionKey(doc);
  (0, import_react9.useLayoutEffect)(() => {
    if (busy || inEditor || !returning.current) return;
    returning.current = false;
    const targets = listTargets(doc?.kind);
    if (currentHit) targets.unshift(".dpm-find-results [aria-current=true]", ".dpm-find form input[type=search]");
    focusFirst(editor.current?.parentElement?.querySelector(".dpm-library"), targets);
  }, [busy, inEditor, doc?.kind, currentHit]);
  (0, import_react9.useLayoutEffect)(() => {
    const area = editor.current?.querySelector("#dpm-text");
    const pos = shelf.positions.get(cursor);
    if (area && mode === "edit") {
      if (returnToText.current) focusFirst(editor.current, [area]);
      area.setSelectionRange(pos?.start ?? 0, pos?.end ?? 0);
      area.scrollTop = pos?.top ?? 0;
    }
    returnToText.current = false;
  }, [cursor, mode, inEditor, shelf, doc?.editing]);
  (0, import_react9.useLayoutEffect)(() => {
    if (!busy && !retryFocus.current && inEditor && invalid && mode === "edit") focusFirst(editor.current, [`#dpm-${invalid}`]);
  }, [validation2, invalid, busy, inEditor, mode]);
  (0, import_react9.useLayoutEffect)(() => {
    if (!reviewFocus.current || busy) return;
    const target = reviewFocus.current;
    reviewFocus.current = null;
    if (target !== doc || !inEditor) return;
    if (latest) focusFirst(editor.current, mergeTargets);
    else if (mode === "reuse" && reuseUndo.current) focusFirst(editor.current, ["[data-reuse-undo]"]);
    else if (mode === "edit") focusFirst(
      editor.current?.closest(".dpm-root"),
      ["#dpm-error button", "#dpm-text", ".dpm-empty button", ".dpm-tabs [aria-pressed=true]"]
    );
    else if (mode === "diff") focusFirst(
      editor.current,
      [".dpm-rule-pages select", ".dpm-rule-diffs h3", ".dpm-diff-tools button", ".dpm-tabs [aria-pressed=true]"]
    );
  }, [doc, busy, inEditor, mode, latest, operation, error]);
  (0, import_react9.useLayoutEffect)(() => {
    if (!jump.current || busy) return;
    const { target, start, end } = jump.current;
    jump.current = null;
    const area = editor.current?.querySelector("#dpm-text");
    if (doc !== target || !area || mode !== "edit") return;
    if (start == null) {
      area.setSelectionRange(area.selectionStart, area.selectionStart);
      shelf.remember(doc, area);
      return;
    }
    area.setSelectionRange(start, end);
    area.focus();
    const rect = area.createValueRange?.(start, end).getClientRects()[0];
    if (rect) area.scrollTop += rect.top - area.getBoundingClientRect().top - area.clientHeight / 3;
    shelf.remember(doc, area);
  }, [busy, doc, mode, shelf]);
  async function run(task, accept, status = "loading", onFailure) {
    const ticket = ++sequence.current;
    setChecked(null);
    setBusy(status);
    setNotice(null);
    setRequestError(null);
    if (!onFailure) {
      setError(null);
      setValidation(null);
    }
    try {
      const result = await task();
      if (ticket === sequence.current) accept(result);
    } catch (err) {
      if (ticket === sequence.current) (onFailure ?? setError)(errorCode(err));
    } finally {
      if (ticket === sequence.current) setBusy(null);
    }
  }
  function show(next, tab = "edit", focus = true, transition) {
    if (!shelf.track(next)) {
      setError("DRAFT_LIMIT");
      return false;
    }
    if (!next.file || next.file.id !== currentHit?.id) setCurrentHit(null);
    const paused = shelf.paused(next);
    if (paused && focus) reviewFocus.current = next;
    setDoc(next);
    setMode(paused ? "diff" : tab);
    setInEditor(focus);
    setChecked(null);
    setValidation(null);
    setLatest(paused?.latest ?? null);
    setError(null);
    setNotice(null);
    setFailures((previous) => shownReadErrors(doc, next, previous, transition));
    return true;
  }
  async function probeProjects(workspaceIds, ticket, retry = false) {
    const request = { workspaceIds, retry };
    setListing((current) => beginGroups(current, request));
    const rows = await fetchBatch(call, workspaceIds);
    if (ticket === registry.current) setListing((current) => applyGroups(current, rows, request));
  }
  async function populate(data, active) {
    const ticket = ++registry.current;
    try {
      const result = await call("projectIndex", {});
      if (ticket !== registry.current) return;
      const workspaces = projectIndex(result?.workspaces, ticket);
      setListing((current) => ({ ...current, indexPending: false, workspaces }));
      for (const ids of projectBatches(workspaces, data.cwd, active, data.currentWorkspaceId)) {
        await probeProjects(ids, ticket);
        if (ticket !== registry.current) return;
      }
    } catch {
      if (ticket === registry.current) setListing((current) => ({ ...current, indexPending: false, registryError: true }));
    }
  }
  function retryProject(id) {
    if (issue && doc?.file?.workspaceId === id) setFailures((previous) => ({ ...previous, active: deferredRead(doc, previous.active) }));
    return probeProjects([id], registry.current, true);
  }
  function load(active = shelf.last(), focus = !!active) {
    return run(() => call("list", { sessionId }), (result) => {
      const data = checkedListing(result, directory.current);
      const next = listingTarget(shelf, data, active);
      setListing({ ...data, workspaces: [], indexPending: true });
      void populate(data, next.file?.workspaceId);
      const keep = keepReuse(mode, doc, next);
      if (!(keep && next === doc && reuseUndo.current)) show(next, keep ? "reuse" : "edit", focus, { reset: true });
      if (!next.file) setError(shelf.issue(next, data));
      else if (next.file.workspaceId || !targetIssue(next, data, sessionId)) {
        if (changed(next)) verifyFile(next);
        else openFile(next.file, null, focus, "refresh");
      }
    }, "loading", (code) => setRequestError({ code }));
  }
  (0, import_react9.useLayoutEffect)(() => {
    setQuestion(null);
    setListing(null);
    setDoc(null);
    returning.current = false;
    setCurrentHit(null);
    jump.current = null;
    retryFocus.current = null;
    setChecked(null);
    setLatest(null);
    setError(null);
    setFailures({});
    setNotice(null);
    if (sessionId === void 0) setBusy("switchingSession");
    else void load();
    return () => {
      sequence.current++;
      registry.current++;
    };
  }, [sessionId]);
  function confirm(message2, label, action, safe = false, stamp) {
    setQuestion({ message: message2, label, action, safe, stamp, trigger: question?.trigger ?? document.activeElement });
  }
  function update(next) {
    if (!shelf.track(next)) {
      setError("DRAFT_LIMIT");
      return false;
    }
    setDoc(next);
    setChecked(null);
    setLatest(null);
    setNotice(null);
    setValidation(null);
    setRequestError(null, next);
    if (error === "reuseVersionChanged") setError("STALE_VERSION");
    else if (!conflict) setError(null);
    return true;
  }
  const ruleDraft = isRule ? doc : shelf.entries.get("rules") ?? (listing && rulesDoc(listing));
  const mergingRules = !!(isRule && latest || ruleDraft && shelf.paused(ruleDraft));
  function select(id, tab = "edit") {
    if (isRule && latest) {
      reviewFocus.current = doc;
      setInEditor(true);
      return true;
    }
    return editRules({ ...ruleDraft, selected: id ?? null }, tab);
  }
  function locateProblem(problem) {
    if (busy || mergingRules || shelf.get(ruleDraft) !== ruleDraft) return false;
    const next = problemDraft(ruleDraft, problem);
    return !!next && editRules(next, "edit", problem);
  }
  function editRules(next, tab = "edit", problem) {
    if (mergingRules && next.rules !== ruleDraft.rules) {
      setError("mergeLocked");
      return false;
    }
    if (!show(next, tab)) return false;
    const report = (issue2) => {
      if (issue2) setError(issue2);
      else if (problem) {
        setValidation({ ...problem, doc: next });
        setError(problem.code);
      }
    };
    if (!isRule && changed(next)) {
      run(() => readComparison(next, sessionId, call), (data) => {
        setListing((current) => ({ ...current, ...data }));
        report(shelf.issue(next, data));
      });
    } else if (isRule && conflict) setError("STALE_RULES");
    else if (changed(next)) report(shelf.issue(next, listing));
    return true;
  }
  function add() {
    const id = crypto.randomUUID();
    return editRules({ ...ruleDraft, selected: id, rules: [...ruleDraft.rules, { id, name: "", text: "", enabled: false }] });
  }
  function resume(draft) {
    if (draft.kind === "rules") return select(draft.selected);
    setCurrentHit(null);
    if (draft !== doc && !show(draft)) return;
    if (draft === doc && latest) reviewFocus.current = doc;
    setInEditor(true);
    if (targetIssue(draft, directory.current, sessionId) === "sessionChanged") return;
    if (retryScope(draft.file, directory.current) === "file") return verifyFile(draft);
    setFailures((previous) => ({ ...previous, active: deferredRead(draft, previous.active) }));
  }
  function verifyFile(draft) {
    const validate = bindFileRead(draft.file, directory.current);
    return run(() => readComparison(draft, sessionId, call), (value) => {
      validate(value, directory.current);
      setListing((current) => updateFileStatus(current, value));
      setFailures((previous) => readErrors(draft, previous, null, value));
      setError(shelf.issue(draft, value));
    }, "loading", (code) => setRequestError({ file: draft.file, verify: true, code }, draft));
  }
  function readFile(plan, focus) {
    if (plan.action === "open") return openFile(plan.file, plan.search);
    if (focus) setInEditor(true);
    if (plan.action === "verify") return verifyFile(plan.doc);
    if (plan.action === "refresh") return openFile(plan.file, null, focus, "refresh");
    setCurrentHit(null);
    setChecked(null);
    setRequestError(null);
    if (!latest && mode !== "reuse") setMode("edit");
  }
  function selectFile(file, search) {
    const plan = fileReadPlan(doc, file, readError, search);
    if (file.status === "unavailable" && !targetsDoc(doc, file) && !targetsDoc({ file }, failedRead?.file)) {
      setChecked(null);
      setNotice(null);
      setRequestError({ file, code: errorCode({ code: file.reason || "IO_ERROR" }) });
      return;
    }
    return readFile(plan, true);
  }
  function focusUndo() {
    retryFocus.current = null;
    reviewFocus.current = live.current?.doc;
    setInEditor(true);
  }
  function openFile(file, search, focus = true, intent = "open") {
    const refresh = intent === "refresh";
    const validate = bindFileRead(file, directory.current);
    const selector2 = search && targetsDoc(doc, file) ? doc.file : file;
    return run(() => openEntry(shelf, selector2, sessionId, call), ({ value, next, issue: stale2 }) => {
      validate(value, directory.current);
      setListing((current) => updateFileStatus(current, value));
      const guard = reuseReadGuard(mode, doc, next, reuseUndo.current, intent);
      if (guard) {
        focusUndo();
        setFailures((previous) => readErrors(doc, previous, guard === "reuseOpenUndo" ? { code: guard } : null, value));
        if (guard === "reuseVersionChanged") setError(guard);
        return;
      }
      if (refresh && !stale2 && keepReuse(mode, doc, next) && !shelf.get(next)) {
        if (error === "reuseVersionChanged") setError(null);
        setFailures((previous) => readErrors(doc, previous, null, value));
        return;
      }
      if (!show(next, "edit", focus, { accepted: value })) return;
      if (intent === "leaveReuse") reviewFocus.current = next;
      setCurrentHit(search ? file : null);
      if (stale2) setError(stale2);
      if (!search) return;
      if (shelf.paused(next)) {
        setNotice("mergeHit");
        return;
      }
      const moved = file.version !== value.version || next.text !== value.text;
      const pos = locateHit(file, next.text, search.query, search.caseSensitive, !moved);
      if (!pos) {
        jump.current = { target: next };
        if (stale2) setNotice("hitGone");
        else setError("hitGone");
        return;
      }
      jump.current = { target: next, ...pos };
      if (moved) setNotice("hitMoved");
    }, "loading", (code) => setRequestError({ file, search, code, refresh: refresh || intent === "leaveReuse" }, live.current?.doc));
  }
  function retryRead(recovery, trigger) {
    if (busy) return;
    const { file, scope, retry } = recovery;
    if (trigger === document.activeElement) retryFocus.current = { trigger, file };
    if (scope === "project") return retryProject(file.workspaceId);
    if (scope === "refresh") return load(doc, inEditor);
    return readFile(retry, inEditor);
  }
  (0, import_react9.useLayoutEffect)(() => {
    const pending = retryFocus.current;
    if (!pending || busy) return;
    const { file, trigger } = pending;
    const target = [failedRead, currentRead].find((item) => item && targetsDoc({ file: item.file }, file));
    if (target?.scope === "wait") return;
    retryFocus.current = null;
    if (document.activeElement !== document.body && document.activeElement !== trigger) return;
    const root = editor.current?.closest(".dpm-root");
    const actions = target ? [`[aria-describedby="${target === failedRead ? "dpm-failed" : "dpm-current"}"]`] : [];
    focusFirst(root, [
      ...actions,
      "#dpm-error button",
      ...mergeTargets,
      ".dpm-reuse-pick select",
      ".dpm-reuse button",
      "#dpm-text",
      ".dpm-empty button",
      ".dpm-tabs [aria-pressed=true]",
      ...listTargets(doc?.kind),
      ".dpm-head button:not(.back)"
    ]);
  });
  function discard() {
    confirm(t("discardQ"), t("discard"), () => {
      if (!shelf.forget(doc)) return;
      if (isRule) setRuleEpoch((epoch) => epoch + 1);
      show(shelf.entries.get("rules") ?? rulesDoc(listing), "edit", false, { reset: true });
      if (isRule || issue || error === "INVALID_FILE") return load(null);
      openFile(doc.file);
    });
  }
  function check() {
    if (!dirty || busy || issue || conflict || latest) return;
    const stamp = reviewStamp(view, shelf);
    if (!stamp) {
      setChecked(null);
      setError("reviewExpired");
      return;
    }
    const problem = reviewProblem(doc);
    if (problem) {
      const next = isRule ? problemDraft(doc, problem) : doc;
      if (!next) {
        setError(problem.code);
        return;
      }
      if (isRule) {
        if (!show(next)) return;
      } else {
        setChecked(null);
        setNotice(null);
        setMode("edit");
        setInEditor(true);
      }
      setValidation({ ...problem, doc: next });
      setError(problem.code);
      return;
    }
    run(() => call(isRule ? "previewRules" : fileEndpoint("preview", doc.file), payload(doc, sessionId)), (preview) => {
      const next = acceptPreview(stamp, currentView(), shelf, preview);
      setFailures((previous) => readErrors(next.doc, previous, null, next.doc.file));
      reviewFocus.current = next.doc;
      setDoc(next.doc);
      setChecked(next.checked);
      setLatest(null);
      setMode("diff");
      setInEditor(true);
    }, "working");
  }
  function compareLatest() {
    const stamp = reviewStamp(view, shelf);
    if (!stamp) {
      setRequestError({ code: "reviewExpired" });
      return;
    }
    run(() => readComparison(doc, sessionId, call), (value) => {
      if (!currentReview(stamp, currentView(), shelf)) throw { code: "reviewExpired" };
      setError(null);
      setValidation(null);
      setFailures((previous) => readErrors(doc, previous, null, isRule ? void 0 : value));
      reviewFocus.current = doc;
      setLatest(value);
      setMode("diff");
      setChecked(null);
      setInEditor(true);
      setListing((current) => isRule ? { ...current, ...value } : updateFileStatus(current, value));
    }, "loading", (code) => setRequestError({ code, label: "compareFailed" }));
  }
  const blockAdopt = !!issue || error === "mergeAdvanced";
  function acceptLatest(merged) {
    if (shelf.get(doc) !== doc) return;
    const decision = mergeDecision(merged);
    if (decision && !decision.question) {
      shelf.finish(doc);
      if (show(merged)) reviewFocus.current = merged;
      if (error === "mergeAdvanced") setError(isRule ? "STALE_RULES" : "STALE_VERSION");
      return;
    }
    if (issue || merged && blockAdopt) return;
    const stamp = reviewStamp(view, shelf);
    if (!stamp) {
      setError("reviewExpired");
      return;
    }
    confirm(t(decision?.question ?? "mergeReload"), t(decision?.label ?? "useLatest"), () => {
      if (!currentReview(stamp, currentView(), shelf)) {
        setError("reviewExpired");
        return;
      }
      run(() => reloadComparison(doc, latest, sessionId, call, !!merged), ({ fresh, next }) => {
        if (!currentReview(stamp, currentView(), shelf) || !shelf.forget(doc)) throw { code: "reviewExpired" };
        setListing((current) => isRule ? { ...current, ...fresh } : updateFileStatus(current, fresh));
        if (show(next, "edit", true, { accepted: next.file })) reviewFocus.current = next;
        if (merged) setNotice("mergeAdopted");
      }, "loading", (code) => code === "mergeAdvanced" ? setError(code) : setRequestError({ code, label: "adoptFailed" }));
    }, false, stamp);
  }
  function dismiss(suggestion) {
    return call("dismiss", { sessionId, token: suggestion.token });
  }
  function proposalFailure(code) {
    if (code === "proposalReuseUndo") focusUndo();
    setRequestError({ code: conflictCodes.includes(code) ? "proposalBaseChanged" : code });
  }
  function reviewSuggestion() {
    const trigger = document.activeElement;
    run(() => reviewProposal(shelf, sessionId, listing.suggestion, call), ({ preview, previous, recheck }) => {
      const target = preview.file?.path ?? t("rules");
      if (!recheck) return setQuestion({ message: t("proposalUnchanged", { target }), preview, trigger });
      const accept = () => run(() => recheck(reuseUndo.current), (take) => {
        const next = take(directory.current, reuseUndo.current);
        if (!show(next, "diff", true, { accepted: next.file })) return;
        reviewFocus.current = next;
        setListing((current) => next.file ? updateFileStatus(current, next.file) : { ...current, revision: next.revision, rules: next.base });
      }, "working", proposalFailure);
      setQuestion({
        message: t(previous ? "reviewReplacement" : "reviewTarget", { target }),
        preview,
        safe: true,
        trigger,
        label: t(previous ? "replaceDraft" : "useProposal"),
        action: previous ? () => setQuestion({
          message: t("replaceProposalQ", { target }),
          label: t("replaceDraft"),
          trigger,
          action: accept
        }) : accept
      });
    }, "loading", proposalFailure);
  }
  function save(confirmed = false) {
    if (!checkedAction(checked, currentView(), shelf)) {
      if (live.current?.checked === checked) {
        setChecked(null);
        setError("reviewExpired");
      }
      return;
    }
    if (confirmed !== true && destructive(doc)) {
      return confirm(isRule ? t("revokeAll") : t("clearConfirm", { path: doc.file.path }), t(saveLabel), () => save(true), false, checked);
    }
    void memory.save(() => run(() => commitDraft(doc, sessionId, call), ({ value, verified }) => {
      if (!shelf.forget(doc)) {
        setError("UNKNOWN_SAVE");
        return;
      }
      if (doc.proposal) void call("retireSuggestion", { sessionId: doc.proposedIn, token: doc.proposal }).catch(() => {
      });
      const suggestion = doc.proposal === listing.suggestion?.token ? null : listing.suggestion;
      if (isRule) {
        setListing((current) => ({ ...current, ...value, suggestion }));
        show(rulesDoc(value, doc.selected));
        setNotice("savedRules");
      } else {
        setListing((current) => ({ ...updateSavedStatus(current, value, checked), suggestion }));
        show(fileDoc(value, sessionId), "edit", true, { accepted: value });
        setNotice("savedFile");
      }
      if (verified) setNotice("verifiedSave");
    }, "saving"), () => {
      setNotice(null);
      setError("SAVE_BUSY");
    });
  }
  function switchTab(tab, explicitReturn = false) {
    if (tab !== "reuse" && mode === "reuse") {
      const needsRead = error === "reuseVersionChanged" || !!currentRead || entryConflict(doc, directory.current);
      const exit = reuseExitPlan(tab, reuseUndo.current, needsRead, explicitReturn);
      if (exit === "protect") {
        if (error !== "reuseVersionChanged") setRequestError({ code: "reuseOpenUndo" });
        focusUndo();
        focusFirst(editor.current, ["[data-reuse-undo]"]);
        return;
      }
      if (exit === "reload") return openFile(doc.file, null, true, "leaveReuse");
      if (["proposalReuseUndo", "reuseOpenUndo"].includes(operation?.code)) setRequestError(null);
    }
    if (tab !== "diff") setChecked(null);
    if (tab === "diff" && !latest && !conflict && dirty && !issue) {
      check();
      return;
    }
    if (tab === "reuse" && mode !== "reuse") {
      const next = forReuse(doc, sessionId);
      if (next !== doc && !update(next)) return;
    }
    setMode(tab);
  }
  const saveLabel = checkedAction(checked, view, shelf);
  const submit = saveLabel ? save : check;
  const message = notice ? t(notice) : saveLabel && inEditor && !busy && !error && !operation && t("reviewReady", { action: t(saveLabel) });
  const shared = import_react9.default.useMemo(() => sharedBy(listing, doc?.file), [listing, doc?.file]);
  const showProposal = listing?.suggestion && listing.suggestion.token !== doc?.proposal;
  const explain = (code) => t(issue && ["reuseOpenUndo", "reuseVersionChanged", "proposalReuseUndo"].includes(code) ? "reuseEntryUndo" : code);
  const header = doc && /* @__PURE__ */ import_react9.default.createElement(import_react9.default.Fragment, null, /* @__PURE__ */ import_react9.default.createElement("div", { className: "dpm-line dpm-meta" }, /* @__PURE__ */ import_react9.default.createElement("h2", null, isRule ? t("rules") : doc.file.name), /* @__PURE__ */ import_react9.default.createElement("small", null, isRule ? t("scope") : doc.file.workspaceTitle || t(doc.file.scope)), isRule && !latest && /* @__PURE__ */ import_react9.default.createElement("small", { className: "dpm-stats" }, t("active", { count: enabled, total: doc.rules.length }))), !isRule && /* @__PURE__ */ import_react9.default.createElement("div", { className: "dpm-path", dir: "auto" }, doc.file.path), shared.length > 1 && /* @__PURE__ */ import_react9.default.createElement("details", { className: "dpm-shared" }, /* @__PURE__ */ import_react9.default.createElement("summary", null, t("sharedFile", { count: shared.length })), shared.map((group) => /* @__PURE__ */ import_react9.default.createElement("p", { key: group.key }, group.title, " · ", group.path))), doc.file?.scope === "project" && !doc.file.workspaceId && /* @__PURE__ */ import_react9.default.createElement("p", { className: "dpm-hint" }, t("sessionBound")), doc.proposal && /* @__PURE__ */ import_react9.default.createElement("div", { className: "dpm-message warn" }, t("proposalDraft")));
  function cancelMerge() {
    const cancel = () => {
      shelf.finish(doc);
      if (show(doc)) reviewFocus.current = doc;
      setError(isRule ? "STALE_RULES" : "STALE_VERSION");
    };
    if (shelf.paused(doc)) confirm(t("mergeCancelQuestion"), t("mergeDrop"), cancel);
    else cancel();
  }
  return /* @__PURE__ */ import_react9.default.createElement("div", { className: "dpm-root", "aria-busy": !!busy, onKeyDown: (event) => reviewShortcut(
    event,
    question || latest || conflict || busy || !doc || mode === "reuse" || !editor.current?.contains(event.target),
    check
  ) }, /* @__PURE__ */ import_react9.default.createElement("style", null, style_default), /* @__PURE__ */ import_react9.default.createElement("style", null, paging_default), /* @__PURE__ */ import_react9.default.createElement("div", { className: "dpm-page" }, /* @__PURE__ */ import_react9.default.createElement("header", { className: "dpm-line dpm-head", "data-window-drag": "" }, inEditor && /* @__PURE__ */ import_react9.default.createElement(Button, { variant: "back", icon: "back", disabled: !!busy, onClick: () => {
    returning.current = true;
    setInEditor(false);
  } }, t("back")), /* @__PURE__ */ import_react9.default.createElement("h1", null, t("title")), /* @__PURE__ */ import_react9.default.createElement("span", { className: "dpm-flex" }), !inEditor && mode === "reuse" && reuseUndo.current && /* @__PURE__ */ import_react9.default.createElement(
    Button,
    {
      variant: "back",
      disabled: !!busy,
      onClick: focusUndo
    },
    t("returnToReuse")
  ), dirty && /* @__PURE__ */ import_react9.default.createElement("span", { className: "dpm-dirty", title: t("draftNote") }, t("dirty")), /* @__PURE__ */ import_react9.default.createElement(Button, { icon: "refresh", disabled: !!busy, onClick: () => doc ? load(doc, inEditor) : load() }, t(listing ? "refresh" : "retry"))), busy && /* @__PURE__ */ import_react9.default.createElement("div", { role: "status", className: "dpm-loading" }, /* @__PURE__ */ import_react9.default.createElement("progress", { "aria-label": t(busy) }), t(busy)), !busy && failedRead && /* @__PURE__ */ import_react9.default.createElement(ReadNotice, { t, recovery: failedRead, retry: retryRead, id: "dpm-failed" }), !busy && operation && /* @__PURE__ */ import_react9.default.createElement("div", { role: "alert", className: "dpm-message error" }, operation.label && t(operation.label), " ", explain(operation.code)), (error || externalChange) && /* @__PURE__ */ import_react9.default.createElement("div", { role: "alert", "aria-atomic": "true", id: "dpm-error", className: "dpm-message error" }, explain(error || "STALE_VERSION"), conflict && !issue && !latest && /* @__PURE__ */ import_react9.default.createElement(Button, { onClick: compareLatest, disabled: !!busy }, t("checkLatest"))), message && /* @__PURE__ */ import_react9.default.createElement("div", { role: "status", className: notice === "hitGone" ? "dpm-message warn" : "dpm-message ok" }, message), !busy && currentRead && /* @__PURE__ */ import_react9.default.createElement(ReadNotice, { t, recovery: currentRead, retry: retryRead, id: "dpm-current" }), issue === "sessionChanged" && /* @__PURE__ */ import_react9.default.createElement("div", { role: "alert", className: "dpm-message warn" }, t(issue)), showProposal && /* @__PURE__ */ import_react9.default.createElement("div", { className: "dpm-message" }, t("proposal"), /* @__PURE__ */ import_react9.default.createElement(Button, { onClick: reviewSuggestion, disabled: !!busy }, t("viewProposal")), /* @__PURE__ */ import_react9.default.createElement(Button, { disabled: !!busy, onClick: () => run(() => dismiss(listing.suggestion), () => setListing((current) => ({ ...current, suggestion: null })), "loading", proposalFailure) }, t("dismiss"))), listing && doc && /* @__PURE__ */ import_react9.default.createElement("fieldset", { disabled: !!busy, className: "dpm-work", "data-editor": inEditor }, /* @__PURE__ */ import_react9.default.createElement(
    Library,
    {
      ...{ t, listing, doc, select, selectFile, add, ruleDraft, mergingRules, editRules, locateProblem, resume, retryProject, call },
      drafts: shelf.entries,
      currentHit,
      isMerging: (draft) => draft === doc ? !!latest : !!shelf.paused(draft),
      onScopeChange: (searched, result) => setListing((current) => invalidateProjects(current, searched, result)),
      onHit: (hit, query, caseSensitive) => selectFile(hit, { query, caseSensitive })
    }
  ), /* @__PURE__ */ import_react9.default.createElement(
    "article",
    {
      className: "dpm-editor",
      ref: editor,
      onSelect: (e) => shelf.remember(doc, e.target),
      onScrollCapture: (e) => shelf.remember(doc, e.target)
    },
    !latest && header,
    !latest && mode !== "reuse" && /* @__PURE__ */ import_react9.default.createElement(Insights, { ...{ t, doc, select } }),
    !latest && /* @__PURE__ */ import_react9.default.createElement("div", { className: "dpm-tabs" }, (isRule ? ["edit", "diff", "preview"] : doc.editing && !conflict && !issue ? ["edit", "diff", "reuse"] : ["edit", "diff"]).map((tab) => /* @__PURE__ */ import_react9.default.createElement("button", { type: "button", key: tab, "aria-pressed": mode === tab, onClick: () => switchTab(tab) }, t(tab)))),
    latest ? /* @__PURE__ */ import_react9.default.createElement(Merge, { ...{ doc, latest, t, shelf, blockAdopt, header }, onAccept: acceptLatest }, /* @__PURE__ */ import_react9.default.createElement(Button, { disabled: !!issue, onClick: () => acceptLatest() }, t("useLatest")), /* @__PURE__ */ import_react9.default.createElement(Button, { onClick: cancelMerge }, t("mergeCancel"))) : mode === "reuse" ? /* @__PURE__ */ import_react9.default.createElement(
      Reuse,
      {
        ...{ doc, listing, t, sessionId, call, update, busy, issue, inEditor, reuseUndo },
        conflict: conflict || error === "reuseVersionChanged",
        onClose: () => {
          returnToText.current = true;
          switchTab("edit", true);
        }
      }
    ) : mode === "diff" ? /* @__PURE__ */ import_react9.default.createElement(Difference, { t, doc }) : mode === "preview" ? /* @__PURE__ */ import_react9.default.createElement(PromptPreview, { key: doc.revision, t, rules: doc.rules }) : isRule ? /* @__PURE__ */ import_react9.default.createElement(RuleEditor, { key: JSON.stringify([sessionId, doc.selected, doc.revision, ruleEpoch]), ...{ t, doc, update, add, confirm, invalid } }) : /* @__PURE__ */ import_react9.default.createElement(FileEditor, { ...{ t, doc, update, invalid } }),
    !latest && mode !== "reuse" && /* @__PURE__ */ import_react9.default.createElement("footer", null, dirty && !isRule && !doc.text.trim() && /* @__PURE__ */ import_react9.default.createElement("p", { className: "dpm-red" }, t(doc.file.version === null ? "emptyFile" : "clearFile")), /* @__PURE__ */ import_react9.default.createElement("p", null, t(isRule ? "rulesNote" : remoteFile ? "remoteFile" : sessionId === null ? "defaultPolicyNote" : "fileNote")), /* @__PURE__ */ import_react9.default.createElement("div", { className: "dpm-line dpm-actions" }, dirty && /* @__PURE__ */ import_react9.default.createElement(Button, { onClick: discard }, t("discard")), /* @__PURE__ */ import_react9.default.createElement(
      Button,
      {
        variant: "primary",
        title: t("reviewShortcut"),
        "aria-keyshortcuts": submit === check ? "Control+s Meta+s" : void 0,
        disabled: !dirty || !!issue || conflict,
        onClick: submit
      },
      t(saveLabel ?? "check")
    )))
  ))), question && /* @__PURE__ */ import_react9.default.createElement(Confirm, { key: question.preview ? "review" : "decision", t, question, close: () => setQuestion(null) }));
}
var inject = ["slots", "locale", "connection"];
function apply(ctx) {
  const memory = { shelf: createDrafts(), save: singleFlight() };
  ctx.effect(() => {
    const guard = (event) => guardDrafts(memory.shelf, event);
    window.addEventListener("beforeunload", guard);
    return () => {
      window.removeEventListener("beforeunload", guard);
      memory.shelf.clear();
    };
  }, "prompt-manager: guard unsaved drafts");
  ctx.effect(() => ctx.locale.register(ID, dictionary), "prompt-manager: dictionaries");
  const t = ctx.locale.bind(ID);
  async function call(endpoint, input) {
    const result = await ctx.connection.rpc.call(CHANNEL, endpoint, input);
    if (!result.ok) throw result.error;
    return result.value;
  }
  ctx.effect(() => ctx.slots.inject("main", () => ctx.slots.register(
    { name: "main", key: ID, locale: ID },
    (props) => /* @__PURE__ */ import_react9.default.createElement(Page, { ...props, t, call, memory })
  )), "prompt-manager: panel");
  ctx.effect(() => ctx.slots.inject("sidebar.panellist", () => ctx.slots.register(
    { name: "sidebar.panellist", id: ID, order: 32, label: () => t("nav"), locale: ID },
    ({ size }) => /* @__PURE__ */ import_react9.default.createElement(Icon, { size })
  )), "prompt-manager: sidebar");
}
return module.exports;
}});
