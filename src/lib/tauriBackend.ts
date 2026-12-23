import type { DocumentProperties } from '../components/PropertiesModal';
import type {
  AnnotationEntry,
  BookmarkEntry,
  OutlineNode,
} from '../components/Sidebar';
import type { BlueLightSettings } from '../components/BlueLightControl';
import type { DocumentViewState, OptimisticSnapshot } from './optimisticStore';

export interface TauriPdfFilePayload {
  filePath: string;
  fileName: string;
  bytesBase64: string;
  fileSizeBytes: number;
}

export interface RustSearchSnippet {
  index: number;
  pageNumber: number;
  before: string;
  matchText: string;
  after: string;
}

export interface OptimisticApplyResult<T> {
  token: number;
  version: number;
  current: T;
}

export interface BackendRuntimeInfo {
  runtime: string;
  pdfParser: string;
  pdfiumEnabled: boolean;
  metadataCacheEntries: number;
  pendingOptimisticOps: number;
}

interface TauriInternals {
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: TauriInternals;
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && typeof window.__TAURI_INTERNALS__?.invoke === 'function';
}

function invokeRust<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauriRuntime()) {
    return Promise.reject(new Error(`Tauri runtime unavailable for command: ${cmd}`));
  }
  return window.__TAURI_INTERNALS__!.invoke<T>(cmd, args);
}

/**
 * Typed client for the Rust/lopdf Tauri 2 backend.
 * Additive module: does not alter any existing frontend UI code.
 */
export const tauriBackend = {
  // File opening & dialogs
  getInitialPdfFiles: () => invokeRust<TauriPdfFilePayload[]>('get_initial_pdf_files'),
  readPdfByPath: (filePath: string) =>
    invokeRust<TauriPdfFilePayload>('read_pdf_by_path', { filePath }),
  openPdfDialog: () => invokeRust<TauriPdfFilePayload | null>('open_pdf_dialog'),

  // Rust lopdf parsing, search & structural PDF editing
  getPdfMetadata: (filePath: string) =>
    invokeRust<DocumentProperties>('get_pdf_metadata', { filePath }),
  getPdfOutline: (filePath: string) => invokeRust<OutlineNode[]>('get_pdf_outline', { filePath }),
  extractPageText: (filePath: string, pageNumber: number) =>
    invokeRust<string>('extract_page_text', { filePath, pageNumber }),
  searchPdfText: (
    filePath: string,
    query: string,
    caseSensitive = false,
    maxResults = 500
  ) =>
    invokeRust<RustSearchSnippet[]>('search_pdf_text', {
      filePath,
      query,
      caseSensitive,
      maxResults,
    }),
  deletePdfPages: (inputPath: string, pagesToDelete: number[], outputPath: string) =>
    invokeRust<number>('delete_pdf_pages', { inputPath, pagesToDelete, outputPath }),
  splitPdf: (inputPath: string, keepPages: number[], outputPath: string) =>
    invokeRust<number>('split_pdf', { inputPath, keepPages, outputPath }),
  rotatePdfPages: (
    inputPath: string,
    targetPages: number[],
    deltaDegrees: number,
    outputPath: string
  ) =>
    invokeRust<number>('rotate_pdf_pages', {
      inputPath,
      targetPages,
      deltaDegrees,
      outputPath,
    }),
  mergePdfs: (inputPaths: string[], outputPath: string) =>
    invokeRust<number>('merge_pdfs', { inputPaths, outputPath }),

  // Optional native PDFium thumbnail rendering (available when built with `--features pdfium`)
  renderThumbnailPng: (filePath: string, pageNumber: number, targetWidthPx: number) =>
    invokeRust<string>('render_thumbnail_png', { filePath, pageNumber, targetWidthPx }),

  // Memory & runtime info
  clearPdfCache: () => invokeRust<number>('clear_pdf_cache'),
  getRuntimeInfo: () => invokeRust<BackendRuntimeInfo>('get_backend_runtime_info'),
  openDefaultAppsSettings: () => invokeRust<void>('open_windows_default_apps'),
  releaseDocumentState: (docKey: string) =>
    invokeRust<void>('release_document_state', { docKey }),

  // In-memory OptimisticStore<T> commands
  getOptimisticSnapshot: () => invokeRust<OptimisticSnapshot>('get_optimistic_snapshot'),

  applyAnnotations: (docKey: string, entries: AnnotationEntry[]) =>
    invokeRust<OptimisticApplyResult<AnnotationEntry[]>>('apply_annotations', {
      docKey,
      entries,
    }),
  commitAnnotations: (token: number) =>
    invokeRust<number | null>('commit_annotations', { token }),
  rollbackAnnotations: (token: number) =>
    invokeRust<boolean>('rollback_annotations', { token }),

  applyBookmarks: (docKey: string, entries: BookmarkEntry[]) =>
    invokeRust<OptimisticApplyResult<BookmarkEntry[]>>('apply_bookmarks', {
      docKey,
      entries,
    }),
  commitBookmarks: (token: number) => invokeRust<number | null>('commit_bookmarks', { token }),
  rollbackBookmarks: (token: number) => invokeRust<boolean>('rollback_bookmarks', { token }),

  applyViewState: (docKey: string, viewState: DocumentViewState) =>
    invokeRust<OptimisticApplyResult<DocumentViewState>>('apply_view_state', {
      docKey,
      viewState,
    }),
  commitViewState: (token: number) => invokeRust<number | null>('commit_view_state', { token }),
  rollbackViewState: (token: number) => invokeRust<boolean>('rollback_view_state', { token }),

  applyBlueLight: (settings: BlueLightSettings) =>
    invokeRust<OptimisticApplyResult<BlueLightSettings>>('apply_blue_light', { settings }),
  commitBlueLight: (token: number) => invokeRust<number | null>('commit_blue_light', { token }),
  rollbackBlueLight: (token: number) => invokeRust<boolean>('rollback_blue_light', { token }),
};
