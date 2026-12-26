import crypto from "node:crypto";

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;
const SALT_BYTES = 16;
const HASH_PREFIX = "scrypt";

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

export interface PasswordValidationResult {
  ok: boolean;
  error?: string;
}

export function validatePasswordStrength(
  password: string,
): PasswordValidationResult {
  if (typeof password !== "string" || password.length === 0) {
    return { ok: false, error: "Mật khẩu không được để trống" };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự`,
    };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Mật khẩu tối đa ${MAX_PASSWORD_LENGTH} ký tự`,
    };
  }
  if (!/[a-z]/.test(password)) {
    return {
      ok: false,
      error: "Mật khẩu phải chứa ít nhất 1 chữ cái thường",
    };
  }
  if (!/[A-Z]/.test(password)) {
    return {
      ok: false,
      error: "Mật khẩu phải chứa ít nhất 1 chữ cái in hoa",
    };
  }
  if (!/[0-9]/.test(password)) {
    return {
      ok: false,
      error: "Mật khẩu phải chứa ít nhất 1 chữ số",
    };
  }
  if (!/[^a-zA-Z0-9\s]/.test(password)) {
    return {
      ok: false,
      error: "Mật khẩu phải chứa ít nhất 1 ký tự đặc biệt (ví dụ: !@#$%^&*)",
    };
  }
  return { ok: true };
}

function scryptAsync(
  password: string,
  salt: string,
  keyLen: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      keyLen,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(derivedKey);
      },
    );
  });
}

export async function hashPassword(plain: string): Promise<string> {
  const saltHex = crypto.randomBytes(SALT_BYTES).toString("hex");
  const derived = await scryptAsync(plain, saltHex, KEY_LEN);
  return `${HASH_PREFIX}$${saltHex}$${derived.toString("hex")}`;
}

export async function verifyPassword(
  plain: string,
  stored: string,
): Promise<boolean> {
  if (!plain || !stored) {
    return false;
  }

  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== HASH_PREFIX) {
    return false;
  }

  const [, saltHex, hashHex] = parts;
  if (!saltHex || !hashHex) {
    return false;
  }

  let expectedBuffer: Buffer;
  try {
    expectedBuffer = Buffer.from(hashHex, "hex");
  } catch {
    return false;
  }

  if (expectedBuffer.length !== KEY_LEN) {
    return false;
  }

  const actualBuffer = await scryptAsync(plain, saltHex, KEY_LEN);
  if (actualBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(actualBuffer, expectedBuffer);
}
