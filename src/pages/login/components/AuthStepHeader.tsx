import { m } from 'framer-motion';
import type { ComponentType } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { staggerItem } from '../animations';
import '../login.css';

interface AuthStepHeaderProps {
  icon?: ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean }>;
  iconClassName?: string;
  title: string;
  subtitle: string;
}

export function AuthStepHeader({
  icon: Icon,
  iconClassName,
  title,
  subtitle,
}: AuthStepHeaderProps) {
  const reducedMotion = useReducedMotion();

  return (
    <m.div variants={staggerItem}>
      {Icon && (
        /* Icon badge — Emil's rule: never scale(0), settle critically damped */
        <m.div
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
          animate={reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
          transition={
            reducedMotion ? { duration: 0 } : { type: 'spring', bounce: 0, duration: 0.28 }
          }
          className="login-step-badge size-12 flex items-center justify-center mb-3.5"
        >
          <Icon size={23} className={iconClassName} aria-hidden />
        </m.div>
      )}
      <h2 className="login-step-title">{title}</h2>
      <p className="login-step-subtitle">{subtitle}</p>
    </m.div>
  );
}
