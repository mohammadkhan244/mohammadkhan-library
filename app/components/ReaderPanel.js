export default function ReaderPanel() {
  return (
    <>
      <div
        id="reader-panel"
        className="reader-panel"
        hidden
        aria-modal="true"
        role="dialog"
        aria-labelledby="reader-title"
      >
        <div className="reader-backdrop" id="reader-backdrop" />
        <div className="reader-sheet">
          <button className="reader-close" id="reader-close" aria-label="Close reader">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"/>
            </svg>
          </button>
          <div className="reader-img-wrap" id="reader-img-wrap" hidden />
          <h2 className="reader-title" id="reader-title" />
          <p className="reader-meta" id="reader-meta" />
          <div className="reader-body" id="reader-body" />
          <div className="reader-nq" id="reader-nq" hidden />
          <div className="reader-actions" id="reader-actions" />
          <div className="reader-kg" id="reader-kg" hidden />
        </div>
      </div>
      <div className="toast" id="reader-toast" role="status" />
    </>
  );
}
