import { useEffect, useRef } from "react";

// DesignBookmark Weight Wave: focus and glyphs use separate damped springs.
function advance(spring, stiffness, damping, dt) {
  const force = stiffness * (spring.target - spring.value) - damping * spring.velocity;
  spring.velocity += force * dt;
  spring.value += spring.velocity * dt;
}

export default function WeightWave({ text }) {
  const root = useRef(null);

  useEffect(() => {
    const line = root.current;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const letters = Array.from(line.querySelectorAll("[data-glyph]"), (node) => ({
      node, value: 300, target: 300, velocity: 0,
    }));
    const focus = { value: -0.2, target: -0.2, velocity: 0 };
    let pointer = null;
    let elapsed = 0;
    let last = performance.now();
    let frame;

    function follow(event) {
      const rect = line.getBoundingClientRect();
      pointer = (event.clientX - rect.left) / rect.width;
    }
    function release() {
      pointer = null;
      elapsed = 0;
    }
    function animate(now) {
      const dt = Math.min((now - last) / 1000, 1 / 30) / 4;
      last = now;
      for (let i = 0; i < 4; i++) {
        if (pointer === null) elapsed += dt;
        focus.target = pointer ?? (0.5 - 0.56 * Math.cos(elapsed * 2 * Math.PI / 4.6));
        advance(focus, 150, 22, dt);
        for (const letter of letters) advance(letter, 260, 22, dt);
      }
      const width = line.offsetWidth || 1;
      for (const letter of letters) {
        const center = (letter.node.offsetLeft + letter.node.offsetWidth / 2) / width;
        const distance = (center - focus.value) / 0.13;
        letter.target = 300 + 520 * Math.exp(-distance * distance);
      }
      for (const { node, value } of letters) {
        const intensity = Math.min(1, Math.max(0, (value - 300) / 520));
        node.style.fontWeight = (560 + 125 * intensity).toFixed(1);
        node.style.setProperty("--wave", (intensity * 100).toFixed(1) + "%");
        node.style.opacity = (0.96 + 0.04 * intensity).toFixed(3);
      }
      frame = requestAnimationFrame(animate);
    }
    function syncMotion() {
      cancelAnimationFrame(frame);
      if (reduced.matches || document.hidden) {
        for (const { node } of letters) node.removeAttribute("style");
      } else {
        last = performance.now();
        frame = requestAnimationFrame(animate);
      }
    }
    line.addEventListener("pointermove", follow);
    line.addEventListener("pointerleave", release);
    line.addEventListener("pointercancel", release);
    reduced.addEventListener("change", syncMotion);
    document.addEventListener("visibilitychange", syncMotion);
    syncMotion();
    return () => {
      cancelAnimationFrame(frame);
      line.removeEventListener("pointermove", follow);
      line.removeEventListener("pointerleave", release);
      line.removeEventListener("pointercancel", release);
      reduced.removeEventListener("change", syncMotion);
      document.removeEventListener("visibilitychange", syncMotion);
    };
  }, [text]);

  const words = text.normalize().split(/\s+/);
  return (
    <>
      <span className="sr-only">{text}</span>
      <span ref={root} className="weight-wave" aria-hidden="true">
        {words.map((word, index) => (
          <span key={index} className="wave-word">
            {Array.from(word, (glyph, i) => <span key={i} data-glyph={glyph}>{glyph}</span>)}
          </span>
        ))}
      </span>
    </>
  );
}
