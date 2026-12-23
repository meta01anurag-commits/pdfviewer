import React from 'react';

interface AppLogoProps {
  className?: string;
}

export const AppLogo: React.FC<AppLogoProps> = ({ className = 'h-6 w-6' }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="158 -28 1088 1088"
    className={`shrink-0 ${className}`}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="evPageGrad" x1="0%" y1="100%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#FF001B" />
        <stop offset="48%" stopColor="#FF2B00" />
        <stop offset="100%" stopColor="#FF8500" />
      </linearGradient>
      <linearGradient id="evFoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#D50000" />
        <stop offset="100%" stopColor="#FF3500" />
      </linearGradient>
    </defs>

    <path
      d="M 355,37 H 653 L 955,331 V 575 H 535 C 468,575 417,628 417,696 V 995 H 355 C 279,995 217,934 217,858 V 177 C 217,100 279,37 355,37 Z"
      fill="url(#evPageGrad)"
    />
    <path
      d="M 653,37 L 955,331 H 708 C 677,331 653,307 653,276 Z"
      fill="url(#evFoldGrad)"
    />
    <g
      fillRule="evenodd"
      className="fill-[#05052F] dark:fill-[#f4f4ff] [html[data-theme=ember].dark_&]:fill-[#fff5f0] [html[data-theme=emerald].dark_&]:fill-[#ecfdf5]"
    >
      <path d="M 532,646 H 605 C 674,646 715,688 715,752 C 715,817 670,856 605,856 H 567 V 916 C 567,937 553,952 533,952 C 513,952 499,937 499,916 V 680 C 499,659 511,646 532,646 Z M 567,705 V 798 H 600 C 628,798 645,780 645,752 C 645,724 628,705 600,705 Z" />
      <path d="M 789,646 H 851 C 920,646 964,692 964,759 V 837 C 964,906 921,951 852,951 H 789 C 769,951 755,937 755,917 V 681 C 755,660 769,646 789,646 Z M 823,705 V 890 H 849 C 878,890 894,871 894,839 V 758 C 894,724 878,705 849,705 Z" />
      <path d="M 1047,646 H 1154 C 1173,646 1187,659 1187,676 C 1187,693 1173,705 1154,705 H 1081 V 768 H 1142 C 1162,768 1177,780 1177,798 C 1177,815 1162,827 1142,827 H 1081 V 916 C 1081,937 1067,952 1047,952 C 1027,952 1012,937 1012,916 V 681 C 1012,659 1027,646 1047,646 Z" />
    </g>
  </svg>
);

export const AnimatedPdfLogo: React.FC<AppLogoProps> = ({
  className = 'w-[min(68vw,280px)] h-auto',
}) => (
  <svg
    className={`ev-logo-svg overflow-visible ${className}`}
    viewBox="0 0 1408 1024"
    xmlns="http://www.w3.org/2000/svg"
    role="img"
    aria-label="PDF logo"
  >
    <defs>
      <linearGradient id="evAnimPageGrad" x1="0%" y1="100%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#FF001B" className="ev-grad-stop-a" />
        <stop offset="48%" stopColor="#FF2B00" />
        <stop offset="100%" stopColor="#FF8500" className="ev-grad-stop-b" />
      </linearGradient>

      <linearGradient id="evAnimFoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#D50000" />
        <stop offset="100%" stopColor="#FF3500" />
      </linearGradient>
    </defs>

    {/* DOCUMENT */}
    <g className="ev-logo-document">
      <path
        d="M355 37 H653 L955 331 V575 H535 C468 575 417 628 417 696 V995 H355 C279 995 217 934 217 858 V177 C217 100 279 37 355 37 Z"
        fill="url(#evAnimPageGrad)"
      />

      {/* FOLDED CORNER */}
      <path
        className="ev-logo-fold"
        d="M653 37 L955 331 H708 C677 331 653 307 653 276 Z"
        fill="url(#evAnimFoldGrad)"
      />
    </g>

    {/* PDF TEXT */}
    <g
      fillRule="evenodd"
      className="fill-[#05052F] dark:fill-[#f4f4ff] [html[data-theme=ember].dark_&]:fill-[#fff5f0] [html[data-theme=emerald].dark_&]:fill-[#ecfdf5]"
    >
      {/* P */}
      <path
        className="ev-logo-letter"
        d="M532 646 H605 C674 646 715 688 715 752 C715 817 670 856 605 856 H567 V916 C567 937 553 952 533 952 C513 952 499 937 499 916 V680 C499 659 511 646 532 646 Z M567 705 V798 H600 C628 798 645 780 645 752 C645 724 628 705 600 705 Z"
      />

      {/* D */}
      <path
        className="ev-logo-letter"
        d="M789 646 H851 C920 646 964 692 964 759 V837 C964 906 921 951 852 951 H789 C769 951 755 937 755 917 V681 C755 660 769 646 789 646 Z M823 705 V890 H849 C878 890 894 871 894 839 V758 C894 724 878 705 849 705 Z"
      />

      {/* F */}
      <path
        className="ev-logo-letter"
        d="M1047 646 H1154 C1173 646 1187 659 1187 676 C1187 693 1173 705 1154 705 H1081 V768 H1142 C1162 768 1177 780 1177 798 C1177 815 1162 827 1142 827 H1081 V916 C1081 937 1067 952 1047 952 C1027 952 1012 937 1012 916 V681 C1012 659 1027 646 1047 646 Z"
      />
    </g>
  </svg>
);

/**
 * Custom vector Drag-a-PDF icon inspired by the Indigo dashed-frame PDF + speed trails + hand pointer.
 * Dynamically adapts its accent and dark surface contrast to Classic, Ember, Indigo (#635bff), and Emerald themes.
 */
export const DragPdfIcon: React.FC<AppLogoProps> = ({ className = 'h-24 w-24' }) => (
  <svg
    viewBox="0 0 240 240"
    xmlns="http://www.w3.org/2000/svg"
    className={`shrink-0 select-none overflow-visible ${className}`}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="evDragTrailGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.15" />
        <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.65" />
      </linearGradient>
      <filter id="evDragSoftGlow" x="-25%" y="-25%" width="150%" height="150%">
        <feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="var(--accent)" floodOpacity="0.28" />
      </filter>
    </defs>

    {/* Rounded dashed drop-zone border */}
    <rect
      x="22"
      y="22"
      width="196"
      height="196"
      rx="32"
      fill="none"
      stroke="var(--accent)"
      strokeOpacity="0.55"
      strokeWidth="5.5"
      strokeDasharray="15 11"
      strokeLinecap="round"
    />

    {/* Motion trail speed lines */}
    <g className="ev-drag-trails" fill="url(#evDragTrailGrad)">
      <rect x="46" y="96" width="26" height="8" rx="4" />
      <rect x="38" y="112" width="34" height="8" rx="4" />
      <rect x="52" y="128" width="20" height="8" rx="4" />
    </g>

    {/* Dragged PDF Document */}
    <g className="ev-drag-doc" filter="url(#evDragSoftGlow)">
      {/* Main sheet */}
      <path
        d="M 94,54 H 134 L 164,84 V 146 C 164,154 157,161 149,161 H 94 C 85,161 78,154 78,145 V 70 C 78,61 85,54 94,54 Z"
        fill="var(--accent)"
      />
      {/* Folded top-right corner */}
      <path
        d="M 134,54 L 164,84 H 143 C 138,84 134,80 134,75 Z"
        fill="#05052F"
      />
      {/* Bottom-right white cutout badge */}
      <path
        d="M 118,120 H 164 V 146 C 164,154 157,161 149,161 H 104 V 134 C 104,126 110,120 118,120 Z"
        className="fill-white"
      />
      {/* Bold PDF label */}
      <text
        x="134"
        y="149"
        textAnchor="middle"
        fontSize="26"
        fontWeight="900"
        fontFamily="system-ui, -apple-system, 'Segoe UI', sans-serif"
        letterSpacing="-0.5"
        fill="#05052F"
      >
        PDF
      </text>
    </g>

    {/* Hand pointer cursor gently nudging/dragging the PDF */}
    <g className="ev-drag-hand" transform="translate(132 126) rotate(-18)">
      <path
        d="M 22,20 V 6 C 22,2.5 24.8,0 28,0 C 31.2,0 34,2.5 34,6 V 26
           C 35.8,24 38.2,23 40.5,23 C 43.8,23 46.5,25.5 46.5,29 V 30
           C 48.2,28.5 50.4,27.8 52.5,27.8 C 55.8,27.8 58.4,30.2 58.4,33.5 V 36
           C 60.1,34.8 62.1,34.2 64,34.2 C 67.2,34.2 69.8,36.8 69.8,40.2 V 54
           C 69.8,67 60.5,77 48,77 H 34 C 24.5,77 18.2,72 13.5,64.2
           L 3.2,48.4 C 1.2,45.2 2.2,41 5.4,39 C 8.6,37 12.8,38 14.8,41.2
           L 22,52 Z"
        fill="#ffffff"
        stroke="#05052F"
        strokeWidth="4.6"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <line x1="34" y1="26" x2="34" y2="39" stroke="#05052F" strokeWidth="3.6" strokeLinecap="round" />
      <line x1="46.5" y1="30" x2="46.5" y2="41" stroke="#05052F" strokeWidth="3.6" strokeLinecap="round" />
      <line x1="58.4" y1="34.5" x2="58.4" y2="44" stroke="#05052F" strokeWidth="3.6" strokeLinecap="round" />
    </g>
  </svg>
);
