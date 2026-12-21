'use strict';
/* Base de assets pesados (audio/, img/, fonts/).
   - Android (file://) y espacio de Muse: local, sin cambios.
   - GitHub Pages (*.github.io): el repo solo lleva código; los assets
     viven en el bucket público de Supabase Storage, que sirve con CORS
     y permite fetch + decodeAudioData desde github.io. */
window.ASSET_BASE = /(^|\.)github\.io$/.test(location.hostname)
  ? 'https://zstdiihmcldwkjypdziw.supabase.co/storage/v1/object/public/triplex-assets/'
  : '';
window.assetUrl = function (p) {
  if (!p || /^(https?:|blob:|data:)/.test(p)) return p;
  return window.ASSET_BASE + p;
};
if (window.ASSET_BASE) {
  const b = window.ASSET_BASE;
  /* Rutas que viven en el HTML (portadas de disco, créditos, iris, iconos) */
  document.querySelectorAll('img[src^="img/"]').forEach(el =>
    el.setAttribute('src', b + el.getAttribute('src')));
  document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]').forEach(el =>
    el.setAttribute('href', b + el.getAttribute('href')));
  /* Rutas que viven en style.css (@font-face y fondos): se sobrescriben
     con las remotas; las locales darían 404 en GitHub Pages. */
  const st = document.createElement('style');
  st.textContent =
    '@font-face{font-family:Cinzel;src:url(' + b + 'fonts/cinzel-latin-600-normal.woff2)}' +
    '@font-face{font-family:Barlow;src:url(' + b + 'fonts/barlow-condensed-latin-600-normal.woff2)}' +
    '#bg{background:linear-gradient(#03080ef7,#05090dce,#05070bf7),url(' + b + 'img/templo.webp) 50% 35%/cover}' +
    '.sky{background:linear-gradient(transparent 62%,#02060b82 78%,#03070ee6),url(' + b + 'img/templo.webp) center 37%/cover}' +
    '.btn,.btn.main{background:transparent url(' + b + 'img/ui/button.svg) center/100% 100% no-repeat}' +
    '.btn.main{background-image:url(' + b + 'img/ui/play.svg)}';
  document.head.appendChild(st);
}
