// ======================================================
// MAGNUS - BACKEND ÚNICO (SEM FIREBASE / SEM JWT / SEM LOGIN)
// ======================================================

const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");

const app = express();
const PORT = process.env.PORT || 3001;

// No Render, configure MONGO_URL nas Environment Variables.
// Não coloque usuário/senha do MongoDB diretamente neste arquivo.
if (!process.env.MONGO_URL) {
  console.error("ERRO: configure MONGO_URL nas variáveis de ambiente do Render.");
  process.exit(1);
}

const origensPermitidas = [
  "http://localhost:5173",
  "https://sistema-caixa-pi.vercel.app"
];

app.use(cors({
  origin(origin, callback) {
    // Permite chamadas sem Origin (health checks e ferramentas locais).
    if (!origin || origensPermitidas.includes(origin)) return callback(null, true);
    return callback(new Error("Origem não autorizada pelo CORS."));
  },
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type"],
  credentials: false
}));

app.use(express.json({ limit: "20mb" }));
app.use(express.urlencoded({ limit: "20mb", extended: true }));

const CaixaSchema = new mongoose.Schema({
  userId: { type: String, unique: true, index: true },
  produtos: { type: Array, default: [] },
  categoriasProdutos: { type: Array, default: [] },
  categoriasDespesas: { type: Array, default: [] },
  vendas: { type: Array, default: [] },
  pendentes: { type: Array, default: [] },
  clientes: { type: Array, default: [] },
  despesas: { type: Array, default: [] },
  anotacoes: { type: Array, default: [] },
  consumos: { type: Array, default: [] },
  caixa: { type: Number, default: 0 },
  ajusteCaixa: { type: Number, default: 0 }
}, { minimize: false });

const Caixa = mongoose.model("Caixa", CaixaSchema);

// Um único registro compartilhado por todas as telas e dispositivos.
const ID_CAIXA_UNICO = "magnus-principal";

async function obterCaixa() {
  let caixa = await Caixa.findOne({ userId: ID_CAIXA_UNICO });

  // Migração conservadora: se ainda não existir o registro único,
  // reaproveita o primeiro documento antigo, sem apagar nem limpar dados.
  if (!caixa) {
    const antigo = await Caixa.findOne({}).sort({ _id: 1 });
    if (antigo) {
      antigo.userId = ID_CAIXA_UNICO;
      await antigo.save();
      caixa = antigo;
      console.log("✅ Registro antigo reaproveitado como caixa único.");
    } else {
      caixa = await Caixa.create({ userId: ID_CAIXA_UNICO });
      console.log("✅ Caixa único criado vazio.");
    }
  }

  return caixa;
}

function arrayOuVazio(valor) {
  return Array.isArray(valor) ? valor : [];
}

app.get("/", (req, res) => {
  res.json({ online: true, sistema: "MAGNUS" });
});

// GET COMPLETO: uma única leitura abastece todas as telas.
app.get("/dados", async (req, res) => {
  try {
    const caixa = await obterCaixa();
    res.json({
      produtos: caixa.produtos || [],
      categoriasProdutos: caixa.categoriasProdutos || [],
      categoriasDespesas: caixa.categoriasDespesas || [],
      vendas: caixa.vendas || [],
      pendentes: caixa.pendentes || [],
      clientes: caixa.clientes || [],
      despesas: caixa.despesas || [],
      anotacoes: caixa.anotacoes || [],
      consumos: caixa.consumos || [],
      caixa: Number(caixa.caixa) || 0,
      ajusteCaixa: Number(caixa.ajusteCaixa) || 0
    });
  } catch (err) {
    console.error("ERRO GET /dados:", err);
    res.status(500).json({ error: "Erro ao carregar dados." });
  }
});

// SAVE PRINCIPAL: grava somente campos enviados, sem zerar campos ausentes.
app.post("/dados", async (req, res) => {
  try {
    const permitidos = [
      "produtos", "categoriasProdutos", "categoriasDespesas",
      "vendas", "pendentes", "clientes", "despesas",
      "anotacoes", "consumos"
    ];

    const set = {};
    for (const campo of permitidos) {
      if (Object.prototype.hasOwnProperty.call(req.body, campo)) {
        if (!Array.isArray(req.body[campo])) {
          return res.status(400).json({ error: `O campo ${campo} precisa ser uma lista.` });
        }
        set[campo] = req.body[campo];
      }
    }

    if (Object.prototype.hasOwnProperty.call(req.body, "caixa")) {
      const valor = Number(req.body.caixa);
      if (!Number.isFinite(valor)) return res.status(400).json({ error: "Valor de caixa inválido." });
      set.caixa = valor;
    }

    if (Object.prototype.hasOwnProperty.call(req.body, "ajusteCaixa")) {
      const valor = Number(req.body.ajusteCaixa);
      if (!Number.isFinite(valor)) return res.status(400).json({ error: "Ajuste de caixa inválido." });
      set.ajusteCaixa = valor;
    }

    const updated = await Caixa.findOneAndUpdate(
      { userId: ID_CAIXA_UNICO },
      { $set: set, $setOnInsert: { userId: ID_CAIXA_UNICO } },
      { upsert: true, new: true, runValidators: true }
    );

    res.json({ success: true, dados: updated });
  } catch (err) {
    console.error("ERRO POST /dados:", err);
    res.status(500).json({ error: "Erro ao salvar dados." });
  }
});

// VENDAS
app.get("/vendas", async (req, res) => {
  try {
    const caixa = await obterCaixa();
    res.json(caixa.vendas || []);
  } catch (err) {
    res.status(500).json({ error: "Erro ao buscar vendas." });
  }
});

app.post("/vendas", async (req, res) => {
  try {
    if (!Array.isArray(req.body)) return res.status(400).json({ error: "Envie uma lista de vendas." });
    await Caixa.updateOne({ userId: ID_CAIXA_UNICO }, { $set: { vendas: req.body } }, { upsert: true });
    res.json({ success: true });
  } catch (err) {
    console.error("ERRO POST /vendas:", err);
    res.status(500).json({ error: "Erro ao salvar vendas." });
  }
});

// DESPESAS
app.get("/despesas", async (req, res) => {
  try {
    const caixa = await obterCaixa();
    res.json(caixa.despesas || []);
  } catch (err) {
    res.status(500).json({ error: "Erro ao buscar despesas." });
  }
});

app.post("/despesas", async (req, res) => {
  try {
    if (!Array.isArray(req.body)) return res.status(400).json({ error: "Envie uma lista de despesas." });
    await Caixa.updateOne({ userId: ID_CAIXA_UNICO }, { $set: { despesas: req.body } }, { upsert: true });
    res.json({ success: true });
  } catch (err) {
    console.error("ERRO POST /despesas:", err);
    res.status(500).json({ error: "Erro ao salvar despesas." });
  }
});

// CONSUMOS
app.get("/consumos", async (req, res) => {
  try {
    const caixa = await obterCaixa();
    res.json(caixa.consumos || []);
  } catch (err) {
    res.status(500).json({ error: "Erro ao buscar consumos." });
  }
});

app.post("/consumos", async (req, res) => {
  try {
    if (!Array.isArray(req.body)) return res.status(400).json({ error: "Envie uma lista de consumos." });
    await Caixa.updateOne({ userId: ID_CAIXA_UNICO }, { $set: { consumos: req.body } }, { upsert: true });
    res.json({ success: true });
  } catch (err) {
    console.error("ERRO POST /consumos:", err);
    res.status(500).json({ error: "Erro ao salvar consumos." });
  }
});

// REGISTRAR CONSUMO E BAIXAR ESTOQUE
app.post("/consumo", async (req, res) => {
  try {
    const { itens, descricao } = req.body || {};
    if (!Array.isArray(itens) || !itens.length) {
      return res.status(400).json({ error: "Informe os itens do consumo." });
    }

    const caixa = await obterCaixa();
    caixa.produtos = arrayOuVazio(caixa.produtos);
    caixa.consumos = arrayOuVazio(caixa.consumos);

    for (const item of itens) {
      const produto = caixa.produtos.find(p =>
        String(p.id) === String(item.id) || String(p._id) === String(item.id)
      );
      if (!produto || produto.estoqueIlimitado) continue;

      const qtd = Math.max(1, Number(item.qtd) || 1);
      produto.estoque = Math.max(0, Number(produto.estoque) - qtd);
    }

    const novoConsumo = {
      id: Date.now(),
      descricao: descricao || "Consumo interno",
      itens,
      data: new Date()
    };

    caixa.consumos.unshift(novoConsumo);
    caixa.markModified("produtos");
    caixa.markModified("consumos");
    await caixa.save();

    res.json({ success: true, consumo: novoConsumo, produtos: caixa.produtos });
  } catch (err) {
    console.error("ERRO POST /consumo:", err);
    res.status(500).json({ error: "Erro ao registrar consumo." });
  }
});

// CANCELAR VENDA E DEVOLVER ESTOQUE
app.put("/cancelar-venda/:id", async (req, res) => {
  try {
    const caixa = await obterCaixa();
    const venda = (caixa.vendas || []).find(v => String(v.id) === String(req.params.id));

    if (!venda) return res.status(404).json({ error: "Venda não encontrada." });
    if (venda.status === "cancelada") return res.status(400).json({ error: "Venda já cancelada." });

    venda.status = "cancelada";

    for (const item of (venda.itens || [])) {
      const produto = (caixa.produtos || []).find(p => String(p.id) === String(item.id));
      if (!produto || produto.estoqueIlimitado) continue;
      produto.estoque = Number(produto.estoque || 0) + (Number(item.qtd) || 1);
    }

    // Para vendas comuns, desfaz o valor lançado no caixa.
    if (venda.modo !== "pendente" && venda.origem !== "quitacao") {
      caixa.caixa = Number(caixa.caixa || 0) - Number(venda.valor ?? venda.total ?? 0);
    }

    caixa.markModified("vendas");
    caixa.markModified("produtos");
    await caixa.save();
    res.json({ success: true });
  } catch (err) {
    console.error("ERRO CANCELAR VENDA:", err);
    res.status(500).json({ error: "Erro ao cancelar venda." });
  }
});

// EXCLUIR PRODUTO
app.delete("/produtos/:id", async (req, res) => {
  try {
    const caixa = await obterCaixa();
    const antes = (caixa.produtos || []).length;
    caixa.produtos = (caixa.produtos || []).filter(p => String(p.id) !== String(req.params.id));
    if (caixa.produtos.length === antes) return res.status(404).json({ error: "Produto não encontrado." });
    caixa.markModified("produtos");
    await caixa.save();
    res.json({ success: true });
  } catch (err) {
    console.error("ERRO DELETE PRODUTO:", err);
    res.status(500).json({ error: "Erro ao excluir produto." });
  }
});

// AGENTE FINANCEIRO - GOOGLE GEMINI
app.post("/agente-financeiro", async (req, res) => {
  try {
    const { mensagem, historico = [] } = req.body || {};

    if (typeof mensagem !== "string" || !mensagem.trim()) {
      return res.status(400).json({ error: "Digite uma pergunta para o agente." });
    }
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: "GEMINI_API_KEY não configurada no servidor." });
    }

    const caixa = await obterCaixa();
    const dadosFinanceiros = {
      produtos: (caixa.produtos || []).slice(-500),
      categoriasProdutos: caixa.categoriasProdutos || [],
      categoriasDespesas: caixa.categoriasDespesas || [],
      vendas: (caixa.vendas || []).slice(-500),
      pendentes: (caixa.pendentes || []).slice(-500),
      clientes: (caixa.clientes || []).slice(-500),
      despesas: (caixa.despesas || []).slice(-500),
      anotacoes: (caixa.anotacoes || []).slice(-200),
      consumos: (caixa.consumos || []).slice(-200),
      caixaAtual: Number(caixa.caixa) || 0,
      ajusteCaixa: Number(caixa.ajusteCaixa) || 0
    };

    const instrucoes = `
Você é o AGENTE FINANCEIRO INTELIGENTE do Sistema MAGNUS.
Analise exclusivamente os dados reais fornecidos pelo MongoDB.
Analise vendas, faturamento, lucro, margem, despesas, caixa, estoque,
produtos mais vendidos, clientes, pendências e consumos internos.
Nunca invente dados ou valores. Não conte vendas canceladas como faturamento.
Diferencie faturamento, lucro e saldo de caixa.
Se faltarem dados para um cálculo, explique claramente.
Responda em português brasileiro, com valores em reais (R$), de forma
direta, profissional e com cálculos precisos.
Você é somente analista: não altere dados nem execute operações.
`;

    const conversas = Array.isArray(historico)
      ? historico
          .filter(item =>
            ["user", "assistant"].includes(item.role) &&
            typeof item.content === "string"
          )
          .slice(-12)
          .map(item => ({
            role: item.role === "assistant" ? "model" : "user",
            parts: [{ text: item.content.slice(0, 5000) }]
          }))
      : [];

    const contents = [
      ...conversas,
      {
        role: "user",
        parts: [{
          text:
            "DADOS ATUAIS DO SISTEMA MAGNUS:\n" +
            JSON.stringify(dadosFinanceiros) +
            "\n\nPERGUNTA DO USUÁRIO:\n" +
            mensagem.trim()
        }]
      }
    ];

    const resposta = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": process.env.GEMINI_API_KEY
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: instrucoes }] },
          contents,
          generationConfig: { temperature: 0.4, maxOutputTokens: 4096 }
        })
      }
    );

    const resultado = await resposta.json();
    if (!resposta.ok) {
      console.error("ERRO GEMINI:", resultado);
      return res.status(502).json({
        error: "Erro ao consultar inteligência artificial.",
        details: resultado.error?.message || "Erro na API do Gemini."
      });
    }

    const texto = resultado.candidates?.[0]?.content?.parts
      ?.map(item => item.text || "")
      .join("\n")
      .trim();

    if (!texto) return res.status(502).json({ error: "O Gemini não retornou uma resposta." });
    res.json({ success: true, resposta: texto });
  } catch (err) {
    console.error("ERRO AGENTE FINANCEIRO:", err);
    res.status(500).json({ error: "Erro interno do agente financeiro." });
  }
});

async function iniciarServidor() {
  try {
    await mongoose.connect(process.env.MONGO_URL);
    console.log("🔥 CONECTADO AO MONGO");
    await obterCaixa();
    app.listen(PORT, () => console.log(`🚀 MAGNUS rodando na porta ${PORT}`));
  } catch (err) {
    console.error("💥 ERRO AO INICIAR:", err.message);
    process.exit(1);
  }
}

iniciarServidor();
