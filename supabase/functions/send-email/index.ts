/**
 * Supabase Auth "Send Email" Hook using Resend.
 * Sends branded Egyptian Arabic HTML emails for signup confirmation,
 * password recovery, email changes, and security notifications.
 *
 * Required Supabase secrets (set via `supabase secrets set`):
 *   - RESEND_API_KEY
 *   - SEND_EMAIL_HOOK_SECRET (format: v1,whsec_<base64>)
 *   - OWL_EMAIL_FROM (e.g. "بومه (OWL) <no-reply@auth.yourdomain.com>")
 *
 * NOTE on email_change token fields (per Supabase Auth Hooks docs):
 *   - token_hash_new pairs with user.email (current email) and token
 *   - token_hash pairs with user.new_email (new email) and token_new
 */

import { Webhook } from 'https://esm.sh/standardwebhooks@1.0.0';
import { Resend } from 'npm:resend@4.1.2';

interface HookPayload {
  user: {
    id: string;
    email: string;
    new_email?: string;
    user_metadata?: { full_name?: string };
  };
  email_data: {
    token: string;
    token_hash: string;
    redirect_to: string;
    email_action_type: string;
    site_url: string;
    token_new?: string;
    token_hash_new?: string;
  };
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderShell(title: string, bodyHtml: string, accent = '#00E5A3'): string {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#0C0E13;font-family:'IBM Plex Sans Arabic',Arial,sans-serif;color:#E8E8ED;direction:rtl;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#0C0E13;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;background:#141720;border:1px solid ${accent};border-radius:16px;overflow:hidden;">
        <tr><td style="padding:20px 28px;background:#10131A;border-bottom:1px solid #2A3142;">
          <span style="font-size:22px;font-weight:800;color:#00E5A3;">بومه (OWL)</span>
        </td></tr>
        <tr><td style="padding:28px;text-align:right;line-height:1.8;">${bodyHtml}</td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

function buildVerifyUrl(supabaseUrl: string, tokenHash: string, type: string, redirectTo: string): string {
  const url = new URL('/auth/v1/verify', supabaseUrl);
  url.searchParams.set('token', tokenHash);
  url.searchParams.set('type', type);
  if (redirectTo) url.searchParams.set('redirect_to', redirectTo);
  return url.toString();
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const resendKey = Deno.env.get('RESEND_API_KEY');
  const rawSecret = Deno.env.get('SEND_EMAIL_HOOK_SECRET');
  const fromEmail = Deno.env.get('OWL_EMAIL_FROM') || 'OWL Security <no-reply@auth.owl-security.local>';
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';

  if (!resendKey || !rawSecret) {
    return new Response(JSON.stringify({ error: 'Email service secrets are not configured.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const payload = await req.text();
    const headers = Object.fromEntries(req.headers);
    const secret = rawSecret.replace(/^v1,whsec_/, '');
    const wh = new Webhook(secret);
    const { user, email_data } = wh.verify(payload, headers) as HookPayload;

    const resend = new Resend(resendKey);
    const action = email_data.email_action_type;
    const redirectTo = email_data.redirect_to || email_data.site_url;

    const sends: Promise<{ error: unknown }>[] = [];

    if (action === 'signup') {
      const link = buildVerifyUrl(supabaseUrl, email_data.token_hash, 'signup', redirectTo);
      sends.push(resend.emails.send({
        from: fromEmail,
        to: [user.email],
        subject: 'أكّد بريدك الإلكتروني — بومه (OWL)',
        html: renderShell(
          'تأكيد البريد الإلكتروني',
          `<h1 style="margin:0 0 12px;font-size:20px;">أهلاً بيك في OWL 👋</h1>
           <p style="color:#B4BCCB;">حسابك اتعمل بنجاح. فاضل بس تأكد بريدك الإلكتروني عشان نفعّله.</p>
           <p style="text-align:center;margin:24px 0;"><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 28px;background:#00E5A3;color:#081512;text-decoration:none;border-radius:8px;font-weight:700;">تأكيد البريد الإلكتروني</a></p>
           <p style="font-size:13px;color:#8B95A7;">أو استخدم كود التحقق ده: <strong style="color:#38BDF8;font-family:monospace;letter-spacing:3px;">${escapeHtml(email_data.token)}</strong></p>`
        ),
      }));
    } else if (action === 'recovery') {
      const link = buildVerifyUrl(supabaseUrl, email_data.token_hash, 'recovery', redirectTo);
      sends.push(resend.emails.send({
        from: fromEmail,
        to: [user.email],
        subject: 'إعادة تعيين كلمة المرور — بومه (OWL)',
        html: renderShell(
          'إعادة تعيين كلمة المرور',
          `<h1 style="margin:0 0 12px;font-size:20px;">طلب إعادة تعيين كلمة المرور</h1>
           <p style="color:#B4BCCB;">دوس على الزر تحت عشان تختار كلمة مرور جديدة. الرابط صالح لمدة محددة وبيُستخدم مرة واحدة بس.</p>
           <p style="text-align:center;margin:24px 0;"><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 28px;background:#38BDF8;color:#07131B;text-decoration:none;border-radius:8px;font-weight:700;">غيّر كلمة المرور</a></p>
           <p style="font-size:12px;color:#8B95A7;">لو ماطلبتش ده، تجاهل الرسالة وحسابك آمن.</p>`,
          '#38BDF8'
        ),
      }));
    } else if (action === 'email_change') {
      if (email_data.token_hash_new && user.email) {
        const oldLink = buildVerifyUrl(supabaseUrl, email_data.token_hash_new, 'email_change', redirectTo);
        sends.push(resend.emails.send({
          from: fromEmail,
          to: [user.email],
          subject: 'تأكيد تغيير البريد الحالي — بومه (OWL)',
          html: renderShell(
            'تأكيد تغيير البريد',
            `<h1 style="margin:0 0 12px;font-size:20px;">طلب تغيير البريد الإلكتروني</h1>
             <p style="color:#B4BCCB;">أكد إنك صاحب طلب تغيير البريد الإلكتروني الحالي.</p>
             <p style="text-align:center;margin:24px 0;"><a href="${escapeHtml(oldLink)}" style="display:inline-block;padding:12px 28px;background:#38BDF8;color:#07131B;text-decoration:none;border-radius:8px;font-weight:700;">تأكيد من البريد الحالي</a></p>`,
            '#38BDF8'
          ),
        }));
      }
      if (email_data.token_hash && user.new_email) {
        const newLink = buildVerifyUrl(supabaseUrl, email_data.token_hash, 'email_change', redirectTo);
        sends.push(resend.emails.send({
          from: fromEmail,
          to: [user.new_email],
          subject: 'تأكيد بريدك الإلكتروني الجديد — بومه (OWL)',
          html: renderShell(
            'تأكيد البريد الجديد',
            `<h1 style="margin:0 0 12px;font-size:20px;">أكّد بريدك الجديد</h1>
             <p style="color:#B4BCCB;">دوس هنا عشان تربط البريد ده بحسابك في OWL.</p>
             <p style="text-align:center;margin:24px 0;"><a href="${escapeHtml(newLink)}" style="display:inline-block;padding:12px 28px;background:#00E5A3;color:#081512;text-decoration:none;border-radius:8px;font-weight:700;">تأكيد البريد الجديد</a></p>`
          ),
        }));
      }
    } else if (action.endsWith('_notification')) {
      sends.push(resend.emails.send({
        from: fromEmail,
        to: [user.email],
        subject: 'تنبيه أمني لحسابك — بومه (OWL)',
        html: renderShell(
          'تنبيه أمني',
          `<h1 style="margin:0 0 12px;font-size:20px;color:#FB7185;">تنبيه أمني لحسابك</h1>
           <p style="color:#B4BCCB;">تم تسجيل تغيير أمني مهم على حسابك (${escapeHtml(action.replace(/_notification$/, '').replaceAll('_', ' '))}). لو مش إنت اللي عملت ده، غيّر كلمة المرور فوراً وسجل خروج من كل الجلسات.</p>`,
          '#F43F5E'
        ),
      }));
    }

    const results = await Promise.all(sends);
    const failed = results.find((r) => Boolean(r?.error));
    if (failed) {
      throw new Error('Email provider delivery failed.');
    }

    return new Response(JSON.stringify({}), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    // Do NOT log tokens, secrets, or email body
    console.error('[send-email-hook] error:', (err as Error)?.name || 'UnknownError');
    return new Response(JSON.stringify({ error: { message: 'Failed to verify or dispatch email.' } }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
