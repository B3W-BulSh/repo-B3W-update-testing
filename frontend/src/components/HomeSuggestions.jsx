import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { SUPPORT_EMAIL } from "../constants/brand";
import "../styles/home-suggestions.css";

// DesignBookmark Star Rating uses custom springs in stars.js.
const fill = { type: "spring", stiffness: 300, damping: 24 };
const pop = { type: "spring", stiffness: 520, damping: 13, from: 0.7, velocity: 7 };
const roll = { type: "spring", stiffness: 260, damping: 22 };
const star = "M12 3.2l2.6 5.5 6 .8-4.4 4.1 1.1 5.9L12 16.6l-5.3 2.9 1.1-5.9-4.4-4.1 6-.8z";

function StarRating({ label, value, onChange }) {
  const [preview, setPreview] = useState(0);
  const reduced = useReducedMotion();
  const shown = preview || value;
  const words = [
    label("Chọn số sao", "Choose a rating"),
    label("Rất không hài lòng", "Very dissatisfied"),
    label("Không hài lòng", "Dissatisfied"),
    label("Bình thường", "Neutral"),
    label("Hài lòng", "Satisfied"),
    label("Rất hài lòng", "Very satisfied"),
  ];
  return <div className="gobox-rating">
    <div className="gobox-stars" role="radiogroup" aria-label={label("Đánh giá GoBox", "Rate GoBox")}
      onPointerLeave={() => setPreview(0)} onKeyDown={() => setPreview(0)}>
      {[1, 2, 3, 4, 5].map(n => {
        const lit = n <= shown;
        const delay = lit ? (n - 1) * 0.05 : 0;
        return <label key={n} onPointerEnter={e => { if (e.pointerType !== "touch") setPreview(n); }}>
          <input type="radio" name="gobox-rating" value={n} checked={value === n}
            aria-label={`${n} ${label("sao", n === 1 ? "star" : "stars")} · ${words[n]}`}
            onChange={() => onChange(n)} />
          <motion.svg viewBox="0 0 24 24" aria-hidden="true" initial={false}
            animate={{ scale: lit && !reduced ? [0.7, 1] : 1 }}
            transition={lit && !reduced ? { ...pop, delay } : { duration: 0 }}>
            <path d={star} fill="#d6d2c9" />
            <motion.path d={star} fill="#e99b13" initial={false} animate={{ opacity: lit ? 1 : 0 }}
              transition={reduced ? { duration: 0 } : { ...fill, delay }} />
          </motion.svg>
        </label>;
      })}
    </div>
    <div className="gobox-rating-caption" aria-hidden="true">
      <motion.div animate={{ y: -20 * shown }} transition={reduced ? { duration: 0 } : roll}>
        {words.map(word => <span key={word}>{word}</span>)}
      </motion.div>
    </div>
  </div>;
}

export default function HomeSuggestions({ label }) {
  const [opened, setOpened] = useState(false);
  const [rating, setRating] = useState(0);
  function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name")).trim();
    const email = String(data.get("email")).trim();
    const message = String(data.get("message")).trim();
    if (!name || !message) return;
    const subject = `[GoBox] ${label("Góp ý", "Feedback")} — ${name}`;
    const score = rating ? `\n${label("Đánh giá GoBox", "GoBox rating")}: ${rating}/5` : "";
    const body = `${label("Họ tên", "Name")}: ${name}\nEmail: ${email}${score}\n\n${message}`;
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    setOpened(true);
  }
  return <section className="gobox-suggestions" aria-labelledby="suggestions-heading">
    <div className="gobox-suggestions-panel">
    <div className="gobox-suggestions-intro">
      <h2 id="suggestions-heading">{label("Góp ý", "Your feedback")}</h2>
      <p>{label("Bạn muốn GoBox tốt hơn ở điểm nào?", "What could GoBox do better?")}</p>
      <StarRating label={label} value={rating} onChange={n => { setRating(n); setOpened(false); }} />
    </div>
    <form onSubmit={submit} onChange={() => setOpened(false)}>
      <div className="gobox-suggestions-fields">
        <label>{label("Họ và tên", "Full name")}<input name="name" autoComplete="name" required maxLength={100} pattern=".*\S.*" /></label>
        <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
        <label className="gobox-suggestions-message">{label("Nội dung góp ý", "Your message")}<textarea name="message" required rows={4} maxLength={2000} onInput={event => event.currentTarget.setCustomValidity(event.currentTarget.value.trim() ? "" : label("Vui lòng nhập nội dung góp ý.", "Please enter your feedback."))} /></label>
      </div>
      <div className="gobox-suggestions-actions">
        <p>{label("Mở ứng dụng email để gửi tới", "Opens your mail app to write to")} <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
        <button type="submit">{label("Gửi qua email", "Send via email")} <span aria-hidden="true">↗</span></button>
      </div>
      {opened && <p role="status">{label("Nếu ứng dụng email chưa mở, bạn có thể gửi trực tiếp tới địa chỉ trên. Góp ý chỉ được gửi khi bạn nhấn Gửi trong email.", "If your mail app did not open, write to the address above. Your feedback is sent only after you press Send in your mail app.")}</p>}
    </form>
    </div>
  </section>;
}
