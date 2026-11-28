"use client";

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

import { CONSENT_AGREEMENT_LABEL, CONSENT_NOTICE } from "@/lib/validators/consent";

/** The three labelled paragraphs of the versioned data-use notice, in their stored order. */
const NOTICE_LABELS = ["The purpose.", "Who uses it.", "Your choice."] as const;

export interface ConsentSheetProps {
  readonly open: boolean;
  readonly onClose: () => void;
  /** Element to hand focus back to when the sheet closes. */
  readonly returnFocusTo: { readonly current: HTMLElement | null };
  readonly heading: string;
  readonly closeLabel: string;
}

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The data-use notice, shown as the design's consent sheet.
 *
 * The notice text and version are the repository's own (`@/lib/validators/consent`); this
 * component only presents them. It is a modal dialog: focus moves into it, Escape closes it,
 * Tab stays inside it, the rest of the stage is made inert while it is open, and focus returns to
 * the control that opened it.
 */
export function ConsentSheet({
  open,
  onClose,
  returnFocusTo,
  heading,
  closeLabel,
}: ConsentSheetProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    const root = dialog?.closest(".sd") ?? document.body;
    const inerted = Array.from(root.querySelectorAll<HTMLElement>(".sd-stage")).filter(
      (node) => !dialog?.contains(node),
    );
    for (const node of inerted) node.setAttribute("inert", "");
    dialog?.focus();

    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || dialog === null || dialog === undefined) return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    const returnTarget = returnFocusTo.current;
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      for (const node of inerted) node.removeAttribute("inert");
      returnTarget?.focus();
    };
  }, [open, returnFocusTo]);

  if (!open) return null;

  const host = typeof document === "undefined" ? null : document;
  if (host === null) return null;
  const portalRoot = returnFocusTo.current?.closest(".sd") ?? host.body;

  return createPortal(
    <div className="sd-scrim">
      <div
        ref={dialogRef}
        className="sd-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="sd-shead">
          <h2 id={titleId}>{heading}</h2>
        </div>
        <div className="sd-sbody" tabIndex={0}>
          <ul className="sd-cl">
            {CONSENT_NOTICE.map((paragraph, index) => (
              <li key={paragraph}>
                <b>{NOTICE_LABELS[index]}</b>
                {paragraph}
              </li>
            ))}
            <li>
              <b>{CONSENT_AGREEMENT_LABEL}</b>
            </li>
          </ul>
        </div>
        <div className="sd-sheetfoot">
          <button type="button" className="sd-cta sd-cta-block" onClick={onClose}>
            {closeLabel}
          </button>
        </div>
      </div>
    </div>,
    portalRoot,
  );
}
