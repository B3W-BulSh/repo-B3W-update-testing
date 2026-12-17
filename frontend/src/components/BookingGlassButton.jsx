import { motion, useMotionTemplate, useReducedMotion, useSpring } from "motion/react";

// Move only the glass face. The native button keeps its hit area and form behavior.
export default function BookingGlassButton({ children, glass = true, ...props }) {
  const reduced = useReducedMotion();
  const x = useSpring(50, { stiffness: 260, damping: 26, mass: 0.5 });
  const y = useSpring(50, { stiffness: 260, damping: 26, mass: 0.5 });
  const lightX = useMotionTemplate`${x}%`;
  const lightY = useMotionTemplate`${y}%`;

  function followLight(event) {
    if (reduced || props.disabled || event.pointerType === "touch") return;
    const rect = event.currentTarget.getBoundingClientRect();
    x.set(100 * (event.clientX - rect.left) / rect.width);
    y.set(100 * (event.clientY - rect.top) / rect.height);
  }

  if (!glass) return <button {...props}>{children}</button>;
  return (
    <button {...props} className="booking-glass" onPointerMove={followLight}>
      <motion.span className="booking-glass-face" style={{ "--light-x": lightX, "--light-y": lightY, "--tilt-x": x, "--tilt-y": y }}>
        {children}
      </motion.span>
    </button>
  );
}
