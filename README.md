# flowers

An animated ASCII tulip bouquet for Philippine. Tulips in red, pink, yellow, orange, purple and white grow and open on a dark night screen under faint twinkling stars, all drawn as characters on a canvas.

Tap or click the bouquet (or press Enter or Space while it has focus) once it has finished blooming to watch it grow again.

## Running it

```sh
npm install
npm run dev
```

## Building it

```sh
npm run build
```

The built site lands in `dist/`.

## Sharing it

`dist/` is a plain static site, so it can be deployed anywhere that serves static files, such as Vercel, Netlify or GitHub Pages.

For GitHub Pages, set `base` in `vite.config.ts` to the repository name before building, for example `base: '/tulips/'`.
