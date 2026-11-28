import type { ButtonHTMLAttributes, ReactNode } from "react";

import { cn } from "@/lib/styles/cn";

/**
 * Night button.
 *
 * Every visual property resolves to a design-system token: an 18px radius, the single accent for
 * the primary action, glass for the secondary one. There are no raw values here.
 *
 * Accessibility notes:
 * - `focus-visible` gets the global light ring, so the state is never signalled by colour alone.
 * - A disabled button sets the `disabled` attribute (so it is not focusable or activatable) and
 *   additionally mirrors it to `aria-disabled` for assistive technology that reports state
 *   without honouring `disabled`.
 * - `type` defaults to `button`, because an unlabelled `<button>` inside a `<form>` submits it.
 */

export type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";
export type ButtonSize = "md" | "lg";

export interface ButtonClassesOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
}

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-control border font-sans font-bold " +
  "tracking-tight transition-[transform,filter,background-color,border-color] " +
  "duration-[--duration-ui] ease-[--ease-standard] select-none " +
  "disabled:pointer-events-none disabled:bg-ink-a16 disabled:text-ink-a70 disabled:shadow-none";

const VARIANTS: Record<ButtonVariant, string> = {
  // The single accent carries the primary action.
  primary:
    "border-accent bg-accent text-on-accent shadow-cta hover:brightness-110 active:scale-[0.985]",
  // Glass surface. Equal in visual weight to its siblings.
  secondary: "border-line bg-glass text-ink hover:border-ring active:scale-[0.985]",
  quiet: "border-transparent bg-transparent text-ink-muted hover:text-ink",
  danger:
    "border-status-alert bg-status-alert text-tone-icon hover:brightness-110 active:scale-[0.985]",
};

const SIZES: Record<ButtonSize, string> = {
  // Minimum touch target stays at or above 44px in both sizes.
  md: "min-h-11 px-5 py-2.5 text-sm",
  lg: "min-h-14 px-7 py-3.5 text-base",
};

/**
 * Pure class builder, exported so the token contract can be asserted in a test without
 * rendering. Every branch here is token-only by construction.
 */
export function buttonClasses({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className,
}: ButtonClassesOptions = {}): string {
  return cn(BASE, VARIANTS[variant], SIZES[size], fullWidth && "w-full", className);
}

/**
 * Class builder for a control that navigates instead of acting.
 *
 * A link must not be a `<button>`: a button activates on Space, a link on Enter, and a validator
 * navigating with the keyboard should get the behaviour the role promises. This is exported from
 * the same token set so an `<a>` is visually identical to a `<button>` without duplicating styles.
 *
 * Callers must supply their own focus handling — a plain anchor already receives the global
 * `:focus-visible` treatment from `globals.css`, which is what this relies on.
 */
export function linkButtonClasses({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className,
}: ButtonClassesOptions = {}): string {
  return cn(buttonClasses({ variant, size, fullWidth }), "no-underline", className);
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  children: ReactNode;
}

export function Button({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className,
  type = "button",
  disabled = false,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled}
      aria-disabled={disabled || undefined}
      className={buttonClasses({ variant, size, fullWidth, className })}
    >
      {children}
    </button>
  );
}
