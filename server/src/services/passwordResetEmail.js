export async function sendPasswordResetEmail({ email, firstName, resetUrl }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) throw new Error('Password reset email is not configured.');

  const safeName = String(firstName || 'there').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  const safeUrl = String(resetUrl).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: [email],
      subject: 'Reset your SCTC password',
      html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#15221c"><p style="font-size:12px;font-weight:bold;letter-spacing:2px;color:#477058">SCTC WORKSPACE</p><h1 style="font-size:24px">Reset your password</h1><p>Hello ${safeName},</p><p>We received a request to reset your SCTC account password. This link expires in 30 minutes and can only be used once.</p><p style="margin:28px 0"><a href="${safeUrl}" style="background:#a9c9ad;color:#10221f;text-decoration:none;padding:13px 18px;border-radius:9px;font-weight:bold">Choose a new password</a></p><p>If you did not request this, you can ignore this email. Your password will stay the same.</p><p style="font-size:12px;color:#64736a">For security, do not share this link with anyone.</p></div>`,
      text: `Hello ${firstName || 'there'},\n\nWe received a request to reset your SCTC password. Open this link within 30 minutes to choose a new password:\n${resetUrl}\n\nIf you did not request this, ignore this email.`,
    }),
  });
  if (!response.ok) throw new Error(`Password reset email delivery failed (${response.status}).`);
}
