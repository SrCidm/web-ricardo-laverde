/** ¿Hay movimiento? (<html class="motion">: JS disponible y sin prefers-reduced-motion) */
export const motionEnabled = (): boolean => document.documentElement.classList.contains('motion');
