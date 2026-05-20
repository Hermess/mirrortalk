import { cn } from "@/lib/utils";

type ProductLogoProps = {
  className?: string;
  markClassName?: string;
  textClassName?: string;
  showText?: boolean;
};

export function ProductLogo({
  className,
  markClassName,
  textClassName,
  showText = true,
}: ProductLogoProps) {
  return (
    <div className={cn("flex min-w-0 items-center gap-3", className)} aria-label="觅谈 MirrorTalk">
      <span
        className={cn(
          "flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-[16px] border border-white/70 bg-[#f7e9f1] shadow-[0_14px_34px_rgba(82,61,75,0.16)]",
          markClassName,
        )}
        aria-hidden="true"
      >
        <svg viewBox="0 0 64 64" className="size-full" role="img">
          <defs>
            <linearGradient id="mt-ui-bg" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
              <stop stopColor="#fff8f2" />
              <stop offset=".52" stopColor="#f4ddea" />
              <stop offset="1" stopColor="#e9e5ff" />
            </linearGradient>
            <linearGradient id="mt-ui-ink" x1="16" y1="17" x2="48" y2="49" gradientUnits="userSpaceOnUse">
              <stop stopColor="#2f2a24" />
              <stop offset="1" stopColor="#8f5d72" />
            </linearGradient>
          </defs>
          <rect x="4" y="4" width="56" height="56" rx="18" fill="url(#mt-ui-bg)" />
          <path
            d="M21.5 20.5c-5.8 3.3-9.3 8.4-9.3 13.8 0 7.5 6.6 13.7 15.7 15.1V43c-5.4-1.2-9.2-4.7-9.2-8.7 0-3.2 2.3-6.1 6.1-7.8l-3.3-6Z"
            fill="url(#mt-ui-ink)"
          />
          <path
            d="M42.5 20.5c5.8 3.3 9.3 8.4 9.3 13.8 0 7.5-6.6 13.7-15.7 15.1V43c5.4-1.2 9.2-4.7 9.2-8.7 0-3.2-2.3-6.1-6.1-7.8l3.3-6Z"
            fill="url(#mt-ui-ink)"
            opacity=".9"
          />
          <path d="M32 14v36" stroke="#2f2a24" strokeWidth="3.2" strokeLinecap="round" />
          <path
            d="M27 29.5c1.6-1.3 3.2-2 5-2s3.4.7 5 2M27 36c1.6 1.3 3.2 2 5 2s3.4-.7 5-2"
            stroke="#fffaf3"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </svg>
      </span>
      {showText ? (
        <span className={cn("min-w-0", textClassName)}>
          <span className="block font-display text-2xl font-semibold leading-none text-ink">觅谈</span>
          <span className="mt-1 block text-xs font-medium text-stone-500">MirrorTalk</span>
        </span>
      ) : null}
    </div>
  );
}
