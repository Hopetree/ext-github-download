import type { AppError } from '../errors';
import { formatTime } from './format';

export interface ErrorText {
  readonly title: string;
  readonly detail?: string;
}

/** User facing Chinese text for every error code the extension can report. */
export function describeError(error: AppError): ErrorText {
  const status = typeof error.details.status === 'number' ? error.details.status : null;
  const resetAt = typeof error.details.resetAt === 'number' ? error.details.resetAt : null;

  switch (error.code) {
    case 'INVALID_INPUT':
      return {
        title: '无法识别的项目地址',
        detail: '请输入 owner/repo 或 https://github.com/owner/repo。',
      };
    case 'NOT_FOUND':
      return {
        title: '未找到该仓库，或它还没有正式发布的版本',
        detail: '如果它是私有仓库，请先在选项页配置有权限的令牌。',
      };
    case 'NO_RELEASES':
      return { title: '该仓库还没有发布版本' };
    case 'RATE_LIMITED':
      return {
        title: 'GitHub 匿名调用额度已用完',
        detail: `未登录时每个 IP 每小时可调用 60 次${
          resetAt === null ? '' : `，预计 ${formatTime(resetAt)} 恢复`
        }。在此之前显示的是已缓存的数据。`,
      };
    case 'FORBIDDEN':
      return { title: 'GitHub 拒绝了该请求', detail: withStatus(status) };
    case 'HTTP_ERROR':
      return { title: 'GitHub API 请求失败', detail: withStatus(status) };
    case 'NETWORK':
      return error.details.timeout === 'true'
        ? { title: '连接 GitHub 超时', detail: '请检查网络后重试。' }
        : { title: '无法连接 GitHub', detail: '请检查网络后重试。' };
    case 'BAD_RESPONSE':
      return { title: 'GitHub 返回了无法识别的数据' };
    case 'STORAGE':
      return {
        title: '扩展本地数据读写失败',
        detail: '请在扩展管理页重新加载扩展后重试。',
      };
    case 'UNAUTHORIZED':
      return {
        title: 'GitHub 令牌无效或已过期',
        detail: '请在选项页更新或清除令牌。',
      };
    case 'DOWNLOAD_FAILED':
      return { title: '无法开始下载', detail: '请直接在 GitHub 的发布页下载。' };
    case 'UNKNOWN':
      return { title: '发生未知错误', detail: error.message };
  }
}

function withStatus(status: number | null): string | undefined {
  return status === null ? undefined : `HTTP ${status}`;
}
