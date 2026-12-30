import { useEffect, useState } from 'preact/hooks';
import type { TargetedSubmitEvent } from 'preact';
import { STORAGE_KEYS } from '../shared/constants';
import {
  DOWNLOAD_MIRROR_PRESETS,
  DOWNLOAD_MIRROR_URL_PLACEHOLDER,
  validateMirrorTemplate,
} from '../shared/github/download-mirror';
import { ErrorNotice } from '../shared/ui/error-notice';
import { CustomSelect } from '../shared/ui/select';
import { useServices } from '../shared/ui/services';
import { useStored } from '../shared/ui/use-stored';

const MIRROR_NONE = 'none';
const MIRROR_CUSTOM = 'custom';

const MIRROR_OPTIONS = [
  { value: MIRROR_NONE, label: '不使用镜像（直连 GitHub）' },
  ...DOWNLOAD_MIRROR_PRESETS.map((preset) => ({
    value: preset.id,
    label: preset.label,
  })),
  { value: MIRROR_CUSTOM, label: '自定义镜像源' },
];

export function DownloadSettingsPanel() {
  const services = useServices();
  const settings = useStored(
    () => services.downloadSettings.get(),
    [{ storage: services.local, key: STORAGE_KEYS.downloadSettings }],
  );
  const [choice, setChoice] = useState(MIRROR_NONE);
  const [customTemplate, setCustomTemplate] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!settings.value || dirty) {
      return;
    }
    const template = settings.value.mirrorTemplate;
    if (template === null) {
      setChoice(MIRROR_NONE);
      setCustomTemplate('');
      return;
    }
    const preset = DOWNLOAD_MIRROR_PRESETS.find((item) => item.template === template);
    if (preset) {
      setChoice(preset.id);
      setCustomTemplate('');
    } else {
      setChoice(MIRROR_CUSTOM);
      setCustomTemplate(template);
    }
  }, [settings.value, dirty]);

  async function onSubmit(event: TargetedSubmitEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (saving) {
      return;
    }
    setError(null);
    setMessage(null);
    let template: string | null = null;
    if (choice === MIRROR_CUSTOM) {
      const check = validateMirrorTemplate(customTemplate);
      if (!check.ok) {
        setError(check.message);
        return;
      }
      template = check.template;
    } else if (choice !== MIRROR_NONE) {
      const preset = DOWNLOAD_MIRROR_PRESETS.find((item) => item.id === choice);
      if (!preset) {
        setError('请选择有效的镜像源。');
        return;
      }
      template = preset.template;
    }
    setSaving(true);
    try {
      await services.downloadSettings.setMirrorTemplate(template);
      setDirty(false);
      setMessage('下载设置已保存。');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '保存下载设置失败。');
    } finally {
      setSaving(false);
    }
  }

  const currentSaved = settings.value?.mirrorTemplate ?? null;

  return (
    <section class="panel">
      <h2>下载设置</h2>
      <p class="muted">
        下载 Release 包时可选用 GitHub 镜像源加速；默认直连 GitHub。镜像只作用于下载链接 （Release
        附件与源码包），API 请求仍直连 github.com。镜像为第三方服务，可能不可用或改变文件内容，
        请使用可信来源并自行校验文件。
      </p>
      {settings.error ? <ErrorNotice error={settings.error} /> : null}
      {settings.value ? (
        <p class="muted">
          当前保存：{currentSaved === null ? '直连 GitHub（不使用镜像）' : currentSaved}
        </p>
      ) : settings.error ? null : (
        <p class="muted">正在读取下载设置…</p>
      )}
      <form class="sync-form" onSubmit={(event) => void onSubmit(event)}>
        <div class="sync-field">
          <label for="download-mirror">下载镜像源</label>
          <CustomSelect
            id="download-mirror"
            value={choice}
            options={MIRROR_OPTIONS}
            onChange={(value) => {
              setChoice(value);
              setDirty(true);
              setError(null);
              setMessage(null);
            }}
          />
        </div>
        {choice === MIRROR_CUSTOM ? (
          <div class="sync-field">
            <label for="download-mirror-custom">自定义镜像模板</label>
            <input
              id="download-mirror-custom"
              value={customTemplate}
              onInput={(event) => {
                setCustomTemplate(event.currentTarget.value);
                setDirty(true);
                setError(null);
                setMessage(null);
              }}
              placeholder={`https://mirror.example/${DOWNLOAD_MIRROR_URL_PLACEHOLDER}`}
              autocomplete="off"
              spellcheck={false}
            />
            <span class="muted sync-hint">
              可填写镜像前缀（如 <code>https://mirror.example/</code>，会自动拼接完整 GitHub
              下载地址），或包含 <code>{DOWNLOAD_MIRROR_URL_PLACEHOLDER}</code> 的模板（如{' '}
              <code>https://mirror.example/?url={DOWNLOAD_MIRROR_URL_PLACEHOLDER}</code>
              ）；仅支持 http/https。
            </span>
          </div>
        ) : null}
        {error ? (
          <p class="sync-action-error" role="alert">
            {error}
          </p>
        ) : null}
        {message ? (
          <div class="notice notice-info" role="status">
            <p class="notice-detail">{message}</p>
          </div>
        ) : null}
        <div class="sync-actions">
          <button type="submit" class="primary" disabled={saving}>
            {saving ? '保存中…' : '保存下载设置'}
          </button>
        </div>
      </form>
    </section>
  );
}
