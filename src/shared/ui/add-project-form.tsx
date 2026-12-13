import { useRef, useState } from 'preact/hooks';
import type { TargetedSubmitEvent } from 'preact';
import { AppError } from '../errors';
import { parseRepoInput } from '../github/repo-input';
import type { Project } from '../storage/projects-repository';
import { projectFullName } from '../storage/projects-repository';
import { ErrorNotice } from './error-notice';
import { describeError } from './error-text';
import { useServices } from './services';

interface AddProjectFormProps {
  readonly onAdded: (project: Project) => void;
  /** Called instead when the project is already in the list. */
  readonly onDuplicate?: (project: Project) => void;
}

/** Text field that turns `owner/repo` or a github.com URL into a project. */
export function AddProjectForm({ onAdded, onDuplicate }: AddProjectFormProps) {
  const services = useServices();
  const [value, setValue] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Saving takes a moment; a second submit (double click, Enter twice) must wait for it.
  const inFlight = useRef(false);
  const latestValue = useRef(value);
  latestValue.current = value;

  async function onSubmit(event: TargetedSubmitEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (inFlight.current) {
      return;
    }
    const submitted = value;
    const parsed = parseRepoInput(submitted);
    if (!parsed.ok) {
      setError(null);
      setHint(
        parsed.reason === 'empty'
          ? '请输入要添加的项目。'
          : (describeError(new AppError('INVALID_INPUT', 'unparsed input')).detail ?? null),
      );
      return;
    }
    setHint(null);
    setError(null);
    inFlight.current = true;
    setSubmitting(true);
    try {
      const result = await services.projects.add(parsed.repo);
      if (result.ok) {
        // Keep what was typed while this project was being saved.
        if (latestValue.current === submitted) {
          setValue('');
        }
        onAdded(result.project);
      } else {
        onDuplicate?.(result.project);
        setHint(`${projectFullName(result.project)} 已经在列表中。`);
      }
    } catch (caught) {
      setError(AppError.from(caught));
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <form class="add-project" aria-busy={submitting} onSubmit={(event) => void onSubmit(event)}>
      <div class="add-project-row">
        <label class="visually-hidden" for="add-project-input">
          GitHub 项目
        </label>
        <input
          id="add-project-input"
          value={value}
          onInput={(event) => setValue(event.currentTarget.value)}
          placeholder="owner/repo 或 https://github.com/owner/repo"
          autocomplete="off"
          spellcheck={false}
        />
        <button type="submit" disabled={submitting}>
          添加
        </button>
      </div>
      {hint ? (
        <p class="hint" role="status">
          {hint}
        </p>
      ) : null}
      {error ? <ErrorNotice error={error} /> : null}
    </form>
  );
}
