import { m } from 'framer-motion';
import { X } from 'lucide-react';
import { memo } from 'react';
import { itemVariants } from '../constants';
import '../templates.css';

interface TemplatesTipBannerProps {
  reduced: boolean;
  onDismiss: () => void;
}

export const TemplatesTipBanner = memo(function TemplatesTipBanner({
  reduced,
  onDismiss,
}: TemplatesTipBannerProps) {
  return (
    <m.div
      variants={reduced ? undefined : itemVariants}
      className="fs-tip-banner tpl-tip-banner flex items-center justify-between gap-2.5"
    >
      <p className="tpl-tip-copy min-w-0 flex-1">
        <strong className="tpl-tip-lead">טיפ: </strong>
        &quot;התחלת אימון&quot; מפעילה את התבנית מיד, ו&quot;עריכה&quot; מאפשרת לשנות סטים, חזרות
        ומנוחה.
      </p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="הסתרת ההסבר"
        className="tpl-tip-close size-11 rounded-lg flex items-center justify-center shrink-0 hover:bg-[var(--fs-surface-2)] focus-ring"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </m.div>
  );
});
