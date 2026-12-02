import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface CustomSelectOption {
  value: string | number;
  label: string;
}

interface CustomSelectProps {
  value: string | number;
  onChange: (value: string) => void;
  options: CustomSelectOption[];
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
  placeholder?: string;
}

interface MenuPosition {
  top?: number;
  bottom?: number;
  left: number;
  minWidth: number;
  openUp: boolean;
}

export const CustomSelect: React.FC<CustomSelectProps> = ({
  value,
  onChange,
  options,
  ariaLabel,
  className = "",
  disabled = false,
  placeholder = "Select...",
}) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<MenuPosition>({ left: 0, minWidth: 140, openUp: false });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);

  const selected = options.find((o) => String(o.value) === String(value));

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 220 && rect.top > 220;
    const left = Math.min(rect.left, Math.max(8, window.innerWidth - rect.width - 8));

    setPos({
      top: openUp ? undefined : rect.bottom + 6,
      bottom: openUp ? window.innerHeight - rect.top + 6 : undefined,
      left,
      minWidth: rect.width,
      openUp,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    const handleReposition = () => updatePosition();

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);

    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [open, updatePosition]);

  const toggleOpen = () => {
    if (disabled) return;
    if (!open) updatePosition();
    setOpen((prev) => !prev);
  };

  return (
    <div className={`relative inline-block ${className.includes("w-full") ? "w-full" : ""}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggleOpen}
        className={`flex items-center justify-between gap-2 rounded-xl border border-border bg-canvas px-3 py-2 text-left text-xs font-medium text-text-main outline-none transition hover:bg-surface-elevated/40 focus:border-primary/50 focus:ring-2 focus:ring-primary/30 disabled:opacity-45 ${className}`}
      >
        <span className="truncate">{selected ? selected.label : placeholder}</span>
        <span
          className={`material-symbols-outlined shrink-0 text-[16px] text-text-muted transition-transform duration-150 ${
            open ? "rotate-180 text-primary" : ""
          }`}
        >
          expand_more
        </span>
      </button>

      {open &&
        createPortal(
          <ul
            ref={menuRef}
            role="listbox"
            style={{
              position: "fixed",
              top: pos.top,
              bottom: pos.bottom,
              left: pos.left,
              minWidth: pos.minWidth,
            }}
            className="z-[9999] max-h-60 overflow-y-auto rounded-xl border border-border bg-surface/95 p-1 shadow-2xl backdrop-blur-xl"
          >
            {options.map((opt) => {
              const isSelected = String(opt.value) === String(value);
              return (
                <li key={String(opt.value)} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(String(opt.value));
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                      isSelected
                        ? "bg-primary/20 font-semibold text-primary"
                        : "text-text-main hover:bg-surface-elevated/70"
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    {isSelected && (
                      <span className="material-symbols-outlined shrink-0 text-[14px] text-primary">check</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>,
          document.body
        )}
    </div>
  );
};
