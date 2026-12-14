import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import Lenis from "lenis";

export default function SmoothScroll({ children }) {
  const location = useLocation();
  const lenisRef = useRef(null);
  const nativeScroll = ["/customer/access-control", "/customer/billing", "/customer/my-units", "/customer/dashboard"].includes(location.pathname);

  useEffect(() => {
    if (nativeScroll) return;
    const lenis = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      orientation: "vertical",
      gestureOrientation: "vertical",
      smoothWheel: true,
      wheelMultiplier: 1.0,
      touchMultiplier: 1.5,
      infinite: false,
      // Để vùng cuộn riêng (danh sách chọn, bảng nổi, khung có thanh cuộn) tự cuộn bằng chuột,
      // thay vì Lenis giữ lại và cuộn cả trang.
      prevent: (node) => {
        if (!(node instanceof Element) || node === document.documentElement || node === document.body) return false;
        if (node.matches('[role="listbox"], [role="dialog"], [data-lenis-prevent]')) return true;
        const { overflowY } = window.getComputedStyle(node);
        return (overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight + 1;
      },
    });

    lenisRef.current = lenis;
    // Exposed so in-page anchor menus (Header) can scroll through Lenis instead of fighting it.
    window.__goboxLenis = lenis;

    let animId;
    function raf(time) {
      lenis.raf(time);
      animId = requestAnimationFrame(raf);
    }
    animId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(animId);
      lenis.destroy();
      lenisRef.current = null;
      if (window.__goboxLenis === lenis) delete window.__goboxLenis;
    };
  }, [nativeScroll]);

  // Smooth reset to top on route navigation
  useEffect(() => {
    if (lenisRef.current) {
      lenisRef.current.scrollTo(0, { immediate: true });
    } else {
      window.scrollTo(0, 0);
    }
  }, [location.pathname]);

  return children;
}
