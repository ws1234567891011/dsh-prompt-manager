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
var import_react2 = __toESM(require("react"), 1);

// lib/shared.js
var CHANNEL = "/ws-dsh-prompt-manager";
var MAX_RULES = 128;
var MAX_NAME = 80;
var MAX_ACTIVE_BYTES = 65536;
var MAX_TOTAL_BYTES = 524288;
function assemble(rules) {
  return rules.filter((rule) => rule.enabled).map((rule) => rule.text.trim()).filter(Boolean).join("\n\n");
}
function sameRules(a, b) {
  return a.length === b.length && a.every((rule, i) => rule.id === b[i].id && rule.enabled === b[i].enabled && rule.name.trim() === b[i].name.trim() && rule.text === b[i].text);
}
function ruleProblem(rules) {
  if (rules.length > MAX_RULES) return "RULE_LIMIT";
  const seen = /* @__PURE__ */ new Set();
  let bytes = 0;
  const encoder = new TextEncoder();
  for (const rule of rules) {
    if (seen.has(rule.id)) return "DUPLICATE_ID";
    seen.add(rule.id);
    const name = rule.name.trim();
    if (!name || name.length > MAX_NAME || /[\r\n\0]/.test(name)) return "RULE_NAME";
    if (!rule.text.trim()) return "RULE_TEXT";
    if (!rule.name.isWellFormed() || !rule.text.isWellFormed() || rule.text.includes("\0")) return "INVALID_TEXT";
    bytes += encoder.encode(rule.text).length;
    if (bytes > MAX_TOTAL_BYTES) return "TOTAL_LIMIT";
  }
  if (encoder.encode(assemble(rules)).length > MAX_ACTIVE_BYTES) return "ACTIVE_LIMIT";
  return null;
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

// node_modules/diff/libesm/diff/line.js
var LineDiff = class extends Diff {
  constructor() {
    super(...arguments);
    this.tokenize = tokenize;
  }
  equals(left, right, options) {
    if (options.ignoreWhitespace) {
      if (!options.newlineIsToken || !left.includes("\n")) {
        left = left.trim();
      }
      if (!options.newlineIsToken || !right.includes("\n")) {
        right = right.trim();
      }
    } else if (options.ignoreNewlineAtEof && !options.newlineIsToken) {
      if (left.endsWith("\n")) {
        left = left.slice(0, -1);
      }
      if (right.endsWith("\n")) {
        right = right.slice(0, -1);
      }
    }
    return super.equals(left, right, options);
  }
};
var lineDiff = new LineDiff();
function diffLines(oldStr, newStr, options) {
  return lineDiff.diff(oldStr, newStr, options);
}
function tokenize(value, options) {
  if (options.stripTrailingCr) {
    value = value.replace(/\r\n/g, "\n");
  }
  const retLines = [], linesAndNewlines = value.split(/(\n|\r\n)/);
  if (!linesAndNewlines[linesAndNewlines.length - 1]) {
    linesAndNewlines.pop();
  }
  for (let i = 0; i < linesAndNewlines.length; i++) {
    const line = linesAndNewlines[i];
    if (i % 2 && !options.newlineIsToken) {
      retLines[retLines.length - 1] += line;
    } else {
      retLines.push(line);
    }
  }
  return retLines;
}

// ui/model.js
function mainSession(state) {
  return Object.values(state.byId).find((item) => (item.retainedBy.mainView ?? 0) > 0)?.id ?? null;
}
var pathKey = (path) => /^[a-z]:[\\/]/i.test(path) ? path.replaceAll("\\", "/").toLowerCase() : path;
var leaf = (path) => path.split(/[\\/]/).filter(Boolean).at(-1) || path;
function projectGroups({ workspaces = [], cwd, projectRoot, files }) {
  const current = cwd && workspaces.find((item) => pathKey(item.path) === pathKey(cwd));
  const groups = workspaces.map((item) => ({ ...item, key: `workspace:${item.workspaceId}`, current: item === current }));
  if (current) return [groups.find((group) => group.current), ...groups.filter((group) => !group.current)];
  if (!cwd) return groups;
  return [{
    key: `session:${cwd}`,
    current: true,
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
function updateFileStatus(listing, value) {
  const update = (files) => files.map((file) => pathKey(file.path) !== pathKey(value.path) ? file : { ...file, status: value.status, size: value.size, reason: value.reason });
  return {
    ...listing,
    files: update(listing.files),
    workspaces: listing.workspaces.map((group) => ({ ...group, files: update(group.files) }))
  };
}
function targetIssue(doc, listing, sessionId) {
  const file = doc?.file;
  if (file?.scope !== "project") return null;
  if (!file.workspaceId) return sessionId !== doc.sessionId ? "sessionChanged" : null;
  const group = listing?.workspaces.find((item) => item.workspaceId === file.workspaceId);
  return group?.files.some((item) => item.id === file.id && item.status !== "unavailable") ? null : "workspaceChanged";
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
  if (doc.kind === "rules") return { ...doc, rules: preview.rules };
  return { ...doc, text: preview.after };
}
function destructive(doc) {
  if (doc.kind === "rules") return !!assemble(doc.base) && !assemble(doc.rules);
  return doc.file.version !== null && doc.file.text.length > 0 && !doc.text.trim();
}
function payload(doc) {
  if (doc.kind === "rules") return { revision: doc.revision, rules: doc.rules };
  return { ...fileTarget(doc.file, doc.sessionId), version: doc.file.version, text: doc.text };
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
function compare(before, after) {
  if (before === after) return [];
  if (before.length + after.length > 3e5) return null;
  const parts = diffLines(before, after, { timeout: 80, maxEditLength: 512 });
  return parts?.map((part) => ({ kind: part.added ? "add" : part.removed ? "del" : "context", text: part.value })) ?? null;
}

// ui/components.jsx
var import_react = __toESM(require("react"), 1);

// ui/drafts.js
var MAX_DRAFTS = 8;
var draftKey = (doc) => doc.kind === "rules" ? "rules" : pathKey(doc.file.path);
var positionKey = (doc) => doc?.kind === "rules" ? `rules:${doc.selected}` : doc && draftKey(doc);
function createDrafts() {
  const entries = /* @__PURE__ */ new Map(), positions = /* @__PURE__ */ new Map();
  function forget(doc) {
    const key = draftKey(doc);
    if (entries.get(key) !== doc) return false;
    entries.delete(key);
    if (key === "rules") {
      for (const name of positions.keys()) if (name.startsWith("rules:")) positions.delete(name);
    } else positions.delete(key);
    return true;
  }
  return {
    entries,
    positions,
    forget,
    get: (doc) => entries.get(draftKey(doc)),
    last: () => Array.from(entries.values()).at(-1),
    track(doc) {
      const key = draftKey(doc);
      if (!changed(doc)) {
        if (entries.has(key)) forget(entries.get(key));
        return true;
      }
      if (entries.size >= MAX_DRAFTS && !entries.has(key)) return false;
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
  return /* @__PURE__ */ import_react.default.createElement(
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
    /* @__PURE__ */ import_react.default.createElement("path", { d: paths[name] })
  );
}
function Button({ icon, children, label, variant = "", ...rest }) {
  return /* @__PURE__ */ import_react.default.createElement("button", { type: "button", className: "dpm-button " + variant, "aria-label": label, title: label, ...rest }, icon && /* @__PURE__ */ import_react.default.createElement(Icon, { name: icon }), children);
}
function FileRows({ files, group, t, selected, selectFile }) {
  const nested = group && group.projectRoot !== group.path;
  return files.map((file, i) => {
    const relative = nested && file.directory.slice(group.projectRoot.length).replace(/^[\\/]/, "");
    return /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, { key: file.id }, nested && file.directory !== files[i - 1]?.directory && /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-folder", title: file.directory }, /* @__PURE__ */ import_react.default.createElement(Icon, { name: "folder", size: 14 }), /* @__PURE__ */ import_react.default.createElement("span", null, relative || leaf(file.directory))), /* @__PURE__ */ import_react.default.createElement(
      "button",
      {
        type: "button",
        className: "dpm-row",
        title: file.path + (file.reason ? " · " + t(file.reason) : ""),
        "aria-pressed": selected === file.id,
        onClick: () => selectFile(file)
      },
      /* @__PURE__ */ import_react.default.createElement(Icon, { name: "file" }),
      /* @__PURE__ */ import_react.default.createElement("span", { className: "dpm-name" }, group ? "" : leaf(file.directory) + "/", file.name),
      /* @__PURE__ */ import_react.default.createElement("small", { className: file.status }, t(file.status))
    ));
  });
}
function Projects({ t, listing, selected, selectFile }) {
  const [query, setQuery] = import_react.default.useState("");
  const [existingOnly, setExistingOnly] = import_react.default.useState(false);
  const [overrides, setOverrides] = import_react.default.useState({});
  const groups = import_react.default.useMemo(() => projectGroups(listing), [listing]);
  const visible = import_react.default.useMemo(() => filterProjects(groups, query, existingOnly), [groups, query, existingOnly]);
  const filtering = !!query.trim() || existingOnly;
  const expanded = (group) => overrides[group.key] ?? (filtering || group.current || group.files.some((f) => f.id === selected));
  const expandable = visible.filter((group) => !group.projectIssue && group.files.length);
  const allOpen = expandable.every(expanded);
  function toggleAll() {
    setOverrides(Object.fromEntries(expandable.map((group) => [group.key, !allOpen])));
  }
  return /* @__PURE__ */ import_react.default.createElement("section", { className: "dpm-group dpm-projects" }, /* @__PURE__ */ import_react.default.createElement("h3", null, t("projects"), /* @__PURE__ */ import_react.default.createElement("span", { "aria-live": "polite" }, filtering ? `${visible.length} / ${groups.length}` : groups.length)), /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-search" }, /* @__PURE__ */ import_react.default.createElement(Icon, { name: "search", size: 15 }), /* @__PURE__ */ import_react.default.createElement(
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
  )), /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-project-options" }, /* @__PURE__ */ import_react.default.createElement("label", null, /* @__PURE__ */ import_react.default.createElement(
    "input",
    {
      type: "checkbox",
      checked: existingOnly,
      onChange: (event) => {
        setExistingOnly(event.target.checked);
        setOverrides({});
      }
    }
  ), t("existingOnly")), expandable.length > 0 && /* @__PURE__ */ import_react.default.createElement("button", { type: "button", onClick: toggleAll }, t(allOpen ? "collapseAll" : "expandAll"))), listing.registryError && /* @__PURE__ */ import_react.default.createElement("p", { role: "alert", className: "dpm-red" }, t("registryError")), listing.projectIssue === "remote" && /* @__PURE__ */ import_react.default.createElement("p", null, t("project-remote")), visible.map((group) => {
    const open = expanded(group) && !group.projectIssue && group.files.length > 0;
    const active = group.files.some((file) => file.id === selected);
    return /* @__PURE__ */ import_react.default.createElement("div", { key: group.key, className: "dpm-project" }, /* @__PURE__ */ import_react.default.createElement(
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
      /* @__PURE__ */ import_react.default.createElement(Icon, { size: 14, name: open ? "down" : "right" }),
      /* @__PURE__ */ import_react.default.createElement("span", { className: "dpm-project-heading" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "dpm-project-name" }, group.title || leaf(group.path)), group.current && /* @__PURE__ */ import_react.default.createElement("small", null, t("current"))),
      /* @__PURE__ */ import_react.default.createElement("small", { className: group.projectIssue ? "unavailable" : group.count ? "exists" : "" }, group.projectIssue ? t("unavailable") : t("existingCount", { count: group.count })),
      /* @__PURE__ */ import_react.default.createElement("span", { className: "dpm-project-path", dir: "rtl" }, /* @__PURE__ */ import_react.default.createElement("bdi", { dir: "ltr" }, group.path))
    ), open && /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-project-files" }, /* @__PURE__ */ import_react.default.createElement(FileRows, { ...{ group, selected, selectFile, t }, files: group.files })));
  }), !visible.length && !listing.registryError && /* @__PURE__ */ import_react.default.createElement("p", null, t(groups.length ? "noMatches" : "noProjects")), groups.length > 0 && /* @__PURE__ */ import_react.default.createElement("p", { className: "dpm-hint" }, t("projectHint")));
}
function Library({ t, listing, doc, select, selectFile, add, ruleDraft, drafts, resume }) {
  const rules = ruleDraft.rules;
  const selected = doc.kind === "rules" ? doc.selected : null;
  return /* @__PURE__ */ import_react.default.createElement("nav", { className: "dpm-library", "aria-label": t("title") }, !!drafts.size && /* @__PURE__ */ import_react.default.createElement("section", { className: "dpm-group" }, /* @__PURE__ */ import_react.default.createElement("h3", null, t("dirty"), /* @__PURE__ */ import_react.default.createElement("span", null, drafts.size, " / ", MAX_DRAFTS)), Array.from(drafts, ([key, draft]) => /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      type: "button",
      key,
      className: "dpm-row",
      "aria-pressed": key === draftKey(doc),
      title: draft.file?.path ?? t("rules"),
      onClick: () => resume(draft)
    },
    /* @__PURE__ */ import_react.default.createElement(Icon, { name: draft.file ? "file" : "prompt" }),
    /* @__PURE__ */ import_react.default.createElement("span", { className: "dpm-name", dir: "rtl" }, /* @__PURE__ */ import_react.default.createElement("bdi", { dir: "ltr" }, draft.file?.path ?? t("rules")))
  )), /* @__PURE__ */ import_react.default.createElement("p", null, t("draftNote"))), /* @__PURE__ */ import_react.default.createElement("section", { className: "dpm-group" }, /* @__PURE__ */ import_react.default.createElement("h3", null, t("rules"), /* @__PURE__ */ import_react.default.createElement("span", null, rules.length)), rules.map((rule, index) => /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      type: "button",
      key: rule.id,
      className: "dpm-row",
      "aria-pressed": selected === rule.id,
      onClick: () => select(rule.id),
      title: rule.name
    },
    /* @__PURE__ */ import_react.default.createElement("span", { className: "dpm-number" }, index + 1),
    /* @__PURE__ */ import_react.default.createElement("span", { className: "dpm-name" }, rule.name || t("unnamed")),
    /* @__PURE__ */ import_react.default.createElement("small", { className: rule.enabled ? "enabled" : "" }, t(rule.enabled ? "on" : "off"))
  )), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", className: "dpm-row dpm-add", disabled: rules.length >= MAX_RULES, onClick: add }, /* @__PURE__ */ import_react.default.createElement(Icon, { name: "add" }), t("newRule")), /* @__PURE__ */ import_react.default.createElement("button", { type: "button", className: "dpm-row", onClick: () => select(selected ?? rules[0]?.id, "preview") }, /* @__PURE__ */ import_react.default.createElement(Icon, { name: "eye" }), t("preview"))), /* @__PURE__ */ import_react.default.createElement("section", { className: "dpm-group" }, /* @__PURE__ */ import_react.default.createElement("h3", null, t("global")), /* @__PURE__ */ import_react.default.createElement(FileRows, { t, files: listing.files.filter((file) => file.scope === "global"), selected: doc.file?.id, selectFile })), /* @__PURE__ */ import_react.default.createElement(Projects, { ...{ t, listing, selectFile }, selected: doc.file?.id }));
}
function RuleEditor({ t, doc, update, add, confirm }) {
  const index = doc.rules.findIndex((r) => r.id === doc.selected);
  const rule = doc.rules[index];
  if (!rule) return /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-empty" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-mark" }, /* @__PURE__ */ import_react.default.createElement(Icon, { size: 28 })), /* @__PURE__ */ import_react.default.createElement("h2", null, t("empty")), /* @__PURE__ */ import_react.default.createElement("p", null, t(doc.base.length ? "noRulesLeft" : "intro")), /* @__PURE__ */ import_react.default.createElement(Button, { variant: "primary", icon: "add", onClick: add }, t("first")), !doc.base.length && /* @__PURE__ */ import_react.default.createElement("p", null, t("emptyFiles")));
  const change = (patch) => update({ ...doc, rules: doc.rules.map((r) => r === rule ? { ...r, ...patch } : r) });
  const reorder = (by) => update({ ...doc, rules: move(doc.rules, index, by) });
  function remove() {
    confirm(t("removeQ", { name: rule.name || t("unnamed") }), t("remove"), () => {
      const rules = doc.rules.filter((r) => r !== rule);
      update({ ...doc, rules, selected: (rules[index] ?? rules.at(-1))?.id ?? null });
    });
  }
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-form", key: rule.id }, /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-line" }, /* @__PURE__ */ import_react.default.createElement("label", { htmlFor: "dpm-name" }, t("ruleName")), /* @__PURE__ */ import_react.default.createElement("span", { className: "dpm-flex" }), /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      type: "button",
      role: "switch",
      "aria-checked": rule.enabled,
      className: "dpm-toggle",
      onClick: () => change({ enabled: !rule.enabled })
    },
    t(rule.enabled ? "on" : "off"),
    /* @__PURE__ */ import_react.default.createElement("span", null)
  ), /* @__PURE__ */ import_react.default.createElement(Button, { label: t("up"), icon: "up", disabled: !index, onClick: () => reorder(-1) }), /* @__PURE__ */ import_react.default.createElement(Button, { label: t("down"), icon: "down", disabled: index === doc.rules.length - 1, onClick: () => reorder(1) }), /* @__PURE__ */ import_react.default.createElement(Button, { label: t("remove"), icon: "remove", variant: "danger-icon", onClick: remove })), /* @__PURE__ */ import_react.default.createElement(
    "input",
    {
      id: "dpm-name",
      type: "text",
      value: rule.name,
      autoFocus: !rule.name,
      placeholder: t("nameHint"),
      onChange: (event) => change({ name: event.target.value })
    }
  ), /* @__PURE__ */ import_react.default.createElement("label", { htmlFor: "dpm-text" }, t("ruleBody")), /* @__PURE__ */ import_react.default.createElement(
    "textarea",
    {
      id: "dpm-text",
      value: rule.text,
      spellCheck: false,
      placeholder: t("ruleHint"),
      onChange: (event) => change({ text: event.target.value })
    }
  ), /* @__PURE__ */ import_react.default.createElement("small", null, t("chars", { n: rule.text.length })));
}
function FileEditor({ t, doc, update }) {
  if (!doc.editing) return /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-empty" }, /* @__PURE__ */ import_react.default.createElement(Icon, { name: "file", size: 30 }), /* @__PURE__ */ import_react.default.createElement("h2", null, t("missing")), /* @__PURE__ */ import_react.default.createElement("p", null, t("missingNote")), /* @__PURE__ */ import_react.default.createElement(Button, { variant: "primary", icon: "add", onClick: () => update({ ...doc, editing: true }) }, t("create")));
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-form" }, /* @__PURE__ */ import_react.default.createElement("label", { htmlFor: "dpm-text" }, t("fileBody")), /* @__PURE__ */ import_react.default.createElement(
    "textarea",
    {
      id: "dpm-text",
      spellCheck: false,
      autoFocus: doc.file.version === null,
      value: doc.text,
      placeholder: t("fileHint"),
      onChange: (event) => update({ ...doc, text: event.target.value })
    }
  ), /* @__PURE__ */ import_react.default.createElement("small", null, t("chars", { n: doc.text.length })));
}
function PromptPreview({ rules, t }) {
  const { active } = summary(rules);
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-form" }, /* @__PURE__ */ import_react.default.createElement("p", null, t("previewNote")), /* @__PURE__ */ import_react.default.createElement("pre", { className: "dpm-pre" }, active || t("previewEmpty")));
}
function Difference({ doc, latest, t }) {
  if (doc.kind === "file" && doc.editing && (latest ?? doc.file).version === null && doc.text === "") {
    return /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-empty" }, t("emptyFile"));
  }
  if (doc.kind === "file") return /* @__PURE__ */ import_react.default.createElement(TextDifference, { before: latest?.text ?? doc.file.text, after: doc.text, conflict: !!latest, t });
  const changes = ruleChanges(latest?.rules ?? doc.base, doc.rules);
  const heading = (r) => `${r.position}. [${t(r.enabled ? "on" : "off")}] ${r.name || t("unnamed")}`;
  if (!changes.length) return /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-empty" }, t("noChanges"));
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-rule-diffs" }, changes.map(({ id, from, to, type }) => /* @__PURE__ */ import_react.default.createElement("section", { key: id }, /* @__PURE__ */ import_react.default.createElement("h3", null, t(type)), from && /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-red" }, "− ", heading(from)), to && /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-green" }, "＋ ", heading(to)), from?.text !== to?.text ? /* @__PURE__ */ import_react.default.createElement(TextDifference, { t, before: from?.text ?? "", after: to?.text ?? "", conflict: !!latest }) : from?.enabled !== to?.enabled && /* @__PURE__ */ import_react.default.createElement("pre", null, to.text))));
}
function TextDifference({ before, after, conflict, t }) {
  const parts = import_react.default.useMemo(() => compare(before, after), [before, after]);
  const base = t(conflict ? "latest" : "before");
  if (!parts) return /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-comparison" }, /* @__PURE__ */ import_react.default.createElement("p", null, t("fullComparison")), /* @__PURE__ */ import_react.default.createElement("h3", null, base), /* @__PURE__ */ import_react.default.createElement("pre", null, before), /* @__PURE__ */ import_react.default.createElement("h3", null, t("after")), /* @__PURE__ */ import_react.default.createElement("pre", null, after));
  if (!parts.length) return /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-empty" }, t("noChanges"));
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-form" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "dpm-line" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "dpm-red" }, "− ", base), /* @__PURE__ */ import_react.default.createElement("span", { className: "dpm-green" }, "＋ ", t("after"))), /* @__PURE__ */ import_react.default.createElement("pre", { className: "dpm-pre dpm-diff" }, parts.map(({ kind, text }, i) => /* @__PURE__ */ import_react.default.createElement("span", { className: kind, key: i }, /* @__PURE__ */ import_react.default.createElement("b", { "aria-hidden": "true" }, kind === "add" ? "+" : kind === "del" ? "−" : " "), /* @__PURE__ */ import_react.default.createElement("span", null, text.replace(/\n$/, ""), !text.endsWith("\n") && kind !== "context" && /* @__PURE__ */ import_react.default.createElement("em", null, " ↵ ", t("newline")))))));
}

// ui/i18n.js
var labels = {
  nav: ["提示词", "Prompts"],
  title: ["提示词管理", "Prompt manager"],
  rules: ["系统规则", "System rules"],
  global: ["全局文件", "Global files"],
  project: ["当前项目", "Current project"],
  refresh: ["刷新", "Refresh"],
  retry: ["重试", "Retry"],
  loading: ["正在读取…", "Loading…"],
  saving: ["正在保存…", "Saving…"],
  working: ["正在处理…", "Working…"],
  back: ["列表", "List"],
  dirty: ["未保存", "Unsaved"],
  exists: ["已有", "Exists"],
  missing: ["未创建", "Missing"],
  unavailable: ["不可用", "Unavailable"],
  projects: ["所有项目", "All projects"],
  current: ["当前", "Current"],
  searchProjects: ["搜索项目、路径或文件名", "Search projects, paths or files"],
  existingOnly: ["只看已有", "Existing only"],
  existingCount: ["已有 {count}", "{count} existing"],
  collapseAll: ["全部收起", "Collapse all"],
  expandAll: ["全部展开", "Expand all"],
  projectHint: ["列出 DSH 已登记的工作区和当前本地目录。", "Includes registered workspaces and the current local directory."],
  noMatches: ["没有匹配的文件，请调整搜索或筛选条件。", "No matching files. Adjust your search or filters."],
  noProjects: ["暂无项目。在 DSH 添加工作区后，点击刷新。", "No projects yet. Add a workspace in DSH and refresh."],
  registryError: ["工作区列表暂时不可用，请刷新重试。", "The workspace list is unavailable. Refresh to retry."],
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
  removeQ: ["从草稿中删除「{name}」？保存整组规则后才会生效。", "Remove “{name}” from the draft? This takes effect only when you save the rule set."],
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
  fileNote: ["直接修改此文件。DSH 按配置读取，已有会话可能需要重新打开。", "Edits this file directly. DSH loads it separately; existing sessions may need to be reopened."],
  create: ["开始创建", "Start creating"],
  missingNote: ["这个位置还没有指令文件。编辑后点击「创建文件」才会写入磁盘。", "No file exists here yet. Nothing is written until you choose Create file."],
  check: ["检查更改", "Review changes"],
  apply: ["保存并应用", "Save and apply"],
  save: ["保存文件", "Save file"],
  createFile: ["创建文件", "Create file"],
  savedRules: ["已保存系统规则。", "System rules saved."],
  savedFile: ["已写入文件。当前会话可能尚未刷新。", "File saved. The current session may not have refreshed yet."],
  verifiedSave: ["保存响应中断；重新读取后已确认内容一致。", "Save interrupted. A fresh read confirmed the intended content."],
  UNKNOWN_SAVE: ["无法确认保存结果。草稿已保留，请重新检查；不会自动重试。", "Save not confirmed. Your draft has been kept. Review again; no automatic retries."],
  noChanges: ["没有文本变化", "No text changes"],
  emptyFile: ["将创建一个空文件。", "This will create an empty file."],
  clearFile: ["将清空此文件的全部内容。", "This will clear the entire file."],
  before: ["已保存", "Saved"],
  after: ["当前草稿", "Draft"],
  latest: ["最新版本", "Latest version"],
  newline: ["末尾无换行", "No final newline"],
  fullComparison: ["改动较多，展示两个完整版本。", "Large changes: showing both full versions."],
  checkLatest: ["与最新版对比", "Compare with latest"],
  rebase: ["保留草稿继续编辑", "Keep draft and edit"],
  rebaseQ: ["将最新版本作为对比基准，保留整份草稿。不会自动合并；请补回需要的外部改动再保存。", "Use the latest version as the baseline and keep your entire draft. Changes are not merged automatically; restore external edits before saving."],
  useLatest: ["放弃草稿，使用新版", "Discard draft and reload"],
  sessionChanged: ["当前会话已改变。草稿仍保留，回到原会话后才能保存该项目文件。", "Session changed. Return to the original session to save this project draft."],
  proposal: ["本会话有一份 Agent 修改建议，尚未应用。", "This session has an unapplied agent suggestion."],
  viewProposal: ["查看建议", "Review suggestion"],
  dismiss: ["忽略", "Dismiss"],
  proposalDraft: ["这是 Agent 建议的草稿。请核对所有更改，再决定是否保存。", "This draft came from an agent. Check every change before saving."],
  INVALID_REQUEST: ["内容或请求格式不正确，请检查后重试。", "Invalid input. Check your changes and retry."],
  ACCESS_DENIED: ["没有访问权限。", "Access denied."],
  INVALID_FILE: ["文件不在当前范围。请检查会话和目录，刷新后重试。", "File out of scope. Check the session and directory, then refresh."],
  UNSAFE_PATH: ["路径包含链接或指向范围外。", "Linked or out-of-scope path."],
  NOT_FILE: ["目标不是普通文件。", "Not a regular file."],
  TOO_LARGE: ["单个文件不能超过 1 MiB。", "File exceeds 1 MiB."],
  INVALID_TEXT: ["仅支持不含空字符的有效 UTF-8 文本。", "Valid UTF-8 text without null characters is required."],
  STALE_VERSION: ["文件版本或内容已改变，请重新对照后再保存。", "The file version or content changed. Compare again before saving."],
  STALE_RULES: ["其他窗口已更改规则，草稿仍保留。", "Another window changed the rules. Your draft is intact."],
  STALE_PROPOSAL: ["建议已过期或被替换，请刷新。", "Suggestion expired or replaced. Refresh the list."],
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
async function commitDraft(doc, sessionId, call) {
  const rules = doc.kind === "rules";
  try {
    const value = await call(rules ? "saveRules" : fileEndpoint("save", doc.file), payload(doc));
    return { value, verified: false };
  } catch (error) {
    if ([
      "STALE_RULES",
      "STALE_VERSION",
      "INVALID_FILE",
      "ACCESS_DENIED",
      "INVALID_REQUEST",
      "INVALID_TEXT",
      "UNSAFE_PATH",
      "NOT_FILE",
      "TOO_LARGE"
    ].includes(error?.code)) throw error;
    let fresh;
    try {
      fresh = rules ? await call("list", { sessionId }) : await call(fileEndpoint("read", doc.file), fileTarget(doc.file, doc.sessionId));
    } catch {
      throw { code: "UNKNOWN_SAVE" };
    }
    if (rules && fresh.revision > doc.revision && sameRules(fresh.rules, doc.rules)) {
      return { value: { rules: fresh.rules, revision: fresh.revision }, verified: true };
    }
    if (!rules && fresh.id === doc.file.id && fresh.version !== null && fresh.version !== doc.file.version && fresh.text === doc.text) {
      return { value: fresh, verified: true };
    }
    if (rules ? fresh.revision !== doc.revision : fresh.version !== doc.file.version) {
      throw { code: rules ? "STALE_RULES" : "STALE_VERSION" };
    }
    throw { code: "UNKNOWN_SAVE" };
  }
}
function singleFlight() {
  let pending = false;
  return async (task) => {
    if (pending) return;
    pending = true;
    try {
      return await task();
    } finally {
      pending = false;
    }
  };
}

// ui/style.css
var style_default = ".dpm-root {\n  --ink: var(--dsw-alias-label-primary);\n  --muted: var(--dsw-alias-label-secondary);\n  --paper: var(--dsw-alias-bg-base);\n  --surface: var(--dsw-alias-bg-layer-1);\n  --soft: var(--dsw-alias-bg-layer-2);\n  --border: var(--dsw-alias-border-l1);\n  --line: var(--dsw-alias-border-l2);\n  --brand: var(--dsw-alias-brand-primary);\n  --accent: color-mix(in srgb, var(--brand) 10%, transparent);\n  --green: var(--dsw-alias-state-success-primary);\n  --red: var(--dsw-alias-state-error-primary);\n  --warn: var(--dsw-alias-state-warn-primary);\n  --mono: var(--dsh-font-family-code, ui-monospace, monospace);\n  container: prompt-page / inline-size;\n  height: 100%; width: 100%; min-width: 0; min-height: 0;\n  overflow: auto; color: var(--ink); background: var(--paper);\n  font-size: 14px; line-height: 1.55;\n}\n.dpm-root *, .dpm-root *::before, .dpm-root *::after { box-sizing: border-box; }\n.dpm-root :is(h1,h2,h3,p,pre,fieldset) { margin: 0; }\n.dpm-root :is(button,input,textarea) { font: inherit; color: inherit; margin: 0; }\n.dpm-root button { border: 0; background: none; cursor: pointer; padding: 0; -webkit-app-region: no-drag; }\n.dpm-root :is(button,input,textarea):disabled { opacity: .52; cursor: not-allowed; }\n.dpm-root button:focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; }\n.dpm-root h1 { font-size: 24px; line-height: 1.3; font-weight: 650; letter-spacing: -.02em; }\n.dpm-root h2 { font-size: 18px; font-weight: 600; overflow-wrap: anywhere; }\n.dpm-root h3 { font-size: 13px; font-weight: 600; }\n.dpm-root :is(p,small,.dpm-path) { color: var(--muted); font-size: 13px; overflow-wrap: anywhere; }\n.dpm-root svg { flex-shrink: 0; display: block; }\n.dpm-page {\n  display: flex; flex-direction: column; gap: 14px;\n  height: 100%; min-height: 520px; margin-inline: auto; max-width: 1240px;\n  padding: max(24px, var(--dsh-frame-top-clearance, 0px)) clamp(20px, 3.4cqw, 48px) 28px;\n}\n.dpm-line, .dpm-message, .dpm-button, .dpm-folder, .dpm-toggle { display: flex; align-items: center; gap: 8px; }\n.dpm-line, .dpm-message { flex-wrap: wrap; }\n.dpm-flex { flex: 1; }\n.dpm-head { min-height: 38px; padding-inline-start: var(--dsh-frame-leading-clearance, 0px); }\n.dpm-dirty { font-size: 12px; color: var(--warn); }\n.dpm-root .dpm-button {\n  justify-content: center; min-height: 32px; padding: 5px 12px; gap: 6px;\n  border: 1px solid var(--line); border-radius: 9px; font-size: 13px; font-weight: 500;\n  background: var(--surface); color: var(--ink); overflow-wrap: anywhere;\n}\n.dpm-root .dpm-button[aria-label] { width: 32px; padding-inline: 0; }\n.dpm-root .dpm-button.primary, .dpm-root .dpm-button.danger { color: var(--paper); background: var(--brand); border-color: transparent; }\n.dpm-root .dpm-button.danger { background: var(--red); }\n.dpm-root .dpm-button.back { display: none; }\n.dpm-root .dpm-message { font-size: 13px; padding: 9px 12px; border-radius: 10px; background: var(--accent); overflow-wrap: anywhere; }\n.dpm-root .dpm-message.ok { color: var(--green); background: color-mix(in srgb, var(--green) 9%, transparent); }\n.dpm-root .dpm-message.error { color: var(--red); background: color-mix(in srgb, var(--red) 9%, transparent); }\n.dpm-root .dpm-message.warn { background: color-mix(in srgb, var(--warn) 11%, transparent); }\n.dpm-loading { display: flex; align-items: center; gap: 10px; font-size: 13px; color: var(--muted); }\n.dpm-loading progress { flex: 1; height: 4px; accent-color: var(--brand); }\n.dpm-root .dpm-work {\n  display: grid; grid-template-columns: clamp(258px, 30%, 340px) minmax(0,1fr); grid-template-rows: minmax(0,1fr);\n  flex: 1; min-inline-size: 0; min-height: 340px; padding: 0;\n  border: 1px solid var(--border); border-radius: 16px; overflow: hidden;\n}\n.dpm-library { min-height: 0; overflow-y: auto; padding: 18px 10px; border-right: 1px solid var(--border); background: var(--surface); }\n.dpm-group + .dpm-group { border-top: 1px solid var(--border); padding-top: 16px; margin-top: 16px; }\n.dpm-group h3 { display: flex; justify-content: space-between; align-items: center; padding: 0 10px 8px; }\n.dpm-group h3 span, .dpm-number, .dpm-folder { color: var(--muted); font-size: 12px; font-weight: 400; }\n.dpm-number { text-align: center; width: 16px; flex-shrink: 0; font-variant-numeric: tabular-nums; }\n.dpm-group p, .dpm-folder { padding: 5px 10px; }\n.dpm-folder { margin-top: 5px; overflow-wrap: anywhere; }\n.dpm-root .dpm-row {\n  width: 100%; display: flex; align-items: center; gap: 7px; padding: 9px 10px;\n  text-align: start; border-radius: 9px; min-height: 38px; font-size: 13px;\n}\n.dpm-row svg { color: var(--muted); }\n.dpm-root .dpm-row[aria-pressed=true] { background: var(--accent); font-weight: 550; }\n.dpm-root .dpm-row[aria-pressed=true] :is(svg,.dpm-name,.dpm-number), .dpm-root .dpm-add, .dpm-add svg { color: var(--brand); }\n.dpm-name { min-width: 0; flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }\n.dpm-row small { font-weight: 400; font-size: 11px; }\n.dpm-root :is(.enabled,.exists,.dpm-green) { color: var(--green); }\n.dpm-root :is(.unavailable,.dpm-red) { color: var(--red); }\n.dpm-editor {\n  display: flex; flex-direction: column; min-width: 0; min-height: 0; gap: 12px;\n  padding: clamp(18px, 2.4cqw, 30px); overflow: auto;\n}\n.dpm-meta { gap: 8px 12px; }\n.dpm-meta small { font-size: 12px; }\n.dpm-stats { margin-left: auto; font-variant-numeric: tabular-nums; }\n.dpm-path { font-family: var(--mono); user-select: text; margin-top: -6px; }\n.dpm-tabs { display: flex; flex-wrap: wrap; gap: 14px; border-bottom: 1px solid var(--border); }\n.dpm-root .dpm-tabs button { padding: 6px 2px 9px; font-size: 13px; color: var(--muted); border-bottom: 2px solid transparent; }\n.dpm-root .dpm-tabs button[aria-pressed=true] { color: var(--brand); font-weight: 600; border-color: var(--brand); }\n.dpm-form, .dpm-comparison, .dpm-empty { flex: 1; display: flex; flex-direction: column; gap: 9px; min-height: 172px; }\n.dpm-form:has(input) { min-height: 270px; }\n.dpm-form label { font-weight: 550; font-size: 13px; }\n.dpm-root :is(input:not([type=checkbox]),textarea), .dpm-root :is(.dpm-editor,.dpm-review) pre {\n  width: 100%; border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px;\n  color: var(--ink); background: var(--paper); font-size: 14px; outline: none;\n}\n.dpm-root input { margin-bottom: 5px; }\n.dpm-root :is(input,textarea):focus { border-color: var(--brand); box-shadow: 0 0 0 3px var(--accent); }\n.dpm-root :is(input,textarea)::placeholder { color: var(--muted); }\n.dpm-root textarea, .dpm-root :is(.dpm-editor,.dpm-review) pre {\n  flex: 1; min-height: 100px; resize: none; overflow: auto; user-select: text;\n  font: 14px/1.75 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; tab-size: 4;\n}\n.dpm-form > small { text-align: end; font-size: 12px; }\n.dpm-root .dpm-toggle { font-size: 13px; padding: 5px 4px; }\n.dpm-toggle span { display: flex; width: 32px; padding: 3px; border-radius: 20px; background: var(--dsw-alias-state-idle-primary); }\n.dpm-toggle span::after { content: ''; height: 14px; width: 14px; border-radius: 50%; background: var(--paper); }\n.dpm-toggle[aria-checked=true] span { background: var(--brand); justify-content: flex-end; }\n.dpm-editor .dpm-empty { align-items: center; text-align: center; justify-content: center; min-height: min-content; gap: 14px; padding: 18px 0; }\n.dpm-empty p { max-width: 38em; }\n.dpm-mark { color: var(--brand); padding: 14px; border-radius: 16px; background: var(--accent); }\n.dpm-comparison { overflow: auto; min-height: 250px; }\n.dpm-root :is(.dpm-editor,.dpm-review) pre.dpm-diff { padding: 0; }\n.dpm-diff > span { display: flex; }\n.dpm-diff > span > span { min-width: 0; min-height: 1.75em; padding: 0 8px; }\n.dpm-diff b { flex: none; text-align: center; width: 26px; user-select: none; }\n.dpm-diff em { font-size: 11px; color: var(--muted); }\n.dpm-diff .del { background: color-mix(in srgb, var(--red) 10%, transparent); }\n.dpm-diff .del b { color: var(--red); }\n.dpm-diff .add { background: color-mix(in srgb, var(--green) 10%, transparent); }\n.dpm-diff .add b { color: var(--green); }\n.dpm-editor footer { display: flex; flex-direction: column; gap: 12px; }\n.dpm-actions, .dpm-confirm .dpm-line { justify-content: flex-end; }\n.dpm-actions .dpm-button { min-height: 36px; padding-inline: 16px; }\n.dpm-confirm { background: var(--dsw-alias-bg-overlay); color: var(--ink); width: min(420px, 90vw); padding: 22px; border: 1px solid var(--line); border-radius: 16px; margin: auto; }\n.dpm-confirm::backdrop { background: color-mix(in srgb, var(--dsw-alias-label-primary) 24%, transparent); }\n.dpm-confirm p { color: var(--ink); font-size: 15px; margin-bottom: 20px; }\n.dpm-root .dpm-search { position: relative; margin: 0 6px; }\n.dpm-search svg { position: absolute; left: 9px; top: 50%; transform: translateY(-50%); color: var(--muted); pointer-events: none; }\n.dpm-root .dpm-search input[type=search] { margin: 0; padding: 7px 8px 7px 30px; font-size: 13px; border-radius: 8px; }\n.dpm-project-options, .dpm-project-options label { display: flex; align-items: center; gap: 6px; }\n.dpm-project-options { padding: 7px 9px 6px; font-size: 12px; justify-content: space-between; flex-wrap: wrap; }\n.dpm-project-options label { cursor: pointer; color: var(--muted); }\n.dpm-root .dpm-project-options input { margin: 0; accent-color: var(--brand); cursor: pointer; }\n.dpm-root .dpm-project-options button { padding: 4px 0; color: var(--brand); }\n.dpm-root .dpm-project-toggle {\n  display: grid; align-items: center; gap: 2px 6px; grid-template-columns: 14px minmax(0,1fr) auto;\n  font-size: 13px; width: 100%; border-radius: 9px; padding: 8px; text-align: left;\n}\n.dpm-project-toggle svg { color: var(--muted); }\n.dpm-project-heading { display: flex; align-items: center; gap: 6px; min-width: 0; }\n.dpm-project-name, .dpm-project-path { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.dpm-project-name { font-weight: 550; }\n.dpm-project-path { grid-column: 2/-1; font-size: 11px; text-align: left; color: var(--muted); }\n.dpm-project-toggle small, .dpm-projects .dpm-hint { font-size: 11px; }\n.dpm-project-heading small { color: var(--brand); background: var(--accent); border-radius: 5px; padding: 0 5px; flex: none; }\n.dpm-project-toggle[data-selected=true] .dpm-project-name { color: var(--brand); }\n.dpm-project-files { margin: 1px 0 6px 14px; padding-left: 4px; border-left: 1px solid var(--line); }\n.dpm-project-files .dpm-row { padding: 7px 6px; min-height: 34px; }\n.dpm-rule-diffs { display: flex; flex-direction: column; gap: 16px; overflow-y: auto; min-height: 150px; flex: 1; }\n.dpm-rule-diffs section { display: flex; flex-direction: column; gap: 5px; overflow-wrap: anywhere; }\n.dpm-rule-diffs :is(.dpm-form,.dpm-comparison) { min-height: auto; flex: none; padding-top: 6px; }\n.dpm-root :is(.dpm-editor,.dpm-review) .dpm-rule-diffs pre { flex: none; min-height: auto; }\n.dpm-confirm.dpm-review[open] { display: flex; flex-direction: column; gap: 16px; width: min(740px, 94vw); max-height: 84vh; }\n.dpm-review #dpm-question { margin: 0; }\n.dpm-review > .dpm-line { flex: none; }\n@media (hover: hover) {\n  .dpm-root .dpm-project-toggle:not(:disabled):hover { background: var(--soft); }\n  .dpm-root :is(.dpm-row,.dpm-button):not(:disabled):not([aria-pressed=true]):hover { background: var(--soft); color: var(--ink); }\n  .dpm-root .dpm-button:is(.primary,.danger):not(:disabled):hover { background: color-mix(in srgb, var(--brand) 87%, var(--ink)); color: var(--paper); }\n  .dpm-root .dpm-button.danger-icon:not(:disabled):hover { color: var(--red); }\n  .dpm-root .dpm-button.danger:not(:disabled):hover { background: color-mix(in srgb, var(--red) 87%, var(--ink)); }\n}\n@media (pointer: coarse) {\n  .dpm-root :is(input:not([type=checkbox]),textarea), .dpm-root .dpm-search input[type=search] { font-size: 16px; }\n  .dpm-root :is(.dpm-button,.dpm-row,.dpm-toggle) { min-height: 42px; }\n}\n@container prompt-page (max-width: 740px) {\n  .dpm-page { padding-inline: 14px; padding-bottom: 14px; gap: 10px; }\n  .dpm-root h1 { font-size: 20px; }\n  .dpm-root .dpm-work { grid-template-columns: minmax(0, 1fr); border-radius: 12px; }\n  .dpm-root .dpm-button.back { display: flex; }\n  .dpm-work[data-editor=true] .dpm-library, .dpm-work[data-editor=false] .dpm-editor { display: none; }\n  .dpm-library { border: none; }\n  .dpm-editor { padding: 14px; }\n  .dpm-stats { margin-left: 0; }\n  .dpm-actions .dpm-button { padding-inline: 10px; }\n}\n";

// ui/index.jsx
var ID = "ws-dsh-prompt-manager";
var conflictCodes = ["STALE_RULES", "STALE_VERSION"];
var errorCode = (error) => Object.hasOwn(dictionary.en, error?.code) ? error.code : "INTERNAL";
function Confirm({ question, close, t }) {
  const ref = (0, import_react2.useRef)(null);
  (0, import_react2.useLayoutEffect)(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return /* @__PURE__ */ import_react2.default.createElement("dialog", { ref, className: "dpm-confirm" + (question.preview ? " dpm-review" : ""), "aria-labelledby": "dpm-question", onCancel: close }, /* @__PURE__ */ import_react2.default.createElement("p", { id: "dpm-question" }, question.message), question.preview && /* @__PURE__ */ import_react2.default.createElement(Difference, { t, doc: question.preview }), /* @__PURE__ */ import_react2.default.createElement("div", { className: "dpm-line" }, /* @__PURE__ */ import_react2.default.createElement(Button, { onClick: close }, t(question.preview ? "close" : "cancel")), /* @__PURE__ */ import_react2.default.createElement(Button, { variant: question.safe ? "primary" : "danger", onClick: () => {
    close();
    question.action();
  } }, question.label)));
}
function Page({ t, useSessions, call, memory }) {
  const sessionId = useSessions(mainSession);
  const [listing, setListing] = (0, import_react2.useState)(null);
  const [doc, setDoc] = (0, import_react2.useState)(null);
  const [mode, setMode] = (0, import_react2.useState)("edit");
  const [inEditor, setInEditor] = (0, import_react2.useState)(false);
  const [busy, setBusy] = (0, import_react2.useState)("loading");
  const [error, setError] = (0, import_react2.useState)(null);
  const [notice, setNotice] = (0, import_react2.useState)(null);
  const [latest, setLatest] = (0, import_react2.useState)(null);
  const [question, setQuestion] = (0, import_react2.useState)(null);
  const [checked, setChecked] = (0, import_react2.useState)(null);
  const sequence = (0, import_react2.useRef)(0);
  const editor = (0, import_react2.useRef)(null);
  const shelf = memory.shelf;
  const dirty = changed(doc);
  const isRule = doc?.kind === "rules";
  const issue = targetIssue(doc, listing, sessionId);
  const problem = isRule && dirty ? ruleProblem(doc.rules) : null;
  const conflict = conflictCodes.includes(error) && dirty;
  const stats = isRule && summary(doc.rules);
  const cursor = positionKey(doc);
  (0, import_react2.useLayoutEffect)(() => {
    const area = editor.current?.querySelector("#dpm-text");
    const pos = shelf.positions.get(cursor);
    if (area && mode === "edit") {
      area.setSelectionRange(pos?.start ?? 0, pos?.end ?? 0);
      area.scrollTop = pos?.top ?? 0;
    }
  }, [cursor, mode, inEditor, shelf, doc?.editing]);
  async function run(task, accept, status = "loading") {
    const ticket = ++sequence.current;
    setBusy(status);
    setNotice(null);
    setError(null);
    try {
      const result = await task();
      if (ticket === sequence.current) accept(result);
    } catch (err) {
      if (ticket === sequence.current) setError(errorCode(err));
    } finally {
      if (ticket === sequence.current) setBusy(null);
    }
  }
  function show(next, tab = "edit", focus = true) {
    if (!shelf.track(next)) {
      setError("DRAFT_LIMIT");
      return;
    }
    setDoc(next);
    setMode(tab);
    setInEditor(focus);
    setChecked(null);
    setLatest(null);
    setError(null);
    setNotice(null);
  }
  function load(restore = true) {
    return run(() => call("library", { sessionId }), (data) => {
      setListing(data);
      const draft = restore ? shelf.last() : shelf.entries.get("rules");
      show(draft ?? rulesDoc(data, doc?.selected), "edit", !!draft);
      if (draft?.kind === "rules" && draft.revision !== data.revision) setError("STALE_RULES");
    });
  }
  (0, import_react2.useLayoutEffect)(() => {
    setQuestion(null);
    setListing(null);
    setDoc(null);
    void load();
    return () => {
      sequence.current++;
    };
  }, [sessionId]);
  function confirm(message, label, action, safe = false) {
    setQuestion({ message, label, action, safe });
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
    if (!conflict) setError(null);
    return true;
  }
  const ruleDraft = isRule ? doc : shelf.entries.get("rules") ?? (listing && rulesDoc(listing));
  function select(id, tab = "edit") {
    show({ ...ruleDraft, selected: id ?? null }, tab);
    if (ruleDraft.revision !== listing.revision) setError("STALE_RULES");
  }
  function add() {
    const id = crypto.randomUUID();
    show({ ...ruleDraft, selected: id, rules: [...ruleDraft.rules, { id, name: "", text: "", enabled: false }] });
  }
  function resume(draft) {
    if (draft.kind === "rules") return select(draft.selected);
    show(draft);
  }
  function selectFile(file) {
    if (file.id === doc.file?.id) {
      setMode("edit");
      setInEditor(true);
      return;
    }
    if (file.status === "unavailable") {
      setError(file.reason || "IO_ERROR");
      return;
    }
    read(file, (value) => {
      setListing(updateFileStatus(listing, value));
      const draft = shelf.get({ file: value });
      show(draft ? viaEntry(draft, value, sessionId) : fileDoc(value, sessionId));
    });
  }
  function read(file, accept) {
    return run(() => call(fileEndpoint("read", file), fileTarget(file, sessionId)), accept);
  }
  function discard() {
    confirm(t("discardQ"), t("discard"), () => {
      if (!shelf.forget(doc)) return;
      show(shelf.entries.get("rules") ?? rulesDoc(listing), "edit", false);
      if (isRule || issue || error === "INVALID_FILE") return load(false);
      read(doc.file, (value) => {
        setListing(updateFileStatus(listing, value));
        show(fileDoc(value, sessionId));
      });
    });
  }
  function check() {
    if (!dirty || busy || issue) return;
    if (problem) {
      const invalid = doc.rules.find((rule) => ruleProblem([rule]));
      if (invalid) select(invalid.id);
      setError(problem);
      return;
    }
    run(() => call(isRule ? "previewRules" : fileEndpoint("preview", doc.file), payload(doc)), (preview) => {
      const next = reviewed(doc, preview);
      shelf.track(next);
      setDoc(next);
      setChecked(preview.change === "unchanged" ? null : next);
      setLatest(null);
      setMode("diff");
      setInEditor(true);
    }, "working");
  }
  function compareLatest() {
    const accept = (value) => {
      setLatest(value);
      setMode("diff");
      setChecked(null);
      setInEditor(true);
    };
    if (isRule) run(() => call("library", { sessionId }), accept);
    else read(doc.file, accept);
  }
  function acceptLatest(keep) {
    setListing(isRule ? latest : updateFileStatus(listing, latest));
    const fresh = isRule ? rulesDoc(latest, doc.selected) : fileDoc(latest, sessionId);
    show(keep ? againstLatest(doc, latest) : fresh);
  }
  function dismiss(suggestion) {
    return call("dismiss", { sessionId, token: suggestion.token });
  }
  function reviewSuggestion() {
    run(async () => {
      const fresh = await call("library", { sessionId });
      const proposal = await call("suggestion", { sessionId, token: listing.suggestion.token });
      if (proposal.kind === "rules" && proposal.draft.revision !== fresh.revision) throw { code: "STALE_PROPOSAL" };
      return { fresh, proposal };
    }, ({ fresh, proposal }) => {
      const next = proposal.kind === "rules" ? { ...rulesDoc(proposal.draft), base: fresh.rules } : { ...fileDoc(proposal.file, sessionId), text: proposal.text, editing: true };
      const target = next.file?.path ?? t("rules");
      const previous = shelf.get(next);
      const accept = () => {
        setListing(fresh);
        show({ ...next, proposal: listing.suggestion.token, proposedIn: sessionId }, "diff");
      };
      setQuestion({
        message: t("reviewTarget", { target }),
        preview: next,
        safe: true,
        label: t(previous ? "replaceDraft" : "useProposal"),
        action: () => previous ? confirm(t("discardQ"), t("replaceDraft"), accept) : accept()
      });
    });
  }
  function save(confirmed = false) {
    if (!dirty || latest || problem || busy || checked !== doc || issue) return;
    if (confirmed !== true && destructive(doc)) {
      return confirm(isRule ? t("revokeAll") : t("clearConfirm", { path: doc.file.path }), t(saveLabel), () => save(true));
    }
    setChecked(null);
    memory.save(() => run(async () => {
      const result = await commitDraft(doc, sessionId, call);
      shelf.forget(doc);
      if (doc.proposal) await call("dismiss", { sessionId: doc.proposedIn, token: doc.proposal }).catch(() => {
      });
      return result;
    }, ({ value, verified }) => {
      const suggestion = doc.proposal === listing.suggestion?.token ? null : listing.suggestion;
      if (isRule) {
        setListing({ ...listing, ...value, suggestion });
        show(rulesDoc(value, doc.selected));
        setNotice("savedRules");
      } else {
        setListing({ ...updateFileStatus(listing, value), suggestion });
        show(fileDoc(value, sessionId));
        setNotice("savedFile");
      }
      if (verified) setNotice("verifiedSave");
    }, "saving"));
  }
  function switchTab(tab) {
    if (tab === "diff" && !latest && !conflict && dirty && !problem && !issue) {
      check();
      return;
    }
    setMode(tab);
  }
  const submit = mode === "diff" && checked === doc && !conflict && !latest ? save : check;
  const saveLabel = isRule ? "apply" : doc?.file.version === null ? "createFile" : "save";
  const title = isRule ? t("rules") : doc?.file.name;
  const showProposal = listing?.suggestion && listing.suggestion.token !== doc?.proposal;
  return /* @__PURE__ */ import_react2.default.createElement("div", { className: "dpm-root", "aria-busy": !!busy, onKeyDown: (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      if (!event.repeat && !question && !latest && !conflict && doc && inEditor) submit();
    }
  } }, /* @__PURE__ */ import_react2.default.createElement("style", null, style_default), /* @__PURE__ */ import_react2.default.createElement("div", { className: "dpm-page" }, /* @__PURE__ */ import_react2.default.createElement("header", { className: "dpm-line dpm-head", "data-window-drag": "" }, inEditor && /* @__PURE__ */ import_react2.default.createElement(Button, { variant: "back", icon: "back", disabled: !!busy, onClick: () => setInEditor(false) }, t("back")), /* @__PURE__ */ import_react2.default.createElement("h1", null, t("title")), /* @__PURE__ */ import_react2.default.createElement("span", { className: "dpm-flex" }), dirty && /* @__PURE__ */ import_react2.default.createElement("span", { className: "dpm-dirty", title: t("draftNote") }, t("dirty")), /* @__PURE__ */ import_react2.default.createElement(Button, { icon: "refresh", disabled: !!busy, onClick: () => load() }, t(listing ? "refresh" : "retry"))), busy && /* @__PURE__ */ import_react2.default.createElement("div", { role: "status", className: "dpm-loading" }, /* @__PURE__ */ import_react2.default.createElement("progress", { "aria-label": t(busy) }), t(busy)), error && /* @__PURE__ */ import_react2.default.createElement("div", { role: "alert", className: "dpm-message error" }, t(error), conflict && !issue && /* @__PURE__ */ import_react2.default.createElement(Button, { onClick: compareLatest, disabled: !!busy }, t("checkLatest"))), notice && /* @__PURE__ */ import_react2.default.createElement("div", { role: "status", className: "dpm-message ok" }, t(notice)), issue && /* @__PURE__ */ import_react2.default.createElement("div", { role: "alert", className: "dpm-message warn" }, t(issue)), showProposal && /* @__PURE__ */ import_react2.default.createElement("div", { className: "dpm-message" }, t("proposal"), /* @__PURE__ */ import_react2.default.createElement(Button, { onClick: reviewSuggestion, disabled: !!busy }, t("viewProposal")), /* @__PURE__ */ import_react2.default.createElement(Button, { disabled: !!busy, onClick: () => run(() => dismiss(listing.suggestion), () => setListing({ ...listing, suggestion: null })) }, t("dismiss"))), listing && doc && /* @__PURE__ */ import_react2.default.createElement("fieldset", { disabled: !!busy, className: "dpm-work", "data-editor": inEditor }, /* @__PURE__ */ import_react2.default.createElement(Library, { ...{ t, listing, doc, select, selectFile, add, ruleDraft, resume }, drafts: shelf.entries }), /* @__PURE__ */ import_react2.default.createElement(
    "article",
    {
      className: "dpm-editor",
      ref: editor,
      onSelect: (e) => shelf.remember(doc, e.target),
      onScrollCapture: (e) => shelf.remember(doc, e.target)
    },
    /* @__PURE__ */ import_react2.default.createElement("div", { className: "dpm-line dpm-meta" }, /* @__PURE__ */ import_react2.default.createElement("h2", null, title), /* @__PURE__ */ import_react2.default.createElement("small", null, isRule ? t("scope") : doc.file.workspaceTitle || t(doc.file.scope)), isRule && /* @__PURE__ */ import_react2.default.createElement("small", { className: "dpm-stats" }, t("active", { count: stats.count, total: doc.rules.length }), " · ", (stats.bytes / 1024).toFixed(1), " / 64 KiB")),
    !isRule && /* @__PURE__ */ import_react2.default.createElement("div", { className: "dpm-path", dir: "auto" }, doc.file.path),
    doc.proposal && /* @__PURE__ */ import_react2.default.createElement("div", { className: "dpm-message warn" }, t("proposalDraft")),
    /* @__PURE__ */ import_react2.default.createElement("div", { className: "dpm-tabs" }, (isRule ? ["edit", "diff", "preview"] : ["edit", "diff"]).map((tab) => /* @__PURE__ */ import_react2.default.createElement("button", { type: "button", key: tab, "aria-pressed": mode === tab, onClick: () => switchTab(tab) }, t(tab)))),
    mode === "diff" ? /* @__PURE__ */ import_react2.default.createElement(Difference, { t, doc, latest }) : mode === "preview" ? /* @__PURE__ */ import_react2.default.createElement(PromptPreview, { t, rules: doc.rules }) : isRule ? /* @__PURE__ */ import_react2.default.createElement(RuleEditor, { ...{ t, doc, update, add, confirm } }) : /* @__PURE__ */ import_react2.default.createElement(FileEditor, { ...{ t, doc, update } }),
    /* @__PURE__ */ import_react2.default.createElement("footer", null, dirty && !isRule && !doc.text.trim() && /* @__PURE__ */ import_react2.default.createElement("p", { className: "dpm-red" }, t(doc.file.version === null ? "emptyFile" : "clearFile")), /* @__PURE__ */ import_react2.default.createElement("p", null, t(latest ? "rebaseQ" : isRule ? "rulesNote" : "fileNote")), /* @__PURE__ */ import_react2.default.createElement("div", { className: "dpm-line dpm-actions" }, latest ? /* @__PURE__ */ import_react2.default.createElement(import_react2.default.Fragment, null, /* @__PURE__ */ import_react2.default.createElement(Button, { onClick: () => confirm(t("discardQ"), t("useLatest"), () => acceptLatest(false)) }, t("useLatest")), /* @__PURE__ */ import_react2.default.createElement(Button, { variant: "primary", onClick: () => acceptLatest(true) }, t("rebase"))) : /* @__PURE__ */ import_react2.default.createElement(import_react2.default.Fragment, null, dirty && /* @__PURE__ */ import_react2.default.createElement(Button, { onClick: discard }, t("discard")), /* @__PURE__ */ import_react2.default.createElement(Button, { variant: "primary", disabled: !dirty || !!issue || conflict, onClick: submit }, t(submit === save ? saveLabel : "check")))))
  ))), question && /* @__PURE__ */ import_react2.default.createElement(Confirm, { t, question, close: () => setQuestion(null) }));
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
    (props) => /* @__PURE__ */ import_react2.default.createElement(Page, { ...props, t, call, memory })
  )), "prompt-manager: panel");
  ctx.effect(() => ctx.slots.inject("sidebar.panellist", () => ctx.slots.register(
    { name: "sidebar.panellist", id: ID, order: 32, label: () => t("nav"), locale: ID },
    ({ size }) => /* @__PURE__ */ import_react2.default.createElement(Icon, { size })
  )), "prompt-manager: sidebar");
}
return module.exports;
}});
