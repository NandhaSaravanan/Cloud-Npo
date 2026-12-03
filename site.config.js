/*
  Site config. Rename the org here and every instance on the page updates:
  nav logo, footer wordmark, page title, acknowledgment line, emails.
  The HTML also carries "noedu" as fallback text for no-JS visitors and
  search engines, so after a final rename, run a find-and-replace once.
*/
window.SITE = {
  name: "noedu",                 // shown as "noedu." (the period is added by the logo markup)
  domain: "noedu.org",
  email: "grants@noedu.org",
  // The student portal (portal/ in this repo). When the site is opened from this
  // computer (localhost), Apply goes to the local portal on port 3000 instead.
  applyUrl: /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "http://localhost:3000" : "https://app.noedu.org",
  github: "#",
  twitter: "#",
  lastUpdated: "November 2026",

  // The founder note and footer name the founder in the HTML.
  // Set url to a LinkedIn or personal page and the "LinkedIn" link appears.
  founder: {
    name: "Nandha Saravanan",
    url: "",                    // TODO: LinkedIn URL
  },
};
