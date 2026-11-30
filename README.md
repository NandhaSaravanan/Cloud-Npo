# noedu.org

Landing page for noedu: GPU compute for researchers without an institution.

Plain HTML, CSS and a little JavaScript. No build step.

## Run locally

```sh
python3 -m http.server 4173
```

Then open http://localhost:4173.

## Rename the org

The name is a placeholder. Edit `site.config.js`:

```js
window.SITE = {
  name: "noedu",
  domain: "noedu.org",
  email: "grants@noedu.org",
  applyUrl: "#apply",
  ...
};
```

Every logo, wordmark, email link and the page title update from there. The HTML also carries `noedu` as fallback text for visitors without JavaScript and for search engines, so after a final rename run one find-and-replace across `index.html`.

## Placeholders to fill in

- `applyUrl` in `site.config.js` points at the student portal, https://app.noedu.org (source in `portal/`, deployed as its own Vercel project with root directory `portal`)
- GitHub and Twitter/X links in `site.config.js`
- `founder.url` in `site.config.js` (LinkedIn; the link stays hidden while empty)
- The founder note under the comparison table is a draft. Rewrite it in your own words
- The idle-shutoff numbers (under 10% GPU utilization for 30 minutes) are the proposed policy. Confirm them before launch
- Partner slots in the sponsors section (all "open")
