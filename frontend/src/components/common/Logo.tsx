import React from 'react';

interface LogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  onDarkBackground?: boolean;
  /** Bare mark with no filled tile behind it */
  plain?: boolean;
}

export const Logo: React.FC<LogoProps> = ({
  className = '',
  size = 'md',
  showText = true,
  onDarkBackground = false,
  plain = false,
}) => {
  const sizeMap = {
    sm: 'h-7 w-7 rounded-lg',
    md: 'h-8 w-8 rounded-lg',
    lg: 'h-10 w-10 rounded-[10px]',
  };

  const plainSizeMap = {
    sm: 'h-5 w-5',
    md: 'h-6 w-6',
    lg: 'h-7 w-7',
  };

  const textMap = {
    sm: 'text-base',
    md: 'text-[17px]',
    lg: 'text-xl',
  };

  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <div
        className={
          plain
            ? `workpilot-logo-mark relative flex shrink-0 items-center justify-center text-[var(--ui-accent)] ${plainSizeMap[size]}`
            : `
          workpilot-logo-icon
          relative flex shrink-0 items-center justify-center
          border border-[var(--ui-border-strong)]
          bg-[var(--ui-accent-strong)] text-white
          ${sizeMap[size]}
        `
        }
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={plain ? "h-full w-full" : "h-[68%] w-[68%]"}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 6L7.5 18L12 11L16.5 18L20 6" />
          <path d="M13.5 12.5L20 6" />
          <path d="M15.5 6H20V10.5" />
        </svg>
      </div>

      {showText && (
        <span
          className={`
            workpilot-logo-name whitespace-nowrap font-semibold leading-none tracking-[-0.02em]
            ${onDarkBackground ? 'text-[var(--ui-text)]' : 'text-[var(--ui-text)]'}
            ${textMap[size]}
          `}
        >
          WorkPilot
          <span className="workpilot-logo-ai ml-1 font-normal text-[var(--ui-muted)]">
            AI
          </span>
        </span>
      )}
    </div>
  );
};

export default Logo;
