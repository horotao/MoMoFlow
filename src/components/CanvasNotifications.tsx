import { useCallback, useMemo, type ReactNode } from 'react';
import { CanvasNotificationsContext, type CanvasNotice } from './CanvasNotificationsContext';
import { AnimatedToastStack, type ToastInput } from './ui/beui-toast-stack/animated-toast-stack';
import { useAnimatedToastStack } from './ui/beui-toast-stack/use-animated-toast-stack';
import './canvas-notifications.css';

const noticeAppearance = {
  'model-run': { title: '无法运行模型', status: 'error' },
  'model-markup': { title: '当前模型不支持标注', status: 'error' },
  'model-retry': { title: '无法重试任务', status: 'error' },
  'save-failed': { title: '画布保存失败', status: 'error', duration: 0 },
  saved: { title: '画布已保存', description: '已保存到此浏览器。', status: 'success' },
  'media-import': { title: '媒体导入失败', status: 'error', duration: 0 },
  'node-paste': { title: '粘贴节点失败', status: 'error', duration: 0 },
  'tag-download': { title: '颜色标记下载提示', status: 'info', duration: 0 },
} satisfies Record<CanvasNotice['kind'], ToastInput>;

const stackLimit = Object.keys(noticeAppearance).length;
const labels = { dismiss: '关闭通知', region: '画布通知', more: '还有 {count} 条通知' };
const classNames = {
  surface: 'canvas-notification-surface',
  item: 'canvas-notification-row',
  description: 'line-clamp-none wrap-anywhere',
  action: 'canvas-notification-action',
};

function noticeId(kind: CanvasNotice['kind']) {
  // Success replaces the save failure in place, including its action buttons.
  return kind === 'saved' ? 'save-failed' : kind;
}

export function CanvasNotificationsProvider({ children }: { children: ReactNode }) {
  const { toasts, showToast, dismissToast, pause, resume } = useAnimatedToastStack({ limit: stackLimit });
  const dismiss = useCallback((kind: CanvasNotice['kind']) => dismissToast(noticeId(kind)), [dismissToast]);
  const show = useCallback((notice: CanvasNotice) => {
    const toast: ToastInput = { ...noticeAppearance[notice.kind], id: noticeId(notice.kind) };
    if ('description' in notice) toast.description = notice.description;
    if (notice.kind === 'tag-download') toast.status = notice.status;
    if (notice.kind === 'save-failed') {
      toast.action = { label: '重试保存', onClick: notice.retry };
      toast.secondaryAction = { label: '稍后', onClick: () => dismiss('save-failed') };
    }
    showToast(toast);
  }, [dismiss, showToast]);
  const actions = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return <CanvasNotificationsContext.Provider value={actions}>
    {children}
    <AnimatedToastStack className="canvas-notification-stack" toasts={toasts} position="top-center" placement="fixed"
      maxVisible={stackLimit} onDismiss={dismissToast} onPause={pause} onResume={resume}
      labels={labels} classNames={classNames} />
  </CanvasNotificationsContext.Provider>;
}
