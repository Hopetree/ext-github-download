# 贡献指南

感谢你想改进 ext-github-download。这个项目刻意保持小：一个弹窗、一个选项页、一层共享逻辑，
以及只在配置 DataRoost 同步时工作的 Service Worker；没有内容脚本、没有远程服务。

## 开发环境

- Node.js **26.15.0**（以 `.nvmrc` 为准；`npm` 的 `engine-strict=true`，版本不符会直接失败）。
- 依赖安装：`npm ci`（锁文件入库；新增或升级依赖请用 `npm install <包>@<精确版本>`，
  `.npmrc` 已设置 `save-exact=true`）。

## 常用命令

| 命令                                      | 作用                                                          |
| ----------------------------------------- | ------------------------------------------------------------- |
| `npm run watch`                           | 开发构建并监听源码变化                                        |
| `npm run build`                           | 生产构建 + 产物自检，输出 `dist/`                             |
| `npm run typecheck`                       | 应用代码与构建脚本的类型检查                                  |
| `npm run lint`                            | ESLint（类型感知规则），零警告                                |
| `npm run format` / `npm run format:check` | Prettier 写入 / 检查                                          |
| `npm test` / `npm run test:watch`         | Vitest 单测（运行 / 监听）                                    |
| `npm run zip`                             | 把 `dist/` 打包成 `artifacts/ext-github-download-v<版本>.zip` |
| `npm run check:metadata`                  | 校验项目名、显示名与版本在各处一致（含 tag）                  |

## 版本与提交规范

- 任何涉及插件代码/扩展产物的改动（非纯文档改动）都必须同步升级插件版本（`public/manifest.json`、
  `package.json`、`package-lock.json` 与 `CHANGELOG.md` 保持一致）并提交代码。
- 仅在明确要求发版或推送 tag 时创建并推送新的 `v<版本>` tag；日常改动只提交代码，不创建或推送 tag。

## 开发流程

1. `npm ci && npm run build`。
2. 打开 `chrome://extensions`，开启开发者模式，「加载已解压的扩展程序」选择 `dist/`。
3. 修改源码时运行 `npm run watch`；构建完成后在扩展管理页点「重新加载」，再重新打开弹窗。
4. 提交前跑 `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build`。

## 代码约定

- TypeScript 严格模式；公共模块导出必须有类型和注释；不留死代码与调试输出（确实需要的诊断信息用
  `console.warn`/`console.error`）。
- 核心逻辑（解析、版本选择、存储文档、错误分类、打包规则）必须有单元测试；纯 UI 改动请在 PR 里写清
  手动验证步骤。
- 命名：文件 kebab-case；函数与变量 camelCase；类型 PascalCase。
- 提交信息使用 [Conventional Commits](https://www.conventionalcommits.org/zh-hans/)：
  `feat: …`、`fix: …`、`docs: …`、`refactor: …`、`test: …`、`chore: …`。依赖升级单独一个提交。

## 依赖政策

- 只接受 MIT / Apache-2.0 / BSD / ISC 许可的依赖；GPL / AGPL / SSPL 或许可证不明的依赖不引入。
  Apache-2.0 依赖在 README 的依赖表中标注，并更新 `THIRD_PARTY_NOTICES.md`。
- 能用维护良好的开源库就不要自研；确需自研请在 PR 中写明判据（许可证、体积、MV3/CSP 限制、维护状态）。
- 不为「以后可能用得上」预装依赖。

## 安全与权限

- 不得引入远程代码、`eval`、`new Function` 或违反扩展 CSP 的写法（`npm run build` 会检查产物）。
- 不得内置任何密钥或令牌，不得发送遥测，不得请求与功能无关的网络地址。
- 扩大权限（包括 host 权限）需要先在 issue 中讨论；当前扩展仅使用 `storage`、`alarms` 与默认 DataRoost 来源 `http://127.0.0.1:8654/*` 的 host 权限。

## 报告问题

- 功能缺陷与建议：使用仓库的 issue 模板。
- 安全问题：**不要**开公开 issue，请按 [SECURITY.md](SECURITY.md) 私密报告。

参与本项目即表示你同意遵守 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。
