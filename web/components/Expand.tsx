"use client";

import { useRef, type ReactNode } from "react";

/** A button that opens its children full size in a modal dialog (Esc, ✕ or a click outside closes it). */
export function Expand({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="expand-btn" onClick={() => ref.current?.showModal()}>
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5 9 7M2.5 13.5 7 9" />
        </svg>
        Expand
      </button>
      <dialog ref={ref} className="sheet" aria-label={title}
        onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
        <div className="sheet-body">
          <div className="sheet-head">
            <h2>{title}</h2>
            <button type="button" className="sheet-close" onClick={() => ref.current?.close()} aria-label="Close">
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
              </svg>
            </button>
          </div>
          {children}
        </div>
      </dialog>
    </>
  );
}
