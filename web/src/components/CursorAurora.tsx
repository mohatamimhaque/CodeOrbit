import React, { useEffect, useRef } from "react";

const INTERACTIVE_SELECTOR = 'a, button, select, summary, [role="button"], .cursor-pointer';
const TEXT_INPUT_SELECTOR = 'input, textarea, [contenteditable="true"], .monaco-editor';

export const CursorAurora: React.FC = () => {
  const glowRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    if (reduced || coarse) return;

    document.documentElement.classList.add("orbit-custom-cursor");

    let targetX = window.innerWidth / 2;
    let targetY = window.innerHeight / 3;
    let curX = targetX;
    let curY = targetY;
    let ringX = targetX;
    let ringY = targetY;
    let dotX = targetX;
    let dotY = targetY;
    let visible = false;
    let hoveringInteractive = false;
    let hoveringText = false;
    let pressed = false;
    let rafId = 0;

    const applyCursorState = () => {
      const ring = ringRef.current;
      const dot = dotRef.current;
      if (ring) {
        if (!visible || hoveringText) {
          ring.style.opacity = "0";
        } else {
          ring.style.opacity = hoveringInteractive ? "0.95" : "0.7";
        }
        ring.style.borderColor = hoveringInteractive
          ? "rgba(45, 212, 191, 0.7)"
          : "rgba(139, 92, 246, 0.45)";
        ring.style.backgroundColor = hoveringInteractive
          ? "rgba(45, 212, 191, 0.08)"
          : "transparent";
      }
      if (dot) {
        dot.style.opacity = !visible || hoveringText ? "0" : "1";
      }
    };

    const onMove = (e: PointerEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      const el = e.target as Element | null;
      hoveringText = Boolean(el?.closest(TEXT_INPUT_SELECTOR));
      hoveringInteractive = !hoveringText && Boolean(el?.closest(INTERACTIVE_SELECTOR));
      if (!visible) {
        visible = true;
        if (glowRef.current) glowRef.current.style.opacity = "1";
      }
      applyCursorState();
    };

    const onDown = () => {
      pressed = true;
    };

    const onUp = () => {
      pressed = false;
    };

    const onLeave = () => {
      visible = false;
      pressed = false;
      if (glowRef.current) glowRef.current.style.opacity = "0";
      applyCursorState();
    };

    const tick = () => {
      curX += (targetX - curX) * 0.1;
      curY += (targetY - curY) * 0.1;
      ringX += (targetX - ringX) * 0.2;
      ringY += (targetY - ringY) * 0.2;
      dotX += (targetX - dotX) * 0.85;
      dotY += (targetY - dotY) * 0.85;

      const ringScale = pressed ? 0.8 : hoveringInteractive ? 1.45 : 1;
      const dotScale = pressed ? 1.4 : hoveringInteractive ? 0.65 : 1;

      if (glowRef.current) {
        glowRef.current.style.transform = `translate3d(${curX - 240}px, ${curY - 240}px, 0)`;
      }
      if (ringRef.current) {
        ringRef.current.style.transform = `translate3d(${ringX - 16}px, ${ringY - 16}px, 0) scale(${ringScale})`;
      }
      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${dotX - 4}px, ${dotY - 4}px, 0) scale(${dotScale})`;
      }
      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    document.addEventListener("mouseleave", onLeave);
    rafId = requestAnimationFrame(tick);

    return () => {
      document.documentElement.classList.remove("orbit-custom-cursor");
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      document.removeEventListener("mouseleave", onLeave);
    };
  }, []);

  return (
    <>
      {/* Ambient static mesh glow */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute -left-32 -top-32 h-[420px] w-[420px] rounded-full opacity-20 blur-[110px]"
          style={{ background: "radial-gradient(circle, rgba(139,92,246,0.55), transparent 70%)" }}
        />
        <div
          className="absolute -bottom-32 -right-24 h-[420px] w-[420px] rounded-full opacity-15 blur-[110px]"
          style={{ background: "radial-gradient(circle, rgba(45,212,191,0.5), transparent 70%)" }}
        />
      </div>

      {/* Smooth mouse-following aurora spotlight */}
      <div
        ref={glowRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-0 h-[480px] w-[480px] rounded-full opacity-0 transition-opacity duration-500 will-change-transform"
        style={{
          background:
            "radial-gradient(circle, rgba(139,92,246,0.16) 0%, rgba(45,212,191,0.10) 40%, transparent 72%)",
          filter: "blur(24px)",
        }}
      />

      {/* Modern adaptive orbital cursor ring */}
      <div
        ref={ringRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[10000] hidden h-8 w-8 rounded-full border border-primary/45 opacity-0 shadow-[0_0_16px_rgba(139,92,246,0.22)] transition-[opacity,border-color,background-color] duration-200 will-change-transform md:block"
      />

      {/* Precision cursor core dot */}
      <div
        ref={dotRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[10000] hidden h-2 w-2 rounded-full bg-accent opacity-0 shadow-[0_0_12px_rgba(45,212,191,0.85)] transition-opacity duration-150 will-change-transform md:block"
      />
    </>
  );
};
