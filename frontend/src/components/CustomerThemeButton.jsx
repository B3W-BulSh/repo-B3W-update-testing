import { useContext } from "react";
import { Moon, Sun } from "lucide-react";
import { CustomerThemeContext } from "../context/CustomerThemeContext";
import { useLanguage } from "../context/LanguageContext";

export default function CustomerThemeButton() {
  const theme = useContext(CustomerThemeContext);
  const { lang } = useLanguage();
  if (!theme) return null;
  const { light, toggleTheme } = theme;
  const label = light
    ? (lang === "vi" ? "Chuyển sang chế độ tối" : "Switch to dark mode")
    : (lang === "vi" ? "Chuyển sang chế độ sáng" : "Switch to light mode");
  const Icon = light ? Moon : Sun;

  return (
    <button type="button" className="dashboard-theme" data-theme={light ? "light" : "dark"}
      aria-label={label} title={label} onClick={toggleTheme}>
      <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}
