/**
 * Egyptian Arabic formatting & risk-level badge helpers.
 */

export function formatTimestamp(isoString) {
  if (!isoString) return 'دلوقتي';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return String(isoString);
  const diffMin = Math.floor((Date.now() - date.getTime()) / 60000);
  if (diffMin < 1) return 'دلوقتي';
  if (diffMin < 60) return `منذ ${diffMin} دقيقة`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `منذ ${diffHrs} ساعة`;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

export function formatDateTimeExact(isoString) {
  const date = new Date(isoString || Date.now());
  if (Number.isNaN(date.getTime())) return String(isoString || '');
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

export function formatFileSize(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.round(seconds || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function getRiskMeta(level) {
  switch (level) {
    case 'high':
      return {
        label: 'خطورة عالية',
        badgeClass: 'bg-secondary-container text-on-secondary-container',
        borderClass: 'border-secondary-container',
        textClass: 'text-secondary',
        icon: 'gpp_maybe',
      };
    case 'warn':
      return {
        label: 'محتاج تاخد بالك',
        badgeClass: 'bg-tertiary-container text-on-tertiary-container',
        borderClass: 'border-tertiary-container',
        textClass: 'text-tertiary-container',
        icon: 'warning',
      };
    default:
      return {
        label: 'مفيش علامات احتيال واضحة',
        badgeClass: 'bg-surface-container-high border border-primary text-primary',
        borderClass: 'border-primary',
        textClass: 'text-primary',
        icon: 'verified_user',
      };
  }
}
