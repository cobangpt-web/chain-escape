import type { ButtonHTMLAttributes, ReactNode } from "react";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  wide?: boolean;
}

export function Button({
  children,
  variant = "primary",
  size = "md",
  wide = false,
  className = "",
  type = "button",
  ...props
}: ButtonProps) {
  const variants = {
    primary: "bg-primary text-primary-foreground shadow-[0_0_28px_var(--color-primary-glow)] hover:bg-primary-strong",
    secondary: "border border-border-strong bg-surface-raised text-foreground hover:border-primary-muted hover:bg-surface-hover",
    ghost: "bg-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground",
    danger: "border border-danger-muted bg-danger-soft text-danger hover:bg-danger-soft-hover",
  } as const;
  const sizes = {
    sm: "min-h-10 px-3 py-2 text-xs",
    md: "min-h-12 px-5 py-3 text-sm",
    lg: "min-h-14 px-7 py-4 text-base",
  } as const;

  return (
    <button
      type={type}
      className={`inline-flex select-none items-center justify-center gap-2 rounded-xl font-black tracking-wide transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-px disabled:pointer-events-none disabled:opacity-40 ${variants[variant]} ${sizes[size]} ${wide ? "w-full" : ""} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
