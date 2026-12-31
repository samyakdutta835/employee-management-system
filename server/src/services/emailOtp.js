function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}

export async function sendEmailOtp({ email, firstName, code, purpose }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) throw new Error('Email delivery is not configured.');

  const isSignup = purpose === 'SIGNUP';
  const purposeText = isSignup ? 'verify your email address and submit your account request' : 'reset your SCTC password';
  const subject = isSignup ? 'Verify your SCTC email' : 'Your SCTC password reset code';
  const safeName = escapeHtml(firstName || 'there');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: [email],
      subject,
      html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#15221c"><p style="font-size:12px;font-weight:bold;letter-spacing:2px;color:#477058">SCTC WORKSPACE</p><h1 style="font-size:24px">Your verification code</h1><p>Hello ${safeName},</p><p>Use this code to ${purposeText}:</p><p style="margin:28px 0;padding:18px;background:#f1f5f2;border-radius:10px;text-align:center;font-size:32px;font-weight:bold;letter-spacing:8px">${escapeHtml(code)}</p><p>This code expires in 10 minutes and can only be used once. If you did not request it, you can ignore this email.</p><p style="font-size:12px;color:#64736a">For your security, do not share this code with anyone.</p></div>`,
      text: `Hello ${firstName || 'there'},\n\nUse this code to ${purposeText}: ${code}\n\nIt expires in 10 minutes and can only be used once. If you did not request it, ignore this email.`,
    }),
  });
  if (!response.ok) {
    const error = new Error('Verification email provider rejected the request.');
    error.providerStatus = response.status;
    throw error;
  }
  console.log(JSON.stringify({ level: 'info', event: 'verification_email_accepted', purpose, timestamp: new Date().toISOString() }));
}
