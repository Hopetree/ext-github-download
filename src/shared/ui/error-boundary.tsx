import type { ComponentChildren } from 'preact';
import { useErrorBoundary } from 'preact/hooks';

/**
 * Keeps a rendering failure from blanking the whole page: the error is shown together with
 * the way to recover instead of leaving an empty popup. Deliberately depends on nothing, so
 * it can also render when a context or service is missing.
 */
export function AppErrorBoundary({ children }: { readonly children: ComponentChildren }) {
  // Preact types the caught value as `any`; it is treated as unknown on purpose.
  const [error, resetError]: [unknown, () => void] = useErrorBoundary() as [unknown, () => void];
  if (!error) {
    return <>{children}</>;
  }
  return (
    <div class="fatal" role="alert">
      <p class="notice-title">界面出现异常</p>
      <p class="notice-detail">{describeThrown(error)}</p>
      <p class="notice-detail">请关闭后重新打开；若仍然失败，请在扩展管理页重新加载扩展。</p>
      <p class="actions">
        <button type="button" onClick={() => resetError()}>
          重试
        </button>
      </p>
    </div>
  );
}

function describeThrown(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return typeof error === 'string' ? error : '异常对象的类型无法识别。';
}
