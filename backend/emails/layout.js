const DEFAULT_COLOR = '#554fd8';
const ENTITIES = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};

// Names and messages are plain text. Escape them before passing them to a markup helper.
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ENTITIES[character]);
const title = (html) => `<h2 style="margin:0 0 16px;font-size:22px;line-height:1.3">${html}</h2>`;
const code = (html) => `<p style="margin:0;font-size:32px;font-weight:700;letter-spacing:4px">${html}</p>`;
const paragraph = (html) => `<p style="margin:0 0 12px">${html}</p>`;
const link = (url, html) => `<a href="${escapeHtml(url)}" style="color:#4137a0">${html}</a>`;
const button = (url, label) => `<a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 24px;border-radius:8px;background:#4137a0;color:#fff;font-weight:700;text-decoration:none">${label}</a>`;
const spacer = '<div aria-hidden="true" style="height:16px;line-height:16px">&nbsp;</div>';

function layout({heading, body, footer, color}) {
    const accent = /^#[0-9a-f]{6}$/i.test(color ?? '') ? color : DEFAULT_COLOR;
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;background:#f2f0f8;color:#292443;font:16px/1.5 Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td align="center" style="padding:24px 12px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px;border-top:5px solid ${accent}">
        <tr><td style="padding:24px 28px 12px;font-size:19px;font-weight:700">${escapeHtml(heading)}</td></tr>
        <tr><td style="padding:12px 28px 28px">${body}</td></tr>
        ${footer ? `<tr><td style="padding:16px 28px;border-top:1px solid #e4e6ef;color:#56516c;font-size:14px">${footer}</td></tr>` : ''}
      </table>
    </td>
  </tr></table>
</body>
</html>`;
}

module.exports = {escapeHtml, title, code, paragraph, link, button, spacer, layout};
