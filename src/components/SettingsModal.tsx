import React from 'react';
import {
  Check,
  Columns2,
  Contrast,
  Cpu,
  Eye,
  FileCode2,
  Keyboard,
  Moon,
  Palette,
  ScrollText,
  Sun,
  X,
} from 'lucide-react';
import type { MemoryMode } from './PdfPageCanvas';
import type { BlueLightSettings } from './BlueLightControl';
import { AppLogo } from './AppLogo';

export type ColorTheme = 'classic' | 'ember' | 'indigo' | 'emerald';

interface SettingsModalProps {
  isDark: boolean;
  onToggleDark: (dark: boolean) => void;
  colorTheme: ColorTheme;
  onColorThemeChange: (theme: ColorTheme) => void;
  memoryMode: MemoryMode;
  onMemoryModeChange: (mode: MemoryMode) => void;
  continuous: boolean;
  onToggleContinuous: () => void;
  dualPage: boolean;
  onToggleDualPage: () => void;
  inverted: boolean;
  onToggleInverted: () => void;
  blueLight: BlueLightSettings;
  onBlueLightChange: (next: BlueLightSettings) => void;
  onOpenShortcuts: () => void;
  onOpenWin11Build: () => void;
  isNativeExe: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isDark,
  onToggleDark,
  colorTheme,
  onColorThemeChange,
  memoryMode,
  onMemoryModeChange,
  continuous,
  onToggleContinuous,
  dualPage,
  onToggleDualPage,
  inverted,
  onToggleInverted,
  blueLight,
  onBlueLightChange,
  onOpenShortcuts,
  onOpenWin11Build,
  isNativeExe,
  onClose,
}) => {
  const memoryOptions: { id: MemoryMode; label: string; desc: string }[] = [
    { id: 'low', label: 'Ultra-Low', desc: '1× DPR, minimal buffer' },
    { id: 'balanced', label: 'Balanced', desc: '1.5× DPR, <200 MB target' },
    { id: 'sharp', label: 'Sharp', desc: '2× DPR, wider preload' },
  ];

  const themes: { id: ColorTheme; name: string; desc: string; swatch: string; darkDot: string }[] = [
    {
      id: 'classic',
      name: 'Classic',
      desc: 'Clean slate & blue',
      swatch: 'linear-gradient(135deg, #3584e4 0%, #62a0ea 100%)',
      darkDot: '#1e1e22',
    },
    {
      id: 'ember',
      name: 'Ember',
      desc: 'Orange logo palette',
      swatch: 'linear-gradient(135deg, #FF001B 0%, #FF2B00 48%, #FF8500 100%)',
      darkDot: '#05052F',
    },
    {
      id: 'indigo',
      name: 'Indigo',
      desc: 'Electric #635bff',
      swatch: 'linear-gradient(135deg, #4338ca 0%, #635bff 55%, #8b5cf6 100%)',
      darkDot: '#0c0c1f',
    },
    {
      id: 'emerald',
      name: 'Emerald',
      desc: 'Calm forest green',
      swatch: 'linear-gradient(135deg, #047857 0%, #059669 50%, #10b981 100%)',
      darkDot: '#071411',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border theme-surface shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b theme-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <AppLogo className="h-5 w-5" />
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1 text-zinc-500 theme-hover cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75vh] overflow-y-auto px-5 py-4 space-y-5">
          {/* Appearance: Light / Dark */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">Appearance</h3>
            <div className="grid grid-cols-2 gap-1.5 rounded-lg theme-surface-muted p-1">
              <button
                type="button"
                onClick={() => onToggleDark(false)}
                className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  !isDark
                    ? 'bg-white text-zinc-900 shadow-xs'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                <span>Light Mode</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleDark(true)}
                className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  isDark
                    ? 'theme-surface text-zinc-100 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                <span>Dark Mode</span>
              </button>
            </div>
          </section>

          {/* Theme Palette (Classic vs Ember logo theme) */}
          <section className="space-y-2">
            <div className="flex items-center gap-1.5">
              <Palette className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
              <h3 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">Color Theme</h3>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {themes.map((t) => {
                const active = colorTheme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onColorThemeChange(t.id)}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-all cursor-pointer ${
                      active
                        ? 'theme-accent-soft theme-ring border-transparent'
                        : 'theme-border theme-hover'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-md shadow-xs"
                        style={{ background: t.swatch }}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full border border-white/60"
                          style={{ backgroundColor: t.darkDot }}
                        />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {t.name}
                        </p>
                        <p className="truncate text-[10.5px] text-zinc-500 dark:text-zinc-400">
                          {t.desc}
                        </p>
                      </div>
                    </div>
                    {active && <Check className="h-3.5 w-3.5 shrink-0 theme-accent-text" />}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Memory & Performance */}
          <section className="space-y-2">
            <div className="flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
              <h3 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                Memory & Performance
              </h3>
            </div>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg theme-surface-muted p-1">
              {memoryOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onMemoryModeChange(opt.id)}
                  className={`flex flex-col items-center rounded-md py-1.5 px-1 text-center transition-colors cursor-pointer ${
                    memoryMode === opt.id
                      ? 'theme-surface text-zinc-900 dark:text-zinc-100 shadow-xs'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <span className="text-xs font-medium">{opt.label}</span>
                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-tight">
                    {opt.desc}
                  </span>
                </button>
              ))}
            </div>
            <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
              Off-screen pages, thumbnails, and inactive PDF tabs are automatically unloaded from
              memory while keeping smooth scrolling active.
            </p>
          </section>

          {/* Reading Options */}
          <section className="space-y-1">
            <h3 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 pb-1">
              Reading Preferences
            </h3>

            <button
              type="button"
              onClick={onToggleContinuous}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 theme-hover cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <ScrollText className="h-3.5 w-3.5 text-zinc-500" />
                Continuous Scroll
              </span>
              <span className="font-medium theme-accent-text">{continuous ? 'On' : 'Off'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleDualPage}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 theme-hover cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Columns2 className="h-3.5 w-3.5 text-zinc-500" />
                Dual Page View
              </span>
              <span className="font-medium theme-accent-text">{dualPage ? 'On' : 'Off'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleInverted}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 theme-hover cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Contrast className="h-3.5 w-3.5 text-zinc-500" />
                Inverted PDF Colors (Night)
              </span>
              <span className="font-medium theme-accent-text">{inverted ? 'On' : 'Off'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onBlueLightChange({
                  ...blueLight,
                  enabled: !blueLight.enabled,
                  strength: blueLight.strength === 0 ? 35 : blueLight.strength,
                })
              }
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 theme-hover cursor-pointer"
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
                className={`font-medium ${
                  blueLight.enabled ? 'text-amber-600 dark:text-amber-400' : 'text-zinc-400'
                }`}
              >
                {blueLight.enabled ? `${blueLight.strength}%` : 'Off'}
              </span>
            </button>
          </section>

          {/* Tools */}
          <section className="space-y-1 border-t theme-border pt-3">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenShortcuts();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 theme-hover cursor-pointer"
            >
              <Keyboard className="h-3.5 w-3.5 text-zinc-500" />
              Keyboard Shortcuts
            </button>
            {!isNativeExe && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenWin11Build();
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs text-zinc-800 dark:text-zinc-200 theme-hover cursor-pointer"
              >
                <FileCode2 className="h-3.5 w-3.5 theme-accent-text" />
                Windows 11 EXE Build & ZIP Info
              </button>
            )}
          </section>
        </div>

        <div className="flex justify-end border-t theme-border px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md theme-accent-bg px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
