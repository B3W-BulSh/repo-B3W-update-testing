import { useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Dùng chung cho các thanh tab ở cổng Manager:
 *  - useTabMark: đo vị trí tab đang chọn (các nút tab gắn data-tab="<key>") để vẽ khối màu trượt.
 *  - TabMark: khối màu nằm sau chữ của tab, trượt mượt và đổi màu khi đổi tab.
 *  - useSmoothTabSwitch: khi đổi tab, cuộn mượt lên đầu trang và giữ nguyên chiều cao vùng danh sách
 *    trong lúc cuộn để trang không bị giật (không tải lại trang).
 */
export function useTabMark(activeKey, deps = []) {
  const ref = useRef(null);
  const [mark, setMark] = useState(null);
  useLayoutEffect(() => {
    const box = ref.current;
    const measure = () => {
      const btn = box?.querySelector(`[data-tab="${String(activeKey).replace(/"/g, '\\"')}"]`);
      if (!btn) return setMark(null);
      setMark({ left: btn.offsetLeft, top: btn.offsetTop, width: btn.offsetWidth, height: btn.offsetHeight });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey, ...deps]);
  return [ref, mark];
}

export function TabMark({ mark, color = "#282828", className = "rounded-lg" }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute z-[2] transition-[left,top,width,height,background-color,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${className} ${
        mark ? "opacity-100" : "opacity-0"
      }`}
      style={mark ? { left: mark.left, top: mark.top, width: mark.width, height: mark.height, backgroundColor: color } : undefined}
    />
  );
}

export function useSmoothTabSwitch() {
  const holdRef = useRef(null);
  const [hold, setHold] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const switchTab = (apply) => {
    if (holdRef.current) setHold(holdRef.current.offsetHeight);
    apply();
    clearTimeout(timer.current);
    const release = () => setHold(null);
    const lenis = window.__goboxLenis;
    if (lenis?.scrollTo) {
      lenis.scrollTo(0, { duration: 0.7, onComplete: release });
      timer.current = setTimeout(release, 1200);
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
      timer.current = setTimeout(release, 700);
    }
  };

  return { holdRef, holdStyle: hold ? { minHeight: hold } : undefined, switchTab };
}
