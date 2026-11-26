import type { HTMLAttributes, ReactNode } from 'react';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  interactive?: boolean;
}

export function Card({
  children,
  interactive = false,
  className = '',
  style,
  ...props
}: CardProps) {
  return (
    <div
      style={{
        boxShadow: 'var(--theme-card-shadow)',
        ...style,
      }}
      className={`rounded-[var(--radius-lg)] border border-border-subtle bg-surface transition-all duration-200 ${
        interactive
          ? 'hover:-translate-y-0.5 hover:border-border-strong'
          : ''
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
