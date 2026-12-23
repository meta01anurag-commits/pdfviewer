import React, { useState } from 'react';
import { Check, Copy, Download, FileArchive, FileCode2, Terminal, X } from 'lucide-react';
import {
  BUILD_SCRIPT_SH,
  EVINCE_WIN11_PATCHES,
  GITHUB_WORKFLOW_YML,
  WIN11_MANIFEST_XML,
} from '../utils/win11Artifacts';
import { AppLogo } from './AppLogo';

interface Win11PortModalProps {
  onClose: () => void;
}

type ArtifactTab = 'exe' | 'patches' | 'script' | 'workflow' | 'manifest';

const BUILD_EXE_CMD =
  '$env:ELECTRON_MIRROR="https://cdn.npmmirror.com/binaries/electron/"; $env:ELECTRON_BUILDER_BINARIES_MIRROR="https://cdn.npmmirror.com/binaries/electron-builder-binaries/"; npm.cmd install --legacy-peer-deps; npm.cmd install -D electron electron-builder --legacy-peer-deps; npm.cmd run build:exe';

const BUILD_EXE_BAT = `@echo off
setlocal
title Build Evince for Windows 11 (.exe)
echo Building Evince for Windows 11 Installer (.exe)...
call npm.cmd install --legacy-peer-deps
if errorlevel 1 goto :fail
call npm.cmd install -D electron electron-builder --legacy-peer-deps
if errorlevel 1 goto :fail
if "%ELECTRON_MIRROR%"=="" set ELECTRON_MIRROR=https://cdn.npmmirror.com/binaries/electron/
if "%ELECTRON_BUILDER_BINARIES_MIRROR%"=="" set ELECTRON_BUILDER_BINARIES_MIRROR=https://cdn.npmmirror.com/binaries/electron-builder-binaries/
call npm.cmd run build:exe
if errorlevel 1 goto :fail
echo DONE! Check the release\\ folder for Evince-Setup-1.0.0-x64.exe
if exist "release" explorer "release"
pause
exit /b 0
:fail
echo Build failed. Make sure Node.js LTS is installed.
pause
exit /b 1
`;

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const Win11PortModal: React.FC<Win11PortModalProps> = ({ onClose }) => {
  const [tab, setTab] = useState<ArtifactTab>('exe');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failures in restricted iframes
    }
  };

  const tabs: { id: ArtifactTab; label: string }[] = [
    { id: 'exe', label: 'Windows 11 EXE' },
    { id: 'patches', label: 'C / Meson Patches' },
    { id: 'script', label: 'MSYS2 Script' },
    { id: 'workflow', label: 'GitHub Action' },
    { id: 'manifest', label: 'Win 11 Manifest' },
  ];

  const fileMap: Record<
    Exclude<ArtifactTab, 'patches' | 'exe'>,
    { name: string; content: string; note: string }
  > = {
    script: {
      name: 'build-win11.sh',
      content: BUILD_SCRIPT_SH,
      note: 'Saved in evince-main/build-aux/windows/build-win11.sh — run inside the MSYS2 UCRT64 shell on Windows 11.',
    },
    workflow: {
      name: 'windows-build.yml',
      content: GITHUB_WORKFLOW_YML,
      note: 'Saved in evince-main/.github/workflows/windows-build.yml — builds evince.exe automatically in the cloud.',
    },
    manifest: {
      name: 'evince-win11.manifest',
      content: WIN11_MANIFEST_XML,
      note: 'Saved in evince-main/build-aux/windows/evince-win11.manifest — adds Per-Monitor V2 DPI, UTF-8, and long paths.',
    },
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-3xl flex-col rounded-xl border theme-surface shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b theme-border px-6 py-4">
          <div className="flex items-center gap-3">
            <AppLogo className="h-8 w-8" />
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Build Evince for Windows 11 (.exe)
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Preview-only build helper — automatically hidden inside the compiled Windows .exe.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1.5 text-zinc-500 theme-hover cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Segmented Tabs */}
        <div className="flex items-center gap-1 border-b theme-border theme-sidebar-bg px-6 py-2 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === t.id
                  ? 'theme-surface text-zinc-900 dark:text-zinc-100 shadow-xs border theme-border'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {tab === 'exe' ? (
            <div className="space-y-4">
              <div className="rounded-lg border theme-border theme-accent-soft p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  <FileArchive className="h-4 w-4 theme-accent-text" />
                  <span>Step 1 — Download the Project ZIP &amp; Build on Windows 11</span>
                </div>
                <p className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                  Download this project as a ZIP, extract it on Windows 11, then either double-click{' '}
                  <code className="font-mono-num rounded bg-black/5 dark:bg-white/10 px-1.5 py-0.5">
                    build-exe.bat
                  </code>{' '}
                  or run the command below in PowerShell/CMD:
                </p>

                <div className="flex items-center gap-2 rounded-lg bg-zinc-950 px-3.5 py-2.5">
                  <Terminal className="h-4 w-4 shrink-0 text-amber-400" />
                  <code className="font-mono-num flex-1 overflow-x-auto text-[11.5px] text-zinc-100 whitespace-nowrap">
                    {BUILD_EXE_CMD}
                  </code>
                  <button
                    type="button"
                    onClick={() => copy('exe-cmd', BUILD_EXE_CMD)}
                    className="inline-flex shrink-0 items-center gap-1 rounded bg-white/10 px-2 py-1 text-[11px] font-medium text-white hover:bg-white/20 cursor-pointer"
                  >
                    {copiedId === 'exe-cmd' ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy
                      </>
                    )}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => downloadTextFile('build-exe.bat', BUILD_EXE_BAT)}
                    className="inline-flex items-center gap-1.5 rounded-md theme-accent-bg px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download build-exe.bat
                  </button>
                </div>
              </div>

              <div className="rounded-lg border theme-border p-4 space-y-2">
                <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Step 2 — Set as Default PDF Reader on Windows 11
                </h3>
                <ol className="list-decimal list-inside space-y-1.5 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                  <li>
                    Run{' '}
                    <code className="font-mono-num rounded bg-black/5 dark:bg-white/10 px-1 py-0.5">
                      release\Evince-Setup-1.0.0-x64.exe
                    </code>{' '}
                    to install with your PDF logo icon and <code className="font-mono-num">.pdf</code>{' '}
                    file association.
                  </li>
                  <li>
                    Right-click any PDF file in Windows Explorer → <strong>Open with</strong> →{' '}
                    <strong>Choose another app</strong> → select <strong>Evince</strong> → click{' '}
                    <strong>Always</strong>.
                  </li>
                  <li>
                    Or open <strong>Windows Settings → Apps → Default apps</strong>, search{' '}
                    <code className="font-mono-num">.pdf</code>, and choose <strong>Evince</strong>.
                  </li>
                  <li>
                    Double-clicking any PDF now opens it straight in Evince, and opening additional
                    PDFs loads them as tabs inside the same window.
                  </li>
                </ol>
              </div>
            </div>
          ) : tab === 'patches' ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-lg border theme-border theme-accent-soft p-3.5 text-xs text-zinc-700 dark:text-zinc-300">
                <Terminal className="mt-0.5 h-4 w-4 shrink-0 theme-accent-text" />
                <div>
                  <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                    Optional GTK4 C/Meson compile command (MSYS2 UCRT64 on Windows 11)
                  </p>
                  <code className="font-mono-num mt-1 block text-[11px] theme-accent-text">
                    bash build-aux/windows/build-win11.sh
                  </code>
                </div>
              </div>

              <div className="divide-y theme-border border rounded-lg overflow-hidden">
                {EVINCE_WIN11_PATCHES.map((p) => (
                  <div key={p.file} className="theme-surface p-3.5">
                    <div className="flex items-center gap-2">
                      <FileCode2 className="h-3.5 w-3.5 shrink-0 theme-accent-text" />
                      <span className="font-mono-num text-xs font-medium text-zinc-900 dark:text-zinc-100">
                        {p.file}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                      {p.summary}
                    </p>
                    <pre className="font-mono-num mt-2 overflow-x-auto rounded-md bg-zinc-950 p-3 text-[11px] leading-relaxed text-zinc-200">
                      {p.diff}
                    </pre>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-zinc-600 dark:text-zinc-400">{fileMap[tab].note}</p>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => copy(tab, fileMap[tab].content)}
                    className="inline-flex items-center gap-1.5 rounded-md border theme-border theme-surface px-2.5 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 theme-hover cursor-pointer"
                  >
                    {copiedId === tab ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedId === tab ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadTextFile(fileMap[tab].name, fileMap[tab].content)}
                    className="inline-flex items-center gap-1.5 rounded-md theme-accent-bg px-2.5 py-1.5 text-xs font-medium text-white cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download {fileMap[tab].name}</span>
                  </button>
                </div>
              </div>
              <pre className="font-mono-num max-h-[52vh] overflow-auto rounded-lg bg-zinc-950 p-4 text-[11px] leading-relaxed text-zinc-200">
                {fileMap[tab].content}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
