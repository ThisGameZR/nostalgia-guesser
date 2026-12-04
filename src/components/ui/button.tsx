import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost" | "amber";

const VARIANTS: Record<Variant, string> = {
  primary: "btn-solid hover:brightness-110 disabled:brightness-75",
  secondary: "border border-line bg-raised text-text hover:border-amber/60",
  ghost: "text-muted hover:bg-raised hover:text-text",
  amber:
    "bg-amber text-ink shadow-[inset_0_-2px_0_rgb(0_0_0/0.18),0_6px_14px_-8px_var(--color-amber)] hover:brightness-110",
};

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      className={`relative inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-semibold transition-all duration-200 ease-out active:translate-y-px disabled:pointer-events-none disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}
