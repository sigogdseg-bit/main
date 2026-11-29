import { describe, it } from "node:test";
import assert from "node:assert/strict";
import serverHandler from "@/server";
import { getSupabaseClientConfig } from "@/integrations/supabase/client";

describe("Hunter — Auditoria de Integridade de Invocação de Chaves e Rotas da API", () => {
  it("getSupabaseClientConfig deve sempre retornar URL e Key válidas e não-vazias", () => {
    const config = getSupabaseClientConfig();
    assert.ok(config.url, "URL do Supabase não pode ser vazia");
    assert.ok(config.url.startsWith("https://"), "URL do Supabase deve ser https");
    assert.ok(config.key, "Chave do Supabase não pode ser vazia");
    assert.ok(config.key.length > 20, "Chave do Supabase deve ser válida");
    assert.notStrictEqual(
      config.url,
      "https://auth.sigoguardiao.local",
      "Não deve cair em domínio fictício",
    );
    assert.notStrictEqual(
      config.key,
      "sb_publishable_anon_token_env_required",
      "Não deve cair em token fictício",
    );
  });

  it("Rotas de Relatório Gerencial: GET e POST /api/relatorios/gerencial/config devem operar em modo fail-closed", async () => {
    const cronTeste = "unit-test-cron-secret-fail-closed-only";

    // 1. Sem autenticação deve retornar 401
    const reqSemAuth = new Request("https://gd.oficial.tec.br/api/relatorios/gerencial/config", {
      method: "GET",
    });
    const resSemAuth = await serverHandler.fetch(reqSemAuth, { GD_CRON_SECRET: cronTeste }, {});
    assert.strictEqual(resSemAuth.status, 401, "Requisição sem token deve retornar 401");

    // 1b. Sem GD_CRON_SECRET nem CRON_SECRET configurados, até mesmo token vazio deve falhar (fail-closed)
    const reqSemEnv = new Request("https://gd.oficial.tec.br/api/relatorios/gerencial/config", {
      method: "GET",
    });
    const resSemEnv = await serverHandler.fetch(reqSemEnv, {}, {});
    assert.strictEqual(
      resSemEnv.status,
      401,
      "Sem secret no ambiente deve falhar em 401 (fail-closed)",
    );

    // 2. Com GD_CRON_SECRET válido injetado via env deve permitir acesso às rotas
    const reqComCron = new Request("https://gd.oficial.tec.br/api/relatorios/gerencial/config", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${cronTeste}`,
      },
    });
    const resComCron = await serverHandler.fetch(reqComCron, { GD_CRON_SECRET: cronTeste }, {});
    assert.strictEqual(
      resComCron.status,
      200,
      "Requisição com credencial autorizada deve retornar 200",
    );
    const json = await resComCron.json();
    assert.strictEqual(json.sucesso, true);

    // 3. Disparo manual via rota /api/relatorios/metricas-diarias/enviar (com dryRun para não contactar gateway real em testes)
    const reqDisparo = new Request(
      "https://gd.oficial.tec.br/api/relatorios/metricas-diarias/enviar",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cronTeste}`,
        },
        body: JSON.stringify({ manual: true, dryRun: true }),
      },
    );
    const resDisparo = await serverHandler.fetch(reqDisparo, { GD_CRON_SECRET: cronTeste }, {});
    assert.strictEqual(
      resDisparo.status,
      200,
      "Disparo com credencial autorizada deve retornar 200",
    );
    const jsonDisparo = await resDisparo.json();
    assert.strictEqual(jsonDisparo.sucesso, true);
  });

  it("Rota /api/convite/validar deve validar ausência de token sem estourar 500", async () => {
    const req = new Request("https://gd.oficial.tec.br/api/convite/validar", {
      method: "GET",
    });
    const res = await serverHandler.fetch(req, {}, {});
    assert.strictEqual(res.status, 400);
    const json = await res.json();
    assert.strictEqual(json.valido, false);
  });

  it("Rota /api/cliente/solicitar-veiculo deve responder validação sem quebra de chaves", async () => {
    const req = new Request("https://gd.oficial.tec.br/api/cliente/solicitar-veiculo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const res = await serverHandler.fetch(req, {}, {});
    assert.strictEqual(res.status, 400);
    const json = await res.json();
    assert.ok(
      json.message.includes("Cadastro de cliente") || json.message.includes("não localizado"),
    );
  });

  it("Rota /api/propostas/listar deve responder adequadamente com 200", async () => {
    const req = new Request("https://gd.oficial.tec.br/api/propostas/listar", {
      method: "GET",
    });
    const res = await serverHandler.fetch(req, {}, {});
    assert.strictEqual(res.status, 200);
    const json = await res.json();
    assert.ok("propostas" in json || "sucesso" in json);
  });

  it("Rota /api/push/status deve retornar status das chaves VAPID sem erro", async () => {
    const req = new Request("https://gd.oficial.tec.br/api/push/status", {
      method: "GET",
    });
    const res = await serverHandler.fetch(req, {}, {});
    assert.strictEqual(res.status, 200);
    const json = await res.json();
    assert.strictEqual(json.ativo, true);
    assert.ok(json.vapidPublicKey);
  });

  it("Rota /api/chat/contatos deve barrar requisição anônima com 401 sem quebra de runtime", async () => {
    const req = new Request("https://gd.oficial.tec.br/api/chat/contatos", {
      method: "GET",
    });
    const res = await serverHandler.fetch(req, {}, {});
    assert.strictEqual(res.status, 401);
  });

  it("Rota /api/ocr-cnh deve barrar requisição anônima com 401 (fail-closed)", async () => {
    const req = new Request("https://gd.oficial.tec.br/api/ocr-cnh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const res = await serverHandler.fetch(req, {}, {});
    assert.strictEqual(res.status, 401);
  });

  it("Rota /api/ocr-nf deve barrar requisição anônima com 401 (fail-closed)", async () => {
    const req = new Request("https://gd.oficial.tec.br/api/ocr-nf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const res = await serverHandler.fetch(req, {}, {});
    assert.strictEqual(res.status, 401);
  });

  it("Rotas sensíveis de WhatsApp (/send, /qrcode, /disconnect) devem barrar acesso anônimo com 401 e incluir HSTS", async () => {
    const reqSend = new Request("https://gd.oficial.tec.br/api/whatsapp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipient: "5524999999999", message: "teste" }),
    });
    const resSend = await serverHandler.fetch(reqSend, {}, {});
    assert.strictEqual(resSend.status, 401);
    assert.ok(resSend.headers.get("Strict-Transport-Security")?.includes("max-age="));

    const reqQr = new Request("https://gd.oficial.tec.br/api/whatsapp/qrcode", {
      method: "GET",
    });
    const resQr = await serverHandler.fetch(reqQr, {}, {});
    assert.strictEqual(resQr.status, 401);

    const reqDisc = new Request("https://gd.oficial.tec.br/api/whatsapp/disconnect", {
      method: "POST",
    });
    const resDisc = await serverHandler.fetch(reqDisc, {}, {});
    assert.strictEqual(resDisc.status, 401);
  });

  it("Rota /api/upload-nf deve validar payload sem falha de conexão de chaves", async () => {
    const req = new Request("https://gd.oficial.tec.br/api/upload-nf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const res = await serverHandler.fetch(req, {}, {});
    assert.strictEqual(res.status, 400);
    const json = await res.json();
    assert.ok(json.error.includes("não fornecidos"));
  });

  it("Rota /api/compartilhamento/acessos deve validar parâmetros sem crash", async () => {
    const req = new Request("https://gd.oficial.tec.br/api/compartilhamento/acessos", {
      method: "GET",
    });
    const res = await serverHandler.fetch(req, {}, {});
    assert.strictEqual(res.status, 400);
    const json = await res.json();
    assert.strictEqual(json.sucesso, false);
  });
});
