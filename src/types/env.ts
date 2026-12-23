export interface ElectronOpenPdfPayload {
  filePath: string;
  fileName: string;
  bytes: Uint8Array;
}

export interface ElectronAPI {
  isElectron: boolean;
  getInitialPdfFiles: () => Promise<ElectronOpenPdfPayload[]>;
  onOpenPdfFile: (callback: (payload: ElectronOpenPdfPayload) => void) => () => void;
  readPdfByPath: (filePath: string) => Promise<ElectronOpenPdfPayload | null>;
}

declare global {
  const __IS_NATIVE_EXE__: boolean;

  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export function isRunningAsNativeExe(): boolean {
  try {
    if (typeof __IS_NATIVE_EXE__ !== 'undefined' && __IS_NATIVE_EXE__) return true;
  } catch {
    // ignore
  }
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_NATIVE_EXE === 'true') {
    return true;
  }
  if (typeof window !== 'undefined' && Boolean(window.electronAPI?.isElectron)) {
    return true;
  }
  return false;
}
