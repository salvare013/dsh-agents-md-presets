import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { test } from "node:test";

/**
 * 冒烟测试：用假的 ModuleLoader / react / Slots 执行 client.js，
 * 确认模块能加载、apply() 注册到两个预期 slot，且不需要真实浏览器。
 */

const source = fs.readFileSync(new URL("../lib/client.js", import.meta.url), "utf8");

const fakeReact = {
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
  useState: (initial) => [typeof initial === "function" ? initial() : initial, () => {}],
  useCallback: (fn) => fn,
  useMemo: (factory) => factory(),
  useRef: (initial) => ({ current: initial }),
  useEffect: () => {},
};

function boot() {
  let definition = null;
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(value) {
          definition = value;
        },
      },
    },
    console,
    TextEncoder,
    fetch: async () => {
      throw new Error("测试里不应发起网络请求");
    },
  };
  vm.runInNewContext(source, sandbox, { filename: "lib/client.js" });
  assert.ok(definition, "client.js 应当调用 window.__ModuleLoader__.load");
  assert.equal(definition.id, "@killmemory8/dsh-agents-md-presets");

  const moduleExports = definition.factory((name) => {
    if (name === "react") return fakeReact;
    throw new Error(`unexpected require: ${name}`);
  });
  return moduleExports;
}

test("client 模块加载并导出 apply / inject", () => {
  const exported = boot();
  assert.equal(typeof exported.apply, "function");
  assert.deepEqual([...exported.inject], ["slots"]);
});

test("apply() 注册设置页与会话预设条", () => {  const exported = boot();
  const registrations = [];
  const ctx = {
    slots: {
      inject(key, callback) {
        assert.ok(key === "settings.section" || key === "conversation.input.dock", `未知 slot: ${key}`);
        callback();
      },
      register(options, component) {
        registrations.push({ options, component });
        return () => {};
      },
    },
  };

  exported.apply(ctx);

  assert.equal(registrations.length, 2);
  const settings = registrations.find((item) => item.options.name === "settings.section");
  const dock = registrations.find((item) => item.options.name === "conversation.input.dock");
  assert.ok(settings, "应注册 settings.section");
  assert.ok(dock, "应注册 conversation.input.dock");
  assert.equal(settings.options.id, "agents-md-presets");
  assert.equal(dock.options.id, "agents-md-presets.session");
  assert.equal(settings.options.label(), "AGENTS.md 预设");
  assert.equal(typeof settings.component, "function");
  assert.equal(typeof dock.component, "function");
});

test("会话面板不再包含历史与回滚入口", () => {
  assert.equal(source.includes('api("rollback"'), false);
  assert.equal(source.includes("entryRollback"), false);
  assert.equal(source.includes("showHistory"), false);
  assert.equal(source.includes("snapshotHint"), false);
});

function depsEqual(left, right) {
  if (!left || !right || left.length !== right.length) return false;
  return left.every((value, index) => Object.is(value, right[index]));
}

/** 极简 hooks 运行时：够跑 client.js 的 useState/useCallback/useRef/useEffect，不需要安装 React。 */
function createHookRuntime() {
  let currentInstance = null;
  let busy = false;
  const queue = [];
  const instances = new Set();

  function renderInstance(instance) {
    const previous = currentInstance;
    currentInstance = instance;
    instance.cursor = 0;
    instance.pendingEffects = [];
    let tree;
    try {
      tree = instance.component(instance.props);
    } finally {
      currentInstance = previous;
    }
    instance.tree = tree;
    // 顶层节点带 ref（会话面板用它测宽），给一个最小占位元素即可。
    if (tree?.props?.ref && typeof tree.props.ref === "object") tree.props.ref.current = { parentElement: null };

    const effects = instance.pendingEffects;
    instance.pendingEffects = [];
    for (const pending of effects) {
      const old = instance.effects[pending.index];
      if (old && pending.deps && depsEqual(old.deps, pending.deps)) continue;
      if (typeof old?.cleanup === "function") old.cleanup();
      const cleanup = pending.fn();
      instance.effects[pending.index] = { deps: pending.deps, cleanup };
    }
    return instance.tree;
  }

  function flush() {
    if (busy) return;
    busy = true;
    try {
      while (queue.length > 0) renderInstance(queue.shift());
    } finally {
      busy = false;
    }
  }

  function schedule(instance) {
    if (!queue.includes(instance)) queue.push(instance);
    if (!busy) flush();
  }

  const react = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useState(initial) {
      const instance = currentInstance;
      const index = instance.cursor++;
      if (!(index in instance.hooks)) {
        instance.hooks[index] = { value: typeof initial === "function" ? initial() : initial };
      }
      const hook = instance.hooks[index];
      const setState = (next) => {
        const value = typeof next === "function" ? next(hook.value) : next;
        if (Object.is(value, hook.value)) return;
        hook.value = value;
        schedule(instance);
      };
      return [hook.value, setState];
    },
    useCallback(fn, deps) {
      const instance = currentInstance;
      const index = instance.cursor++;
      const old = instance.hooks[index];
      if (old && depsEqual(old.deps, deps)) return old.value;
      instance.hooks[index] = { value: fn, deps };
      return fn;
    },
    useRef(initial) {
      const instance = currentInstance;
      const index = instance.cursor++;
      if (!(index in instance.hooks)) instance.hooks[index] = { current: initial };
      return instance.hooks[index];
    },
    useEffect(fn, deps) {
      const instance = currentInstance;
      const index = instance.cursor++;
      instance.pendingEffects.push({ index, fn, deps });
    },
  };

  return {
    react,
    mount(component, props = {}) {
      const instance = { component, props, hooks: [], effects: [], tree: null, cursor: 0, pendingEffects: [] };
      instances.add(instance);
      queue.push(instance);
      flush();
      return instance;
    },
    unmount(instance) {
      for (const effect of instance.effects) {
        if (typeof effect?.cleanup === "function") effect.cleanup();
      }
      instances.delete(instance);
      const at = queue.indexOf(instance);
      if (at >= 0) queue.splice(at, 1);
    },
  };
}

function createEvents() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    emit(type) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn();
    },
    count(type) {
      return listeners.get(type)?.size ?? 0;
    },
  };
}

function textOf(tree) {
  if (tree === null || tree === undefined || typeof tree === "boolean") return "";
  if (typeof tree === "string" || typeof tree === "number") return String(tree);
  if (Array.isArray(tree)) return tree.map(textOf).join(" ");
  return textOf(tree.children);
}

const settle = async () => {
  for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setImmediate(resolve));
};

test("设置页保存预设正文后无需点刷新：回焦与可见轮询自动重读，隐藏时暂停", async () => {
  let clock = 1_000_000;
  class FakeDate extends Date {
    static now() {
      return clock;
    }
  }

  const windowEvents = createEvents();
  const documentEvents = createEvents();
  const timers = new Map();
  let nextTimer = 1;
  let presetBytes = Buffer.byteLength("# v1\n");
  let stateCalls = 0;
  let definition = null;
  const windowObject = {
    __ModuleLoader__: { load(value) { definition = value; } },
    addEventListener: windowEvents.addEventListener,
    removeEventListener: windowEvents.removeEventListener,
    setInterval(fn, ms) {
      const id = nextTimer++;
      timers.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) {
      timers.delete(id);
    },
  };
  const documentObject = {
    visibilityState: "visible",
    addEventListener: documentEvents.addEventListener,
    removeEventListener: documentEvents.removeEventListener,
  };
  async function fetchImpl(url) {
    if (!String(url).endsWith("/state")) throw new Error(`unexpected request: ${url}`);
    stateCalls += 1;
    return {
      status: 200,
      async json() {
        return {
          ok: true,
          value: {
            presets: [{
              id: "preset-live",
              name: "代码审查",
              description: "",
              file: "preset-live.md",
              createdAt: "2026-12-19T00:00:00.000Z",
              updatedAt: "2026-12-19T00:00:00.000Z",
              bytes: presetBytes,
              sha1: "a".repeat(40),
            }],
            limits: { maxBytes: 65536, maxName: 80, maxDescription: 500 },
            root: "data",
            workspace: null,
            current: null,
          },
        };
      },
    };
  }

  const sandbox = {
    window: windowObject,
    document: documentObject,
    console,
    TextEncoder,
    Date: FakeDate,
    fetch: fetchImpl,
  };
  vm.runInNewContext(source, sandbox, { filename: "lib/client.js" });
  assert.ok(definition);
  const runtime = createHookRuntime();
  const exported = definition.factory((name) => {
    if (name === "react") return runtime.react;
    throw new Error(`unexpected require: ${name}`);
  });
  const registrations = [];
  exported.apply({
    slots: {
      inject(key, callback) {
        callback();
      },
      register(options, component) {
        registrations.push({ options, component });
        return () => {};
      },
    },
  });
  const settings = registrations.find((item) => item.options.name === "settings.section");
  const SettingsSection = settings.component({}).type;
  const instance = runtime.mount(SettingsSection, {});
  await settle();
  assert.equal(stateCalls, 1, "挂载只通过 state 读取一次（服务端 state 已负责对齐索引）");
  assert.match(textOf(instance.tree), /5 B ·/);
  assert.equal(windowEvents.count("focus"), 1);
  assert.equal(documentEvents.count("visibilitychange"), 1);
  assert.equal(timers.size, 1);
  assert.equal([...timers.values()][0].ms, 5000);

  // 外部编辑器保存新版正文后切回 DSH：focus 立刻触发重读。
  presetBytes = Buffer.byteLength("# v2\n更长的新正文\n");
  clock += 2000;
  windowEvents.emit("focus");
  await settle();
  assert.equal(stateCalls, 2);
  assert.match(textOf(instance.tree), /24 B ·/);
  assert.doesNotMatch(textOf(instance.tree), /5 B ·/);

  // 1.5s 内连续 focus 不重复打接口。
  clock += 500;
  windowEvents.emit("focus");
  await settle();
  assert.equal(stateCalls, 2);

  // 停留在设置页也能靠可见轮询发现编辑器里的保存，无需切窗口或点刷新。
  presetBytes = Buffer.byteLength("# v3 轮询读到\n");
  clock += 6000;
  for (const timer of timers.values()) timer.fn();
  await settle();
  assert.equal(stateCalls, 3);
  assert.match(textOf(instance.tree), /18 B ·/);

  // 页面隐藏时 focus 与定时器都不请求；切回可见立即恢复。
  documentObject.visibilityState = "hidden";
  presetBytes = Buffer.byteLength("# v4 hidden\n");
  clock += 6000;
  for (const timer of timers.values()) timer.fn();
  windowEvents.emit("focus");
  await settle();
  assert.equal(stateCalls, 3);
  documentObject.visibilityState = "visible";
  documentEvents.emit("visibilitychange");
  await settle();
  assert.equal(stateCalls, 4);
  assert.match(textOf(instance.tree), /12 B ·/);

  runtime.unmount(instance);
  assert.equal(timers.size, 0);
  assert.equal(windowEvents.count("focus"), 0);
  assert.equal(documentEvents.count("visibilitychange"), 0);
});

test("会话预设条在未展开预览面板时也常驻自动刷新，不再只在 panel 打开时监听", () => {
  assert.match(source, /useAutoRefresh\(loadState, Boolean\(sessionId\)\)/);
  assert.doesNotMatch(source, /if \(!sessionId \|\| !panel\) return undefined/);
});

// ------------------------------------------------------------------ 存为全局预设：同名覆盖确认

const API_PREFIX = "/api/dsh-agents-md-presets/";

function findNode(tree, predicate) {
  if (!tree || typeof tree !== "object") return null;
  if (Array.isArray(tree)) {
    for (const child of tree) {
      const found = findNode(child, predicate);
      if (found) return found;
    }
    return null;
  }
  if (predicate(tree)) return tree;
  return findNode(tree.children, predicate);
}

function findButton(tree, label) {
  const matches =
    typeof label === "function"
      ? label
      : typeof label === "string"
        ? (text) => text === label
        : (text) => label.test(text);
  const node = findNode(tree, (item) => item.type === "button" && matches(textOf(item.children).trim()));
  assert.ok(node, `找不到按钮：${String(label)}`);
  return node;
}

function findDialog(tree) {
  return findNode(tree, (item) => item.props?.role === "dialog");
}

function noticeProps(tree) {
  const node = findNode(tree, (item) => typeof item.type === "function" && item.type.name === "Notice");
  assert.ok(node, "应当渲染 Notice");
  return node.props;
}

/**
 * 挂载真实 SessionPresetBar 组件，用假 fetch 记录每个请求。
 * handler(name, body) 返回 { value }，或用 { status, body } 返回业务错误包络。
 */
function mountDock(handler) {
  let definition = null;
  const windowEvents = createEvents();
  const documentEvents = createEvents();
  const timers = new Map();
  let nextTimer = 1;
  const requests = [];
  const windowObject = {
    __ModuleLoader__: {
      load(value) {
        definition = value;
      },
    },
    addEventListener: windowEvents.addEventListener,
    removeEventListener: windowEvents.removeEventListener,
    setInterval(fn, ms) {
      const id = nextTimer++;
      timers.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) {
      timers.delete(id);
    },
    requestAnimationFrame() {
      return nextTimer++;
    },
    cancelAnimationFrame() {},
  };
  const documentObject = {
    visibilityState: "visible",
    addEventListener: documentEvents.addEventListener,
    removeEventListener: documentEvents.removeEventListener,
  };
  const sandbox = {
    window: windowObject,
    document: documentObject,
    console,
    TextEncoder,
    fetch: async (url, init = {}) => {
      const text = String(url);
      assert.ok(text.startsWith(API_PREFIX), `unexpected request: ${text}`);
      const name = text.slice(API_PREFIX.length);
      const body = init.body ? JSON.parse(init.body) : {};
      requests.push({ name, body });
      const result = await handler(name, body);
      return {
        status: result.status ?? 200,
        async json() {
          return result.body ?? { ok: true, value: result.value };
        },
      };
    },
  };
  vm.runInNewContext(source, sandbox, { filename: "lib/client.js" });
  assert.ok(definition);
  const runtime = createHookRuntime();
  const exported = definition.factory((name) => {
    if (name === "react") return runtime.react;
    throw new Error(`unexpected require: ${name}`);
  });
  const registrations = [];
  exported.apply({
    slots: {
      inject(key, callback) {
        callback();
      },
      register(options, component) {
        registrations.push({ options, component });
        return () => {};
      },
    },
  });
  const dock = registrations.find((item) => item.options.name === "conversation.input.dock");
  assert.ok(dock, "应注册会话预设条");
  const element = dock.component({ sessionId: "session-1", ctx: {} });
  const instance = runtime.mount(element.type, element.props);
  return { instance, runtime, windowEvents, documentEvents, timers, requests };
}

function presetFixture(overrides = {}) {
  return {
    id: "preset-review",
    name: "Code Review",
    description: "原有说明",
    file: "preset-review.md",
    createdAt: "2026-12-19T00:00:00.000Z",
    updatedAt: "2026-12-19T00:00:00.000Z",
    bytes: 12,
    sha1: "a".repeat(40),
    ...overrides,
  };
}

function stateFixture(presets, current) {
  return {
    presets,
    limits: { maxBytes: 65536, maxName: 80, maxDescription: 500 },
    root: "data",
    workspace: { path: "D:\\work" },
    current,
  };
}

async function clickButton(tree, label) {
  const button = findButton(tree, label);
  assert.notEqual(button.props.disabled, true, `按钮不应被禁用：${String(label)}`);
  button.props.onClick({ target: button, currentTarget: button });
  await settle();
}

test("存为全局预设同名：先确认，取消不覆盖，确认后更新原预设而不是新建", async () => {
  const workspaceContent = "# 工作区新版规则\n第二条\n";
  let preset = presetFixture();
  let current = {
    exists: true,
    bytes: Buffer.byteLength(workspaceContent),
    source: "custom",
    name: "code review（会话内修改）",
    presetId: null,
    description: "原有说明",
  };
  const creates = [];
  const updates = [];
  const { instance, runtime, requests } = mountDock((name, body) => {
    if (name === "state") return { value: stateFixture([{ ...preset }], current) };
    if (name === "workspace/read") return { value: { exists: true, content: workspaceContent } };
    if (name === "preset/update") {
      updates.push(body);
      preset = {
        ...preset,
        description: body.description,
        bytes: Buffer.byteLength(body.content),
        sha1: "b".repeat(40),
        updatedAt: "2026-12-22T12:00:00.000Z",
      };
      current = {
        exists: true,
        bytes: preset.bytes,
        source: "preset",
        name: preset.name,
        presetId: preset.id,
        description: preset.description,
      };
      return { value: { preset: { ...preset } } };
    }
    if (name === "preset/create") creates.push(body);
    throw new Error(`unexpected request: ${name}`);
  });
  await settle();

  await clickButton(instance.tree, (text) => text.includes("预览 / 编辑"));
  await clickButton(instance.tree, "存为全局预设");
  const nameInput = () =>
    findNode(instance.tree, (item) => item.type === "input" && item.props.placeholder === "例如：代码审查");
  const descInput = () =>
    findNode(instance.tree, (item) => item.type === "input" && item.props.placeholder === "可选说明，只写进全局预设");
  assert.equal(nameInput().props.value, "code review", "应从会话内修改的名称还原预设名");
  assert.equal(descInput().props.value, "原有说明", "同名路径应先带入该预设原说明，避免无意清空");
  assert.match(textOf(instance.tree), /同名全局预设「Code Review」已存在，保存时会先确认是否覆盖/);

  // 大小写和首尾空白不同仍属于同名；此时还没有发生任何写入。
  nameInput().props.onChange({ target: { value: "  code review  " } });
  await settle();
  descInput().props.onChange({ target: { value: "更新后的说明" } });
  await settle();
  await clickButton(instance.tree, "保存为预设");
  let dialog = findDialog(instance.tree);
  assert.ok(dialog, "同名保存必须弹出确认框");
  assert.match(textOf(dialog), /覆盖全局预设「Code Review」？/);
  assert.match(textOf(dialog), /工作区当前 AGENTS\.md 覆盖/);
  assert.match(textOf(dialog), /说明留空会清空原说明/);
  assert.equal(dialog.props["aria-modal"], "true");
  assert.equal(creates.length, 0);
  assert.equal(updates.length, 0);
  const beforeCancelWrites = requests.filter((item) => item.name === "workspace/read" || item.name.startsWith("preset/"));
  assert.equal(beforeCancelWrites.length, 0, "确认前连工作区内容都不应读取写入");

  await clickButton(dialog, "取消");
  assert.equal(findDialog(instance.tree), null, "取消后确认框应关闭");
  assert.equal(updates.length, 0, "取消不得覆盖");
  assert.equal(creates.length, 0, "同名也不得绕过确认去新建");
  assert.equal(nameInput().props.value, "  code review  ", "取消后保留表单，方便改名或再次保存");
  assert.equal(descInput().props.value, "更新后的说明");

  // 再点保存仍会确认；只有点确认才更新同一个全局预设。
  await clickButton(instance.tree, "保存为预设");
  dialog = findDialog(instance.tree);
  assert.ok(dialog);
  await clickButton(dialog, "确认覆盖");
  assert.equal(findDialog(instance.tree), null);
  assert.equal(creates.length, 0, "覆盖同名预设不应新建第二个预设");
  assert.equal(updates.length, 1);
  assert.deepEqual(updates[0], {
    id: "preset-review",
    description: "更新后的说明",
    content: workspaceContent,
  });
  assert.equal(preset.id, "preset-review", "覆盖复用原预设 id");
  assert.equal(preset.name, "Code Review", "覆盖保留原预设的规范名称，不被大小写输入改写");
  const select = findNode(instance.tree, (item) => item.type === "select");
  assert.equal(select.props.value, "preset-review", "完成后下拉切到被覆盖的预设");
  const notice = noticeProps(instance.tree);
  assert.equal(notice.error, "");
  assert.equal(notice.notice, "已覆盖全局预设「Code Review」");
  assert.match(textOf(instance.tree), /当前：Code Review/);
  assert.equal(nameInput(), null, "完成后回到预览面板");

  runtime.unmount(instance);
});

test("存为全局预设不同名：不弹覆盖框，仍走新建", async () => {
  const workspaceContent = "# 全新规则\n";
  let preset = presetFixture();
  let current = {
    exists: true,
    bytes: Buffer.byteLength(workspaceContent),
    source: "custom",
    name: "发布检查（会话内修改）",
    presetId: null,
    description: "工作区自己的说明",
  };
  const creates = [];
  const updates = [];
  const { instance, runtime } = mountDock((name, body) => {
    if (name === "state") return { value: stateFixture([{ ...preset }], current) };
    if (name === "workspace/read") return { value: { exists: true, content: workspaceContent } };
    if (name === "preset/create") {
      creates.push(body);
      const created = presetFixture({
        id: "preset-release",
        name: body.name.trim(),
        description: body.description.trim(),
        file: "preset-release.md",
        bytes: Buffer.byteLength(body.content),
        sha1: "c".repeat(40),
      });
      preset = created;
      return { value: { preset: { ...created } } };
    }
    if (name === "preset/update") updates.push(body);
    throw new Error(`unexpected request: ${name}`);
  });
  await settle();
  await clickButton(instance.tree, (text) => text.includes("预览 / 编辑"));
  await clickButton(instance.tree, "存为全局预设");
  const descInput = findNode(
    instance.tree,
    (item) => item.type === "input" && item.props.placeholder === "可选说明，只写进全局预设",
  );
  assert.equal(descInput.props.value, "", "没有同名预设时不带入当前内容自己的说明");
  descInput.props.onChange({ target: { value: "新版说明" } });
  await settle();
  await clickButton(instance.tree, "保存为预设");

  assert.equal(findDialog(instance.tree), null, "不同名不应弹覆盖确认");
  assert.equal(updates.length, 0);
  assert.equal(creates.length, 1);
  assert.deepEqual(creates[0], {
    name: "发布检查",
    description: "新版说明",
    content: workspaceContent,
  });
  const select = findNode(instance.tree, (item) => item.type === "select");
  assert.equal(select.props.value, "preset-release");
  assert.equal(noticeProps(instance.tree).error, "");
  assert.equal(noticeProps(instance.tree).notice, "已存为全局预设「发布检查」");

  runtime.unmount(instance);
});

test("保存前预检漏掉同名、创建返回 409：重读清单并弹确认，确认前不更新", async () => {
  const workspaceContent = "# 竞态下的新版规则\n";
  let visible = false;
  let racedPreset = presetFixture({
    id: "preset-raced",
    name: "并发新增",
    description: "并发时的原说明",
    file: "preset-raced.md",
    bytes: 18,
  });
  const current = {
    exists: true,
    bytes: Buffer.byteLength(workspaceContent),
    source: "custom",
    name: "手写草稿（会话内修改）",
    presetId: null,
    description: "",
  };
  const creates = [];
  const updates = [];
  const { instance, runtime } = mountDock((name, body) => {
    if (name === "state") return { value: stateFixture(visible ? [{ ...racedPreset }] : [], current) };
    if (name === "workspace/read") return { value: { exists: true, content: workspaceContent } };
    if (name === "preset/create") {
      creates.push(body);
      // 另一个窗口在预检之后、创建落盘之前创建了同名预设。
      visible = true;
      return {
        status: 409,
        body: { ok: false, error: { code: "name-taken", message: "已存在同名预设：并发新增" } },
      };
    }
    if (name === "preset/update") {
      updates.push(body);
      racedPreset = {
        ...racedPreset,
        description: body.description,
        bytes: Buffer.byteLength(body.content),
        sha1: "d".repeat(40),
      };
      return { value: { preset: { ...racedPreset } } };
    }
    throw new Error(`unexpected request: ${name}`);
  });
  await settle();
  await clickButton(instance.tree, (text) => text.includes("预览 / 编辑"));
  await clickButton(instance.tree, "存为全局预设");
  const nameInput = findNode(
    instance.tree,
    (item) => item.type === "input" && item.props.placeholder === "例如：代码审查",
  );
  const descInput = findNode(
    instance.tree,
    (item) => item.type === "input" && item.props.placeholder === "可选说明，只写进全局预设",
  );
  nameInput.props.onChange({ target: { value: "并发新增" } });
  await settle();
  descInput.props.onChange({ target: { value: "覆盖后的说明" } });
  await settle();
  await clickButton(instance.tree, "保存为预设");

  assert.equal(creates.length, 1, "首次仍按正常新建尝试，由服务端返回同名冲突");
  assert.equal(updates.length, 0, "409 后不得直接覆盖");
  const dialog = findDialog(instance.tree);
  assert.ok(dialog, "捕获同名冲突后也必须弹确认框");
  assert.match(textOf(dialog), /覆盖全局预设「并发新增」？/);
  assert.equal(noticeProps(instance.tree).error, "", "同名冲突交给确认流程，不留在界面报错");
  assert.equal(noticeProps(instance.tree).notice, "");

  await clickButton(dialog, "确认覆盖");
  assert.equal(updates.length, 1);
  assert.deepEqual(updates[0], {
    id: "preset-raced",
    description: "覆盖后的说明",
    content: workspaceContent,
  });
  assert.equal(noticeProps(instance.tree).error, "");
  assert.equal(noticeProps(instance.tree).notice, "已覆盖全局预设「并发新增」");
  runtime.unmount(instance);
});

function sameContentPresets() {
  const content = "# 共用的规则正文\n";
  const shared = {
    bytes: Buffer.byteLength(content),
    sha1: "c".repeat(40),
  };
  const alpha = presetFixture({
    id: "preset-alpha",
    name: "方案甲",
    description: "甲的说明",
    file: "preset-alpha.md",
    ...shared,
  });
  const beta = presetFixture({
    id: "preset-beta",
    name: "方案乙",
    description: "乙的说明",
    file: "preset-beta.md",
    ...shared,
  });
  const current = {
    exists: true,
    bytes: shared.bytes,
    source: "preset",
    name: alpha.name,
    presetId: alpha.id,
    description: alpha.description,
    sha1: shared.sha1,
  };
  return { alpha, beta, current };
}

test("同内容不同预设：不弹确认，直接切换生效归属并提示已切换", async () => {
  const { alpha, beta, current } = sameContentPresets();
  const applies = [];
  let liveCurrent = { ...current };
  const { instance, runtime } = mountDock((name, body) => {
    if (name === "state") return { value: stateFixture([alpha, beta], { ...liveCurrent }) };
    if (name === "apply") {
      applies.push(body);
      liveCurrent = {
        ...liveCurrent,
        presetId: beta.id,
        name: beta.name,
        description: beta.description,
      };
      return { value: { unchanged: true, preset: { ...beta }, current: { ...liveCurrent } } };
    }
    throw new Error(`unexpected request: ${name}`);
  });
  await settle();
  const select = findNode(instance.tree, (item) => item.type === "select");
  select.props.onChange({ target: { value: beta.id } });
  await settle();
  await clickButton(instance.tree, "应用");

  assert.deepEqual(applies, [{ presetId: beta.id, sessionId: "session-1" }]);
  assert.equal(findDialog(instance.tree), null);
  assert.equal(liveCurrent.presetId, beta.id);
  assert.equal(noticeProps(instance.tree).notice, "已切换到「方案乙」预设");
  assert.equal(noticeProps(instance.tree).error, "");
  runtime.unmount(instance);
});

test("不同内容不同预设：不弹确认，直接替换并提示已切换", async () => {
  const { alpha, beta, current } = sameContentPresets();
  const different = { ...beta, bytes: 128, sha1: "d".repeat(40) };
  const applies = [];
  let liveCurrent = { ...current };
  const { instance, runtime } = mountDock((name, body) => {
    if (name === "state") return { value: stateFixture([alpha, different], { ...liveCurrent }) };
    if (name === "apply") {
      applies.push(body);
      liveCurrent = {
        ...liveCurrent,
        presetId: different.id,
        name: different.name,
        description: different.description,
        sha1: different.sha1,
        bytes: different.bytes,
      };
      return { value: { unchanged: false, preset: { ...different }, current: { ...liveCurrent } } };
    }
    throw new Error(`unexpected request: ${name}`);
  });
  await settle();
  const select = findNode(instance.tree, (item) => item.type === "select");
  select.props.onChange({ target: { value: beta.id } });
  await settle();
  await clickButton(instance.tree, "应用");

  assert.deepEqual(applies, [{ presetId: beta.id, sessionId: "session-1" }]);
  assert.equal(findDialog(instance.tree), null);
  assert.equal(liveCurrent.sha1, different.sha1);
  assert.equal(noticeProps(instance.tree).error, "");
  assert.equal(noticeProps(instance.tree).notice, "已切换到「方案乙」预设");
  runtime.unmount(instance);
});

test("工作区内容已被修改：仍先确认覆盖，确认后才替换并提示已切换", async () => {
  const { alpha, beta } = sameContentPresets();
  const custom = {
    exists: true,
    bytes: 90,
    source: "custom",
    name: "方案甲（会话内修改）",
    presetId: null,
    description: alpha.description,
    sha1: "e".repeat(40),
  };
  const applies = [];
  let liveCurrent = { ...custom };
  const { instance, runtime } = mountDock((name, body) => {
    if (name === "state") return { value: stateFixture([alpha, beta], { ...liveCurrent }) };
    if (name === "apply") {
      applies.push(body);
      liveCurrent = { ...liveCurrent, source: "preset", name: beta.name, presetId: beta.id };
      return { value: { unchanged: false, preset: { ...beta }, current: { ...liveCurrent } } };
    }
    throw new Error(`unexpected request: ${name}`);
  });
  await settle();
  const select = findNode(instance.tree, (item) => item.type === "select");
  select.props.onChange({ target: { value: beta.id } });
  await settle();
  await clickButton(instance.tree, "应用");

  assert.equal(applies.length, 0, "确认覆盖前不得替换");
  const dialog = findDialog(instance.tree);
  assert.ok(dialog);
  assert.match(textOf(dialog), /覆盖工作区 AGENTS\.md 为「方案乙」？/);
  await clickButton(dialog, "确认覆盖");

  assert.deepEqual(applies, [{ presetId: beta.id, sessionId: "session-1" }]);
  assert.equal(findDialog(instance.tree), null);
  assert.equal(noticeProps(instance.tree).notice, "已切换到「方案乙」预设");
  assert.equal(noticeProps(instance.tree).error, "");
  runtime.unmount(instance);
});

test("同一生效预设重复应用：不弹确认，保持原来的无需重复写入提示", async () => {
  const { alpha, beta, current } = sameContentPresets();
  const liveCurrent = { ...current, presetId: beta.id, name: beta.name, description: beta.description };
  const applies = [];
  const { instance, runtime } = mountDock((name, body) => {
    if (name === "state") return { value: stateFixture([alpha, beta], { ...liveCurrent }) };
    if (name === "apply") {
      applies.push(body);
      return { value: { unchanged: true, preset: { ...beta }, current: { ...liveCurrent } } };
    }
    throw new Error(`unexpected request: ${name}`);
  });
  await settle();
  const select = findNode(instance.tree, (item) => item.type === "select");
  assert.equal(select.props.value, beta.id);
  await clickButton(instance.tree, "应用");

  assert.equal(applies.length, 1);
  assert.deepEqual(applies[0], { presetId: beta.id, sessionId: "session-1" });
  assert.equal(findDialog(instance.tree), null);
  assert.equal(noticeProps(instance.tree).error, "");
  assert.equal(noticeProps(instance.tree).notice, "文件已经是这个预设的内容，无需重复写入");
  runtime.unmount(instance);
});
