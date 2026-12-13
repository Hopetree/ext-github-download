import type { AppError } from '../errors';
import { describeError } from './error-text';

interface ErrorNoticeProps {
  readonly error: AppError;
  /** Extra line shown after the generic explanation, e.g. what was kept or what to do next. */
  readonly note?: string;
}

export function ErrorNotice({ error, note }: ErrorNoticeProps) {
  const text = describeError(error);
  return (
    <div class="notice notice-error" role="alert">
      <p class="notice-title">{text.title}</p>
      {text.detail ? <p class="notice-detail">{text.detail}</p> : null}
      {note ? <p class="notice-detail">{note}</p> : null}
    </div>
  );
}
