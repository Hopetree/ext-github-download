# 安全策略

## 支持范围

只有最新发布版本（`manifest.json` 中的版本）会收到安全修复。请在报告中写明扩展版本与浏览器版本
（`chrome://version`）。

## 报告安全问题

请不要在公开 issue 中披露安全问题或任何凭据。请通过仓库的 **Security → Report a vulnerability**
私密报告；仓库尚未公开时，请直接联系维护者，并避免在公开渠道贴出复现细节、令牌或私有仓库名。

报告时请附上：受影响版本、复现步骤、影响（例如能否读取或篡改数据、能否触发网络请求），以及你建议的
修复方向（如果有）。我们会在确认问题后说明修复计划。

## 安全模型

- **无远程代码**：所有脚本都打包进扩展，不加载远程脚本，不使用 `eval`/`new Function`；`npm run build`
  会扫描产物，命中即失败。
- **无内置凭据**：不内置任何密钥或令牌；GitHub 令牌与 DataRoost Token 均由用户在选项页填写。
- **无遥测**：不收集、不上报使用数据。
- **最小权限**：申请 `storage`（保存项目、缓存与 DataRoost 配置/状态）、`alarms`（DataRoost 周期同步）
  与常驻默认 host 权限 `http://127.0.0.1:8654/*`；`optional_host_permissions` 仅声明
  `http://*/*` 与 `https://*/*` 作为可选范围，仅当用户在选项页填写非默认地址并通过
  `chrome.permissions.request` 授权具体 origin 后生效，未授权前后台不发起同步请求。GitHub API 通过 CORS
  允许跨域调用，`chrome.tabs.create` 不需要权限。
- **受限的网络请求**：GitHub 请求只发往 `https://api.github.com`（固定 API 版本），下载只打开
  `https://github.com` 文件地址；DataRoost 同步请求只发往配置且已授权的 DataRoost 来源 `/api/v1/*`，
  不访问管理 API。打开新标签页前会校验 URL 的协议、主机、端口与凭据。
- **可选的只读 GitHub 令牌**：你可以配置一个 GitHub 个人访问令牌来使用自己的额度（每小时 5000 次）。令牌以明文
  保存在 `chrome.storage.local`（仅本扩展可读，不参与 DataRoost 同步），只会作为 `Authorization` 头发送给
  `api.github.com`；保存前用 `GET /user` 验证一次，界面只显示末尾 4 个字符，不会写入日志。建议使用只读、
  无写权限的 fine-grained token，并在不再需要时吊销。
- **可选的 DataRoost Token**：以明文保存在 `chrome.storage.local` 的独立配置项
  `github-releases-download:dataroost-config` 中（状态摘要与日志不包含 Token），只作为 `Authorization` 头发送给
  配置且已授权的 DataRoost 来源。同步内容仅为项目列表（仓库、顺序与匹配规则），不包含 GitHub 令牌、Release 缓存或连接配置。
- **本地数据**：未配置 DataRoost 时，项目列表、版本缓存与令牌只保存在 `chrome.storage.local`，不上传到任何服务器；配置 DataRoost 后仅项目列表会同步到该集合，删除扩展即清除本地数据。权限被拒绝或撤销时同步降级暂停，不影响本地功能。
- **下载**：下载由浏览器在新标签页中完成，扩展不读写本地文件、不接触下载内容。

## 已知风险与边界

- 匿名 GitHub API 每小时 60 次（`304 Not Modified` 也计入），额度耗尽时扩展显示恢复时间并继续使用已保存的数据。
- 配置令牌后，任何能读取该扩展存储或篡改扩展构建的攻击者都可能拿到令牌；这是所有保存凭据的扩展共同的信任边界。
- 扩展对 GitHub 返回的数据做结构与 URL 校验，但无法校验发布内容本身的安全性；下载的文件请自行确认来源。
