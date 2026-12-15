// Steps card shared by /mcp-server and /audits: numbered steps, and the action of a
// step written inside that step. Styles: .rial-mcp-* in style.css.
export const StepAction = ({ href, copies, code, button }) => {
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
    <div className="rial-mcp-action">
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
        <button type="button" className="rial-mcp-button" onClick={doCopy}><span className="rial-mcp-label">{button}</span>{arrow}</button>
      )}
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
