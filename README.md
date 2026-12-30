# AGENTS.md 预设（@killmemory8/dsh-agents-md-presets）

给 DSH 加一套「预设 → 工作区 AGENTS.md」：维护多套具名预设，每个会话选一套应用到它所在工作区的 `AGENTS.md`。

## 界面预览

以下截图取自插件安装后的 DSH 会话界面（示例工作区与示例预设）。

**会话输入框上方：选择预设、应用并查看当前生效内容**

![会话面板：展开当前生效的 AGENTS.md 预览](docs/images/dock-overview.png)

**把工作区当前 AGENTS.md 存为全局预设：填写名称与说明，同名时会先提示**

![存为全局预设：名称、说明与同名提示](docs/images/save-as-global.png)

**同名全局预设的覆盖确认：确认前不会改写已有预设**

![覆盖同名全局预设前的确认弹窗](docs/images/confirm-overwrite.png)

## 功能

- **左侧主导航 → AGENTS.md 预设**（入口保留在侧边栏时可见）：点击左侧导航里的 AGENTS.md 预设图标，在独立主面板里管理预设。与设置页共用同一份全局预设和管理能力；离开该面板后，侧栏图标收起时宿主自动回到原来的页面。
- **设置 → AGENTS.md 预设**（入口保留在设置时显示）：新建、重命名、删除预设。正文用本机编辑器打开修改，保存后自动重新读取。每张预设卡片上的「预览 / 收起预览」在卡片内直接渲染只读的 Markdown 正文，使用 DSH 原生渲染（代码块复制与自动换行、脚注等随原生能力生效），不写工作区，也不修改预设。列表页顶部提供带图标的「GitHub」与「问题反馈」入口，分别在新标签页打开插件仓库和仓库的 GitHub Issues 页面，不会导航离开 DSH。
- **会话输入框上方**：原有的会话预设条始终保留。选一个预设点「应用」，写进该会话工作区的 `AGENTS.md`（没有这个文件就创建）。
- **「当前：…」**：查看当前生效的内容来源与大小，在右侧栏预览正文，或用编辑器打开；也能把工作区当前内容存成全局预设。侧栏预览按 DSH 的资源地址规则，把当前会话与工作区的绝对路径交给原生 Markdown 预览，适配 DSH 0.4.0 起 Workspace Files 的绝对路径要求；读不到工作区绝对路径时提示稍后重试，不会打开空地址或相对地址。
- **插件管理 → AGENTS.md 预设**：在插件详情页的「包含的组件」上方直接内联「入口展示位置」，无需点进组件。用宿主原生分段选择器提供「两边显示（默认）」「仅侧边栏」「仅设置」，控制左侧主导航图标与设置页入口：默认两边都显示；「仅侧边栏」只保留左侧主导航入口与原有会话预设条；「仅设置」只保留设置页入口与原有会话预设条。保存后立即切换，并把所选值 `entryPlacement`（`both` / `sidebar` / `settings`）持久化到 profile 的 `cordis.patch.yml`，重启后保持。宿主配置只读时禁用调整与保存。
- 当前文件是工作区自带、已被改过或原预设已删除时，应用前先弹出确认覆盖框。若当前文件正是某个生效预设的原文，切换预设直接生效、不弹确认：正文不同就强制替换，正文相同只切换归属；成功后统一提示「已切换到「…」预设」。只有重复应用当前生效的同一个预设，才直接提示「文件已经是这个预设的内容，无需重复写入」。
- 存为全局预设时，如果名称与已有全局预设相同（忽略大小写和首尾空白），会先弹出覆盖确认框；取消不改动已有预设。

预设正文上限 64 KiB，名称不可重复。设置与会话面板都不提供内嵌编辑框，正文统一在外部编辑器里改。

外部编辑器保存预设正文后，设置页、侧栏主面板与会话预设条在窗口重获焦点或切回可见时立即重读，页面可见时还会每 5 秒静默对齐；「刷新」保留为强制重试入口。管理页里已展开的预览随预设清单的元数据变化而重读，收起后不再请求正文。自动对齐只更新预设索引与界面，不会自动把新版正文写进工作区 `AGENTS.md`：已经应用的旧正文会显示为「预设名（会话内修改）」，需要再点「应用」才会覆盖。

## 覆盖与备份

- 应用一个正文不同的预设会强制改写 `<工作区>/AGENTS.md`；同一工作区只有一份该文件，后应用的预设覆盖前一个。预设之间直接切换不弹覆盖确认；正文相同的另一个预设只切换生效归属，不改写工作区文件。
- 覆盖前会把原文留一份到 `backup/<workspaceKey>.md`，**只保留最近一份**，界面里没有历史与回滚。
- 存为全局预设时，同名会复用原预设（保留原 id 与名称写法）；确认覆盖后更新它的正文与说明，不新增预设。**全局预设正文没有版本备份，覆盖后无法在界面内恢复**；说明留空会清空原说明。
- 内置的 `agent-instructions` 会发现文件变化并更新正在跑的会话；用户级 `$DSH_HOME/AGENTS.md` 和子目录里的 `AGENTS.md` 不归本插件管。

## 数据布局

```
$DSH_HOME/agents-md-presets/
├── presets.json                     # 索引：id / 名称 / 说明 / 字节数 / sha1 / 时间
├── presets/<id>.md                  # 预设正文
├── state/<workspaceKey>.json        # 该工作区最后应用了哪个预设
└── backup/<workspaceKey>.md         # 覆盖前的最近一份原文
```

`workspaceKey` 是工作区绝对路径的 sha256 前 16 位（Windows/macOS 折叠大小写，Linux 保留），移动工作区会得到新的状态文件。状态文件只记「最后应用了哪个预设」，用来判断当前内容是否已偏离预设。

## 安装

插件发布在 npm：`@killmemory8/dsh-agents-md-presets`，源码在 GitHub：`salvare013/dsh-agents-md-presets`。需要 DSH `>=0.3.0-rc.4`（HTTP 路由使用宿主的 `WebRoute.auth` 鉴权）。数据统一放在 `$DSH_HOME/agents-md-presets/`，布局见上文「数据布局」。

```powershell
# 从 npm 安装（推荐）
dsh plugin --profile <name> add @killmemory8/dsh-agents-md-presets

# 或从 GitHub 最新 main
dsh plugin --profile <name> add https://github.com/salvare013/dsh-agents-md-presets.git

# 锁到某个版本
dsh plugin --profile <name> add "github:salvare013/dsh-agents-md-presets#v1.2.0"
```

`--profile` 必填。自建 profile 没有 web 载体时，先从内置 web 配置派生：

```powershell
dsh --profile myweb --from-default-profile web --dump-config
dsh plugin --profile myweb add "github:salvare013/dsh-agents-md-presets#v1.2.0"
dsh --profile myweb --port 39123 --no-open
```

装好后重启 DSH。

## HTTP 接口

同源 `POST`，响应 `{ ok, value }` 或 `{ ok: false, error: { code, message } }`。所有路由注册到宿主的 `webServer` 并显式声明 `auth: "required"`，由宿主统一执行 Host/Origin 信任围栏和登录凭据检查：不可信来源 `403`，可信但未认证 `401`，均由宿主在进入插件 handler 前返回纯文本 `forbidden` / `unauthorized`。浏览器打开过带 token 的实例地址后，同源 fetch 自动带 cookie。

| 路径 | 作用 |
| --- | --- |
| `/api/dsh-agents-md-presets/state` | 先按磁盘正文对齐预设索引，再返回预设清单 + 工作区当前状态（`workspacePath` 或 `sessionId`） |
| `/api/dsh-agents-md-presets/preset/read` | 读取预设正文 |
| `/api/dsh-agents-md-presets/preset/create` | 新建 |
| `/api/dsh-agents-md-presets/preset/update` | 修改名称/说明/正文 |
| `/api/dsh-agents-md-presets/preset/delete` | 删除 |
| `/api/dsh-agents-md-presets/preset/sync` | 显式按磁盘文件重算索引（`state` / `apply` 已自动对齐，保留作兼容入口） |
| `/api/dsh-agents-md-presets/preset/open` | 用本机编辑器打开预设文件 |
| `/api/dsh-agents-md-presets/apply` | 应用到工作区 |
| `/api/dsh-agents-md-presets/workspace/read` | 读取工作区当前 `AGENTS.md` |
| `/api/dsh-agents-md-presets/workspace/open` | 用本机编辑器打开工作区 `AGENTS.md` |

`apply` 在判定归属和写文件前也会先对齐索引，所以刚在外部编辑器保存的新版预设应用后不会被误标成「会话内修改」。工作区解析顺序：显式 `workspacePath` → `sessions.get(sessionId).header.cwd` → `sessionPersistence.stat(sessionId)`（不在内存里的老会话）→ `workingDirectory`。

未注册的 `/api/*` 也会被宿主拦成 `401` 或 `404`，所以调试时 401 不来自本插件；插件 handler 只处理方法、JSON 包络和业务错误，方法不对是 `405`。

## 开发

```powershell
npm test          # store / workspace / editor / host / integration / client 六组，纯 Node，无需浏览器（78 个用例）
npm run check     # 语法检查
```

DSH 沙箱里 `node --test` 会因管道 spawn 报 `EPERM`，测试用 `node <file>` 直接跑。端到端验证用隔离的 `dsh web` 实例。

## 局限

- 正文只能在外部编辑器里改（前端没有可用的内嵌编辑框）。
- 覆盖前的原文只留最近一份，没有多版本历史；需要多个版本就把内容另存为预设。
- 同名覆盖全局预设前会弹窗确认，但没有撤销或多版本历史；不想覆盖时请改个名字另存为新预设。
- 不带工作区的会话无法应用；工作区还没有 `AGENTS.md` 时「存为全局预设」不可用。
- 已应用的预设被删除后文件保持不变，面板会标注「预设已删除」。
- 会话跑完后才应用的新内容，要重新进入会话才能看到。
- 「用编辑器打开」优先 VS Code，找不到则用系统默认程序；从 Electron 启动时会摘掉 `ELECTRON_RUN_AS_NODE`，否则 VS Code 会按 Node 运行。
- 验证在隔离 web 实例里完成，没有登录模型账号，所以不覆盖「模型是否照做」——那是内置 `agent-instructions` 的行为。

## 健壮性

- 索引读改写全局串行，同一工作区的写入也串行，并发请求不会互相覆盖。
- `state` 与 `apply` 读取前自动对照磁盘正文刷新索引的 sha1 / 字节数 / missing；外部保存不会让设置页、会话面板和应用结果各说各话。
- 索引损坏或含畸形条目时先备份成 `presets.json.corrupt-*` / `.dropped-*` 再继续，不静默丢数据；连备份都失败就停写报错。
- 真正改写文件前先写备份，备份失败就不动用户文件；同内容切换预设不写文件也不生成备份。数据目录不可用报 `root-unavailable`。
- 常见错误归一成 400 级：`workspace-unresolved`、`preset-too-large`、`preset-not-found`、`name-taken`。
