import { CircleCheck } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import "../styles/animated-selected-date.css";

const transition = { duration: 0.25, ease: "easeOut" };

// DayPicker keeps its polite live region mounted around this footer.
export default function AnimatedSelectedDate({ label, value }) {
  const reduced = useReducedMotion();
  const skipMotion = reduced || !value;
  return (
    <div className="selected-date-confirmation" data-empty={!value}>
      <motion.span key={"check-" + value} aria-hidden="true"
        initial={skipMotion ? false : { scale: 0.85 }} animate={{ scale: 1 }} transition={transition}>
        <CircleCheck size={20} />
      </motion.span>
      <span>{label}</span>
      <motion.span key={value} className="selected-date-value"
        initial={skipMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={transition}>
        {value || "00/00/0000"}
      </motion.span>
    </div>
  );
}
