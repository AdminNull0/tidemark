export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="brand-lockup">
      <svg
        viewBox="0 0 40 40"
        className="brand-glyph"
        role="img"
        aria-label="TideMark mark"
      >
        <title>TideMark</title>
        <rect className="brand-glyph-bg" x="1" y="1" width="38" height="38" rx="4" />
        <circle
          className="brand-glyph-ring"
          cx="20"
          cy="20"
          r="13"
          fill="none"
          strokeWidth="2.2"
          strokeDasharray="62 20"
          strokeDashoffset="-9"
        />
        <rect className="brand-glyph-bar" x="9.5" y="18.5" width="21" height="3" rx="1" />
        <rect className="brand-glyph-bar" x="18" y="10.5" width="4" height="19" rx="1" />
        <circle className="brand-glyph-node" cx="9.5" cy="20" r="2.2" />
        <circle className="brand-glyph-node" cx="30.5" cy="20" r="2.2" />
      </svg>
      {!compact && (
        <div className="brand-wordmark-group">
          <span className="brand-wordmark">TIDEMARK</span>
          <span className="brand-subtag">P30 · GUARDED RWA REPO</span>
        </div>
      )}
    </div>
  );
}
