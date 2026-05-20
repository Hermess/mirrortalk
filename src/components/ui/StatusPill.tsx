import { cn } from "@/lib/utils";

type StatusPillProps = {
  label: string;
  tone?: "neutral" | "success" | "accent";
};

const toneClassMap = {
  neutral: "border-stone-300 bg-stone-50 text-stone-600",
  success: "border-emerald-700/20 bg-emerald-50 text-emerald-800",
  accent: "border-clay/20 bg-[#f7e5d8] text-[#8d3f2d]",
};

export function StatusPill({ label, tone = "neutral" }: StatusPillProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-medium",
        toneClassMap[tone],
      )}
    >
      {label}
    </span>
  );
}
