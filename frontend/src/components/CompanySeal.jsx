import { useId } from "react";

const RED = "#C8102E";

export default function CompanySeal({ en = false, size = 150 }) {
  const pathId = "seal-ring-" + useId().replace(/:/g, "");
  const label = en ? "GoBox Self Storage seal – Approved" : "Dấu GoBox Self Storage – Đã duyệt";
  return (
    <span className="rc-seal" style={{ width: size, height: size }}>
      <svg viewBox="0 0 200 200" width="100%" height="100%" role="img" aria-label={label} fill={RED} stroke="none">
        <defs>
          <path id={pathId} d="M 100 100 m -72 0 a 72 72 0 1 1 144 0 a 72 72 0 1 1 -144 0" />
        </defs>
        <circle cx="100" cy="100" r="94" fill="none" stroke={RED} strokeWidth="5" />
        <circle cx="100" cy="100" r="56" fill="none" stroke={RED} strokeWidth="1.5" />
        <text fontFamily="Arial, Helvetica, sans-serif" fontWeight="700" fontSize="15" letterSpacing="0.6">
          <textPath href={"#" + pathId} startOffset="0" textLength="446" lengthAdjust="spacing">
            GOBOX SELF STORAGE ★ GOBOX SELF STORAGE ★
          </textPath>
        </text>
        <polygon points="100,56 104.4,69.6 118.7,69.6 107.1,78 111.5,91.6 100,83.2 88.5,91.6 92.9,78 81.3,69.6 95.6,69.6" />
        <text x="100" y="112" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontWeight="700" fontSize="13">
          {en ? "LESSOR" : "BÊN CHO THUÊ"}
        </text>
        <text x="100" y="132" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontWeight="700" fontSize="11">
          {en ? "★ APPROVED ★" : "★ ĐÃ DUYỆT ★"}
        </text>
      </svg>
    </span>
  );
}
