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
  applyUrl: "#apply",           // swap for your Tally / Google Form / Typeform link
  github: "#",
  twitter: "#",
  lastUpdated: "November 2026",

  // Who runs this. Leave name empty to hide the line.
  // Shows as: "Run by <name>, <note>" in the sponsors section and footer.
  founder: {
    name: "",                   // e.g. "Your Name"
    note: "",                   // e.g. "a high school ML researcher in <city>"
    url: "",                    // e.g. LinkedIn or personal site
  },
};
