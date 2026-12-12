// Buttons in four looks. Every size is at least 48 px tall (tap-target rule).
// `buttonClasses` is exported so links can look like buttons (see ButtonLink).

import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import { Spinner } from "./Spinner";

export type ButtonVariant = "primary" | "secondary" | "plain" | "destructive";
export type ButtonSize = "md" | "lg" | "xl";

const VARIANT: Record<ButtonVariant, string> = {
  // Light fill with ink text: the one main action on a screen.
  // gk-btn-*: hooks for the bahi look's hover colours (globals.css); no effect in classic.
  primary: "gk-btn-primary bg-gk-text text-gk-ink shadow-gk-soft hover:bg-white active:bg-gk-subtle",
  secondary: "gk-btn-secondary bg-gk-raised text-gk-text hover:bg-[#2d4253] active:bg-gk-muted",
  plain: "bg-transparent text-gk-text hover:bg-gk-surface active:bg-gk-raised",
  // Red text on the surface colour (4.8:1); a filled red would shout.
  destructive: "bg-gk-surface text-gk-red ring-1 ring-inset ring-gk-red/40 hover:bg-gk-raised active:bg-gk-raised",
};

const SIZE: Record<ButtonSize, string> = {
  md: "min-h-12 px-4 text-body gap-2 rounded-gk-control",
  lg: "min-h-14 px-5 text-body gap-2.5 rounded-[18px]",
  xl: "min-h-16 px-6 text-title2 gap-3 rounded-gk-card",
};

export interface ButtonStyleOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
}

export function buttonClasses({ variant = "primary", size = "lg", fullWidth, className = "" }: ButtonStyleOptions = {}) {
  return [
    "inline-flex select-none items-center justify-center text-center font-semibold",
    "transition-[background-color,transform,opacity] duration-150 ease-gk-spring active:scale-[0.98]",
    "disabled:pointer-events-none disabled:opacity-40 aria-disabled:pointer-events-none aria-disabled:opacity-40",
    VARIANT[variant],
    SIZE[size],
    fullWidth ? "w-full" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

interface ContentProps {
  icon?: IconName;
  loading?: boolean;
  loadingLabel?: string;
  children?: ReactNode;
  size?: ButtonSize;
}

function ButtonContent({ icon, loading, loadingLabel, children, size = "lg" }: ContentProps) {
  const iconSize = size === "xl" ? 28 : 22;
  return (
    <>
      {loading ? <Spinner size={iconSize - 2} label={loadingLabel} /> : icon ? <Icon name={icon} size={iconSize} /> : null}
      {children != null && <span className="min-w-0 break-words">{children}</span>}
    </>
  );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonStyleOptions {
  icon?: IconName;
  /** Shows a spinner, disables the button and sets aria-busy. */
  loading?: boolean;
  /** Spoken name of the spinner, in the user's language. */
  loadingLabel?: string;
}

export function Button({
  variant,
  size = "lg",
  fullWidth,
  className,
  icon,
  loading = false,
  loadingLabel,
  disabled,
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses({ variant, size, fullWidth, className })}
      {...rest}
    >
      <ButtonContent icon={icon} loading={loading} loadingLabel={loadingLabel} size={size}>
        {children}
      </ButtonContent>
    </button>
  );
}

export interface ButtonLinkProps extends Omit<ComponentProps<typeof Link>, "className">, ButtonStyleOptions {
  icon?: IconName;
}

/** A Next.js link that looks like a Button. */
export function ButtonLink({ variant, size = "lg", fullWidth, className, icon, children, ...rest }: ButtonLinkProps) {
  return (
    <Link className={buttonClasses({ variant, size, fullWidth, className })} {...rest}>
      <ButtonContent icon={icon} size={size}>
        {children}
      </ButtonContent>
    </Link>
  );
}
