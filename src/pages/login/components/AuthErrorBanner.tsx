import { m } from 'framer-motion';
import { AlertCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { staggerItem } from '../animations';
import '../login.css';

interface AuthErrorBannerProps {
  message: string;
  children?: ReactNode;
}

export function AuthErrorBanner({ message, children }: AuthErrorBannerProps) {
  return (
    <m.div
      variants={staggerItem}
      role="alert"
      className="login-error-card p-3.5 flex items-start gap-3"
    >
      <AlertCircle size={18} className="login-error-icon" aria-hidden="true" />
      <div className="flex-1 flex flex-col gap-1">
        <p className="login-error-text">{message}</p>
        {children}
      </div>
    </m.div>
  );
}
