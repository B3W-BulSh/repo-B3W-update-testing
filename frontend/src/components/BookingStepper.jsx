import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";

const BOOKING_STEPS = [
  {
    id: "details",
    vi: "Thông tin",
    en: "Details",
    fullVi: "Thông tin đặt kho",
    fullEn: "Booking details",
  },
  {
    id: "payment",
    vi: "Kiểm tra & thanh toán",
    en: "Review & payment",
    fullVi: "Kiểm tra & thanh toán",
    fullEn: "Review & payment",
  },
  {
    id: "complete",
    vi: "Hoàn tất",
    en: "Complete",
    fullVi: "Hoàn tất",
    fullEn: "Complete",
  },
];

// Unified dynamic circular 3-step indicator shared across Booking (details, quote) and QR Payment (pending -> paid).
// Sticks right below the measured shared Header height and keeps scroll-padding-top synced so focused fields are never obscured.
export default function BookingStepper({
  currentStep = 1,
  completed = false,
  lang = "vi",
  onStepSelect,
  canNavigateStep,
  backAction,
  nextAction,
}) {
  const isEn = lang === "en";
  const clamped = Math.max(1, Math.min(3, currentStep));
  const barRef = useRef(null);
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    const bar = barRef.current;
    if (!bar) return undefined;

    const syncMetrics = () => {
      const headerEl = document.querySelector("header.g5-header");
      const headerH = headerEl ? Math.round(headerEl.getBoundingClientRect().height) : 76;
      const barH = Math.round(bar.getBoundingClientRect().height);
      const totalTop = headerH + barH + 14;
      root.style.setProperty("--gobox-header-height", `${headerH}px`);
      root.style.setProperty("--gobox-stepper-height", `${barH}px`);
      root.style.setProperty("--gobox-booking-sticky-offset", `${totalTop}px`);
      root.style.scrollPaddingTop = `${totalTop}px`;
      setStuck(window.scrollY > 8);
    };

    syncMetrics();
    const ro = new ResizeObserver(syncMetrics);
    ro.observe(bar);
    const headerEl = document.querySelector("header.g5-header");
    if (headerEl) ro.observe(headerEl);
    window.addEventListener("scroll", syncMetrics, { passive: true });
    window.addEventListener("resize", syncMetrics, { passive: true });

    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", syncMetrics);
      window.removeEventListener("resize", syncMetrics);
      root.style.removeProperty("--gobox-stepper-height");
      root.style.removeProperty("--gobox-booking-sticky-offset");
      root.style.scrollPaddingTop = "";
    };
  }, []);

  return (
    <div
      ref={barRef}
      className={`booking-stepper-sticky${stuck ? " is-stuck" : ""}`}
    >
      <div className={backAction || nextAction ? "booking-step-actions" : undefined}>
      {backAction}
      <nav
        className="booking-stepper"
        aria-label={isEn ? "Booking progress" : "Tiến trình đặt kho"}
      >
        <ol className="booking-stepper-track">
          {BOOKING_STEPS.map((item, idx) => {
            const stepNumber = idx + 1;
            const isDone = stepNumber < clamped;
            const isCurrent = stepNumber === clamped;
            const isUpcoming = stepNumber > clamped;
            const labelText = isEn ? item.en : item.vi;
            const fullLabel = isEn ? item.fullEn : item.fullVi;

            const canGoBack =
              isDone &&
              typeof onStepSelect === "function" &&
              (typeof canNavigateStep === "function" ? canNavigateStep(stepNumber) : true);

            const statusText = isDone || completed
              ? isEn
                ? "completed"
                : "đã hoàn thành"
              : isCurrent
                ? isEn
                  ? "current step"
                  : "bước hiện tại"
                : isEn
                  ? "upcoming"
                  : "chưa thực hiện";

            const backHint = isEn
              ? `Go back to step ${stepNumber}: ${fullLabel}`
              : `Quay lại bước ${stepNumber}: ${fullLabel}`;

            const nodeInner = (
              <span className="booking-step-glyph" aria-hidden="true">
                <span className="booking-step-num">{completed && isCurrent ? <Check size={15} strokeWidth={2.6} /> : stepNumber}</span>
                <span className="booking-step-check">
                  <Check size={15} strokeWidth={2.6} />
                </span>
              </span>
            );

            return (
              <li
                key={item.id}
                className={`booking-step-item${isDone ? " is-done" : ""}${isCurrent ? " is-current" : ""}${isUpcoming ? " is-upcoming" : ""}`}
                aria-current={isCurrent ? "step" : undefined}
              >
                {idx < BOOKING_STEPS.length - 1 && (
                  <span
                    className={`booking-step-connector${isDone ? " is-filled" : ""}`}
                    aria-hidden="true"
                  >
                    <span className="booking-step-connector-fill" />
                  </span>
                )}

                {canGoBack ? (
                  <button
                    type="button"
                    className="booking-step-node is-interactive"
                    onClick={() => onStepSelect(stepNumber)}
                    title={backHint}
                    aria-label={backHint}
                  >
                    {nodeInner}
                  </button>
                ) : (
                  <span className="booking-step-node">
                    {nodeInner}
                  </span>
                )}

                <span className="booking-step-label-slot">
                  <span className="booking-step-label" aria-hidden={isDone ? "true" : undefined}>
                    {labelText}
                  </span>
                  <span className="sr-only">
                    {isEn
                      ? `Step ${stepNumber}: ${fullLabel}, ${statusText}`
                      : `Bước ${stepNumber}: ${fullLabel}, ${statusText}`}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      </nav>
      {nextAction}
      </div>
    </div>
  );
}
