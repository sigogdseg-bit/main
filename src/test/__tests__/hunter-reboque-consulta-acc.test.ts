import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe("Hunter — Consulta Ativa ACC (STATUS#) para Diferenciar Atraso de Reboque Real", () => {
  test("Gateway consulta STATUS# ao detectar movimento > 10 km/h com ACC=OFF e atualiza ignicaoStatus na resposta 0x15/0x21", () => {
    const gatewayPath = path.resolve(
      __dirname,
      "../../../deploy/hunter-gateway/src/hunter-gps-gateway.ts",
    );
    const src = fs.readFileSync(gatewayPath, "utf-8");

    assert.ok(
      src.includes('montarPacoteComandoGT06("STATUS#")') &&
        src.includes("ultimoStatusAccSolicitadoTs") &&
        src.includes("velocidade > 10") &&
        src.includes("conn.ignicaoStatus === false"),
      "Gateway deve consultar STATUS# com cooldown ao detectar movimento > 10 km/h com ACC=OFF",
    );

    assert.ok(
      src.includes("ACC|IGNICAO|IGNIÇÃO") &&
        src.includes("conn.ignicaoStatus = accLigado") &&
        src.includes("ultimoPacoteAccEmTs") &&
        src.includes("inicioMovimentoSuspeitoTs") &&
        src.includes("accConfirmado"),
      "Gateway deve rastrear inicioMovimentoSuspeitoTs, enviar accConfirmado e atualizar ignicaoStatus na resposta 0x15/0x21",
    );

    const migPath = path.resolve(
      __dirname,
      "../../../supabase/migrations/20261128170000_hunter_blindagem_definitiva_guincho_acc_confirmado.sql",
    );
    const migSrc = fs.readFileSync(migPath, "utf-8");
    assert.ok(
      migSrc.includes("acc_confirmado BOOLEAN DEFAULT NULL") &&
        migSrc.includes("v_qtd_acc_confirmado >= 1") &&
        migSrc.includes("v_qtd_acc_nao_confirmado = 0") &&
        migSrc.includes(">= 360.0"),
      "Migration 20261128170000 deve diferenciar acc_confirmado=true (>=90s), false (bloqueio) e null (>=360s)",
    );
  });
});
