import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost" | "amber";

const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-gradient-to-r from-brand to-brand-2 text-white hover:brightness-110 disabled:from-brand/40 disabled:to-brand-2/40 shadow-[0_8px_24px_-10px_var(--color-brand)] hover:shadow-[0_10px_32px_-8px_var(--color-brand)]",
  secondary: "border border-line bg-raised text-text hover:border-brand/60 hover:bg-raised/70",
  ghost: "text-muted hover:bg-raised hover:text-text",
  amber:
    "bg-gradient-to-r from-amber to-amber/80 text-ink hover:brightness-110 disabled:from-amber/40 disabled:to-amber/40 shadow-[0_8px_24px_-10px_var(--color-amber)] hover:shadow-[0_10px_32px_-8px_var(--color-amber)]",
};

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      className={`btn-shine relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-xl px-4 py-2.5 text-sm font-semibold transition-all duration-200 ease-out hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] disabled:pointer-events-none disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:shadow-none ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}
