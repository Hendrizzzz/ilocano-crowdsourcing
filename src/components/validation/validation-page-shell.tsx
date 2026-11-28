import type { ReactNode } from "react";

export interface ValidationPageShellProps {
  readonly title: string;
  readonly children: ReactNode;
  readonly hideHeading?: boolean;
}

/**
 * The validation routes' frame. The root layout already supplies the main landmark and the
 * stage, so this only adds the page heading, kept for assistive technology: the visible screens
 * carry their own headings and the sentence itself.
 */
export function ValidationPageShell({
  title,
  children,
  hideHeading = false,
}: ValidationPageShellProps) {
  return (
    <>
      {hideHeading ? null : <h1 className="sd-sr">{title}</h1>}
      {children}
    </>
  );
}
