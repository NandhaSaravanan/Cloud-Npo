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

- `applyUrl` in `site.config.js` (application form link)
- GitHub and Twitter/X links in `site.config.js`
- `founder` in `site.config.js` (the "Run by" line sponsors see; hidden while empty)
- Partner logos in the sponsors section (currently "Open slot")
- Impact numbers after Cohort 1
- The example application in the hero (#0142) is illustrative
