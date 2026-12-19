// Only these files may be served without owner authentication. Cloudflare
// copies this same list into an otherwise empty static asset directory.
export const assets = new Map([
  ...[
    'room.css',
    'guide.css',
    'login.css',
    'art.svg',
    'fonts/fonts.css',
    ...Array.from({ length: 13 }, (_, i) => `fonts/${i + 1}.woff2`),
  ].map((file) => ['/' + file, './public/' + file]),
  ...[
    'login',
    'catalog',
    'themes',
    'model',
    'grid',
    'drawing',
    'visitor',
    'render',
    'navigation',
    'platforms',
    'walls',
    'guide',
  ].map((name) => [`/${name}.js`, `./dist/engine/${name}.js`]),
])
