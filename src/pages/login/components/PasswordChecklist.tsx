import { Check } from 'lucide-react';
import { cn } from '../../../utils/styles';
import '../login.css';

interface PasswordChecklistProps {
  password: string;
}

export function PasswordChecklist({ password }: PasswordChecklistProps) {
  if (password.length === 0) return null;

  const rules = [
    { ok: password.length >= 8, label: 'לפחות 8 תווים' },
    { ok: /[a-zA-Z\u0590-\u05FF]/.test(password), label: 'אות אחת' },
    { ok: /[0-9]/.test(password), label: 'ספרה אחת' },
  ];

  return (
    <ul
      aria-label="דרישות סיסמה"
      className="flex flex-wrap gap-x-4 gap-y-1.5 mt-2.5 px-1 list-none m-0"
    >
      {rules.map((rule) => (
        <li
          key={rule.label}
          className={cn(
            'login-rule-item inline-flex items-center gap-1.5 text-xs',
            rule.ok && 'login-rule-item--met'
          )}
        >
          <Check
            size={12}
            strokeWidth={rule.ok ? 3 : 2}
            className={rule.ok ? 'opacity-100' : 'opacity-40'}
            aria-hidden="true"
          />
          {rule.label}
        </li>
      ))}
    </ul>
  );
}
