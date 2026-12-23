import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Contrast,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  FilePlus2,
  FileText,
  FolderOpen,
  Info,
  Keyboard,
  Maximize2,
  Menu,
  Minus,
  Moon,
  MoreVertical,
  PanelLeft,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  Scan,
  ScrollText,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { PdfPageCanvas, type MemoryMode, type SearchMatch } from './components/PdfPageCanvas';
import {
  Sidebar,
  type AnnotationEntry,
  type AttachmentEntry,
  type BookmarkEntry,
  type OutlineNode,
  type SearchSnippetResult,
  type SidebarTab,
} from './components/Sidebar';
import {
  BlueLightPanel,
  DEFAULT_BLUE_LIGHT,
  type BlueLightSettings,
} from './components/BlueLightControl';
import { SettingsModal, type ColorTheme } from './components/SettingsModal';
import { PropertiesModal, type DocumentProperties } from './components/PropertiesModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { Win11PortModal } from './components/Win11PortModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AnimatedPdfLogo, DragPdfIcon } from './components/AppLogo';
import { isRunningAsNativeExe, type ElectronOpenPdfPayload } from './types/env';
import { isTauriRuntime, tauriBackend } from './lib/tauriBackend';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type ZoomMode = 'custom' | 'fit-width' | 'fit-page';

const THEME_STORAGE_KEY = 'evince-win11-theme';
const COLOR_THEME_STORAGE_KEY = 'evince-win11-color-theme';
const BOOKMARKS_STORAGE_KEY = 'evince-win11-bookmarks';
const ANNOTATIONS_STORAGE_KEY = 'evince-win11-annotations';
const BLUELIGHT_STORAGE_KEY = 'evince-win11-bluelight';
const MEMORY_STORAGE_KEY = 'evince-win11-memory-mode';

const SAMPLE_DOC_NAME = 'PDF VIEWER — User Guide.pdf';
const IS_NATIVE_EXE = isRunningAsNativeExe();

interface LaunchParams {
  files?: Array<{ getFile: () => Promise<File> }>;
}

interface LaunchQueue {
  setConsumer: (consumer: (params: LaunchParams) => void) => void;
}

declare global {
  interface Window {
    launchQueue?: LaunchQueue;
  }
}

interface DetailedMatch extends SearchMatch {
  before: string;
  match: string;
  after: string;
}

// Each inactive tab keeps only compact metadata + source File/bytes (never live PDFDocumentProxy or canvases)
interface OpenPdfTab {
  id: string;
  name: string;
  numPages: number;
  sizeBytes: number;
  source: { type: 'file'; file: File } | { type: 'bytes'; bytes: Uint8Array };
  lastPage: number;
  zoomMode: ZoomMode;
  scale: number;
  rotation: number;
}

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const viewportRef = useRef<HTMLElement | null>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const rawBytesRef = useRef<Uint8Array | null>(null);
  const loadingTaskRef = useRef<pdfjsLib.PDFDocumentLoadingTask | null>(null);
  const loadSeqRef = useRef(0);
  const mainMenuRef = useRef<HTMLDivElement | null>(null);
  const overflowMenuRef = useRef<HTMLDivElement | null>(null);
  const blueLightRef = useRef<HTMLDivElement | null>(null);
  const tabsDropdownRef = useRef<HTMLDivElement | null>(null);
  const dragDepthRef = useRef(0);

  const zoomAnchorRef = useRef<{
    pageNumber: number;
    ratioY: number;
    ratioX: number;
  } | null>(null);
  const pendingCenterPageRef = useRef<number | null>(null);
  const pageSizesRef = useRef<Map<number, { width: number; height: number }>>(new Map());
  const pageSizesDocRef = useRef<PDFDocumentProxy | null>(null);
  const fitSeqRef = useRef(0);
  const scaleRef = useRef(1);
  const isZoomingRef = useRef(false);
  const zoomUnlockTimerRef = useRef<number | null>(null);

  // Multi-tab state (only active tab holds decoded PDFDocumentProxy in RAM)
  const [openTabs, setOpenTabs] = useState<OpenPdfTab[]>([]);
  const openTabsRef = useRef<OpenPdfTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const activeTabIdRef = useRef<string | null>(null);

  useEffect(() => {
    openTabsRef.current = openTabs;
  }, [openTabs]);
  useEffect(() => {
    activeTabIdRef.current = activeTabId;
  }, [activeTabId]);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [docName, setDocName] = useState('PDF VIEWER');
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [basePageSize, setBasePageSize] = useState({ width: 595, height: 842 });
  const [outline, setOutline] = useState<OutlineNode[]>([]);
  const [attachments, setAttachments] = useState<AttachmentEntry[]>([]);
  const [properties, setProperties] = useState<DocumentProperties | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // View state
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit-page');
  const [scale, setScale] = useState(1);
  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);
  const [rotation, setRotation] = useState(0);
  const [continuous, setContinuous] = useState(true);
  const [dualPage, setDualPage] = useState(false);
  const [inverted, setInverted] = useState(false);
  const [memoryMode, setMemoryMode] = useState<MemoryMode>(() => {
    try {
      const saved = localStorage.getItem(MEMORY_STORAGE_KEY);
      if (saved === 'low' || saved === 'balanced' || saved === 'sharp') return saved;
    } catch {
      // ignore
    }
    return 'balanced';
  });
  const [isDark, setIsDark] = useState(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved) return saved === 'dark';
    } catch {
      // ignore
    }
    return false;
  });
  const [colorTheme, setColorTheme] = useState<ColorTheme>(() => {
    try {
      const saved = localStorage.getItem(COLOR_THEME_STORAGE_KEY);
      if (
        saved === 'classic' ||
        saved === 'ember' ||
        saved === 'indigo' ||
        saved === 'emerald'
      ) {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'classic';
  });
  const [isPresentation, setIsPresentation] = useState(false);

  // Blue Light Filter
  const [blueLight, setBlueLight] = useState<BlueLightSettings>(() => {
    try {
      const saved = localStorage.getItem(BLUELIGHT_STORAGE_KEY);
      if (saved) return { ...DEFAULT_BLUE_LIGHT, ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return DEFAULT_BLUE_LIGHT;
  });

  // Chrome & modals
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('thumbnails');
  const [mainMenuOpen, setMainMenuOpen] = useState(false);
  const [overflowMenuOpen, setOverflowMenuOpen] = useState(false);
  const [blueLightOpen, setBlueLightOpen] = useState(false);
  const [tabsDropdownOpen, setTabsDropdownOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showProperties, setShowProperties] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showWin11Modal, setShowWin11Modal] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Search state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [searchMatches, setSearchMatches] = useState<DetailedMatch[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedText, setSelectedText] = useState('');
  const [copiedToast, setCopiedToast] = useState(false);

  // Bookmarks & Annotations
  const [allBookmarks, setAllBookmarks] = useState<Record<string, BookmarkEntry[]>>(() => {
    try {
      const raw = localStorage.getItem(BOOKMARKS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [allAnnotations, setAllAnnotations] = useState<Record<string, AnnotationEntry[]>>(() => {
    try {
      const raw = localStorage.getItem(ANNOTATIONS_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return {
      [SAMPLE_DOC_NAME]: [
        {
          id: 'sample-note-1',
          pageNumber: 1,
          author: 'Reader Note',
          text: 'Use the built-in Blue Light Filter (Ctrl+B) from the top bar for comfortable late-night reading.',
          color: '#f5c211',
          createdAt: Date.now(),
        },
        {
          id: 'sample-note-2',
          pageNumber: 3,
          author: 'Windows 11 Port',
          text: 'All C/Meson Windows 11 compatibility patches are saved inside evince-main/ and downloadable from the menu.',
          color: '#f5c211',
          createdAt: Date.now(),
        },
      ],
    };
  });

  // Persist prefs
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [isDark]);

  useEffect(() => {
    document.documentElement.dataset.theme = colorTheme;
    try {
      localStorage.setItem(COLOR_THEME_STORAGE_KEY, colorTheme);
    } catch {
      // ignore
    }
  }, [colorTheme]);

  useEffect(() => {
    return () => {
      if (zoomUnlockTimerRef.current) window.clearTimeout(zoomUnlockTimerRef.current);
      if (loadingTaskRef.current) {
        loadingTaskRef.current.destroy().catch(() => {});
        loadingTaskRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(BLUELIGHT_STORAGE_KEY, JSON.stringify(blueLight));
    } catch {
      // ignore
    }
  }, [blueLight]);

  useEffect(() => {
    try {
      localStorage.setItem(MEMORY_STORAGE_KEY, memoryMode);
    } catch {
      // ignore
    }
  }, [memoryMode]);

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  // Keep current tab state synced lightly (avoid pointless re-renders when values match)
  useEffect(() => {
    if (!activeTabId) return;
    setOpenTabs((prev) => {
      let changed = false;
      const next = prev.map((t) => {
        if (t.id !== activeTabId) return t;
        if (
          t.lastPage === currentPage &&
          t.zoomMode === zoomMode &&
          t.scale === scale &&
          t.rotation === rotation
        ) {
          return t;
        }
        changed = true;
        return { ...t, lastPage: currentPage, zoomMode, scale, rotation };
      });
      return changed ? next : prev;
    });
  }, [activeTabId, currentPage, zoomMode, scale, rotation]);

  // Close popovers on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (mainMenuRef.current && !mainMenuRef.current.contains(e.target as Node)) {
        setMainMenuOpen(false);
      }
      if (overflowMenuRef.current && !overflowMenuRef.current.contains(e.target as Node)) {
        setOverflowMenuOpen(false);
      }
      if (blueLightRef.current && !blueLightRef.current.contains(e.target as Node)) {
        setBlueLightOpen(false);
      }
      if (tabsDropdownRef.current && !tabsDropdownRef.current.contains(e.target as Node)) {
        setTabsDropdownOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClick);
    return () => window.removeEventListener('mousedown', handleClick);
  }, []);

  const resolveOutline = useCallback(
    async (
      doc: PDFDocumentProxy,
      rawItems: Awaited<ReturnType<PDFDocumentProxy['getOutline']>>
    ): Promise<OutlineNode[]> => {
      if (!rawItems || rawItems.length === 0) return [];
      const nodes: OutlineNode[] = [];
      for (const item of rawItems) {
        let pageNumber: number | null = null;
        try {
          if (item.dest) {
            const dest =
              typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest;
            if (Array.isArray(dest) && dest[0]) {
              const idx = await doc.getPageIndex(dest[0]);
              pageNumber = idx + 1;
            }
          }
        } catch {
          pageNumber = null;
        }
        const children = item.items?.length ? await resolveOutline(doc, item.items) : [];
        nodes.push({ title: item.title || 'Untitled section', pageNumber, items: children });
      }
      return nodes;
    },
    []
  );

  // Low-RAM loader with race-condition sequence guard so rapid tab switches never collide
  const loadTabDocument = useCallback(
    async (
      bytes: Uint8Array,
      name: string,
      restoreState?: { page?: number; zoomMode?: ZoomMode; scale?: number; rotation?: number }
    ): Promise<number | null> => {
      const seq = ++loadSeqRef.current;
      setIsLoading(true);
      setLoadError(null);
      setSearchMatches([]);
      setActiveMatchIdx(0);
      setSearchQuery('');
      pageRefs.current.clear();

      try {
        // Release previous pdf.js worker memory immediately
        if (loadingTaskRef.current) {
          const prevTask = loadingTaskRef.current;
          loadingTaskRef.current = null;
          await prevTask.destroy().catch(() => {});
        }
        if (seq !== loadSeqRef.current) return null;

        setPdfDoc(null);
        rawBytesRef.current = bytes;

        const pdfjsAssetsBase = new URL(`${import.meta.env.BASE_URL || './'}pdfjs/`, window.location.href).href;

        const task = pdfjsLib.getDocument({
          data: bytes.slice(),
          cMapUrl: `${pdfjsAssetsBase}cmaps/`,
          cMapPacked: true,
          iccUrl: `${pdfjsAssetsBase}iccs/`,
          standardFontDataUrl: `${pdfjsAssetsBase}standard_fonts/`,
          wasmUrl: `${pdfjsAssetsBase}wasm/`,
          useWasm: true,
          disableFontFace: false,
          // Do not drop high-DPI scanned textbook images (canvas swap already caps GPU size)
          maxImageSize: -1,
        });
        loadingTaskRef.current = task;
        const doc = await task.promise;

        if (seq !== loadSeqRef.current) {
          await task.destroy().catch(() => {});
          return null;
        }

        setPdfDoc(doc);
        setDocName(name);
        setNumPages(doc.numPages);

        const targetPage = Math.max(1, Math.min(doc.numPages, restoreState?.page ?? 1));
        setCurrentPage(targetPage);
        setRotation(restoreState?.rotation ?? 0);
        if (restoreState?.zoomMode) setZoomMode(restoreState.zoomMode);
        else setZoomMode('fit-page');
        if (restoreState?.scale) setScale(restoreState.scale);

        pageSizesRef.current.clear();
        pageSizesDocRef.current = doc;

        const firstPage = await doc.getPage(1);
        const vp = firstPage.getViewport({ scale: 1, rotation: firstPage.rotate });
        if (seq !== loadSeqRef.current) {
          firstPage.cleanup();
          return null;
        }
        pageSizesRef.current.set(1, { width: vp.width, height: vp.height });
        if (targetPage === 1) {
          setBasePageSize({ width: vp.width, height: vp.height });
        } else {
          const activePg = await doc.getPage(targetPage);
          const activeVp = activePg.getViewport({ scale: 1, rotation: activePg.rotate });
          if (seq !== loadSeqRef.current) {
            activePg.cleanup();
            firstPage.cleanup();
            return null;
          }
          pageSizesRef.current.set(targetPage, { width: activeVp.width, height: activeVp.height });
          setBasePageSize({ width: activeVp.width, height: activeVp.height });
          activePg.cleanup();
        }
        firstPage.cleanup();

        const rawOutline = await doc.getOutline().catch(() => null);
        const resolved = await resolveOutline(doc, rawOutline ?? []);
        if (seq !== loadSeqRef.current) return null;
        setOutline(resolved);

        try {
          const rawAtts = await doc.getAttachments();
          if (seq !== loadSeqRef.current) return null;
          if (rawAtts && typeof rawAtts === 'object') {
            const entries: AttachmentEntry[] = Object.entries(rawAtts).map(([attName, val]) => ({
              name: (val as { filename?: string }).filename || attName,
              content: (val as { content: Uint8Array }).content,
            }));
            setAttachments(entries);
          } else {
            setAttachments([]);
          }
        } catch {
          setAttachments([]);
        }

        const meta = await doc.getMetadata().catch(() => null);
        if (seq !== loadSeqRef.current) return null;
        const info = (meta?.info ?? {}) as Record<string, string>;
        setProperties({
          fileName: name,
          fileSizeBytes: bytes.byteLength,
          numPages: doc.numPages,
          pageWidthPt: vp.width,
          pageHeightPt: vp.height,
          title: info.Title,
          author: info.Author,
          subject: info.Subject,
          creator: info.Creator,
          producer: info.Producer,
          pdfVersion: info.PDFFormatVersion,
          creationDate: info.CreationDate,
        });

        // Scroll to restored page if returning to a previously opened tab
        if (targetPage > 1 && continuous) {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              if (seq !== loadSeqRef.current) return;
              pageRefs.current.get(targetPage)?.scrollIntoView({ behavior: 'auto', block: 'start' });
            });
          });
        } else {
          viewportRef.current?.scrollTo({ top: 0, left: 0 });
        }

        return doc.numPages;
      } catch (err) {
        if (seq !== loadSeqRef.current) return null;
        console.error('Failed to open PDF:', err);
        setPdfDoc(null);
        setLoadError(
          'Unable to open this PDF. It may be corrupted, unsupported, or password-protected.'
        );
        return null;
      } finally {
        if (seq === loadSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [resolveOutline, memoryMode, continuous]
  );

  // Add or switch to a PDF File tab (stores File handle so inactive tabs use ~0 bytes JS heap)
  const openFileAsTab = useCallback(
    async (file: File | undefined | null) => {
      if (!file) return;
      const existing = openTabsRef.current.find(
        (t) => t.name === file.name && t.sizeBytes === file.size
      );
      if (existing) {
        setTabsDropdownOpen(false);
        if (existing.id === activeTabIdRef.current) return;
        const buf =
          existing.source.type === 'file'
            ? new Uint8Array(await existing.source.file.arrayBuffer())
            : existing.source.bytes;
        setActiveTabId(existing.id);
        await loadTabDocument(buf, existing.name, {
          page: existing.lastPage,
          zoomMode: existing.zoomMode,
          scale: existing.scale,
          rotation: existing.rotation,
        });
        return;
      }

      const buf = new Uint8Array(await file.arrayBuffer());
      const newId = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const pages = await loadTabDocument(buf, file.name);
      if (pages) {
        setOpenTabs((prev) => [
          ...prev,
          {
            id: newId,
            name: file.name,
            numPages: pages,
            sizeBytes: file.size,
            source: { type: 'file', file },
            lastPage: 1,
            zoomMode: 'fit-page',
            scale: 1,
            rotation: 0,
          },
        ]);
        setActiveTabId(newId);
        if (openTabsRef.current.length === 0) {
          setSidebarOpen(true);
        }
      }
    },
    [loadTabDocument]
  );

  // Open multiple dropped/selected files sequentially without race conditions
  const openFilesBatch = useCallback(
    async (files: File[]) => {
      const pdfs = files.filter(
        (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
      );
      if (pdfs.length === 0) return;

      for (let i = 0; i < pdfs.length; i++) {
        await openFileAsTab(pdfs[i]);
      }
    },
    [openFileAsTab]
  );

  // Helper to convert Electron IPC payload into a File tab seamlessly
  const openElectronPayload = useCallback(
    async (payload: ElectronOpenPdfPayload) => {
      const copy = payload.bytes instanceof Uint8Array ? payload.bytes : new Uint8Array(payload.bytes);
      const file = new File([copy.slice().buffer as ArrayBuffer], payload.fileName, {
        type: 'application/pdf',
      });
      await openFileAsTab(file);
    },
    [openFileAsTab]
  );

  const openFileAsTabRef = useRef(openFileAsTab);
  const openElectronPayloadRef = useRef(openElectronPayload);
  useEffect(() => {
    openFileAsTabRef.current = openFileAsTab;
    openElectronPayloadRef.current = openElectronPayload;
  }, [openFileAsTab, openElectronPayload]);

  // Check if Windows 11 Electron launched with a double-clicked PDF; otherwise show the welcome logo screen
  useEffect(() => {
    let mounted = true;
    const init = async () => {
      if (window.electronAPI?.getInitialPdfFiles) {
        try {
          const initialFiles = await window.electronAPI.getInitialPdfFiles();
          if (mounted && initialFiles.length > 0) {
            for (const item of initialFiles) {
              await openElectronPayloadRef.current(item);
            }
          }
        } catch (err) {
          console.error('Failed loading initial Electron PDF:', err);
        }
      }
    };
    init();
    return () => {
      mounted = false;
    };
  }, []);

  // Listen for additional PDFs double-clicked in Windows 11 Explorer while app is already open
  useEffect(() => {
    if (!window.electronAPI?.onOpenPdfFile) return;
    return window.electronAPI.onOpenPdfFile((payload) => {
      openElectronPayloadRef.current(payload);
    });
  }, []);

  // Switch tab: unloads old PDF worker & canvases, loads selected tab cleanly
  const switchToTab = useCallback(
    async (tab: OpenPdfTab) => {
      setTabsDropdownOpen(false);
      if (tab.id === activeTabIdRef.current) return;
      const bytes =
        tab.source.type === 'file'
          ? new Uint8Array(await tab.source.file.arrayBuffer())
          : tab.source.bytes;
      setActiveTabId(tab.id);
      await loadTabDocument(bytes, tab.name, {
        page: tab.lastPage,
        zoomMode: tab.zoomMode,
        scale: tab.scale,
        rotation: tab.rotation,
      });
    },
    [loadTabDocument]
  );

  // Close a tab cleanly and free its memory
  const closeTab = useCallback(
    async (tabId: string) => {
      const currentList = openTabsRef.current;
      const idx = currentList.findIndex((t) => t.id === tabId);
      if (idx === -1) return;
      const nextTabs = currentList.filter((t) => t.id !== tabId);
      setOpenTabs(nextTabs);

      if (tabId !== activeTabIdRef.current) return;

      if (nextTabs.length === 0) {
        loadSeqRef.current++;
        if (loadingTaskRef.current) {
          await loadingTaskRef.current.destroy().catch(() => {});
          loadingTaskRef.current = null;
        }
        rawBytesRef.current = null;
        setPdfDoc(null);
        setActiveTabId(null);
        setDocName('PDF VIEWER');
        setSidebarOpen(false);
        setNumPages(0);
        setCurrentPage(1);
        setRotation(0);
        setZoomMode('fit-page');
        setScale(1);
        setOutline([]);
        setAttachments([]);
        setProperties(null);
        setLoadError(null);
        setSearchQuery('');
        setSearchMatches([]);
        setTabsDropdownOpen(false);
        return;
      }

      const fallback = nextTabs[Math.min(idx, nextTabs.length - 1)];
      setActiveTabId(fallback.id);
      const bytes =
        fallback.source.type === 'file'
          ? new Uint8Array(await fallback.source.file.arrayBuffer())
          : fallback.source.bytes;
      await loadTabDocument(bytes, fallback.name, {
        page: fallback.lastPage,
        zoomMode: fallback.zoomMode,
        scale: fallback.scale,
        rotation: fallback.rotation,
      });
    },
    [loadTabDocument]
  );

  // Windows 11 PWA File Handling API support (registered once using ref)
  useEffect(() => {
    if (!window.launchQueue) return;
    window.launchQueue.setConsumer(async (params) => {
      if (!params.files || params.files.length === 0) return;
      for (const handle of params.files) {
        const file = await handle.getFile();
        if (file && file.name.toLowerCase().endsWith('.pdf')) {
          await openFileAsTabRef.current(file);
        }
      }
    });
  }, []);

  // Per-page spread helper matching renderedRows exactly (handles mixed A4 portrait/landscape/custom sizes)
  const getSpreadPages = useCallback(
    (pg: number): number[] => {
      if (!numPages) return [pg];
      const clamped = Math.max(1, Math.min(numPages, pg));
      if (!(dualPage && numPages > 1)) return [clamped];
      if (!continuous) {
        return clamped + 1 <= numPages ? [clamped, clamped + 1] : [clamped];
      }
      const start = clamped % 2 === 1 ? clamped : clamped - 1;
      return start + 1 <= numPages ? [start, start + 1] : [start];
    },
    [dualPage, numPages, continuous]
  );

  // Cached natural (intrinsic rotation applied) page size lookup
  const getPageNaturalSize = useCallback(
    async (pg: number): Promise<{ width: number; height: number }> => {
      if (pageSizesDocRef.current !== pdfDoc) {
        pageSizesRef.current.clear();
        pageSizesDocRef.current = pdfDoc;
      }
      const cached = pageSizesRef.current.get(pg);
      if (cached) return cached;
      if (!pdfDoc || pg < 1 || pg > pdfDoc.numPages) return basePageSize;
      try {
        const page = await pdfDoc.getPage(pg);
        const vp = page.getViewport({ scale: 1, rotation: page.rotate });
        const size = { width: vp.width, height: vp.height };
        if (pageSizesDocRef.current === pdfDoc) {
          pageSizesRef.current.set(pg, size);
        }
        page.cleanup();
        return size;
      } catch {
        return basePageSize;
      }
    },
    [pdfDoc, basePageSize]
  );

  // Detect the page currently closest to viewport center
  const detectCenteredPage = useCallback((): number => {
    const root = viewportRef.current;
    if (!root || pageRefs.current.size === 0) return currentPage;
    const rootRect = root.getBoundingClientRect();
    const centerY = rootRect.top + rootRect.height / 2;
    let bestPage = currentPage;
    let bestDist = Infinity;
    pageRefs.current.forEach((el, pg) => {
      const rect = el.getBoundingClientRect();
      const dist = Math.abs(rect.top + rect.height / 2 - centerY);
      if (dist < bestDist) {
        bestDist = dist;
        bestPage = pg;
      }
    });
    return bestPage;
  }, [currentPage]);

  // Center a page (or its dual-page row) cleanly inside the viewport
  const centerPageInViewport = useCallback((pg: number, smooth = false) => {
    const root = viewportRef.current;
    const el = pageRefs.current.get(pg);
    if (!root || !el) return;
    const target = el.parentElement && el.parentElement.parentElement ? el.parentElement : el;
    const rootRect = root.getBoundingClientRect();
    const elRect = target.getBoundingClientRect();
    const rawTop =
      elRect.top - rootRect.top + root.scrollTop - (root.clientHeight - elRect.height) / 2;
    const maxTop = Math.max(0, root.scrollHeight - root.clientHeight);
    const nextTop = Math.max(0, Math.min(maxTop, rawTop));
    const maxLeft = Math.max(0, root.scrollWidth - root.clientWidth);
    const nextLeft = Math.max(0, maxLeft / 2);
    if (smooth) {
      root.scrollTo({ top: nextTop, left: nextLeft, behavior: 'smooth' });
    } else {
      root.scrollTop = nextTop;
      root.scrollLeft = nextLeft;
    }
  }, []);

  // Exact fit scale calculator for any page size (vertical A4, horizontal A4, or custom dimensions)
  const computeFitScale = useCallback(
    (
      mode: ZoomMode,
      targetPage?: number,
      options?: { anchorOnChange?: boolean; centerAfter?: boolean }
    ) => {
      const container = viewportRef.current;
      if (!container || mode === 'custom') return;
      const pg = targetPage ?? currentPage;
      const seq = ++fitSeqRef.current;
      const padX = isPresentation ? 36 : 56;
      const padY = isPresentation ? 36 : 56;
      const availW = Math.max(120, container.clientWidth - padX);
      const availH = Math.max(120, container.clientHeight - padY);
      const isRotated = rotation === 90 || rotation === 270;
      const spreadPages = getSpreadPages(pg);

      const applyFromSizes = (sizes: Array<{ width: number; height: number }>) => {
        if (seq !== fitSeqRef.current) return;
        let effectiveW = 0;
        let effectiveH = 0;
        for (let i = 0; i < sizes.length; i++) {
          const s = sizes[i];
          const pw = Math.max(1, isRotated ? s.height : s.width);
          const ph = Math.max(1, isRotated ? s.width : s.height);
          effectiveW += pw;
          if (i > 0) effectiveW += 16;
          if (ph > effectiveH) effectiveH = ph;
        }
        if (effectiveW <= 0 || effectiveH <= 0) return;

        // Slight 0.998 safety margin + floor rounding prevents 1px overflow scrollbars
        const rawScale =
          mode === 'fit-width'
            ? (availW / effectiveW) * 0.998
            : Math.min(availW / effectiveW, availH / effectiveH) * 0.998;
        const clamped = Math.max(0.1, Math.min(4.5, rawScale));
        const nextScale = Math.floor(clamped * 1000) / 1000;
        const changed = Math.abs(nextScale - scaleRef.current) > 0.002;

        if (changed) {
          if (options?.centerAfter) {
            zoomAnchorRef.current = null;
            pendingCenterPageRef.current = pg;
            isZoomingRef.current = true;
            if (zoomUnlockTimerRef.current) window.clearTimeout(zoomUnlockTimerRef.current);
            zoomUnlockTimerRef.current = window.setTimeout(() => {
              isZoomingRef.current = false;
            }, 320);
          } else if (options?.anchorOnChange) {
            const root = viewportRef.current;
            const el = pageRefs.current.get(pg);
            if (root && el) {
              const rootRect = root.getBoundingClientRect();
              const r = el.getBoundingClientRect();
              const centerY = rootRect.top + rootRect.height / 2;
              const centerX = rootRect.left + rootRect.width / 2;
              zoomAnchorRef.current = {
                pageNumber: pg,
                ratioY: Math.max(0, Math.min(1, (centerY - r.top) / Math.max(1, r.height))),
                ratioX: Math.max(0, Math.min(1, (centerX - r.left) / Math.max(1, r.width))),
              };
              isZoomingRef.current = true;
              if (zoomUnlockTimerRef.current) window.clearTimeout(zoomUnlockTimerRef.current);
              zoomUnlockTimerRef.current = window.setTimeout(() => {
                isZoomingRef.current = false;
              }, 280);
            }
          }
          setScale(nextScale);
        } else if (options?.centerAfter) {
          pendingCenterPageRef.current = null;
          isZoomingRef.current = true;
          if (zoomUnlockTimerRef.current) window.clearTimeout(zoomUnlockTimerRef.current);
          zoomUnlockTimerRef.current = window.setTimeout(() => {
            isZoomingRef.current = false;
          }, 360);
          requestAnimationFrame(() => centerPageInViewport(pg, true));
        }
      };

      const allCached = spreadPages.every((p) =>
        pageSizesDocRef.current === pdfDoc && pageSizesRef.current.has(p)
      );
      if (allCached) {
        applyFromSizes(spreadPages.map((p) => pageSizesRef.current.get(p)!));
        return;
      }

      Promise.all(spreadPages.map((p) => getPageNaturalSize(p))).then(applyFromSizes);
    },
    [
      currentPage,
      isPresentation,
      rotation,
      getSpreadPages,
      pdfDoc,
      getPageNaturalSize,
      centerPageInViewport,
    ]
  );

  useEffect(() => {
    if (zoomMode === 'custom' || !pdfDoc) return;
    const shouldCenter = pendingCenterPageRef.current === currentPage;
    computeFitScale(zoomMode, currentPage, {
      anchorOnChange: continuous && !shouldCenter,
      centerAfter: shouldCenter,
    });
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => computeFitScale(zoomMode, currentPage));
    ro.observe(el);
    return () => ro.disconnect();
  }, [zoomMode, pdfDoc, currentPage, continuous, computeFitScale]);

  const registerPageRef = useCallback((pg: number, el: HTMLDivElement | null) => {
    if (el) pageRefs.current.set(pg, el);
    else pageRefs.current.delete(pg);
  }, []);

  // Smart center-page zoom anchor (keeps page number steady even when 3–4 pages are visible!)
  const captureCenterZoomAnchor = useCallback(() => {
    const root = viewportRef.current;
    if (!root || pageRefs.current.size === 0) return;

    const rootRect = root.getBoundingClientRect();
    const centerY = rootRect.top + rootRect.height / 2;
    const centerX = rootRect.left + rootRect.width / 2;

    let bestPage = currentPage;
    let bestDist = Infinity;
    let bestRect: DOMRect | null = null;

    pageRefs.current.forEach((el, pg) => {
      const rect = el.getBoundingClientRect();
      const pageCenterY = rect.top + rect.height / 2;
      const dist = Math.abs(pageCenterY - centerY);
      if (dist < bestDist) {
        bestDist = dist;
        bestPage = pg;
        bestRect = rect;
      }
    });

    if (bestRect) {
      const r = bestRect as DOMRect;
      const ratioY = Math.max(0, Math.min(1, (centerY - r.top) / Math.max(1, r.height)));
      const ratioX = Math.max(0, Math.min(1, (centerX - r.left) / Math.max(1, r.width)));
      zoomAnchorRef.current = { pageNumber: bestPage, ratioY, ratioX };
      setCurrentPage(bestPage);
      isZoomingRef.current = true;
      if (zoomUnlockTimerRef.current) window.clearTimeout(zoomUnlockTimerRef.current);
      zoomUnlockTimerRef.current = window.setTimeout(() => {
        isZoomingRef.current = false;
      }, 280);
    }
  }, [currentPage]);

  useLayoutEffect(() => {
    const pendingCenter = pendingCenterPageRef.current;
    const anchor = zoomAnchorRef.current;
    const root = viewportRef.current;
    if (!root) return;

    if (pendingCenter !== null) {
      centerPageInViewport(pendingCenter, false);
      const rafId = requestAnimationFrame(() => {
        centerPageInViewport(pendingCenter, false);
        pendingCenterPageRef.current = null;
      });
      return () => cancelAnimationFrame(rafId);
    }

    if (!anchor) return;

    const applyScroll = () => {
      const el = pageRefs.current.get(anchor.pageNumber);
      if (!el) return;
      const rootRect = root.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();

      const targetScreenY = rootRect.top + rootRect.height / 2;
      const anchorScreenY = elRect.top + elRect.height * anchor.ratioY;
      root.scrollTop += anchorScreenY - targetScreenY;

      const targetScreenX = rootRect.left + rootRect.width / 2;
      const anchorScreenX = elRect.left + elRect.width * anchor.ratioX;
      root.scrollLeft += anchorScreenX - targetScreenX;
    };

    applyScroll();
    const rafId = requestAnimationFrame(() => {
      applyScroll();
      zoomAnchorRef.current = null;
    });

    return () => cancelAnimationFrame(rafId);
  }, [scale, rotation, dualPage, centerPageInViewport]);

  // Smooth rAF-throttled scroll spy locked during zoom
  useEffect(() => {
    if (!continuous || !pdfDoc) return;
    const root = viewportRef.current;
    if (!root) return;
    let rafId: number | null = null;

    const handleScroll = () => {
      if (isZoomingRef.current) return;
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (isZoomingRef.current) return;
        const rootRect = root.getBoundingClientRect();
        const centerY = rootRect.top + rootRect.height * 0.5;
        let bestPage = currentPage;
        let bestDist = Infinity;
        pageRefs.current.forEach((el, pg) => {
          const rect = el.getBoundingClientRect();
          const pageCenter = rect.top + rect.height / 2;
          const dist = Math.abs(pageCenter - centerY);
          if (dist < bestDist) {
            bestDist = dist;
            bestPage = pg;
          }
        });
        if (bestPage !== currentPage) setCurrentPage(bestPage);
      });
    };

    root.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      root.removeEventListener('scroll', handleScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [continuous, pdfDoc, currentPage]);

  const jumpToPage = useCallback(
    (pg: number) => {
      const clamped = Math.max(1, Math.min(numPages || 1, pg));
      setCurrentPage(clamped);
      if (continuous) {
        requestAnimationFrame(() => {
          const el = pageRefs.current.get(clamped);
          el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      } else {
        viewportRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [numPages, continuous]
  );

  // Full-document text search
  useEffect(() => {
    if (!pdfDoc || !searchQuery.trim()) {
      setSearchMatches([]);
      setActiveMatchIdx(0);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);

    const timer = setTimeout(async () => {
      const needle = matchCase ? searchQuery : searchQuery.toLowerCase();
      const found: DetailedMatch[] = [];
      for (let p = 1; p <= pdfDoc.numPages; p++) {
        if (cancelled) return;
        const page = await pdfDoc.getPage(p);
        const tc = await page.getTextContent();
        tc.items.forEach((raw, itemIndex) => {
          const item = raw as TextItem;
          if (!item || typeof item.str !== 'string') return;
          const haystack = matchCase ? item.str : item.str.toLowerCase();
          let from = 0;
          while (from < haystack.length) {
            const idx = haystack.indexOf(needle, from);
            if (idx === -1) break;
            const beforeStart = Math.max(0, idx - 22);
            const afterEnd = Math.min(item.str.length, idx + needle.length + 28);
            found.push({
              pageNumber: p,
              itemIndex,
              start: idx,
              length: needle.length,
              before: (beforeStart > 0 ? '…' : '') + item.str.slice(beforeStart, idx),
              match: item.str.slice(idx, idx + needle.length),
              after:
                item.str.slice(idx + needle.length, afterEnd) +
                (afterEnd < item.str.length ? '…' : ''),
            });
            from = idx + Math.max(1, needle.length);
          }
        });
        page.cleanup();
      }
      if (!cancelled) {
        setSearchMatches(found);
        setActiveMatchIdx(0);
        setIsSearching(false);
        if (found.length > 0) jumpToPage(found[0].pageNumber);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pdfDoc, searchQuery, matchCase, jumpToPage]);

  const matchesByPage = useMemo(() => {
    const map = new Map<number, SearchMatch[]>();
    for (const m of searchMatches) {
      const arr = map.get(m.pageNumber);
      if (arr) arr.push(m);
      else map.set(m.pageNumber, [m]);
    }
    return map;
  }, [searchMatches]);

  const searchSnippets: SearchSnippetResult[] = useMemo(
    () =>
      searchMatches.map((m, index) => ({
        index,
        pageNumber: m.pageNumber,
        before: m.before,
        match: m.match,
        after: m.after,
      })),
    [searchMatches]
  );

  const activeMatchKey = useMemo(() => {
    const m = searchMatches[activeMatchIdx];
    return m ? `${m.pageNumber}:${m.itemIndex}:${m.start}` : null;
  }, [searchMatches, activeMatchIdx]);

  const selectSearchResult = useCallback(
    (idx: number) => {
      if (!searchMatches[idx]) return;
      setActiveMatchIdx(idx);
      jumpToPage(searchMatches[idx].pageNumber);
    },
    [searchMatches, jumpToPage]
  );

  const handleDownloadPdf = useCallback(() => {
    if (!rawBytesRef.current) return;
    const copy = rawBytesRef.current.slice();
    const blob = new Blob([copy.buffer as ArrayBuffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = docName.endsWith('.pdf') ? docName : `${docName}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [docName]);

  // Bookmarks
  const docBookmarks = allBookmarks[docName] ?? [];
  const addBookmark = useCallback(() => {
    setAllBookmarks((prev) => {
      const existing = prev[docName] ?? [];
      if (existing.some((b) => b.pageNumber === currentPage)) return prev;
      const next = {
        ...prev,
        [docName]: [
          ...existing,
          { pageNumber: currentPage, label: `Page ${currentPage}`, createdAt: Date.now() },
        ],
      };
      try {
        localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, [docName, currentPage]);

  const removeBookmark = useCallback(
    (pageNumber: number) => {
      setAllBookmarks((prev) => {
        const next = {
          ...prev,
          [docName]: (prev[docName] ?? []).filter((b) => b.pageNumber !== pageNumber),
        };
        try {
          localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    },
    [docName]
  );

  // Annotations
  const docAnnotations = allAnnotations[docName] ?? [];
  const addAnnotation = useCallback(
    (text: string) => {
      const entry: AnnotationEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        pageNumber: currentPage,
        author: 'Note',
        text,
        color: '#f5c211',
        createdAt: Date.now(),
      };
      setAllAnnotations((prev) => {
        const next = {
          ...prev,
          [docName]: [...(prev[docName] ?? []), entry],
        };
        try {
          localStorage.setItem(ANNOTATIONS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    },
    [docName, currentPage]
  );

  const removeAnnotation = useCallback(
    (id: string) => {
      setAllAnnotations((prev) => {
        const next = {
          ...prev,
          [docName]: (prev[docName] ?? []).filter((a) => a.id !== id),
        };
        try {
          localStorage.setItem(ANNOTATIONS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    },
    [docName]
  );

  // Presentation mode
  const enterPresentation = useCallback(() => {
    setIsPresentation(true);
    setContinuous(false);
    setZoomMode('fit-page');
    document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);

  const exitPresentation = useCallback(() => {
    setIsPresentation(false);
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement && isPresentation) {
        setIsPresentation(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [isPresentation]);

  const zoomIn = useCallback(() => {
    captureCenterZoomAnchor();
    setZoomMode('custom');
    setScale((s) => Math.min(4.5, Math.round(s * 1.16 * 100) / 100));
  }, [captureCenterZoomAnchor]);

  const zoomOut = useCallback(() => {
    captureCenterZoomAnchor();
    setZoomMode('custom');
    setScale((s) => Math.max(0.1, Math.round((s / 1.16) * 100) / 100));
  }, [captureCenterZoomAnchor]);

  const fitBestView = useCallback(() => {
    const targetPage = detectCenteredPage();
    pendingCenterPageRef.current = targetPage;
    setCurrentPage(targetPage);
    setZoomMode('fit-page');
    computeFitScale('fit-page', targetPage, { centerAfter: true });
  }, [detectCenteredPage, computeFitScale]);

  // Smooth Ctrl+Wheel / trackpad pinch zoom anchored to center page
  useEffect(() => {
    const root = viewportRef.current;
    if (!root) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      captureCenterZoomAnchor();
      setZoomMode('custom');
      const factor = Math.exp(-e.deltaY * 0.0022);
      setScale((s) => Math.max(0.1, Math.min(4.5, Math.round(s * factor * 100) / 100)));
    };
    root.addEventListener('wheel', onWheel, { passive: false });
    return () => root.removeEventListener('wheel', onWheel);
  }, [captureCenterZoomAnchor]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

      if (e.key === 'Escape') {
        if (showSettings) setShowSettings(false);
        else if (showWin11Modal) setShowWin11Modal(false);
        else if (showProperties) setShowProperties(false);
        else if (showShortcuts) setShowShortcuts(false);
        else if (blueLightOpen) setBlueLightOpen(false);
        else if (tabsDropdownOpen) setTabsDropdownOpen(false);
        else if (searchOpen) {
          setSearchOpen(false);
          setSearchQuery('');
        }
        else if (isPresentation) exitPresentation();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        const activeSel = window.getSelection()?.toString().trim() ?? '';
        if (activeSel && activeSel.length <= 120) {
          setSearchQuery(activeSel);
        }
        setSidebarOpen(true);
        setSearchOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        fileInputRef.current?.click();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setBlueLight((prev) => ({
          ...prev,
          enabled: !prev.enabled,
          strength: prev.strength === 0 ? 35 : prev.strength,
        }));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setInverted((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setIsDark((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        zoomIn();
      } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        zoomOut();
      } else if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        captureCenterZoomAnchor();
        setZoomMode('custom');
        setScale(1);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        captureCenterZoomAnchor();
        setZoomMode('fit-width');
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowRight') {
        e.preventDefault();
        setRotation((r) => (r + 90) % 360);
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowLeft') {
        e.preventDefault();
        setRotation((r) => (r + 270) % 360);
      } else if (e.key === 'F9') {
        e.preventDefault();
        setSidebarOpen((v) => !v);
      } else if (e.key === 'F5') {
        e.preventDefault();
        if (isPresentation) exitPresentation();
        else enterPresentation();
      } else if (!isTyping) {
        if (
          e.key === 'j' ||
          e.key === 'PageDown' ||
          (isPresentation && (e.key === 'ArrowRight' || e.key === ' '))
        ) {
          e.preventDefault();
          jumpToPage(currentPage + (dualPage && !continuous ? 2 : 1));
        } else if (
          e.key === 'k' ||
          e.key === 'PageUp' ||
          (isPresentation && e.key === 'ArrowLeft')
        ) {
          e.preventDefault();
          jumpToPage(currentPage - (dualPage && !continuous ? 2 : 1));
        } else if (e.key === 'Home') {
          e.preventDefault();
          jumpToPage(1);
        } else if (e.key === 'End') {
          e.preventDefault();
          jumpToPage(numPages);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showSettings,
    showWin11Modal,
    showProperties,
    showShortcuts,
    blueLightOpen,
    tabsDropdownOpen,
    searchOpen,
    isPresentation,
    exitPresentation,
    enterPresentation,
    zoomIn,
    zoomOut,
    captureCenterZoomAnchor,
    jumpToPage,
    currentPage,
    dualPage,
    continuous,
    numPages,
  ]);

  const renderedRows = useMemo(() => {
    if (!numPages) return [] as number[][];
    const allPages = continuous
      ? Array.from({ length: numPages }, (_, i) => i + 1)
      : dualPage && numPages > 1
      ? [currentPage, currentPage + 1 <= numPages ? currentPage + 1 : null].filter(
          (p): p is number => p !== null
        )
      : [currentPage];

    if (!dualPage) return allPages.map((p) => [p]);
    const rows: number[][] = [];
    for (let i = 0; i < allPages.length; i += 2) {
      rows.push(allPages.slice(i, i + 2));
    }
    return rows;
  }, [numPages, continuous, dualPage, currentPage]);

  const pageAspectRatio =
    rotation === 90 || rotation === 270
      ? basePageSize.width / Math.max(1, basePageSize.height)
      : basePageSize.height / Math.max(1, basePageSize.width);

  // Blue light overlay visual calculation
  const amberAlpha = blueLight.enabled ? (blueLight.strength / 100) * 0.44 : 0;
  const dimAlpha = blueLight.enabled ? (1 - blueLight.brightness / 100) * 0.65 : 0;

  // Track selected PDF text so users get instant Copy & Find actions
  useEffect(() => {
    const handleSelectionChange = () => {
      const sel = window.getSelection();
      const raw = sel ? sel.toString() : '';
      const anchor = sel?.anchorNode;
      const inPdfPage =
        anchor && viewportRef.current
          ? viewportRef.current.contains(
              anchor.nodeType === Node.TEXT_NODE ? anchor.parentElement : anchor
            )
          : false;
      if (inPdfPage && raw.trim().length > 0) {
        setSelectedText(raw);
      } else {
        setSelectedText('');
      }
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, []);

  const copySelectedText = useCallback(async () => {
    const text = selectedText || window.getSelection()?.toString() || '';
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      document.execCommand('copy');
    }
    setCopiedToast(true);
    window.setTimeout(() => setCopiedToast(false), 1400);
  }, [selectedText]);

  const findSelectedText = useCallback(() => {
    const text = (selectedText || window.getSelection()?.toString() || '').trim();
    if (!text) return;
    setSearchQuery(text.slice(0, 120));
    setSidebarOpen(true);
    setSearchOpen(true);
  }, [selectedText]);

  const renderOverlay = () =>
    blueLight.enabled ? (
      <>
        <div
          aria-hidden="true"
          className="no-print pointer-events-none absolute inset-0 z-50 transition-colors duration-200"
          style={{
            backgroundColor: `rgba(255, 160, 50, ${amberAlpha})`,
            mixBlendMode: isDark ? 'screen' : 'multiply',
            opacity: isDark ? 0.35 : 1,
          }}
        />
        {dimAlpha > 0 && (
          <div
            aria-hidden="true"
            className="no-print pointer-events-none absolute inset-0 z-50 transition-colors duration-200"
            style={{ backgroundColor: `rgba(20, 14, 6, ${dimAlpha})` }}
          />
        )}
      </>
    ) : null;

  // Sidebar header menu
  const sidebarMenuSlot = (
    <div ref={mainMenuRef} className="relative">
      <button
        type="button"
        onClick={() => setMainMenuOpen((v) => !v)}
        aria-label="Application menu"
        title="Menu"
        className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
          mainMenuOpen
            ? 'bg-[#dedee2] dark:bg-[#3d3d44] text-zinc-900 dark:text-zinc-100'
            : 'text-zinc-700 dark:text-zinc-200 hover:bg-[#e5e5e9] dark:hover:bg-[#333338]'
        }`}
      >
        <Menu className="h-[18px] w-[18px]" strokeWidth={2} />
      </button>

      {mainMenuOpen && (
        <div className="absolute left-0 top-full mt-1.5 w-60 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#2a2a2e] py-1.5 shadow-xl z-50">
          <button
            type="button"
            onClick={() => {
              setMainMenuOpen(false);
              fileInputRef.current?.click();
            }}
            className="flex w-full items-center justify-between px-3.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <FolderOpen className="h-3.5 w-3.5 text-zinc-500" /> Open PDF...
            </span>
            <span className="text-[11px] text-zinc-400">Ctrl+O</span>
          </button>

          <button
            type="button"
            disabled={!pdfDoc}
            onClick={() => {
              setMainMenuOpen(false);
              handleDownloadPdf();
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-zinc-500" /> Save a Copy...
          </button>

          <button
            type="button"
            disabled={!pdfDoc}
            onClick={() => {
              setMainMenuOpen(false);
              window.print();
            }}
            className="flex w-full items-center justify-between px-3.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Printer className="h-3.5 w-3.5 text-zinc-500" /> Print...
            </span>
            <span className="text-[11px] text-zinc-400">Ctrl+P</span>
          </button>

          <div className="my-1.5 border-t border-zinc-100 dark:border-zinc-700/70" />

          <button
            type="button"
            onClick={() => {
              setBlueLight((prev) => ({
                ...prev,
                enabled: !prev.enabled,
                strength: prev.strength === 0 ? 35 : prev.strength,
              }));
              setMainMenuOpen(false);
            }}
            className="flex w-full items-center justify-between px-3.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Eye
                className={`h-3.5 w-3.5 ${
                  blueLight.enabled ? 'text-amber-500' : 'text-zinc-500'
                }`}
              />
              Blue Light Filter
            </span>
            <span
              className={`text-[11px] font-medium ${
                blueLight.enabled ? 'text-amber-600 dark:text-amber-400' : 'text-zinc-400'
              }`}
            >
              {blueLight.enabled ? `${blueLight.strength}%` : 'Ctrl+B'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setInverted((v) => !v);
              setMainMenuOpen(false);
            }}
            className="flex w-full items-center justify-between px-3.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Contrast className="h-3.5 w-3.5 text-zinc-500" /> Night / Inverted Mode
            </span>
            <span className="text-[11px] text-zinc-400">{inverted ? 'On' : 'Ctrl+I'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsDark((v) => !v);
              setMainMenuOpen(false);
            }}
            className="flex w-full items-center justify-between px-3.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              {isDark ? (
                <Sun className="h-3.5 w-3.5 text-zinc-500" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-zinc-500" />
              )}
              {isDark ? 'Light Mode' : 'Dark Mode'}
            </span>
          </button>

          <div className="my-1.5 border-t border-zinc-100 dark:border-zinc-700/70" />

          <button
            type="button"
            onClick={() => {
              setMainMenuOpen(false);
              setShowSettings(true);
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5 text-zinc-500" /> Settings
          </button>

          {isTauriRuntime() && (
            <button
              type="button"
              onClick={() => {
                setMainMenuOpen(false);
                tauriBackend.openDefaultAppsSettings().catch(() => {});
              }}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5 theme-accent-text" /> Set as Default PDF Viewer
            </button>
          )}

          {!IS_NATIVE_EXE && !isTauriRuntime() && (
            <>
              <button
                type="button"
                onClick={() => {
                  setMainMenuOpen(false);
                  setShowWin11Modal(true);
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <FileCode2 className="h-3.5 w-3.5 theme-accent-text" /> Windows 11 EXE &amp; ZIP
              </button>

              <div className="px-3.5 py-1.5">
                <PWAInstallButton />
              </div>
            </>
          )}

          <div className="my-1.5 border-t border-zinc-100 dark:border-zinc-700/70" />

          <button
            type="button"
            disabled={!properties}
            onClick={() => {
              setMainMenuOpen(false);
              setShowProperties(true);
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
          >
            <Info className="h-3.5 w-3.5 text-zinc-500" /> Document Properties
          </button>

          <button
            type="button"
            onClick={() => {
              setMainMenuOpen(false);
              setShowShortcuts(true);
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <Keyboard className="h-3.5 w-3.5 text-zinc-500" /> Keyboard Shortcuts
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div
      className="relative flex h-screen w-screen overflow-hidden theme-app-bg text-zinc-900 dark:text-zinc-100"
      onDragEnter={(e) => {
        if (!Array.from(e.dataTransfer.types ?? []).includes('Files')) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setIsDragging(true);
      }}
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer.types ?? []).includes('Files')) return;
        e.preventDefault();
        if (!isDragging) setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (!Array.from(e.dataTransfer.types ?? []).includes('Files')) return;
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepthRef.current = 0;
        setIsDragging(false);
        const files = Array.from(e.dataTransfer.files ?? []);
        openFilesBatch(files);
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          openFilesBatch(files);
          e.target.value = '';
        }}
      />

      {/* Smooth Sliding Left Sidebar */}
      {!isPresentation && (
        <div
          style={{ width: sidebarOpen ? 264 : 0 }}
          className={`no-print shrink-0 overflow-hidden transition-[width,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            sidebarOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <Sidebar
            pdfDoc={pdfDoc}
            numPages={numPages}
            currentPage={currentPage}
            rotation={rotation}
            inverted={inverted}
            activeTab={sidebarTab}
            onTabChange={setSidebarTab}
            onJumpToPage={jumpToPage}
            outline={outline}
            annotations={docAnnotations}
            onAddAnnotation={addAnnotation}
            onRemoveAnnotation={removeAnnotation}
            bookmarks={docBookmarks}
            onAddBookmark={addBookmark}
            onRemoveBookmark={removeBookmark}
            attachments={attachments}
            searchOpen={searchOpen}
            onToggleSearch={() => {
              setSearchOpen((v) => {
                if (v) setSearchQuery('');
                return !v;
              });
            }}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            matchCase={matchCase}
            onToggleMatchCase={() => setMatchCase((v) => !v)}
            searchResults={searchSnippets}
            activeMatchIdx={activeMatchIdx}
            isSearching={isSearching}
            onSelectSearchResult={selectSearchResult}
            menuButtonSlot={sidebarMenuSlot}
            aspectRatio={pageAspectRatio}
          />
        </div>
      )}

      {/* Right Content Split Pane */}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        {!isPresentation && (
          <>
          <header className="no-print z-20 flex h-12 shrink-0 items-center justify-between gap-2 border-b theme-header-bg px-3">
            {/* Left: Sidebar Toggle + Open PDF Icon (matching user's hand-drawn placement!) */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                title="Toggle sidebar (F9)"
                aria-label="Toggle sidebar"
                className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
                  sidebarOpen
                    ? 'theme-surface-active text-zinc-900 dark:text-zinc-100'
                    : 'text-zinc-700 dark:text-zinc-200 theme-hover'
                }`}
              >
                <PanelLeft className="h-[17px] w-[17px]" strokeWidth={2} />
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Open PDF file (Ctrl+O)"
                aria-label="Open PDF file"
                className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-700 dark:text-zinc-200 hover:bg-[#ececef] dark:hover:bg-[#303036] transition-colors cursor-pointer"
              >
                <FilePlus2 className="h-[17px] w-[17px]" strokeWidth={2} />
              </button>

              {!sidebarOpen && (
                <button
                  type="button"
                  onClick={() => {
                    setSidebarOpen(true);
                    setSearchOpen(true);
                  }}
                  title="Search in document (Ctrl+F)"
                  aria-label="Search in document"
                  className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-700 dark:text-zinc-200 hover:bg-[#ececef] dark:hover:bg-[#303036] transition-colors cursor-pointer"
                >
                  <Search className="h-[17px] w-[17px]" strokeWidth={2} />
                </button>
              )}
            </div>

            {/* Center: Multi-PDF Tabs Dropdown */}
            <div ref={tabsDropdownRef} className="relative flex min-w-0 flex-1 justify-center px-2">
              <button
                type="button"
                onClick={() => setTabsDropdownOpen((v) => !v)}
                title="Switch between open PDF tabs"
                className="inline-flex max-w-full items-center gap-1.5 rounded-md px-2.5 py-1 hover:bg-[#ececef] dark:hover:bg-[#2e2e34] transition-colors cursor-pointer"
              >
                <span className="truncate text-[14px] font-bold tracking-[-0.01em] text-zinc-900 dark:text-zinc-100">
                  {docName}
                </span>
                {openTabs.length > 1 && (
                  <span className="font-mono-num shrink-0 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    ({openTabs.length})
                  </span>
                )}
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500 dark:text-zinc-400" />
              </button>

              {tabsDropdownOpen && (
                <div className="absolute left-1/2 top-full mt-1.5 w-80 max-w-[90vw] -translate-x-1/2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#2a2a2e] py-1.5 shadow-xl z-50">
                  <div className="flex items-center justify-between px-3.5 py-1.5 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                    <span>Open PDF Tabs ({openTabs.length})</span>
                    <button
                      type="button"
                      onClick={() => {
                        setTabsDropdownOpen(false);
                        fileInputRef.current?.click();
                      }}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium theme-accent-text theme-hover cursor-pointer"
                    >
                      <Plus className="h-3 w-3" /> Open PDF
                    </button>
                  </div>

                  {openTabs.length === 0 ? (
                    <p className="px-3.5 py-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
                      No open documents
                    </p>
                  ) : (
                    <div className="max-h-64 overflow-y-auto px-1.5 space-y-0.5">
                      {openTabs.map((tab) => {
                        const isActive = tab.id === activeTabId;
                        return (
                          <div
                            key={tab.id}
                            className={`group flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 transition-colors ${
                              isActive
                                ? 'bg-[#e8e8ec] dark:bg-[#3a3a42]'
                                : 'hover:bg-zinc-100 dark:hover:bg-zinc-800'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => switchToTab(tab)}
                              className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                            >
                              {isActive ? (
                                <Check className="h-3.5 w-3.5 shrink-0 theme-accent-text" />
                              ) : (
                                <FileText className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                                  {tab.name}
                                </p>
                                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                                  Page {tab.lastPage} of {tab.numPages}
                                </p>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                closeTab(tab.id);
                              }}
                              title="Close tab"
                              aria-label={`Close ${tab.name}`}
                              className="rounded p-1 text-zinc-400 hover:bg-black/10 hover:text-zinc-800 dark:hover:bg-white/10 dark:hover:text-zinc-100 cursor-pointer shrink-0"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right: Page Box + "of N" + Light/Dark + Blue Light + View Menu + Settings Gear */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="flex items-center gap-1.5 mr-0.5">
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Current page"
                  value={pageInput}
                  disabled={!pdfDoc}
                  onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ''))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      const n = parseInt(pageInput, 10);
                      if (!Number.isNaN(n)) jumpToPage(n);
                    }
                  }}
                  onBlur={() => {
                    const n = parseInt(pageInput, 10);
                    if (!Number.isNaN(n)) jumpToPage(n);
                    else setPageInput(String(currentPage));
                  }}
                  className="font-mono-num h-8 w-12 rounded-md theme-surface-muted px-2 text-right text-[13px] font-medium text-zinc-900 dark:text-zinc-100 disabled:opacity-45 focus:outline-none theme-focus"
                />
                <span className="font-mono-num text-[13px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                  of {numPages || '–'}
                </span>
              </div>

              {/* One-click Light / Dark Mode Switch */}
              <button
                type="button"
                onClick={() => setIsDark((v) => !v)}
                title={isDark ? 'Switch to Light Mode (Ctrl+D)' : 'Switch to Dark Mode (Ctrl+D)'}
                aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-700 dark:text-zinc-200 hover:bg-[#ececef] dark:hover:bg-[#303036] transition-colors cursor-pointer"
              >
                {isDark ? (
                  <Sun className="h-[17px] w-[17px]" strokeWidth={2} />
                ) : (
                  <Moon className="h-[17px] w-[17px]" strokeWidth={2} />
                )}
              </button>

              {/* Built-in Blue Light Filter */}
              <div ref={blueLightRef} className="relative">
                <button
                  type="button"
                  onClick={() => setBlueLightOpen((v) => !v)}
                  title="Blue Light Filter (Ctrl+B)"
                  aria-label="Blue Light Filter"
                  className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
                    blueLight.enabled
                      ? 'bg-amber-100 text-amber-700 hover:bg-amber-200/80 dark:bg-amber-500/20 dark:text-amber-300'
                      : blueLightOpen
                      ? 'bg-[#e3e3e6] dark:bg-[#38383f] text-zinc-900 dark:text-zinc-100'
                      : 'text-zinc-700 dark:text-zinc-200 hover:bg-[#ececef] dark:hover:bg-[#303036]'
                  }`}
                >
                  <Eye className="h-[17px] w-[17px]" strokeWidth={2} />
                </button>
                {blueLightOpen && (
                  <div className="absolute right-0 top-full mt-2 z-50">
                    <BlueLightPanel settings={blueLight} onChange={setBlueLight} />
                  </div>
                )}
              </div>

              {/* Vertical 3-dot View Menu */}
              <div ref={overflowMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setOverflowMenuOpen((v) => !v)}
                  aria-label="View options"
                  title="View options"
                  className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
                    overflowMenuOpen
                      ? 'bg-[#e3e3e6] dark:bg-[#38383f] text-zinc-900 dark:text-zinc-100'
                      : 'text-zinc-700 dark:text-zinc-200 hover:bg-[#ececef] dark:hover:bg-[#303036]'
                  }`}
                >
                  <MoreVertical className="h-[17px] w-[17px]" strokeWidth={2} />
                </button>

                {overflowMenuOpen && (
                  <div className="absolute right-0 top-full mt-1.5 w-56 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#2a2a2e] py-1.5 shadow-xl z-50">
                    <div className="flex items-center justify-between px-3.5 py-1.5">
                      <span className="text-xs text-zinc-500 dark:text-zinc-400">Rotate</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setRotation((r) => (r + 270) % 360)}
                          title="Rotate left"
                          className="rounded p-1 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRotation((r) => (r + 90) % 360)}
                          title="Rotate right"
                          className="rounded p-1 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between px-3.5 py-1.5">
                      <span className="text-xs text-zinc-500 dark:text-zinc-400">Zoom</span>
                      <span className="font-mono-num text-xs font-medium text-zinc-800 dark:text-zinc-200">
                        {Math.round(scale * 100)}%
                      </span>
                    </div>

                    <div className="my-1 border-t border-zinc-100 dark:border-zinc-700/70" />

                    <button
                      type="button"
                      onClick={() => {
                        fitBestView();
                        setOverflowMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between px-3.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <span>Fit Page</span>
                      {zoomMode === 'fit-page' && (
                        <span className="theme-accent-text font-semibold">•</span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        captureCenterZoomAnchor();
                        setZoomMode('fit-width');
                        setOverflowMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between px-3.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <span>Fit Width</span>
                      {zoomMode === 'fit-width' && (
                        <span className="theme-accent-text font-semibold">•</span>
                      )}
                    </button>

                    <div className="my-1 border-t border-zinc-100 dark:border-zinc-700/70" />

                    <button
                      type="button"
                      onClick={() => {
                        setContinuous((v) => !v);
                        setOverflowMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between px-3.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <ScrollText className="h-3.5 w-3.5 text-zinc-500" /> Continuous
                      </span>
                      <span className="text-[11px] font-medium theme-accent-text">
                        {continuous ? 'On' : 'Off'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDualPage((v) => !v);
                        setOverflowMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between px-3.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Columns2 className="h-3.5 w-3.5 text-zinc-500" /> Dual Page
                      </span>
                      <span className="text-[11px] font-medium theme-accent-text">
                        {dualPage ? 'On' : 'Off'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOverflowMenuOpen(false);
                        enterPresentation();
                      }}
                      className="flex w-full items-center justify-between px-3.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Maximize2 className="h-3.5 w-3.5 text-zinc-500" /> Presentation
                      </span>
                      <span className="text-[11px] text-zinc-400">F5</span>
                    </button>

                    <div className="my-1 border-t border-zinc-100 dark:border-zinc-700/70" />

                    {!IS_NATIVE_EXE && (
                      <button
                        type="button"
                        onClick={() => {
                          setOverflowMenuOpen(false);
                          setShowWin11Modal(true);
                        }}
                        className="flex w-full items-center gap-2 px-3.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 theme-hover cursor-pointer"
                      >
                        <FileCode2 className="h-3.5 w-3.5 theme-accent-text" /> Windows 11 EXE &amp; ZIP
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!properties}
                      onClick={() => {
                        setOverflowMenuOpen(false);
                        setShowProperties(true);
                      }}
                      className="flex w-full items-center gap-2 px-3.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
                    >
                      <Info className="h-3.5 w-3.5 text-zinc-500" /> Properties
                    </button>
                  </div>
                )}
              </div>

              {/* Settings Gear Icon (matching user's hand-drawn placement!) */}
              <button
                type="button"
                onClick={() => setShowSettings(true)}
                title="Settings & Memory Saver"
                aria-label="Settings"
                className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-700 dark:text-zinc-200 hover:bg-[#ececef] dark:hover:bg-[#303036] transition-colors cursor-pointer"
              >
                <Settings className="h-[17px] w-[17px]" strokeWidth={2} />
              </button>
            </div>
          </header>
          <div className="ember-accent-line shrink-0" />
          </>
        )}

        {/* Main PDF Viewport */}
        <main
          ref={viewportRef}
          className={`pdf-smooth-scroll relative flex-1 overflow-auto ${
            isPresentation ? 'bg-zinc-950 p-4' : 'theme-app-bg p-6'
          }`}
        >
          {isLoading ? (
            <div className="flex h-full items-center justify-center">
              <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Loading document...
              </div>
            </div>
          ) : loadError ? (
            <div className="flex h-full items-center justify-center p-6">
              <div className="max-w-sm rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 text-center shadow-sm">
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Could not open PDF
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {loadError}
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 rounded-md theme-accent-bg px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
                >
                  Choose another file
                </button>
              </div>
            </div>
          ) : !pdfDoc ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center select-none">
              <div className="flex flex-col items-center gap-6">
                <AnimatedPdfLogo className="w-[min(62vw,260px)] h-auto drop-shadow-[0_12px_32px_rgba(255,43,0,0.14)] dark:drop-shadow-[0_12px_32px_rgba(0,0,0,0.45)]" />

                <div className="flex flex-col items-center gap-4">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg theme-accent-bg px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition-transform active:scale-[0.98] cursor-pointer"
                  >
                    <FilePlus2 className="h-4 w-4" />
                    <span>Open a PDF</span>
                  </button>

                  <div className="flex flex-col items-center gap-1.5 pt-1">
                    <DragPdfIcon className="h-24 w-24" />
                    <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      Drag a PDF here
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div
              className={`flex min-h-full flex-col items-center gap-5 pb-10 ${
                isPresentation || !continuous ? 'justify-center pb-4' : ''
              }`}
            >
              {renderedRows.map((row, rIdx) => (
                <div key={`row-${rIdx}`} className="flex items-start justify-center gap-4">
                  {row.map((pg) => (
                    <PdfPageCanvas
                      key={`${activeTabId ?? docName}-p${pg}`}
                      pdfDoc={pdfDoc}
                      pageNumber={pg}
                      scale={scale}
                      rotation={rotation}
                      inverted={inverted}
                      matches={matchesByPage.get(pg) ?? []}
                      activeMatchKey={activeMatchKey}
                      registerRef={registerPageRef}
                      isPresentation={isPresentation}
                      baseSize={basePageSize}
                      scrollRootRef={viewportRef}
                      memoryMode={memoryMode}
                      forceRender={!continuous}
                    />
                  ))}
                </div>
              ))}
            </div>
          )}
        </main>

        {/* Blue Light Filter Overlay (PDF viewport mode) */}
        {!blueLight.applyToWholeApp && renderOverlay()}

        {/* Floating Copy & Find bar when text is selected inside a PDF */}
        {!isPresentation && pdfDoc && selectedText.trim().length > 0 && (
          <div className="no-print absolute bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full border border-zinc-200/80 dark:border-zinc-700 bg-white/95 dark:bg-[#2a2a2e]/95 px-2 py-1.5 shadow-lg backdrop-blur-sm">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={copySelectedText}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors cursor-pointer"
              title="Copy selected text (Ctrl+C)"
            >
              {copiedToast ? (
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedToast ? 'Copied' : 'Copy'}</span>
            </button>
            <span className="h-4 w-px bg-zinc-200 dark:bg-zinc-700" />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={findSelectedText}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors cursor-pointer"
              title="Find selected word in document (Ctrl+F)"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Find</span>
            </button>
          </div>
        )}

        {/* Floating Circular Zoom Buttons */}
        {!isPresentation && pdfDoc && !isLoading && !loadError && (
          <div className="no-print absolute right-6 bottom-6 z-30 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={fitBestView}
              title="Best view — fit full page"
              aria-label="Best view — fit full page"
              aria-pressed={zoomMode === 'fit-page'}
              className="flex h-10 w-10 items-center justify-center rounded-full theme-fab text-white shadow-md backdrop-blur-sm transition-colors cursor-pointer"
            >
              <Scan className="h-[18px] w-[18px]" strokeWidth={2.2} />
            </button>
            <button
              type="button"
              onClick={zoomIn}
              title="Zoom in (Ctrl++)"
              aria-label="Zoom in"
              className="flex h-10 w-10 items-center justify-center rounded-full theme-fab text-white shadow-md backdrop-blur-sm transition-colors cursor-pointer"
            >
              <Plus className="h-[19px] w-[19px]" strokeWidth={2.4} />
            </button>
            <button
              type="button"
              onClick={zoomOut}
              title="Zoom out (Ctrl+−)"
              aria-label="Zoom out"
              className="flex h-10 w-10 items-center justify-center rounded-full theme-fab text-white shadow-md backdrop-blur-sm transition-colors cursor-pointer"
            >
              <Minus className="h-[19px] w-[19px]" strokeWidth={2.4} />
            </button>
          </div>
        )}

        {/* Presentation Exit Bar */}
        {isPresentation && (
          <div className="no-print fixed bottom-5 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 rounded-full bg-zinc-900/90 border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 shadow-2xl">
            <button
              type="button"
              onClick={() => jumpToPage(currentPage - 1)}
              disabled={currentPage <= 1}
              className="rounded p-1 hover:bg-zinc-800 disabled:opacity-35 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="font-mono-num px-1">
              {currentPage} / {numPages}
            </span>
            <button
              type="button"
              onClick={() => jumpToPage(currentPage + 1)}
              disabled={currentPage >= numPages}
              className="rounded p-1 hover:bg-zinc-800 disabled:opacity-35 cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <div className="h-3.5 w-px bg-zinc-700 mx-0.5" />
            <button
              type="button"
              onClick={exitPresentation}
              className="rounded px-2 py-0.5 text-xs hover:bg-zinc-800 cursor-pointer"
            >
              Exit (Esc)
            </button>
          </div>
        )}
      </div>

      {/* Blue Light Filter Overlay (Whole window mode) */}
      {blueLight.applyToWholeApp && renderOverlay()}

      {/* Drag & Drop PDF Overlay */}
      {isDragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center theme-accent-soft backdrop-blur-[3px]">
          <div className="flex flex-col items-center gap-3 rounded-3xl border theme-border theme-surface px-12 py-9 shadow-2xl">
            <DragPdfIcon className="h-32 w-32" />
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Drop PDF to open as a new tab
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Rendered locally with low-RAM virtualization
            </p>
          </div>
        </div>
      )}

      {/* Dialogs */}
      {showSettings && (
        <SettingsModal
          isDark={isDark}
          onToggleDark={setIsDark}
          colorTheme={colorTheme}
          onColorThemeChange={setColorTheme}
          memoryMode={memoryMode}
          onMemoryModeChange={setMemoryMode}
          continuous={continuous}
          onToggleContinuous={() => setContinuous((v) => !v)}
          dualPage={dualPage}
          onToggleDualPage={() => setDualPage((v) => !v)}
          inverted={inverted}
          onToggleInverted={() => setInverted((v) => !v)}
          blueLight={blueLight}
          onBlueLightChange={setBlueLight}
          onOpenShortcuts={() => setShowShortcuts(true)}
          onOpenWin11Build={() => setShowWin11Modal(true)}
          isNativeExe={IS_NATIVE_EXE}
          onClose={() => setShowSettings(false)}
        />
      )}
      {showProperties && properties && (
        <PropertiesModal properties={properties} onClose={() => setShowProperties(false)} />
      )}
      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}
      {!IS_NATIVE_EXE && showWin11Modal && (
        <Win11PortModal onClose={() => setShowWin11Modal(false)} />
      )}

      {!IS_NATIVE_EXE && <OfflineIndicator />}
    </div>
  );
}
