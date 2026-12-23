import React from 'react';
import { Eye, RotateCcw } from 'lucide-react';

export interface BlueLightSettings {
  enabled: boolean;
  strength: number; // 0 to 80
  brightness: number; // 60 to 100
  applyToWholeApp: boolean;
}

export const DEFAULT_BLUE_LIGHT: BlueLightSettings = {
  enabled: false,
  strength: 35,
  brightness: 95,
  applyToWholeApp: false,
};

const PRESETS: { label: string; strength: number; brightness: number }[] = [
  { label: 'Off', strength: 0, brightness: 100 },
  { label: 'Soft', strength: 20, brightness: 96 },
  { label: 'Reading', strength: 40, brightness: 92 },
  { label: 'Amber', strength: 60, brightness: 86 },
  { label: 'Night', strength: 75, brightness: 76 },
];

interface BlueLightPanelProps {
  settings: BlueLightSettings;
  onChange: (next: BlueLightSettings) => void;
}

export const BlueLightPanel: React.FC<BlueLightPanelProps> = ({ settings, onChange }) => {
  const activePreset = !settings.enabled
    ? 'Off'
    : PRESETS.find(
        (p) => p.strength === settings.strength && p.brightness === settings.brightness
      )?.label;

  return (
    <div className="w-72 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#2a2a2e] p-4 shadow-xl">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Eye
            className={`h-4 w-4 ${
              settings.enabled ? 'text-amber-600 dark:text-amber-400' : 'text-zinc-500 dark:text-zinc-400'
            }`}
          />
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Blue Light Filter
          </span>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={settings.enabled}
          onClick={() =>
            onChange({
              ...settings,
              enabled: !settings.enabled,
              strength: settings.strength === 0 ? 35 : settings.strength,
            })
          }
          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
            settings.enabled ? 'bg-amber-500' : 'bg-zinc-300 dark:bg-zinc-600'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
              settings.enabled ? 'translate-x-4.5' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>

      {/* Presets */}
      <div className="mt-3.5 grid grid-cols-5 gap-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 p-1">
        {PRESETS.map((p) => {
          const isSelected = activePreset === p.label;
          return (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                if (p.strength === 0) {
                  onChange({ ...settings, enabled: false });
                } else {
                  onChange({
                    ...settings,
                    enabled: true,
                    strength: p.strength,
                    brightness: p.brightness,
                  });
                }
              }}
              className={`rounded-md py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-zinc-100 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* Warmth slider */}
      <div className="mt-4 space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-zinc-600 dark:text-zinc-300">Warmth</span>
          <span className="font-mono-num text-zinc-500 dark:text-zinc-400">
            {settings.enabled ? `${settings.strength}%` : 'Off'}
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={80}
          step={1}
          value={settings.strength}
          onChange={(e) => {
            const val = Number(e.target.value);
            onChange({ ...settings, strength: val, enabled: val > 0 });
          }}
          style={{
            background: `linear-gradient(90deg, #e4e4e7 0%, #fbbf24 55%, #ea580c 100%)`,
          }}
          className="papers-slider w-full"
        />
      </div>

      {/* Dimming / Brightness slider */}
      <div className="mt-3.5 space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-zinc-600 dark:text-zinc-300">Brightness</span>
          <span className="font-mono-num text-zinc-500 dark:text-zinc-400">
            {settings.brightness}%
          </span>
        </div>
        <input
          type="range"
          min={60}
          max={100}
          step={1}
          value={settings.brightness}
          onChange={(e) =>
            onChange({ ...settings, brightness: Number(e.target.value), enabled: true })
          }
          style={{
            background: `linear-gradient(90deg, #52525b 0%, #f4f4f5 100%)`,
          }}
          className="papers-slider w-full"
        />
      </div>

      {/* Scope toggle */}
      <div className="mt-4 flex items-center justify-between border-t border-zinc-100 dark:border-zinc-700/70 pt-3">
        <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={settings.applyToWholeApp}
            onChange={(e) =>
              onChange({ ...settings, applyToWholeApp: e.target.checked })
            }
            className="h-3.5 w-3.5 rounded accent-amber-500 cursor-pointer"
          />
          <span>Tint entire window</span>
        </label>

        <button
          type="button"
          onClick={() => onChange(DEFAULT_BLUE_LIGHT)}
          title="Reset filter"
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset</span>
        </button>
      </div>
    </div>
  );
};
