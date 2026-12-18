import CompanySeal from "./CompanySeal";

export default function RentalContractDocument({ model, en }) {
  const { lessor, lessee, signatures } = model;
  const party = ({ heading, rows }) => <section className="rc-party">
    <p className="rc-bold">{heading}</p>
    {rows.map(([label, value]) => <p key={label}>- {label}: {value || "—"}</p>)}
  </section>;
  return <article className="rental-contract" data-testid="rental-contract">
    <header className="rc-national">
      <p className="rc-bold">{model.nationalHeader[0]}</p>
      <p className="rc-bold">{model.nationalHeader[1]}</p>
      <hr />
    </header>
    <p className="rc-place">{model.place}</p>
    <h1 className="rc-title">{model.title}</h1>
    <p className="rc-number">{model.number}</p>
    <div className="rc-bases">{model.bases.map(line => <p key={line}>{line}</p>)}</div>
    <p>{model.intro}</p>
    {party(lessor)}
    {party(lessee)}
    <p>{model.agreementLine}</p>
    {model.articles.map(article => <section className="rc-article" key={article.title}>
      <h2 className="rc-article-title">{article.title}</h2>
      {article.paragraphs.map(line => <p key={line}>{line}</p>)}
    </section>)}
    <div className="rc-signatures">
      <div className="rc-sign rc-sign-lessee">
        <p className="rc-bold">{signatures.lessee.heading}</p>
        <p className="rc-note">{signatures.lessee.note}</p>
        <div className="rc-stamp-box" aria-hidden="true" />
        <p className="rc-sign-name rc-bold">{signatures.lessee.name}</p>
      </div>
      <div className="rc-sign rc-sign-lessor">
        <p className="rc-bold">{signatures.lessor.heading}</p>
        <p className="rc-note">{signatures.lessor.note}</p>
        {signatures.lessor.approved
          ? <div className="rc-stamp-box">
            <span className="rc-signature" aria-hidden="true">Thạch</span>
            <span className="rc-seal-wrap" data-testid="contract-seal"><CompanySeal en={en} /></span>
          </div>
          : <div className="rc-pending">{signatures.lessor.pendingText}</div>}
        {signatures.lessor.approved && <>
          <p className="rc-sign-name rc-bold">{signatures.lessor.name}</p>
          <p className="rc-note">{signatures.lessor.role}</p>
        </>}
      </div>
    </div>
  </article>;
}
