# ext-github-download

[![CI](https://github.com/Hopetree/ext-github-download/actions/workflows/ci.yml/badge.svg)](https://github.com/Hopetree/ext-github-download/actions/workflows/ci.yml)

集中管理一组 GitHub 项目，在弹窗里一键**在新标签页中下载**最新（或指定版本）的 Release 包。
扩展显示名称为 **GitHub Releases 下载**，项目名为 `ext-github-download`。

MIT 许可 · 可选配置只读 GitHub 令牌 · 可选接入 DataRoost 同步项目列表 · 不发送遥测 · 无远程代码。

## 功能

- 添加项目：输入 `owner/repo` 或 `https://github.com/owner/repo`（带 `/releases` 等子路径也可以）。
  项目去重忽略大小写，项目列表保存在浏览器本地，重开浏览器后仍在。
- 项目以两列卡片展示。每个项目显示 GitHub 标记为 latest 的发布：版本号、发布日期、上次更新时间，以及该
  发布的全部可下载文件；没有上传附件时给出 GitHub 为每个 tag 生成的源码包（zip 与 tar.gz）。
- **数据只在你要求时更新**：请求过的数据保存下来，打开弹窗只显示已保存的数据，不会自动请求 GitHub。
  每个项目卡片上有「刷新」按钮，弹窗顶部有「刷新全部」；「选择版本」第一次展开时加载一次版本列表，
  之后再次展开只显示已保存的列表，列表内另有「刷新版本列表」。
- 每个文件按钮的宽度受限，过长的文件名以省略号显示，右侧的文件大小始终在同一行显示，不会换行。
- 下载 = 在新标签页中打开当前显示文件的下载地址，由浏览器自己完成；扩展不经过下载内容，也不需要
  `downloads` 权限。下载时不会额外向 GitHub 发请求（用的是已保存的数据）。可在选项页「下载设置」选择
  GitHub 镜像源（预设或自定义前缀/模板），默认直连 GitHub。
- 可选配置 GitHub 只读令牌：配置后请求以你的身份发出（每小时 5000 次，且 `304 Not Modified` 不计数）；
  未配置时匿名请求（每小时 60 次）。令牌只保存在扩展本地存储，只发送给 `api.github.com`。
- **按项目筛选文件**：每个项目可以填一个「匹配规则」——不区分大小写的正则表达式，只显示文件名匹配的发布文件
  （例如 `\.zip$` 只保留 zip 包）。规则同时作用于最新版本和「选择版本」里的每个版本，无附件仓库的源码包名
  （`<repo>-<tag>.zip`）也参与匹配；留空显示全部。卡片在正常状态下只显示匹配到的文件，不加任何筛选提示；
  没有命中时显示「没有匹配「…」的文件（共 N 个）」并给出修改入口；规则无效时不会被保存，历史数据里的无效
  规则会显示全部文件并提示修改。
- 选项页分为「项目」「下载设置」「DataRoost 同步」「GitHub 令牌」「数据与权限」五个标签页：管理项目列表（添加、移除、拖动排序、匹配规则）、配置下载镜像源、同步与令牌；切换标签不卸载表单状态，项目顺序会同步到弹窗，移除项目时同时清理它的版本缓存。
- **可选接入 DataRoost 同步**：在选项页填写 DataRoost Token 与 doc 集合名后，由后台 Service Worker 通过
  `chrome.alarms` 定时把项目列表（仓库、顺序与匹配规则）双向同步到 DataRoost；GitHub 令牌与 Release 缓存不会上传。
  首次接入遇到两侧都有数据时会要求显式选择合并或以服务器为准，冲突会生成并提示冲突副本。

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
4. 想只看到某个包（例如只要 `.zip`）：点「管理项目」进入选项页，在对应项目的「匹配规则」里填 `\.zip$` 并
   保存；弹窗里的文件列表和版本选择器会立即只显示匹配的文件，卡片上的「修改匹配规则」可跳回选项页。
5. 每个项目卡片右上角的「刷新」只重新查询该项目；弹窗顶部的「刷新全部」依次刷新所有项目。
6. 想避免匿名额度（或访问你有权限的私有仓库）：进「管理项目」→「GitHub 令牌」，粘贴一个只读的
   fine-grained token，点「保存并验证」，页面会显示验证到的登录名；随时可以「清除令牌」。
7. 移除或调整项目顺序、查看数据说明：点弹窗右上角「管理项目」进入选项页，拖动项目左侧手柄（或聚焦手柄后按 ↑ / ↓）即可排序。
8. 需要多设备同步项目列表时，在选项页「DataRoost 同步」中填写客户端 Token 并保存配置（见下文「DataRoost 同步」）。
9. 下载速度慢时，可在选项页「下载设置」选择预设镜像源（gh-proxy.com、gh-proxy.org、ghproxy.net、ghfast.top）
   或自定义镜像源；自定义源可填镜像前缀（自动拼接原 GitHub 下载地址）或包含 `{url}` 的模板。默认不使用镜像。

## 开发

环境：Node.js **26.15.0**（与 `.nvmrc`、CI 一致；`.npmrc` 开启了 `engine-strict`）。
依赖安装用 `npm ci`。

### 常用脚本

| 命令                                      | 作用                                                                                         |
| ----------------------------------------- | -------------------------------------------------------------------------------------------- |
| `npm ci`                                  | 按锁文件安装依赖（CI 与本地一致）                                                            |
| `npm run watch`                           | 开发构建并监听文件变化                                                                       |
| `npm run build`                           | 生产构建并自检 `dist/`（检查 manifest 引用、CSP、权限、远程代码等）                          |
| `npm run typecheck`                       | `tsc --noEmit`，覆盖应用代码与构建脚本                                                       |
| `npm run lint`                            | ESLint（类型感知规则），要求零警告                                                           |
| `npm run format` / `npm run format:check` | Prettier 写入 / 检查                                                                         |
| `npm test` / `npm run test:watch`         | Vitest 单测（运行一次 / 监听）                                                               |
| `npm run zip`                             | 打包 `dist/` 为 `artifacts/ext-github-download-v<版本>.zip`                                  |
| `npm run check:metadata`                  | 校验项目名、manifest 显示名与版本在目录名、`package.json`、README、CHANGELOG 与 tag 之间一致 |
| `npm run check:dist`                      | 单独运行产物自检（`build` 已包含）                                                           |

### 开发流程（watch + 手动重载）

1. `npm ci && npm run build`，按上文加载 `dist/`。
2. 另开一个终端运行 `npm run watch`；保存源码后 `dist/` 会自动重建。
3. 在 `chrome://extensions` 点击「重新加载」，关闭并重新打开弹窗。
4. 提交前运行 `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build`。

### 手动验证清单

以下步骤在真实 Chrome 中实际执行过（结果见交付报告）：

1. 加载 `dist/`：扩展状态为已启用，无 manifest 错误、运行时错误与安装警告；弹窗以两列卡片展示。
2. 首次打开弹窗显示空状态；`chrome://extensions` 的详情页里权限只有「存储」与「闹钟」，以及默认 DataRoost 地址 `http://127.0.0.1:8654/*` 的主机权限（`http://*/*` 与 `https://*/*` 仅作为可选主机权限声明，未授权前不生效）。
3. 连续添加 `sharkdp/bat`、`https://github.com/lukeed/clsx/releases`、`octocat/Hello-World`：三个项目
   都在两列列表里；前两个显示最新版本与文件，`Hello-World` 显示「未找到该仓库，或它还没有正式发布的版本」。
4. 输入 `hello` 提示需要 `owner/repo`；再输入一次 `sharkdp/bat` 提示「已经在列表中」，都不新增项目。
5. 长文件名（例如 `bat-v0.27.0-aarch64-unknown-linux-musl.tar.gz`）以省略号截断，右侧的文件大小
   （如 `3.65 MB`）与它在同一行。
6. 点击 `sharkdp/bat` 最新版本的第一个文件：新标签页打开下载并完整落盘；此过程没有新的
   `api.github.com` 请求。
7. 「选择版本」第一次展开时发一次 `releases?per_page=100` 请求；收起再展开不再请求；
   「刷新版本列表」会再请求一次并更新保存的数据。
8. 点项目卡片的「刷新」：只发一次该项目的 `releases/latest` 请求（带 `If-None-Match`），
   「更新于 …」随之更新；「刷新全部」按项目顺序各发一次。
9. 关闭弹窗再打开：项目立即从存储恢复，且没有任何 GitHub 请求。
10. 选项页「GitHub 令牌」：无效令牌提示「令牌无效或已过期」且不保存；有效令牌提示
    「令牌已保存，请求将以 <登录名> 的身份发出」，页面不显示完整令牌；「清除令牌」后恢复匿名。
11. 选项页给 `Hopetree/ob-code-preview` 填匹配规则 `\.zip$` 并保存：弹窗只剩 `ob-code-preview.zip`，
    卡片上没有额外的筛选提示，版本选择器里展开的版本同样只显示 zip；填 `(` 被行内报错拒绝且原规则不变；
    填 `\.apk$` 时显示「没有匹配「\.apk$」的文件（共 4 个）」；清除规则后 4 个文件恢复。
12. 全程弹窗与选项页无控制台错误。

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
├── vendor/                     随扩展本地打包的第三方/上游 SDK（dataroost-sync.esm.js）
├── src/
│   ├── background/             MV3 Service Worker：DataRoost 同步唯一入口、alarm、消息协议
│   ├── popup/                  弹窗：项目卡片、文件列表、版本选择器、视图状态（不展示 DataRoost 状态）
│   ├── options/                选项页：项目列表、DataRoost 配置与初始化、GitHub 令牌
│   └── shared/
│       ├── constants.ts        常量：API 版本、分页大小、存储键
│       ├── errors.ts           稳定的错误码与 AppError
│       ├── github/             GitHub 客户端与纯逻辑：输入解析、响应映射、文件列表、版本决策、错误分类、新标签页下载
│       ├── storage/            存储适配、版本化文档与迁移、项目与版本缓存仓库
│       ├── sync/               DataRoost 配置、状态类型、错误文案与后台消息客户端
│       └── ui/                 两个页面共用的组件、错误文案、样式
├── scripts/                    构建期校验：元数据一致性、dist 规则、确定性 zip
├── .github/                    CI、dependabot、issue 与 PR 模板
├── eslint.config.js, .prettierrc.json, tsconfig*.json, vite.config.ts, vitest.config.ts
└── LICENSE, README.md, CHANGELOG.md, CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md, THIRD_PARTY_NOTICES.md
```

职责边界：浏览器 API 只在 `src/background/index.ts`、`shared/github/download-tab.ts`、
`shared/storage/key-value-storage.ts`、`shared/sync/client.ts` 与两个页面的入口处出现；其余模块只做纯计算，便于单测。

## 权限

| 权限                        | 类型          | 谁在用              | 为什么必须                                                                                                                           |
| --------------------------- | ------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `storage`                   | 必需          | 弹窗、选项页、后台  | 保存项目列表、版本缓存、DataRoost 配置/同步状态与 SDK 状态；`chrome.storage` 需该权限才可用。                                        |
| `alarms`                    | 必需          | 后台 Service Worker | 用 `chrome.alarms` 执行 DataRoost 周期同步（最小 1 分钟）；不使用 `setInterval`，Service Worker 被回收后仍可恢复。                   |
| `http://127.0.0.1:8654/*`   | host          | 后台 Service Worker | 仅常驻授权默认 DataRoost 同步 API 来源，用于 `/api/v1/*` 同步请求；不访问管理 API。                                                  |
| `http://*/*`、`https://*/*` | optional host | 后台 Service Worker | 仅在用户填写非默认服务地址并通过 `chrome.permissions.request` 授权具体 origin 后生效；未授权时不发起同步请求，也不常驻预写具体地址。 |

没有申请的权限及原因：

- **GitHub host 权限**：不需要。GitHub REST API 允许任意来源的跨域请求（响应带 `Access-Control-Allow-Origin: *`，
  预检允许 `If-None-Match` 与 `X-GitHub-Api-Version`，均在 Chrome 158 实测）。
- **`tabs`**：不需要。`chrome.tabs.create` 在不申请 `tabs` 权限时也可用（实测），本扩展也不读取标签页内容。
- **`downloads`**：不需要。下载由浏览器在新标签页中完成，扩展不跟踪进度（按需求确认后的范围）。

## DataRoost 同步

DataRoost 同步在后台 Service Worker 中进行，选项页只通过 `chrome.runtime.sendMessage` 读取状态或提交操作，
不会各自创建同步客户端。同步只承载项目列表这一项业务数据（doc 集合中的 `projects-main` 记录），不包含 GitHub
令牌、Release 缓存或 DataRoost 连接配置本身。DataRoost 是可选功能：弹窗前台不展示同步状态与错误，也不影响
项目列表与下载；选项页以等宽代码块样式显示结构化同步状态（状态/初始化、服务地址与站点权限、集合、最近同步、
定时同步次数、本地队列、最近同步结果、SDK 本地记录/墓碑、更新时间；异常时在末尾追加最近错误，不含 Token）。

1. 在 DataRoost 管理台 `http://127.0.0.1:8654/admin/` 创建 `doc` 集合（默认
   `ext.github-releases-download.projects`），并在「客户端」创建类型为「浏览器扩展」的 Token（`dr_...`），
   建议只允许该集合。集合名符合 `^[a-z0-9][a-z0-9._-]{0,63}$`，模式创建后不可修改。
2. 在扩展选项页「DataRoost 同步」填写服务地址、集合名，从下拉列表选择同步间隔（默认选项为 1、5、15、30、
   60、120、360、480、1440 分钟）并填写 Token 后点击「保存并连接」。读取旧配置时，不在当前选项中的旧间隔会保留
   并提示重新选择，不会静默改变周期（后台 alarm 至少按 1 分钟周期运行）。配置保存在 `chrome.storage.local` 的
   `github-releases-download:dataroost-config`（含 Token，仅本扩展可读），同步状态摘要保存在
   `github-releases-download:dataroost-status`（不含 Token）。
3. 保存后后台会连接并初始化：仅一侧有项目数据时自动合并；本地与服务器都已有数据时状态变为「待初始化」，必须在选项页显式选择
   「合并（推荐）」或「以服务器为准」（后者会二次确认并说明丢弃本地项目列表与未推送修改）。
4. 后台按 `chrome.alarms` 周期同步，并在扩展安装/浏览器启动、项目列表本地变更（防抖）与手动「立即同步」时触发。
   离线时本地修改仍先写入并通过 SDK outbox 保留，恢复连接后补推；`doc` 冲突会生成 `~conflict~` 副本记录并在页面提示。
   Token 无效/过期/被吊销（401）时页面提示重新填写 Token 并清空缓存的客户端。
5. 默认只常驻授权 `http://127.0.0.1:8654/*`；填写其他 http/https 地址时，保存前会先检查站点权限并通过
   `chrome.permissions.request({ origins: ['<origin>/*'] })` 按需申请该具体 origin 的权限。用户拒绝授权或权限随后
   被撤销时，同步降级暂停、本地功能不受影响，选项页显示「站点权限：未授权」并提供「重新授权站点权限」入口；未授权
   前后台不会发起同步请求。
6. SDK 打包自 `~/Documents/Develop/opencode/dataroost/server/dataroost/web/sdk/dataroost-sync.esm.js`，位于
   `vendor/dataroost-sync.esm.js`（随扩展本地打包，不远程加载）。

### doc 资源 ID 约定

`doc` 集合里的业务文档资源 ID 统一使用「资源类型小写前缀 + `-` + 稳定唯一后缀」形式，例如
`<type>-<unique-suffix>`；不可用无前缀随机串、纯自增序号或裸 UUID。类型前缀即第一个 `-` 之前的部分，同一类型
内后缀唯一且稳定，不随渲染或同步重试变化；SDK 自动生成的冲突副本 ID（如 `projects-main~conflict~…`）由 SDK 自行维护。

| 资源类型（代码类型）               | 前缀       | 实际记录 ID 样本 |
| ---------------------------------- | ---------- | ---------------- |
| 项目列表文档（`ProjectsDocument`） | `projects` | `projects-main`  |

## 数据与迁移

只使用 `chrome.storage.local`：项目/缓存/令牌三个业务键都带 `version` 字段；DataRoost 接入另有配置、状态摘要与
SDK 保留状态三个键：

```jsonc
// projects（pattern 为 null 表示显示全部文件；非空时是不区分大小写的正则，最长 200 字符）
{ "version": 2, "items": [{ "id": "…", "owner": "sharkdp", "repo": "bat",
  "addedAt": "2026-12-13T…", "pattern": "\\.zip$" }] }

// releaseCache（键为小写 owner/repo）
{ "version": 2, "entries": { "sharkdp/bat": {
  "latest": { "etag": "W/\"…\"", "fetchedAt": "2026-12-13T…", "releases": [ /* 最新发布 */ ] },
  "list":   { "etag": "W/\"…\"", "fetchedAt": "2026-12-13T…", "releases": [ /* 最近 100 个 */ ] }
} } }

// auth（可选；未配置时 token 与 login 均为 null）
{ "version": 2, "token": "github_pat_…", "login": "Hopetree" }

// downloadSettings（本地下载偏好；mirrorTemplate 为 null 表示直连 GitHub，不参与 DataRoost 同步）
{ "version": 2, "mirrorTemplate": "https://gh-proxy.com/{url}" }

// github-releases-download:dataroost-config（独立配置键；含 DataRoost Token，不上传到任何地方）
{ "baseUrl": "http://127.0.0.1:8654", "token": "dr_…",
  "collection": "ext.github-releases-download.projects", "intervalMinutes": 5 }

// github-releases-download:dataroost-status（不含 Token 的状态摘要）
{ "state": "synced", "lastSyncAt": "2026-12-27T…", "lastTrigger": "timer",
  "lastSummary": { "pulled": 1, "pushed": 1, "conflicts": 0, "resynced": false },
  "stats": { "initialized": true, "recordCount": 1, "tombstoneCount": 0,
    "pendingCount": 0, "failedCount": 0, "cursorSince": 12 },
  "lastError": null, "conflictCopies": [], "lastConflict": null,
  "timerTriggerCount": 3, "lastTimerTriggerAt": "2026-12-27T…", "updatedAt": "…" }

// dataroost:github-releases-download:state（SDK 保留状态：records / outbox / cursors / meta）
```

缓存没有过期时间：数据会一直显示，直到你点「刷新」「刷新全部」或「刷新版本列表」。令牌以明文保存在这份
本地存储中（只有本扩展能读），只会作为 `Authorization` 头发送给 `api.github.com`。

迁移策略（`src/shared/storage/document-store.ts`）：读取时先看 `version`；低于当前版本就按
`migrations` 中注册的迁移函数逐版升级；缺失或校验失败的数据回退为默认文档并写回修复；版本高于当前版本
（即旧扩展读到新数据）时不猜测含义，同样回退默认文档。

当前 schema 版本为 **2**：1 → 2 时 `projects` 的每个项目补上 `pattern: null`（升级后读到的旧项目默认显示
全部文件），`releaseCache` 与 `auth` 的结构未变、只随版本号升级。迁移在读取时进行，下一次写入时以新版本
落盘。用旧版本扩展读取 v2 数据会回退为默认文档（即重置），这是版本高于当前版本时的既定行为。

清除数据：在扩展管理页移除扩展即清除全部本地数据；在选项页移除单个项目会同时删除它的版本缓存。

## 错误与边界行为

| 情况                                    | 行为                                                                                      |
| --------------------------------------- | ----------------------------------------------------------------------------------------- |
| 网络不可用 / 请求超时（20 秒）          | 项目卡片显示「无法连接 GitHub」或「连接 GitHub 超时」，并保留下方已保存的数据             |
| 仓库不存在、或没有正式发布的版本（404） | 显示「未找到该仓库，或它还没有正式发布的版本」，不显示空的文件列表                        |
| 匿名额度用尽（403/429）                 | 显示「GitHub 匿名调用额度已用完」与恢复时间；批量刷新在第一个限流处停止，其余项目保留缓存 |
| 存储读写失败                            | 显示「扩展本地数据读写失败」；写入失败不会破坏已存数据（先校验再写入）                    |
| 首次安装 / 空列表                       | 显示空状态与添加表单，不发起任何 GitHub 请求                                              |
| 扩展更新                                | 读取时按 `version` 校验与迁移（见上）                                                     |
| 打开新标签页失败                        | 显示「无法开始下载」，不留下不完整的状态                                                  |
| 令牌无效或过期（401）                   | 显示「GitHub 令牌无效或已过期」，提示到选项页更新或清除；不会悄悄改回匿名重试             |
| 弹窗在刷新请求期间被关闭                | 该次请求可能完成也可能中止；数据保持上次保存的状态，重新打开后再点「刷新」即可            |

关键路径没有未捕获的异常：请求、存储与消息错误都被转换为带稳定错误码的 `AppError` 并显示为中文提示；
页面顶层还有错误边界，浏览器 API 缺失时显示说明而不是空白页。

## 假设

1. 项目名是当前目录名 `ext-github-download`，npm 包名与发布 zip 文件名沿用项目名；manifest 的 `name`
   是扩展显示名称「GitHub Releases 下载」（18 个字符，超过 `short_name` 的 12 字符上限，因此不设置
   `short_name`）。
2. 「最新版本」指 GitHub `GET /repos/{owner}/{repo}/releases/latest` 返回的发布（GitHub 标记的 latest），
   draft 不显示；版本选择器显示最近 100 个已发布版本。
3. 可下载内容 = 发布中的全部 asset；发布没有 asset 时，提供 GitHub 生成的源码 zip / tar.gz。
4. 「下载」= 在新标签页中打开下载地址，由浏览器完成；扩展不跟踪进度、不读写本地文件。
5. 项目去重忽略大小写；项目顺序由选项页的拖动排序决定并保存在项目列表中；移除项目放在选项页，避免弹窗误删。
6. 数据保存后一直显示，直到你点「刷新」「刷新全部」或「刷新版本列表」；没有后台自动刷新，也没有 TTL。
7. 令牌是可选的：配置后以该令牌的身份请求，未配置则匿名请求；扩展不会自动在两者之间降级。
8. 下载使用当前显示的数据，不在点击时重新向 GitHub 确认。
9. 匹配规则只匹配**文件名**（按钮上的文字，源码包为 `<repo>-<tag>.zip` / `.tar.gz`），不匹配版本号、不匹配
   发布说明；不区分大小写，不支持内联标志（如 `(?i)`），最长 200 字符；留空即不筛选。
10. 界面与文档使用中文；仅支持桌面 Chromium 系浏览器。
11. DataRoost 同步使用 `doc` 集合中的单条 `projects-main` 记录承载整份项目文档（与本地 `projects` 键同构），
    保持项目顺序与匹配规则；多端同时修改同一记录时按 SDK 约定生成 `projects-main~conflict~…` 冲突副本并提示。
12. DataRoost 默认常驻授权 `http://127.0.0.1:8654/*`；其他 http/https 地址通过 `optional_host_permissions`
    由用户在选项页授权具体 origin。同步间隔只接受下拉列表中的 1、5、15、30、60、120、360、480、1440 分钟，
    由后台 `chrome.alarms` 驱动；旧配置中的其他值会保留并提示重新选择。GitHub 令牌与 Release 缓存不参与同步。

## 待确认与已知限制

**待确认**

1. **是否需要内容脚本**（例如在 GitHub 页面上加「下载」按钮）。需要 host 权限，且不在最初的功能描述里，
   因此未实现。
2. **是否需要下载进度/历史。** 已按你的要求移除扩展管理下载；如以后需要，需要可选的 `downloads` 权限与
   额外的记录存储。
3. **图标**是从 `assets/icon.svg` 生成的功能性图标，是否需要换成正式设计。
4. **仅构建期传递依赖的许可证**（`lightningcss` MPL-2.0、`minimatch` BlueOak-1.0.0）不在允许清单内，
   它们不会进入扩展产物；如果需要严格到「依赖树里也不能出现」，需要换构建/工具版本，请确认。
5. **DataRoost 真实 Chrome 联调**：后台同步逻辑已用构建产物与临时真实 DataRoost 实例（隔离临时数据目录）验证
   首次合并、策略待确认、本地变更推送、远端拉取、离线 outbox、冲突副本、周期 alarm 与断开清理；仍需要在真实
   Chrome 加载 `dist/` 并配置管理员创建的正式 Token，完成页面交互、断网 UI 与 401 重新配置的浏览器实测。

**已知限制**

- 仅支持 Chromium 系的 Manifest V3 浏览器；Firefox 的 MV3 权限与 API 差异未适配。
- 匿名请求每小时 60 次（`304 Not Modified` 也计入，实测）；配置令牌后按令牌计（每小时 5000 次）。
- 令牌以明文保存在扩展本地存储中：请使用只读、可随时吊销的 fine-grained token，不要授予写权限。
- 版本列表只有最近 100 个发布；更早的版本请到 GitHub 发布页。
- 无 asset 的发布，我们生成的标签是 `<repo>-<tag>.zip`，而 GitHub 实际给出的文件名可能去掉 tag 的
  `v` 前缀（实测 `clsx-v2.1.1.zip` → `clsx-2.1.1.zip`），不影响下载。
- 下载完成后由浏览器显示下载项；扩展不显示进度，也不提供取消入口。
- 匹配规则是你自己写的正则，在文件名的长度（≤ 255 字符）上执行；请不要写 `(a+)+$` 这类嵌套量词，
  否则遇到长文件名时弹窗可能长时间无响应（浏览器无法中断正则匹配）。
- 扩展没有内容脚本；GitHub 请求与下载都在弹窗/选项页内完成，页面关闭即停止。后台 Service Worker 只在配置 DataRoost 后用于项目列表同步与 alarm 调度。
- DataRoost Token 与 GitHub 令牌一样以明文保存在 `chrome.storage.local` 的独立配置项中（仅本扩展可读），请使用独立、可随时吊销的 Token，不要授予多余集合权限。
- 下载镜像源为第三方服务，镜像只拼接 GitHub 下载链接（Release 附件与源码包），不会代理 GitHub API；镜像可能不可用、限速或改变文件内容，请使用可信镜像源并自行校验下载文件。下载设置只保存在本地，不参与 DataRoost 同步。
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

流水线已在远端实际运行：分支与 `v1.0.0` 的 tag 构建通过并发布了 Release。发新版本时按清单升级
`manifest.json`、`package.json`、`CHANGELOG.md` 三处版本号，提交后推一个 `v<版本>` tag 即可
（Release 会自动附上该版本的 zip）。

## 贡献与安全问题

- 参与开发：见 [CONTRIBUTING.md](CONTRIBUTING.md)；行为准则见 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。
- 安全问题：请勿开公开 issue，按 [SECURITY.md](SECURITY.md) 私密报告。
- 许可证与第三方声明：[LICENSE](LICENSE)、[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 更新日志

见 [CHANGELOG.md](CHANGELOG.md)（Keep a Changelog 格式，版本号与 manifest 一致）。

## 许可证

[MIT](LICENSE) © 2026 Hopetree
