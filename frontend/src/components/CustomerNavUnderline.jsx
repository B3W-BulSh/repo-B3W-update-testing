import { useLayoutEffect, useRef } from "react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";

// DesignBookmark Tab Pill: the leading edge moves first, then the tail catches up.
const lead = { type: "spring", stiffness: 620, damping: 40 };
const trail = { type: "spring", stiffness: 170, damping: 19 };

export default function CustomerNavUnderline({ activeKey }) {
  const line = useRef(null);
  const left = useMotionValue(0);
  const right = useMotionValue(0);
  const width = useTransform(() => Math.max(0, right.get() - left.get()));

  useLayoutEffect(() => {
    const marker = line.current;
    const nav = marker.parentElement;
    const tab = nav.querySelector('a[aria-current="page"]');
    if (!tab) {
      left.jump(0);
      right.jump(0);
      return;
    }

    let lastStart, lastEnd;
    function measure() {
      const start = tab.offsetLeft;
      const end = start + tab.offsetWidth;
      marker.style.top = `${tab.offsetTop + tab.offsetHeight - 2}px`;
      if (lastStart === start && lastEnd === end) return;
      const switching = lastStart === undefined && right.get() > 0 && tab.offsetWidth > 0;
      lastStart = start;
      lastEnd = end;
      if (!switching || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        left.jump(start);
        right.jump(end);
        return;
      }
      const forward = start + end > left.get() + right.get();
      animate(left, start, forward ? trail : lead);
      animate(right, end, forward ? lead : trail);
    }

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    nav.querySelectorAll("a").forEach(link => observer.observe(link));
    return () => {
      observer.disconnect();
      left.stop();
      right.stop();
    };
  }, [activeKey, left, right]);

  return <motion.span ref={line} aria-hidden="true" className="customer-nav-underline"
    style={{ x: left, width }} />;
}
