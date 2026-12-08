import {
  AnimatePresence,
  motion,
  type PanInfo,
  useReducedMotion,
} from 'motion/react';
import {
  forwardRef,
  memo,
  type ReactNode,
  useEffect,
  useState,
} from 'react';
import { createPortal, flushSync } from 'react-dom';
import { cn } from '@/lib/utils';
import {
  partitionToasts,
  resolveToastMotion,
  TOAST_TOKENS,
  type ToastLayout,
  type ToastPosition,
  type ToastStatus,
  type ToastVariant,
} from './toastTokens';
import './animated-toast-stack.css';

export type {
  ToastLayout,
  ToastPosition,
  ToastStatus,
  ToastVariant,
} from './toastTokens';

export type AnimatedToastAction = {
  label: ReactNode;
  onClick: (toast: AnimatedToast) => void;
  /** 'primary' applies variant-specific primary styling (white in task, green in announcement, dark surface in viewport). */
  emphasis?: 'default' | 'primary';
  ariaLabel?: string;
};

export type AnimatedToast = {
  id: string;
  title: ReactNode;
  description?: ReactNode;
  /** FLORA group: 'basic' (A), 'task' (B), 'announcement' (C), 'viewport' (D). Default: 'basic'. */
  variant?: ToastVariant;
  status?: ToastStatus;
  /** Pass null to suppress the icon; omit to use the built-in FLORA status icon. */
  icon?: ReactNode | null;
  /** Task progress bar (variant='task'): 0..100 for known percentage, 'indeterminate' for empty track. */
  progress?: number | 'indeterminate';
  /** 'stacked' enables vertical card layout (Group C). */
  layout?: ToastLayout;
  /** Ordered action buttons (left to right). */
  actions?: AnimatedToastAction[];
  /** Legacy shorthand action; merged before secondaryAction when `actions` is omitted. */
  action?: AnimatedToastAction;
  /** Legacy shorthand secondary action. */
  secondaryAction?: AnimatedToastAction;
  /** Apply status-tinted surface on task/announcement variants. Defaults to true for task success/warning/error and announcement warning. */
  tinted?: boolean;
  /** Time before auto-dismiss in ms; 0 keeps it open. */
  duration?: number;
  /** Whether hovering the queue pauses this toast's timer. */
  pauseOnHover?: boolean;
  /** Allow dismissing (via upward swipe and/or close button). Default: true for non-viewport. */
  dismissible?: boolean;
  /** Render an explicit '×' close button. Default: true for persistent toasts without actions; false otherwise. */
  showCloseButton?: boolean;
  /** Exclude from the 5-item queue limit and queue hover-pause. Always true for variant='viewport'. */
  independent?: boolean;
  createdAt?: number;
};

export type ToastInput = Omit<AnimatedToast, 'id' | 'createdAt'> & {
  id?: string;
};

export type ToastClassNames = {
  root?: string;
  item?: string;
  surface?: string;
  iconWrap?: string;
  content?: string;
  title?: string;
  description?: string;
  action?: string;
  close?: string;
  progress?: string;
};

const animatedToastStackMessages = {
  dismiss: 'Dismiss toast',
  region: 'Notifications',
};

export type AnimatedToastStackMessages = typeof animatedToastStackMessages;

export interface AnimatedToastStackProps {
  toasts: AnimatedToast[];
  onDismiss?: (id: string) => void;
  position?: ToastPosition;
  placement?: 'static' | 'fixed' | 'absolute';
  fixed?: boolean;
  portal?: boolean;
  portalRoot?: Element | null;
  maxVisible?: number;
  className?: string;
  classNames?: ToastClassNames;
  icons?: Partial<Record<ToastStatus, ReactNode>>;
  renderToast?: (toast: AnimatedToast) => ReactNode;
  labels?: Partial<AnimatedToastStackMessages>;
  onPause?: () => void;
  onResume?: () => void;
}

const POSITION_CLASS: Record<ToastPosition, string> = {
  'top-left': 'inset-x-0 top-[var(--toast-top-offset)]',
  'top-center': 'inset-x-0 top-[var(--toast-top-offset)]',
  'top-right': 'inset-x-0 top-[var(--toast-top-offset)]',
  'bottom-left': 'inset-x-0 bottom-6',
  'bottom-center': 'inset-x-0 bottom-6',
  'bottom-right': 'inset-x-0 bottom-6',
};

function getAlignment(position: ToastPosition): 'start' | 'center' | 'end' {
  if (position.endsWith('left')) return 'start';
  if (position.endsWith('right')) return 'end';
  return 'center';
}

function resolveActions(toast: AnimatedToast): AnimatedToastAction[] {
  if (toast.actions) return toast.actions;
  const list: AnimatedToastAction[] = [];
  if (toast.action) list.push(toast.action);
  if (toast.secondaryAction) list.push(toast.secondaryAction);
  return list;
}

function isTintedSurface(variant: ToastVariant, status: ToastStatus, explicit?: boolean): boolean {
  if (typeof explicit === 'boolean') return explicit;
  if (variant === 'task') {
    return status === 'success' || status === 'warning' || status === 'error';
  }
  if (variant === 'announcement') {
    return status === 'warning';
  }
  return false;
}

function resolveIconTone(
  variant: ToastVariant,
  status: ToastStatus,
): 'neutral' | 'muted' | 'warning' | 'error' | 'success' {
  if (status === 'warning') return 'warning';
  if (status === 'error') return 'error';
  if (status === 'success') return variant === 'task' ? 'success' : 'neutral';
  if (status === 'target') return 'muted';
  if (status === 'loading') return 'neutral';
  return variant === 'basic' ? 'neutral' : 'muted';
}

function FloraToastIcon({
  variant,
  status,
  className,
}: {
  variant: ToastVariant;
  status: ToastStatus;
  className?: string;
}) {
  if (status === 'plain') return null;

  const tone = resolveIconTone(variant, status);
  const spinning = status === 'loading';

  let paths: ReactNode;
  if (status === 'success') {
    paths = variant === 'task' ? (
      <>
        <circle cx="12" cy="12" r="10" />
        <path d="m8 12 2.7 2.7L16 9" />
      </>
    ) : (
      <path d="M20 6 9 17l-5-5" />
    );
  } else if (status === 'warning') {
    paths = (
      <>
        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
        <path d="M12 9v4m0 4h.01" />
      </>
    );
  } else if (status === 'error') {
    paths = variant === 'task' ? (
      <>
        <circle cx="12" cy="12" r="10" />
        <path d="M12 9v4m0 4h.01" />
      </>
    ) : (
      <>
        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
        <path d="M12 9v4m0 4h.01" />
      </>
    );
  } else if (status === 'loading') {
    paths = <path d="M21 12a9 9 0 1 1-6.219-8.56" />;
  } else if (status === 'target') {
    paths = (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M2 12h4m12 0h4M12 2v4m0 12v4" />
      </>
    );
  } else {
    paths = (
      <>
        <circle cx="12" cy="12" r="10" />
        <path d="M12 16v-4m0-4h.01" />
      </>
    );
  }

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      data-tone={tone}
      className={cn('flora-toast-icon', spinning && 'flora-toast-spin', className)}
    >
      {paths}
    </svg>
  );
}

function shouldSwipeDismiss(info: PanInfo, fromBottom: boolean): boolean {
  const { swipeDismissOffsetPx, swipeDismissVelocityPx } = TOAST_TOKENS.motion;
  if (fromBottom) {
    return info.offset.y > swipeDismissOffsetPx || info.velocity.y > swipeDismissVelocityPx;
  }
  return info.offset.y < -swipeDismissOffsetPx || info.velocity.y < -swipeDismissVelocityPx;
}

export function AnimatedToastStack({
  toasts,
  onDismiss,
  position = 'top-center',
  placement,
  fixed = false,
  portal,
  portalRoot,
  maxVisible = TOAST_TOKENS.queue.maxVisible,
  className,
  classNames,
  icons,
  renderToast,
  labels,
  onPause,
  onResume,
}: AnimatedToastStackProps) {
  const messages = { ...animatedToastStackMessages, ...labels };
  const [portalTarget, setPortalTarget] = useState<Element | null>(null);
  const { independent, queued } = partitionToasts(toasts, maxVisible);
  const fromBottom = position.startsWith('bottom');
  const align = getAlignment(position);
  const resolvedPlacement = placement ?? (fixed ? 'fixed' : 'static');
  const shouldPortal = portal ?? resolvedPlacement === 'fixed';

  useEffect(() => {
    setPortalTarget(shouldPortal ? (portalRoot ?? document.body) : null);
  }, [portalRoot, shouldPortal]);

  // Top-anchored stacks show newest toast at the top; bottom-anchored stacks reverse via CSS.
  const orderedQueued = fromBottom ? queued : [...queued].reverse();

  useEffect(() => {
    if (orderedQueued.length === 0) onResume?.();
  }, [orderedQueued.length, onResume]);

  useEffect(() => () => onResume?.(), [onResume]);

  const stack = (
    <div
      role="region"
      aria-label={messages.region}
      data-position={position}
      data-bottom={fromBottom ? 'true' : undefined}
      data-align={align}
      className={cn(
        'flora-toast-stack',
        resolvedPlacement === 'fixed' && 'fixed z-[200]',
        resolvedPlacement === 'absolute' && 'absolute z-20',
        resolvedPlacement === 'static' && 'relative',
        resolvedPlacement !== 'static' && POSITION_CLASS[position],
        classNames?.root,
        className,
      )}
    >
      <div className="sr-only" aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => (
          <p key={toast.id}>
            {toast.title}
            {toast.description ? '. ' : null}
            {toast.description}
          </p>
        ))}
      </div>

      <ol
        className="flora-toast-group"
        data-toast-group="independent"
        data-has-sibling-gap={
          independent.length > 0 && orderedQueued.length > 0 ? 'true' : undefined
        }
      >
        <AnimatePresence initial mode="popLayout">
          {independent.map((toast) => (
            <ToastItem
              key={toast.id}
              toast={toast}
              fromBottom={fromBottom}
              onDismiss={onDismiss}
              classNames={classNames}
              icons={icons}
              renderToast={renderToast}
              dismissLabel={messages.dismiss}
            />
          ))}
        </AnimatePresence>
      </ol>

      <ol
        className="flora-toast-group"
        data-toast-group="queue"
        onPointerEnter={(event) => {
          if (event.pointerType === 'touch') return;
          onPause?.();
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'touch') return;
          onResume?.();
        }}
      >
        <AnimatePresence initial mode="popLayout">
          {orderedQueued.map((toast) => (
            <ToastItem
              key={toast.id}
              toast={toast}
              fromBottom={fromBottom}
              onDismiss={onDismiss}
              classNames={classNames}
              icons={icons}
              renderToast={renderToast}
              dismissLabel={messages.dismiss}
            />
          ))}
        </AnimatePresence>
      </ol>
    </div>
  );

  if (shouldPortal && !portalTarget) return null;
  if (shouldPortal && portalTarget) return createPortal(stack, portalTarget);
  return stack;
}

type ToastItemProps = {
  toast: AnimatedToast;
  fromBottom: boolean;
  onDismiss?: (id: string) => void;
  classNames?: ToastClassNames;
  icons?: Partial<Record<ToastStatus, ReactNode>>;
  renderToast?: (toast: AnimatedToast) => ReactNode;
  dismissLabel: string;
};

const ToastItem = memo(
  forwardRef<HTMLLIElement, ToastItemProps>(function ToastItem(
    {
      toast,
      fromBottom,
      onDismiss,
      classNames,
      icons,
      renderToast,
      dismissLabel,
    },
    ref,
  ) {
    const reduce = useReducedMotion() ?? false;
    const [swipedOut, setSwipedOut] = useState(false);

    const variant: ToastVariant = toast.variant ?? 'basic';
    const status: ToastStatus = toast.status ?? (variant === 'viewport' ? 'info' : 'neutral');
    const motionSpec = resolveToastMotion(variant);
    const hasProgress = toast.progress !== undefined;
    const knownProgress = typeof toast.progress === 'number';
    const clampedProgress = knownProgress
      ? Math.max(0, Math.min(100, Math.round(toast.progress as number)))
      : 0;

    const actions = resolveActions(toast);
    const canDismiss = toast.dismissible !== false && variant !== 'viewport' && Boolean(onDismiss);
    const showClose =
      canDismiss &&
      (toast.showCloseButton ??
        (toast.duration === 0 && actions.length === 0));
    const hasAnyActions = actions.length > 0 || showClose;
    const hasDesc = Boolean(toast.description);
    const isWide = variant === 'task' && (hasProgress || hasDesc);
    const isTinted = isTintedSurface(variant, status, toast.tinted);
    const showTaskDivider =
      variant === 'task' && (actions.length >= 2 || showClose);

    const slideOffset = fromBottom ? '100%' : '-100%';
    const swipeOffset = fromBottom ? '120%' : '-120%';

    const outerInitial = reduce
      ? { opacity: 0 }
      : { opacity: 0, y: slideOffset };
    const outerAnimate = reduce
      ? { opacity: 1 }
      : { opacity: 1, y: '0%' };
    const outerExit = reduce
      ? { opacity: 0, transition: { duration: 0 } }
      : swipedOut
        ? {
            opacity: 0,
            y: swipeOffset,
            transition: {
              duration: motionSpec.swipeExitDurationSec,
              ease: TOAST_TOKENS.motion.easeViewport,
            },
          }
        : {
            opacity: 0,
            y: slideOffset,
            transition: {
              duration: motionSpec.exitDurationSec,
              ease: motionSpec.ease,
            },
          };

    const innerScale = TOAST_TOKENS.motion.taskInnerScale;
    const innerBlur = `blur(${TOAST_TOKENS.motion.taskInnerBlurPx}px)`;
    const useInnerMotion = !reduce && motionSpec.hasInnerBlurScale;

    const customIcon =
      toast.icon === null
        ? null
        : (toast.icon ?? icons?.[status]);

    const iconNode = hasProgress
      ? null
      : customIcon !== undefined
        ? customIcon
        : <FloraToastIcon variant={variant} status={status} className={classNames?.iconWrap} />;

    return (
      <motion.li
        ref={ref}
        layout={reduce ? false : 'position'}
        data-toast-id={toast.id}
        data-toast-variant={variant}
        data-toast-status={status}
        initial={outerInitial}
        animate={outerAnimate}
        exit={outerExit}
        transition={
          reduce
            ? { duration: 0 }
            : {
                duration: motionSpec.enterDurationSec,
                ease: motionSpec.ease,
                layout: { duration: 0.25, ease: TOAST_TOKENS.motion.easeStandard },
              }
        }
        drag={canDismiss && !reduce ? 'y' : false}
        dragConstraints={fromBottom ? { top: 0, bottom: 120 } : { top: -120, bottom: 0 }}
        dragElastic={fromBottom ? { top: 0.04, bottom: 0.25 } : { top: 0.25, bottom: 0.04 }}
        dragSnapToOrigin
        onDragEnd={(_, info) => {
          if (!canDismiss || !onDismiss || !shouldSwipeDismiss(info, fromBottom)) return;
          flushSync(() => setSwipedOut(true));
          onDismiss(toast.id);
        }}
        className={cn('flora-toast-item', classNames?.item)}
      >
        <motion.div
          data-variant={variant}
          data-status={status}
          data-tinted={isTinted ? 'true' : undefined}
          data-wide={isWide ? 'true' : undefined}
          data-has-desc={hasDesc ? 'true' : undefined}
          data-has-actions={hasAnyActions ? 'true' : undefined}
          data-layout={toast.layout === 'stacked' ? 'stacked' : undefined}
          initial={useInnerMotion ? { scale: innerScale, filter: innerBlur } : false}
          animate={useInnerMotion ? { scale: 1, filter: 'blur(0px)' } : undefined}
          exit={
            useInnerMotion
              ? {
                  scale: innerScale,
                  filter: innerBlur,
                  transition: {
                    duration: motionSpec.exitDurationSec,
                    ease: motionSpec.ease,
                  },
                }
              : undefined
          }
          transition={
            useInnerMotion
              ? {
                  duration: motionSpec.enterDurationSec,
                  ease: motionSpec.ease,
                }
              : undefined
          }
          className={cn('flora-toast', classNames?.surface)}
        >
          {renderToast ? (
            renderToast(toast)
          ) : (
            <>
              {iconNode}
              <div className={cn('flora-toast-copy', classNames?.content)}>
                <div className="flora-toast-title-row">
                  <span className={cn('flora-toast-title', classNames?.title)}>
                    {toast.title}
                  </span>
                  {knownProgress ? (
                    <span className="flora-toast-pct">{clampedProgress}%</span>
                  ) : null}
                </div>

                {hasProgress ? (
                  <div
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={knownProgress ? clampedProgress : undefined}
                    className={cn('flora-toast-track', classNames?.progress)}
                  >
                    <div
                      className="flora-toast-fill"
                      style={{ width: `${knownProgress ? clampedProgress : 0}%` }}
                    />
                  </div>
                ) : null}

                {hasDesc ? (
                  <div className={cn('flora-toast-desc', classNames?.description)}>
                    {toast.description}
                  </div>
                ) : null}
              </div>

              {hasAnyActions ? (
                <div
                  className="flora-toast-actions"
                  data-divider={showTaskDivider ? 'true' : undefined}
                >
                  {actions.map((act, index) => (
                    <button
                      key={index}
                      type="button"
                      data-toast-action={act.emphasis === 'primary' ? 'primary' : 'default'}
                      data-emphasis={act.emphasis === 'primary' ? 'primary' : undefined}
                      aria-label={act.ariaLabel}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={() => act.onClick(toast)}
                      className={cn('flora-toast-act', classNames?.action)}
                    >
                      {act.label}
                    </button>
                  ))}
                  {showClose ? (
                    <button
                      type="button"
                      aria-label={dismissLabel}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={() => onDismiss?.(toast.id)}
                      className={cn('flora-toast-act flora-toast-close', classNames?.close)}
                    >
                      ×
                    </button>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </motion.div>
      </motion.li>
    );
  }),
);
