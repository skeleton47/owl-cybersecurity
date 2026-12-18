/**
 * Real PostgreSQL Data Service via Supabase JS (RLS-enforced).
 *
 * SECURITY:
 * - Zero localStorage primary DB usage.
 * - Zero hardcoded fake KPIs or fabricated records.
 * - Every query relies on Supabase Auth JWT + PostgreSQL Row Level Security.
 */

import { getSupabaseClient } from './supabase-client.js';
import { authService } from './auth.service.js';
import { SUPABASE_CONFIG } from '../config/supabase.config.js';
import { validateFullName, validateOrgName, validateOrgSlug } from '../utils/validation.js';

function mapDbError(err) {
  const msg = String(err?.message || '').toLowerCase();
  const code = String(err?.code || '');
  if (code === '23505') return 'العنصر ده موجود بالفعل، اختار قيمة مختلفة.';
  if (code === '42501' || msg.includes('row-level security') || msg.includes('permission denied')) {
    return 'معندكش صلاحية لتنفيذ الإجراء ده.';
  }
  if (msg.includes('jwt expired') || code === 'PGRST301') {
    return 'انتهت جلسة تسجيل الدخول. سجل دخولك تاني.';
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'مفيش اتصال بقاعدة البيانات دلوقتي. حاول تاني بعد لحظة.';
  }
  return 'تعذر تنفيذ العملية على قاعدة البيانات حالياً.';
}

async function requireClient() {
  const { client, unconfigured, error } = await getSupabaseClient();
  if (!client) return { ok: false, unconfigured, error, client: null, user: null };
  const identity = await authService.getCurrentIdentity();
  if (!identity.ok || !identity.user) {
    return { ok: false, unconfigured: false, error: 'انتهت جلسة تسجيل الدخول. سجل دخولك تاني.', client: null, user: null };
  }
  return { ok: true, client, user: identity.user, identity };
}

export const dataService = {
  async getDashboardStats() {
    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    const { client, user } = ctx;
    const { data: scans, error } = await client
      .from('scan_history')
      .select('id, scan_type, type_label, target_summary, risk_level, risk_score, headline, advice, created_at')
      .eq('user_id', user.id)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(250);

    if (error) return { ok: false, error: mapDbError(error) };

    const rows = scans || [];
    const totalScans = rows.length;
    const suspiciousMessages = rows.filter((s) => (s.scan_type === 'message' || s.scan_type === 'url') && s.risk_level !== 'safe').length;
    const voiceScans = rows.filter((s) => s.scan_type === 'audio').length;
    const highRisk = rows.filter((s) => s.risk_level === 'high').length;
    const warnCount = rows.filter((s) => s.risk_level === 'warn').length;
    const safeCount = rows.filter((s) => s.risk_level === 'safe').length;

    return {
      ok: true,
      stats: { totalScans, suspiciousMessages, voiceScans, highRisk, warnCount, safeCount },
      scans: rows,
    };
  },

  async getScans({ search = '', level = 'all', sort = 'newest', page = 1, pageSize = 8 } = {}) {
    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    let query = ctx.client
      .from('scan_history')
      .select('id, scan_type, type_label, target_summary, snippet, risk_level, risk_score, headline, advice, analysis_engine, created_at', { count: 'exact' })
      .eq('user_id', ctx.user.id)
      .is('deleted_at', null);

    if (level && level !== 'all') {
      query = query.eq('risk_level', level);
    }
    const cleanSearch = String(search || '').trim();
    if (cleanSearch) {
      const safe = cleanSearch.replaceAll(',', ' ');
      query = query.or(`target_summary.ilike.%${safe}%,type_label.ilike.%${safe}%,headline.ilike.%${safe}%`);
    }

    if (sort === 'oldest') {
      query = query.order('created_at', { ascending: true });
    } else if (sort === 'risk-desc') {
      query = query.order('risk_score', { ascending: false }).order('created_at', { ascending: false });
    } else {
      query = query.order('created_at', { ascending: false });
    }

    const from = Math.max(0, (page - 1) * pageSize);
    const to = from + pageSize - 1;
    const { data, count, error } = await query.range(from, to);

    if (error) return { ok: false, error: mapDbError(error) };
    return { ok: true, items: data || [], total: count || 0 };
  },

  async getScanDetails(scanId) {
    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    const [msgRes, urlRes, audioRes] = await Promise.all([
      ctx.client.from('message_analysis').select('*').eq('scan_id', scanId).maybeSingle(),
      ctx.client.from('url_analysis').select('*').eq('scan_id', scanId).maybeSingle(),
      ctx.client.from('audio_analysis').select('*').eq('scan_id', scanId).maybeSingle(),
    ]);

    return {
      ok: true,
      messageDetail: msgRes.data || null,
      urlDetail: urlRes.data || null,
      audioDetail: audioRes.data || null,
    };
  },

  async createScanWithDetails({ scan, messageDetail = null, urlDetail = null, audioDetail = null }) {
    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    const activeOrgId = ctx.identity.memberships?.[0]?.organization_id || null;

    const { data: insertedScan, error: scanErr } = await ctx.client
      .from('scan_history')
      .insert({
        user_id: ctx.user.id,
        organization_id: activeOrgId,
        scan_type: scan.scanType,
        source: scan.source || 'web',
        type_label: String(scan.typeLabel || '').slice(0, 60),
        target_summary: String(scan.targetSummary || '').slice(0, 240),
        snippet: scan.snippet ? String(scan.snippet).slice(0, 2000) : null,
        risk_level: scan.riskLevel,
        risk_score: Math.max(0, Math.min(100, Math.round(Number(scan.riskScore || 0)))),
        headline: String(scan.headline || '').slice(0, 400),
        advice: scan.advice ? String(scan.advice).slice(0, 800) : null,
        analysis_engine: scan.analysisEngine || 'heuristic_v1',
        is_demo_sample: Boolean(scan.isDemoSample),
      })
      .select('id, created_at')
      .single();

    if (scanErr || !insertedScan) {
      return { ok: false, error: mapDbError(scanErr) };
    }

    const childWrites = [];
    if (messageDetail) {
      childWrites.push(
        ctx.client.from('message_analysis').insert({
          scan_id: insertedScan.id,
          user_id: ctx.user.id,
          channel: messageDetail.channel || 'other',
          message_text: String(messageDetail.messageText || '').slice(0, 10000),
          matched_phrases: messageDetail.matchedPhrases || [],
          reasons: messageDetail.reasons || [],
          attachment_name: messageDetail.attachmentName || null,
          attachment_mime: messageDetail.attachmentMime || null,
          attachment_size_bytes: messageDetail.attachmentSizeBytes ?? null,
        })
      );
    }
    if (urlDetail) {
      childWrites.push(
        ctx.client.from('url_analysis').insert({
          scan_id: insertedScan.id,
          user_id: ctx.user.id,
          raw_url: String(urlDetail.rawUrl || '').slice(0, 2048),
          normalized_domain: String(urlDetail.normalizedDomain || '').slice(0, 255),
          scheme: urlDetail.scheme || 'other',
          ssl_status: urlDetail.sslStatus || null,
          impersonated_brand: urlDetail.impersonatedBrand || null,
          similarity_label: urlDetail.similarityLabel || null,
          is_shortener: Boolean(urlDetail.isShortener),
          is_ip_literal: Boolean(urlDetail.isIpLiteral),
          suspicious_tld: Boolean(urlDetail.suspiciousTld),
        })
      );
    }
    if (audioDetail) {
      childWrites.push(
        ctx.client.from('audio_analysis').insert({
          scan_id: insertedScan.id,
          user_id: ctx.user.id,
          filename: String(audioDetail.filename || 'audio').slice(0, 255),
          mime_type: audioDetail.mimeType || null,
          file_size_bytes: audioDetail.fileSizeBytes ?? null,
          duration_seconds: audioDetail.durationSeconds ?? null,
          transcript: audioDetail.transcript ? String(audioDetail.transcript).slice(0, 20000) : null,
          indicators: audioDetail.indicators || [],
          deepfake_score: audioDetail.deepfakeScore ?? null,
          deepfake_confidence: audioDetail.deepfakeConfidence || null,
          deepfake_note: audioDetail.deepfakeNote || null,
        })
      );
    }

    if (childWrites.length) {
      await Promise.all(childWrites);
    }

    window.dispatchEvent(new CustomEvent('owl:state-changed', { detail: { scanId: insertedScan.id } }));
    return { ok: true, id: insertedScan.id, createdAt: insertedScan.created_at };
  },

  async softDeleteScan(scanId) {
    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    const { error } = await ctx.client
      .from('scan_history')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', scanId)
      .eq('user_id', ctx.user.id);

    if (error) return { ok: false, error: mapDbError(error) };
    window.dispatchEvent(new CustomEvent('owl:state-changed'));
    return { ok: true };
  },

  async wipeMyScans() {
    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    const { error } = await ctx.client
      .from('scan_history')
      .update({ deleted_at: new Date().toISOString() })
      .eq('user_id', ctx.user.id)
      .is('deleted_at', null);

    if (error) return { ok: false, error: mapDbError(error) };
    window.dispatchEvent(new CustomEvent('owl:state-changed'));
    return { ok: true };
  },

  async getNotifications() {
    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    const { data, error } = await ctx.client
      .from('notifications')
      .select('id, title, body, severity, category, action_url, read_at, created_at')
      .eq('user_id', ctx.user.id)
      .order('created_at', { ascending: false })
      .limit(20);

    if (error) return { ok: false, error: mapDbError(error) };
    return { ok: true, items: data || [] };
  },

  async markAllNotificationsRead() {
    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    const { error } = await ctx.client
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', ctx.user.id)
      .is('read_at', null);

    if (error) return { ok: false, error: mapDbError(error) };
    window.dispatchEvent(new CustomEvent('owl:state-changed'));
    return { ok: true };
  },

  async getProfileAndSettings() {
    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    const [profileRes, settingsRes] = await Promise.all([
      ctx.client.from('user_profiles').select('*').eq('id', ctx.user.id).maybeSingle(),
      ctx.client.from('user_settings').select('*').eq('user_id', ctx.user.id).maybeSingle(),
    ]);

    if (profileRes.error) return { ok: false, error: mapDbError(profileRes.error) };
    if (settingsRes.error) return { ok: false, error: mapDbError(settingsRes.error) };

    return { ok: true, profile: profileRes.data, settings: settingsRes.data, roles: ctx.identity.roles };
  },

  async updateProfile({ fullName, preferredLanguage }) {
    const nameErr = validateFullName(fullName);
    if (nameErr) return { ok: false, error: nameErr };

    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    const { error } = await ctx.client
      .from('user_profiles')
      .update({
        full_name: fullName.trim(),
        preferred_language: preferredLanguage === 'en' ? 'en' : 'ar-EG',
      })
      .eq('id', ctx.user.id);

    if (error) return { ok: false, error: mapDbError(error) };
    await authService.getCurrentIdentity({ forceRefresh: true });
    window.dispatchEvent(new CustomEvent('owl:state-changed'));
    return { ok: true, message: 'تمام! تم حفظ تعديلات حسابك في قاعدة البيانات.' };
  },

  async updateSettings(patch) {
    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    const allowed = {};
    for (const key of ['high_risk_alerts', 'auto_delete_audio', 'weekly_digest', 'suspicious_login_alerts']) {
      if (typeof patch[key] === 'boolean') allowed[key] = patch[key];
    }

    const { error } = await ctx.client
      .from('user_settings')
      .update(allowed)
      .eq('user_id', ctx.user.id);

    if (error) return { ok: false, error: mapDbError(error) };
    return { ok: true };
  },

  async getMyAuditLogs(limit = 15) {
    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    const { data, error } = await ctx.client
      .from('security_audit_logs')
      .select('id, event_type, resource_type, created_at, metadata')
      .eq('actor_user_id', ctx.user.id)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) return { ok: false, error: mapDbError(error) };
    return { ok: true, items: data || [] };
  },

  async getMyOrganizations() {
    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    const { data, error } = await ctx.client
      .from('organization_members')
      .select('id, organization_id, department, org_role, status, joined_at, organizations(id, name, slug, plan, owner_id, privacy_mode)')
      .eq('user_id', ctx.user.id)
      .eq('status', 'active');

    if (error) return { ok: false, error: mapDbError(error) };
    return { ok: true, memberships: data || [] };
  },

  async createOrganization({ name, slug }) {
    const nameErr = validateOrgName(name);
    if (nameErr) return { ok: false, error: nameErr };
    const slugErr = validateOrgSlug(slug);
    if (slugErr) return { ok: false, error: slugErr };

    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    const { data, error } = await ctx.client
      .from('organizations')
      .insert({
        name: name.trim(),
        slug: slug.trim().toLowerCase(),
        owner_id: ctx.user.id,
      })
      .select('id, name, slug, plan')
      .single();

    if (error) return { ok: false, error: mapDbError(error) };
    await authService.getCurrentIdentity({ forceRefresh: true });
    return { ok: true, organization: data };
  },

  async getOrgOverview(orgId) {
    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    const [summaryRes, membersRes] = await Promise.all([
      ctx.client
        .from('org_department_threat_summary')
        .select('*')
        .eq('organization_id', orgId),
      ctx.client
        .from('organization_members')
        .select('id, user_id, department, org_role, status, joined_at, user_profiles(full_name, email)')
        .eq('organization_id', orgId)
        .order('joined_at', { ascending: true }),
    ]);

    if (summaryRes.error) return { ok: false, error: mapDbError(summaryRes.error) };
    if (membersRes.error) return { ok: false, error: mapDbError(membersRes.error) };

    return {
      ok: true,
      departments: summaryRes.data || [],
      members: membersRes.data || [],
    };
  },

  async updateOrgMemberRole(memberId, orgRole) {
    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    const { error } = await ctx.client
      .from('organization_members')
      .update({ org_role: orgRole })
      .eq('id', memberId);

    if (error) return { ok: false, error: mapDbError(error) };
    return { ok: true };
  },

  async removeOrgMember(memberId) {
    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    const { error } = await ctx.client
      .from('organization_members')
      .delete()
      .eq('id', memberId);

    if (error) return { ok: false, error: mapDbError(error) };
    return { ok: true };
  },

  async getActiveSessions() {
    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    const { data: sessionData } = await ctx.client.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (!token) return { ok: false, error: 'انتهت جلسة تسجيل الدخول. سجل دخولك تاني.' };

    try {
      const res = await fetch(`${SUPABASE_CONFIG.url}/functions/v1/sessions`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) return { ok: false, error: json?.error || 'تعذر جلب الجلسات النشطة.' };
      return { ok: true, sessions: json.sessions || [] };
    } catch {
      return { ok: false, error: 'ميزة إدارة الجلسات التفصيلية هتشتغل بعد نشر دالة sessions على Supabase.' };
    }
  },

  async revokeSession(sessionId) {
    const ctx = await requireClient();
    if (!ctx.ok) return ctx;

    const { data: sessionData } = await ctx.client.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (!token) return { ok: false, error: 'انتهت جلسة تسجيل الدخول.' };

    try {
      const res = await fetch(`${SUPABASE_CONFIG.url}/functions/v1/sessions?id=${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) return { ok: false, error: json?.error || 'تعذر إنهاء الجلسة.' };
      return { ok: true };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بخدمة الجلسات حالياً.' };
    }
  },
};
