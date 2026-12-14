import { useEffect } from "react";

// Shared lifecycle for native <dialog> modals: locks page/Lenis scroll, traps Tab focus,
// blocks backdrop wheel/touch scroll, and restores scroll position and trigger focus on close.
export function useModalDialog(dialogRef) {
  useEffect(() => {
    const previous = document.activeElement;
    const element = dialogRef.current;
    if (!element) return undefined;

    const body = document.body;
    const root = document.documentElement;
    const scrollY = window.scrollY;
    const scrollX = window.scrollX;
    const lenis = window.__goboxLenis;
    const resumeLenis = lenis && !lenis.isStopped;
    const saved = Object.fromEntries(
      ["overflow", "position", "top", "left", "width", "paddingRight"].map((key) => [key, body.style[key]])
    );
    const rootOverflow = root.style.overflow;
    const gutter = window.innerWidth - root.clientWidth;

    lenis?.stop();
    root.style.overflow = "hidden";
    Object.assign(body.style, {
      overflow: "hidden",
      position: "fixed",
      top: `-${scrollY}px`,
      left: `-${scrollX}px`,
      width: "100%",
    });
    if (gutter > 0) {
      body.style.paddingRight = `${parseFloat(getComputedStyle(body).paddingRight) + gutter}px`;
    }

    if (!element.open) {
      element.showModal();
    }

    const preventBackdropScroll = (event) => {
      if (event.target === element) event.preventDefault();
    };

    const keepFocusInside = (event) => {
      if (event.key !== "Tab" || event.defaultPrevented) return;
      const targets = [...element.querySelectorAll("button, input, select, textarea, a[href], summary, [tabindex]")]
        .filter(
          (node) =>
            !node.disabled &&
            node.tabIndex >= 0 &&
            node.getClientRects().length > 0 &&
            getComputedStyle(node).visibility !== "hidden"
        );
      const first = targets[0];
      const last = targets[targets.length - 1];
      if (!first) {
        event.preventDefault();
        element.focus();
        return;
      }
      if (event.shiftKey && (document.activeElement === first || !element.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !element.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };

    element.addEventListener("keydown", keepFocusInside);
    element.addEventListener("wheel", preventBackdropScroll, { passive: false });
    element.addEventListener("touchmove", preventBackdropScroll, { passive: false });

    return () => {
      element.removeEventListener("keydown", keepFocusInside);
      element.removeEventListener("wheel", preventBackdropScroll);
      element.removeEventListener("touchmove", preventBackdropScroll);
      if (element.open) {
        element.close();
      }
      Object.assign(body.style, saved);
      root.style.overflow = rootOverflow;
      window.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" });
      // Recompute page height after releasing the fixed body before Lenis clamps scrollY.
      lenis?.resize();
      if (resumeLenis) lenis.start();
      previous?.focus?.({ preventScroll: true });
    };
  }, [dialogRef]);
}
