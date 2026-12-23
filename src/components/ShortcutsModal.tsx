import React from 'react';
import { X } from 'lucide-react';

interface ShortcutsModalProps {
  onClose: () => void;
}

const SHORTCUTS: [string, string][] = [
  ['Open PDF file', 'Ctrl + O'],
  ['Find text in document', 'Ctrl + F'],
  ['Toggle left sidebar', 'F9'],
  ['Blue Light Filter', 'Ctrl + B'],
  ['Night / Inverted colors', 'Ctrl + I'],
  ['Presentation mode', 'F5'],
  ['Print document', 'Ctrl + P'],
  ['Zoom in / out', 'Ctrl + + / −'],
  ['Reset zoom (100%)', 'Ctrl + 0'],
  ['Fit to width', 'Ctrl + W'],
  ['Rotate clockwise', 'Ctrl + Right'],
  ['Next / Previous page', 'J / K or PgDn / PgUp'],
  ['First / Last page', 'Home / End'],
  ['Toggle dark chrome', 'Ctrl + D'],
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ onClose }) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80 px-5 py-2 max-h-[65vh] overflow-y-auto">
          {SHORTCUTS.map(([action, key]) => (
            <div key={action} className="flex items-center justify-between gap-4 py-2 text-xs">
              <span className="text-zinc-700 dark:text-zinc-300">{action}</span>
              <kbd className="font-mono-num rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-600 dark:text-zinc-300 shrink-0">
                {key}
              </kbd>
            </div>
          ))}
        </div>

        <div className="flex justify-end border-t border-zinc-200 dark:border-zinc-800 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-zinc-900 dark:bg-zinc-100 px-4 py-1.5 text-xs font-medium text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
