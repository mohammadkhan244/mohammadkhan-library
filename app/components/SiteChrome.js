export default function SiteChrome({ page }) {
  const cur = p => page === p ? { 'aria-current': 'page' } : {};
  return (
    <>
      <div className="train-chrome">
        <a className="train-home" href="/">
          <span className="train-name">Mohammad Khan</span>
        </a>
        <nav className="train-nav">
          <a href="/"        {...cur('home')}>Home</a>
          <a href="/train"   {...cur('train')}>Train</a>
          <a href="/library" {...cur('library')}>Library</a>
          <a href="/lab"     {...cur('lab')}>Lab</a>
          <a href="/nook"    {...cur('nook')}>Nook</a>
        </nav>
        <button id="theme-toggle" aria-label="Switch theme" className="train-theme-btn">
          <svg id="icon-sun" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
          <svg id="icon-moon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
        </button>
      </div>
      <nav className="train-tabs" aria-label="Pages">
        <a href="/"        {...cur('home')}>Home</a>
        <a href="/train"   {...cur('train')}>Train</a>
        <a href="/library" {...cur('library')}>Library</a>
        <a href="/lab"     {...cur('lab')}>Lab</a>
        <a href="/nook"    {...cur('nook')}>Nook</a>
      </nav>
    </>
  );
}
