export type EmailProviderFamily = "gmail" | "outlook" | "yahoo";

export const ALLOWED_GMAIL_DOMAINS = ["gmail.com", "googlemail.com"] as const;

export const ALLOWED_OUTLOOK_DOMAINS = [
  "outlook.com",
  "outlook.com.vn",
  "outlook.vn",
  "outlook.co.uk",
  "outlook.fr",
  "outlook.de",
  "outlook.jp",
  "outlook.sg",
  "outlook.com.au",
  "outlook.kr",
  "outlook.in",
  "outlook.es",
  "outlook.it",
  "outlook.ca",
  "outlook.com.br",
  "outlook.co.id",
  "outlook.co.th",
  "outlook.my",
  "outlook.ph",
  "outlook.com.tw",
  "outlook.hk",
] as const;

export const ALLOWED_YAHOO_DOMAINS = [
  "yahoo.com",
  "yahoo.com.vn",
  "yahoo.vn",
  "yahoo.co.uk",
  "yahoo.co.jp",
  "yahoo.fr",
  "yahoo.de",
  "yahoo.com.au",
  "yahoo.com.sg",
  "yahoo.ca",
  "yahoo.in",
  "yahoo.co.id",
  "yahoo.com.tw",
  "yahoo.com.hk",
  "yahoo.com.my",
  "yahoo.com.ph",
  "yahoo.es",
  "yahoo.it",
  "yahoo.com.br",
  "ymail.com",
] as const;

const GMAIL_DOMAIN_SET = new Set<string>(ALLOWED_GMAIL_DOMAINS);
const OUTLOOK_DOMAIN_SET = new Set<string>(ALLOWED_OUTLOOK_DOMAINS);
const YAHOO_DOMAIN_SET = new Set<string>(ALLOWED_YAHOO_DOMAINS);

const LOCAL_PART_PATTERN = /^[a-z0-9._-]+$/;
const MAX_EMAIL_LENGTH = 254;
const MAX_LOCAL_PART_LENGTH = 64;

export type EmailValidationResult =
  | {
      ok: true;
      email: string;
      canonicalEmail: string;
      domain: string;
      provider: EmailProviderFamily;
    }
  | {
      ok: false;
      error: string;
    };

export function getEmailProviderFamily(
  domain: string,
): EmailProviderFamily | null {
  const normalized = domain.trim().toLowerCase();
  if (GMAIL_DOMAIN_SET.has(normalized)) {
    return "gmail";
  }
  if (OUTLOOK_DOMAIN_SET.has(normalized)) {
    return "outlook";
  }
  if (YAHOO_DOMAIN_SET.has(normalized)) {
    return "yahoo";
  }
  return null;
}

export function normalizeAndValidateEmail(raw: string): EmailValidationResult {
  if (typeof raw !== "string") {
    return { ok: false, error: "Địa chỉ email không hợp lệ" };
  }

  const email = raw.trim().toLowerCase();
  if (!email) {
    return { ok: false, error: "Vui lòng nhập địa chỉ email" };
  }
  if (email.length > MAX_EMAIL_LENGTH) {
    return { ok: false, error: "Địa chỉ email quá dài (tối đa 254 ký tự)" };
  }

  const atParts = email.split("@");
  if (atParts.length !== 2) {
    return { ok: false, error: "Định dạng email không hợp lệ" };
  }

  const [localPart, domain] = atParts;
  if (!localPart || !domain) {
    return { ok: false, error: "Định dạng email không hợp lệ" };
  }

  if (localPart.includes("+")) {
    return {
      ok: false,
      error:
        "Không chấp nhận bí danh chứa dấu '+' trong email để chống tạo nhiều tài khoản",
    };
  }

  if (localPart.length > MAX_LOCAL_PART_LENGTH) {
    return { ok: false, error: "Phần tên email quá dài" };
  }
  if (!LOCAL_PART_PATTERN.test(localPart)) {
    return {
      ok: false,
      error: "Phần tên email chỉ được chứa chữ, số, dấu '.', '_' hoặc '-'",
    };
  }
  if (
    localPart.startsWith(".") ||
    localPart.endsWith(".") ||
    localPart.includes("..")
  ) {
    return { ok: false, error: "Định dạng email không hợp lệ" };
  }

  const provider = getEmailProviderFamily(domain);
  if (!provider) {
    return {
      ok: false,
      error:
        "Chỉ chấp nhận email Gmail, Outlook, Yahoo (bao gồm các biến thể khu vực như .com.vn, .vn, .co.uk, .co.jp...)",
    };
  }

  let canonicalEmail = `${localPart}@${domain}`;
  if (provider === "gmail") {
    const strippedLocal = localPart.replace(/\./g, "");
    canonicalEmail = `${strippedLocal}@gmail.com`;
  }

  return {
    ok: true,
    email,
    canonicalEmail,
    domain,
    provider,
  };
}

export const ALLOWED_EMAIL_SUMMARY =
  "Gmail, Outlook, Yahoo (và biến thể khu vực như .com.vn, .vn, .co.uk, .co.jp...)";
