// Injected into every HTML page the editor serves, so a new upstream page picks
// up the ARVE shell without a copy of the markup. The snippet is skipped when a
// page already includes it.
const SNIPPET = `<link rel="icon" href="/arve/branding/icon-32.png">
<link rel="apple-touch-icon" href="/arve/branding/icon-256.png">
<link rel="stylesheet" href="/arve/ui/brand.css">
<script type="module" src="/arve/ui/shell.js"></script>`;

export function brandHtml(html) {
  if (typeof html !== 'string' || html.includes('/arve/ui/shell.js')) return html;
  let out = html.replaceAll('ContentSkills', 'ARVE');
  if (out.includes('</head>')) out = out.replace('</head>', `${SNIPPET}\n</head>`);
  else out = `${SNIPPET}\n${out}`;
  return out;
}
