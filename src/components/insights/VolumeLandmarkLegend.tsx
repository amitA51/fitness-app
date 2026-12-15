import './insights.css';

export function VolumeLandmarkLegend() {
  return (
    <ul className="mvl-legend" aria-label="מקרא אזורי נפח MEV MAV MRV">
      <li className="mvl-legend__item">
        <span aria-hidden="true" className="mvl-legend__swatch-mev" />
        <strong dir="ltr" className="mvl-legend__code mvl-legend__code--mev">
          MEV
        </strong>
        <span>סף צמיחה</span>
      </li>

      <li className="mvl-legend__item">
        <span aria-hidden="true" className="mvl-legend__swatch-mav" />
        <strong dir="ltr" className="mvl-legend__code mvl-legend__code--mav">
          MAV
        </strong>
        <span>טווח מיטבי</span>
      </li>

      <li className="mvl-legend__item">
        <span aria-hidden="true" className="mvl-legend__swatch-mrv" />
        <strong dir="ltr" className="mvl-legend__code mvl-legend__code--mrv">
          MRV
        </strong>
        <span>תקרת התאוששות</span>
      </li>
    </ul>
  );
}
