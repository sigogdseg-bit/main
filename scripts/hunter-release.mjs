#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// Hunter — Script Canônico de Release e Blindagem dos 7 Gates
// Automatiza atomicamente os Gates 2, 3, 4, 5, 6 e 7 sem margem de erro humano.
// ─────────────────────────────────────────────────────────────────────────────

import fs from "fs";
import path from "path";
import { execSync } from "child_process";
import { fileURLToPath } from "url";
import { verificarSincronizacaoVersao } from "./hunter-gate-check.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

function executarComando(cmd, desc) {
  console.log(`\n⏳ [EXECUTANDO] ${desc}...`);
  console.log(`$ ${cmd}`);
  try {
    execSync(cmd, { cwd: ROOT_DIR, stdio: "inherit" });
    console.log(`✅ [SUCESSO] ${desc}`);
  } catch (err) {
    console.error(`\n❌ [FALHA BLOQUEANTE] Erro durante: ${desc}`);
    console.error(err.message);
    process.exit(1);
  }
}

export const TIPOS_BUMP_VALIDOS = new Set([
  "A",
  "MAJOR",
  "B",
  "HARDENING",
  "SEC",
  "C",
  "MODULO",
  "MODULE",
  "TELA",
  "D",
  "FIX",
  "CORRECAO",
]);

export function normalizarTipoBump(tipo) {
  const t = String(tipo ?? "")
    .trim()
    .toUpperCase();
  if (!TIPOS_BUMP_VALIDOS.has(t)) {
    throw new Error(
      `Tipo de bump inválido "${tipo}". Use A (Major), B (Hardening/Segurança), C (Novo Módulo/Tela) ou D (Correção/Refinamento).`,
    );
  }
  if (t === "A" || t === "MAJOR") return "A";
  if (t === "B" || t === "HARDENING" || t === "SEC") return "B";
  if (t === "C" || t === "MODULO" || t === "MODULE" || t === "TELA") return "C";
  return "D";
}

export function calcularProximaVersao(versaoAtual, tipo = "D") {
  const partes = versaoAtual.split(".").map(Number);
  if (partes.length !== 4 || partes.some(isNaN)) {
    throw new Error(`Versão atual "${versaoAtual}" não está no formato A.B.C.D`);
  }
  const t = normalizarTipoBump(tipo);
  if (t === "A") {
    partes[0] += 1;
    partes[1] = 0;
    partes[2] = 0;
    partes[3] = 0;
  } else if (t === "B") {
    partes[1] += 1;
    partes[2] = 0;
    partes[3] = 0;
  } else if (t === "C") {
    partes[2] += 1;
    partes[3] = 0;
  } else {
    // D = Correções / Refinamentos
    partes[3] += 1;
  }
  return partes.join(".");
}

/**
 * Classifica automaticamente o nível canônico A.B.C.D a partir dos arquivos alterados,
 * mensagens de commit e diff desde a última tag.
 * Precedência: A (Major) > B (Hardening/Segurança) > C (Módulo/Tela) > D (Correção).
 */
export function classificarTipoBump({
  arquivosAlterados = [],
  mensagensCommit = [],
  mensagemAtual = "",
} = {}) {
  const textos = [...mensagensCommit, mensagemAtual].filter(Boolean).join("\n").toLowerCase();
  const arquivos = arquivosAlterados.map((a) => String(a).toLowerCase());

  if (/\bbreaking[\s_-]?change\b|\bmajor\b/.test(textos)) {
    return {
      tipo: "A",
      motivo: "Mudança estrutural / Breaking Change detectada (A = Major)",
    };
  }

  const temArquivoHardening = arquivos.some(
    (f) =>
      f.startsWith("supabase/migrations/") ||
      f.includes("blindagem") ||
      f.includes("seguranca") ||
      f.includes("security") ||
      f.includes("hardening") ||
      f === "scripts/hunter-release.mjs" ||
      f === "scripts/hunter-gate-check.mjs",
  );
  const temTextoHardening =
    /\b(sec|security|hardening|blindagem|segredos?|rls|hibp|csp|aal2|search_path|security\s+definer|vulnerab)\b/.test(
      textos,
    );

  if (temArquivoHardening || temTextoHardening) {
    return {
      tipo: "B",
      motivo: "Alteração de hardening, segurança ou blindagem detectada (B = Hardening/Segurança)",
    };
  }

  const temNovoModuloOuTela = arquivos.some(
    (f) =>
      /^src\/routes\/.+\.(tsx|ts)$/.test(f) || /^src\/features\/[^/]+\/(pages|screens)\//.test(f),
  );
  const temTextoModulo =
    /\bfeat(\([^)]+\))?:|\b(novo\s+m[oó]dulo|nova\s+tela|novo\s+relat[oó]rio|modulo)\b/.test(
      textos,
    );

  if (temNovoModuloOuTela || temTextoModulo) {
    return {
      tipo: "C",
      motivo: "Novo módulo, tela ou relatório detectado (C = Módulo/Tela)",
    };
  }

  return {
    tipo: "D",
    motivo: "Correções, refinamentos ou manutenção operacional (D = Correção)",
  };
}

function coletarContextoGitParaBump(mensagemCommit) {
  let ultimaTag = "";
  try {
    ultimaTag = execSync("git describe --tags --abbrev=0", {
      cwd: ROOT_DIR,
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    ultimaTag = "";
  }

  let arquivosCommitados = [];
  let mensagensCommit = [];
  if (ultimaTag) {
    try {
      arquivosCommitados = execSync(`git diff --name-only ${ultimaTag}..HEAD`, {
        cwd: ROOT_DIR,
        encoding: "utf-8",
      })
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      mensagensCommit = execSync(`git log ${ultimaTag}..HEAD --pretty=%s`, {
        cwd: ROOT_DIR,
        encoding: "utf-8",
      })
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
    } catch {
      arquivosCommitados = [];
      mensagensCommit = [];
    }
  }

  let arquivosPendentes = [];
  try {
    arquivosPendentes = execSync("git status --porcelain", {
      cwd: ROOT_DIR,
      encoding: "utf-8",
    })
      .split("\n")
      .map((line) => line.slice(3).trim())
      .filter(Boolean);
  } catch {
    arquivosPendentes = [];
  }

  const arquivosAlterados = Array.from(new Set([...arquivosCommitados, ...arquivosPendentes]));
  return {
    ultimaTag,
    arquivosAlterados,
    mensagensCommit,
    mensagemAtual: mensagemCommit || "",
  };
}

function validarBlindagemSegredosAntesDeploy() {
  console.log("\n🔐 [HUNTER-GUARDIAN] Validando blindagem de segredos antes do deploy...");
  const padroesProibidos = [
    /AQ\.[A-Za-z0-9_-]{20,}/,
    /AIza[0-9A-Za-z_-]{10,}/,
    /sk-[0-9A-Za-z_-]{16,}/,
    /ghp_[0-9A-Za-z]{20,}/,
    /sb_secret_[A-Za-z0-9_-]{10,}/,
    /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  ];

  const pastas = ["src", "scripts", "supabase"];
  const ocorrencias = [];

  function varrerDir(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === ".temp") continue;
        varrerDir(full);
      } else if (/\.(ts|tsx|js|mjs|cjs|sql)$/.test(entry.name)) {
        const rel = path.relative(ROOT_DIR, full);
        if (rel.startsWith("src/test/")) continue;
        const content = fs.readFileSync(full, "utf-8");
        for (const regex of padroesProibidos) {
          if (regex.test(content)) {
            ocorrencias.push(`${rel} (${regex.source})`);
          }
        }
      }
    }
  }

  for (const p of pastas) {
    varrerDir(path.join(ROOT_DIR, p));
  }

  if (ocorrencias.length > 0) {
    throw new Error(
      `Bloqueio de Segurança: possíveis segredos literais encontrados em:\n- ${ocorrencias.join("\n- ")}`,
    );
  }

  const publicDir = path.join(ROOT_DIR, ".output", "public");
  if (fs.existsSync(publicDir)) {
    const varrerPublic = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          varrerPublic(full);
        } else if (/\.(js|mjs|html)$/.test(entry.name)) {
          const content = fs.readFileSync(full, "utf-8");
          if (content.includes("SUPABASE_SERVICE_ROLE_KEY")) {
            throw new Error(
              `Bloqueio de Segurança: SUPABASE_SERVICE_ROLE_KEY detectada no bundle público (${path.relative(ROOT_DIR, full)})`,
            );
          }
        }
      }
    };
    varrerPublic(publicDir);
  }

  console.log("✅ Blindagem de segredos aprovada (0 exposições detectadas).");
}

function aplicarVersaoNosCincoArquivos(novaVersao) {
  console.log(`\n📝 Sincronizando versão "${novaVersao}" nos 5 arquivos canônicos...`);

  // 1. package.json
  const pkgPath = path.join(ROOT_DIR, "package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8"));
  pkg.version = novaVersao;
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n", "utf-8");

  // 1.1 package-lock.json
  const lockPath = path.join(ROOT_DIR, "package-lock.json");
  if (fs.existsSync(lockPath)) {
    const lock = JSON.parse(fs.readFileSync(lockPath, "utf-8"));
    lock.version = novaVersao;
    if (lock.packages && lock.packages[""]) {
      lock.packages[""].version = novaVersao;
    }
    fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + "\n", "utf-8");
  }

  // 2. vite.config.ts
  const vitePath = path.join(ROOT_DIR, "vite.config.ts");
  let viteContent = fs.readFileSync(vitePath, "utf-8");
  viteContent = viteContent.replace(
    /const APP_VERSION\s*=\s*["'][^"']+["']/,
    `const APP_VERSION = "${novaVersao}"`,
  );
  fs.writeFileSync(vitePath, viteContent, "utf-8");

  // 3. src/shared/lib/version.ts
  const verPath = path.join(ROOT_DIR, "src/shared/lib/version.ts");
  let verContent = fs.readFileSync(verPath, "utf-8");
  verContent = verContent.replace(
    /export const APP_VERSION_NUMERO\s*=\s*["'][^"']+["']/,
    `export const APP_VERSION_NUMERO = "${novaVersao}"`,
  );
  fs.writeFileSync(verPath, verContent, "utf-8");

  // 4. src/test/__tests__/hunter-fundacao.test.ts
  const test1Path = path.join(ROOT_DIR, "src/test/__tests__/hunter-fundacao.test.ts");
  let test1Content = fs.readFileSync(test1Path, "utf-8");
  test1Content = test1Content.replace(
    /assert\.equal\(APP_VERSION_NUMERO,\s*["'][^"']+["']\)/,
    `assert.equal(APP_VERSION_NUMERO, "${novaVersao}")`,
  );
  fs.writeFileSync(test1Path, test1Content, "utf-8");

  // 5. src/test/__tests__/hunter-sigoguardiao-dominio-e-compartilhamento.test.ts
  const test2Path = path.join(
    ROOT_DIR,
    "src/test/__tests__/hunter-sigoguardiao-dominio-e-compartilhamento.test.ts",
  );
  let test2Content = fs.readFileSync(test2Path, "utf-8");
  test2Content = test2Content.replace(
    /assert\.equal\(APP_VERSION_NUMERO,\s*["'][^"']+["']\)/,
    `assert.equal(APP_VERSION_NUMERO, "${novaVersao}")`,
  );
  fs.writeFileSync(test2Path, test2Content, "utf-8");

  console.log("✅ Versão aplicada com sucesso nos 5 arquivos.");
}

const PRECEDENCIA_BUMP = { A: 4, B: 3, C: 2, D: 1 };

async function main() {
  const args = process.argv.slice(2);
  let versaoAlvo = null;
  let tipoBumpInformado = null;
  let mensagemCommit = null;
  let forceBump = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--version" && args[i + 1]) {
      versaoAlvo = args[i + 1];
      i++;
    } else if ((args[i] === "--bump" || args[i] === "-b") && args[i + 1]) {
      tipoBumpInformado = args[i + 1];
      i++;
    } else if (args[i] === "-m" && args[i + 1]) {
      mensagemCommit = args[i + 1];
      i++;
    } else if (args[i] === "--force-bump") {
      forceBump = true;
    }
  }

  const pkgAtual = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf-8"));
  const contextoGit = coletarContextoGitParaBump(mensagemCommit);
  const classificacaoAuto = classificarTipoBump(contextoGit);

  if (!versaoAlvo) {
    const tipoFinal = tipoBumpInformado
      ? normalizarTipoBump(tipoBumpInformado)
      : classificacaoAuto.tipo;

    if (
      tipoBumpInformado &&
      !forceBump &&
      PRECEDENCIA_BUMP[tipoFinal] < PRECEDENCIA_BUMP[classificacaoAuto.tipo]
    ) {
      console.error(
        `\n❌ BLOQUEIO A.B.C.D: Você informou --bump ${tipoFinal}, mas as alterações exigem pelo menos [${classificacaoAuto.tipo}] (${classificacaoAuto.motivo}).`,
      );
      console.error(
        `   Use --bump ${classificacaoAuto.tipo} (ou --force-bump somente se tiver certeza absoluta).`,
      );
      process.exit(1);
    }

    versaoAlvo = calcularProximaVersao(pkgAtual.version, tipoFinal);
    const origemClassificacao = tipoBumpInformado
      ? `explícito --bump ${tipoFinal}`
      : `automático (${classificacaoAuto.motivo})`;
    console.log(
      `ℹ️  Versionamento A.B.C.D [${tipoFinal}] via ${origemClassificacao}: ${pkgAtual.version} -> ${versaoAlvo}`,
    );
  }

  // Validação estrita do formato A.B.C.D
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(versaoAlvo)) {
    console.error(
      `❌ ERRO: A versão "${versaoAlvo}" deve seguir rigorosamente o padrão A.B.C.D (ex: 2.1.6.17).`,
    );
    process.exit(1);
  }

  console.log("======================================================================");
  console.log(` 🛡️  [HUNTER-GUARDIAN] PROTOCOLO DE RELEASE AUTOMATIZADO v${versaoAlvo}`);
  console.log("======================================================================");

  // 1. Sincronização dos 5 Arquivos de Versão
  aplicarVersaoNosCincoArquivos(versaoAlvo);

  // 2. Sincronização obrigatória de package-lock.json
  executarComando("npm install --package-lock-only", "Sincronização de package-lock.json");

  // 3. Validação dos Gates Obrigatórios
  console.log("\n🧪 Executando bateria de Gates de Qualidade e Segurança...");
  executarComando("npx tsc --noEmit", "Gate 2 — Validação de Tipagem TypeScript");
  executarComando("npm run format", "Gate 3 — Formatação Prettier Estrita");
  executarComando("npm test", "Gate 4 — Validação da Suíte de Testes (100% aprovação)");
  executarComando("npm run build", "Gate 5 — Compilação de Produção Vite");
  validarBlindagemSegredosAntesDeploy();
  executarComando("npx wrangler deploy", "Publicação Cloudflare Edge Workers");

  // 4. Verificação Fisiológica da Versão nos 5 arquivos e package-lock
  verificarSincronizacaoVersao();

  // 5. Staging e Commit
  const msg =
    mensagemCommit || `chore(release): v${versaoAlvo} - atualizacao e blindagem operacional`;
  executarComando(
    "git add -A",
    "Staging completo de todos os arquivos modificados e versionamento",
  );

  // Inclui também outros arquivos que possam estar modificados no working tree se houver
  try {
    execSync('git commit -m "' + msg + '"', { cwd: ROOT_DIR, stdio: "inherit" });
    console.log("✅ Commit criado com sucesso.");
  } catch {
    console.log("ℹ️  Nenhuma nova alteração pendente de commit ou já commitado.");
  }

  // 6. Criação da Tag Anotada
  const tagName = `v${versaoAlvo}`;
  try {
    execSync(`git tag -a ${tagName} -m "Release ${tagName}"`, { cwd: ROOT_DIR, stdio: "inherit" });
    console.log(`✅ Tag anotada "${tagName}" criada com sucesso.`);
  } catch (e) {
    console.warn(`⚠️  Tag ${tagName} já existia ou foi atualizada.`);
  }

  // 7. Push Sincronizado da Branch e da Tag (Sem --tags genérico)
  // Conforme AGENTS.md 28.10: bkp-a e bkp-b são Marcos de Segurança IMUTÁVEIS e NUNCA são alterados em releases rotineiras.
  executarComando(
    `git push origin main && git push origin ${tagName}`,
    `Gate 6 — Push da Branch main e da Tag ${tagName} no repositório oficial origin`,
  );

  // 8. Gate 7 — Declaração Formal de Encerramento
  console.log("\n======================================================================");
  console.log(` 🎉 RELEASE CONCLUÍDO COM SUCESSO: Versão ${versaoAlvo} Publicada!`);
  console.log(" 📜 GATE 7 DECLARADO: Normas pétreas da skill hunter cumpridas integralmente.");
  console.log("======================================================================\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch((err) => {
    console.error("\n🚨 FALHA CRÍTICA NO RELEASE:", err);
    process.exit(1);
  });
}
