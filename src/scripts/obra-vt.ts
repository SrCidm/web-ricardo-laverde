// Transición de elemento compartido: la foto pulsada viaja hasta la foto de la ficha. La
// página de destino lo sabe por sessionStorage (ver SlatTransition.astro).
export function marcarObra(foto: HTMLElement, href: string): void {
  try {
    sessionStorage.setItem('vt-obra', new URL(href, location.href).pathname);
    foto.style.setProperty('view-transition-name', 'obra-foto');
  } catch {
    // Sin almacenamiento: navegación con la transición de siempre
  }
}

export function navegarConObra(foto: HTMLElement, href: string): void {
  marcarObra(foto, href);
  location.href = href;
}

window.addEventListener('pageshow', () => {
  for (const el of document.querySelectorAll<HTMLElement>('[style*="view-transition-name"]')) el.style.removeProperty('view-transition-name');
});
