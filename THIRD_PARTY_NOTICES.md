# 第三方许可声明

本项目以 MIT 许可发布（见 [LICENSE](LICENSE)）。下面是它所使用的第三方软件及其许可证。

## 随扩展一同发布的依赖

这些依赖会被打包进 `dist/`，随扩展一起分发。全部为 MIT：

| 包                                                         | 版本   | 许可证 | 用途                              |
| ---------------------------------------------------------- | ------ | ------ | --------------------------------- |
| [preact](https://github.com/preactjs/preact)               | 11.3.0 | MIT    | 弹窗与选项页的 UI                 |
| [valibot](https://valibot.dev)                             | 1.6.0  | MIT    | GitHub 响应与存储文档的运行时校验 |
| [p-limit](https://github.com/sindresorhus/p-limit)         | 7.3.3  | MIT    | 串行化存储的读-改-写              |
| [yocto-queue](https://github.com/sindresorhus/yocto-queue) | 1.2.2  | MIT    | `p-limit` 的依赖                  |

## 仅在开发与构建时使用、不随扩展发布的依赖

完整清单见 `package.json` 与 `package-lock.json`；其中需要特别说明许可证的：

- **TypeScript 6.0.3 — Apache-2.0**。仅用于类型检查，不进入 `dist/`。其许可证全文见安装后的
  `node_modules/typescript/LICENSE.txt`，第三方代码声明见 `node_modules/typescript/ThirdPartyNoticeText.txt`
  （该包没有单独的 `NOTICE` 文件）。按 Apache-2.0 的要求，上述文件随依赖一同保留在开发环境中；本文件
  作为仓库层面的声明。
- **lightningcss 1.33.0（及其平台二进制）— MPL-2.0**，Vite 的构建期 CSS 处理依赖。
- **minimatch 11 / @isaacs/nonrecursive-glob-match — BlueOak-1.0.0**，ESLint 的构建期依赖。

以上两项只作为构建工具运行，其代码不会被复制进扩展产物；如对这类传递依赖有更严格的许可证要求，请在
issue 中提出。
