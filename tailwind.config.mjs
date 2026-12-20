/** @type {import('tailwindcss').Config} */
// Sistema «Láminas»: la web se construye como las esculturas de metacrilato laminado.
export default {
  content: ['./src/**/*.{astro,html,js,ts,md}'],
  theme: {
    extend: {
      colors: {
        pared: '#E8E9E5', // fondo
        grafito: '#1B1C20', // texto y serie Orfebrería
        gris: '#3D3F45', // texto secundario
        noche: '#05070F', // sala oscura de la serie Luz
        led: '#2B47E8', // serie Luz y foco
        relieve: '#D8341E', // serie Relieves
        agua: '#9FC3CF', // serie Láminas
      },
      fontFamily: {
        display: ['"Anybody Variable"', 'system-ui', 'sans-serif'],
        body: ['"Literata Variable"', 'Georgia', 'serif'],
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.23, 1, 0.32, 1)',
        'in-out': 'cubic-bezier(0.77, 0, 0.175, 1)',
      },
      zIndex: {
        header: '30',
        menu: '20', // bajo la cabecera para que el botón de cierre siga visible
        dialog: '50',
      },
    },
  },
  plugins: [],
};
