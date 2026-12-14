import BackToTop from "../components/BackToTop";
import HomeSuggestions from "../components/HomeSuggestions";
import { Navigate, useLocation } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext";
import Header from "../components/Header";
import Footer from "../components/Footer";
import { HomeHero, HomeAbout } from "../components/HomeSections";
import HomeStorageIdeas from "../components/HomeStorageIdeas";
import HomeFeedback from "../components/HomeFeedback";
import HomeAudience from "../components/HomeAudience";

import "../styles/home-layout.css";

export default function CustomerHome() {
  const { lang } = useLanguage();
  const location = useLocation();
  const label = (vi, en) => lang === "vi" ? vi : en;
  if (location.hash === "#locations") return <Navigate to={`/locations${location.search}`} replace />;
  return (
    <div className="public-font-trial g5-home flex min-h-screen flex-col text-ds-ink dark:text-zinc-100">
      <Header />
      <HomeHero label={label} />
      <main className="gobox-home-content w-full flex-1">
        <section id="sizes" aria-label={label("Dịch vụ lưu trữ", "Storage services")} >
          <HomeStorageIdeas label={label} />
        </section>
        <HomeAbout label={label} />
        <HomeAudience label={label} />
        <HomeFeedback label={label} />
        <HomeSuggestions label={label} />
      </main>
      <Footer />
      <BackToTop label={label} />
    </div>
  );
}
