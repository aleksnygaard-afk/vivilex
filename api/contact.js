// Contact form endpoint for vivi-lex.com — sends the form to the firm's mailbox via Resend.
// Required Vercel environment variable: RESEND_API_KEY
// Optional: CONTACT_TO (default info@vivi-lex.com), CONTACT_FROM_ADDRESS (default website@vivi-lex.com)
const LIMITS = { name: 120, phone: 60, email: 160, area: 120, language: 60, message: 5000 };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ALLOWED = /^https:\/\/((www\.)?vivi-lex\.com|vivilex[a-z0-9-]*\.vercel\.app)$/;

module.exports = async (req, res) => {
  const origin = req.headers.origin || '';
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false }); }
  if (origin && !ALLOWED.test(origin)) return res.status(403).json({ ok: false });

  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = null; } }
  if (!b || typeof b !== 'object') return res.status(400).json({ ok: false });
  if (b.website) return res.status(200).json({ ok: true }); // honeypot: silently drop bots

  const f = {};
  for (const k of Object.keys(LIMITS)) f[k] = String(b[k] ?? '').trim().slice(0, LIMITS[k]);
  const validEmail = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(f.email);
  if (!f.name || !f.message || !validEmail) return res.status(400).json({ ok: false, error: 'missing' });

  const key = process.env.RESEND_API_KEY;
  if (!key) return res.status(503).json({ ok: false, error: 'not configured' });

  const rows = [['Name', f.name], ['Phone / WhatsApp', f.phone], ['Email', f.email], ['Area of law', f.area], ['Preferred language', f.language]]
    .filter(([, v]) => v);
  const html = '<h2 style="font-family:Georgia,serif;color:#0d1b2e">New consultation request — vivi-lex.com</h2>' +
    '<table cellpadding="6" style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">' +
    rows.map(([k, v]) => `<tr><td style="color:#8a6d1f;font-weight:bold;vertical-align:top">${esc(k)}</td><td>${esc(v)}</td></tr>`).join('') +
    '</table><h3 style="font-family:Arial,sans-serif;color:#0d1b2e">Message</h3>' +
    `<p style="font-family:Arial,sans-serif;font-size:14px;white-space:pre-wrap">${esc(f.message)}</p>`;
  const text = rows.map(([k, v]) => `${k}: ${v}`).join('\n') + `\n\nMessage:\n${f.message}`;

  const payload = {
    from: `${f.name.replace(/["<>\r\n,;]/g, '').slice(0, 60)} via Vivilex Website <${process.env.CONTACT_FROM_ADDRESS || 'website@vivi-lex.com'}>`,
    to: [process.env.CONTACT_TO || 'info@vivi-lex.com'],
    subject: `Website consultation request — ${f.name}${f.area ? ' — ' + f.area : ''}`,
    html, text,
    reply_to: f.email,
  };

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!r.ok) { console.error('Resend error', r.status, await r.text()); return res.status(502).json({ ok: false }); }
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('Send failed', e);
    return res.status(502).json({ ok: false });
  }
};
