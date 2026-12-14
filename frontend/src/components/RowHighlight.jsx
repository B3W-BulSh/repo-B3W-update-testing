import { useCallback, useLayoutEffect, useRef, useState } from "react";

/**
 * Chọn dòng / thẻ trong bảng: bấm vào thì dòng đó nổi lên (nền nâu nhạt + vạch nâu bên trái),
 * bấm sang dòng khác thì khối màu trượt mượt tới dòng mới; bấm lại dòng đang chọn để bỏ chọn.
 *
 * Cách dùng:
 *   const rows = useRowHighlight([data]);
 *   <div ref={rows.wrapRef} onClick={rows.onClick} className="relative ...">
 *     <RowHighlight rect={rows.rect} />
 *     ...<table> (các dòng <tbody><tr> tự nhận) hoặc các thẻ có data-row-id
 *   </div>
 */
const ROW_SELECTOR = "tbody > tr, [data-row-id]";

export function useRowHighlight(deps = []) {
  const wrapRef = useRef(null);
  const [activeEl, setActiveEl] = useState(null);
  const [rect, setRect] = useState(null);

  const measure = useCallback(() => {
    const wrap = wrapRef.current;
    if (!wrap || !activeEl || !activeEl.isConnected || !wrap.contains(activeEl)) {
      setRect(null);
      return;
    }
    const w = wrap.getBoundingClientRect();
    const r = activeEl.getBoundingClientRect();
    setRect({
      left: r.left - w.left - wrap.clientLeft + wrap.scrollLeft,
      top: r.top - w.top - wrap.clientTop + wrap.scrollTop,
      width: r.width,
      height: r.height,
    });
  }, [activeEl]);

  useLayoutEffect(() => {
    measure();
    const wrap = wrapRef.current;
    const ro = wrap && typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (ro && wrap) {
      ro.observe(wrap);
      if (wrap.firstElementChild) ro.observe(wrap.firstElementChild);
    }
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measure, ...deps]);

  const onClick = useCallback((e) => {
    const wrap = wrapRef.current;
    const row = e.target.closest?.(ROW_SELECTOR);
    if (!wrap || !row || !wrap.contains(row)) return;
    if (row.closest("thead") || row.querySelector(":scope > td[colspan]")) return; // dòng tiêu đề / dòng "đang tải"
    setActiveEl((cur) => (cur === row ? null : row));
  }, []);

  const clear = useCallback(() => setActiveEl(null), []);

  return { wrapRef, onClick, rect, clear };
}

export function RowHighlight({ rect, rounded = "" }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute z-[5] bg-[#835132]/[0.09] shadow-[inset_4px_0_0_#835132,inset_0_0_0_1px_rgba(131,81,50,0.35)] transition-[left,top,width,height,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${rounded} ${
        rect ? "opacity-100" : "opacity-0"
      }`}
      style={rect ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height } : { left: 0, top: 0, width: 0, height: 0 }}
    />
  );
}
