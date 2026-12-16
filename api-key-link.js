// "Get an API key" (header button and any link to a try card) stays in this tab and lands
// on the card, also when the page is already there. Mintlify opens the header's primary
// button in a new tab; the sign-in on the card returns to this tab.
// The cards: /quickstart#try (Link and Audit) and /audits#api (Audit).
const TRY_CARDS = { '/quickstart': 'try', '/audits': 'api' };

document.addEventListener(
  'click',
  (event) => {
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!link || event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const url = new URL(link.getAttribute('href'), window.location.href);
    const anchor = TRY_CARDS[url.pathname];
    if (url.origin !== window.location.origin || !anchor || url.hash !== `#${anchor}`) return;
    event.preventDefault();
    event.stopPropagation();
    if (window.location.pathname === url.pathname) {
      window.history.replaceState(window.history.state, '', `${url.pathname}#${anchor}`);
      document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth' });
    } else {
      window.location.assign(`${url.pathname}#${anchor}`);
    }
  },
  true,
);

// The sign-in comes back to the card's page with ?code=…&state=… (or ?error=…). Take them
// out of the address bar at once, so analytics never reads them; the card picks them up here.
(() => {
  const { pathname, search } = window.location;
  const anchor = TRY_CARDS[pathname];
  if (!anchor || !search) return;
  const params = new URLSearchParams(search);
  if (!params.has('code') && !params.has('error')) return;
  window.__rialDocsKeyReturn = { code: params.get('code'), state: params.get('state'), error: params.get('error') };
  window.history.replaceState(window.history.state, '', `${pathname}#${anchor}`);
})();
