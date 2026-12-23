// Generates a valid, self-contained 4-page PDF with real outline/bookmarks
// so the reader opens immediately with authentic multi-page PDF content.

function pdfEscape(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

interface TextLine {
  x: number;
  y: number;
  size: number;
  font?: 'F1' | 'F2' | 'F3';
  color?: [number, number, number];
  text: string;
}

interface RectItem {
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: [number, number, number];
  stroke?: [number, number, number];
  lineWidth?: number;
}

function buildContentStream(rects: RectItem[], lines: TextLine[]): string {
  const cmds: string[] = [];
  for (const r of rects) {
    cmds.push('q');
    if (r.fill) {
      cmds.push(`${r.fill[0].toFixed(3)} ${r.fill[1].toFixed(3)} ${r.fill[2].toFixed(3)} rg`);
    }
    if (r.stroke) {
      cmds.push(`${r.stroke[0].toFixed(3)} ${r.stroke[1].toFixed(3)} ${r.stroke[2].toFixed(3)} RG`);
      cmds.push(`${(r.lineWidth ?? 0.75).toFixed(2)} w`);
    }
    cmds.push(`${r.x.toFixed(1)} ${r.y.toFixed(1)} ${r.w.toFixed(1)} ${r.h.toFixed(1)} re`);
    if (r.fill && r.stroke) cmds.push('B');
    else if (r.fill) cmds.push('f');
    else if (r.stroke) cmds.push('S');
    cmds.push('Q');
  }
  for (const l of lines) {
    const c = l.color ?? [0.1, 0.1, 0.12];
    const font = l.font ?? 'F1';
    cmds.push('BT');
    cmds.push(`/${font} ${l.size} Tf`);
    cmds.push(`${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)} rg`);
    cmds.push(`${l.x.toFixed(1)} ${l.y.toFixed(1)} Td`);
    cmds.push(`(${pdfEscape(l.text)}) Tj`);
    cmds.push('ET');
  }
  return cmds.join('\n');
}

function wrapParagraph(
  text: string,
  x: number,
  startY: number,
  maxChars: number,
  size: number,
  leading: number,
  font: 'F1' | 'F2' | 'F3' = 'F1',
  color: [number, number, number] = [0.16, 0.18, 0.22]
): { lines: TextLine[]; nextY: number } {
  const words = text.split(' ');
  const out: TextLine[] = [];
  let current = '';
  let y = startY;
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length > maxChars && current) {
      out.push({ x, y, size, font, color, text: current });
      y -= leading;
      current = w;
    } else {
      current = candidate;
    }
  }
  if (current) {
    out.push({ x, y, size, font, color, text: current });
    y -= leading;
  }
  return { lines: out, nextY: y };
}

function footer(pageNum: number, total: number): { rects: RectItem[]; lines: TextLine[] } {
  return {
    rects: [{ x: 56, y: 54, w: 483, h: 0.6, fill: [0.85, 0.87, 0.9] }],
    lines: [
      { x: 56, y: 38, size: 8.5, font: 'F1', color: [0.45, 0.48, 0.54], text: 'Evince Document Viewer  ·  Windows 11 Edition' },
      { x: 492, y: 38, size: 8.5, font: 'F1', color: [0.45, 0.48, 0.54], text: `Page ${pageNum} of ${total}` },
    ],
  };
}

export function createSampleGuidePdf(): Uint8Array {
  // A4: 595 x 842 pt
  const pageStreams: string[] = [];

  // Page 1: Cover & Overview
  {
    const rects: RectItem[] = [
      { x: 0, y: 742, w: 595, h: 100, fill: [0.145, 0.388, 0.922] },
      { x: 56, y: 495, w: 483, h: 1, fill: [0.86, 0.88, 0.92] },
      { x: 56, y: 256, w: 483, h: 158, fill: [0.96, 0.97, 0.99], stroke: [0.85, 0.88, 0.93], lineWidth: 0.8 },
    ];
    const lines: TextLine[] = [
      { x: 56, y: 798, size: 10, font: 'F2', color: [0.85, 0.91, 1], text: 'DOCUMENT VIEWER  ·  WINDOWS 11 COMPATIBILITY GUIDE' },
      { x: 56, y: 762, size: 28, font: 'F2', color: [1, 1, 1], text: 'Evince for Windows 11' },
      { x: 56, y: 690, size: 18, font: 'F2', color: [0.09, 0.1, 0.13], text: '1. Overview' },
    ];
    let y = 660;
    let p = wrapParagraph(
      'Evince is the classic lightweight document viewer from GNOME and Ubuntu, loved for its distraction-free layout, crisp text rendering, fast navigation, and keyboard-first workflow. This Windows 11 edition delivers both an immediately runnable desktop web app (installable directly from Microsoft Edge or Chrome) and patched native C/Meson source files ready to compile into evince.exe.',
      56,
      y,
      82,
      10.5,
      16
    );
    lines.push(...p.lines);
    y = p.nextY - 12;

    p = wrapParagraph(
      'Drop any local PDF file anywhere onto this window—or click Open File in the toolbar (Ctrl+O)—to inspect documents completely offline on your machine. Files never leave your computer.',
      56,
      y,
      82,
      10.5,
      16
    );
    lines.push(...p.lines);

    lines.push({ x: 56, y: 462, size: 14, font: 'F2', color: [0.09, 0.1, 0.13], text: 'Contents' });
    const toc = [
      ['1. Overview & Quick Start', '1'],
      ['2. Reading Features & Keyboard Shortcuts', '2'],
      ['3. Native C / Meson Patches for Windows 11', '3'],
      ['4. Building evince.exe on Windows 11', '4'],
    ];
    let ty = 434;
    for (const [label, pg] of toc) {
      lines.push({ x: 76, y: ty, size: 10.5, font: 'F1', color: [0.16, 0.18, 0.22], text: label });
      lines.push({ x: 512, y: ty, size: 10.5, font: 'F3', color: [0.35, 0.4, 0.48], text: pg });
      ty -= 21;
    }

    lines.push({ x: 76, y: 382, size: 11, font: 'F2', color: [0.145, 0.388, 0.922], text: 'Install as a Windows 11 Desktop App' });
    p = wrapParagraph(
      'Click "Install App" in the top toolbar when viewing in Microsoft Edge or Google Chrome. Evince will install into your Windows 11 Start Menu, open in its own standalone window, work offline, and register as a PDF file handler in File Explorer.',
      76,
      358,
      74,
      10,
      15.5,
      'F1',
      [0.2, 0.23, 0.28]
    );
    lines.push(...p.lines);
    p = wrapParagraph(
      'Need a native Win32 binary compiled from the uploaded evince-main C codebase? Open "Win 11 Build" in the header to view, copy, or download the MSYS2 UCRT64 build script, Windows 11 manifest, and GitHub Actions workflow.',
      76,
      298,
      74,
      10,
      15.5,
      'F1',
      [0.2, 0.23, 0.28]
    );
    lines.push(...p.lines);

    const f = footer(1, 4);
    rects.push(...f.rects);
    lines.push(...f.lines);
    pageStreams.push(buildContentStream(rects, lines));
  }

  // Page 2: Features & Shortcuts
  {
    const rects: RectItem[] = [
      { x: 56, y: 746, w: 483, h: 1.5, fill: [0.145, 0.388, 0.922] },
      { x: 56, y: 454, w: 483, h: 24, fill: [0.94, 0.95, 0.97] },
    ];
    const lines: TextLine[] = [
      { x: 56, y: 760, size: 20, font: 'F2', color: [0.09, 0.1, 0.13], text: '2. Reading Features & Shortcuts' },
      { x: 56, y: 716, size: 12.5, font: 'F2', color: [0.09, 0.1, 0.13], text: 'Designed for Fast Daily Reading' },
    ];
    let y = 692;
    const bullets = [
      'Thumbnails, Outline & Bookmarks: Toggle the left sidebar (F9) to browse rendered page thumbnails, jump across document chapters, or save persistent bookmarks per file.',
      'Dual-Page & Continuous Modes: Read textbooks and manuals side-by-side or scroll smoothly through continuous pages with automatic active-page tracking.',
      'Text Selection & Live Search: Press Ctrl+F to locate words across every page with live match highlighting, case sensitivity, and next/previous navigation.',
      'Night / Inverted Mode (Ctrl+I): Flip bright PDF pages into a comfortable low-glare reading palette matching Evince on GNOME.',
      'Rotation, Print & Presentation Mode (F5): Rotate pages in 90-degree increments, print cleanly, or present fullscreen using arrow keys.',
      'Document Properties: Inspect PDF metadata, page dimensions in millimeters and inches, creator software, and file size.',
    ];
    for (const b of bullets) {
      const res = wrapParagraph(`-  ${b}`, 62, y, 79, 10.2, 15);
      lines.push(...res.lines);
      y = res.nextY - 6;
    }

    lines.push({ x: 56, y: 492, size: 12.5, font: 'F2', color: [0.09, 0.1, 0.13], text: 'Keyboard Shortcuts Reference' });
    lines.push({ x: 68, y: 462, size: 9.5, font: 'F2', color: [0.22, 0.25, 0.3], text: 'Action' });
    lines.push({ x: 356, y: 462, size: 9.5, font: 'F2', color: [0.22, 0.25, 0.3], text: 'Shortcut' });

    const shortcuts = [
      ['Open PDF file', 'Ctrl + O'],
      ['Find text in document', 'Ctrl + F'],
      ['Toggle left sidebar', 'F9'],
      ['Invert colors (Night mode)', 'Ctrl + I'],
      ['Start presentation mode', 'F5'],
      ['Print document', 'Ctrl + P'],
      ['Zoom in / Zoom out', 'Ctrl + (+) / Ctrl + (-)'],
      ['Reset zoom to 100%', 'Ctrl + 0'],
      ['Rotate clockwise', 'Ctrl + Right'],
      ['Next / Previous page', 'J / K  or  PageDown / PageUp'],
      ['First / Last page', 'Home / End'],
    ];
    let sy = 432;
    shortcuts.forEach(([action, key], idx) => {
      if (idx % 2 === 1) {
        rects.push({ x: 56, y: sy - 7, w: 483, h: 22, fill: [0.975, 0.98, 0.99] });
      }
      lines.push({ x: 68, y: sy, size: 9.8, font: 'F1', color: [0.16, 0.18, 0.22], text: action });
      lines.push({ x: 356, y: sy, size: 9.5, font: 'F3', color: [0.145, 0.388, 0.922], text: key });
      sy -= 22;
    });

    const f = footer(2, 4);
    rects.push(...f.rects);
    lines.push(...f.lines);
    pageStreams.push(buildContentStream(rects, lines));
  }

  // Page 3: Native Source Patches
  {
    const rects: RectItem[] = [
      { x: 56, y: 746, w: 483, h: 1.5, fill: [0.145, 0.388, 0.922] },
    ];
    const lines: TextLine[] = [
      { x: 56, y: 760, size: 20, font: 'F2', color: [0.09, 0.1, 0.13], text: '3. Native C / Meson Patches Applied' },
    ];
    let y = 720;
    const intro = wrapParagraph(
      'The uploaded Evince 49.alpha.3 source tree (evince-main/) targets Linux/GNOME by default and carried legacy Windows 2000 assumptions. The following concrete fixes have been applied directly in evince-main/ to make native Windows 11 builds succeed cleanly:',
      56,
      y,
      82,
      10.2,
      15.5
    );
    lines.push(...intro.lines);
    y = intro.nextY - 14;

    const patches = [
      {
        file: 'meson.build',
        desc: 'Changed build_machine.system() to host_machine.system() so cross-compilation works. Upgraded _WIN32_WINNT from 0x0500 (Windows 2000) to 0x0A00 (Windows 10/11) with WINVER=0x0A00. Made libm optional on Windows/MSVC and auto-disabled systemd user unit installation for win32.',
      },
      {
        file: 'shell/meson.build  &  previewer/meson.build',
        desc: 'Passed evince_ldflags to the main executable and added win_subsystem: "windows" to both evince and evince-previewer so launching Evince on Windows 11 does not pop open a black Command Prompt window.',
      },
      {
        file: 'shell/ev-application.c',
        desc: 'Fixed Windows child process spawning to invoke bin/evince.exe instead of bin/evince, and quoted the path via ev_spawn_quote_argument() so installation folders with spaces such as C:\\Program Files\\Evince\\ work properly.',
      },
      {
        file: 'shell/main.c',
        desc: 'Dynamically invoked SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2) on Windows 10/11 so text and icons remain sharp across 125%, 150%, and 200% display scaling.',
      },
      {
        file: 'libdocument/ev-file-helpers.c  &  POSIX header guards',
        desc: 'Guarded unistd.h with #ifndef _MSC_VER across shell/ev-window.c, shell/ev-application.c, libdocument/ev-file-helpers.c, libdocument/ev-image.c, libview/ev-print-operation.c, and previewer/ev-previewer.c, mapping getpid() to _getpid() under MSVC.',
      },
    ];

    for (const item of patches) {
      rects.push({ x: 56, y: y - 78, w: 483, h: 86, fill: [0.97, 0.975, 0.985], stroke: [0.87, 0.89, 0.92], lineWidth: 0.6 });
      lines.push({ x: 70, y: y - 14, size: 10, font: 'F3', color: [0.145, 0.388, 0.922], text: item.file });
      const res = wrapParagraph(item.desc, 70, y - 32, 75, 9.6, 14, 'F1', [0.18, 0.2, 0.25]);
      lines.push(...res.lines);
      y -= 100;
    }

    const f = footer(3, 4);
    rects.push(...f.rects);
    lines.push(...f.lines);
    pageStreams.push(buildContentStream(rects, lines));
  }

  // Page 4: Build Instructions
  {
    const rects: RectItem[] = [
      { x: 56, y: 746, w: 483, h: 1.5, fill: [0.145, 0.388, 0.922] },
      { x: 56, y: 544, w: 483, h: 52, fill: [0.1, 0.11, 0.14] },
      { x: 56, y: 312, w: 483, h: 112, fill: [0.96, 0.97, 0.99], stroke: [0.85, 0.88, 0.93], lineWidth: 0.7 },
    ];
    const lines: TextLine[] = [
      { x: 56, y: 760, size: 20, font: 'F2', color: [0.09, 0.1, 0.13], text: '4. Building evince.exe on Windows 11' },
      { x: 56, y: 716, size: 12.5, font: 'F2', color: [0.09, 0.1, 0.13], text: 'Option A: Local Build with MSYS2 UCRT64' },
    ];
    let p = wrapParagraph(
      'Because Evince is built with GTK4, libadwaita, Poppler, and Cairo, the most reliable native Windows 11 toolchain is MSYS2 UCRT64. Install MSYS2 from msys2.org, open the "MSYS2 UCRT64" terminal, navigate to evince-main, and run:',
      56,
      690,
      82,
      10.2,
      15.5
    );
    lines.push(...p.lines);

    lines.push({ x: 74, y: 575, size: 10.5, font: 'F3', color: [0.9, 0.94, 1], text: '$ cd /c/path/to/evince-main' });
    lines.push({ x: 74, y: 557, size: 10.5, font: 'F3', color: [0.58, 0.84, 0.98], text: '$ bash build-aux/windows/build-win11.sh' });

    p = wrapParagraph(
      'The script automatically installs all GTK4, libadwaita, Poppler, libarchive, DjVuLibre, libtiff, and libgxps packages, runs Meson with -Dplatform=win32, compiles evince.exe, copies every required runtime DLL and GTK icon/schema, attaches the Windows 11 manifest, and produces a portable evince-win11-portable/ folder.',
      56,
      516,
      82,
      10.2,
      15.5
    );
    lines.push(...p.lines);

    lines.push({ x: 56, y: 446, size: 12.5, font: 'F2', color: [0.09, 0.1, 0.13], text: 'Option B: Automated GitHub Actions Build' },);
    lines.push({ x: 74, y: 398, size: 10.5, font: 'F2', color: [0.145, 0.388, 0.922], text: 'evince-main/.github/workflows/windows-build.yml' });
    p = wrapParagraph(
      'Push the patched evince-main directory to a GitHub repository. Open the Actions tab and trigger "Build Evince for Windows 11". GitHub provisions a clean Windows runner, compiles everything using MSYS2 UCRT64, and publishes evince-win11-portable as a downloadable zip artifact.',
      74,
      374,
      74,
      10,
      15.5,
      'F1',
      [0.2, 0.23, 0.28]
    );
    lines.push(...p.lines);

    lines.push({ x: 56, y: 268, size: 12.5, font: 'F2', color: [0.09, 0.1, 0.13], text: 'Added Packaging Files' });
    const filesList = [
      'evince-main/build-aux/windows/evince-win11.manifest  (PerMonitorV2 DPI + UTF-8)',
      'evince-main/build-aux/windows/build-win11.sh         (MSYS2 UCRT64 builder)',
      'evince-main/.github/workflows/windows-build.yml      (Cloud CI workflow)',
      'evince-main/WINDOWS11_PORT.md                        (Step-by-step guide)',
    ];
    let fy = 242;
    for (const fl of filesList) {
      lines.push({ x: 64, y: fy, size: 9.2, font: 'F3', color: [0.22, 0.25, 0.32], text: fl });
      fy -= 19;
    }

    const f = footer(4, 4);
    rects.push(...f.rects);
    lines.push(...f.lines);
    pageStreams.push(buildContentStream(rects, lines));
  }

  // Assemble PDF objects with offsets
  const objects: string[] = [];
  const addObj = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  // 1: Catalog (placeholder, updated later)
  const catalogId = addObj('');
  // 2: Pages (placeholder)
  const pagesId = addObj('');
  // 3..5: Standard Type1 fonts
  const f1Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const f2Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const f3Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>');

  const pageIds: number[] = [];
  for (let i = 0; i < pageStreams.length; i++) {
    const stream = pageStreams[i];
    const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${f1Id} 0 R /F2 ${f2Id} 0 R /F3 ${f3Id} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  // Outline items (bookmarks / table of contents)
  const outlineTitles = [
    '1. Overview & Quick Start',
    '2. Reading Features & Shortcuts',
    '3. Native C / Meson Patches',
    '4. Building evince.exe on Windows 11',
  ];
  const outlinesRootId = addObj('');
  const outlineItemIds: number[] = [];
  for (let i = 0; i < outlineTitles.length; i++) {
    outlineItemIds.push(addObj(''));
  }
  for (let i = 0; i < outlineTitles.length; i++) {
    const prev = i > 0 ? `/Prev ${outlineItemIds[i - 1]} 0 R ` : '';
    const next = i < outlineTitles.length - 1 ? `/Next ${outlineItemIds[i + 1]} 0 R ` : '';
    objects[outlineItemIds[i] - 1] =
      `<< /Title (${pdfEscape(outlineTitles[i])}) /Parent ${outlinesRootId} 0 R ${prev}${next}/Dest [${pageIds[i]} 0 R /XYZ 0 842 0] >>`;
  }
  objects[outlinesRootId - 1] =
    `<< /Type /Outlines /First ${outlineItemIds[0]} 0 R /Last ${outlineItemIds[outlineItemIds.length - 1]} 0 R /Count ${outlineItemIds.length} >>`;

  const infoId = addObj(
    `<< /Title (Evince for Windows 11 - User Guide) /Author (Evince Porting Toolkit) /Subject (Windows 11 Compatibility & Native Build Guide) /Creator (Evince for Windows 11) /Producer (Evince PDF Engine) /CreationDate (D:20261222043800Z) >>`
  );

  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R /Outlines ${outlinesRootId} 0 R /PageMode /UseOutlines >>`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) {
    bytes[i] = pdf.charCodeAt(i) & 0xff;
  }
  return bytes;
}
