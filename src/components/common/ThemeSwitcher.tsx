import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Check, ChevronDown } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getReadingModeMeta, READING_MODES } from '../../lib/themes';
import { placePopover } from './popoverPlacement';

interface ThemeSwitcherProps {
  compact?: boolean;
  align?: 'left' | 'right';
}

export const ThemeSwitcher: React.FC<ThemeSwitcherProps> = ({
  compact = false,
  align = 'right',
}) => {
  const { activeTheme, setReadingTheme } = useAuth();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const current = getReadingModeMeta(activeTheme);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="theme-switcher-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`theme-switcher-trigger ${open ? 'active' : ''}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Reading mode theme: ${current.label}`}
        title={`Reading Mode: ${current.label}`}
      >
        <span
          className="theme-swatch-dot"
          style={{
            background: current.swatchBg,
            borderColor: current.swatchBorder,
          }}
          aria-hidden="true"
        />
        {!compact && <BookOpen size={14} className="hide-xs" />}
        <span className={compact ? 'sr-only' : 'theme-trigger-label hide-xs'}>
          {current.shortLabel}
        </span>
        <ChevronDown size={13} />
      </button>

      {open && (
        <div
          ref={placePopover}
          className={`theme-switcher-menu ${
            align === 'left' ? 'theme-menu-left' : 'theme-menu-right'
          }`}
          role="listbox"
          aria-label="Reading modes"
        >
          <div className="theme-menu-heading">Reading Mode</div>
          {READING_MODES.map((mode) => {
            const selected = mode.id === activeTheme;
            return (
              <button
                key={mode.id}
                type="button"
                role="option"
                aria-selected={selected}
                className={`theme-menu-option ${selected ? 'selected' : ''}`}
                onClick={() => {
                  setReadingTheme(mode.id);
                  setOpen(false);
                }}
              >
                <span
                  className="theme-swatch-preview"
                  style={{
                    background: mode.swatchBg,
                    color: mode.swatchInk,
                    borderColor: mode.swatchBorder,
                  }}
                  aria-hidden="true"
                >
                  Aa
                </span>
                <span className="theme-option-text">
                  <span className="theme-option-title">{mode.label}</span>
                  <span className="theme-option-desc">{mode.description}</span>
                </span>
                {selected && <Check size={14} className="theme-option-check" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
