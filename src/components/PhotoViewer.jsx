import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, ImagePlus, Maximize2, X, ZoomIn } from 'lucide-react';
import { getFullPhoto, money } from '../store.js';
import { ProductPhoto } from './ProductPhoto.jsx';
import { cn } from '../lib/utils.js';

/** Devuelve la mejor foto disponible: primero la miniatura, luego la grande cuando llega. */
export function useFullPhoto(p) {
  const [src, setSrc] = useState(p?.foto || '');
  const [hd, setHd] = useState(false);
  useEffect(() => {
    let alive = true;
    setSrc(p?.foto || '');
    setHd(false);
    if (p?.foto) {
      getFullPhoto(p).then((full) => {
        if (alive && full) { setSrc(full); setHd(true); }
      });
    }
    return () => { alive = false; };
  }, [p?.id, p?.foto]); // eslint-disable-line react-hooks/exhaustive-deps
  return { src, hd };
}

/** Foto grande en la ficha del producto. Tocarla la abre a pantalla completa. */
export function ProductHeroPhoto({ p, onEdit, className }) {
  const { src } = useFullPhoto(p);
  const [viewer, setViewer] = useState(false);
  const [broken, setBroken] = useState(null);

  if (!p.foto || broken === src) {
    return (
      <button type="button" onClick={onEdit} data-testid="hero-sin-foto"
        className={cn('grid aspect-[4/3] w-full place-items-center rounded-xl border border-dashed text-muted-foreground transition-colors hover:bg-accent/50', className)}>
        <span className="flex flex-col items-center gap-2 text-sm"><ImagePlus className="size-7" />Agregar foto</span>
      </button>
    );
  }

  return (
    <>
      <div className={cn('relative w-full overflow-hidden rounded-xl border bg-white', className)}>
        <button type="button" onClick={() => setViewer(true)} className="block w-full" aria-label="Ver foto en grande" data-testid="hero-foto">
          <img src={src} alt={p.producto} className="mx-auto aspect-[4/3] max-h-[42dvh] w-full object-contain" onError={() => setBroken(src)} />
        </button>
        <span className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[11px] font-medium text-white">
          <Maximize2 className="size-3" /> Toca para ampliar
        </span>
        {onEdit && (
          <button type="button" onClick={onEdit} aria-label="Cambiar foto"
            className="absolute right-2 bottom-2 grid size-9 place-items-center rounded-full bg-black/55 text-white backdrop-blur">
            <Camera className="size-4" />
          </button>
        )}
      </div>
      {viewer && <PhotoLightbox p={p} src={src} onClose={() => setViewer(false)} />}
    </>
  );
}

/** Miniatura que abre el visor al tocarla (para el escáner, carrito, etc.). */
export function ZoomablePhoto({ p, className }) {
  const [viewer, setViewer] = useState(false);
  const { src } = useFullPhoto(viewer ? p : null);
  if (!p?.foto) return <ProductPhoto p={p} className={className} />;
  return (
    <>
      <button type="button" onClick={() => setViewer(true)} aria-label="Ver foto en grande" className="relative shrink-0">
        <ProductPhoto p={p} className={className} />
        <span className="absolute right-0.5 bottom-0.5 grid size-5 place-items-center rounded-full bg-black/55 text-white"><ZoomIn className="size-3" /></span>
      </button>
      {viewer && <PhotoLightbox p={p} src={src || p.foto} onClose={() => setViewer(false)} />}
    </>
  );
}

const MAX_SCALE = 5;

/** Visor a pantalla completa: pellizcar para zoom, arrastrar para mover, doble toque para acercar/alejar. */
export function PhotoLightbox({ p, src, onClose }) {
  const [t, setT] = useState({ s: 1, x: 0, y: 0 });
  const tRef = useRef(t);
  tRef.current = t;
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const lastTap = useRef(0);
  const boxRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  const clamp = (n) => {
    const s = Math.min(MAX_SCALE, Math.max(1, n.s));
    if (s === 1) return { s: 1, x: 0, y: 0 };
    const r = boxRef.current?.getBoundingClientRect();
    const mx = r ? (r.width * (s - 1)) / 2 : Infinity, my = r ? (r.height * (s - 1)) / 2 : Infinity;
    return { s, x: Math.max(-mx, Math.min(mx, n.x)), y: Math.max(-my, Math.min(my, n.y)) };
  };

  const center = () => {
    const r = boxRef.current.getBoundingClientRect();
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
  };

  // Zoom manteniendo fijo el punto (px, py) de la pantalla.
  const zoomAt = (cur, nextS, px, py) => {
    const { cx, cy } = center();
    const k = nextS / cur.s;
    return clamp({ s: nextS, x: px - cx - (px - cx - cur.x) * k, y: py - cy - (py - cy - cur.y) * k });
  };

  function onPointerDown(e) {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    if (pts.length === 2) {
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      gesture.current = { type: 'pinch', d, start: tRef.current, mx: (pts[0].x + pts[1].x) / 2, my: (pts[0].y + pts[1].y) / 2 };
    } else if (pts.length === 1) {
      gesture.current = { type: 'pan', x: e.clientX, y: e.clientY, start: tRef.current, moved: false };
    }
  }

  function onPointerMove(e) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    const pts = [...pointers.current.values()];
    if (g.type === 'pinch' && pts.length >= 2) {
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      setT(zoomAt(g.start, g.start.s * (d / g.d), g.mx, g.my));
    } else if (g.type === 'pan') {
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) g.moved = true;
      if (g.start.s > 1) setT(clamp({ ...g.start, x: g.start.x + dx, y: g.start.y + dy }));
    }
  }

  function onPointerUp(e) {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (g?.type === 'pan' && !g.moved && pointers.current.size === 0) {
      const now = Date.now();
      if (now - lastTap.current < 300) {
        // Doble toque: acercar donde se tocó, o volver al tamaño normal.
        const cur = tRef.current;
        setT(cur.s > 1 ? { s: 1, x: 0, y: 0 } : zoomAt(cur, 2.5, e.clientX, e.clientY));
        lastTap.current = 0;
      } else lastTap.current = now;
    }
    if (pointers.current.size === 0) gesture.current = null;
    else if (pointers.current.size === 1) {
      const [pt] = [...pointers.current.values()];
      gesture.current = { type: 'pan', x: pt.x, y: pt.y, start: tRef.current, moved: true };
    }
  }

  function onWheel(e) {
    const cur = tRef.current;
    setT(zoomAt(cur, cur.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY));
  }

  return createPortal(
    <div data-keep-dialog style={{ pointerEvents: 'auto' }} className="fixed inset-0 z-[60] flex flex-col bg-black/95 text-white" role="dialog" aria-modal="true" aria-label={`Foto de ${p?.producto || 'producto'}`} data-testid="visor-foto">
      <div className="pt-safe flex items-center justify-between gap-3 px-3 py-2">
        <div className="min-w-0 px-1">
          <div className="truncate text-sm font-semibold">{p?.producto}</div>
          <div className="truncate text-xs text-white/60">
            {[p?.codigo || (p?.id && `#${p.id}`), p?.marca, p?.pVentaPEN > 0 && money(p.pVentaPEN)].filter(Boolean).join(' · ')}
          </div>
        </div>
        <button onClick={onClose} aria-label="Cerrar foto" className="grid size-10 shrink-0 place-items-center rounded-full bg-white/10">
          <X className="size-5" />
        </button>
      </div>
      <div
        ref={boxRef}
        className="relative flex-1 touch-none overflow-hidden select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      >
        <img
          src={src}
          alt={p?.producto || ''}
          draggable={false}
          className="absolute inset-0 m-auto size-full object-contain"
          style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.s})`, transition: gesture.current ? 'none' : 'transform 160ms ease-out' }}
          data-scale={t.s.toFixed(2)}
        />
      </div>
      <p className="pb-safe px-4 py-3 text-center text-xs text-white/60">
        {t.s > 1 ? 'Arrastra para mover · doble toque para volver' : 'Pellizca o toca dos veces para acercar'}
      </p>
    </div>,
    document.body
  );
}
