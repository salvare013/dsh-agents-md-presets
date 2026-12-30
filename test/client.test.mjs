import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { test } from "node:test";

/**
 * 冒烟测试：用假的 ModuleLoader / react / Slots 执行 client.js，
 * 确认真实模块能加载、apply() 注册到预期 slot，且不需要真实浏览器。
 */

const source = fs.readFileSync(new URL("../lib/client.js", import.meta.url), "utf8");
const nativeMarkdown = (props) => ({ type: "DSHNativeMarkdown", props, children: [] });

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
    if (name === "@deepseek-ai/dsh-client-ui-primitives/client") return { MarkdownText: nativeMarkdown };
    throw new Error(`unexpected require: ${name}`);
  });
  return moduleExports;
}

test("client 模块加载并导出 apply / inject", () => {
  const exported = boot();
  assert.equal(typeof exported.apply, "function");
  assert.deepEqual([...exported.inject], ["slots", "configForms"]);
});

test("apply() 在无 configForms 的轻量宿主默认注册侧栏、设置页与会话预设条", () => {
  const exported = boot();
  const registrations = [];
  const ctx = {
    slots: {
      inject(key, callback) {
        assert.ok(
          ["main", "sidebar.panellist", "settings.section", "conversation.input.dock"].includes(key),
          `未知 slot: ${key}`,
        );
        callback();
      },
      register(options, component) {
        registrations.push({ options, component });
        return () => {};
      },
    },
  };

  exported.apply(ctx);

  assert.equal(registrations.length, 4);
  const settings = registrations.find((item) => item.options.name === "settings.section");
  const dock = registrations.find((item) => item.options.name === "conversation.input.dock");
  const sidebar = registrations.find((item) => item.options.name === "sidebar.panellist");
  const main = registrations.find((item) => item.options.name === "main");
  assert.ok(settings, "应注册 settings.section");
  assert.ok(dock, "应注册 conversation.input.dock");
  assert.ok(sidebar, "应注册左侧主导航 sidebar.panellist");
  assert.ok(main, "应注册同名 main 主面板");
  assert.equal(settings.options.id, "agents-md-presets");
  assert.equal(dock.options.id, "agents-md-presets.session");
  assert.equal(sidebar.options.id, "agents-md-presets");
  assert.equal(sidebar.options.label(), "AGENTS.md 预设");
  assert.equal(typeof sidebar.component, "function");
  assert.equal(main.options.key, "agents-md-presets");
  assert.equal(settings.options.label(), "AGENTS.md 预设");
  assert.equal(typeof settings.component, "function");
  assert.equal(typeof dock.component, "function");
  const icon = sidebar.component({ size: 16, active: false });
  assert.equal(icon.type, "svg");
  assert.equal(icon.props.stroke, "currentColor");
  assert.equal(icon.props["aria-hidden"], "true");
  assert.equal(typeof main.component, "function");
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
    if (name === "@deepseek-ai/dsh-client-ui-primitives/client") return { MarkdownText: nativeMarkdown };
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
  assert.match(source, /useAutoRefresh\(loadState, Boolean\(sessionId\), resumeFromEditor\)/);
  assert.doesNotMatch(source, /if \(!sessionId \|\| !panel\) return undefined/);
});

test("侧栏预览：原生资源地址带工作区的绝对路径，并遵循宿主的路径段编码", async () => {
  const current = {
    exists: true,
    bytes: 12,
    source: "preset",
    name: "Code Review",
    presetId: "preset-review",
    description: "原有说明",
    sha1: "a".repeat(40),
  };
  const cases = [
    {
      label: "Windows 工作区",
      workspacePath: "D:\\work",
      expected: "dsh-resource://file/session/session-1/D:/work/AGENTS.md",
    },
    {
      label: "Windows 工作区末尾反斜杠",
      workspacePath: "D:\\work\\",
      expected: "dsh-resource://file/session/session-1/D:/work/AGENTS.md",
    },
    {
      label: "Windows 盘符根目录",
      workspacePath: "D:\\",
      expected: "dsh-resource://file/session/session-1/D:/AGENTS.md",
    },
    {
      label: "空格、中文、井号和百分号",
      workspacePath: "C:\\项目 目录\\#100%\\预设",
      expected:
        "dsh-resource://file/session/session-1/C:/%E9%A1%B9%E7%9B%AE%20%E7%9B%AE%E5%BD%95/%23100%25/%E9%A2%84%E8%AE%BE/AGENTS.md",
    },
    {
      label: "POSIX 工作区",
      workspacePath: "/home/ian/notes",
      expected: "dsh-resource://file/session/session-1//home/ian/notes/AGENTS.md",
    },
    {
      label: "POSIX 根目录",
      workspacePath: "/",
      expected: "dsh-resource://file/session/session-1//AGENTS.md",
    },
    {
      label: "UNC 网络共享",
      workspacePath: "\\\\server\\share\\team",
      expected: "dsh-resource://file/session/session-1///server/share/team/AGENTS.md",
    },
  ];
  for (const item of cases) {
    const opened = [];
    const ctx = {
      get(service) {
        assert.equal(service, "sidebarRight");
        return {
          openResource(address) {
            opened.push(address);
          },
        };
      },
    };
    const { instance, runtime } = mountDock(
      (name) => {
        assert.equal(name, "state");
        const state = stateFixture([presetFixture()], { ...current });
        state.workspace.path = item.workspacePath;
        return { value: state };
      },
      { ctx, sessionId: "会话 1:alpha" },
    );
    await settle();
    await clickButton(instance.tree, (text) => text.includes("预览 / 编辑"));
    await clickButton(instance.tree, "在侧栏预览");

    const encodedSession = "%E4%BC%9A%E8%AF%9D%201:alpha";
    assert.deepEqual(
      opened,
      [item.expected.replace("/session/session-1/", `/session/${encodedSession}/`)],
      item.label,
    );
    assert.equal(noticeProps(instance.tree).notice, "已在右侧栏打开内置预览", item.label);
    assert.equal(noticeProps(instance.tree).error, "", item.label);
    runtime.unmount(instance);
  }
});

test("侧栏预览：工作区路径缺失或不是绝对路径时不打开预览并提示重试", async () => {
  const current = {
    exists: true,
    bytes: 12,
    source: "preset",
    name: "Code Review",
    presetId: "preset-review",
    description: "原有说明",
    sha1: "a".repeat(40),
  };
  for (const workspace of [undefined, { path: "" }, { path: "relative\\work" }, { path: "C:relative" }]) {
    let calls = 0;
    const ctx = {
      get() {
        return {
          openResource() {
            calls += 1;
          },
        };
      },
    };
    const { instance, runtime } = mountDock(
      (name) => {
        assert.equal(name, "state");
        const state = stateFixture([presetFixture()], { ...current });
        state.workspace = workspace;
        return { value: state };
      },
      { ctx },
    );
    await settle();
    await clickButton(instance.tree, (text) => text.includes("预览 / 编辑"));
    await clickButton(instance.tree, "在侧栏预览");

    assert.equal(calls, 0, `不应把非绝对路径交给预览：${JSON.stringify(workspace)}`);
    assert.equal(noticeProps(instance.tree).notice, "");
    assert.equal(
      noticeProps(instance.tree).error,
      "右侧栏预览不可用：还没有读到当前工作区的绝对路径，请稍后重试。",
    );
    runtime.unmount(instance);
  }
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
function mountDock(handler, options = {}) {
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
    if (name === "@deepseek-ai/dsh-client-ui-primitives/client") return { MarkdownText: nativeMarkdown };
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
    ...(options.ctx ?? {}),
  });
  const dock = registrations.find((item) => item.options.name === "conversation.input.dock");
  assert.ok(dock, "应注册会话预设条");
  const element = dock.component({ sessionId: options.sessionId ?? "session-1" });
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

// ------------------------------------------------------------------ 设置页：原生 Markdown 预览

function mountSettings(handler) {
  let definition = null;
  const windowEvents = createEvents();
  const documentEvents = createEvents();
  const timers = new Map();
  const requests = [];
  const clock = { now: 1_000_000 };
  class FakeDate extends Date {
    static now() {
      return clock.now;
    }
  }
  let nextTimer = 1;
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
    Date: FakeDate,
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
    if (name === "@deepseek-ai/dsh-client-ui-primitives/client") return { MarkdownText: nativeMarkdown };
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
  assert.ok(settings, "应注册设置页");
  const instance = runtime.mount(settings.component({}).type, {});
  return { instance, runtime, requests, timers, windowEvents, documentEvents, clock };
}

function previewButtonOf(tree, presetId) {
  return findNode(tree, (item) =>
    item.type === "button" && item.props?.["aria-controls"] === `agents-md-preset-preview-${presetId}`);
}

function previewPanelOf(tree) {
  return findNode(tree, (item) => item.props?.["data-preset-markdown-preview"] !== undefined);
}

test("设置页预设列表：提供打开 GitHub 仓库与 GitHub Issues 的外部链接", async () => {
  const mounted = mountSettings((name) => {
    assert.equal(name, "state");
    return { value: stateFixture([presetFixture()], null) };
  });
  await settle();

  const repository = findNode(mounted.instance.tree, (item) => item.props?.["data-plugin-link"] === "repository");
  const feedback = findNode(mounted.instance.tree, (item) => item.props?.["data-plugin-link"] === "feedback");
  assert.ok(repository, "预设列表页应有 GitHub 仓库链接");
  assert.ok(feedback, "预设列表页应有问题反馈按钮");
  assert.equal(repository.type, "a");
  assert.equal(repository.props.href, "https://github.com/salvare013/dsh-agents-md-presets");
  assert.equal(textOf(repository.children).trim(), "GitHub");
  assert.match(repository.props.title, /GitHub/);
  assert.equal(feedback.type, "a");
  assert.equal(feedback.props.href, "https://github.com/salvare013/dsh-agents-md-presets/issues");
  assert.equal(textOf(feedback.children).trim(), "问题反馈");
  assert.match(feedback.props.title, /Issues/);
  for (const link of [repository, feedback]) {
    assert.equal(link.props.target, "_blank", "链接应在新标签页打开，不能把 DSH 页面导航走");
    assert.equal(link.props.rel, "noopener noreferrer");
    const icon = link.children[0];
    assert.equal(typeof icon.type, "function", "链接应带内联矢量图标");
    const svg = icon.type(icon.props);
    assert.equal(svg.type, "svg");
    assert.equal(svg.props["aria-hidden"], "true");
    assert.equal(link.props.onClick, undefined, "使用原生锚点交由浏览器与桌面宿主打开外部链接");
  }
  mounted.runtime.unmount(mounted.instance);
});

test("设置页预设预览：按钮按需读取正文，用 DSH 原生 Markdown 渲染，收起不发请求", async () => {
  const presets = [
    presetFixture({ id: "preset-a", name: "方案甲", file: "preset-a.md" }),
    presetFixture({ id: "preset-b", name: "方案乙", file: "preset-b.md" }),
  ];
  const contents = {
    "preset-a": "# 方案甲\n\n- **先写测试**\n- 再写实现\n",
    "preset-b": "## 方案乙\n\n```js\nconsole.log(1)\n```\n\n脚注示例[^1]\n\n[^1]: 这是脚注\n",
  };
  const reads = [];
  const mounted = mountSettings((name, body) => {
    if (name === "state") return { value: stateFixture(presets, null) };
    if (name === "preset/read") {
      reads.push(body);
      return { value: { preset: presets.find((item) => item.id === body.id), content: contents[body.id] } };
    }
    throw new Error(`unexpected request: ${name}`);
  });
  await settle();

  assert.deepEqual(mounted.requests.map((item) => item.name), ["state"], "列表加载只取清单，不能预读正文");
  assert.equal(reads.length, 0);
  const buttonA = previewButtonOf(mounted.instance.tree, "preset-a");
  const buttonB = previewButtonOf(mounted.instance.tree, "preset-b");
  assert.ok(buttonA && buttonB, "每个预设卡片都应有预览按钮");
  assert.equal(textOf(buttonA.children), "预览");
  assert.equal(buttonA.props["aria-expanded"], false);
  assert.match(buttonA.props.title, /方案甲/);
  assert.equal(previewPanelOf(mounted.instance.tree), null, "未点预览时不展开");

  buttonA.props.onClick();
  await settle();
  assert.deepEqual(reads, [{ id: "preset-a" }], "只读取被预览的预设正文");
  const openButtonA = previewButtonOf(mounted.instance.tree, "preset-a");
  assert.equal(textOf(openButtonA.children), "收起预览");
  assert.equal(openButtonA.props["aria-expanded"], true);
  let panel = previewPanelOf(mounted.instance.tree);
  assert.ok(panel, "点预览后应展开预览区域");
  assert.equal(panel.props.role, "region");
  assert.equal(panel.props["data-preset-markdown-preview"], "preset-a");
  let markdown = findNode(panel, (item) => item.type === nativeMarkdown);
  assert.ok(markdown, "应交给 DSH 原生 MarkdownText 渲染，而不是插件自写 Markdown 解析");
  assert.equal(markdown.props.text, contents["preset-a"]);
  assert.deepEqual(JSON.parse(JSON.stringify(markdown.props.labels)), {
    code: {
      copyLabel: "复制",
      copiedLabel: "复制成功",
      toolbarLabels: { codeLabel: "代码块", wrapLabel: "自动换行", unwrapLabel: "取消自动换行" },
    },
    footnotes: "脚注",
  });
  const labels = markdown.props.labels;

  previewButtonOf(mounted.instance.tree, "preset-b").props.onClick();
  await settle();
  assert.deepEqual(reads, [{ id: "preset-a" }, { id: "preset-b" }]);
  assert.equal(textOf(previewButtonOf(mounted.instance.tree, "preset-a").children), "预览", "切到别的预设时旧的预览应收起");
  assert.equal(previewButtonOf(mounted.instance.tree, "preset-a").props["aria-expanded"], false);
  panel = previewPanelOf(mounted.instance.tree);
  assert.equal(panel.props["data-preset-markdown-preview"], "preset-b");
  markdown = findNode(panel, (item) => item.type === nativeMarkdown);
  assert.equal(markdown.props.text, contents["preset-b"]);
  assert.strictEqual(markdown.props.labels, labels, "labels 应引用稳定，避免原生渲染器反复丢弃缓存");

  previewButtonOf(mounted.instance.tree, "preset-b").props.onClick();
  await settle();
  assert.equal(previewPanelOf(mounted.instance.tree), null, "再次点击应收起预览");
  assert.equal(textOf(previewButtonOf(mounted.instance.tree, "preset-b").children), "预览");
  assert.equal(reads.length, 2, "收起预览不应重新请求正文");
  mounted.runtime.unmount(mounted.instance);
});

// ---------------------------------------------------------------------------
// 插件配置页：入口展示位置（原生 SettingsFormModel / SettingsForm / SegmentedControl）
// ---------------------------------------------------------------------------

const NativeSegmentedControl = function SegmentedControl() {};
const NativeSettingsForm = function SettingsForm() {};

function createPlacementHarness({ status = "ready", placement = "both", writable = true } = {}) {
  const listeners = new Set();
  const writes = [];
  const models = [];
  let revision = 1;
  let snapshot =
    status === "ready"
      ? {
          status,
          value: { entryPlacement: placement, root: "", maxBytes: 65536 },
          base: { entryPlacement: placement },
          user: { entryPlacement: placement },
          revision,
          writable,
        }
      : { status, value: undefined, base: undefined, user: undefined, revision: undefined, writable };

  function emit() {
    for (const listener of [...listeners]) listener();
  }

  const form = {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    mutate(ops) {
      return new Promise((resolve) => writes.push({ ops, resolve }));
    },
  };

  function setAccepted(patch) {
    snapshot = { ...snapshot, ...patch };
    emit();
  }

  function resolveWrite(ok) {
    const write = writes.shift();
    assert.ok(write, "应有一笔等待中的配置保存");
    if (ok) {
      assert.equal(write.ops.length, 1);
      assert.deepEqual(JSON.parse(JSON.stringify(write.ops[0].path)), ["entryPlacement"]);
      const value = write.ops[0].value;
      assert.ok(["both", "sidebar", "settings"].includes(value));
      revision += 1;
      setAccepted({
        value: { ...snapshot.value, entryPlacement: value },
        base: { ...snapshot.base, entryPlacement: value },
        user: { ...snapshot.user, entryPlacement: value },
        revision,
      });
    }
    write.resolve(ok);
  }

  function FakeSettingsFormModel(scope, specs) {
    this.scope = scope;
    this.specs = specs;
    this.draft = undefined;
    this.saving = false;
    this.failed = false;
    this.disposed = false;
    this.store = null;
    this.unsubscribe = scope.subscribe(() => {
      if (!this.disposed) this.publish();
    });
    models.push(this);
  }
  FakeSettingsFormModel.prototype.shell = function shell() {
    const current = this.scope.getSnapshot();
    return {
      available: current.status === "ready",
      writable: current.writable,
      dirty: this.draft !== undefined,
      invalid: false,
      saving: this.saving,
      failed: this.failed,
    };
  };
  FakeSettingsFormModel.prototype.field = function field(name) {
    const current = this.scope.getSnapshot();
    const accepted = current.value?.[name];
    return {
      text: this.draft !== undefined ? this.draft : accepted == null ? "" : String(accepted),
      overridden: this.draft !== undefined,
      invalid: false,
    };
  };
  FakeSettingsFormModel.prototype.bind = function bind(project) {
    const model = this;
    const store = {
      value: undefined,
      listeners: new Set(),
      getSnapshot() {
        return this.value;
      },
      subscribe(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
      },
    };
    this.store = store;
    this.publish = function publish() {
      if (!model.store) return;
      const next = project();
      store.value = next;
      for (const listener of [...store.listeners]) listener();
    };
    this.publish();
    return store;
  };
  FakeSettingsFormModel.prototype.actions = function actions() {
    const model = this;
    return {
      edit(name, text) {
        assert.equal(name, "entryPlacement");
        model.draft = text;
        model.failed = false;
        model.publish();
      },
      discard() {
        model.draft = undefined;
        model.failed = false;
        model.publish();
      },
      save() {
        if (model.saving || !model.shell().available || !model.shell().writable) return;
        if (!model.shell().dirty || model.shell().invalid) return;
        model.saving = true;
        model.failed = false;
        model.publish();
        Promise.resolve(model.scope.mutate([{ op: "set", path: ["entryPlacement"], value: model.draft }])).then((ok) => {
          model.saving = false;
          if (ok) model.draft = undefined;
          else model.failed = true;
          model.publish();
        });
      },
    };
  };
  FakeSettingsFormModel.prototype.dispose = function dispose() {
    this.disposed = true;
    this.unsubscribe();
    this.store?.listeners.clear();
  };

  return {
    form,
    models,
    writes,
    snapshot: () => snapshot,
    setAccepted,
    resolveWrite,
    FakeSettingsFormModel,
    specs: [],
    settingsTextField(name) {
      this.specs.push(name);
      return { kind: "text", field: name };
    },
  };
}

function createConfigHost(harness, { activePanelId = null } = {}) {
  const declared = new Set([
    "main",
    "sidebar.panellist",
    "settings.section",
    "conversation.input.dock",
    "plugins.bundle.config",
  ]);
  const active = [];
  const cleanups = [];
  let activePanel = activePanelId;
  const panelSelections = [];
  const layout = {
    panelInfo: { getSnapshot: () => ({ activePanelId: activePanel }) },
    selectPanel(id) {
      panelSelections.push(id);
      activePanel = id;
    },
  };
  const ctx = {
    get(key) {
      if (key === "layout") return layout;
      return undefined;
    },
    slots: {
      inject(key, callback) {
        assert.ok(declared.has(key), `未知 slot: ${key}`);
        const stop = callback();
        return () => {
          if (typeof stop === "function") stop();
        };
      },
      register(options, component) {
        assert.ok(declared.has(options.name), `未知 slot: ${options.name}`);
        const entry = { options, component };
        active.push(entry);
        let stopped = false;
        return () => {
          if (stopped) return;
          stopped = true;
          const index = active.indexOf(entry);
          if (index >= 0) active.splice(index, 1);
        };
      },
    },
    configForms: {
      get(id) {
        assert.equal(id, "agents-md-presets");
        return harness.form;
      },
    },
    effect(callback, label) {
      assert.equal(typeof callback, "function");
      assert.match(label, /entry placement/);
      const cleanup = callback();
      if (typeof cleanup === "function") cleanups.push(cleanup);
      return cleanup;
    },
  };
  return {
    ctx,
    active,
    layout,
    panelSelections,
    setActivePanel(id) {
      activePanel = id;
    },
    names: () => active.map((entry) => entry.options.name).sort(),
    find(name) {
      return active.find((entry) => entry.options.name === name);
    },
    disposeAll() {
      while (cleanups.length > 0) cleanups.pop()();
    },
  };
}

function bootConfigClient(harness, hostOptions) {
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
      throw new Error("配置页不应直接请求插件 HTTP 接口");
    },
  };
  vm.runInNewContext(source, sandbox, { filename: "lib/client.js" });
  const runtime = createHookRuntime();
  const exported = definition.factory((name) => {
    if (name === "react") return runtime.react;
    if (name === "@deepseek-ai/dsh-client-ui-primitives/client") {
      return {
        MarkdownText: nativeMarkdown,
        SegmentedControl: NativeSegmentedControl,
        SettingsForm: NativeSettingsForm,
        SettingsFormModel: harness.FakeSettingsFormModel,
        settingsTextField: (field) => harness.settingsTextField(field),
      };
    }
    throw new Error(`unexpected require: ${name}`);
  });
  const host = createConfigHost(harness, hostOptions);
  exported.apply(host.ctx);
  return { host, runtime, exported };
}

function mountConfigPage(booted) {
  const bundleConfig = booted.host.find("plugins.bundle.config");
  const element = bundleConfig.component({ view: "page" });
  const instance = booted.runtime.mount(element.type, element.props);
  return instance;
}

test("插件配置页：默认两边显示，原生分段控件注册为插件包的 bundle 配置", async () => {
  const harness = createPlacementHarness();
  const booted = bootConfigClient(harness);
  assert.deepEqual(harness.specs, ["entryPlacement"]);
  assert.deepEqual(JSON.parse(JSON.stringify(booted.exported.inject)), ["slots", "configForms"]);
  assert.equal(harness.models.length, 1);
  assert.equal(harness.models[0].scope, harness.form);
  assert.deepEqual(booted.host.names(), [
    "conversation.input.dock",
    "main",
    "plugins.bundle.config",
    "settings.section",
    "sidebar.panellist",
  ]);
  const sidebar = booted.host.find("sidebar.panellist");
  assert.equal(sidebar.options.id, "agents-md-presets");
  assert.equal(sidebar.options.order, 3);
  assert.equal(sidebar.options.label(), "AGENTS.md 预设");
  assert.equal(typeof sidebar.component, "function");
  assert.equal(booted.host.find("main").options.key, "agents-md-presets");
  assert.equal(
    booted.host.find("plugins.bundle.config").options.key,
    "@killmemory8/dsh-agents-md-presets",
  );
  assert.equal(booted.host.find("plugins.row.config"), undefined, "不应再注册只出现在组件行里的入口");

  const page = mountConfigPage(booted);
  await settle();
  const form = page.tree;
  assert.strictEqual(form.type, NativeSettingsForm);
  assert.equal(form.props.state.available, true);
  assert.equal(form.props.state.placement, "both");
  assert.equal(form.props.labels.unavailable, "当前无法读取插件配置，请刷新后重试。");
  assert.equal(form.props.labels.readOnly, "当前配置为只读，无法修改。");
  assert.equal(form.props.labels.saveFailed, "保存失败，请重试。");
  assert.equal(harness.writes.length, 0, "仅打开配置不写盘");
  assert.match(textOf(form), /入口展示位置/);
  assert.match(textOf(form), /选择 AGENTS\.md 预设入口的展示位置/);
  const control = findNode(form, (item) => item.type === NativeSegmentedControl);
  assert.ok(control, "应使用 DSH 原生 SegmentedControl，而不是自写按钮组");
  assert.equal(control.props.id, "agents-md-presets-entry-placement");
  assert.equal(control.props.label, "入口展示位置");
  assert.equal(control.props.value, "both");
  assert.equal(control.props.disabled, false);
  assert.deepEqual(
    JSON.parse(JSON.stringify(control.props.options.map((item) => [item.value, item.label]))),
    [
      ["both", "两边显示"],
      ["sidebar", "仅侧边栏"],
      ["settings", "仅设置"],
    ],
  );
  booted.host.disposeAll();
  assert.deepEqual(booted.host.active, []);
  assert.equal(harness.models[0].disposed, true);
});

test("插件配置页：保存仅设置后才隐藏左侧栏入口并离开当前面板，再切回两边显示恢复且不重复注册", async () => {
  const harness = createPlacementHarness();
  const booted = bootConfigClient(harness, { activePanelId: "agents-md-presets" });
  const page = mountConfigPage(booted);
  await settle();

  let control = findNode(page.tree, (item) => item.type === NativeSegmentedControl);
  control.props.onChange("settings");
  await settle();
  control = findNode(page.tree, (item) => item.type === NativeSegmentedControl);
  assert.equal(control.props.value, "settings");
  assert.equal(page.tree.props.state.dirty, true);
  assert.equal(harness.snapshot().value.entryPlacement, "both", "未保存的编辑只是草稿");
  assert.ok(booted.host.find("sidebar.panellist"), "草稿尚未落盘，不应提前移除侧栏入口");
  assert.ok(booted.host.find("main"));
  assert.ok(booted.host.find("conversation.input.dock"), "会话预设条始终保留");
  assert.ok(booted.host.find("settings.section"));
  assert.equal(harness.writes.length, 0, "只改草稿不应写盘");
  assert.deepEqual(booted.host.panelSelections, [], "草稿尚未生效，不应离开侧栏主面板");

  page.tree.props.onSave();
  await settle();
  assert.equal(page.tree.props.state.saving, true);
  assert.equal(harness.writes.length, 1);
  assert.equal(
    findNode(page.tree, (item) => item.type === NativeSegmentedControl).props.disabled,
    true,
    "保存中禁用分段控件",
  );
  assert.ok(booted.host.find("sidebar.panellist"), "Host 接受前入口保持原样");

  harness.resolveWrite(true);
  await settle();
  assert.equal(harness.snapshot().value.entryPlacement, "settings");
  assert.equal(page.tree.props.state.saving, false);
  assert.equal(page.tree.props.state.dirty, false);
  assert.equal(page.tree.props.state.failed, false);
  assert.equal(findNode(page.tree, (item) => item.type === NativeSegmentedControl).props.value, "settings");
  assert.ok(booted.host.find("plugins.bundle.config"), "插件详情里的配置入口始终保留");
  assert.ok(booted.host.find("settings.section"));
  assert.ok(booted.host.find("conversation.input.dock"), "仅设置不能隐藏原有的会话预设条");
  assert.equal(booted.host.find("sidebar.panellist"), undefined);
  assert.equal(booted.host.find("main"), undefined, "主面板必须与左侧入口成对卸载");
  assert.deepEqual(booted.host.names(), [
    "conversation.input.dock",
    "plugins.bundle.config",
    "settings.section",
  ]);
  assert.deepEqual(booted.host.panelSelections, [null], "当前正停在该主面板时，移除入口前先返回原页面");

  // 从仅设置切回两边显示：设置页始终在，不能出现第二份；侧栏和主面板成对恢复。
  findNode(page.tree, (item) => item.type === NativeSegmentedControl).props.onChange("both");
  await settle();
  page.tree.props.onSave();
  await settle();
  harness.resolveWrite(true);
  await settle();
  assert.equal(harness.snapshot().value.entryPlacement, "both");
  assert.deepEqual(booted.host.names(), [
    "conversation.input.dock",
    "main",
    "plugins.bundle.config",
    "settings.section",
    "sidebar.panellist",
  ]);
  assert.equal(booted.host.active.length, 5, "恢复后每一项只注册一次");
  assert.equal(booted.host.active.filter((item) => item.options.name === "settings.section").length, 1);
  assert.equal(booted.host.active.filter((item) => item.options.name === "sidebar.panellist").length, 1);
  assert.equal(findNode(page.tree, (item) => item.type === NativeSegmentedControl).props.value, "both");
  booted.host.disposeAll();
  assert.deepEqual(booted.host.active, []);
  assert.equal(harness.models[0].disposed, true);
});

test("插件配置页：旧 dock 按仅侧边栏展示；放弃草稿不写盘；保存失败保留草稿；仅侧边栏只隐藏设置页入口", async () => {
  const harness = createPlacementHarness({ placement: "dock" });
  const booted = bootConfigClient(harness);
  assert.deepEqual(booted.host.names(), [
    "conversation.input.dock",
    "main",
    "plugins.bundle.config",
    "sidebar.panellist",
  ]);
  assert.equal(booted.host.find("settings.section"), undefined);
  const page = mountConfigPage(booted);
  await settle();
  assert.equal(findNode(page.tree, (item) => item.type === NativeSegmentedControl).props.value, "sidebar");

  findNode(page.tree, (item) => item.type === NativeSegmentedControl).props.onChange("settings");
  await settle();
  assert.ok(booted.host.find("sidebar.panellist"));
  assert.equal(booted.host.find("settings.section"), undefined, "未保存的草稿不能提前显示设置页");
  assert.ok(booted.host.find("conversation.input.dock"));
  page.tree.props.onDiscard();
  await settle();
  assert.equal(findNode(page.tree, (item) => item.type === NativeSegmentedControl).props.value, "sidebar");
  assert.equal(page.tree.props.state.dirty, false);
  assert.equal(harness.writes.length, 0);
  assert.ok(booted.host.find("sidebar.panellist"));
  assert.ok(booted.host.find("conversation.input.dock"));

  findNode(page.tree, (item) => item.type === NativeSegmentedControl).props.onChange("settings");
  await settle();
  page.tree.props.onSave();
  await settle();
  harness.resolveWrite(false);
  await settle();
  assert.equal(page.tree.props.state.failed, true);
  assert.equal(page.tree.props.state.saving, false);
  assert.equal(page.tree.props.state.dirty, true);
  assert.equal(findNode(page.tree, (item) => item.type === NativeSegmentedControl).props.value, "settings");
  assert.ok(booted.host.find("sidebar.panellist"), "保存失败不能改变入口");
  assert.equal(booted.host.find("settings.section"), undefined);
  assert.ok(booted.host.find("conversation.input.dock"));
  assert.equal(harness.snapshot().value.entryPlacement, "dock", "旧配置未保存前保持原值，但界面按仅侧边栏展示");

  page.tree.props.onSave();
  await settle();
  harness.resolveWrite(true);
  await settle();
  assert.deepEqual(booted.host.names(), [
    "conversation.input.dock",
    "plugins.bundle.config",
    "settings.section",
  ]);
  assert.equal(booted.host.find("sidebar.panellist"), undefined);
  assert.equal(booted.host.find("main"), undefined);
  assert.equal(page.tree.props.state.failed, false);
  booted.host.disposeAll();
});

test("插件配置页：加载中与只读由原生表单状态处理，外部生效值变化实时同步入口和展示值", async () => {
  const harness = createPlacementHarness({ status: "loading", writable: false });
  const booted = bootConfigClient(harness);
  assert.deepEqual(booted.host.names(), [
    "conversation.input.dock",
    "main",
    "plugins.bundle.config",
    "settings.section",
    "sidebar.panellist",
  ]);
  const page = mountConfigPage(booted);
  await settle();
  assert.equal(page.tree.props.state.available, false);
  assert.equal(findNode(page.tree, (item) => item.type === NativeSegmentedControl).props.value, "both");
  assert.equal(findNode(page.tree, (item) => item.type === NativeSegmentedControl).props.disabled, true);

  harness.setAccepted({
    status: "ready",
    value: { entryPlacement: "settings", root: "", maxBytes: 65536 },
    base: { entryPlacement: "settings" },
    user: { entryPlacement: "settings" },
    revision: 2,
    writable: false,
  });
  await settle();
  assert.equal(page.tree.props.state.available, true);
  assert.equal(page.tree.props.state.writable, false);
  assert.equal(findNode(page.tree, (item) => item.type === NativeSegmentedControl).props.value, "settings");
  assert.equal(findNode(page.tree, (item) => item.type === NativeSegmentedControl).props.disabled, true);
  assert.deepEqual(booted.host.names(), [
    "conversation.input.dock",
    "plugins.bundle.config",
    "settings.section",
  ]);

  // 外部把配置改成可写 + 两边：无需点击保存，入口和控件自动同步。
  harness.setAccepted({
    value: { entryPlacement: "both", root: "", maxBytes: 65536 },
    writable: true,
  });
  await settle();
  assert.equal(findNode(page.tree, (item) => item.type === NativeSegmentedControl).props.value, "both");
  assert.equal(findNode(page.tree, (item) => item.type === NativeSegmentedControl).props.disabled, false);
  assert.deepEqual(booted.host.names(), [
    "conversation.input.dock",
    "main",
    "plugins.bundle.config",
    "settings.section",
    "sidebar.panellist",
  ]);
  booted.host.disposeAll();
  assert.deepEqual(booted.host.active, []);
});

test("设置页预设预览：读取失败显示在预览区域，手动刷新可重试", async () => {
  const preset = presetFixture({ id: "preset-flaky", name: "随时会坏的文件" });
  let fail = true;
  let reads = 0;
  const mounted = mountSettings((name, body) => {
    if (name === "state") return { value: stateFixture([preset], null) };
    if (name === "preset/read") {
      reads += 1;
      assert.deepEqual(body, { id: preset.id });
      if (fail) return { status: 500, body: { ok: false, error: { message: "正文读取失败" } } };
      return { value: { preset, content: "# 恢复后的正文\n" } };
    }
    throw new Error(`unexpected request: ${name}`);
  });
  await settle();

  previewButtonOf(mounted.instance.tree, preset.id).props.onClick();
  await settle();
  let panel = previewPanelOf(mounted.instance.tree);
  assert.match(textOf(panel), /无法预览：正文读取失败/);
  assert.equal(findNode(panel, (item) => item.type === nativeMarkdown), null, "读取失败时不应把空内容交给 Markdown 渲染");
  assert.equal(reads, 1);

  fail = false;
  await clickButton(mounted.instance.tree, "刷新");
  await settle();
  panel = previewPanelOf(mounted.instance.tree);
  assert.equal(panel.props["data-preset-markdown-preview"], preset.id);
  const markdown = findNode(panel, (item) => item.type === nativeMarkdown);
  assert.ok(markdown, "手动刷新成功应恢复原生渲染，不必先收起再重开");
  assert.equal(markdown.props.text, "# 恢复后的正文\n");
  assert.equal(reads, 2);
  mounted.runtime.unmount(mounted.instance);
});

test("设置页预设预览：自动刷新同步外部保存，预设被删除时收起预览", async () => {
  let content = "# 第一版\n";
  let presets = [presetFixture({
    id: "preset-live-preview",
    name: "外部编辑中的预设",
    bytes: Buffer.byteLength(content),
    sha1: "a".repeat(40),
  })];
  let reads = 0;
  const mounted = mountSettings((name, body) => {
    if (name === "state") return { value: stateFixture(presets, null) };
    if (name === "preset/read") {
      reads += 1;
      assert.deepEqual(body, { id: "preset-live-preview" });
      return { value: { preset: presets[0], content } };
    }
    throw new Error(`unexpected request: ${name}`);
  });
  await settle();
  previewButtonOf(mounted.instance.tree, "preset-live-preview").props.onClick();
  await settle();
  let markdown = findNode(previewPanelOf(mounted.instance.tree), (item) => item.type === nativeMarkdown);
  assert.equal(markdown.props.text, "# 第一版\n");
  assert.equal(reads, 1);

  // 页面可见时的普通轮询：清单元数据没变就只跑 state，不重读整份正文。
  mounted.clock.now += 5000;
  for (const timer of mounted.timers.values()) timer.fn();
  await settle();
  assert.equal(mounted.requests.filter((item) => item.name === "state").length, 2);
  assert.equal(reads, 1, "元数据未变化时不应重读已展开的预览正文");

  content = "# 第二版\n\n外部编辑器保存后的新内容。\n";
  presets = [{
    ...presets[0],
    bytes: Buffer.byteLength(content),
    sha1: "b".repeat(40),
    updatedAt: "2026-12-23T15:00:00.000Z",
  }];
  mounted.clock.now += 6000;
  for (const timer of mounted.timers.values()) timer.fn();
  await settle();
  assert.equal(reads, 2, "轮询发现预设清单变化后应重读已展开的预览");
  assert.equal(previewButtonOf(mounted.instance.tree, "preset-live-preview").props["aria-expanded"], true);
  markdown = findNode(previewPanelOf(mounted.instance.tree), (item) => item.type === nativeMarkdown);
  assert.equal(markdown.props.text, content);

  presets = [];
  mounted.clock.now += 6000;
  for (const timer of mounted.timers.values()) timer.fn();
  await settle();
  assert.equal(previewPanelOf(mounted.instance.tree), null, "预设被删除后预览区域应一起收起");
  assert.equal(reads, 2, "预设已不在清单里就不必再读取它的正文");
  mounted.runtime.unmount(mounted.instance);
});

test("设置页预设预览：快速切换时丢弃晚到的旧响应", async () => {
  const presets = [
    presetFixture({ id: "preset-slow-a", name: "慢甲" }),
    presetFixture({ id: "preset-fast-b", name: "快乙" }),
  ];
  const pending = new Map();
  const mounted = mountSettings((name, body) => {
    if (name === "state") return { value: stateFixture(presets, null) };
    if (name === "preset/read") {
      return new Promise((resolve) => {
        const queue = pending.get(body.id) ?? [];
        pending.set(body.id, queue);
        queue.push(() => resolve({ value: { preset: presets.find((item) => item.id === body.id), content: `# ${body.id}\n` } }));
      });
    }
    throw new Error(`unexpected request: ${name}`);
  });
  await settle();

  previewButtonOf(mounted.instance.tree, "preset-slow-a").props.onClick();
  await settle();
  assert.match(textOf(previewPanelOf(mounted.instance.tree)), /正在读取预设正文…/);
  previewButtonOf(mounted.instance.tree, "preset-fast-b").props.onClick();
  await settle();
  pending.get("preset-fast-b")[0]();
  await settle();
  let markdown = findNode(previewPanelOf(mounted.instance.tree), (item) => item.type === nativeMarkdown);
  assert.equal(markdown.props.text, "# preset-fast-b\n");

  // A 的响应晚到：当前打开的是 B，A 的旧响应不得顶掉 B。
  pending.get("preset-slow-a")[0]();
  await settle();
  let panel = previewPanelOf(mounted.instance.tree);
  assert.equal(panel.props["data-preset-markdown-preview"], "preset-fast-b");
  assert.equal(findNode(panel, (item) => item.type === nativeMarkdown).props.text, "# preset-fast-b\n");

  // 关闭 B，再打开 A 发起一个新请求，随后在它返回前收起预览；晚到的响应不能重新打开。
  previewButtonOf(mounted.instance.tree, "preset-fast-b").props.onClick();
  await settle();
  assert.equal(previewPanelOf(mounted.instance.tree), null);
  previewButtonOf(mounted.instance.tree, "preset-slow-a").props.onClick();
  await settle();
  assert.match(textOf(previewPanelOf(mounted.instance.tree)), /正在读取预设正文…/);
  const late = pending.get("preset-slow-a");
  assert.equal(late.length, 2);
  previewButtonOf(mounted.instance.tree, "preset-slow-a").props.onClick();
  await settle();
  late[1]();
  await settle();
  assert.equal(previewPanelOf(mounted.instance.tree), null, "已收起后晚到的响应不能重新打开预览");
  mounted.runtime.unmount(mounted.instance);
});

// ------------------------------------------------------------------ 会话条底部提示的适时清除

function dockCurrentFixture() {
  return {
    exists: true,
    bytes: 12,
    source: "preset",
    name: "Code Review",
    presetId: "preset-review",
    description: "原有说明",
    sha1: "a".repeat(40),
  };
}

function previewTimers(timers) {
  return [...timers.values()].filter((timer) => timer.ms === 200);
}

test("会话预设条：右侧栏收起后清掉已打开预览提示，仍在展开时不误清", async () => {
  let expanded = true;
  let openCalls = 0;
  const ctx = {
    get(service) {
      assert.equal(service, "sidebarRight");
      return {
        openResource() {
          openCalls += 1;
          expanded = true;
        },
        isExpanded() {
          return expanded;
        },
      };
    },
  };
  const { instance, runtime, timers } = mountDock(
    (name) => {
      assert.equal(name, "state");
      return { value: stateFixture([presetFixture()], dockCurrentFixture()) };
    },
    { ctx },
  );
  await settle();
  await clickButton(instance.tree, (text) => text.includes("预览 / 编辑"));
  await clickButton(instance.tree, "在侧栏预览");
  assert.equal(openCalls, 1);
  assert.equal(noticeProps(instance.tree).notice, "已在右侧栏打开内置预览");
  assert.equal(noticeProps(instance.tree).error, "");
  let polls = previewTimers(timers);
  assert.equal(polls.length, 1, "只有预览提示还在时才轮询右侧栏是否收起");

  for (const timer of polls) timer.fn();
  await settle();
  assert.equal(noticeProps(instance.tree).notice, "已在右侧栏打开内置预览", "侧栏还展开时提示应保留");

  expanded = false;
  for (const timer of polls) timer.fn();
  await settle();
  assert.equal(noticeProps(instance.tree).notice, "", "用户收起右侧栏后过期提示应消失");
  assert.equal(noticeProps(instance.tree).error, "");
  polls = previewTimers(timers);
  assert.equal(polls.length, 0, "提示清掉后不再轮询");
  runtime.unmount(instance);
});

test("会话预设条：从外部编辑器切回 DSH 后立即重读，并显示已重新读取", async () => {
  let stateCalls = 0;
  const { instance, runtime, windowEvents, documentEvents } = mountDock((name) => {
    if (name === "state") {
      stateCalls += 1;
      return { value: stateFixture([presetFixture()], dockCurrentFixture()) };
    }
    if (name === "workspace/open") return { value: { openedWith: "vscode" } };
    throw new Error(`unexpected request: ${name}`);
  });
  await settle();
  await clickButton(instance.tree, (text) => text.includes("预览 / 编辑"));
  await clickButton(instance.tree, "编辑");
  assert.match(noticeProps(instance.tree).notice, /^已用 VS Code 打开工作区的 AGENTS\.md/);
  const beforeReturn = stateCalls;

  windowEvents.emit("focus");
  await settle();
  assert.equal(stateCalls, beforeReturn + 1, "切回 DSH 应立刻重读工作区状态");
  assert.equal(noticeProps(instance.tree).notice, "已重新读取工作区的 AGENTS.md");
  assert.equal(noticeProps(instance.tree).error, "");

  // 同一次切窗通常伴随 focus + visibilitychange；只重读一次，且不会把回焦继续当作“刚从编辑器回来”。
  documentEvents.emit("visibilitychange");
  await settle();
  assert.equal(stateCalls, beforeReturn + 1);
  runtime.unmount(instance);
});

test("会话预设条：点收起清除成功与错误提示，并作废尚未返回的打开结果", async () => {
  let expanded = true;
  let openResolve;
  const ctx = {
    get() {
      return {
        openResource() {},
        isExpanded() {
          return expanded;
        },
      };
    },
  };
  const { instance, runtime, timers } = mountDock(
    (name) => {
      if (name === "state") {
        return { value: stateFixture([presetFixture()], dockCurrentFixture()) };
      }
      if (name === "workspace/open") {
        return new Promise((resolve) => {
          openResolve = () => resolve({ value: { openedWith: "vscode" } });
        });
      }
      throw new Error(`unexpected request: ${name}`);
    },
    { ctx },
  );
  await settle();

  // 成功提示：预览刚打开，右侧栏随即被收起。
  await clickButton(instance.tree, (text) => text.includes("预览 / 编辑"));
  await clickButton(instance.tree, "在侧栏预览");
  assert.equal(noticeProps(instance.tree).notice, "已在右侧栏打开内置预览");
  await clickButton(instance.tree, (text) => text.includes(" · 收起"));
  assert.equal(noticeProps(instance.tree).notice, "", "点收起应清掉成功提示");
  assert.equal(noticeProps(instance.tree).error, "");
  assert.equal(previewTimers(timers).length, 0, "收起后不应再为提示保留轮询");

  // 错误提示：工作区路径不合法时打开预览会报错，收起同样要清掉。
  const invalidState = stateFixture([presetFixture()], dockCurrentFixture());
  invalidState.workspace = { path: "relative" };
  const second = mountDock(
    (name) => {
      if (name === "state") return { value: invalidState };
      if (name === "workspace/open") {
        return new Promise((resolve) => {
          openResolve = () => resolve({ value: { openedWith: "vscode" } });
        });
      }
      throw new Error(`unexpected request: ${name}`);
    },
    { ctx },
  );
  await settle();
  await clickButton(second.instance.tree, (text) => text.includes("预览 / 编辑"));
  await clickButton(second.instance.tree, "在侧栏预览");
  assert.match(noticeProps(second.instance.tree).error, /还没有读到当前工作区的绝对路径/);
  await clickButton(second.instance.tree, (text) => text.includes(" · 收起"));
  assert.equal(noticeProps(second.instance.tree).error, "", "点收起也应清掉错误提示");
  assert.equal(noticeProps(second.instance.tree).notice, "");

  // 在途任务：编辑器仍在启动时点收起，晚到的成功响应不得把提示重新弹出。
  await clickButton(second.instance.tree, (text) => text.includes("预览 / 编辑"));
  await clickButton(second.instance.tree, "编辑");
  assert.equal(noticeProps(second.instance.tree).notice, "");
  await clickButton(second.instance.tree, (text) => text.includes(" · 收起"));
  openResolve();
  await settle();
  assert.equal(noticeProps(second.instance.tree).notice, "", "已收起时晚到的打开结果不应恢复提示");
  assert.equal(noticeProps(second.instance.tree).error, "");
  runtime.unmount(instance);
  second.runtime.unmount(second.instance);
});
