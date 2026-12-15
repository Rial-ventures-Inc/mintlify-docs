// Steps card shared by /mcp-server, /quickstart and /audits: numbered steps, and the action of a
// step written inside that step. Styles: .rial-mcp-* in style.css.
// `secret`: the box holds an API key, so PostHog's autocapture skips it (ph-no-capture).
export const StepAction = ({ href, copies, code, button, onPress, note, status, secret, busy, inline, lead, secondary, children }) => {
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
    <div className={['rial-mcp-action', inline ? 'rial-mcp-inline' : '', secret ? 'ph-no-capture' : ''].filter(Boolean).join(' ')}>
      {code ? <p className="rial-mcp-copy"><code ref={codeRef}>{code}</code>{copy === 'copied' ? <span aria-hidden="true"> ✓</span> : null}</p> : null}
      {href ? (
        <a className="rial-mcp-button" href={href} target={web ? '_blank' : '_self'} rel={web ? 'noopener noreferrer' : undefined} onClick={event => {
          doCopy();
          if (!web) {
            event.preventDefault();
            window.location.href = href;
          }
        }}><span className="rial-mcp-label">{button}</span>{arrow}</a>
      ) : (
        <span className="rial-mcp-buttons">
          {lead}
          <button type="button" className={secondary ? 'rial-mcp-button rial-mcp-secondary' : 'rial-mcp-button'} disabled={busy} onClick={onPress || doCopy}><span className="rial-mcp-label">{button}</span>{arrow}</button>
        </span>
      )}
      {note ? <p className="rial-mcp-note" role="alert">{note}</p> : null}
      {status !== undefined ? (
        <div className="rial-mcp-live" role="status">{status ? <p className="rial-mcp-note">{status}</p> : null}</div>
      ) : null}
      {children}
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

// The try card, on /quickstart#try (Link and Audit) and /audits#api (Audit only): "Sign
// in and get your key". The same authorize → consent → code + PKCE flow as an MCP
// client, as Rial's `rial-docs` client; the code then buys one key named "Docs"
// (POST /v1/oauth/docs-key). The key lives in this page's memory only: never in the URL,
// storage or analytics, and a reload shows the button again. Anywhere else (previews)
// the steps keep the plain link. The sign-in returns to the page the card is on, so that
// page must be on the API's list of return addresses for `rial-docs`.
const DOCS_KEY_API = {
  'https://docs.rial.io': 'https://api.rial.io',
  'http://localhost:3333': 'https://staging.api.rial.io',
};
const DOCS_KEY_FLOW = 'rial.docs.keyFlow';
const ACCOUNT_KEYS = 'https://app.rial.io/account#api';
const CURL = (api, key, file) =>
  `curl ${api}/v1/audits/sync \\\n  -H "Authorization: Bearer ${key}" \\\n  -F ${imageArg(file)}`;
const LINK_CURL = (api, key) =>
  `curl ${api}/v1/verifications \\\n  -H "Authorization: Bearer ${key}" \\\n  -H "Content-Type: application/json" \\\n  -d '{ "max_captures": 1 }'`;
const KEY_ERRORS = {
  access_denied: 'Cancelled. Try again.',
  active_key_advisory_limit_reached: 'Too many active keys. Revoke one in Rial.',
  failed: 'No key this time. Try again.',
};

// Run (step 3): the same POST /v1/audits/sync as the curl, with the key on this page.
// The photo goes only to the Rial API. Up to 4 MB its own bytes go; a larger one is
// sent as a smaller JPEG copy (name.jpg), which drops its metadata and can change the
// result. Each call spends one credit of the workspace, like any call.
const SYNC_MAX_BYTES = 4 * 1024 * 1024;
const PHOTO_TYPES = 'image/jpeg,image/png,image/webp,image/heic,image/heif';
const PHOTO_ERRORS = {
  401: 'This key does not work. Get a new one.',
  402: 'No credits left in this workspace.',
  413: 'The photo is over 4 MB.',
  415: 'Use a JPEG, PNG, WebP or HEIC photo.',
  429: 'Too many calls. Wait a minute.',
};
const PHOTO_FAILED = 'The call failed. Try again.';
const PHOTO_TOO_LARGE = 'The photo is over 4 MB and this browser cannot make it smaller.';

const toJpeg = (canvas, quality) =>
  new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));

// The photo as sent: its own bytes when they fit, else a smaller JPEG copy; null when
// the browser cannot read it (HEIC outside Safari).
const fitPhoto = async file => {
  if (file.size <= SYNC_MAX_BYTES) return { blob: file, name: file.name, smaller: false };
  const name = `${file.name.replace(/\.[^.]*$/, '') || 'photo'}.jpg`;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  // One canvas, drawn smaller each time; the decoded photo is freed at the end.
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  try {
    if (!context) return null;
    let scale = Math.min(1, 4096 / Math.max(bitmap.width, bitmap.height));
    for (let attempt = 0; attempt < 6; attempt += 1) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      // eslint-disable-next-line no-await-in-loop
      const blob = await toJpeg(canvas, 0.9);
      if (blob && blob.size <= SYNC_MAX_BYTES) return { blob, name, smaller: true };
      scale *= 0.75;
    }
    return null;
  } finally {
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
  }
};

const PHOTO_TYPE_OK = file =>
  PHOTO_TYPES.split(',').includes(file.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);

// curl -F with the chosen file: plain names as they are; any other name in curl's own
// quotes, the whole argument in shell single quotes.
const imageArg = name =>
  /^[A-Za-z0-9._-]+$/.test(name)
    ? `image=@${name}`
    : `'${`image=@"${name.replace(/[\\"]/g, '\\$&')}"`.replace(/'/g, "'\\''")}'`;

const RunButton = ({ running, disabled, onClick }) => (
  // While it runs the button stays focusable (aria-disabled), so focus is not lost.
  <button type="button" className="rial-mcp-button" disabled={disabled} aria-disabled={running || undefined} onClick={onClick}>
    <span className="rial-mcp-label">{running ? 'Running…' : 'Run'}</span>
    <span className="rial-mcp-arrow" aria-hidden="true">→</span>
  </button>
);

// Step 2: pick the photo only. It is made ready (a smaller copy over 4 MB) here, so
// Run sends at once and any problem shows on this step.
const PhotoPick = ({ photo, note, status, onPick }) => {
  const input = React.useRef(null);
  return (
    <StepAction
      button={photo ? 'Change photo' : 'Choose a photo'}
      onPress={() => input.current && input.current.click()}
      note={note}
      status={status}
    >
      <input
        ref={input}
        type="file"
        accept={PHOTO_TYPES}
        hidden
        onChange={event => {
          const file = event.target.files && event.target.files[0];
          event.target.value = '';
          if (file) onPick(file);
        }}
      />
      {photo ? <p className="rial-mcp-file">{photo.file.name}</p> : null}
    </StepAction>
  );
};

// Step 3: the call as code, Run and Copy; the answer under it. Run sends this call with
// the bytes chosen in step 2: over 4 MB, the smaller copy under its own .jpg name.
const RunCall = ({ api, apiKey, photo }) => {
  const [running, setRunning] = React.useState(false);
  const [note, setNote] = React.useState(null);
  const [result, setResult] = React.useState(null);
  const inFlight = React.useRef(false);
  const curl = CURL(api || 'https://api.rial.io', apiKey || 'YOUR_API_KEY', photo ? photo.name : 'photo.jpg');
  React.useEffect(() => {
    setNote(null);
    setResult(null);
  }, [photo, apiKey]);

  const run = async () => {
    if (inFlight.current || !apiKey || !photo || !photo.blob) return;
    inFlight.current = true;
    setRunning(true);
    setNote(null);
    setResult(null);
    try {
      const form = new FormData();
      form.append('image', photo.blob, photo.name);
      const response = await fetch(`${api}/v1/audits/sync`, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}` },
        body: form,
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body) {
        setNote(PHOTO_ERRORS[response.status] || PHOTO_FAILED);
        return;
      }
      setResult(JSON.stringify(body, null, 2));
      if (response.status === 202) setNote(`Still running. GET /v1/verifications/${body.id} has the result.`);
    } catch {
      setNote(PHOTO_FAILED);
    } finally {
      inFlight.current = false;
      setRunning(false);
    }
  };

  return (
    <StepAction copies={curl} code={curl} button="Copy" secret={Boolean(apiKey)} note={note} secondary={Boolean(api)}
      lead={api ? <RunButton running={running} disabled={!apiKey || !photo || !photo.blob} onClick={run} /> : null}
    >
      {api ? (
        <div className="rial-mcp-live" aria-live="polite">
          {result ? <p className="rial-mcp-copy rial-mcp-result"><code>{result}</code></p> : null}
        </div>
      ) : null}
    </StepAction>
  );
};

// Link, step 2: create a verification, then open its capture link and wait for the
// verdict. The same POST /v1/verifications as the curl, then GET /v1/verifications/{id}
// every 3 s until it settles (15 min at most). Each photo spends one credit.
const LINK_POLL_MS = 3000;
const LINK_POLL_LIMIT_MS = 15 * 60 * 1000;
const LINK_ERRORS = {
  401: PHOTO_ERRORS[401],
  402: PHOTO_ERRORS[402],
  429: PHOTO_ERRORS[429],
};
const LINK_ENDED = { expired: 'The link expired. Run the call again.', failed: PHOTO_FAILED };
const verdictWord = body => (body.verdict && body.verdict.rial === true ? 'Rial' : 'No Rial');

const LinkCall = ({ api, apiKey, hidden }) => {
  const [running, setRunning] = React.useState(false);
  const [note, setNote] = React.useState(null);
  const [link, setLink] = React.useState(null);
  const [result, setResult] = React.useState(null);
  const inFlight = React.useRef(false);
  const poll = React.useRef(null);
  const curl = LINK_CURL(api || 'https://api.rial.io', apiKey || 'YOUR_API_KEY');
  React.useEffect(() => () => clearTimeout(poll.current), []);
  React.useEffect(() => {
    clearTimeout(poll.current);
    setNote(null);
    setLink(null);
    setResult(null);
  }, [apiKey]);

  const watch = (id, until) => {
    poll.current = setTimeout(async () => {
      try {
        const response = await fetch(`${api}/v1/verifications/${encodeURIComponent(id)}`, {
          headers: { authorization: `Bearer ${apiKey}` },
        });
        const body = await response.json().catch(() => null);
        if (response.ok && body) {
          if (body.verdict) {
            setResult(body);
            return;
          }
          if (LINK_ENDED[body.status]) {
            setNote(LINK_ENDED[body.status]);
            return;
          }
        } else if (response.status !== 429 && response.status < 500) {
          setNote(LINK_ERRORS[response.status] || PHOTO_FAILED);
          return;
        }
      } catch {
        // A dropped poll is retried on the next turn.
      }
      if (Date.now() < until) watch(id, until);
    }, LINK_POLL_MS);
  };

  const run = async () => {
    if (inFlight.current || !apiKey) return;
    inFlight.current = true;
    clearTimeout(poll.current);
    setRunning(true);
    setNote(null);
    setLink(null);
    setResult(null);
    try {
      const response = await fetch(`${api}/v1/verifications`, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ max_captures: 1 }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body || !body.capture_url) {
        setNote(LINK_ERRORS[response.status] || PHOTO_FAILED);
        return;
      }
      setLink(body);
      watch(body.id, Date.now() + LINK_POLL_LIMIT_MS);
    } catch {
      setNote(PHOTO_FAILED);
    } finally {
      inFlight.current = false;
      setRunning(false);
    }
  };

  return (
    <>
      <li hidden={hidden}>
        {api ? <p>{apiKey ? 'Run the call.' : 'The call. Replace YOUR_API_KEY.'}</p> : null}
        <StepAction copies={curl} code={curl} button="Copy" secret={Boolean(apiKey)} note={note} secondary={Boolean(api)}
          lead={api ? <RunButton running={running} disabled={!apiKey} onClick={run} /> : null}
        />
      </li>
      {link ? (
        <li hidden={hidden}>
          <StepAction href={link.capture_url} button="Open the link" status={result ? null : 'Waiting for the photo.'}>
            <div className="rial-mcp-live" aria-live="polite">
              {result ? (
                <>
                  <p className="rial-mcp-verdict">{verdictWord(result)}</p>
                  <p className="rial-mcp-copy rial-mcp-result"><code>{JSON.stringify(result, null, 2)}</code></p>
                </>
              ) : null}
            </div>
          </StepAction>
        </li>
      ) : null}
    </>
  );
};

const TRY_KINDS = { link: 'Link', audit: 'Audit' };

// Link or Audit, as a tablist like the assistants on /mcp-server.
const TryTabs = ({ kinds, selected, onSelect }) => {
  const onKeyDown = event => {
    const at = kinds.indexOf(selected);
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: kinds.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const kind = kinds[(next + kinds.length) % kinds.length];
    onSelect(kind);
    document.getElementById(`try-tab-${kind}`)?.focus();
  };
  return (
    <div className="rial-mcp-tablist rial-try-tablist" role="tablist" onKeyDown={onKeyDown}>
      {kinds.map(kind => (
        <button key={kind} type="button" role="tab" id={`try-tab-${kind}`} aria-selected={kind === selected} aria-controls="try-panel" tabIndex={kind === selected ? 0 : -1} className="rial-mcp-tab" onClick={() => onSelect(kind)}>
          <span>{TRY_KINDS[kind]}</span>
        </button>
      ))}
    </div>
  );
};

const base64url = bytes =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const randomToken = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

// `page` is where the card is and where the sign-in returns; `anchor` is the card's id.
export const ApiKeySteps = ({ page = '/audits', anchor = 'api', kinds = ['audit'] }) => {
  const [api, setApi] = React.useState(null);
  const [kind, setKind] = React.useState(kinds[0]);
  const [key, setKey] = React.useState(null);
  const [error, setError] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [photo, setPhoto] = React.useState(null);
  const [photoNote, setPhotoNote] = React.useState(null);
  const [photoStatus, setPhotoStatus] = React.useState(null);
  const redirectUri = origin => `${origin}${page}`;

  const pick = async file => {
    setPhotoNote(null);
    setPhotoStatus(null);
    if (!PHOTO_TYPE_OK(file)) {
      setPhoto(null);
      setPhotoNote(PHOTO_ERRORS[415]);
      return;
    }
    const fitted = await fitPhoto(file);
    setPhoto({ file, blob: fitted ? fitted.blob : null, name: fitted ? fitted.name : file.name });
    if (!fitted) setPhotoNote(PHOTO_TOO_LARGE);
    else if (fitted.smaller) setPhotoStatus('Over 4 MB: Run sends a smaller copy.');
  };

  React.useEffect(() => {
    const { origin, search } = window.location;
    const base = DOCS_KEY_API[origin];
    if (!base) return;
    setApi(base);
    // api-key-link.js may already have taken them out of the address bar.
    const back = window.__rialDocsKeyReturn;
    delete window.__rialDocsKeyReturn;
    const params = new URLSearchParams(search);
    const code = back ? back.code : params.get('code');
    const failed = back ? back.error : params.get('error');
    const state = back ? back.state : params.get('state');
    if (!code && !failed) {
      // "Get an API key" from another page lands here: bring the card to the top.
      if (window.location.hash === `#${anchor}`) {
        requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView());
      }
      return;
    }
    // The code leaves the address bar and history before anything else.
    window.history.replaceState(window.history.state, '', `${page}#${anchor}`);
    let flow = null;
    try {
      flow = JSON.parse(window.sessionStorage.getItem(DOCS_KEY_FLOW));
      window.sessionStorage.removeItem(DOCS_KEY_FLOW);
    } catch {
      flow = null;
    }
    if (flow && kinds.includes(flow.kind)) setKind(flow.kind);
    document.getElementById(anchor)?.scrollIntoView();
    if (failed || !code || !flow || flow.state !== state) {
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
      window.sessionStorage.setItem(DOCS_KEY_FLOW, JSON.stringify({ verifier, state, kind }));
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

  const signIn = key ? (
    <>
      <p>Your key, shown once. It also works in your own code.</p>
      <StepAction code={key} copies={key} button="Copy" secret inline />
    </>
  ) : api ? (
    <StepAction
      button={busy ? 'Getting your key…' : 'Sign in and get your key'}
      onPress={start}
      busy={busy}
      note={error ? KEY_ERRORS[error] : null}
    />
  ) : (
    <StepAction href={ACCOUNT_KEYS} button="Get an API key" />
  );

  // Both tabs stay mounted, so a link waiting for its photo survives a look at Audit.
  const linkSteps = kinds.includes('link') ? (
    <>
      <LinkCall api={api} apiKey={key} hidden={kind !== 'link'} />
      {api ? null : (
        <li hidden={kind !== 'link'}>
          <p>In a terminal, replace YOUR_API_KEY with your key, run the command and open capture_url.</p>
        </li>
      )}
    </>
  ) : null;
  const audit = kind !== 'audit';
  const auditSteps = !kinds.includes('audit') ? null : api ? (
    <>
      <li hidden={audit}>
        <PhotoPick photo={photo} note={photoNote} status={photoStatus} onPick={pick} />
      </li>
      <li hidden={audit}>
        <p>{key ? 'Run the call.' : 'The call. Replace YOUR_API_KEY.'}</p>
        <RunCall api={api} apiKey={key} photo={photo} />
      </li>
    </>
  ) : (
    <>
      <li hidden={audit}>
        <RunCall />
      </li>
      <li hidden={audit}>
        <p>In a terminal, replace YOUR_API_KEY with your key and photo.jpg with your photo, then run the command.</p>
      </li>
    </>
  );

  return (
    <>
      {kinds.length > 1 ? <TryTabs kinds={kinds} selected={kind} onSelect={setKind} /> : null}
      <ol id={kinds.length > 1 ? 'try-panel' : undefined} role={kinds.length > 1 ? 'tabpanel' : undefined} aria-labelledby={kinds.length > 1 ? `try-tab-${kind}` : undefined}>
        <li>{signIn}</li>
        {linkSteps}
        {auditSteps}
      </ol>
    </>
  );
};
