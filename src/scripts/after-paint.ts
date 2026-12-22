/**
 * Ejecuta algo justo después del primer pintado. Lo usan los módulos de movimiento
 * (GSAP, Lenis, película, fondo) para no competir con el póster, que es el LCP.
 * En una pestaña en segundo plano no hay pintado: se ejecuta igualmente.
 */
export function afterPaint(fn: () => void): void {
  let hecho = false;
  const una = () => {
    if (hecho) return;
    hecho = true;
    fn();
  };
  requestAnimationFrame(() => setTimeout(una, 0));
  setTimeout(una, 400);
}
