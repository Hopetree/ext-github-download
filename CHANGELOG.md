# ext-github-download 更新日志

本项目采用 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 的格式，版本号遵循
[语义化版本](https://semver.org/lang/zh-CN/)。版本号以 `public/manifest.json` 为准。

## [Unreleased]

## [1.0.0] - 2026-12-13

### 新增

- 集中管理 GitHub 项目：在弹窗或选项页输入 `owner/repo` 或 GitHub 仓库地址即可添加，项目列表保存在
  `chrome.storage.local`，重开浏览器后仍在。
- 每个项目显示 GitHub 标记为 latest 的发布：版本号、发布日期与全部可下载文件；没有上传附件的发布给出
  GitHub 生成的源码包（zip 与 tar.gz）。
- 「选择版本」列出最近的 100 个发布，展开任一版本即可下载其中的文件。
- 一键下载：在后台标签页中打开文件的下载地址，由浏览器完成下载，不需要 `downloads` 权限。
- 下载「最新版本」前会重新向 GitHub 确认一次；若发布已更新，自动对应到新版本中的同类文件，无法对应时提示
  重新选择，而不是下载已经过期的版本。
- 版本缓存：30 分钟内不重复请求 GitHub；打开弹窗或展开版本列表时才会刷新过期缓存，并遵守匿名接口每小时
  60 次的限制（额度用尽时显示恢复时间，继续使用已缓存的数据）。
- 选项页可移除项目，同时清理该项目的版本缓存。

### 说明

- Manifest V3，仅申请 `storage` 一个权限，不申请任何 host 权限，安装时没有权限警告。
- 无远程代码、无 `eval`/`new Function`、无遥测，网络请求只发往 `api.github.com` 与 `github.com`。
