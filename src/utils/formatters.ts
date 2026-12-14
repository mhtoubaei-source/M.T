export function toFaDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

export function formatCurrency(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const formatted = abs.toLocaleString('fa-IR');
  return amount < 0 ? `-${formatted} تومان` : `${formatted} تومان`;
}

export function formatMinutesToPersian(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) {
    return `${safe.toLocaleString('fa-IR')} دقیقه`;
  }
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (m === 0) {
    return `${h.toLocaleString('fa-IR')} ساعت`;
  }
  return `${h.toLocaleString('fa-IR')} ساعت و ${m.toLocaleString('fa-IR')} دقیقه`;
}

export function formatScore(score: number): string {
  return score.toLocaleString('fa-IR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

export function formatPercent(part: number, total: number): string {
  if (total <= 0) return '۰٪';
  const pct = Math.round((part / total) * 100);
  return `${pct.toLocaleString('fa-IR')}٪`;
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizeMissReasonsList(reasons: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of reasons) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim().slice(0, 120);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push(cleaned);
  }
  return result;
}

export function getBlockMissReasons(block: {
  missReasons?: ReadonlyArray<string>;
  missReasonTag?: string;
}): string[] {
  const fromArray = Array.isArray(block.missReasons)
    ? normalizeMissReasonsList(block.missReasons)
    : [];
  if (fromArray.length > 0) {
    return fromArray;
  }
  if (typeof block.missReasonTag === 'string' && block.missReasonTag.trim()) {
    return [block.missReasonTag.trim()];
  }
  return [];
}

export function formatBlockMissReasonsDisplay(block: {
  missReasons?: ReadonlyArray<string>;
  missReasonTag?: string;
  missReasonText?: string;
}): string {
  const reasons = getBlockMissReasons(block);
  const reasonsPart = reasons.join('، ');
  const textPart = typeof block.missReasonText === 'string' ? block.missReasonText.trim() : '';
  return [reasonsPart, textPart].filter(Boolean).join(' — ');
}

