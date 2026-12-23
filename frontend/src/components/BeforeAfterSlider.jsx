import { useState } from 'react';
import { Columns2, MoveHorizontal, ShieldCheck } from 'lucide-react';
import { formatDateTime } from '../utils/format';

export function BeforeAfterSlider({ proof }) {
  const [position, setPosition] = useState(50);
  const [viewMode, setViewMode] = useState('slider'); // 'slider' | 'split'

  if (!proof || !proof.before_image_url || !proof.after_image_url) {
    return null;
  }

  return (
    <div className="card card-pad">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="flex items-center gap-2" style={{ margin: 0, fontSize: '1.05rem' }}>
            <ShieldCheck size={19} color="#059669" />
            Verified Resolution Proof
          </h3>
          <p className="text-xs text-muted" style={{ margin: '2px 0 0' }}>
            Before &amp; after photographs uploaded by {proof.resolved_by_department}
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            className={`btn btn-sm ${viewMode === 'slider' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setViewMode('slider')}
          >
            <MoveHorizontal size={14} /> Slider
          </button>
          <button
            type="button"
            className={`btn btn-sm ${viewMode === 'split' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setViewMode('split')}
          >
            <Columns2 size={14} /> Side by Side
          </button>
        </div>
      </div>

      {viewMode === 'slider' ? (
        <div className="ba-slider">
          <img src={proof.after_image_url} alt="After resolution" className="ba-img" />
          <div className="ba-before-wrap" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}>
            <img src={proof.before_image_url} alt="Before resolution" className="ba-img" />
          </div>
          <span className="ba-label left">Before</span>
          <span className="ba-label right">After</span>
          <div className="ba-divider" style={{ left: `${position}%` }}>
            <div className="ba-handle">
              <MoveHorizontal size={18} />
            </div>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            value={position}
            onChange={(e) => setPosition(Number(e.target.value))}
            aria-label="Slide to compare before and after resolution images"
            className="ba-range"
          />
        </div>
      ) : (
        <div className="ba-side-by-side">
          <div className="ba-sbs-frame">
            <img src={proof.before_image_url} alt="Before resolution" />
            <span className="ba-label left">Before</span>
          </div>
          <div className="ba-sbs-frame">
            <img src={proof.after_image_url} alt="After resolution" />
            <span className="ba-label right">After</span>
          </div>
        </div>
      )}

      <div className="mt-3" style={{ padding: '12px 14px', background: '#ecfdf5', borderRadius: 8, border: '1px solid #a7f3d0' }}>
        <div className="text-sm font-semibold" style={{ color: '#065f46' }}>
          Department Closure Note
        </div>
        <p className="text-sm" style={{ margin: '4px 0 6px', color: '#064e3b' }}>
          {proof.note}
        </p>
        <div className="text-xs" style={{ color: '#047857' }}>
          Verified resolved on {formatDateTime(proof.resolved_at)}
        </div>
      </div>
    </div>
  );
}
