import { m } from 'framer-motion';
import { ChevronLeft } from 'lucide-react';
import type { ComponentType } from 'react';
import { cn } from '../../../utils/styles';
import { staggerItem } from '../animations';
import '../login.css';

interface ChoiceMethodCardProps {
  title: string;
  subtitle: string;
  icon: ComponentType<{ size?: number; 'aria-hidden'?: boolean }>;
  emphasis: 'standard' | 'primary';
  onSelect: () => void;
}

export function ChoiceMethodCard({
  title,
  subtitle,
  icon: Icon,
  emphasis,
  onSelect,
}: ChoiceMethodCardProps) {
  const isPrimary = emphasis === 'primary';

  return (
    <m.button
      type="button"
      variants={staggerItem}
      initial="initial"
      animate="animate"
      onClick={onSelect}
      className={cn(
        'login-method-card focus-ring text-start group active:scale-[0.98] motion-reduce:active:scale-100',
        isPrimary
          ? 'login-method-card--primary transition-[filter,transform] duration-150 hover:brightness-[1.03]'
          : 'glass-surface transition-[background-color,border-color,transform] duration-150 hover:bg-[var(--fs-overlay-hover)]'
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className={cn(
              'login-method-icon size-11 flex items-center justify-center shrink-0',
              isPrimary && 'login-method-icon--primary'
            )}
          >
            <Icon size={19} aria-hidden />
          </div>
          <div className="min-w-0">
            <h3
              className={cn(
                'login-method-title mb-0.5 m-0',
                isPrimary && 'login-method-title--primary'
              )}
            >
              {title}
            </h3>
            <p className={cn('login-method-sub m-0', isPrimary && 'login-method-sub--primary')}>
              {subtitle}
            </p>
          </div>
        </div>
        <div
          className={cn(
            'login-method-chevron size-9 flex items-center justify-center shrink-0 transition-transform duration-150 rtl:group-hover:-translate-x-0.5 ltr:group-hover:translate-x-0.5 motion-reduce:group-hover:translate-x-0',
            isPrimary && 'login-method-chevron--primary'
          )}
        >
          <ChevronLeft size={18} className="ltr:rotate-180" aria-hidden="true" />
        </div>
      </div>
    </m.button>
  );
}
