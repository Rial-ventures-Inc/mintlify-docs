// "Get an API key" (header button and any link to the Audits API card) stays in this tab
// and lands on the card, also when the page is already /audits. Mintlify opens the
// header's primary button in a new tab; the sign-in on the card returns to this tab.
document.addEventListener(
  'click',
  (event) => {
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!link || event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const url = new URL(link.getAttribute('href'), window.location.href);
    if (url.origin !== window.location.origin || url.pathname !== '/audits' || url.hash !== '#api') return;
    event.preventDefault();
    event.stopPropagation();
    if (window.location.pathname === '/audits') {
      window.history.replaceState(window.history.state, '', '/audits#api');
      document.getElementById('api')?.scrollIntoView({ behavior: 'smooth' });
    } else {
      window.location.assign('/audits#api');
    }
  },
  true,
);

// The sign-in comes back to /audits?code=…&state=… (or ?error=…). Take them out of the
// address bar at once, so analytics never reads them; the Audits card picks them up here.
(() => {
  const { pathname, search } = window.location;
  if (pathname !== '/audits' || !search) return;
  const params = new URLSearchParams(search);
  if (!params.has('code') && !params.has('error')) return;
  window.__rialDocsKeyReturn = { code: params.get('code'), state: params.get('state'), error: params.get('error') };
  window.history.replaceState(window.history.state, '', '/audits#api');
})();
