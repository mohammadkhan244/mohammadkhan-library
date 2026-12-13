import quote from '../data/quote.json';

export default function SiteQuote({ variant }) {
  if (variant === 'hero') {
    return (
      <figure className="sq-hero">
        <blockquote>
          <p className="sq-hero-text">&ldquo;{quote.text}&rdquo;</p>
        </blockquote>
        <figcaption className="sq-hero-attr">{quote.author}</figcaption>
      </figure>
    );
  }
  return (
    <div className="sq-footer-wrap">
      <figure className="sq-footer">
        <blockquote>
          <p className="sq-footer-text">&ldquo;{quote.text}&rdquo;</p>
        </blockquote>
        <figcaption className="sq-footer-attr">{quote.author}</figcaption>
      </figure>
    </div>
  );
}
