import type { InputHTMLAttributes, SelectHTMLAttributes, ReactNode } from 'react';

interface FieldWrapperProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
}

export function FieldWrapper({
  id,
  label,
  hint,
  error,
  required,
  children,
}: FieldWrapperProps) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-[13px] font-medium text-[#0F172A]"
      >
        {label}
        {required && (
          <span className="ml-0.5 text-[#B91C1C]" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-[#B91C1C]">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-[#64748B]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  rightAdornment?: ReactNode;
}

export function TextInput({
  id,
  label,
  hint,
  error,
  required,
  rightAdornment,
  className = '',
  ...rest
}: TextInputProps) {
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;

  return (
    <FieldWrapper id={id} label={label} hint={hint} error={error} required={required}>
      <div className="relative">
        <input
          id={id}
          required={required}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy}
          className={[
            'block min-h-[44px] w-full rounded-md border bg-white px-3.5 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] transition-colors duration-150',
            error
              ? 'border-[#B91C1C] focus:border-[#B91C1C]'
              : 'border-[#CBD5E1] hover:border-[#94A3B8] focus:border-[#1E3A5F]',
            rightAdornment ? 'pr-11' : '',
            className,
          ]
            .filter(Boolean)
            .join(' ')}
          {...rest}
        />
        {rightAdornment && (
          <div className="absolute inset-y-0 right-1 flex items-center">
            {rightAdornment}
          </div>
        )}
      </div>
    </FieldWrapper>
  );
}

interface SelectInputProps extends SelectHTMLAttributes<HTMLSelectElement> {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}

export function SelectInput({
  id,
  label,
  hint,
  error,
  required,
  className = '',
  children,
  ...rest
}: SelectInputProps) {
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;

  return (
    <FieldWrapper id={id} label={label} hint={hint} error={error} required={required}>
      <select
        id={id}
        required={required}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy}
        className={[
          'block min-h-[44px] w-full rounded-md border bg-white px-3.5 py-2 text-sm text-[#0F172A] transition-colors duration-150',
          error
            ? 'border-[#B91C1C] focus:border-[#B91C1C]'
            : 'border-[#CBD5E1] hover:border-[#94A3B8] focus:border-[#1E3A5F]',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...rest}
      >
        {children}
      </select>
    </FieldWrapper>
  );
}
