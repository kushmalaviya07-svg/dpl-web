import React, { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import "./score-dialog.css";

type Props = {
  label: string;
  onClose: () => void;
  compact?: boolean;
  children: React.ReactNode;
};

// The browser's top layer keeps dialogs clear of transformed admin panels.
export function ScoreDialog({ label, onClose, compact, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return createPortal(
    <dialog ref={ref} aria-label={label}
      className={compact ? "score-dialog score-dialog-small" : "score-dialog"}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right ||
            event.clientY < box.top || event.clientY > box.bottom) onClose();
      }}>
      {children}
    </dialog>,
    document.body
  );
}
