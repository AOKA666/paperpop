// The site's own visual recipe, written by the design stage and owned by the
// site's engineer from then on. PageRenderer links it in every page's <head>.
// The page's geometry is the platform's layout kit (app/frame.css); the site's
// look is this recipe and the styles its engineer writes. Rules that fetch,
// execute or cover the page are not allowed in it.
export const recipeStyles: string = ":root{--background:#e4e1d9;--surface:#faf8f2;--surface-alt:#ecebe2;--text:#26312c;--text-soft:#4d5a52;--accent:#c9342a;--on-accent:#fff8f2;--secondary:#35514a;--on-secondary:#f2f1e8;--line:#c8c4b6;--radius:14px;--radius-ctl:10px;--font-head:'Familjen Grotesk',system-ui,sans-serif;--font-body:'Instrument Sans',system-ui,sans-serif}html{background:var(--background);color:var(--text);font-family:var(--font-body)}h1,h2,h3{font-family:var(--font-head);font-weight:700;letter-spacing:-0.015em;color:var(--text)}.ss-primary{background:var(--accent);color:var(--on-accent)}a{color:var(--accent)}";
