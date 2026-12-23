import React from 'react';
import { X } from 'lucide-react';

export interface DocumentProperties {
  fileName: string;
  fileSizeBytes: number;
  numPages: number;
  pageWidthPt: number;
  pageHeightPt: number;
  title?: string;
  author?: string;
  subject?: string;
  creator?: string;
  producer?: string;
  pdfVersion?: string;
  creationDate?: string;
}

interface PropertiesModalProps {
  properties: DocumentProperties;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatPdfDate(raw?: string): string {
  if (!raw) return 'Not specified';
  const match = raw.match(/D:(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?/);
  if (!match) return raw;
  const [, y, m, d, hh = '00', mm = '00'] = match;
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

export const PropertiesModal: React.FC<PropertiesModalProps> = ({ properties, onClose }) => {
  const widthMm = Math.round((properties.pageWidthPt * 25.4) / 72);
  const heightMm = Math.round((properties.pageHeightPt * 25.4) / 72);
  const widthIn = ((properties.pageWidthPt / 72)).toFixed(2);
  const heightIn = ((properties.pageHeightPt / 72)).toFixed(2);

  const rows: [string, string][] = [
    ['File name', properties.fileName],
    ['Title', properties.title || 'Untitled'],
    ['Author', properties.author || 'Not specified'],
    ['Subject', properties.subject || 'Not specified'],
    ['Creator', properties.creator || 'Not specified'],
    ['Producer', properties.producer || 'Not specified'],
    ['PDF version', properties.pdfVersion || '1.4'],
    ['Pages', String(properties.numPages)],
    ['Paper size', `${widthMm} × ${heightMm} mm (${widthIn} × ${heightIn} in)`],
    ['File size', formatBytes(properties.fileSizeBytes)],
    ['Created', formatPdfDate(properties.creationDate)],
  ];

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
            Document Properties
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

        <dl className="divide-y divide-zinc-100 dark:divide-zinc-800/80 px-5 py-2">
          {rows.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[120px_1fr] gap-3 py-2 text-xs">
              <dt className="font-medium text-zinc-500 dark:text-zinc-400">{label}</dt>
              <dd className="truncate text-zinc-900 dark:text-zinc-100 tabular-nums" title={value}>
                {value}
              </dd>
            </div>
          ))}
        </dl>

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
