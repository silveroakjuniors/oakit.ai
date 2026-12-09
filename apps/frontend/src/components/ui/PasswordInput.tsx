'use client';

import { useState, InputHTMLAttributes, forwardRef } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface PasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: string;
  error?: string;
  /** Additional classes forwarded to the outer wrapper div */
  wrapperClassName?: string;
  /** Override input element classes (merged, not replaced) */
  inputClassName?: string;
}

/**
 * PasswordInput — a password field with a toggle to reveal/mask the value.
 *
 * Usage:
 *   <PasswordInput label="Password" value={pw} onChange={e => setPw(e.target.value)} />
 *
 * Passes all standard <input> props through (placeholder, autoComplete, onKeyDown, etc.).
 * "type" is controlled internally — do not pass it.
 */
const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  ({ label, error, wrapperClassName = '', inputClassName = '', ...props }, ref) => {
    const [visible, setVisible] = useState(false);

    return (
      <div className={`flex flex-col gap-1.5 ${wrapperClassName}`}>
        {label && (
          <label className="text-sm font-medium text-neutral-700 tracking-tight">{label}</label>
        )}
        <div className="relative">
          <input
            ref={ref}
            type={visible ? 'text' : 'password'}
            className={`
              w-full px-4 py-2.5 pr-10 rounded-xl text-sm
              bg-white border placeholder:text-neutral-400
              focus:outline-none focus:border-primary-400
              disabled:bg-neutral-50 disabled:cursor-not-allowed disabled:text-neutral-400
              ${error ? 'border-red-400 bg-red-50/30' : 'border-neutral-200 hover:border-neutral-300'}
              ${inputClassName}
            `}
            {...props}
          />
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setVisible(v => !v)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 transition-colors"
            aria-label={visible ? 'Hide password' : 'Show password'}
          >
            {visible ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        {error && <p className="text-xs text-red-500 flex items-center gap-1">&#9888; {error}</p>}
      </div>
    );
  }
);

PasswordInput.displayName = 'PasswordInput';
export default PasswordInput;
