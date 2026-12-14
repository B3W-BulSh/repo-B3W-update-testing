import { Link } from "react-router-dom";

function EmptyUnitModel({label}) {
  return <svg className="rental-model-scene" viewBox="0 0 600 450" aria-hidden="true">
    <g stroke="currentColor" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" strokeDasharray="10 9">
      <path fill="var(--ct-bg)" fillOpacity=".88" d="M65 103 230 46 536 60 536 303 396 401 65 368Z"/>
      <path fill="currentColor" fillOpacity=".10" d="M396 401V122L536 60V303Z"/>
      <path fill="var(--ct-panel)" fillOpacity=".8" d="M65 103 396 122 536 60 230 46Z"/>
      <path fill="var(--ct-soft)" fillOpacity=".55" d="M85 367V131L375 149V398"/>
      <g strokeWidth="1.7" strokeDasharray="5 7" opacity=".55">
        {Array.from({length:8},(_,i)=><path key={i} d={`M${98+i*38} ${105+i*2.2}l${163-i*3} ${-58-i*.5}`}/>)}
        {Array.from({length:7},(_,i)=><path key={i} d={`M${414+i*18} ${115-i*8}V${388-i*12.5}`}/>)}
        {Array.from({length:10},(_,i)=><path key={i} d={`M87 ${150+i*22}l286 ${18+i*1.1}`}/>)}
      </g>
      <g className="empty-unit-plus" strokeDasharray="none">
        <circle cx="230" cy="258" r="52" fill="var(--ct-panel)" strokeWidth="2"/>
        <path strokeWidth="6" d="M230 233v50m-25-25h50"/>
      </g>
    </g>
    <g className="empty-unit-bubble">
      <path d="M290 91H444a39 39 0 0 1 0 78H302Q282 191 246 197Q264 178 265 160A39 39 0 0 1 290 91Z"
        fill="var(--ct-panel)" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round"/>
      <text x="367" y="132" textAnchor="middle" dominantBaseline="middle" fill="currentColor"
        fontSize="26" fontWeight="700">{label}</text>
    </g>
  </svg>;
}

export default function EmptyRental({text}) {
  return (
    <Link to="/storage" className="rental-visual rental-empty" aria-label={text("Thuê kho ngay","Rent a unit")}>
      <div className="rental-visual-scene"><div className="rental-model-enter"><EmptyUnitModel label={text("Thuê kho ngay!", "Rent a unit!")} /></div></div>
      <div className="rental-selector">
        <span className="rental-position">00 <span>/ 00</span></span>
      </div>
    </Link>
  );
}
