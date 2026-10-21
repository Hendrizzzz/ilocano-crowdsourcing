import type { ReactNode } from "react";

export interface ValidationPageShellProps {
  readonly title: string;
  readonly children: ReactNode;
  readonly hideHeading?: boolean;
}

export function ValidationPageShell({
  title,
  children,
  hideHeading = false,
}: ValidationPageShellProps) {
  return (
    <main id="main" className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
      {hideHeading ? null : (
        <>
          <h1 className="text-title">{title}</h1>
        </>
      )}

      <div className="mt-8 flex flex-col gap-6">{children}</div>
    </main>
  );
}
