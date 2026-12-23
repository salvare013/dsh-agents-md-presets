import z from "@deepseek-ai/schemastery";

import { createRoutes, registerRoutes, API_PREFIX } from "./http.js";
import { PresetStore, resolveDefaultRoot } from "./store.js";

/**
 * Host 半边：把 $DSH_HOME/agents-md-presets 里的预设暴露成同源 HTTP 接口，
 * 供 client.js 的设置页（settings.section）与会话预设条（conversation.input.dock）调用。
 * 路由交给 dsh-host-webserver 鉴权：exact 路由显式声明 auth: "required"，
 * 由宿主统一做 Host/Origin 信任围栏与登录凭据校验，再把请求交给 handler。
 */

export const name = "agents-md-presets";

export { API_PREFIX };

export const ENTRY_PLACEMENTS = ["both", "sidebar", "settings"];
// 兼容在本地试装过旧版配置的 profile；即将淘汰的 dock 实际表示只保留会话预设条，现映射为仅侧栏入口。
const CONFIG_PLACEMENTS = [...ENTRY_PLACEMENTS, "dock"];

export const Config = z.object({
  root: z.string().default(""),
  maxBytes: z.number().default(65536),
  // volatile 字段才会进入 Host 的配置表单，并随 settings/configForms 热更新到浏览器。
  entryPlacement: z.union(CONFIG_PLACEMENTS).default("both").volatile(),
});

export function resolveConfig(config = {}) {
  const root = String(config.root ?? "").trim() || resolveDefaultRoot();
  const maxBytes = Number(config.maxBytes);
  // 上限跟内置 agent-instructions 的 maxBytes 对齐：超过它的正文会被加载器忽略。
  const resolved = Number.isFinite(maxBytes) && maxBytes > 0 ? Math.min(maxBytes, 65536) : 65536;
  const livePlacement =
    typeof config.entryPlacement?.get === "function" ? config.entryPlacement.get() : config.entryPlacement;
  const entryPlacement = livePlacement === "dock" ? "sidebar" : ENTRY_PLACEMENTS.includes(livePlacement) ? livePlacement : "both";
  return { root, maxBytes: resolved, entryPlacement };
}

export function apply(ctx, config) {
  const { root, maxBytes } = resolveConfig(config);
  const store = new PresetStore({ root, maxBytes });
  let initPromise;
  const ready = () => {
    if (!initPromise) {
      // 失败不缓存：修好目录权限后下一次请求还能重试。
      initPromise = store.init().catch((error) => {
        initPromise = undefined;
        throw error;
      });
    }
    return initPromise;
  };
  const log = (message) => {
    const line = `agents-md-presets: ${message}`;
    try {
      // CLI / dsh web 下 ctx.logger.warn 没有落盘输出；宿主日志不可见时直接写
      // stderr，至少能在启动重定向的 web-run.log 里看到初始化失败。
      if (typeof console !== "undefined" && typeof console.warn === "function") {
        console.warn(line);
        return;
      }
    } catch {
      // console 不可用时退回 ctx.logger。
    }
    try {
      ctx.logger?.warn?.(line);
    } catch {
      // 一切日志手段都不可用时保持静默。
    }
  };

  ready().catch((error) => log(`数据目录初始化失败：${error?.message ?? error}`));

  // 不再从插件里调用 connection.admit()：DSH 0.3 起 WebRoute 自己声明 auth，
  // webServer 在进入 handler 之前完成鉴权（connection.admit 也会因调用方
  // 没有 inject connection.authentication 而抛错）。只依赖 webServer。
  ctx.inject(["webServer"], (webCtx) => {
    registerRoutes(webCtx, createRoutes({ ctx, store, ready }), { ready, log });
  });
}
