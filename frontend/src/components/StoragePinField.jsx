import { useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Check, Eye, EyeOff } from "lucide-react";

// Adapted from DesignBookmark OTP Code (designbookmark.com/motion/otp-code).
// One native field keeps selection, keyboard navigation and paste in sync.
export default function StoragePinField({ value, onChange, verified, busy, error, isVi }) {
  const input = useRef(null);
  const [visible, setVisible] = useState(false);
  const [selection, setSelection] = useState([0, 0]);
  const reduced = useReducedMotion();
  const spring = (stiffness, damping, delay = 0) =>
    reduced ? { duration: 0 } : { type: "spring", stiffness, damping, delay };
  const [start, end] = selection;
  const toggleLabel = visible ? (isVi ? "Ẩn PIN" : "Hide PIN") : (isVi ? "Hiện PIN" : "Show PIN");

  function selectCell(event) {
    const field = event.currentTarget;
    const rect = field.getBoundingClientRect();
    const index = Math.max(0, Math.floor(6 * (event.clientX - rect.left) / rect.width));
    const position = Math.min(index, value.length);
    field.setSelectionRange(position, position + 1);
  }

  return (
    <div className="entry-code">
      {!verified && (
        <div className="entry-code-heading">
          <label htmlFor="entry-pin">{isVi ? "Nhập mã PIN 6 số" : "Enter your 6-digit PIN"}</label>
          <button type="button" onClick={() => setVisible(!visible)} aria-controls="entry-pin">
            {visible ? <EyeOff size={16} /> : <Eye size={16} />}{toggleLabel}
          </button>
        </div>
      )}
      <motion.div className="entry-code-row" initial={{ gap: 8 }}
        animate={{ gap: verified ? 0 : 8 }} transition={spring(260, 24)}>
        {!verified && <input ref={input} id="entry-pin" type={visible ? "text" : "password"}
          autoComplete="off" inputMode="numeric" maxLength={6} value={value} readOnly={busy}
          aria-invalid={!!error} aria-describedby={error ? "entry-pin-error" : undefined}
          onClick={selectCell}
          onSelect={e => setSelection([e.target.selectionStart, e.target.selectionEnd])}
          onChange={e => {
            const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
            const pos = Math.min(e.target.selectionStart, digits.length);
            setSelection([pos, pos]);
            onChange(digits);
          }}
          onPaste={e => {
            const digits = e.clipboardData.getData("text").replace(/\D/g, "");
            if (digits.length < 6) return;
            e.preventDefault();
            onChange(digits.slice(0, 6));
            requestAnimationFrame(() => input.current?.setSelectionRange(6, 6));
            setSelection([6, 6]);
          }}
        />}
        {Array.from({ length: 6 }, (_, i) => {
          const digit = value[i];
          const active = i >= Math.min(start, 5) && i <= Math.max(start, end - 1);
          return (
            <motion.span key={i} aria-hidden="true" data-active={active}
              className="entry-code-cell" initial={{ borderTopLeftRadius: 14, borderTopRightRadius: 14, borderBottomLeftRadius: 14, borderBottomRightRadius: 14 }}
              animate={{
                borderTopLeftRadius: verified && i > 0 ? 0 : 14,
                borderBottomLeftRadius: verified && i > 0 ? 0 : 14,
                borderTopRightRadius: verified && i < 5 ? 0 : 14,
                borderBottomRightRadius: verified && i < 5 ? 0 : 14,
              }}
              transition={spring(260, 24)}>
              {!verified && digit && (
                <motion.span key={digit} initial={reduced ? false : { y: -14, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ y: spring(520, 16), opacity: spring(400, 28) }}>
                  {visible ? digit : "•"}
                </motion.span>
              )}
              {!verified && !digit && active && <span className="entry-code-caret" />}
            </motion.span>
          );
        })}
        {verified && <motion.span role="status" className="entry-code-success"
          initial={reduced ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          transition={spring(220, 28, .24)}>
          <Check size={21} aria-hidden="true" />{isVi ? "Đã xác nhận" : "Verified"}
        </motion.span>}
      </motion.div>
    </div>
  );
}
