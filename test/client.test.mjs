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
