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
  applyUrl: "https://app.noedu.org",   // the student portal (portal/ in this repo)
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
