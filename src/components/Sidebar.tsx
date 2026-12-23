import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import {
  AlignLeft,
  Bookmark,
  BookmarkPlus,
  Download,
  LayoutGrid,
  Menu,
  MessageSquare,
  MoreVertical,
  Paperclip,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { AppLogo } from './AppLogo';

export type SidebarTab = 'thumbnails' | 'outline' | 'annotations' | 'bookmarks' | 'attachments';

export interface OutlineNode {
  title: string;
  pageNumber: number | null;
  items: OutlineNode[];
}

export interface AnnotationEntry {
  id: string;
  pageNumber: number;
  author: string;
  text: string;
  color: string;
  createdAt: number;
}

export interface BookmarkEntry {
  pageNumber: number;
  label: string;
  createdAt: number;
}

export interface AttachmentEntry {
  name: string;
  content: Uint8Array;
}

export interface SearchSnippetResult {
  index: number;
  pageNumber: number;
  before: string;
  match: string;
  after: string;
}

interface SidebarProps {
  pdfDoc: PDFDocumentProxy | null;
  numPages: number;
  currentPage: number;
  rotation: number;
  inverted: boolean;
  activeTab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  onJumpToPage: (page: number) => void;
  outline: OutlineNode[];
  annotations: AnnotationEntry[];
  onAddAnnotation: (text: string) => void;
  onRemoveAnnotation: (id: string) => void;
  bookmarks: BookmarkEntry[];
  onAddBookmark: () => void;
  onRemoveBookmark: (pageNumber: number) => void;
  attachments: AttachmentEntry[];
  searchOpen: boolean;
  onToggleSearch: () => void;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  matchCase: boolean;
  onToggleMatchCase: () => void;
  searchResults: SearchSnippetResult[];
  activeMatchIdx: number;
  isSearching: boolean;
  onSelectSearchResult: (idx: number) => void;
  menuButtonSlot: React.ReactNode;
  aspectRatio: number; // height / width of page 1 for stable placeholders
}

const ThumbnailItem: React.FC<{
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  isActive: boolean;
  rotation: number;
  inverted: boolean;
  onSelect: () => void;
  aspectRatio: number;
  scrollRootRef: React.RefObject<HTMLDivElement | null>;
}> = ({
  pdfDoc,
  pageNumber,
  isActive,
  rotation,
  inverted,
  onSelect,
  aspectRatio,
  scrollRootRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLButtonElement | null>(null);
  const [inView, setInView] = useState(pageNumber <= 8);
  const [hasBitmap, setHasBitmap] = useState(false);

  const thumbW = 168;
  const thumbH = Math.max(80, Math.min(260, Math.round(thumbW * aspectRatio)));

  // Scroll only the sidebar container itself when active thumbnail leaves view
  useEffect(() => {
    if (!isActive || !containerRef.current || !scrollRootRef.current) return;
    const root = scrollRootRef.current;
    const el = containerRef.current;
    const rootTop = root.scrollTop;
    const rootBottom = rootTop + root.clientHeight;
    const elTop = el.offsetTop;
    const elBottom = elTop + el.offsetHeight;

    if (elTop < rootTop + 8) {
      root.scrollTo({ top: Math.max(0, elTop - 12), behavior: 'smooth' });
    } else if (elBottom > rootBottom - 8) {
      root.scrollTo({ top: Math.max(0, elBottom - root.clientHeight + 12), behavior: 'smooth' });
    }
  }, [isActive, scrollRootRef]);

  // Virtualize thumbnails: release canvas bitmaps far outside sidebar scroll viewport
  useEffect(() => {
    const el = containerRef.current;
    const root = scrollRootRef.current;
    if (!el || !root) return;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setInView(entry.isIntersecting);
      },
      { root, rootMargin: '420px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [scrollRootRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!inView) {
      setHasBitmap(false);
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
        canvas.style.width = '';
        canvas.style.height = '';
      }
      return;
    }

    let cancelled = false;
    let task: RenderTask | null = null;

    const render = async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const rot = (page.rotate + rotation) % 360;
        const baseViewport = page.getViewport({ scale: 1, rotation: rot });
        const scale = thumbW / baseViewport.width;
        const viewport = page.getViewport({ scale, rotation: rot });
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Low-memory 1.0x DPR thumbnails keep 70–300 page sidebars under ~8 MB RAM
        const w = Math.max(1, Math.floor(viewport.width));
        const h = Math.max(1, Math.floor(viewport.height));
        canvas.width = w;
        canvas.height = h;
        canvas.style.width = `${Math.min(thumbW, viewport.width)}px`;
        canvas.style.height = `${viewport.height}px`;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);

        task = page.render({
          canvas,
          canvasContext: ctx,
          viewport,
        });
        await task.promise;
        if (!cancelled) {
          setHasBitmap(true);
        }
        page.cleanup();
      } catch {
        // Ignore cancelled thumbnail render
      }
    };
    render();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdfDoc, pageNumber, rotation, inView]);

  return (
    <button
      ref={containerRef}
      type="button"
      onClick={onSelect}
      className={`group flex w-full max-w-full flex-col items-center gap-1.5 rounded-xl p-2.5 transition-colors duration-150 cursor-pointer ${
        isActive ? 'theme-surface-active' : 'theme-hover'
      }`}
    >
      <div
        style={{ width: thumbW, minHeight: thumbH }}
        className={`flex items-center justify-center overflow-hidden rounded-[3px] bg-white shadow-[0_1px_4px_rgba(0,0,0,0.08)] border ${
          isActive
            ? 'border-black/15 dark:border-white/25'
            : 'border-black/8 dark:border-white/10'
        } ${inverted ? 'pdf-inverted' : ''}`}
      >
        <canvas
          ref={canvasRef}
          className={`block max-w-full bg-white transition-opacity duration-150 ${
            hasBitmap ? 'opacity-100' : 'opacity-0'
          }`}
        />
      </div>
      <span
        className={`font-mono-num text-xs ${
          isActive ? 'font-semibold theme-accent-text' : 'text-zinc-600 dark:text-zinc-400'
        }`}
      >
        {pageNumber}
      </span>
    </button>
  );
};

function downloadAttachment(att: AttachmentEntry) {
  const copy = att.content.slice();
  const blob = new Blob([copy.buffer as ArrayBuffer], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = att.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const Sidebar: React.FC<SidebarProps> = ({
  pdfDoc,
  numPages,
  currentPage,
  rotation,
  inverted,
  activeTab,
  onTabChange,
  onJumpToPage,
  outline,
  annotations,
  onAddAnnotation,
  onRemoveAnnotation,
  bookmarks,
  onAddBookmark,
  onRemoveBookmark,
  attachments,
  searchOpen,
  onToggleSearch,
  searchQuery,
  onSearchQueryChange,
  matchCase,
  onToggleMatchCase,
  searchResults,
  activeMatchIdx,
  isSearching,
  onSelectSearchResult,
  menuButtonSlot,
  aspectRatio,
}) => {
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const [searchOptsOpen, setSearchOptsOpen] = useState(false);
  const [showNoteInput, setShowNoteInput] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');

  const isCurrentBookmarked = bookmarks.some((b) => b.pageNumber === currentPage);

  useEffect(() => {
    if (searchOpen) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [searchOpen]);

  const tabs: { id: SidebarTab; title: string; icon: React.ReactNode }[] = [
    { id: 'thumbnails', title: 'Thumbnails', icon: <LayoutGrid className="h-[18px] w-[18px]" /> },
    { id: 'outline', title: 'Outline', icon: <AlignLeft className="h-[18px] w-[18px]" /> },
    {
      id: 'annotations',
      title: 'Annotations',
      icon: <MessageSquare className="h-[18px] w-[18px]" />,
    },
    { id: 'bookmarks', title: 'Bookmarks', icon: <Bookmark className="h-[18px] w-[18px]" /> },
    { id: 'attachments', title: 'Attachments', icon: <Paperclip className="h-[18px] w-[18px]" /> },
  ];

  const renderOutlineItems = (nodes: OutlineNode[], depth = 0): React.ReactNode =>
    nodes.map((node, i) => {
      const active = node.pageNumber === currentPage;
      return (
        <div key={`${depth}-${i}-${node.title}`}>
          <button
            type="button"
            disabled={!node.pageNumber}
            onClick={() => node.pageNumber && onJumpToPage(node.pageNumber)}
            style={{ paddingLeft: 14 + depth * 14 }}
            className={`flex w-full items-center justify-between gap-3 rounded-lg py-2.5 pr-3.5 text-left text-[13.5px] transition-colors ${
              active
                ? 'theme-surface-active text-zinc-900 dark:text-zinc-100 font-medium'
                : 'text-zinc-800 dark:text-zinc-200 theme-hover'
            } ${node.pageNumber ? 'cursor-pointer' : 'opacity-60 cursor-default'}`}
          >
            <span className="truncate">{node.title}</span>
            {node.pageNumber && (
              <span
                className={`font-mono-num text-[13px] shrink-0 ${
                  active ? 'theme-accent-text font-medium' : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {node.pageNumber}
              </span>
            )}
          </button>
          {node.items.length > 0 && renderOutlineItems(node.items, depth + 1)}
        </div>
      );
    });

  return (
    <aside className="no-print flex h-full w-[264px] shrink-0 flex-col border-r theme-sidebar-bg select-none overflow-hidden">
      {/* Sidebar Headerbar with PDF Logo */}
      <div className="flex h-12 shrink-0 items-center justify-between px-2.5">
        <button
          type="button"
          onClick={onToggleSearch}
          title="Search in document (Ctrl+F)"
          aria-label="Search in document"
          className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
            searchOpen
              ? 'theme-surface-active text-zinc-900 dark:text-zinc-100'
              : 'text-zinc-700 dark:text-zinc-200 theme-hover'
          }`}
        >
          <Search className="h-[17px] w-[17px]" strokeWidth={2} />
        </button>

        <div className="flex items-center gap-1.5">
          <AppLogo className="h-[21px] w-[21px]" />
          <span className="text-[14.5px] font-bold tracking-[-0.01em] theme-brand-text">
            PDF VIEWER
          </span>
        </div>

        {menuButtonSlot || (
          <div className="flex h-8 w-8 items-center justify-center text-zinc-700 dark:text-zinc-200">
            <Menu className="h-[18px] w-[18px]" />
          </div>
        )}
      </div>

      {/* Subtle gradient divider for Ember theme */}
      <div className="ember-accent-line shrink-0" />

      {/* Search Mode inside Sidebar */}
      {searchOpen ? (
        <div className="flex flex-1 flex-col min-h-0 px-3 pt-2.5 pb-3 overflow-hidden">
          <div className="relative flex items-center gap-1.5">
            <div className="flex flex-1 items-center gap-2 rounded-lg theme-surface-muted px-2.5 py-1.5 theme-ring">
              <Search className="h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') onToggleSearch();
                }}
                placeholder="Search in document"
                className="w-full bg-transparent text-[13px] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
              />
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setSearchOptsOpen((v) => !v)}
                aria-label="Search options"
                className="flex h-8 w-7 items-center justify-center rounded-md text-zinc-700 dark:text-zinc-300 theme-hover cursor-pointer"
              >
                <MoreVertical className="h-4 w-4" />
              </button>
              {searchOptsOpen && (
                <div className="absolute right-0 top-full mt-1 z-40 w-40 rounded-lg border theme-surface py-1 shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      onToggleMatchCase();
                      setSearchOptsOpen(false);
                    }}
                    className="flex w-full items-center justify-between px-3 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 theme-hover cursor-pointer"
                  >
                    <span>Match case</span>
                    <span className="font-medium theme-accent-text">
                      {matchCase ? 'On' : 'Off'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="mt-3 flex-1 overflow-y-auto overflow-x-hidden">
            {!searchQuery.trim() ? (
              <div className="flex h-full flex-col items-center justify-center px-4 text-center pb-16">
                <Search
                  className="h-16 w-16 text-zinc-500/80 dark:text-zinc-500"
                  strokeWidth={2.2}
                />
                <p className="mt-4 text-[17px] font-bold text-zinc-800 dark:text-zinc-100">
                  Perform a Search
                </p>
                <p className="mt-1.5 text-[12.5px] text-zinc-600 dark:text-zinc-400">
                  The search results will appear here
                </p>
              </div>
            ) : isSearching ? (
              <p className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                Searching document...
              </p>
            ) : searchResults.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-4 text-center pb-16">
                <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                  No results found
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Try a different word or disable Match case.
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="px-2 pb-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
                  {searchResults.length} {searchResults.length === 1 ? 'result' : 'results'}
                </p>
                {searchResults.map((res) => {
                  const isActive = res.index === activeMatchIdx;
                  return (
                    <button
                      key={`${res.pageNumber}-${res.index}`}
                      type="button"
                      onClick={() => onSelectSearchResult(res.index)}
                      className={`flex w-full flex-col gap-0.5 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer ${
                        isActive ? 'theme-surface-active' : 'theme-hover'
                      }`}
                    >
                      <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums">
                        Page {res.pageNumber}
                      </span>
                      <span className="text-xs leading-snug text-zinc-800 dark:text-zinc-200 line-clamp-2">
                        {res.before}
                        <mark className="rounded-[2px] bg-[#f8e45c]/80 px-0.5 text-zinc-900">
                          {res.match}
                        </mark>
                        {res.after}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Zero-x-scroll smooth virtualized sidebar scroll body */}
          <div
            ref={scrollAreaRef}
            className="relative flex-1 overflow-y-auto overflow-x-hidden px-3 py-2 overscroll-contain"
          >
            {activeTab === 'thumbnails' && pdfDoc && (
              <div className="flex flex-col items-center gap-1.5 w-full">
                {Array.from({ length: numPages }, (_, i) => i + 1).map((pg) => (
                  <ThumbnailItem
                    key={pg}
                    pdfDoc={pdfDoc}
                    pageNumber={pg}
                    isActive={pg === currentPage}
                    rotation={rotation}
                    inverted={inverted}
                    aspectRatio={aspectRatio}
                    scrollRootRef={scrollAreaRef}
                    onSelect={() => onJumpToPage(pg)}
                  />
                ))}
              </div>
            )}

            {activeTab === 'outline' && (
              <div className="space-y-0.5 pt-1">
                {outline.length > 0 ? (
                  renderOutlineItems(outline)
                ) : (
                  <div className="px-4 py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
                    This document has no table of contents.
                  </div>
                )}
              </div>
            )}

            {activeTab === 'annotations' && (
              <div className="space-y-2.5 pt-1">
                {!showNoteInput ? (
                  <button
                    type="button"
                    onClick={() => setShowNoteInput(true)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg theme-surface-muted px-3 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-100 theme-hover transition-colors cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add note on Page {currentPage}</span>
                  </button>
                ) : (
                  <div className="rounded-xl theme-surface-muted p-2.5 space-y-2">
                    <textarea
                      rows={3}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder={`Write a note for page ${currentPage}...`}
                      autoFocus
                      className="w-full resize-none rounded-md theme-surface p-2 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none theme-focus"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setShowNoteInput(false);
                          setNoteDraft('');
                        }}
                        className="rounded px-2.5 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 theme-hover cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={!noteDraft.trim()}
                        onClick={() => {
                          onAddAnnotation(noteDraft.trim());
                          setNoteDraft('');
                          setShowNoteInput(false);
                        }}
                        className="rounded theme-accent-bg px-2.5 py-1 text-[11px] font-medium text-white disabled:opacity-45 cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                )}

                {annotations.length > 0 ? (
                  annotations
                    .slice()
                    .sort((a, b) => a.pageNumber - b.pageNumber)
                    .map((ann) => (
                      <div
                        key={ann.id}
                        className="group rounded-xl theme-surface-muted p-3 transition-colors theme-hover"
                      >
                        <button
                          type="button"
                          onClick={() => onJumpToPage(ann.pageNumber)}
                          className="w-full text-left cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                              Page {ann.pageNumber}
                            </span>
                            <span className="truncate text-[11.5px] text-zinc-600 dark:text-zinc-400">
                              {ann.author}
                            </span>
                          </div>
                          <div className="mt-2 flex items-stretch gap-2.5">
                            <span
                              className="w-[3.5px] shrink-0 rounded-full"
                              style={{ backgroundColor: ann.color || '#f5c211' }}
                            />
                            <p className="text-[12.5px] leading-snug text-zinc-800 dark:text-zinc-200 line-clamp-3">
                              {ann.text}
                            </p>
                          </div>
                        </button>
                        <div className="mt-1 flex justify-end opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => onRemoveAnnotation(ann.id)}
                            title="Delete annotation"
                            className="rounded p-1 text-zinc-500 hover:bg-black/10 hover:text-zinc-800 dark:hover:bg-white/10 dark:hover:text-zinc-100 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))
                ) : (
                  <p className="px-4 py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                    No annotations yet. Add notes to pages as you read.
                  </p>
                )}
              </div>
            )}

            {activeTab === 'bookmarks' && (
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={onAddBookmark}
                  disabled={isCurrentBookmarked}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg theme-surface-muted px-3 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-100 theme-hover disabled:opacity-45 disabled:cursor-default transition-colors cursor-pointer"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  <span>
                    {isCurrentBookmarked
                      ? `Page ${currentPage} bookmarked`
                      : `Bookmark page ${currentPage}`}
                  </span>
                </button>

                {bookmarks.length > 0 ? (
                  <div className="space-y-0.5">
                    {bookmarks
                      .slice()
                      .sort((a, b) => a.pageNumber - b.pageNumber)
                      .map((b) => (
                        <div
                          key={b.pageNumber}
                          className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 transition-colors ${
                            b.pageNumber === currentPage ? 'theme-surface-active' : 'theme-hover'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onJumpToPage(b.pageNumber)}
                            className="flex flex-1 items-center gap-2 text-left text-[13px] text-zinc-800 dark:text-zinc-200 cursor-pointer min-w-0"
                          >
                            <Bookmark className="h-3.5 w-3.5 shrink-0 text-zinc-600 dark:text-zinc-300" />
                            <span className="truncate">{b.label}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveBookmark(b.pageNumber)}
                            title="Remove bookmark"
                            className="rounded p-1 text-zinc-400 opacity-0 group-hover:opacity-100 hover:bg-black/10 hover:text-zinc-800 dark:hover:bg-white/10 dark:hover:text-zinc-200 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                  </div>
                ) : (
                  <div className="px-4 py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                    No bookmarks yet.
                  </div>
                )}
              </div>
            )}

            {activeTab === 'attachments' && (
              <div className="space-y-1.5 pt-1">
                {attachments.length > 0 ? (
                  attachments.map((att) => (
                    <button
                      key={att.name}
                      type="button"
                      onClick={() => downloadAttachment(att)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg theme-surface-muted px-3 py-2 text-left text-xs text-zinc-800 dark:text-zinc-200 theme-hover cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Paperclip className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                        <span className="truncate">{att.name}</span>
                      </span>
                      <Download className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    </button>
                  ))
                ) : (
                  <div className="px-4 py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
                    No embedded attachments in this document.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom Icon Tab Bar */}
          <div className="flex h-[52px] shrink-0 items-center justify-center gap-1.5 border-t theme-sidebar-bg px-2">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  title={tab.title}
                  aria-label={tab.title}
                  className={`flex h-9 flex-1 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                    active
                      ? 'theme-surface-active theme-accent-text'
                      : 'text-zinc-700 dark:text-zinc-300 theme-hover'
                  }`}
                >
                  {tab.icon}
                </button>
              );
            })}
          </div>
        </>
      )}
    </aside>
  );
};
