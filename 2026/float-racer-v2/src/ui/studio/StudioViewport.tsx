import { useEffect, useRef } from 'react';

interface StudioViewportProps {
  autoRotate: boolean;
  canSave: boolean;
  onToggleRotate: () => void;
  onBack: () => void;
  onSave: () => void;
  onSortie: () => void;
  onOrbitDrag: (dx: number, dy: number) => void;
  onOrbitZoom: (deltaY: number) => void;
  onSurfaceClick: (clientX: number, clientY: number) => void;
}

export function StudioViewport({
  autoRotate,
  canSave,
  onToggleRotate,
  onBack,
  onSave,
  onSortie,
  onOrbitDrag,
  onOrbitZoom,
  onSurfaceClick,
}: StudioViewportProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const pointerStateRef = useRef({
    down: false,
    moved: false,
    downX: 0,
    downY: 0,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent): void => {
      e.preventDefault();
      onOrbitZoom(e.deltaY);
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, [onOrbitZoom]);

  return (
    <div
      id="studio-viewport"
      ref={viewportRef}
      className="studio-viewport"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        pointerStateRef.current = {
          down: true,
          moved: false,
          downX: e.clientX,
          downY: e.clientY,
          lastX: e.clientX,
          lastY: e.clientY,
        };
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }}
      onPointerMove={(e) => {
        const ps = pointerStateRef.current;
        if (!ps.down) return;
        const dx = e.clientX - ps.lastX;
        const dy = e.clientY - ps.lastY;
        ps.lastX = e.clientX;
        ps.lastY = e.clientY;
        if (Math.hypot(e.clientX - ps.downX, e.clientY - ps.downY) > 5) {
          ps.moved = true;
        }
        if (ps.moved) {
          onOrbitDrag(dx, dy);
        }
      }}
      onPointerUp={(e) => {
        const ps = pointerStateRef.current;
        if (ps.down && !ps.moved) {
          onSurfaceClick(e.clientX, e.clientY);
        }
        ps.down = false;
      }}
      onPointerCancel={() => {
        pointerStateRef.current.down = false;
      }}
    >
      <div className="studio-viewport-top">
        <div className="studio-viewport-badge">
          ドラッグ: 回転 / ホイール: 拡縮 / モデル表面クリック: スラスター配置
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            id="btn-toggle-rotate"
            type="button"
            className="retro-btn small"
            onClick={onToggleRotate}
          >
            {autoRotate ? '自動回転: ON' : '自動回転: OFF'}
          </button>
          <button
            id="btn-studio-back"
            type="button"
            className="retro-btn small"
            onClick={onBack}
          >
            戻る
          </button>
        </div>
      </div>

      <div className="studio-viewport-bottom">
        <button
          id="btn-save-db"
          type="button"
          className="retro-btn"
          disabled={!canSave}
          onClick={onSave}
        >
          保存
        </button>
        <button
          id="btn-sortie-current"
          type="button"
          className="retro-btn primary"
          disabled={!canSave}
          onClick={onSortie}
        >
          コース選択へ進む
        </button>
      </div>
    </div>
  );
}
