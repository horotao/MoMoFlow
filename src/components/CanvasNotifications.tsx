import { useCallback, useMemo, type ReactNode } from 'react';
import { CanvasNotificationsContext, nodeNoticeId, type CanvasNotice } from './CanvasNotificationsContext';
import { AnimatedToastStack, type ToastInput } from './ui/AnimatedToastStack';
import { TOAST_TOKENS } from './ui/toastTokens';
import { useAnimatedToastStack } from './ui/useAnimatedToastStack';

type BuiltInNoticeKind = Exclude<CanvasNotice['kind'], 'custom' | 'node-notice'>;

const noticeAppearance = {
  'model-run': { title: '无法运行模型', variant: 'basic', status: 'error' },
  'model-markup': { title: '当前模型不支持标注', variant: 'basic', status: 'error' },
  'model-retry': { title: '无法重试任务', variant: 'basic', status: 'error' },
  'selection-run': { title: '无法运行所选节点', variant: 'basic', status: 'error' },
  'save-failed': { title: '画布保存失败', variant: 'basic', status: 'error', duration: 0 },
  'media-import': { title: '媒体导入失败', variant: 'basic', status: 'error', duration: 0 },
  'node-paste': { title: '粘贴节点失败', variant: 'basic', status: 'error', duration: 0 },
  'node-copy': { title: '复制节点失败', variant: 'basic', status: 'error', duration: 0 },
  'node-copy-png': { title: '复制 PNG 失败', variant: 'basic', status: 'error', duration: 0 },
  'node-download': { title: '下载失败', variant: 'basic', status: 'error', duration: 0 },
  'tag-download': { title: '颜色标记下载提示', variant: 'basic', status: 'info', duration: 0 },
  'viewport-recovery': {
    title: '画布内容已移出视野',
    variant: 'viewport',
    status: 'info',
    duration: 0,
    dismissible: false,
    independent: true,
  },
} satisfies Record<BuiltInNoticeKind, ToastInput>;

const labels = { dismiss: '关闭通知', region: '画布通知' };

export function CanvasNotificationsProvider({ children }: { children: ReactNode }) {
  const { toasts, showToast, updateToast, dismissToast, dismissByPrefix, pause, resume } =
    useAnimatedToastStack({ limit: TOAST_TOKENS.queue.maxVisible });

  const show = useCallback(
    (notice: CanvasNotice): string => {
      if (notice.kind === 'custom') {
        return showToast(notice.toast);
      }
      if (notice.kind === 'node-notice') {
        return showToast({
          id: nodeNoticeId(notice.key),
          variant: 'basic',
          title: notice.title,
          description: notice.description,
          status: notice.status ?? 'error',
          duration: notice.duration ?? 0,
        });
      }

      const id =
        notice.kind === 'selection-run'
          ? `selection-run:${notice.key ?? ''}`
          : notice.kind;
      const toast: ToastInput = { ...noticeAppearance[notice.kind], id };

      if ('description' in notice) toast.description = notice.description;
      if (notice.kind === 'tag-download') toast.status = notice.status;
      if (notice.kind === 'node-download' && notice.isImage) toast.title = '下载图片失败';
      if (notice.kind === 'save-failed') {
        toast.actions = [
          { label: '稍后', onClick: () => dismissToast('save-failed') },
          { label: '重试保存', onClick: notice.retry },
        ];
      }
      if (notice.kind === 'viewport-recovery') {
        toast.actions = [
          { label: '重置视图', onClick: notice.reset },
          { label: '适应画布', onClick: notice.fit, emphasis: 'primary' },
        ];
      }
      return showToast(toast);
    },
    [dismissToast, showToast],
  );

  const actions = useMemo(
    () => ({ show, update: updateToast, dismiss: dismissToast, dismissByPrefix }),
    [show, updateToast, dismissToast, dismissByPrefix],
  );

  return (
    <CanvasNotificationsContext.Provider value={actions}>
      {children}
      <AnimatedToastStack
        className="canvas-notification-stack"
        toasts={toasts}
        position="top-center"
        placement="fixed"
        maxVisible={TOAST_TOKENS.queue.maxVisible}
        onDismiss={dismissToast}
        onPause={pause}
        onResume={resume}
        labels={labels}
      />
    </CanvasNotificationsContext.Provider>
  );
}
