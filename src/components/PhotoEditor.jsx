import { useRef, useState } from 'react';
import { Camera, ImagePlus, Link2, LoaderCircle, Search, Trash2 } from 'lucide-react';
import { fileToPhoto, imageSearchUrl } from '../lib/image.js';
import { Button } from './ui/button.jsx';
import { Input } from './ui/input.jsx';
import { cn } from '../lib/utils.js';

/**
 * Botones para poner la foto del producto: cámara, galería, link de internet o búsqueda en Google.
 * onChange({ thumb, full }) con la foto nueva, u onChange(null) para quitarla.
 */
export function PhotoEditor({ product, hasPhoto, onChange, className }) {
  const camRef = useRef(null);
  const galRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [linkMode, setLinkMode] = useState(false);
  const [link, setLink] = useState('');

  async function onFile(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setBusy(true);
    try {
      onChange(await fileToPhoto(f));
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy(false);
    }
  }

  function saveLink() {
    const u = link.trim();
    if (!/^https?:\/\/\S+$/i.test(u)) { alert('Pega un link que empiece con https://'); return; }
    onChange({ thumb: u, full: u });
    setLink('');
    setLinkMode(false);
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="grid grid-cols-4 gap-2">
        <Button type="button" variant="outline" size="sm" className="h-auto flex-col gap-1 py-2 text-xs" onClick={() => camRef.current?.click()} disabled={busy}>
          {busy ? <LoaderCircle className="animate-spin" /> : <Camera />} Cámara
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-auto flex-col gap-1 py-2 text-xs" onClick={() => galRef.current?.click()} disabled={busy}>
          <ImagePlus /> Galería
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-auto flex-col gap-1 py-2 text-xs" onClick={() => setLinkMode((v) => !v)}>
          <Link2 /> Link
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-auto flex-col gap-1 py-2 text-xs" onClick={() => window.open(imageSearchUrl(product || {}), '_blank', 'noopener')}>
          <Search /> Google
        </Button>
      </div>
      {linkMode && (
        <>
          <div className="flex gap-2">
            <Input type="url" inputMode="url" placeholder="https://…" value={link} onChange={(e) => setLink(e.target.value)} autoFocus />
            <Button type="button" onClick={saveLink}>Usar</Button>
          </div>
          <p className="text-xs text-muted-foreground">
            En Google Imágenes, mantén presionada la foto → <b>Copiar dirección de la imagen</b> y pégala aquí.
          </p>
        </>
      )}
      {hasPhoto && (
        <Button type="button" variant="ghost" size="sm" className="self-start text-muted-foreground" onClick={() => onChange(null)}>
          <Trash2 /> Quitar foto
        </Button>
      )}
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} data-testid="foto-camara" />
      <input ref={galRef} type="file" accept="image/*" className="hidden" onChange={onFile} data-testid="foto-galeria" />
    </div>
  );
}
