function compactText(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeForCompare(value: string) {
  return value
    .replace(/[，。！？、：；,.!?:;\s"'“”‘’（）()【】[\]{}<>《》—-]/g, "")
    .replace(/我是[^，。！？]{1,12}/g, "")
    .replace(/作为[^，。！？]{1,12}/g, "")
    .trim();
}

function toShingles(value: string) {
  const normalized = normalizeForCompare(value);
  if (normalized.length <= 2) {
    return normalized ? new Set([normalized]) : new Set<string>();
  }

  const shingles = new Set<string>();
  for (let index = 0; index < normalized.length - 1; index += 1) {
    shingles.add(normalized.slice(index, index + 2));
  }
  return shingles;
}

function overlapScore(left: Set<string>, right: Set<string>) {
  if (left.size === 0 || right.size === 0) {
    return 0;
  }

  let overlap = 0;
  for (const item of left) {
    if (right.has(item)) {
      overlap += 1;
    }
  }

  return overlap / Math.min(left.size, right.size);
}

export function sanitizeAssistantReply(reply: string, roleName: string) {
  let text = compactText(reply);
  if (!text) {
    return text;
  }

  const role = roleName.trim();
  const escapedRole = escapeRegExp(role);
  const rolePatterns = role
    ? [
        new RegExp(`^(?:我是|作为)${escapedRole}[，。,.、:：\\s-]*`),
        new RegExp(`^我在扮演${escapedRole}[^。！？]*[。！？,，:：\\s-]*`),
        new RegExp(`^我会以${escapedRole}身份回答[：:，。,.、\\s-]*`),
        new RegExp(`^${escapedRole}[：:，。,.、\\s-]+`),
      ]
    : [];

  const genericPatterns = [
    /^我在扮演[^。！？]{1,24}[。！？,，:：\s-]*/,
    /^我会以[^。！？]{1,24}身份回答[：:，。,.、\s-]*/,
    /^我将以[^。！？]{1,24}身份回答[：:，。,.、\s-]*/,
    /^接下来我会[^。！？]{1,36}[。！？,，:：\s-]*/,
    /^接下来我将[^。！？]{1,36}[。！？,，:：\s-]*/,
    /^这个问题我会这样回答[：:，。,.、\s-]*/,
    /^我会这样回答[：:，。,.、\s-]*/,
    /^我的回答是[：:，。,.、\s-]*/,
    /^可以这样理解[：:，。,.、\s-]*/,
  ];

  for (const pattern of [...rolePatterns, ...genericPatterns]) {
    text = text.replace(pattern, "");
  }

  text = compactText(text);
  const semanticLength = normalizeForCompare(text).length;
  return semanticLength < 6 ? "" : text;
}

export function isNearDuplicateReply(previous: string, next: string) {
  const left = normalizeForCompare(previous);
  const right = normalizeForCompare(next);
  if (!left || !right) {
    return false;
  }

  if (left === right || left.includes(right) || right.includes(left)) {
    return true;
  }

  const lengthRatio = Math.min(left.length, right.length) / Math.max(left.length, right.length);
  if (lengthRatio < 0.55) {
    return false;
  }

  return overlapScore(toShingles(left), toShingles(right)) >= 0.72;
}
