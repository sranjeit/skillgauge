export function GaugeIcon({
  size = 32,
  variant = 'navy',
  className = '',
}: {
  size?: number;
  variant?: 'navy' | 'white';
  className?: string;
}) {
  const stroke = variant === 'white' ? 'currentColor' : 'currentColor';
  const colorCls = variant === 'white' ? 'text-white' : 'text-navy';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={`${colorCls} ${className}`}
    >
      <path
        d="M9 32a17 17 0 1 1 30 0"
        stroke={stroke}
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M24 28l9-10"
        stroke={stroke}
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle cx="24" cy="28" r="3.5" fill={stroke} />
    </svg>
  );
}

export function Logo({
  variant = 'navy',
  size = 32,
}: {
  variant?: 'navy' | 'white';
  size?: number;
}) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <GaugeIcon size={size} variant={variant} />
      <span
        className={`text-lg font-semibold tracking-tight ${
          variant === 'white' ? 'text-white' : 'text-navy'
        }`}
      >
        SkillGauge
      </span>
    </span>
  );
}

export function CompanyLogo({
  size = 'md',
  framed = false,
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg';
  framed?: boolean;
  className?: string;
}) {
  const heightCls =
    size === 'sm' ? 'h-8' : size === 'lg' ? 'h-14' : 'h-10';
  const img = (
    <img
      src="/images/jsw-jfe-logo.png"
      alt="JSW JFE Steel Limited"
      className={`${heightCls} w-auto object-contain select-none`}
    />
  );

  if (framed) {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-xl bg-white px-3 py-1.5 shadow-sm ring-1 ring-slate-200/80 ${className}`}
      >
        {img}
      </span>
    );
  }

  return <span className={`inline-flex items-center ${className}`}>{img}</span>;
}
