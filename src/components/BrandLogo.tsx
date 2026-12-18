export function BrandLogo({ showWordmark = true, className = '' }: { showWordmark?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width="26"
        height="26"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M14 2.5C14 2.5 5 12.1 5 18.2C5 23.17 9.03 26.5 14 26.5C18.97 26.5 23 23.17 23 18.2C23 12.1 14 2.5 14 2.5Z"
          fill="#9B1C1C"
        />
        <path
          d="M14 13V21M10 17H18"
          stroke="#FFFFFF"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </svg>
      {showWordmark && (
        <span className="font-display text-lg font-bold tracking-tight text-[#1A1D21]">
          LifeLink
        </span>
      )}
    </span>
  );
}
