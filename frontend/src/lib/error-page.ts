export function renderErrorPage(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>This page didn't load</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { font: clamp(16px, 1.22vw, 22px)/1.5 system-ui, sans-serif; background: radial-gradient(ellipse at top, #201940, #060714 75%); color: #fbfbff; display: grid; place-items: center; min-height: 100dvh; margin: 0; }
      main { width: min(88%, 2304px); display: grid; grid-template-columns: 1fr 1fr; align-items: center; gap: 2em; padding-block: 3em; }
      h1 { font-size: clamp(40px, 5vw, 110px); line-height: 1.08; letter-spacing: -0.045em; text-wrap: balance; margin: 0; }
      p { color: #b3b6d0; margin: 0 0 1.5em; }
      .actions { display: flex; gap: 0.75em; flex-wrap: wrap; }
      a, button { padding: 0.8em 1.35em; border-radius: 999px; font: inherit; color: inherit; cursor: pointer; text-decoration: none; border: 1px solid #ffffff40; }
      button { background: linear-gradient(112deg, #9361fa, #436cf7); }
      @media (max-width: 760px) { main { grid-template-columns: 1fr; width: 92%; } }
    </style>
  </head>
  <body>
    <main>
      <h1>This page didn't load</h1>
      <div>
        <p>Try refreshing the page or head back home.</p>
        <div class="actions">
          <button onclick="location.reload()">Try again</button>
          <a href="/">Go home</a>
        </div>
      </div>
    </main>
  </body>
</html>`;
}
