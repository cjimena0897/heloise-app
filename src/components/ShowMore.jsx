import { useEffect, useState } from 'react';
import { Button } from './ui/button.jsx';

const STEP = 100;

/** Muestra las listas largas de a 100 para que el celular no se ponga lento. */
export function useShowMore(items, resetKey) {
  const [limit, setLimit] = useState(STEP);
  useEffect(() => { setLimit(STEP); }, [resetKey]);
  const visible = items.slice(0, limit);
  const rest = items.length - visible.length;
  const more = rest > 0 ? (
    <Button variant="ghost" className="w-full text-muted-foreground" onClick={() => setLimit((l) => l + STEP)}>
      Mostrar más ({rest} restantes)
    </Button>
  ) : null;
  return [visible, more];
}
