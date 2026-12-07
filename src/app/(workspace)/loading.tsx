export default function WorkspaceLoading() {
  return (
    <div className="workspace-loading" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading workspace page</span>
      <div className="skeleton-heading">
        <span className="skeleton-line skeleton-eyebrow" />
        <span className="skeleton-line skeleton-title" />
        <span className="skeleton-line skeleton-description" />
      </div>
      <div className="skeleton-content-grid">
        <section className="skeleton-panel">
          <span className="skeleton-line skeleton-panel-title" />
          <span className="skeleton-block skeleton-upload" />
          <span className="skeleton-line skeleton-button" />
        </section>
        <section className="skeleton-panel">
          <span className="skeleton-line skeleton-panel-title" />
          <span className="skeleton-line skeleton-row" />
          <span className="skeleton-line skeleton-row" />
          <span className="skeleton-line skeleton-row" />
          <span className="skeleton-line skeleton-row short" />
        </section>
        <section className="skeleton-panel skeleton-wide-panel">
          <span className="skeleton-line skeleton-panel-title" />
          <span className="skeleton-line skeleton-row" />
          <span className="skeleton-line skeleton-row" />
        </section>
      </div>
    </div>
  );
}
