import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

const DIST_DIR = resolve(process.cwd(), 'apps/web/dist');
const SCANNABLE_EXTENSIONS = new Set(['.js', '.mjs', '.css', '.html', '.json', '.map']);

interface Finding {
  file: string;
  reason: string;
}

function collectFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    const st = statSync(fullPath);
    if (st.isDirectory()) {
      results.push(...collectFiles(fullPath));
    } else if (SCANNABLE_EXTENSIONS.has(extname(entry).toLowerCase())) {
      results.push(fullPath);
    }
  }
  return results;
}

function main(): void {
  if (!existsSync(DIST_DIR)) {
    console.error(`[check:secrets] Build directory not found: ${DIST_DIR}. Run "npm run build" first.`);
    process.exit(1);
  }

  const staticLiterals: Array<{ label: string; pattern: RegExp }> = [
    { label: 'ROBOKASSA_PASSWORD_1 identifier', pattern: /\bROBOKASSA_PASSWORD_1\b/ },
    { label: 'ROBOKASSA_PASSWORD_2 identifier', pattern: /\bROBOKASSA_PASSWORD_2\b/ },
    { label: 'PROXYAPI_KEY identifier', pattern: /\bPROXYAPI_KEY\b/ },
    { label: 'PROXYAPI_API_KEY identifier', pattern: /\bPROXYAPI_API_KEY\b/ },
    { label: 'TELEGRAM_BOT_TOKEN identifier', pattern: /\bTELEGRAM_BOT_TOKEN\b/ },
    { label: 'TELEGRAM_WEBHOOK_SECRET identifier', pattern: /\bTELEGRAM_WEBHOOK_SECRET\b/ },
    { label: 'Telegram Bot API token pattern', pattern: /\b\d{8,12}:[A-Za-z0-9_-]{30,}\b/ },
    { label: 'OpenAI/ProxyAPI secret key pattern (sk-...)', pattern: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
    { label: 'Forbidden placeholder password 1', pattern: /replace_with_password_1/ },
    { label: 'Forbidden placeholder password 2', pattern: /replace_with_password_2/ },
    { label: 'Forbidden test password 1', pattern: /test_pass_1_secret/ },
    { label: 'Forbidden test password 2', pattern: /test_pass_2_secret/ },
  ];

  const envSecretNames = [
    'ROBOKASSA_PASSWORD_1',
    'ROBOKASSA_PASSWORD_2',
    'PROXYAPI_KEY',
    'PROXYAPI_API_KEY',
    'TELEGRAM_BOT_TOKEN',
    'TELEGRAM_WEBHOOK_SECRET',
  ] as const;

  const envSecrets: Array<{ name: string; value: string }> = [];
  for (const name of envSecretNames) {
    const val = process.env[name]?.trim();
    if (val && val.length >= 6) {
      envSecrets.push({ name, value: val });
    }
  }

  const files = collectFiles(DIST_DIR);
  const findings: Finding[] = [];

  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    for (const rule of staticLiterals) {
      if (rule.pattern.test(content)) {
        findings.push({ file, reason: rule.label });
      }
    }
    for (const secret of envSecrets) {
      if (content.includes(secret.value)) {
        findings.push({ file, reason: `Leaked runtime env secret value for ${secret.name}` });
      }
    }
  }

  if (findings.length > 0) {
    console.error('[check:secrets] FAILED — secrets detected in frontend bundle:');
    for (const f of findings) {
      console.error(`  - ${f.file}: ${f.reason}`);
    }
    process.exit(1);
  }

  console.log(`[check:secrets] OK — scanned ${files.length} bundle file(s) in ${DIST_DIR}, 0 secrets found.`);
}

main();
