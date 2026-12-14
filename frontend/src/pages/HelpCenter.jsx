import { useCustomerText } from "../hooks/useCustomerText";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useLanguage } from "../context/LanguageContext";
import { siteUrl } from "../config/portals";
import BrandLogo from "../components/BrandLogo";
import Footer from "../components/Footer";
import { HELP_TOPICS, POPULAR, SUPPORT_CONTACT, findFaq, searchHelp } from "../data/helpTopics";

import CustomerThemeButton from "../components/CustomerThemeButton";
import FlagLanguageSwitcher from "../components/FlagLanguageSwitcher";
import "../styles/help-center.css";

const REQUEST_PATH = "/customer/support"; // existing ticket page (create + track requests)

const focusRing = "focus-visible:outline-none focus-visible:shadow-[0_0_0_0.2rem_rgba(122,134,154,0.5)]";

// Scroll to an element below the top bar, through Lenis when it runs (see components/SmoothScroll.jsx).
function scrollToId(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const offset = 88;
  const lenis = window.__goboxLenis;
  if (lenis) lenis.scrollTo(el, { offset: -offset });
  else window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - offset, behavior: "smooth" });
}

function HelpTopBar({ user, onRequest }) {
  const { tx } = useCustomerText();
  const location = useLocation();
  return (
    <header className="help-bar sticky top-0 z-50 border-b border-ds-hairline bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-[72px] max-w-[1280px] items-center justify-between gap-3 px-4 lg:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <a href={siteUrl()} className={`shrink-0 rounded-[6px] ${focusRing}`} aria-label={tx("GoBox – Trang chủ")}><BrandLogo /></a>
          <span className="hidden h-6 w-px bg-ds-hairline sm:block" aria-hidden="true" />
          <Link to="/help" className={`hidden truncate rounded-[4px] text-[15px] font-semibold text-ds-ink hover:text-ds-primary sm:block ${focusRing}`}>
            {tx("Trung tâm hỗ trợ")}
          </Link>
        </div>
        <nav aria-label={tx("Tài khoản hỗ trợ")} className="flex shrink-0 items-center gap-1 text-[14px] text-ds-ink">

          <CustomerThemeButton />
          <FlagLanguageSwitcher />
          <button type="button" onClick={onRequest} className={`help-action ${focusRing}`}>
            {tx("Gửi yêu cầu")}
          </button>
          <span className="text-ds-line" aria-hidden="true">|</span>
          {user ? (
            <Link to="/customer/my-units" aria-label={user.fullName || user.email}
              className={`flex max-w-[160px] items-center gap-1.5 rounded-[6px] px-2.5 py-2 font-semibold hover:bg-ds-sunken hover:text-ds-primary ${focusRing}`}>
              <span className="material-symbols-outlined text-[24px] sm:hidden" aria-hidden="true">account_circle</span>
              <span className="hidden truncate sm:inline">{user.fullName || user.email}</span>
            </Link>
          ) : (
            <Link to="/login" state={{ from: location }} className={`rounded-[6px] px-2.5 py-2 font-semibold hover:bg-ds-sunken hover:text-ds-primary ${focusRing}`}>
              {tx("Đăng nhập")}
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

function SearchHero({ compact = false }) {
  const { tx } = useCustomerText();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const results = useMemo(() => searchHelp(query, tx), [query, tx]);
  const [open, setOpen] = useState(false);
  const showResults = open && query.trim().length > 1;
  const Heading = compact ? "p" : "h1";
  return (
    <section className={compact ? "help-hero is-compact" : "help-hero"}>
      <div className="mx-auto max-w-[1280px] px-5 lg:px-6">
        <Heading>{tx("GoBox có thể giúp gì cho bạn?")}</Heading>
        <form role="search" className="relative mt-6 max-w-[600px]"
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
          onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
          onSubmit={(e) => {
            e.preventDefault();
            const first = results[0];
            if (showResults && first) {
              setOpen(false);
              navigate(`/help/${first.topic.id}#${first.faq.id}`);
            }
          }}>
          <label htmlFor="help-search" className="sr-only">{tx("Tìm câu trả lời")}</label>
          <span className="material-symbols-outlined pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[22px] text-ds-muted" aria-hidden="true">search</span>
          <input id="help-search" type="search" value={query} onFocus={() => setOpen(true)} onChange={(e) => { setQuery(e.target.value); setOpen(true); }} autoComplete="off"
            placeholder={tx("Tìm về mã PIN, hoàn cọc, gia hạn…")}
            aria-controls={showResults ? "help-search-results" : undefined}
            className="h-[52px] w-full rounded-[6px] border border-transparent bg-white pl-12 pr-4 text-[16px] text-ds-ink outline-none placeholder:text-ds-muted" />
          {showResults && (
            <div id="help-search-results" role="region" aria-live="polite" aria-label={tx("Kết quả tìm kiếm")}
              className="absolute left-0 right-0 top-full z-20 mt-2 max-h-[360px] overflow-y-auto rounded-[6px] border border-ds-hairline bg-white text-left text-ds-ink shadow-[0_8px_16px_rgba(9,30,66,0.15)]"
              data-lenis-prevent>
              {results.length ? results.map(({ topic, faq }) => (
                <Link onClick={() => setOpen(false)} key={`${topic.id}-${faq.id}`} to={`/help/${topic.id}#${faq.id}`} className={`block border-b border-ds-hairline px-4 py-3 last:border-0 hover:bg-ds-sunken ${focusRing}`}>
                  <span className="block text-[15px] font-semibold">{tx(faq.q)}</span>
                  <span className="mt-0.5 block text-[13px] text-ds-muted">{tx(topic.title)}</span>
                </Link>
              )) : (
                <p className="px-4 py-4 text-[14px] text-ds-muted">
                  {tx("Chưa tìm thấy câu trả lời phù hợp. Hãy thử từ khóa khác hoặc gửi yêu cầu cho GoBox.")}
                </p>
              )}
            </div>
          )}
        </form>
        <div className="help-contacts mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[15px]">
          <a href={`tel:${SUPPORT_CONTACT.phone}`} className={`inline-flex items-center gap-2 rounded-[6px] py-1 font-semibold hover:underline ${focusRing}`}>
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">call</span>
            {SUPPORT_CONTACT.phoneDisplay}
          </a>
          <a href={SUPPORT_CONTACT.zalo} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-2 rounded-[6px] px-2 py-1 font-semibold hover:underline ${focusRing}`}>
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">chat</span>
            Chat Zalo
          </a>
          <a className="inline-flex items-center gap-2 font-semibold hover:underline" href={`mailto:${SUPPORT_CONTACT.email}`}>
            <span className="material-symbols-outlined" aria-hidden="true">mail</span>{SUPPORT_CONTACT.email}
          </a>
          <span className="inline-flex items-center gap-2">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">schedule</span>
            {tx(SUPPORT_CONTACT.hours)}
          </span>
        </div>
      </div>
    </section>
  );
}

function TopicTiles() {
  const { tx } = useCustomerText();
  return (
    <section aria-labelledby="help-topics-title">
      <h2 id="help-topics-title">{tx("Chủ đề hỗ trợ")}</h2>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {HELP_TOPICS.map((t) => (
          <li key={t.id}>
            <Link to={`/help/${t.id}`} className="help-tile">
              <span className="material-symbols-outlined" aria-hidden="true">{t.icon}</span>
              <span className="help-label">{tx(t.title)}</span>
              <span className="help-summary">{tx(t.summary)}</span>
              <span className="material-symbols-outlined" aria-hidden="true">arrow_outward</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RequestBand({ onRequest }) {
  const { tx } = useCustomerText();
  return (
    <section className="flex flex-col items-start justify-between gap-4 rounded-[6px] border border-ds-hairline bg-white p-6 sm:flex-row sm:items-center">
      <div>
        <h2 className="text-[21px] font-medium text-ds-ink">{tx("Không tìm thấy câu trả lời?")}</h2>
        <p className="mt-1 text-[15px] text-ds-muted">
          {tx("Gửi yêu cầu cho đội ngũ GoBox — bạn có thể theo dõi tiến độ xử lý ngay trong tài khoản.")}
        </p>
      </div>
      <button type="button" onClick={onRequest}
        className={`inline-flex h-[52px] shrink-0 items-center gap-2 rounded-[6px] border border-ds-primary bg-ds-primary px-6 text-[16px] font-medium text-white transition hover:border-ds-primary-hover hover:bg-ds-primary-hover active:bg-ds-primary-active ${focusRing}`}>
        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">edit_note</span>
        {tx("Gửi yêu cầu")}
      </button>
    </section>
  );
}

function HelpHome({ onRequest }) {
  const { tx } = useCustomerText();
  return (
    <>
      <SearchHero />
      <div className="help-home mx-auto max-w-[1280px] px-5 lg:px-6">
        <TopicTiles />
        <section aria-labelledby="help-popular-title">
          <h2 id="help-popular-title" className="font-display text-[28px] font-medium text-ds-ink">{tx("Câu hỏi thường gặp")}</h2>
          <ul className="mt-4 grid gap-x-8 sm:grid-cols-2">
            {POPULAR.map(([topicId, faqId]) => {
              const { faq } = findFaq(topicId, faqId);
              return faq ? (
                <li key={faqId} className="border-b border-ds-hairline">
                  <Link to={`/help/${topicId}#${faqId}`} className={`flex items-start gap-2 rounded-[4px] py-3 text-[15px] text-ds-ink hover:text-ds-primary ${focusRing}`}>
                    <span className="material-symbols-outlined mt-0.5 text-[18px] text-ds-primary" aria-hidden="true">help</span>
                    {tx(faq.q)}
                  </Link>
                </li>
              ) : null;
            })}
          </ul>
        </section>
        <RequestBand onRequest={onRequest} />
      </div>
    </>
  );
}

function HelpTopic({ topic, onRequest }) {
  const { tx } = useCustomerText();
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const id = location.hash.slice(1);
    const t = setTimeout(() => (id ? scrollToId(id) : window.scrollTo(0, 0)), 80);
    return () => clearTimeout(t);
  }, [location.hash, topic.id]);

  return (
    <>
      <SearchHero compact key={location.key} />
      <div className="help-topic mx-auto max-w-[1280px] px-5 py-8 lg:px-6">
        <nav aria-label={tx("Đường dẫn")} className="text-[14px] text-ds-muted">
          <ol className="flex flex-wrap items-center gap-1">
            <li><Link to="/help" className={`rounded-[4px] hover:text-ds-primary hover:underline ${focusRing}`}>{tx("Trung tâm hỗ trợ")}</Link></li>
            <li aria-hidden="true" className="material-symbols-outlined text-[16px]">chevron_right</li>
            <li aria-current="page" className="font-semibold text-ds-ink">{tx(topic.title)}</li>
          </ol>
        </nav>

        <div className="mt-4 grid grid-cols-1 gap-6 xl:grid-cols-[220px_minmax(0,1fr)_244px] lg:grid-cols-[200px_minmax(0,1fr)_210px]">
          {/* Topic list: sidebar on desktop, scrollable chips on small screens */}
          <aside aria-label={tx("Chủ đề hỗ trợ")} className="min-w-0 lg:sticky lg:top-24 lg:self-start">
            <h2 className="mb-2 hidden text-[13px] font-semibold uppercase text-ds-muted lg:block">{tx("Hỗ trợ nhanh")}</h2>
            <ul className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:[&_a]:whitespace-normal">
              {HELP_TOPICS.map((t) => {
                const active = t.id === topic.id;
                return (
                  <li key={t.id} className="shrink-0">
                    <Link to={`/help/${t.id}`} aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-2 whitespace-nowrap rounded-[6px] border px-3 py-2 text-[14px] transition lg:border-transparent ${focusRing} ${active
                        ? "border-ds-primary bg-ds-primary-soft font-semibold text-ds-primary-active"
                        : "border-ds-hairline text-ds-ink hover:bg-ds-sunken hover:text-ds-primary"}`}>
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">{t.icon}</span>
                      {tx(t.title)}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </aside>

          <article className="min-w-0 rounded-[6px] border border-ds-hairline bg-white p-6 sm:p-8">
            <header className="border-b border-ds-hairline pb-4">
              <h1 className="font-display text-[34px] font-medium leading-[1.12] text-ds-ink">{tx(topic.title)}</h1>
              <p className="mt-1 text-[15px] text-ds-muted">{tx(topic.summary)}</p>
            </header>
            <div className="divide-y divide-ds-hairline">
              {topic.faqs.map((f) => (
                <section key={f.id} id={f.id} aria-labelledby={`${f.id}-title`} className="scroll-mt-24 py-6">
                  <h2 id={`${f.id}-title`} className="text-[21px] font-medium leading-snug text-ds-ink">{tx(f.q)}</h2>
                  <div className="mt-3 space-y-3 text-[16px] leading-relaxed text-ds-muted">
                    {f.a.map((p, i) => <p key={i}>{tx(p)}</p>)}
                  </div>
                </section>
              ))}
            </div>
          </article>

          <aside aria-label={tx("Câu hỏi trong mục này")} className="min-w-0 space-y-4 lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-[6px] border border-ds-hairline bg-white p-4">
              <h2 className="text-[13px] font-semibold uppercase text-ds-muted">{tx("Trong mục này")}</h2>
              <ul className="mt-2">
                {topic.faqs.map((f) => (
                  <li key={f.id}>
                    <a href={`#${f.id}`} onClick={(e) => { e.preventDefault(); if (location.hash === `#${f.id}`) scrollToId(f.id); else navigate(`#${f.id}`, { replace: true }); }}
                      className={`block rounded-[4px] py-2 text-[14px] leading-snug text-ds-ink hover:text-ds-primary ${focusRing}`}>
                      {tx(f.q)}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-[6px] bg-ds-navy p-5 text-white">
              <h2 className="text-[16px] font-semibold">{tx("Vẫn cần hỗ trợ?")}</h2>
              <p className="mt-1 text-[14px] text-white/90">{tx("Gửi yêu cầu hoặc gọi")} <a className="underline" href={`tel:${SUPPORT_CONTACT.phone}`}>{SUPPORT_CONTACT.phoneDisplay}</a> ({tx(SUPPORT_CONTACT.hours)}).</p>
              <button type="button" onClick={onRequest}
                className={`mt-4 inline-flex h-11 w-full items-center justify-center rounded-[6px] bg-ds-primary text-[15px] font-semibold text-white transition hover:bg-ds-primary-hover active:bg-ds-primary-active ${focusRing}`}>
                {tx("Gửi yêu cầu")}
              </button>
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}

export default function HelpCenter() {
  const { tx } = useCustomerText();
  const { topicId } = useParams();
  const { user } = useAuth();
  const { lang } = useLanguage();
  const navigate = useNavigate();
  const topic = topicId ? HELP_TOPICS.find((t) => t.id === topicId) : null;

  useEffect(() => {
    document.title = topic ? `${tx(topic.title)} · ${tx("Trung tâm hỗ trợ")} GoBox` : `${tx("Trung tâm hỗ trợ")} · GoBox`;
    return () => { document.title = "GoBox - Self Storage"; };
  }, [topic, tx]);

  // tx("Gửi yêu cầu") opens the existing ticket page; guests sign in first and come back to it.
  const onRequest = () => {
    if (user) navigate(REQUEST_PATH);
    else navigate("/login", { state: { from: { pathname: REQUEST_PATH } } });
  };

  if (topicId && !topic) {
    return (
      <div className="help-center min-h-screen bg-ds-sunken">
        <HelpTopBar user={user} onRequest={onRequest} />
        <div className="mx-auto max-w-[640px] px-4 py-16 text-center text-ds-ink">
          <h1 className="text-[24px] font-semibold">{tx("Không tìm thấy chủ đề này")}</h1>
          <Link to="/help" className="mt-4 inline-block font-semibold text-ds-primary-active hover:underline">{tx("Về Trung tâm hỗ trợ")}</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="help-center flex min-h-screen flex-col bg-ds-sunken" lang={lang}>
      <HelpTopBar user={user} onRequest={onRequest} />
      <main className="flex-1">
        {topic ? <HelpTopic topic={topic} onRequest={onRequest} /> : <HelpHome onRequest={onRequest} />}
      </main>
      <Footer expanded />
    </div>
  );
}
