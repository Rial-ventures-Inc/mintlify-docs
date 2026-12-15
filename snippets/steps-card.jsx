// Steps card shared by /mcp-server and /audits: numbered steps, and the action of a
// step written inside that step. Styles: .rial-mcp-* in style.css.
// `secret`: the box holds an API key, so PostHog's autocapture skips it (ph-no-capture).
export const StepAction = ({ href, copies, code, button, onPress, note, secret, busy }) => {
  const [copy, setCopy] = React.useState('idle');
  const codeRef = React.useRef(null);
  const timer = React.useRef(null);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const show = state => {
    setCopy(state);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopy('idle'), 2000);
  };
  const doCopy = () => {
    if (!copies) return;
    const failed = () => {
      show('failed');
      if (codeRef.current) {
        const range = document.createRange();
        range.selectNodeContents(codeRef.current);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
    };
    if (!navigator.clipboard) return failed();
    navigator.clipboard.writeText(copies).then(() => show('copied'), failed);
  };
  const web = href && href.startsWith('https:');
  const arrow = <span className="rial-mcp-arrow" aria-hidden="true">→</span>;
  return (
    <div className={secret ? 'rial-mcp-action ph-no-capture' : 'rial-mcp-action'}>
      {code ? <p className="rial-mcp-copy"><code ref={codeRef}>{code}</code>{copy === 'copied' ? <span className="rial-mcp-copied" aria-hidden="true">✓</span> : null}</p> : null}
      {href ? (
        <a className="rial-mcp-button" href={href} target={web ? '_blank' : '_self'} rel={web ? 'noopener noreferrer' : undefined} onClick={event => {
          doCopy();
          if (!web) {
            event.preventDefault();
            window.location.href = href;
          }
        }}><span className="rial-mcp-label">{button}</span>{arrow}</a>
      ) : (
        <button type="button" className="rial-mcp-button" disabled={busy} onClick={onPress || doCopy}><span className="rial-mcp-label">{button}</span>{arrow}</button>
      )}
      {note ? <p className="rial-mcp-note" role="alert">{note}</p> : null}
      <span className="sr-only" role="status">{copy === 'copied' ? 'Copied' : copy === 'failed' ? 'Copy failed. The text is selected.' : ''}</span>
    </div>
  );
};

export const StepsCard = ({ cardId, label, labelId, children, ...rest }) => (
  <section className="rial-mcp-section" id={cardId} {...rest}>
    {label ? <h2 id={labelId} className="rial-mcp-title">{label}</h2> : null}
    <div className="rial-mcp-steps">{children}</div>
  </section>
);

// /audits#api: "Sign in and get your key". The same authorize → consent → code + PKCE
// flow as an MCP client, as Rial's `rial-docs` client; the code then buys one key named
// "Docs" (POST /v1/oauth/docs-key). The key lives in this page's memory only: never in
// the URL, storage or analytics, and a reload shows the button again. Only these docs
// origins are on Rial's list; anywhere else (previews) the step keeps the plain link.
const DOCS_KEY_API = {
  'https://docs.rial.io': 'https://api.rial.io',
  'http://localhost:3333': 'https://staging.api.rial.io',
};
const DOCS_KEY_FLOW = 'rial.docs.keyFlow';
const ACCOUNT_KEYS = 'https://app.rial.io/account#api';
const CURL = (api, key) =>
  `curl ${api}/v1/audits/sync \\\n  -H "Authorization: Bearer ${key}" \\\n  -F image=@photo.jpg`;
const KEY_ERRORS = {
  access_denied: 'Cancelled. Try again.',
  active_key_advisory_limit_reached: 'Too many active keys. Revoke one in Rial.',
  failed: 'No key this time. Try again.',
};

const base64url = bytes =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const randomToken = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

export const ApiKeySteps = () => {
  const [api, setApi] = React.useState(null);
  const [key, setKey] = React.useState(null);
  const [error, setError] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const redirectUri = origin => `${origin}/audits`;

  React.useEffect(() => {
    const { origin, pathname, search } = window.location;
    const base = DOCS_KEY_API[origin];
    if (!base) return;
    setApi(base);
    const params = new URLSearchParams(search);
    const code = params.get('code');
    const failed = params.get('error');
    if (!code && !failed) return;
    // The code leaves the address bar and history before anything else.
    window.history.replaceState(window.history.state, '', `${pathname}#api`);
    let flow = null;
    try {
      flow = JSON.parse(window.sessionStorage.getItem(DOCS_KEY_FLOW));
      window.sessionStorage.removeItem(DOCS_KEY_FLOW);
    } catch {
      flow = null;
    }
    document.getElementById('api')?.scrollIntoView();
    if (failed || !code || !flow || flow.state !== params.get('state')) {
      setError(failed === 'access_denied' ? 'access_denied' : 'failed');
      return;
    }
    setBusy(true);
    fetch(`${base}/v1/oauth/docs-key`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, code_verifier: flow.verifier, redirect_uri: redirectUri(origin) }),
    })
      .then(response => response.json().then(body => (response.ok ? body : Promise.reject(body))))
      .then(
        body => setKey(body.plaintext_secret),
        body => setError(body && body.error === 'active_key_advisory_limit_reached' ? body.error : 'failed'),
      )
      .finally(() => setBusy(false));
  }, []);

  const start = async () => {
    setError(null);
    try {
      const verifier = randomToken();
      const state = randomToken();
      const challenge = base64url(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)),
      );
      window.sessionStorage.setItem(DOCS_KEY_FLOW, JSON.stringify({ verifier, state }));
      const authorize = new URL(`${api}/v1/oauth/authorize`);
      authorize.search = new URLSearchParams({
        client_id: 'rial-docs',
        redirect_uri: redirectUri(window.location.origin),
        response_type: 'code',
        code_challenge: challenge,
        code_challenge_method: 'S256',
        state,
      }).toString();
      window.location.assign(authorize.toString());
    } catch {
      window.location.assign(ACCOUNT_KEYS);
    }
  };

  const curl = CURL(api || 'https://api.rial.io', key || 'YOUR_API_KEY');
  return (
    <ol>
      <li>
        <p>Sign in to Rial and get your key.</p>
        {key ? (
          <StepAction code={key} copies={key} button="Copy" secret />
        ) : api ? (
          <StepAction
            button={busy ? 'Getting your key…' : 'Sign in and get your key'}
            onPress={start}
            busy={busy}
            note={error ? KEY_ERRORS[error] : null}
          />
        ) : (
          <StepAction href={ACCOUNT_KEYS} button="Get an API key" />
        )}
      </li>
      <li>
        <p>Copy the key. It is shown once.</p>
      </li>
      <li>
        <p>{key ? 'Run the call with your photo.' : 'Replace YOUR_API_KEY and run the call with your photo.'}</p>
        <StepAction copies={curl} code={curl} button="Copy" secret={Boolean(key)} />
      </li>
    </ol>
  );
};
