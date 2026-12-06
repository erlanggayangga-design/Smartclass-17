import type { ReactNode } from 'react';

interface SurfaceProps {
  children: ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const PADDING_MAP = {
  none: '',
  sm: 'p-4',
  md: 'p-5 sm:p-6',
  lg: 'p-6 sm:p-8',
};

export function Surface({ children, className = '', padding = 'md' }: SurfaceProps) {
  return (
    <section
      className={[
        'rounded-lg border border-[#E2E8F0] bg-white',
        PADDING_MAP[padding],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </section>
  );
}

interface PageHeaderProps {
  title: string;
  description: string;
  actions?: ReactNode;
}

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-4 border-b border-[#E2E8F0] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-[#0F172A] sm:text-2xl">
          {title}
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-[#475569]">{description}</p>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2.5">{actions}</div>}
    </div>
  );
}

export function HairlineDivider({ className = '' }: { className?: string }) {
  return <hr className={`border-0 border-t border-[#E2E8F0] ${className}`} />;
}
