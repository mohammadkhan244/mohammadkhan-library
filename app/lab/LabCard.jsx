export default function LabCard({ imgSrc, imgAlt, stage, title, line, href, pillText }) {
  const isExt = href.startsWith('http');
  return (
    <article className="lb-card">
      {imgSrc && (
        <div className="lb-card-art">
          <img src={imgSrc} alt={imgAlt} width={400} height={400} className="lb-card-img" />
        </div>
      )}
      <div className="lb-card-body">
        <span className={`lb-card-stage lb-card-stage--${stage === 'LIVE' ? 'live' : 'cooking'}`}>
          {stage}
        </span>
        <h2 className="lb-card-title">{title}</h2>
        {line && <p className="lb-card-line">{line}</p>}
        <a
          href={href}
          className="lb-card-pill"
          target={isExt ? '_blank' : undefined}
          rel={isExt ? 'noopener noreferrer' : undefined}
        >
          {pillText}
          {isExt && <span className="sr-only"> (opens in a new tab)</span>}
        </a>
      </div>
    </article>
  );
}
