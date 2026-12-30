window.__ModuleLoader__.load({
  id: "@killmemory8/dsh-agents-md-presets",
  factory(require) {
    const module = { exports: {} };
    const exports = module.exports;
    const react = require("react");
    const {
      MarkdownText,
      SegmentedControl,
      SettingsForm,
      SettingsFormModel,
      settingsTextField,
    } = require("@deepseek-ai/dsh-client-ui-primitives/client");
    const { createElement: h, useCallback, useEffect, useRef, useState } = react;

    const API = "/api/dsh-agents-md-presets";
    const ENTRY_ID = "agents-md-presets";
    const DOCK_ID = "agents-md-presets.session";
    const BUNDLE_CONFIG_KEY = "@killmemory8/dsh-agents-md-presets";
    const PLACEMENT_FIELD = "entryPlacement";
    const ENTRY_PLACEMENTS = ["both", "sidebar", "settings"];
    const REPOSITORY_URL = "https://github.com/salvare013/dsh-agents-md-presets";
    const FEEDBACK_URL = `${REPOSITORY_URL}/issues`;
    const inject = ["slots", "configForms"];

    // 设置页增删改预设后，通知同一页面里的会话面板立刻重新读取，省掉手动点刷新。
    const presetListeners = new Set();
    function onPresetsChanged(listener) {
      presetListeners.add(listener);
      return () => presetListeners.delete(listener);
    }
    function notifyPresetsChanged() {
      for (const listener of [...presetListeners]) {
        try {
          listener();
        } catch {
          /* 单个监听者出错不影响其他面板 */
        }
      }
    }

    const T = {
      settingsLabel: "AGENTS.md 预设",
      title: "AGENTS.md 预设",
      intro:
        "预设保存在 DSH 数据目录中，任意工作区都能使用。会话面板里选中预设并应用后，会改写该会话工作区的 AGENTS.md；应用前会把原文留一份到数据目录的 backup/ 下，作为兜底备份。",
      create: "新建预设",
      edit: "编辑",
      remove: "删除",
      cancel: "取消",
      save: "保存",
      saving: "保存中…",
      empty: "还没有预设。新建一个，然后在会话面板里应用它。",
      namePlaceholder: "预设名称，例如：代码审查",
      descriptionPlaceholder: "可选说明，例如：只看 diff、必须给出测试建议",
      createAndOpen: "创建并打开编辑器",
      createdAndOpened: "已创建并用 VS Code 打开正文，保存后会自动读取，也可点「刷新」。",
      createdAndOpenedSystem: "已创建并用系统默认程序打开正文，保存后会自动读取，也可点「刷新」。",
      createHint: "先填名称和说明；创建后会直接用编辑器打开正文文件，写完保存即可，界面会自动重读。",
      editMeta: "重命名 / 改说明",
      rename: "重命名 / 说明",
      metaHint: "这里只改名称和说明；正文请在编辑器里改，保存后会自动重读，也可点「刷新」。",
      bytes: "字节",
      overLimit: "超过内置加载器上限，保存会被拒绝",
      nameRequired: "请填写预设名称",
      dataDir: "数据目录",
      dataDirHint: "（只读：这里是插件自己的数据，可用文本编辑器直接改文件，保存后会自动重读，也可点「刷新」。）",
      confirmDelete: "确认删除",
      deleteTitle: "删除预设",
      deleteHint: (name) => `将删除「${name}」和它的正文文件，无法撤销。`,
      dockLabel: "AGENTS.md 预设",
      apply: "应用",
      applying: "应用中…",
      refresh: "刷新",
      repositoryLabel: "GitHub",
      repositoryTitle: "在 GitHub 查看插件仓库",
      feedbackLabel: "问题反馈",
      feedbackTitle: "在 GitHub Issues 反馈问题",
      noPreset: "还没有预设，先到「设置 → AGENTS.md 预设」里创建。",
      currentPreset: (name) => `当前：${name}`,
      currentCustom: "当前：工作区自带内容（非预设）",
      currentMissing: "当前：工作区没有 AGENTS.md",
      noWorkspace: "当前会话没有可用工作区，无法应用预设。",
      unchanged: "文件已经是这个预设的内容，无需重复写入",
      switched: (name) => `已切换到「${name}」预设`,
      overwriteTitle: (name) => `覆盖工作区 AGENTS.md 为「${name}」？`,
      overwriteBody: "当前文件不是这个预设的内容（工作区自带或会话内修改）。覆盖后界面里无法找回；数据目录 backup/ 下只保留一份最近原文，需要留档请先自行复制。",
      overwriteConfirm: "确认覆盖",
      overwriteCancel: "取消",
      openExternal: "用编辑器打开",
      openedWithVscode: "已用 VS Code 打开。保存后会自动读取，也可点「刷新」。",
      openedWithSystem: "已用系统默认程序打开。保存后会自动读取，也可点「刷新」。",
      synced: "已重新读取预设文件",
      missingFile: "正文文件已丢失，请删除后重建",
      previewButton: "预览 / 编辑",
      previewTitle: "当前生效的 AGENTS.md",
      previewClose: "收起",
      previewOpen: "在侧栏预览",
      previewOpened: "已在右侧栏打开内置预览",
      previewOpenHint: "正文不在会话里展开：点「在侧栏预览」会用 DSH 内置的 markdown 预览打开工作区的 AGENTS.md。",
      previewUnavailable: "右侧栏预览不可用：当前页面没有提供 sidebarRight 服务，请刷新后重试。",
      previewNeedsWorkspace: "右侧栏预览不可用：还没有读到当前工作区的绝对路径，请稍后重试。",
      previewMissing: "工作区还没有 AGENTS.md，先应用预设或用编辑器写入后再预览。",
      presetPreview: "预览",
      presetPreviewClose: "收起预览",
      presetPreviewTitle: (name) => `预设「${name}」正文预览`,
      presetPreviewLoading: "正在读取预设正文…",
      presetPreviewEmpty: "（这个预设的正文为空）",
      presetPreviewError: (message) => `无法预览：${message}`,
      descriptionLabel: "说明",
      noDescription: "（没有填写说明）",
      editWorkspace: "编辑",
      openedWorkspaceVscode: "已用 VS Code 打开工作区的 AGENTS.md，保存后会自动读取，也可点「刷新」。",
      openedWorkspaceSystem: "已用系统默认程序打开工作区的 AGENTS.md，保存后会自动读取，也可点「刷新」。",
      workspaceReloaded: "已重新读取工作区的 AGENTS.md",
      saveAsGlobal: "存为全局预设",
      globalNameLabel: "预设名称",
      globalNamePlaceholder: "例如：代码审查",
      globalDescPlaceholder: "可选说明，只写进全局预设",
      saveGlobal: "保存为预设",
      savedAsGlobal: (name) => `已存为全局预设「${name}」`,
      globalNameExists: (name) => `同名全局预设「${name}」已存在，保存时会先确认是否覆盖。`,
      overwriteGlobalTitle: (name) => `覆盖全局预设「${name}」？`,
      overwriteGlobalBody: (name) =>
        `确认后会用工作区当前 AGENTS.md 覆盖全局预设「${name}」的正文，并按上面的输入更新说明（说明留空会清空原说明）。原有内容无法在界面内恢复。`,
      overwriteGlobalConfirm: "确认覆盖",
      overwrittenGlobal: (name) => `已覆盖全局预设「${name}」`,
      saveAsNeedsFile: "工作区还没有 AGENTS.md，先应用一个预设或点「编辑」写入内容，再存为全局预设。",
      sourcePreset: (name) => `内容来自全局预设「${name}」`,
      sourceCustom: (name) => `内容是会话内自定义（${name}），尚未存为全局预设`,
      sourceWorkspace: "内容是工作区自带原文，不是预设",
      sourceMissingFile: "工作区还没有 AGENTS.md；应用预设会新建这个文件，也可以点「编辑」写一份。",
      fileMissing: "文件不存在",
      sourceDeleted: "应用过的预设已删除，文件还停在应用时的内容",
      currentDeleted: "当前：预设已删除",
      currentDeletedNamed: (name) => `当前：${name}（预设已删除）`,
      nameRequiredForGlobal: "请给全局预设起个名字",
      entryPlacementLabel: "入口展示位置",
      entryPlacementHint: "选择 AGENTS.md 预设入口的展示位置（至少保留一处，防止无法打开面板）。",
      entryPlacementBoth: "两边显示",
      entryPlacementSidebar: "仅侧边栏",
      entryPlacementSettings: "仅设置",
      configUnavailable: "当前无法读取插件配置，请刷新后重试。",
      configReadOnly: "当前配置为只读，无法修改。",
      configSaveFailed: "保存失败，请重试。",
      configDiscard: "放弃更改",
    };

    const S = {
      page: { display: "flex", flexDirection: "column", gap: 12, padding: "4px 0 24px" },
      row: {
        display: "flex",
        alignItems: "center",
        gap: 8,
        flexWrap: "wrap",
        minWidth: 0,
        maxWidth: "100%",
      },
      card: {
        border: "1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.25))",
        borderRadius: "var(--dsw-radius-lg, 12px)",
        padding: "12px 14px",
        display: "flex",
        flexDirection: "column",
        gap: 6,
      },
      cardHead: { display: "flex", alignItems: "flex-start", gap: 12, justifyContent: "space-between" },
      cardHeadMain: { display: "flex", flexDirection: "column", gap: 3, minWidth: 0, flex: "1 1 280px" },
      cardHeadActions: {
        display: "flex",
        alignItems: "center",
        justifyContent: "flex-end",
        flexWrap: "wrap",
        gap: 8,
        flex: "0 0 auto",
      },
      name: { fontSize: 14, fontWeight: 600, color: "var(--dsw-alias-label-primary, inherit)" },
      meta: {
        fontSize: 11,
        color: "var(--dsw-alias-label-secondary, #666)",
        fontFamily: "ui-monospace, SFMono-Regular, Consolas, monospace",
        wordBreak: "break-all",
      },
      hint: {
        fontSize: 12,
        lineHeight: 1.6,
        color: "var(--dsw-alias-label-secondary, #666)",
        minWidth: 0,
        maxWidth: "100%",
        overflowWrap: "anywhere",
      },
      label: { fontSize: 12, fontWeight: 600, color: "var(--dsw-alias-label-primary, inherit)" },
      input: {
        width: "100%",
        boxSizing: "border-box",
        padding: "7px 9px",
        fontSize: 13,
        color: "var(--dsw-alias-label-primary, inherit)",
        background: "var(--dsw-alias-bg-l1, transparent)",
        border: "1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.3))",
        borderRadius: "var(--dsw-radius-md, 8px)",
        outline: "none",
      },
      textarea: {
        width: "100%",
        boxSizing: "border-box",
        minHeight: 160,
        maxHeight: "42vh",
        padding: "9px 10px",
        fontSize: 12.5,
        lineHeight: 1.6,
        fontFamily: "ui-monospace, SFMono-Regular, Consolas, monospace",
        color: "var(--dsw-alias-label-primary, inherit)",
        background: "var(--dsw-alias-bg-l1, transparent)",
        border: "1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.3))",
        borderRadius: "var(--dsw-radius-md, 8px)",
        resize: "vertical",
        outline: "none",
      },
      button: {
        padding: "5px 12px",
        fontSize: 12,
        cursor: "pointer",
        color: "var(--dsw-alias-label-primary, inherit)",
        background: "var(--dsw-alias-bg-l2, rgba(127,127,127,.1))",
        border: "1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.3))",
        borderRadius: "var(--dsw-radius-md, 8px)",
        whiteSpace: "nowrap",
      },
      linkButton: {
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "5px 12px",
        fontSize: 12,
        lineHeight: 1.4,
        cursor: "pointer",
        textDecoration: "none",
        color: "var(--dsw-alias-label-primary, inherit)",
        background: "var(--dsw-alias-bg-l1, transparent)",
        border: "1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.3))",
        borderRadius: "var(--dsw-radius-md, 8px)",
        whiteSpace: "nowrap",
      },
      primary: {
        padding: "5px 12px",
        fontSize: 12,
        cursor: "pointer",
        color: "#fff",
        background: "var(--dsw-alias-brand-primary, #4d6bfe)",
        border: "1px solid transparent",
        borderRadius: "var(--dsw-radius-md, 8px)",
        whiteSpace: "nowrap",
      },
      danger: {
        padding: "5px 12px",
        fontSize: 12,
        cursor: "pointer",
        color: "var(--dsw-alias-label-primary, inherit)",
        background: "var(--dsw-alias-fill-danger, rgba(220,38,38,.12))",
        border: "1px solid var(--dsw-alias-border-danger, rgba(220,38,38,.45))",
        borderRadius: "var(--dsw-radius-md, 8px)",
        whiteSpace: "nowrap",
      },
      overlay: {
        position: "fixed",
        inset: 0,
        zIndex: 80,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(0, 0, 0, 0.32)",
      },
      dialog: {
        width: "min(360px, calc(100vw - 48px))",
        boxSizing: "border-box",
        padding: "16px 18px",
        borderRadius: "var(--dsw-radius-lg, 12px)",
        background: "var(--dsw-alias-bg-primary, #fff)",
        border: "1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.25))",
        boxShadow: "0 18px 48px rgba(0, 0, 0, 0.24)",
        display: "flex",
        flexDirection: "column",
        gap: 10,
      },
      ghost: {
        padding: "3px 9px",
        fontSize: 11.5,
        cursor: "pointer",
        color: "var(--dsw-alias-label-secondary, #666)",
        background: "transparent",
        border: "1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.3))",
        borderRadius: "var(--dsw-radius-md, 8px)",
        whiteSpace: "nowrap",
      },
      disabled: { opacity: 0.55, cursor: "not-allowed" },
      error: { fontSize: 12, color: "var(--dsw-alias-label-danger, #d4380d)" },
      ok: { fontSize: 12, color: "var(--dsw-alias-label-success, #389e0d)" },
      select: {
        padding: "4px 8px",
        fontSize: 12,
        maxWidth: 220,
        color: "var(--dsw-alias-label-primary, inherit)",
        background: "var(--dsw-alias-bg-l1, transparent)",
        border: "1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.3))",
        borderRadius: "var(--dsw-radius-md, 8px)",
      },
      dock: {
        display: "flex",
        flexDirection: "column",
        gap: 6,
        padding: "8px 12px 10px",
        fontSize: 12,
        color: "var(--dsw-alias-label-secondary, #666)",
        // 跟随会话列（拖分割线变窄）一起伸缩：占满槽位宽度，
        // 内容在任何宽度下都通过 flexWrap 收行，不越过输入框。
        width: "100%",
        minWidth: 0,
        maxWidth: "100%",
        boxSizing: "border-box",
        // 整体容器：圆角边框 + 主题浅底，让插件在会话里有一块自己的面板。
        border: "1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.25))",
        borderRadius: "var(--dsw-radius-lg, 12px)",
        background: "var(--dsw-alias-bg-l1, rgba(127,127,127,.06))",
      },
      panel: {
        display: "flex",
        flexDirection: "column",
        gap: 6,
        padding: "8px 10px",
        border: "1px solid var(--dsw-alias-border-l3, rgba(127,127,127,.3))",
        borderRadius: "var(--dsw-radius-md, 8px)",
        background: "var(--dsw-alias-bg-l2, rgba(127,127,127,.04))",
        minWidth: 0,
        maxWidth: "100%",
        boxSizing: "border-box",
      },
      presetPreview: {
        marginTop: 4,
        minWidth: 0,
        maxWidth: "100%",
        maxHeight: "min(52vh, 560px)",
        overflow: "auto",
        boxSizing: "border-box",
        padding: "12px 14px",
        fontSize: 13,
        lineHeight: 1.65,
        color: "var(--dsw-alias-label-primary, inherit)",
        background: "var(--dsw-alias-bg-l1, rgba(127,127,127,.06))",
        border: "1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.25))",
        borderRadius: "var(--dsw-radius-md, 8px)",
      },
      currentName: { fontSize: 13, fontWeight: 600, color: "var(--dsw-alias-label-primary, inherit)" },
      placementRow: {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 16,
        flexWrap: "wrap",
        padding: "4px 0",
        width: "100%",
        boxSizing: "border-box",
      },
      placementText: { display: "flex", flexDirection: "column", gap: 4, flex: "1 1 260px", minWidth: 0 },
      placementTitle: { fontSize: 13, fontWeight: 600, color: "var(--dsw-alias-label-primary, inherit)" },
      placementControl: { flex: "0 1 auto", minWidth: 0, maxWidth: "100%" },
      mainPanel: {
        boxSizing: "border-box",
        width: "100%",
        height: "100%",
        minHeight: 0,
        overflowY: "auto",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: "28px clamp(24px, 4vw, 48px) 48px",
      },
      mainPanelInner: { width: "100%", maxWidth: 960, flex: "0 0 auto" },
    };

    function normalizePlacement(value) {
      if (value === "dock") return "sidebar";
      return ENTRY_PLACEMENTS.includes(value) ? value : "both";
    }

    // DSH 0.4.0 起，资源地址里的工作区文件不再由客户端按会话补全；
    // 这里按宿主 @deepseek-ai/dsh-util-workspace-path 的规则，把工作区的
    // 真实绝对路径写进会话作用域地址。冒号保持字面量，其余按路径段编码。
    function encodeResourceSegment(segment) {
      return encodeURIComponent(segment).replace(/%3A/gi, ":");
    }

    function workspaceFileAddress(sessionId, workspacePath) {
      if (typeof sessionId !== "string" || sessionId.length === 0) return null;
      if (typeof workspacePath !== "string") return null;
      const isAbsolute =
        workspacePath.startsWith("/") ||
        workspacePath.startsWith("\\\\") ||
        /^[A-Za-z]:[\\/]/.test(workspacePath);
      if (!isAbsolute) return null;
      const base = workspacePath.replace(/\\/g, "/").replace(/\/+$/, "");
      const path = `${base}/AGENTS.md`;
      return `dsh-resource://file/session/${encodeResourceSegment(sessionId)}/${path.split("/").map(encodeResourceSegment).join("/")}`;
    }

    const PLACEMENT_LABELS = {
      both: T.entryPlacementBoth,
      sidebar: T.entryPlacementSidebar,
      settings: T.entryPlacementSettings,
    };
    const PLACEMENT_OPTIONS = ENTRY_PLACEMENTS.map((value) => ({ value, label: PLACEMENT_LABELS[value] }));

    /** 左侧主导航入口；沿用宿主的 currentColor，跟随选中/悬停态。 */
    function PresetNavIcon(props) {
      const size = Number(props?.size) > 0 ? props.size : 16;
      return h(
        "svg",
        {
          width: size,
          height: size,
          viewBox: "0 0 16 16",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.25,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": "true",
          style: { display: "block", flex: "0 0 auto" },
        },
        h("path", { d: "M3.5 1.75h5.25l3.75 3.75v8.75h-9z" }),
        h("path", { d: "M8.75 1.75V5.5h3.75M5.75 8.25h4.5M5.75 10.75h4.5" }),
      );
    }

    function GitHubMark() {
      return h(
        "svg",
        { width: 16, height: 16, viewBox: "0 0 24 24", fill: "currentColor", "aria-hidden": "true", style: { display: "block", flex: "0 0 auto" } },
        h("path", {
          d: "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12",
        }),
      );
    }

    function FeedbackMark() {
      return h(
        "svg",
        {
          width: 16,
          height: 16,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.8,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": "true",
          style: { display: "block", flex: "0 0 auto" },
        },
        h("path", { d: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" }),
        h("path", { d: "M7 8h10M7 12h6" }),
      );
    }

    /** 侧栏的独立主面板：复用设置页的完整预设管理界面。 */
    function PresetMainPage() {
      return h(
        "div",
        { style: S.mainPanel },
        h("div", { style: S.mainPanelInner }, h(SettingsSection, {})),
      );
    }

    // 与 DSH 内置 Markdown 预览一致的界面文案；原生渲染器要求 labels 引用稳定。
    const MARKDOWN_LABELS = {
      code: {
        copyLabel: "复制",
        copiedLabel: "复制成功",
        toolbarLabels: { codeLabel: "代码块", wrapLabel: "自动换行", unwrapLabel: "取消自动换行" },
      },
      footnotes: "脚注",
    };

    async function api(name, body) {
      const response = await fetch(`${API}/${name}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body ?? {}),
      });
      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
      if (!payload || typeof payload !== "object") {
        throw new Error(`接口异常（HTTP ${response.status}）`);
      }
      if (!payload.ok) {
        const error = new Error(payload.error?.message || `请求失败（HTTP ${response.status}）`);
        error.code = payload.error?.code;
        error.status = response.status;
        throw error;
      }
      return payload.value;
    }

    // 与 store.js 的去重规则一致：忽略首尾空白与大小写。
    function findPresetByName(presets, name) {
      const key = String(name ?? "").trim().toLocaleLowerCase();
      if (!key) return undefined;
      return (presets ?? []).find(
        (preset) => String(preset?.name ?? "").trim().toLocaleLowerCase() === key,
      );
    }

    function formatBytes(bytes) {
      const value = Number(bytes) || 0;
      return value < 1024 ? `${value} B` : `${(value / 1024).toFixed(1)} KB`;
    }

    function formatTime(value) {
      if (!value) return "";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      return date.toLocaleString();
    }

    function useTask() {
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState("");
      const [notice, setNotice] = useState("");
      const running = useRef(0);
      const run = useCallback(async (task, successMessage) => {
        // 同一组件里并发点两次（刷新 + 自动刷新）时，只让最后一次的结果落地。
        const ticket = (running.current += 1);
        setBusy(true);
        setError("");
        setNotice("");
        try {
          const value = await task();
          if (ticket === running.current && successMessage) {
            setNotice(typeof successMessage === "function" ? successMessage(value) : successMessage);
          }
          return value;
        } catch (cause) {
          if (ticket === running.current) setError(cause?.message || String(cause));
          return undefined;
        } finally {
          if (ticket === running.current) setBusy(false);
        }
      }, []);
      const clear = useCallback(() => {
        // 作废仍在途的任务，收起后旧响应不能再把提示文字弹回来。
        running.current += 1;
        setBusy(false);
        setError("");
        setNotice("");
      }, []);
      return { busy, error, notice, run, setError, setNotice, clear };
    }

    // 设置页与会话面板共用：停留在界面上时每 5s 静默重读，从外部编辑器切回来时
    // 由 focus / visibilitychange 立即触发。后端 state 会同时对齐预设索引，
    // 所以两边不需要手动刷新也会看到同一份数据；失败保持静默，下一轮或「刷新」再试。
    function useAutoRefresh(refresh, enabled = true, onResume) {
      useEffect(() => {
        if (!enabled) return undefined;
        let last = 0;
        const run = () => {
          if (document.visibilityState !== "visible") return;
          const now = Date.now();
          if (now - last < 1500) return;
          last = now;
          Promise.resolve()
            .then(() => refresh())
            .catch(() => {});
        };
        // 从外部编辑器切回来不只是补一次静默轮询：由 onResume 接管，
        // 立即重读并把已重新读取的结果显示出来；消费掉这次唤醒后不再重复请求。
        const wake = () => {
          if (document.visibilityState !== "visible") return;
          if (typeof onResume === "function" && onResume() === true) {
            last = Date.now();
            return;
          }
          run();
        };
        const onVisibility = () => wake();
        window.addEventListener("focus", wake);
        document.addEventListener("visibilitychange", onVisibility);
        const timer = window.setInterval(run, 5000);
        return () => {
          window.removeEventListener("focus", wake);
          document.removeEventListener("visibilitychange", onVisibility);
          window.clearInterval(timer);
        };
      }, [refresh, enabled, onResume]);
    }

    function Notice(props) {
      if (props.error) return h("div", { style: S.error }, props.error);
      if (props.notice) return h("div", { style: S.ok }, props.notice);
      return null;
    }

    // 设置页自动轮询只比较预设清单里的轻量元数据；正文只在已展开预览且这份元数据变化时重读。
    function previewSignatureOf(preset) {
      return JSON.stringify([
        preset?.id,
        preset?.name,
        preset?.sha1,
        preset?.bytes,
        preset?.updatedAt,
        preset?.missing,
      ]);
    }

    // ------------------------------------------------------------------ 设置页

    function SettingsSection(_props) {
      const [state, setState] = useState(null);
      const [draft, setDraft] = useState(null);
      const [pendingDelete, setPendingDelete] = useState(null);
      const [preview, setPreview] = useState(null);
      const previewId = useRef(null);
      const previewSignature = useRef(null);
      const previewTicket = useRef(0);
      const task = useTask();

      const loadPreview = useCallback(async (id) => {
        const ticket = (previewTicket.current += 1);
        try {
          const value = await api("preset/read", { id });
          if (ticket !== previewTicket.current) return;
          setPreview((current) => current && current.id === id
            ? { id, name: value.preset?.name ?? current.name, content: String(value.content ?? ""), loading: false, error: "" }
            : current);
        } catch (cause) {
          if (ticket !== previewTicket.current) return;
          setPreview((current) => current && current.id === id
            ? { ...current, loading: false, error: cause?.message || String(cause) }
            : current);
        }
      }, []);

      const reload = useCallback(async (forcePreview = false) => {
        const value = await api("state", {});
        setState(value);
        const openId = previewId.current;
        if (!openId) return;
        const summary = (value.presets ?? []).find((preset) => preset.id === openId);
        if (!summary) {
          previewId.current = null;
          previewSignature.current = null;
          previewTicket.current += 1;
          setPreview(null);
          return;
        }
        const signature = previewSignatureOf(summary);
        if (!forcePreview && signature === previewSignature.current) return;
        previewSignature.current = signature;
        await loadPreview(openId);
      }, [loadPreview]);

      useEffect(() => {
        // state 会先在服务端对齐磁盘正文；打开设置页直接读取即可。
        task.run(reload);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      useEffect(() => () => {
        // 卸载后晚到的预览响应不再落地，也不覆盖后续请求。
        previewId.current = null;
        previewSignature.current = null;
        previewTicket.current += 1;
      }, []);

      // 「刷新」保留为强制重试入口；平时由 useAutoRefresh 自动读取并对齐索引。
      useAutoRefresh(reload);
      const refresh = () => {
        task.run(() => reload(true), T.synced);
      };

      const openExternal = (preset) => {
        setPendingDelete(null);
        task.run(async () => {
          const value = await api("preset/open", { id: preset.id });
          task.setNotice(value.openedWith === "vscode" ? T.openedWithVscode : T.openedWithSystem);
        });
      };

      const closePreview = () => {
        previewId.current = null;
        previewSignature.current = null;
        previewTicket.current += 1;
        setPreview(null);
      };

      const togglePreview = (preset) => {
        if (previewId.current === preset.id) {
          closePreview();
          return;
        }
        previewId.current = preset.id;
        previewSignature.current = previewSignatureOf(preset);
        setPreview({ id: preset.id, name: preset.name, content: "", loading: true, error: "" });
        void loadPreview(preset.id);
      };

      const presets = state?.presets ?? [];
      const limits = state?.limits ?? { maxBytes: 65536 };

      const startCreate = () => {
        setPendingDelete(null);
        setDraft({ mode: "create", id: "", name: "", description: "" });
      };

      // 只改元数据；正文一律交给编辑器。
      const startMeta = (preset) => {
        setPendingDelete(null);
        setDraft({ mode: "meta", id: preset.id, name: preset.name, description: preset.description || "" });
      };

      const save = () => {
        if (!draft) return;
        if (!draft.name.trim()) {
          task.setError(T.nameRequired);
          return;
        }
        task.run(async () => {
          if (draft.mode === "create") {
            const value = await api("preset/create", {
              name: draft.name,
              description: draft.description,
              content: "",
            });
            setDraft(null);
            await reload();
            notifyPresetsChanged();
            const opened = await api("preset/open", { id: value.preset.id });
            task.setNotice(opened.openedWith === "vscode" ? T.createdAndOpened : T.createdAndOpenedSystem);
          } else {
            await api("preset/update", { id: draft.id, name: draft.name, description: draft.description });
            setDraft(null);
            await reload();
            notifyPresetsChanged();
            task.setNotice(T.saved);
          }
        });
      };

      // 删除前先弹确认框：点「删除」只打开对话框，真正删除要再点「确认删除」。
      const remove = (preset) => setPendingDelete({ id: preset.id, name: preset.name });

      const confirmRemove = () => {
        if (!pendingDelete) return;
        const id = pendingDelete.id;
        if (previewId.current === id) closePreview();
        setPendingDelete(null);
        task.run(async () => {
          await api("preset/delete", { id });
          await reload();
          notifyPresetsChanged();
          task.setNotice("预设已删除");
        });
      };

      const header = h(
        "div",
        { style: S.cardHead },
        h("div", { style: S.cardHeadMain },
          h("div", { style: S.name }, T.title),
          state?.root ? h("div", { style: S.meta }, `${T.dataDir}：${state.root}`) : null,
          state?.root ? h("div", { style: S.hint }, T.dataDirHint) : null,
        ),
        h("div", { style: S.cardHeadActions },
          h("a", {
            href: REPOSITORY_URL,
            target: "_blank",
            rel: "noopener noreferrer",
            style: S.linkButton,
            title: T.repositoryTitle,
            "data-plugin-link": "repository",
          }, h(GitHubMark), h("span", null, T.repositoryLabel)),
          h("a", {
            href: FEEDBACK_URL,
            target: "_blank",
            rel: "noopener noreferrer",
            style: S.linkButton,
            title: T.feedbackTitle,
            "data-plugin-link": "feedback",
          }, h(FeedbackMark), h("span", null, T.feedbackLabel)),
          h("button", { type: "button", style: task.busy ? { ...S.button, ...S.disabled } : S.button, disabled: task.busy, onClick: refresh }, T.refresh),
          h("button", { type: "button", style: S.primary, onClick: startCreate }, T.create),
        ),
      );

      if (!state) {
        return h(
          "div",
          { style: S.page },
          header,
          h(Notice, { error: task.error }),
          task.error
            ? h(
                "div",
                { style: S.row },
                h("span", { style: S.hint }, "读取失败，可重试。"),
                h("button", { type: "button", style: S.button, onClick: refresh }, T.refresh),
              )
            : h("div", { style: S.hint }, "读取中…"),
        );
      }

      return h(
        "div",
        { style: S.page },
        header,
        h("div", { style: S.hint }, T.intro),
        h(Notice, { error: task.error, notice: task.notice }),

        draft && draft.mode === "create"
          ? h(
              "div",
              { style: S.card },
              h(
                "div",
                { style: S.row },
                h("span", { style: S.label }, T.create),
              ),
              h("input", {
                style: S.input,
                placeholder: T.namePlaceholder,
                value: draft.name,
                maxLength: limits.maxName ?? 80,
                onChange: (event) => setDraft({ ...draft, name: event.target.value }),
              }),
              h("input", {
                style: S.input,
                placeholder: T.descriptionPlaceholder,
                value: draft.description,
                maxLength: limits.maxDescription ?? 500,
                onChange: (event) => setDraft({ ...draft, description: event.target.value }),
              }),
              h("div", { style: S.hint }, draft.mode === "create" ? T.createHint : T.metaHint),
              h(
                "div",
                { style: S.row },
                h(
                  "button",
                  {
                    type: "button",
                    style: task.busy ? { ...S.primary, ...S.disabled } : S.primary,
                    disabled: task.busy,
                    onClick: save,
                  },
                  task.busy ? T.saving : draft.mode === "create" ? T.createAndOpen : T.save,
                ),
                h("button", { type: "button", style: S.button, onClick: () => setDraft(null) }, T.cancel),
              ),
            )
          : null,

        presets.length === 0 && !draft
          ? h("div", { style: S.card }, h("div", { style: S.hint }, T.empty))
          : null,

        ...presets.map((preset) => {
          const editing = draft?.mode === "meta" && draft.id === preset.id;
          const previewing = preview?.id === preset.id;
          return h(
            "div",
            {
              key: preset.id,
              style: S.card,
            },
            editing
              ? h(
                  "div",
                  { style: { display: "flex", flexDirection: "column", gap: 8 } },
                  h("input", {
                    style: S.input,
                    placeholder: T.namePlaceholder,
                    value: draft.name,
                    maxLength: limits.maxName ?? 80,
                    autoFocus: true,
                    onChange: (event) => setDraft({ ...draft, name: event.target.value }),
                  }),
                  h("input", {
                    style: S.input,
                    placeholder: T.descriptionPlaceholder,
                    value: draft.description,
                    maxLength: limits.maxDescription ?? 500,
                    onChange: (event) => setDraft({ ...draft, description: event.target.value }),
                  }),
                  h("div", { style: S.hint }, T.metaHint),
                  h(
                    "div",
                    { style: S.row },
                    h(
                      "button",
                      {
                        type: "button",
                        style: task.busy ? { ...S.primary, ...S.disabled } : S.primary,
                        disabled: task.busy,
                        onClick: save,
                      },
                      task.busy ? T.saving : T.save,
                    ),
                    h("button", { type: "button", style: S.button, onClick: () => setDraft(null) }, T.cancel),
                  ),
                )
              : h(
                  "div",
                  { style: S.cardHead },
                  h(
                    "div",
                    { style: S.cardHeadMain },
                    h("div", { style: S.name }, preset.name),
                    preset.description ? h("div", { style: S.hint }, preset.description) : null,
                    h("div", { style: S.meta }, `${formatBytes(preset.bytes)} · ${formatTime(preset.updatedAt)} · ${preset.id}`),
                  ),
                  h(
                    "div",
                    { style: S.cardHeadActions },
                    h(
                      "button",
                      {
                        type: "button",
                        style: S.button,
                        title: T.presetPreviewTitle(preset.name),
                        "aria-expanded": previewing,
                        "aria-controls": `agents-md-preset-preview-${preset.id}`,
                        onClick: () => togglePreview(preset),
                      },
                      previewing ? T.presetPreviewClose : T.presetPreview,
                    ),
                    h(
                      "button",
                      {
                        type: "button",
                        style: task.busy ? { ...S.button, ...S.disabled } : S.button,
                        disabled: task.busy,
                        title: "用本机编辑器打开这个预设的正文（优先 VS Code）",
                        onClick: () => openExternal(preset),
                      },
                      T.openExternal,
                    ),
                    h("button", { type: "button", style: S.button, onClick: () => startMeta(preset) }, T.rename),
                    h(
                      "button",
                      { type: "button", style: S.danger, onClick: () => remove(preset) },
                      T.remove,
                    ),
                  ),
                ),
            previewing
              ? h(
                  "div",
                  {
                    id: `agents-md-preset-preview-${preset.id}`,
                    role: "region",
                    "aria-label": T.presetPreviewTitle(preset.name),
                    "data-preset-markdown-preview": preset.id,
                    style: S.presetPreview,
                  },
                  preview.loading
                    ? h("div", { style: S.hint }, T.presetPreviewLoading)
                    : preview.error
                      ? h("div", { style: S.error }, T.presetPreviewError(preview.error))
                      : String(preview.content ?? "").trim() === ""
                        ? h("div", { style: S.hint }, T.presetPreviewEmpty)
                        : h(MarkdownText, { text: preview.content, labels: MARKDOWN_LABELS }),
                )
              : null,
            preset.missing ? h("div", { style: S.error }, T.missingFile) : null,
          );
        }),

        pendingDelete
          ? h(
              "div",
              {
                style: S.overlay,
                onMouseDown: (event) => {
                  if (event.target === event.currentTarget) setPendingDelete(null);
                },
              },
              h(
                "div",
                { style: S.dialog, role: "dialog", "aria-modal": "true", "aria-label": T.deleteTitle },
                h("div", { style: S.name }, T.deleteTitle),
                h("div", { style: S.hint }, T.deleteHint(pendingDelete.name)),
                h(
                  "div",
                  { style: { ...S.row, justifyContent: "flex-end" } },
                  h("button", { type: "button", style: S.button, onClick: () => setPendingDelete(null) }, T.cancel),
                  h(
                    "button",
                    {
                      type: "button",
                      style: task.busy ? { ...S.danger, ...S.disabled } : S.danger,
                      disabled: task.busy,
                      onClick: confirmRemove,
                    },
                    T.confirmDelete,
                  ),
                ),
              ),
            )
          : null,
      );
    }

    // ------------------------------------------------------------------ 会话预设条

    function SessionPresetBar(props) {
      const sessionId = props?.sessionId;
      const ctx = props?.ctx;
      const [state, setState] = useState(null);
      const [selected, setSelected] = useState("");
      const [panel, setPanel] = useState(null);
      const [globalName, setGlobalName] = useState("");
      const [globalDesc, setGlobalDesc] = useState("");
      const [confirmApply, setConfirmApply] = useState(null);
      const [confirmGlobal, setConfirmGlobal] = useState(null);
      const task = useTask();
      const waitingForEditor = useRef(false);
      // 切会话或连续刷新时，晚到的旧响应不能覆盖新会话的状态。
      const generation = useRef(0);

      // 桌面端输入框卡片在会话列内居中，而 dock 的槽位带可能比卡片宽
      // （web 上两者同宽）。把 dock 对齐到卡片矩形，随窗口/分割线变化重算；
      // 找不到卡片时退回跟随槽位带本身的宽度。
      const dockRef = useRef(null);
      const [align, setAlign] = useState(null);
      useEffect(() => {
        const el = dockRef.current;
        if (!el) return undefined;
        const findCard = () => {
          const input = document.querySelector("[data-placeholder]");
          let node = input ? input.parentElement : null;
          for (let i = 0; node && i < 8; i += 1, node = node.parentElement) {
            const radius = Number.parseFloat(getComputedStyle(node).borderRadius);
            if (radius >= 12 && node.getBoundingClientRect().width > 200) return node;
          }
          return null;
        };
        const measure = () => {
          // 槽位的直接包裹层可能是 display:contents（矩形为 0），
          // 沿父链找到真正提供宽度的容器再算偏移。
          let band = el.parentElement;
          while (band && getComputedStyle(band).display === "contents") band = band.parentElement;
          if (!band) {
            setAlign(null);
            return;
          }
          const card = findCard();
          if (!card) {
            setAlign(null);
            return;
          }
          const cardRect = card.getBoundingClientRect();
          const bandRect = band.getBoundingClientRect();
          const left = Math.round((cardRect.x - bandRect.x) * 10) / 10;
          const width = Math.round(cardRect.width * 10) / 10;
          setAlign((previous) => {
            if (previous && Math.abs(previous.left - left) < 2 && Math.abs(previous.width - width) < 2) {
              return previous;
            }
            return { left, width };
          });
        };
        measure();
        window.addEventListener("resize", measure);
        // 逐帧对齐（rAF）：侧栏开合/分割线拖动这类重排没有可靠的观察信号
        // （body 宽度不变、卡片在动画中途被量到），定时兜底又会有肉眼可见的
        // 「弹回」。改为每帧重测一次 —— 一次只有 querySelector + 两次
        // getBoundingClientRect，通常命中缓存，成本可忽略；内联 align 跟着
        // 布局逐帧更新，动画过程中同步移动，没有任何可感知的错位窗口。
        // 页面不可见时暂停 rAF，卸载时取消。
        let raf = 0;
        const tick = () => {
          measure();
          raf = window.requestAnimationFrame(tick);
        };
        raf = window.requestAnimationFrame(tick);
        let observer = null;
        if (typeof ResizeObserver === "function") {
          observer = new ResizeObserver(measure);
          observer.observe(document.documentElement);
          observer.observe(document.body);
          const card = findCard();
          if (card) observer.observe(card);
        }
        return () => {
          window.removeEventListener("resize", measure);
          window.cancelAnimationFrame(raf);
          if (observer) observer.disconnect();
        };
      }, []);

      const loadState = useCallback(async () => {
        const ticket = generation.current;
        const value = await api("state", { sessionId });
        if (ticket !== generation.current) return undefined;
        setState(value);
        setSelected((previous) => {
          if (previous && value.presets.some((item) => item.id === previous)) return previous;
          if (value.current?.presetId && value.presets.some((item) => item.id === value.current.presetId)) {
            return value.current.presetId;
          }
          return value.presets[0]?.id ?? "";
        });
        return value;
      }, [sessionId]);

      const reload = useCallback(async () => loadState(), [loadState]);
      const resumeFromEditor = useCallback(() => {
        if (!waitingForEditor.current) return false;
        waitingForEditor.current = false;
        task.run(reload, T.workspaceReloaded);
        return true;
      }, [reload, task.run]);

      // 不再等「预览/编辑面板」打开：预设正文在外部编辑器保存后，关闭面板时
      // 会话条也要自动对齐；代际守卫防旧会话响应回写。自动刷新不经过 useTask，
      // 不点亮 busy、失败不弹错，手动「刷新」仍走 task.run 显示错误。
      useAutoRefresh(loadState, Boolean(sessionId), resumeFromEditor);

      // 右侧栏的展开/收起没有对外暴露订阅事件；只有「打开内置预览」提示还在时
      // 轻量轮询公开的 isExpanded()，确认侧栏收起了就把这条过期提示清掉。
      useEffect(() => {
        if (task.notice !== T.previewOpened) return undefined;
        const right = typeof ctx?.get === "function" ? ctx.get("sidebarRight") : undefined;
        const navigator = right ?? ctx?.sidebarRight;
        if (!navigator || typeof navigator.isExpanded !== "function") return undefined;
        const timer = window.setInterval(() => {
          let expanded = true;
          try {
            expanded = navigator.isExpanded();
          } catch {
            return;
          }
          if (expanded === false) task.setNotice("");
        }, 200);
        return () => window.clearInterval(timer);
      }, [ctx, task.notice]);

      useEffect(() => {
        generation.current += 1;
        setState(null);
        setPanel(null);
        setConfirmApply(null);
        setConfirmGlobal(null);
        // 切会话时不能沿用上一个会话的下拉选择，否则会出现「状态是 A 会话、
        // 下拉停在 B 会话选过的预设」。清空后由 loadState 按新会话的
        // current.presetId（没有就取第一个预设）重新定。
        setSelected("");
        waitingForEditor.current = false;
        task.setError("");
        task.setNotice("");
        task.run(reload);
        // 设置页里增删改预设后，这里立刻重新读取，不用手动点刷新。
        return onPresetsChanged(() => {
          task.run(reload);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [sessionId]);

      if (!sessionId) return null;

      const presets = state?.presets ?? [];
      const current = state?.current ?? null;
      const limits = state?.limits ?? { maxBytes: 65536 };
      const currentName = current?.source === "preset" || current?.source === "custom" ? current.name : null;

      const applySelected = () => {
        if (!selected) return;
        task.run(async () => {
          // 覆盖判定基于点击瞬间的文件状态：先强制重读一次，再决定弹不弹
          // 确认框。只有当前文件已被改过（工作区自带 / 会话内修改 / 预设
          // 已删除）才弹覆盖确认；预设之间直接切换，不管正文是否相同。
          const fresh = await loadState();
          const freshCurrent = fresh?.current ?? null;
          if (freshCurrent && freshCurrent.exists && freshCurrent.source !== "preset") {
            setConfirmApply(selected);
            return;
          }
          const value = await api("apply", { presetId: selected, sessionId });
          setState((previous) => ({ ...(previous ?? {}), ...value }));
          const samePreset =
            value.unchanged &&
            freshCurrent?.source === "preset" &&
            freshCurrent.presetId === value.preset.id;
          task.setNotice(samePreset ? T.unchanged : T.switched(value.preset.name));
        });
      };
      const confirmOverwrite = () => {
        const presetId = confirmApply;
        if (!presetId) return;
        setConfirmApply(null);
        task.run(async () => {
          const value = await api("apply", { presetId, sessionId });
          setState((previous) => ({ ...(previous ?? {}), ...value }));
          task.setNotice(T.switched(value.preset.name));
        });
      };

      const statusText = !current
        ? ""
        : !current.exists
          ? T.currentMissing
          : current.source === "preset" || current.source === "custom"
            ? `当前：${current.name}`
            : current.source === "deleted"
              ? current.name
                ? T.currentDeletedNamed(current.name)
                : T.currentDeleted
              : T.currentCustom;

      const togglePanel = () => {
        if (panel) {
          setPanel(null);
          waitingForEditor.current = false;
          task.clear();
          return;
        }
        // 打开面板的瞬间重读一次，别把闭面板期间的旧状态直接摆出来。
        setPanel("preview");
        loadState().catch(() => {});
      };

      // 会话里既不内嵌全文也不内嵌文本框：正文用右侧栏的内置 markdown 预览打开，
      // 修改一律用本机编辑器打开工作区的 AGENTS.md。
      const openPreview = () => {
        if (!current?.exists) {
          task.setError(T.previewMissing);
          return;
        }
        const right = typeof ctx?.get === "function" ? ctx.get("sidebarRight") : undefined;
        const navigator = right ?? ctx?.sidebarRight;
        if (!navigator || typeof navigator.openResource !== "function") {
          task.setError(T.previewUnavailable);
          return;
        }
        try {
          const address = workspaceFileAddress(sessionId, state?.workspace?.path);
          if (!address) {
            task.setError(T.previewNeedsWorkspace);
            return;
          }
          navigator.openResource(address);
          task.setNotice(T.previewOpened);
        } catch (error) {
          task.setError(error?.message ?? String(error));
        }
      };

      const editInEditor = () =>
        task.run(
          async () => await api("workspace/open", { sessionId }),
          (value) => {
            waitingForEditor.current = true;
            return value.openedWith === "vscode" ? T.openedWorkspaceVscode : T.openedWorkspaceSystem;
          },
        );

      const refreshAll = () => task.run(reload);

      const startSaveAs = () => {
        if (!current?.exists) {
          task.setError(T.saveAsNeedsFile);
          return;
        }
        const name = currentName ? String(currentName).replace(/（会话内修改）$/, "") : "";
        // 同名覆盖是常见路径：先带入原说明，避免用户只改正文却意外清空说明。
        const existing = findPresetByName(state?.presets, name);
        setGlobalName(name);
        setGlobalDesc(existing?.description ?? "");
        setConfirmGlobal(null);
        setPanel("saveAs");
      };

      const askOverwriteGlobal = (preset) => {
        // 锁定用户确认时的目标 id；确认后不再按名称重查，避免同名竞态覆盖到别的预设。
        setConfirmGlobal({ id: preset.id, name: preset.name });
      };

      const finishSaveGlobal = async (value, overwritten) => {
        // 下拉里立刻切到这个预设，避免状态行已经变了、下拉还停在旧值。
        setSelected(value.preset.id);
        await reload();
        setPanel("preview");
        notifyPresetsChanged();
        task.setNotice(overwritten ? T.overwrittenGlobal(value.preset.name) : T.savedAsGlobal(value.preset.name));
      };

      const saveAsGlobal = () => {
        if (!globalName.trim()) {
          task.setError(T.nameRequiredForGlobal);
          return;
        }
        task.run(async () => {
          // 先向服务端取最新清单，不能拿几秒前的缓存决定是否覆盖。
          const latest = await loadState();
          const existing = findPresetByName(latest?.presets, globalName);
          if (existing) {
            askOverwriteGlobal(existing);
            return;
          }
          const workspace = await api("workspace/read", { sessionId });
          let value;
          try {
            value = await api("preset/create", {
              name: globalName,
              description: globalDesc,
              content: workspace.content ?? "",
            });
          } catch (error) {
            // 预检与创建之间可能刚好被另一个窗口抢先创建：只接住同名冲突，
            // 重读清单后同样交给用户确认，不能直接覆盖 409 对应的预设。
            if (error?.code !== "name-taken") throw error;
            const raced = await loadState();
            const clash = findPresetByName(raced?.presets, globalName);
            if (!clash) throw error;
            askOverwriteGlobal(clash);
            return;
          }
          await finishSaveGlobal(value, false);
        });
      };

      const confirmOverwriteGlobal = () => {
        const target = confirmGlobal;
        if (!target) return;
        setConfirmGlobal(null);
        task.run(async () => {
          const workspace = await api("workspace/read", { sessionId });
          const value = await api("preset/update", {
            id: target.id,
            description: globalDesc,
            content: workspace.content ?? "",
          });
          await finishSaveGlobal(value, true);
        });
      };

      const existingGlobal =
        panel === "saveAs" ? findPresetByName(presets, globalName) : undefined;
      return h(
        "div",
        {
          ref: dockRef,
          style: {
            ...S.dock,
            // 卡片对齐：铺满槽位带的字段在找到卡片后换成卡片的宽度/左边距。
            ...(align ? { width: align.width, marginLeft: align.left } : null),
          },
        },
        h(
          "div",
          { style: { ...S.row, justifyContent: "space-between" } },
          // 左簇：标签 + 下拉 + 应用（含）；右簇：当前状态 + 刷新。
          // space-between 让两簇分别贴两侧，面板拉伸时中缝自由变化；
          // 窄到放不下时 flexWrap 换行，一行一簇。
          h(
            "div",
            { style: { ...S.row, minWidth: 0, maxWidth: "100%" } },
            h("span", { style: { fontWeight: 600, whiteSpace: "nowrap" } }, T.dockLabel),
            state === null
              ? h("span", { style: S.hint }, task.error ? "读取失败" : "读取中…")
              : presets.length === 0
                ? h("span", { style: S.hint }, T.noPreset)
                : h(
                    "select",
                    {
                      style: S.select,
                      value: selected,
                      title: "选择要应用到此工作区的预设",
                      onChange: (event) => setSelected(event.target.value),
                    },
                    ...presets.map((preset) => h("option", { key: preset.id, value: preset.id }, preset.name)),
                  ),
            presets.length > 0
              ? h(
                  "button",
                  {
                    type: "button",
                    style: task.busy || !selected ? { ...S.primary, ...S.disabled } : S.primary,
                    disabled: task.busy || !selected,
                    onClick: applySelected,
                  },
                  task.busy ? T.applying : T.apply,
                )
              : null,
          ),
          h(
            "div",
            { style: { ...S.row, minWidth: 0, maxWidth: "100%" } },
            state && statusText
              ? h(
                  "button",
                  {
                    type: "button",
                    style: panel
                      ? { ...S.ghost, borderColor: "var(--dsw-alias-border-l3, rgba(127,127,127,.5))" }
                      : S.ghost,
                    title: T.previewTitle,
                    onClick: togglePanel,
                  },
                  `${statusText} · ${panel ? T.previewClose : T.previewButton}`,
                )
              : null,
            h(
              "button",
              {
                type: "button",
                style: task.busy ? { ...S.ghost, ...S.disabled } : S.ghost,
                disabled: task.busy,
                onClick: refreshAll,
              },
              T.refresh,
            ),
          ),
        ),
        panel && state
          ? h(
              "div",
              { style: S.panel },
              h(
                "div",
                { style: S.row },
                h("span", { style: S.label }, panel === "saveAs" ? T.saveAsGlobal : T.previewTitle),
                h(
                  "span",
                  { style: S.meta },
                  current?.exists ? `${T.bytes} ${current.bytes} / ${limits.maxBytes}` : T.fileMissing,
                ),
              ),
              current && current.exists
                ? h(
                    "div",
                    { style: S.row, gap: 6 },
                    h(
                      "span",
                      { style: S.currentName },
                      current.source === "deleted" && !current.name ? T.currentDeleted : current.name || T.currentCustom,
                    ),
                    h(
                      "span",
                      { style: S.hint },
                      current.description ? current.description : T.noDescription,
                    ),
                  )
                : h("div", { style: S.hint }, T.currentMissing),
              h(
                "div",
                { style: S.hint },
                !current?.exists
                  ? T.sourceMissingFile
                  : current.source === "preset"
                    ? T.sourcePreset(current.name)
                    : current.source === "custom"
                      ? T.sourceCustom(String(current.name ?? "").replace(/（会话内修改）$/, "") || "会话内自定义")
                      : current.source === "deleted"
                        ? T.sourceDeleted
                        : T.sourceWorkspace,
              ),
              panel === "preview" ? h("div", { style: S.hint }, T.previewOpenHint) : null,
              panel === "preview"
                ? h(
                    "div",
                    { style: S.row },
                    h(
                      "button",
                      {
                        type: "button",
                        style: current?.exists ? S.button : { ...S.button, ...S.disabled },
                        disabled: !current?.exists,
                        onClick: openPreview,
                      },
                      T.previewOpen,
                    ),
                    h("button", { type: "button", style: S.button, onClick: editInEditor }, T.editWorkspace),
                    h(
                      "button",
                      {
                        type: "button",
                        style: current?.exists ? S.button : { ...S.button, ...S.disabled },
                        disabled: !current?.exists,
                        title: current?.exists ? T.saveAsGlobal : T.saveAsNeedsFile,
                        onClick: startSaveAs,
                      },
                      T.saveAsGlobal,
                    ),
                  )
                : null,
              panel === "saveAs"
                ? h("input", {
                    style: S.input,
                    placeholder: T.globalNamePlaceholder,
                    value: globalName,
                    maxLength: limits.maxName ?? 80,
                    onChange: (event) => setGlobalName(event.target.value),
                  })
                : null,
              panel === "saveAs"
                ? h("input", {
                    style: S.input,
                    placeholder: T.globalDescPlaceholder,
                    value: globalDesc,
                    maxLength: limits.maxDescription ?? 500,
                    onChange: (event) => setGlobalDesc(event.target.value),
                  })
                : null,
              panel === "saveAs" && existingGlobal
                ? h("div", { style: S.hint }, T.globalNameExists(existingGlobal.name))
                : null,
              panel === "saveAs"
                ? h(
                    "div",
                    { style: S.row },
                    h("span", { style: S.hint }, "内容取自工作区当前文件"),
                    h("div", { style: { flex: 1 } }),
                    h(
                      "button",
                      {
                        type: "button",
                        style: task.busy ? { ...S.primary, ...S.disabled } : S.primary,
                        disabled: task.busy,
                        onClick: saveAsGlobal,
                      },
                      T.saveGlobal,
                    ),
                    h("button", { type: "button", style: S.button, onClick: () => setPanel("preview") }, T.cancel),
                  )
                : null,
            )
          : null,
        state && state.workspace === null ? h("div", { style: S.hint }, T.noWorkspace) : null,
        // 覆盖确认弹窗：当前内容不是生效预设原文时点「应用」先确认。
        confirmApply
          ? h(
              "div",
              {
                style: S.overlay,
                onClick: (event) => {
                  if (event.target === event.currentTarget) setConfirmApply(null);
                },
              },
              h(
                "div",
                {
                  style: S.dialog,
                  role: "dialog",
                  "aria-modal": "true",
                  "aria-label": T.overwriteTitle(presets.find((preset) => preset.id === confirmApply)?.name ?? ""),
                },
                h(
                  "div",
                  { style: S.currentName },
                  T.overwriteTitle(presets.find((preset) => preset.id === confirmApply)?.name ?? ""),
                ),
                h("div", { style: S.hint }, T.overwriteBody),
                h(
                  "div",
                  { style: { display: "flex", gap: 8, justifyContent: "flex-end" } },
                  h("button", { type: "button", style: S.button, onClick: () => setConfirmApply(null) }, T.overwriteCancel),
                  h(
                    "button",
                    {
                      type: "button",
                      style: task.busy ? { ...S.primary, ...S.disabled } : S.primary,
                      disabled: task.busy,
                      onClick: confirmOverwrite,
                    },
                    T.overwriteConfirm,
                  ),
                ),
              ),
            )
          : null,
        // 覆盖全局预设确认：只有用户确认后才会用工作区正文更新同名预设。
        confirmGlobal
          ? h(
              "div",
              {
                style: S.overlay,
                onClick: (event) => {
                  if (event.target === event.currentTarget) setConfirmGlobal(null);
                },
              },
              h(
                "div",
                {
                  style: S.dialog,
                  role: "dialog",
                  "aria-modal": "true",
                  "aria-label": T.overwriteGlobalTitle(confirmGlobal.name),
                },
                h("div", { style: S.currentName }, T.overwriteGlobalTitle(confirmGlobal.name)),
                h("div", { style: S.hint }, T.overwriteGlobalBody(confirmGlobal.name)),
                h(
                  "div",
                  { style: { display: "flex", gap: 8, justifyContent: "flex-end" } },
                  h(
                    "button",
                    { type: "button", style: S.button, onClick: () => setConfirmGlobal(null) },
                    T.cancel,
                  ),
                  h(
                    "button",
                    {
                      type: "button",
                      style: task.busy ? { ...S.primary, ...S.disabled } : S.primary,
                      disabled: task.busy,
                      onClick: confirmOverwriteGlobal,
                    },
                    T.overwriteGlobalConfirm,
                  ),
                ),
              ),
            )
          : null,
        h(Notice, { error: task.error, notice: task.notice }),
      );
    }

    function useSettingsProjection(store) {
      const [state, setState] = useState(() => store.getSnapshot());
      useEffect(() => {
        const update = () => setState(store.getSnapshot());
        update();
        return store.subscribe(update);
      }, [store]);
      return state;
    }

    function apply(ctx) {
      const setup = () => {
        let layout;
        try {
          layout = typeof ctx.get === "function" ? ctx.get("layout") : undefined;
        } catch {
          layout = undefined;
        }
        if (!layout) layout = ctx.layout;
        const stopLayoutWatch =
          !layout && typeof ctx.inject === "function"
            ? ctx.inject(["layout"], (scope) => {
                layout = scope.layout ?? scope.get?.("layout");
                return () => {
                  layout = undefined;
                };
              })
            : undefined;
        const leaveSidebarIfActive = () => {
          try {
            if (layout?.panelInfo?.getSnapshot?.().activePanelId === ENTRY_ID) layout.selectPanel(null);
          } catch {
            /* 离开侧栏入口失败不应阻止卸载/重挂入口 */
          }
        };
        let stopSidebar = null;
        let stopSidebarMain = null;
        let sidebarMounted = false;
        const mountSidebar = () => {
          if (sidebarMounted) return;
          sidebarMounted = true;
          // main 先于左侧按钮注册，确保按钮渲染时目标主面板已经存在。
          stopSidebarMain = ctx.slots.inject("main", () =>
            ctx.slots.register({ name: "main", key: ENTRY_ID }, () => h(PresetMainPage, {})),
          );
          stopSidebar = ctx.slots.inject("sidebar.panellist", () =>
            ctx.slots.register(
              { name: "sidebar.panellist", id: ENTRY_ID, order: 3, label: () => T.title },
              PresetNavIcon,
            ),
          );
        };
        const unmountSidebar = () => {
          if (!sidebarMounted) return;
          sidebarMounted = false;
          leaveSidebarIfActive();
          const stop = stopSidebar;
          const stopMain = stopSidebarMain;
          stopSidebar = null;
          stopSidebarMain = null;
          stop?.();
          stopMain?.();
        };
        let stopSettings = null;
        const mountSettings = () => {
          if (stopSettings) return;
          stopSettings = ctx.slots.inject("settings.section", () =>
            ctx.slots.register(
              { name: "settings.section", id: ENTRY_ID, order: 64, label: () => T.settingsLabel },
              () => h(SettingsSection, {}),
            ),
          );
        };
        const unmountSettings = () => {
          if (!stopSettings) return;
          const stop = stopSettings;
          stopSettings = null;
          stop();
        };
        let stopDock = null;
        const mountDock = () => {
          if (stopDock) return;
          stopDock = ctx.slots.inject("conversation.input.dock", () =>
            ctx.slots.register({ name: "conversation.input.dock", id: DOCK_ID, order: 30 }, (props) =>
              h(SessionPresetBar, { ...(props ?? {}), ctx }),
            ),
          );
        };
        const unmountDock = () => {
          if (!stopDock) return;
          const stop = stopDock;
          stopDock = null;
          stop();
        };
        let configForm;
        try {
          configForm = typeof ctx.configForms?.get === "function" ? ctx.configForms.get(ENTRY_ID) : undefined;
        } catch {
          configForm = undefined;
        }
        if (!configForm) {
          // 兼容没有 configForms 的轻量宿主（也便于旧版 DSH 降级）：默认两边显示。
          mountSettings();
          mountSidebar();
          mountDock();
          return () => {
            unmountSettings();
            unmountSidebar();
            unmountDock();
            stopLayoutWatch?.();
          };
        }

        const model = new SettingsFormModel(configForm, [settingsTextField(PLACEMENT_FIELD)]);
        const store = model.bind(() => ({
          ...model.shell(),
          placement: normalizePlacement(model.field(PLACEMENT_FIELD).text),
        }));
        const actions = model.actions();

        function PluginConfigSection() {
          const state = useSettingsProjection(store);
          return h(
            SettingsForm,
            {
              labels: {
                unavailable: T.configUnavailable,
                readOnly: T.configReadOnly,
                saveFailed: T.configSaveFailed,
                save: T.save,
                saving: T.saving,
                discard: T.configDiscard,
              },
              state,
              onSave: actions.save,
              onDiscard: actions.discard,
            },
            h(
              "div",
              { style: S.placementRow },
              h(
                "div",
                { style: S.placementText },
                h("div", { style: S.placementTitle }, T.entryPlacementLabel),
                h("div", { style: S.hint }, T.entryPlacementHint),
              ),
              h(
                "div",
                { style: S.placementControl },
                h(SegmentedControl, {
                  id: "agents-md-presets-entry-placement",
                  label: T.entryPlacementLabel,
                  value: state.placement,
                  options: PLACEMENT_OPTIONS,
                  disabled: !state.available || !state.writable || state.saving,
                  onChange: (next) => actions.edit(PLACEMENT_FIELD, next),
                }),
              ),
            ),
          );
        }

        // 会话输入框上方的预设条是原功能，始终保留；这里只切换全局侧栏与设置页入口。
        mountDock();
        const syncPlacement = () => {
          const snapshot = configForm.getSnapshot?.();
          const placement = normalizePlacement(snapshot?.status === "ready" ? snapshot.value?.[PLACEMENT_FIELD] : "both");
          if (placement === "sidebar") unmountSettings();
          else mountSettings();
          if (placement === "settings") unmountSidebar();
          else mountSidebar();
        };

        syncPlacement();
        // 用 bundle 自己的配置插槽：宿主把表单直接内联在插件详情的「包含的组件」上方；侧栏入口与设置页随保存后的位置切换。
        const stopConfig = ctx.slots.inject("plugins.bundle.config", () =>
          ctx.slots.register({ name: "plugins.bundle.config", key: BUNDLE_CONFIG_KEY }, () =>
            h(PluginConfigSection, {}),
          ),
        );
        const unsubscribe = configForm.subscribe?.(syncPlacement);
        return () => {
          unsubscribe?.();
          stopConfig?.();
          unmountSettings();
          unmountSidebar();
          unmountDock();
          stopLayoutWatch?.();
          model.dispose?.();
        };
      };
      if (typeof ctx.effect === "function") ctx.effect(setup, "agents-md-presets: entry placement");
      else setup();
    }

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  },
});
