import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'whatsapp';
type ButtonSize = 'sm' | 'md' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] hover:opacity-90 border border-transparent',
  secondary:
    'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:bg-[var(--bg-raised)] hover:border-[var(--border-strong)]',
  ghost:
    'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-raised)] border border-transparent',
  danger:
    'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border border-[var(--status-danger-border)] hover:opacity-90',
  whatsapp:
    'bg-[var(--status-active)] text-white border border-transparent hover:opacity-90',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-[6px]',
  md: 'h-9 px-4 text-[14px] gap-2 rounded-[8px]',
  icon: 'h-8 w-8 p-0 rounded-[6px] justify-center',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'secondary', size = 'md', type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex items-center justify-center font-medium whitespace-nowrap select-none cursor-pointer transition-[background-color,border-color,color,opacity,transform] duration-150 active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none',
        variantClasses[variant],
        sizeClasses[size],
        className
      )}
      {...props}
    />
  )
);
Button.displayName = 'Button';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  mono?: boolean;
  invalid?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, mono, invalid, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'h-9 w-full rounded-[8px] border bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] transition-[border-color,background-color] duration-150 disabled:opacity-50',
        invalid
          ? 'border-[var(--status-danger)]'
          : 'border-[var(--border-hairline)] hover:border-[var(--border-strong)] focus:border-[var(--text-primary)]',
        mono && 'font-mono-tabular',
        className
      )}
      {...props}
    />
  )
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] hover:border-[var(--border-strong)] focus:border-[var(--text-primary)] transition-[border-color] duration-150',
      className
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export function FieldLabel({
  htmlFor,
  children,
  hint,
  className,
}: {
  htmlFor?: string;
  children: React.ReactNode;
  hint?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-center justify-between gap-2 mb-1.5', className)}>
      <label
        htmlFor={htmlFor}
        className="text-[13px] font-medium text-[var(--text-secondary)] leading-none"
      >
        {children}
      </label>
      {hint && <span className="text-[12px] text-[var(--text-muted)] leading-none">{hint}</span>}
    </div>
  );
}

type BadgeVariant = 'neutral' | 'active' | 'pending' | 'danger';

const badgeVariantClasses: Record<BadgeVariant, string> = {
  neutral:
    'bg-[var(--bg-raised)] text-[var(--text-secondary)] border-[var(--border-hairline)]',
  active:
    'bg-[var(--status-active-bg)] text-[var(--status-active)] border-[var(--status-active-border)]',
  pending:
    'bg-[var(--status-pending-bg)] text-[var(--status-pending)] border-[var(--status-pending-border)]',
  danger:
    'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]',
};

export function Badge({
  variant = 'neutral',
  mono = false,
  className,
  children,
}: {
  variant?: BadgeVariant;
  mono?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 text-[12px] font-medium leading-4 whitespace-nowrap',
        badgeVariantClasses[variant],
        mono && 'font-mono-tabular',
        className
      )}
    >
      {children}
    </span>
  );
}

export function SegmentedOptionButton({
  active,
  onClick,
  children,
  className,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-[6px] px-3 h-8 text-[13px] font-medium whitespace-nowrap cursor-pointer transition-[background-color,color,border-color] duration-150',
        active
          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent',
        className
      )}
    >
      {children}
    </button>
  );
}

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  maxWidthClass = 'max-w-lg',
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="no-print fixed inset-0 z-50 bg-[#0f1115]/55" />
        <DialogPrimitive.Content
          className={cn(
            'no-print fixed left-1/2 top-1/2 z-50 w-[calc(100vw-24px)] -translate-x-1/2 -translate-y-1/2 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-[0_12px_32px_rgba(0,0,0,0.16)] max-h-[92vh] flex flex-col',
            maxWidthClass
          )}
        >
          <div className="flex items-start justify-between gap-4 pb-3 border-b border-[var(--border-hairline)]">
            <div>
              <DialogPrimitive.Title className="text-[16px] font-semibold text-[var(--text-primary)] leading-snug">
                {title}
              </DialogPrimitive.Title>
              {description && (
                <DialogPrimitive.Description className="text-[13px] text-[var(--text-secondary)] mt-0.5">
                  {description}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                aria-label="Close"
                className="h-8 w-8 inline-flex items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-raised)] cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </DialogPrimitive.Close>
          </div>
          <div className="pt-4 overflow-y-auto flex-1">{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
