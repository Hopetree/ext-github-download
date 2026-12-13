# ext-github-download

[![CI](https://github.com/Hopetree/ext-github-download/actions/workflows/ci.yml/badge.svg)](https://github.com/Hopetree/ext-github-download/actions/workflows/ci.yml)

集中管理一组 GitHub 项目，在弹窗里一键**在新标签页中下载**最新（或指定版本）的 Release 包。

MIT 许可 · 不需要账号或令牌 · 只申请 `storage` 一个权限 · 不发送遥测 · 无远程代码。

## 功能

- 添加项目：输入 `owner/repo` 或 `https://github.com/owner/repo`（带 `/releases` 等子路径也可以）。
  项目去重忽略大小写，项目列表保存在浏览器本地，重开浏览器后仍在。
- 每个项目显示 GitHub 标记为 latest 的发布：版本号、发布日期，以及该发布的全部可下载文件。
  如果发布没有上传附件，则给出 GitHub 为每个 tag 生成的源码包（zip 与 tar.gz）。
- 「选择版本」列出最近的 100 个发布，展开任一版本即可下载其中的文件。
- 下载 = 在新标签页中打开文件的下载地址，由浏览器自己完成。扩展不经过下载内容，也不需要
  `downloads` 权限；下载完成的提示由浏览器显示。
- 下载「最新版本」里的文件前，会再向 GitHub 确认一次最新发布：仍是最新则照常下载；已经更新则自动对应到
  新版本中的同类文件（同名文件或唯一文件）；无法对应时提示重新选择，不会悄悄下载过期版本。
  从版本选择器里明确选择的旧版本则直接下载，不再比较。
- 选项页管理项目列表（添加、移除）；移除项目时同时清理它的版本缓存。
- 版本缓存有效期为 30 分钟。打开弹窗时只会刷新过期项，展开版本列表时才刷新该列表，以节省 GitHub 匿名
  接口的额度（每小时 60 次，`304 Not Modified` 也计入）。额度用尽时显示恢复时间，并继续使用已缓存的数据。

不做的事：不跟踪下载进度、不管理下载历史、不同步、不登录 GitHub、不发布到任何浏览器商店。

## 安装（加载已解压扩展）

要求 Chromium 系浏览器（Chrome / Edge / Brave 等，Manifest V3）。

1. `npm ci && npm run build`（见下文「开发」）。
2. 打开 `chrome://extensions`，开启右上角的「开发者模式」。
3. 点「加载已解压的扩展程序」，选择本项目的 `dist/` 目录。
4. 扩展出现在列表中，点击工具栏图标即可打开弹窗。

**重新加载**：修改并重新构建后，在扩展管理页点击该扩展的「重新加载」按钮；弹窗/选项页需要关闭再重新
打开。重新加载不会丢失已保存的项目列表。

## 使用

1. 点击工具栏图标打开弹窗。第一次打开时列表为空，在底部输入框填入 `owner/repo` 或仓库地址，按回车或
   「添加」。
2. 每个项目卡片显示最新版本的发布日期和可下载文件；点击文件名即在新标签页中开始下载。
3. 想下载别的版本：点项目卡片上的「选择版本」，展开目标版本后点击其中的文件。
4. 「刷新全部」会重新查询所有项目的最新版本（受 30 分钟缓存与匿名额度限制）。
5. 移除项目、查看数据说明：点弹窗右上角「管理项目」进入选项页。

## 开发

环境：Node.js **26.15.0**（与 `.nvmrc`、CI 一致；`.npmrc` 开启了 `engine-strict`）。
依赖安装用 `npm ci`。

### 常用脚本

| 命令                                      | 作用                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------- |
| `npm ci`                                  | 按锁文件安装依赖（CI 与本地一致）                                                     |
| `npm run watch`                           | 开发构建并监听文件变化                                                                |
| `npm run build`                           | 生产构建并自检 `dist/`（检查 manifest 引用、CSP、权限、远程代码等）                   |
| `npm run typecheck`                       | `tsc --noEmit`，覆盖应用代码与构建脚本                                                |
| `npm run lint`                            | ESLint（类型感知规则），要求零警告                                                    |
| `npm run format` / `npm run format:check` | Prettier 写入 / 检查                                                                  |
| `npm test` / `npm run test:watch`         | Vitest 单测（运行一次 / 监听）                                                        |
| `npm run zip`                             | 打包 `dist/` 为 `artifacts/ext-github-download-v<版本>.zip`                           |
| `npm run check:metadata`                  | 校验项目名与版本在目录名、`package.json`、manifest、README、CHANGELOG 与 tag 之间一致 |
| `npm run check:dist`                      | 单独运行产物自检（`build` 已包含）                                                    |

### 开发流程（watch + 手动重载）

1. `npm ci && npm run build`，按上文加载 `dist/`。
2. 另开一个终端运行 `npm run watch`；保存源码后 `dist/` 会自动重建。
3. 在 `chrome://extensions` 点击「重新加载」，关闭并重新打开弹窗。
4. 提交前运行 `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build`。

### 手动验证清单

以下步骤在真实 Chrome 中实际执行过（结果见交付报告）：

1. 加载 `dist/`：扩展状态为已启用，无 manifest 错误、运行时错误与安装警告。
2. 首次打开弹窗显示空状态；`chrome://extensions` 的详情页里权限只有「存储」。
3. 连续添加 `sharkdp/bat`、`https://github.com/lukeed/clsx/releases`、`octocat/Hello-World`：三个项目
   都在列表里；前两个显示最新版本与文件，`Hello-World` 显示「未找到该仓库，或它还没有正式发布的版本」。
4. 再输入一次 `sharkdp/bat`：提示「已经在列表中」，列表不新增；输入 `hello`：提示需要 `owner/repo`。
5. 点击 `sharkdp/bat` 最新版本的第一个文件：新标签页打开下载，文件完整落盘；下载前有一次带
   `If-None-Match` 的 `releases/latest` 请求。
6. 「选择版本」展开第 4 个版本并点击其中的文件：下载的是该旧版本的文件（不会提示「最新版本已变为」）。
7. `lukeed/clsx` 的源码包（zip）可以下载，标签页下载完成后自动关闭。
8. 关闭弹窗再打开：项目与最新版本立即从缓存恢复；过期缓存（超过 30 分钟）在打开时自动刷新。
9. 选项页列出项目；移除一个项目后，它的版本缓存同步消失。
10. 全程弹窗与选项页无控制台错误。

## 技术选型

选择依据：活跃度与维护者、文档、许可证是否在允许清单（MIT / Apache-2.0 / BSD / ISC）、Manifest V3 与
CSP 兼容性、产物体积、上手与维护成本。所有版本在 `package.json` 中精确锁定，锁文件入库。

| 领域       | 选择                                      | 为什么                                                 | 备选与放弃原因                                                                                                                                           |
| ---------- | ----------------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 构建       | Vite 8.4.2                                | 多页面 HTML 入口、产物文件名可控、与测试共用一条管线   | webpack（配置多、慢）；esbuild 单用（不处理 HTML 入口）；WXT / Plasmo（框架自带一套约定与更多依赖，两个页面用不上）；Parcel（产物命名不易满足 MV3 约束） |
| 语言       | TypeScript 6.0.3                          | 给 GitHub 响应、存储文档等边界提供类型约束             | 纯 JS + JSDoc（联合类型与泛型表达力不足）；Flow（生态停滞）                                                                                              |
| UI         | Preact 11.3.0                             | hooks 写法、体积小、JSX 与 TS 配合好                   | React（体积大）；Svelte（引入新的编译链）；原生 DOM（状态与重渲染都要手写）                                                                              |
| 运行时校验 | valibot 1.6.0                             | 校验结果直接推导 TS 类型，按需打包体积小               | zod（体积更大）；io-ts（API 复杂）；手写校验（重复且容易漏）                                                                                             |
| 写入串行化 | p-limit 7.3.3                             | 成熟的小库，FIFO 队列语义明确，正是「读-改-写」需要的  | 手写 Promise 队列（重复造轮子）；async-mutex（功能多但用不上）                                                                                           |
| 测试       | Vitest 5.1.2                              | 复用 Vite 管线，TS 直接运行                            | Jest（额外的 transform 配置）；node:test（无 TS 转换）                                                                                                   |
| Lint       | ESLint 10.17.0 + typescript-eslint 8.75.0 | 类型感知规则（例如禁止悬空 Promise、检查 switch 穷尽） | oxlint / biome（当时的类型感知规则覆盖不足）                                                                                                             |
| 格式化     | Prettier 3.10.2                           | 与 ESLint 分工清晰、配置少                             | biome（格式化与 lint 一体，但从 ESLint 迁移成本高）                                                                                                      |
| 打包 zip   | fflate 0.8.4（开发依赖）                  | 同步 API、可控的条目顺序与时间戳，产物可复现           | archiver（流式、依赖多）；jszip（纯 JS 压缩更慢）；系统 `zip`（不同平台行为不一致）                                                                      |

### 本可以用开源库、但选择了自研的部分

| 自研模块                                                         | 候选库与放弃原因                                                                                                                                                                                          |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/shared/github/repo-input.ts`（输入解析）                    | `github-url-from-git`、`parse-github-url`、`github-url-to-object` 只解析 URL，不支持裸 `owner/repo`，也不校验 GitHub 的仓库命名规则、不拒绝凭据/端口/其他主机。自研约 70 行，契约明确，单测覆盖全部边界。 |
| `src/shared/storage/document-store.ts`（带版本与迁移的文档层）   | 没有维护中的小型库提供「KV 上的版本化文档 + 迁移链 + 校验后写入」；自研约 90 行，含 26 个单测。                                                                                                           |
| `src/shared/github/latest-download.ts`（版本变更时的下载决策）   | 业务规则项目专属：同名文件对应、无法对应时提示、无法确认时不下载。                                                                                                                                        |
| `src/shared/github/download-targets.ts`（源码包 URL）            | 一个函数加两个分支，没有可复用的库。                                                                                                                                                                      |
| `src/shared/github/download-tab.ts`（新标签页下载 + URL 白名单） | 约 30 行的 `chrome.tabs.create` 适配，库只会增加依赖面。                                                                                                                                                  |
| `scripts/lib/*`（元数据一致性、dist 规则、确定性 zip）           | 这些是本项目的验收规则，没有现成库。                                                                                                                                                                      |
| 图标                                                             | `assets/icon.svg` 由 Chrome 自身渲染成 16/32/48/128 PNG 后入库，不引入图像处理库。                                                                                                                        |

参考过但没有采用的候选：WXT / Plasmo（扩展框架，见构建一行）、zod（见校验一行）、Jest（见测试一行）、
`webextension-polyfill`（只针对 Chromium，原生 `chrome.*` 的 Promise API 已够用）。

## 依赖清单

运行时依赖会进入扩展产物；开发依赖只在构建与测试时使用。

| 包                     | 版本    | 用途                       | 许可证                                    |
| ---------------------- | ------- | -------------------------- | ----------------------------------------- |
| preact                 | 11.3.0  | UI                         | MIT                                       |
| valibot                | 1.6.0   | 运行时校验                 | MIT                                       |
| p-limit                | 7.3.3   | 串行化存储写入             | MIT                                       |
| yocto-queue            | 1.2.2   | `p-limit` 的依赖           | MIT                                       |
| vite                   | 8.4.2   | 构建                       | MIT                                       |
| typescript             | 6.0.3   | 类型检查                   | Apache-2.0（见 `THIRD_PARTY_NOTICES.md`） |
| vitest                 | 5.1.2   | 单测                       | MIT                                       |
| @types/chrome          | 0.3.10  | `chrome.*` 类型            | MIT                                       |
| @types/node            | 26.6.12 | 构建脚本的 Node 类型       | MIT                                       |
| eslint                 | 10.17.0 | Lint                       | MIT                                       |
| @eslint/js             | 10.0.1  | ESLint 推荐规则            | MIT                                       |
| typescript-eslint      | 8.75.0  | 类型感知规则               | MIT                                       |
| eslint-config-prettier | 10.2.0  | 关闭与 Prettier 冲突的规则 | MIT                                       |
| globals                | 17.15.0 | ESLint 全局变量集合        | MIT                                       |
| prettier               | 3.10.2  | 格式化                     | MIT                                       |
| fflate                 | 0.8.4   | 生成发布 zip               | MIT                                       |

另有仅构建期使用的传递依赖不在 MIT/Apache-2.0/BSD/ISC 清单内：`lightningcss`（MPL-2.0，Vite 的 CSS 处理）
与 `minimatch`（BlueOak-1.0.0，ESLint 的依赖）。它们的代码不会进入 `dist/`，细节与替代方案见
`THIRD_PARTY_NOTICES.md`。

## 目录结构

```
.
├── assets/icon.svg             图标源文件（PNG 由它渲染生成）
├── public/                     原样复制到 dist/ 的静态文件
│   ├── manifest.json           manifest 单一事实来源
│   └── icons/icon-16|32|48|128.png
├── popup.html, options.html    两个页面的 HTML 入口
├── src/
│   ├── popup/                  弹窗：项目卡片、文件列表、版本选择器、视图状态
│   ├── options/                选项页：项目列表、添加与移除
│   └── shared/
│       ├── constants.ts        常量：API 版本、缓存 TTL、存储键
│       ├── errors.ts           稳定的错误码与 AppError
│       ├── github/             GitHub 客户端与纯逻辑：输入解析、响应映射、文件列表、版本决策、错误分类、新标签页下载
│       ├── storage/            存储适配、版本化文档与迁移、项目与版本缓存仓库
│       └── ui/                 两个页面共用的组件、错误文案、样式
├── scripts/                    构建期校验：元数据一致性、dist 规则、确定性 zip
├── .github/                    CI、dependabot、issue 与 PR 模板
├── eslint.config.js, .prettierrc.json, tsconfig*.json, vite.config.ts, vitest.config.ts
└── LICENSE, README.md, CHANGELOG.md, CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md, THIRD_PARTY_NOTICES.md
```

职责边界：权限与浏览器 API 只在 `shared/github/download-tab.ts`、`shared/storage/key-value-storage.ts`
与两个页面的入口处出现；其余模块只做纯计算，便于单测。

## 权限

| 权限      | 类型 | 谁在用       | 为什么必须                                                                                                                                              |
| --------- | ---- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storage` | 必需 | 弹窗、选项页 | 保存项目列表与版本缓存。Chrome 158 实测：未声明该权限时 `chrome.storage` 是 `undefined`，调用会抛错。它不是商店里会弹出警告的权限，安装时没有权限提示。 |

没有申请的权限及原因：

- **host 权限**：不需要。GitHub REST API 允许任意来源的跨域请求（响应带 `Access-Control-Allow-Origin: *`，
  预检允许 `If-None-Match` 与 `X-GitHub-Api-Version`，均在 Chrome 158 实测）。
- **`tabs`**：不需要。`chrome.tabs.create` 在不申请 `tabs` 权限时也可用（实测），本扩展也不读取标签页内容。
- **`downloads`**：不需要。下载由浏览器在新标签页中完成，扩展不跟踪进度（按需求确认后的范围）。

## 数据与迁移

只使用 `chrome.storage.local`，两个键，都带 `version` 字段：

```jsonc
// projects
{ "version": 1, "items": [{ "id": "…", "owner": "sharkdp", "repo": "bat", "addedAt": "2026-12-13T…" }] }

// releaseCache（键为小写 owner/repo）
{ "version": 1, "entries": { "sharkdp/bat": {
  "latest": { "etag": "W/\"…\"", "fetchedAt": "2026-12-13T…", "releases": [ /* 最新发布 */ ] },
  "list":   { "etag": "W/\"…\"", "fetchedAt": "2026-12-13T…", "releases": [ /* 最近 100 个 */ ] }
} } }
```

迁移策略（`src/shared/storage/document-store.ts`）：读取时先看 `version`；低于当前版本就按
`migrations` 中注册的迁移函数逐版升级；缺失或校验失败的数据回退为默认文档并写回修复；版本高于当前版本
（即旧扩展读到新数据）时不猜测含义，同样回退默认文档。当前只有 `version: 1`，还没有历史迁移。

清除数据：在扩展管理页移除扩展即清除全部本地数据；在选项页移除单个项目会同时删除它的版本缓存。

## 错误与边界行为

| 情况                                    | 行为                                                                                      |
| --------------------------------------- | ----------------------------------------------------------------------------------------- |
| 网络不可用 / 请求超时（20 秒）          | 项目卡片显示「无法连接 GitHub」或「连接 GitHub 超时」，并保留下方已缓存的版本与「重试」   |
| 仓库不存在、或没有正式发布的版本（404） | 显示「未找到该仓库，或它还没有正式发布的版本」，不显示空的文件列表                        |
| 匿名额度用尽（403/429）                 | 显示「GitHub 匿名调用额度已用完」与恢复时间；批量刷新在第一个限流处停止，其余项目保留缓存 |
| 存储读写失败                            | 显示「扩展本地数据读写失败」；写入失败不会破坏已存数据（先校验再写入）                    |
| 首次安装 / 空列表                       | 显示空状态与添加表单，不发起任何 GitHub 请求                                              |
| 扩展更新                                | 读取时按 `version` 校验与迁移（见上）                                                     |
| 打开新标签页失败                        | 显示「无法开始下载」，不留下不完整的状态                                                  |
| 弹窗在确认最新版本的请求期间被关闭      | 该次下载不会发生（页面已销毁），重新打开弹窗再点一次即可                                  |
| 最新版本在点击时已经更新                | 自动下载新版本中的同名文件；找不到对应文件时提示「最新版本已变为 …，请重新选择」          |

关键路径没有未捕获的异常：请求、存储与消息错误都被转换为带稳定错误码的 `AppError` 并显示为中文提示；
页面顶层还有错误边界，浏览器 API 缺失时显示说明而不是空白页。

## 假设

1. 项目名就是当前目录名 `ext-github-download`，同时也是 manifest 名与 npm 包名（18 个字符，超过
   `short_name` 的 12 字符上限，因此不设置 `short_name`）。
2. 「最新版本」指 GitHub `GET /repos/{owner}/{repo}/releases/latest` 返回的发布（GitHub 标记的 latest），
   draft 不显示；版本选择器显示最近 100 个已发布版本。
3. 可下载内容 = 发布中的全部 asset；发布没有 asset 时，提供 GitHub 生成的源码 zip / tar.gz。
4. 「下载」= 在新标签页中打开下载地址，由浏览器完成；扩展不跟踪进度、不读写本地文件。
5. 项目去重忽略大小写；移除项目放在选项页，避免弹窗误删。
6. 版本缓存 30 分钟（匿名配额每小时 60 次且 304 也计数，实测）。
7. 下载「最新版本」前重新确认一次 latest；用户从版本选择器明确选择的旧版本直接下载。
8. 界面与文档使用中文；仅支持桌面 Chromium 系浏览器。

## 待确认与已知限制

**待确认**

1. **是否支持 GitHub token。** 匿名接口每小时 60 次（304 也计入）；如果出口 IP 与他人共享代理，额度会
   被更快耗尽（实测：curl 直连剩 58 次时，走系统代理的 Chrome 已返回 403）。token 属于敏感凭据，牵扯
   存储方式与安全边界，因此没有擅自加入，需要你确认是否要做、如何保存。
2. **是否需要内容脚本**（例如在 GitHub 页面上加「下载」按钮）。需要 host 权限，且不在最初的功能描述里，
   因此未实现。
3. **是否需要下载进度/历史。** 已按你的要求移除扩展管理下载；如以后需要，需要可选的 `downloads` 权限与
   额外的记录存储。
4. **图标**是从 `assets/icon.svg` 生成的功能性图标，是否需要换成正式设计。
5. **仅构建期传递依赖的许可证**（`lightningcss` MPL-2.0、`minimatch` BlueOak-1.0.0）不在允许清单内，
   它们不会进入扩展产物；如果需要严格到「依赖树里也不能出现」，需要换构建/工具版本，请确认。

**已知限制**

- 仅支持 Chromium 系的 Manifest V3 浏览器；Firefox 的 MV3 权限与 API 差异未适配。
- 版本列表只有最近 100 个发布；更早的版本请到 GitHub 发布页。
- 无 asset 的发布，我们生成的标签是 `<repo>-<tag>.zip`，而 GitHub 实际给出的文件名可能去掉 tag 的
  `v` 前缀（实测 `clsx-v2.1.1.zip` → `clsx-2.1.1.zip`），不影响下载。
- 下载完成后由浏览器显示下载项；扩展不显示进度，也不提供取消入口。
- 扩展没有后台脚本与内容脚本：所有工作都在弹窗/选项页内完成，页面关闭即停止。
- 同一浏览器的两个扩展页面若在同一瞬间写入同一份数据，后写的赢（Chrome 没有跨上下文事务）；单页面内的
  写入已串行化，实际触发需要毫秒级的同时操作。

## 流水线

`.github/workflows/ci.yml`：

- **触发**：任何分支的 push、任何 pull request；推送 `v*` tag 时额外发布 Release。
- **verify 任务**：`npm ci` → `npm run check:metadata`（目录名、包名、manifest、README/CHANGELOG 标题、
  CHANGELOG 最新版本、tag 与版本的一致性）→ `npm run format:check` → `npm run lint` → `npm run typecheck`
  → `npm run test` → `npm run build` → `npm run zip` → 上传构建产物。
- **产物**：Actions 运行页面的 Artifacts 区，名称 `extension-package`，其中是
  `ext-github-download-v<版本>.zip`（zip 内 `manifest.json` 在根目录，可直接解压加载）。
- **release 任务**：仅在 tag 构建时运行，下载上一步的产物并用 `gh release create --verify-tag` 创建
  Release，附上同一个 zip。
- 同一分支的重复触发会取消旧运行；tag 运行不会被取消。Node 版本取自 `.nvmrc`。第三方 action 只用
  GitHub 官方的四个，并且固定到 commit SHA。版本号只在 manifest 中写一次，workflow 里没有任何版本常量。
- `.github/dependabot.yml`：npm 与 GitHub Actions 每周检查更新，只开 PR，不自动合并。

**注意**：本地没有远端仓库，这条流水线只做过静态校验（YAML 结构、脚本入口、权限、SHA 固定等），
**尚未在 GitHub 上实际运行过**。推送后第一件要确认的事：`verify` 任务里 `npm ci` 能在 Linux 上按锁文件
安装成功、`format:check` 通过（行尾由 `.gitattributes` 统一为 LF）、`check:metadata` 在 tag 构建中能看到
`GITHUB_REF_TYPE=tag` 并与 tag 名一致。

## 贡献与安全问题

- 参与开发：见 [CONTRIBUTING.md](CONTRIBUTING.md)；行为准则见 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。
- 安全问题：请勿开公开 issue，按 [SECURITY.md](SECURITY.md) 私密报告。
- 许可证与第三方声明：[LICENSE](LICENSE)、[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 更新日志

见 [CHANGELOG.md](CHANGELOG.md)（Keep a Changelog 格式，版本号与 manifest 一致）。

## 许可证

[MIT](LICENSE) © 2026 Hopetree
