#!/usr/bin/env node
// ── AetherFlix Security Setup Helper ─────────────────────────────────────────
// Run locally: node scripts/setup-security.js
// Generates:
//   1. TOTP_SECRET         -> Enter into Google Authenticator on YOUR phone
//   2. AUTH_JWT_SECRET     -> Signs 180-day device sessions & 12-hour admin tokens
//   3. ADMIN_USERNAME      -> Your custom admin username
//   4. ADMIN_PASSWORD_HASH -> One-way scrypt hash (your plaintext password is NEVER stored)

const crypto = require("crypto");
const readline = require("readline");
const fs = require("fs");
const path = require("path");
const { base32Encode, hashPassword } = require("../src/server/authService");

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function ask(question) {
  return new Promise((resolve) => rl.question(question, (ans) => resolve(ans.trim())));
}

function askHidden(question) {
  return new Promise((resolve) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    if (!stdin.isTTY) {
      rl.question("", (ans) => resolve(ans.trim()));
      return;
    }
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let password = "";
    const onData = (ch) => {
      if (ch === "\n" || ch === "\r" || ch === "\u0004") {
        stdin.setRawMode(false);
        stdin.removeListener("data", onData);
        process.stdout.write("\n");
        resolve(password);
      } else if (ch === "\u0003") {
        process.exit(1);
      } else if (ch === "\u007f" || ch === "\b") {
        if (password.length > 0) {
          password = password.slice(0, -1);
          process.stdout.write("\b \b");
        }
      } else {
        password += ch;
        process.stdout.write("*");
      }
    };
    stdin.on("data", onData);
  });
}

(async () => {
  console.log("\n═══════════════════════════════════════════════════════════════");
  console.log("          AETHERFLIX SECURITY & GOOGLE AUTHENTICATOR SETUP");
  console.log("═══════════════════════════════════════════════════════════════\n");

  const adminUser = (await ask("1. Masukkan Admin Username (default: admin): ")) || "admin";
  let adminPass = "";
  while (adminPass.length < 8) {
    adminPass = await askHidden("2. Masukkan Admin Password (min. 8 karakter, tersembunyi): ");
    if (adminPass.length < 8) {
      console.log("   Password minimal 8 karakter agar aman. Coba lagi.");
    }
  }
  const confirmPass = await askHidden("3. Ulangi Admin Password: ");
  if (adminPass !== confirmPass) {
    console.error("\n✗ Password tidak cocok. Jalankan ulang script ini.");
    process.exit(1);
  }

  const totpSecret = base32Encode(crypto.randomBytes(20));
  const jwtSecret = crypto.randomBytes(32).toString("hex");
  const passwordHash = hashPassword(adminPass);

  const otpauthUri = `otpauth://totp/AetherFlix:FamilyGate?secret=${totpSecret}&issuer=AetherFlix&algorithm=SHA1&digits=6&period=30`;

  console.log("\n═══════════════════════════════════════════════════════════════");
  console.log("  LANGKAH 1: PASANG DI GOOGLE AUTHENTICATOR HP KAMU (1x SAJA)");
  console.log("═══════════════════════════════════════════════════════════════");
  console.log("  Buka Google Authenticator -> tekan '+' -> 'Enter a setup key':");
  console.log(`    • Account name : AetherFlix`);
  console.log(`    • Your key     : ${totpSecret}`);
  console.log(`    • Type of key  : Time based`);
  console.log(`\n  (Opsional URI: ${otpauthUri})`);

  console.log("\n═══════════════════════════════════════════════════════════════");
  console.log("  LANGKAH 2: SALIN KE VERCEL ENVIRONMENT VARIABLES");
  console.log("═══════════════════════════════════════════════════════════════");
  console.log(`TOTP_SECRET=${totpSecret}`);
  console.log(`AUTH_JWT_SECRET=${jwtSecret}`);
  console.log(`ADMIN_USERNAME=${adminUser}`);
  console.log(`ADMIN_PASSWORD_HASH=${passwordHash}`);
  console.log("# Jangan lupa juga tambahkan dari Upstash Console:");
  console.log("# UPSTASH_REDIS_REST_URL=https://...");
  console.log("# UPSTASH_REDIS_REST_TOKEN=...");

  const saveEnv = await ask("\nSimpan 4 variabel di atas ke file .env lokal sekarang? (y/n): ");
  if (saveEnv.toLowerCase() === "y") {
    const envPath = path.join(__dirname, "..", ".env");
    let content = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
    const updates = {
      TOTP_SECRET: totpSecret,
      AUTH_JWT_SECRET: jwtSecret,
      ADMIN_USERNAME: adminUser,
      ADMIN_PASSWORD_HASH: passwordHash,
    };
    for (const [k, v] of Object.entries(updates)) {
      const re = new RegExp(`^${k}=.*$`, "m");
      if (re.test(content)) {
        content = content.replace(re, `${k}=${v}`);
      } else {
        content = content.replace(/\s*$/, "") + `\n${k}=${v}\n`;
      }
    }
    fs.writeFileSync(envPath, content, "utf8");
    console.log(`✓ Berhasil disimpan ke ${envPath} (aman, tidak ikut git push).`);
  }

  rl.close();
})();
