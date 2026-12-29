 // ===== BLOCO: IMPORTAÇÕES =====
    // Importa Firebase (auth), bibliotecas externas e hooks do React
    
    import jsPDF from "jspdf";
    import { useState, useEffect, useMemo } from "react";
    import "./Css dois.css";
    import "./despesas.css";
    
    
    // ===== BLOCO: CONFIGURAÇÃO API =====
    // URL base do seu backend
    
    const API = "https://caixa-ape-da-milla.onrender.com";
    
    
    // ===== BLOCO: FUNÇÃO UTILITÁRIA (safeNumber) =====
    // Converte valores para número com segurança (aceita vírgula, texto, etc)
    
    
    const safeNumber = (value) => {
      if (value === null || value === undefined) return 0;
    
      const num = Number(
        String(value)
          .replace(",", ".")
          .replace(/[^\d.-]/g, "")
      );
    
    
      return isNaN(num) ? 0 : num;
    };
    
    // Calcula o lucro líquido de uma venda, já abatendo o desconto concedido.
    const calcularLucroVenda = (venda) => {
      const lucroProdutos = (venda?.itens || []).reduce((soma, item) => {
        const precoVendaItem = safeNumber(item.precoVenda);
        const custoItem = safeNumber(item.preco);
        const quantidade = safeNumber(item.qtd) || 1;
        return soma + (precoVendaItem - custoItem) * quantidade;
      }, 0);
    
      return lucroProdutos - safeNumber(venda?.desconto);
    };
    
    // Recupera o lucro que ainda pertence ao saldo pendente.
    // Compatível com vendas antigas que ainda não possuem lucroRestante.
    const calcularLucroRestanteVenda = (venda) => {
      if (venda?.lucroRestante !== undefined && venda?.lucroRestante !== null) {
        return safeNumber(venda.lucroRestante);
      }
    
      const totalAtual = safeNumber(venda?.total);
      const totalOriginal = safeNumber(venda?.valorOriginal) ||
        Math.max(
          0,
          (venda?.itens || []).reduce(
            (soma, item) =>
              soma + safeNumber(item.precoVenda) * (safeNumber(item.qtd) || 1),
            0
          ) - safeNumber(venda?.desconto)
        );
    
      const lucroOriginal = venda?.lucroOriginal !== undefined
        ? safeNumber(venda.lucroOriginal)
        : calcularLucroVenda(venda);
    
      if (totalOriginal <= 0) return lucroOriginal;
      return lucroOriginal * Math.max(0, Math.min(1, totalAtual / totalOriginal));
    };
    
    // Distribui um recebimento pelas vendas mais antigas, sem misturar seus lucros.
    const simularPagamentoCliente = (vendas, valorPago) => {
      let restanteCentavos = Math.round(safeNumber(valorPago) * 100);
      let lucroCentavos = 0;
      const novasPendencias = [];
      const aplicacoes = [];
    
      const ordenadas = [...vendas].sort(
        (a, b) => safeNumber(a.timestamp) - safeNumber(b.timestamp)
      );
    
      ordenadas.forEach((venda) => {
        const saldoCentavos = Math.max(0, Math.round(safeNumber(venda.total) * 100));
        const lucroRestante = calcularLucroRestanteVenda(venda);
    
        if (restanteCentavos <= 0 || saldoCentavos <= 0) {
          if (saldoCentavos > 0) novasPendencias.push(venda);
          return;
        }
    
        const aplicadoCentavos = Math.min(restanteCentavos, saldoCentavos);
        const proporcao = saldoCentavos > 0 ? aplicadoCentavos / saldoCentavos : 0;
        const lucroAplicado = aplicadoCentavos === saldoCentavos
          ? lucroRestante
          : lucroRestante * proporcao;
    
        const lucroAplicadoCentavos = Math.round(lucroAplicado * 100);
        const saldoNovoCentavos = saldoCentavos - aplicadoCentavos;
        const lucroNovo = aplicadoCentavos === saldoCentavos
          ? 0
          : lucroRestante - lucroAplicadoCentavos / 100;
    
        lucroCentavos += lucroAplicadoCentavos;
        restanteCentavos -= aplicadoCentavos;
    
        aplicacoes.push({
          vendaId: venda.id,
          dataVenda: venda.data,
          valorAplicado: aplicadoCentavos / 100,
          lucroReconhecido: lucroAplicadoCentavos / 100
        });
    
        if (saldoNovoCentavos > 0) {
          novasPendencias.push({
            ...venda,
            valorOriginal: safeNumber(venda.valorOriginal) || safeNumber(venda.total),
            lucroOriginal: venda.lucroOriginal !== undefined
              ? safeNumber(venda.lucroOriginal)
              : calcularLucroVenda(venda),
            total: saldoNovoCentavos / 100,
            lucroRestante: lucroNovo
          });
        }
      });
    
      return {
        novasPendencias,
        lucroReconhecido: lucroCentavos / 100,
        aplicacoes
      };
    };
    const cardStyle = {
      background:
        "linear-gradient(180deg, rgba(25,25,35,0.95), rgba(12,12,18,0.98))",
    
      border: "1px solid rgba(255,255,255,0.08)",
    
      borderRadius: 22,
    
      padding: 22,
    
      color: "#fff",
    
      boxShadow:
        "0 15px 40px rgba(0,0,0,0.35)",
    
      backdropFilter: "blur(14px)",
    
      transition: "0.25s ease",
    
      position: "relative",
    
      overflow: "hidden"
    };
    
    
  async function perguntarAgente(mensagem, historico = []) {
    const response = await fetch(
      "https://caixa-ape-da-milla.onrender.com/agente-financeiro",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mensagem, historico })
      }
    );
 
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error(`O servidor respondeu de forma inválida (HTTP ${response.status}).`);
    }
 
    if (!response.ok) {
      const detalhe = data.details || data.error || "Erro desconhecido ao consultar o agente.";
      throw new Error(`${detalhe} (HTTP ${response.status})`);
    }
 
    if (!data.resposta) {
      throw new Error("O servidor não retornou uma resposta do agente.");
    }
 
    return data.resposta;
  }
  
    // ===== BLOCO: COMPONENTE PRINCIPAL =====
    
    export default function App() {
   
     // Identificação das vendas no ciclo atual do histórico do cliente.
     const obterInfoVendaCliente = (venda) => {
       const vendasDoCiclo = historicoClientes
         .filter(v => v.cliente === venda.cliente && v.modo === "pendente" && v.origem !== "quitacao")
         .sort((a, b) => safeNumber(a.timestamp) - safeNumber(b.timestamp));
       const indice = vendasDoCiclo.findIndex(v => String(v.id) === String(venda.id));
       const pendenciaAtual = pendentes.find(p => p.cliente === venda.cliente && String(p.id) === String(venda.id));
       let status = "QUITADA";
       let cor = "#16a34a";
       if (pendenciaAtual) {
         const saldoAtual = Math.round(safeNumber(pendenciaAtual.total) * 100);
         const valorOriginal = Math.round((safeNumber(venda.valorOriginal) || safeNumber(venda.total)) * 100);
         if (saldoAtual < valorOriginal) { status = "PAGAMENTO PARCIAL"; cor = "#ca8a04"; }
         else { status = "EM ABERTO"; cor = "#dc2626"; }
       }
       return { numero: indice >= 0 ? indice + 1 : 0, status, cor };
     };
    
      const normalizarData = (data) => {
      if (!data) return null;
    
      // já está em ISO (2026-06-03)
      if (data.includes("-")) {
        const [ano, mes, dia] = data.split("-");
        return `${dia}/${mes}/${ano}`;
      }
    
      // já está em BR
      if (data.includes("/")) {
        const [dia, mes, ano] = data.split("/");
        return `${dia}/${mes}/${ano}`;
      }
    
      return null;
    };
    const dataParaDate = (data) => {
      if (!data) return new Date(0);
    
      if (data.includes("-")) {
        return new Date(data);
      }
    
      const [dia, mes, ano] = data.split("/");
      return new Date(Number(ano), Number(mes) - 1, Number(dia));
    };
      // ===== BLOCO: ESTADOS GERAIS =====
      // Controle geral da aplicação
    
      const [ajusteEstoque, setAjusteEstoque] =
      useState(1);
    
    const [estoqueIlimitadoTemp,
      setEstoqueIlimitadoTemp] =
      useState(false);
      const [produtoModal, setProdutoModal] =
      useState(null);
      const [modalCategoria, setModalCategoria] =
      useState(false);
      const [openHistoricoConsumo, setOpenHistoricoConsumo] = useState(false);
      const [consumos, setConsumos] = useState([]);
      const [buscaConsumo, setBuscaConsumo] = useState("");
      const [openConsumo, setOpenConsumo] = useState(false);
      const [carrinhoConsumo, setCarrinhoConsumo] = useState([]);
      const [dataInicioConsumo, setDataInicioConsumo] = useState("");
      const [buscaProduto, setBuscaProduto] = useState("");
      
    const [dataFimConsumo, setDataFimConsumo] = useState("");
    const [filtroAplicadoConsumo, setFiltroAplicadoConsumo] = useState(false);
      const [registrosPendentes, setRegistrosPendentes] = useState([]);
      const [categoriaSelecionada, setCategoriaSelecionada] = useState(null);
      const [tab, setTab] = useState("vendas");
      const hojeBR = normalizarData(new Date().toLocaleDateString("pt-BR"));
      const [editando, setEditando] = useState(null);
      const [abrirClientePendente, setAbrirClientePendente] = useState(false);
      const [anotacaoSelecionada, setAnotacaoSelecionada] = useState(null);
      const [clientePendente, setClientePendente] = useState("");
      const [confirmarExclusao, setConfirmarExclusao] = useState(false);
      const [anotacaoExcluir, setAnotacaoExcluir] = useState(null);
      const [mostrarCaixa, setMostrarCaixa] = useState(true);
  
      // ===== AGENTE FINANCEIRO =====
      const [agenteAberto, setAgenteAberto] = useState(false);
      const [mensagemAgente, setMensagemAgente] = useState("");
      const [historicoAgente, setHistoricoAgente] = useState([]);
      const [carregandoAgente, setCarregandoAgente] = useState(false);
  
  
      // Envia a mensagem e mantém o contexto da conversa nesta sessão.
      const enviarMensagemAgente = async () => {
        const mensagem = mensagemAgente.trim();
  
        if (!mensagem || carregandoAgente) return;
  
        const historicoAnterior = historicoAgente;
        setHistoricoAgente(prev => [
          ...prev,
          { role: "user", content: mensagem }
        ]);
        setMensagemAgente("");
        setCarregandoAgente(true);
  
        try {
          const resposta = await perguntarAgente(mensagem, historicoAnterior);
  
          setHistoricoAgente(prev => [
            ...prev,
            { role: "assistant", content: resposta || "Não recebi uma resposta do agente." }
          ]);
        } catch (error) {
          console.error("Erro ao consultar o agente financeiro:", error);
          setHistoricoAgente(prev => [
            ...prev,
            {
              role: "assistant",
              content: error?.message || "Não foi possível consultar o agente agora. Tente novamente."
            }
          ]);
        } finally {
          setCarregandoAgente(false);
        }
      };
      const [confirmarVenda, setConfirmarVenda] = useState(false);
      const [confirmarDespesa, setConfirmarDespesa] = useState(false);
      const [modalHistorico, setModalHistorico] = useState(false);
      const [ajusteCaixa, setAjusteCaixa] = useState(0);
      const [clienteHistorico, setClienteHistorico] = useState(null);
      const [confirmarCancelamento, setConfirmarCancelamento] =
      useState(false);
    
    // filtro data estatisticas // 
    const [dataInicioStats, setDataInicioStats] = useState("");
    const [dataFimStats, setDataFimStats] = useState("");
    const [filtroStats, setFiltroStats] = useState(false);
    
    
    
    
    
    const converterData = (valor) => {
    
      if (!valor) return null;
    
      if (typeof valor !== "string") {
        valor = String(valor);
      }
    
      let data;
    
      if (valor.includes("T")) {
    
        const [parteData] = valor.split("T");
        const [ano, mes, dia] = parteData.split("-");
    
        data = new Date(
          Number(ano),
          Number(mes) - 1,
          Number(dia)
        );
    
      } else if (valor.includes("-")) {
    
        const [ano, mes, dia] = valor.split("-");
    
        data = new Date(
          Number(ano),
          Number(mes) - 1,
          Number(dia)
        );
    
      } else if (valor.includes("/")) {
    
        const [dia, mes, ano] = valor.split("/");
    
        data = new Date(
          Number(ano),
          Number(mes) - 1,
          Number(dia)
        );
    
      } else {
    
        data = new Date(valor);
    
      }
    
      if (isNaN(data.getTime())) return null;
    
      data.setHours(0, 0, 0, 0);
    
      return data;
    
    };
    
    
    const consumosFiltrados = consumos.filter(c => {
    
      const dataConsumo = converterData(c.data);
    
      if (!dataConsumo) return false;
    
      if (filtroAplicadoConsumo) {
    
        if (dataInicioConsumo) {
    
          const inicio = converterData(dataInicioConsumo);
    
          inicio.setHours(0, 0, 0, 0);
    
          if (dataConsumo < inicio) {
            return false;
          }
    
        }
    
        if (dataFimConsumo) {
    
          const fim = converterData(dataFimConsumo);
    
          fim.setHours(23, 59, 59, 999);
    
          if (dataConsumo > fim) {
            return false;
          }
    
        }
    
      }
    
      return true;
    
    });
    
    const totalGastoConsumo = consumosFiltrados.reduce(
      (total, c) =>
        total +
        (c.itens || []).reduce(
          (soma, i) =>
            soma + Number(i.preco || 0) * Number(i.qtd || 1),
          0
        ),
      0
    );
    
      const [modalHistoricoDespesa,setModalHistoricoDespesa] = useState(false);
    
    const [categoriaDespesaSelecionada,setCategoriaDespesaSelecionada] = useState(null);
    
    const [dataInicioDespesa,setDataInicioDespesa] = useState("");
    
    const [filtroAplicadoDespesa, setFiltroAplicadoDespesa] = useState(false);
    
    const [dataFimDespesa,setDataFimDespesa] = useState("");
    
    const [modalReajuste, setModalReajuste] =
      useState(false);
    
    const [clienteReajuste, setClienteReajuste] =
      useState(null);
    
    const [novoValorCliente, setNovoValorCliente] =
      useState("");
    
      const [modalQuitarTotal, setModalQuitarTotal] =
      useState(false);
    
    const [clienteQuitarTotal, setClienteQuitarTotal] =
      useState(null);
    
    const [vendaCancelar, setVendaCancelar] =
      useState(null);
    const [confirmarQuitacao, setConfirmarQuitacao] =
      useState(false);
    
    const [resumoQuitacao, setResumoQuitacao] =
      useState(null);
      const [email, setEmail] = useState("");
      const [password, setPassword] = useState("");
    
      const [loaded, setLoaded] = useState(false);
      const [firstLoadDone, setFirstLoadDone] = useState(false);
      const [menuAberto, setMenuAberto] = useState(true);
      const [confirmarExcluirCliente, setConfirmarExcluirCliente] =
      useState(false);
    
    const [clienteExcluir, setClienteExcluir] =
      useState(null);
    
      const [desconto, setDesconto] = useState(0);
    const [modalDesconto, setModalDesconto] = useState(false);
    const [valorDesconto, setValorDesconto] = useState("");
    const [infoAberta, setInfoAberta] = useState(null);
    
    
      // ===== BLOCO: DESPESAS =====
      // Controle de despesas do sistema
    
      const [despesas, setDespesas] = useState([]);
      const [nomeDespesa, setNomeDespesa] = useState("");
      const [valorDespesa, setValorDespesa] = useState("");
      const [categoriaDespesa, setCategoriaDespesa] = useState("");
      const categoriasDespesa = [...new Set(despesas.map(d => d.categoria))];
      const [filtroDespesaCategoria, setFiltroDespesaCategoria] = useState(null);
     
    const despesasFiltradas = despesas.filter(d => {
    
    if(
    filtroDespesaCategoria &&
    filtroDespesaCategoria !== "__TODAS__" &&
    d.categoria !== filtroDespesaCategoria
    ){
    return false;
    }
    
    
    // NORMALIZA DATA DA DESPESA
    const converterDataFiltro = (data) => {
    
    if(!data) return null;
    
    
    // 2026-06-28
    if(data.includes("-")){
    
    const [ano, mes, dia] = data.split("-");
    
    return new Date(
    Number(ano),
    Number(mes)-1,
    Number(dia)
    );
    
    }
    
    
    // 28/06/2026
    if(data.includes("/")){
    
    const [dia, mes, ano] = data.split("/");
    
    return new Date(
    Number(ano),
    Number(mes)-1,
    Number(dia)
    );
    
    }
    
    
    return null;
    
    };
    
    
    const dataDespesa = converterDataFiltro(d.data);
    
    if(!dataDespesa) return false;
    
    dataDespesa.setHours(0,0,0,0);
    
    
    // DATA INICIAL
    
    if(dataInicioDespesa){
    
    const inicio = converterDataFiltro(dataInicioDespesa);
    
    inicio.setHours(0,0,0,0);
    
    
    if(dataDespesa < inicio){
    return false;
    }
    
    }
    
    
    // DATA FINAL
    
    if(dataFimDespesa){
    
    const fim = converterDataFiltro(dataFimDespesa);
    
    fim.setHours(23,59,59,999);
    
    
    if(dataDespesa > fim){
    return false;
    }
    
    }
    
    
    return true;
    
    });
      // ===== BLOCO: DADOS PRINCIPAIS =====
      // Dados do sistema (produtos, vendas, clientes)
    
      const [produtos, setProdutos] = useState([]);
      const [categoria, setCategoria] = useState("");
      const [categoriasProdutos, setCategoriasProdutos] = useState([]);
    const [categoriasDespesas, setCategoriasDespesas] = useState([]);
      const [novaCategoria, setNovaCategoria] = useState("");
      const [vendas, setVendas] = useState([]);
      
    
    
      const [historicoClientes, setHistoricoClientes] = useState(() => {
      return JSON.parse(
        localStorage.getItem("historicoClientes")
      ) || [];
    });
      const [pendentes, setPendentes] = useState([]);
      const [clientes, setClientes] = useState([]);
      const [menuPagamento, setMenuPagamento] = useState(false);
      
      // Bloqueio de quitação Total  //
    
    const possuiPendencias = pendentes.some(
      p => p.cliente === clienteQuitarTotal?.nome
    );
    
    const possuiQuitacaoParcial = possuiPendencias &&
      vendas.some(
        v =>
          v.cliente === clienteQuitarTotal?.nome &&
          v.modo === "pendente_pago" &&
          v.origem === "quitacao"
        );
    
     
      // ===== BLOCO: CLIENTES =====
      // Controle de cliente selecionado e cadastro
    
      const [novoCliente, setNovoCliente] = useState("");
      const [clienteSelecionado, setClienteSelecionado] = useState(null);
    
    
      // ===== BLOCO: CADASTRO DE PRODUTO =====
    
      const [nome, setNome] = useState("");
      const [preco, setPreco] = useState("");
      const [estoque, setEstoque] = useState("");
    
    
      // ===== BLOCO: BUSCA E CARRINHO =====
    
      const [busca, setBusca] = useState("");
      const [carrinho, setCarrinho] = useState([]);
     
    
    
      // ===== BLOCO: VENDA (NÍVEL 3) =====
    
      const [cliente, setCliente] = useState("");
      const [pagamento, setPagamento] = useState("dinheiro");
      const [modoVenda, setModoVenda] = useState("normal"); // normal | pendente
      const [menuModoVenda, setMenuModoVenda] = useState(false);
      const [anotacao, setAnotacao] = useState("");
      const [precoVenda, setPrecoVenda] = useState("");
      const [imagem, setImagem] = useState("");
      const [anotacoes, setAnotacoes] = useState([]);
      const [anotacaoTexto, setAnotacaoTexto] = useState("");
      const [modalQuitar, setModalQuitar] = useState(false);
      const [clienteQuitar, setClienteQuitar] = useState(null);
      const [valorQuitacao, setValorQuitacao] = useState("");
      
    
      const [subTab, setSubTab] = useState("cadastro");
      const [produtoSelecionado, setProdutoSelecionado] = useState(null);
    
      const [periodo, setPeriodo] = useState("7d");
    
      const [caixa, setCaixa] = useState(0);
    
      const [ajusteAberto, setAjusteAberto] = useState(false);
      const [valorAjuste, setValorAjuste] = useState("");
     const vendasCliente = pendentes.filter(
      p => p.cliente === clienteReajuste?.nome
    );
    
    const totalDivida = vendasCliente.reduce(
      (soma, v) => soma + Number(v.total || 0),
      0
    );
    
    const lucroTotal = vendasCliente.reduce(
      (soma, venda) =>
        soma +
        (venda.itens || []).reduce(
          (lucro, item) =>
            lucro +
            (
              (item.precoVenda || 0) -
              (item.preco || 0)
            ) *
            (item.qtd || 1),
          0
        ),
      0
    );
    
    
    
      // ===== BLOCO: QUITAR CLIENTE (FIADO) =====
      // Move vendas pendentes para vendas pagas e adiciona ao caixa
    
     const quitarCliente = () => {
      if (!clienteQuitar) return;
    
      const valorPago = safeNumber(valorQuitacao);
      if (valorPago <= 0) {
        alert("Digite um valor válido");
        return;
      }
    
      const vendasCliente = pendentes.filter(
        p => p.cliente === clienteQuitar.nome
      );
    
      const totalDividaCentavos = vendasCliente.reduce(
        (soma, venda) => soma + Math.round(safeNumber(venda.total) * 100),
        0
      );
      const valorPagoCentavos = Math.round(valorPago * 100);
    
      if (valorPagoCentavos > totalDividaCentavos) {
        alert("Valor maior que a dívida");
        return;
      }
    
      const resultado = simularPagamentoCliente(vendasCliente, valorPagoCentavos / 100);
      const agora = new Date();
      const timestamp = Date.now();
    
      const registroQuitacao = {
        id: timestamp,
        cliente: clienteQuitar.nome,
        modo: "pendente_pago",
        origem: "quitacao",
        total: valorPagoCentavos / 100,
        lucroQuitacao: resultado.lucroReconhecido,
        aplicacoes: resultado.aplicacoes,
        data: agora.toLocaleDateString("pt-BR"),
        hora: agora.toTimeString().slice(0, 5),
        timestamp,
        itens: []
      };
    
      setCaixa(prev => Math.round((safeNumber(prev) + valorPagoCentavos / 100) * 100) / 100);
      setVendas(prev => [...prev, registroQuitacao]);
    
      const outrosPendentes = pendentes.filter(
        p => p.cliente !== clienteQuitar.nome
      );
      const pendenciasAtualizadas = [
        ...outrosPendentes,
        ...resultado.novasPendencias
      ];
      setPendentes(pendenciasAtualizadas);
    
      setClientes(prev =>
        prev.map(c =>
          c.nome === clienteQuitar.nome
            ? {
                ...c,
                pagamentoParcial: resultado.novasPendencias.length > 0,
                possuiQuitacaoParcial: resultado.novasPendencias.length > 0
              }
            : c
        )
      );
    
      setHistoricoClientes(prev => {
        const novoHistorico = [...prev, registroQuitacao];
        localStorage.setItem("historicoClientes", JSON.stringify(novoHistorico));
        return novoHistorico;
      });
    
      setModalQuitar(false);
      setClienteQuitar(null);
      setValorQuitacao("");
    };
    
    
    const quitarClienteTotal = (nomeCliente) => {
      const vendasCliente = pendentes
        .filter(p => p.cliente === nomeCliente)
        .sort((a, b) => safeNumber(a.timestamp) - safeNumber(b.timestamp));
    
      if (!vendasCliente.length) {
        alert("Cliente não possui pendências");
        return;
      }
    
      const totalDividaCentavos = vendasCliente.reduce(
        (soma, venda) => soma + Math.round(safeNumber(venda.total) * 100),
        0
      );
      const totalDivida = totalDividaCentavos / 100;
      const resultado = simularPagamentoCliente(vendasCliente, totalDivida);
      const agora = new Date();
      const quitacaoTotal = {
        id: Date.now(),
        cliente: nomeCliente,
        modo: "pendente_pago_total",
        origem: "quitacao",
        total: totalDivida,
        lucroQuitacao: resultado.lucroReconhecido,
        aplicacoes: resultado.aplicacoes,
        data: agora.toLocaleDateString("pt-BR"),
        hora: agora.toTimeString().slice(0, 5),
        timestamp: Date.now(),
        itens: []
      };
    
      setCaixa(prev => Math.round((safeNumber(prev) + totalDivida) * 100) / 100);
      setVendas(prev => [...prev, quitacaoTotal]);
      setClientes(prev =>
        prev.map(c =>
          c.nome === nomeCliente
            ? { ...c, possuiQuitacaoParcial: false, pagamentoParcial: false }
            : c
        )
      );
    
      // Ao quitar 100% da dívida, encerra o ciclo do histórico deste cliente.
      // As vendas quitadas continuam registradas normalmente em "vendas".
      setHistoricoClientes(prev => {
        const novoHistorico = prev.filter(
          venda => venda.cliente !== nomeCliente
        );
        localStorage.setItem("historicoClientes", JSON.stringify(novoHistorico));
        return novoHistorico;
      });
   
      setPendentes(prev => prev.filter(p => p.cliente !== nomeCliente));
    };
    
      // ===== BLOCO: FILTRO DE CLIENTES =====
      // Sugestão automática baseada no nome digitado
      const clientesFiltrados =
        cliente.trim().length > 0
          ? clientes
              .filter(c =>
                c.nome?.toLowerCase().includes(cliente.toLowerCase())
              )
              .slice(0, 5)
          : [];
    
      
    
    
    
      // ===== BLOCO: ADICIONAR DESPESA =====
    
     const adicionarDespesa = () => {
    
      if (!categoriaDespesa || categoriaDespesa.trim() === "") {
        alert("Selecione uma categoria");
        return;
      }
    
      if (!nomeDespesa || !valorDespesa) {
        alert("Preencha nome e valor");
        return;
      }
    
      const valorNumerico = Number(valorDespesa);
    
      if (isNaN(valorNumerico) || valorNumerico <= 0) {
        alert("Por favor digite um valor válido");
        return;
      }
    
      const agora = new Date();
    
      setDespesas(prev => [
        {
          id: Date.now(),
          categoria: categoriaDespesa,
          nome: nomeDespesa,
          valor: valorNumerico, // 👈 agora seguro
          data: agora.toISOString().split("T")[0],
          hora: agora.toTimeString().slice(0, 5),
          timestamp: Date.now()
        },
        ...prev
      ]);
    
      setNomeDespesa("");
      setValorDespesa("");
      setCategoriaDespesa("");
    };
    
    
      // ===== BLOCO: TOTAL DE DESPESAS =====
    
     const despesasFiltradasStats = despesas.filter(d => {
    
      const dataDespesa = converterData(d.data);
    
      if (!dataDespesa) return false;
    
      // ================= FILTRO PERSONALIZADO =================
    
      if (filtroStats) {
    
        if (dataInicioStats) {
    
          const inicio = converterData(dataInicioStats);
          inicio.setHours(0, 0, 0, 0);
    
          if (dataDespesa < inicio) {
            return false;
          }
    
        }
    
        if (dataFimStats) {
    
          const fim = converterData(dataFimStats);
          fim.setHours(23, 59, 59, 999);
    
          if (dataDespesa > fim) {
            return false;
          }
    
        }
    
      }
    
      // ================= FILTRO POR PERÍODO =================
    
      const hoje = new Date();
    
      const diff =
        (hoje - dataDespesa) / (1000 * 60 * 60 * 24);
    
      if (periodo === "hoje") return diff < 1;
      if (periodo === "7d") return diff <= 7;
      if (periodo === "14d") return diff <= 14;
      if (periodo === "1m") return diff <= 30;
      if (periodo === "3m") return diff <= 90;
      if (periodo === "1y") return diff <= 365;
    
      return true;
    
    });
    
    // Total geral (NUNCA entra em filtros)
    const totalDespesas = despesas.reduce(
      (s, d) => s + Number(d.valor || 0),
      0
    );
    
    // Total somente para Estatísticas (obedece aos filtros)
    const totalDespesasStats = despesasFiltradasStats.reduce(
      (s, d) => s + Number(d.valor || 0),
      0
    );
    
    
    
      // ===== BLOCO: MÉTRICAS (useMemo) =====
    
      // Total investido no estoque
      const totalInvestido = useMemo(() => {
        return produtos.reduce(
          (s, p) =>
            s + safeNumber(p.preco) * safeNumber(p.estoque),
          0
        );
      }, [produtos]);
    
      // Valor potencial de venda
      const valorVenda = useMemo(() => {
        return produtos.reduce(
          (s, p) =>
            s + safeNumber(p.precoVenda) * safeNumber(p.estoque),
          0
        );
      }, [produtos]);
    
      // Lucro estimado
      const lucroEstimado = useMemo(() => {
        return produtos.reduce(
          (s, p) =>
            s +
            (safeNumber(p.precoVenda) - safeNumber(p.preco)) *
              safeNumber(p.estoque),
          0
        );
      }, [produtos]);
    
      // 📊 Margem média do estoque
    const margemMediaEstoque = useMemo(() => {
      return totalInvestido > 0
        ? (lucroEstimado / totalInvestido) * 100
        : 0;
    }, [lucroEstimado, totalInvestido]);
    
    
    
      // ===== BLOCO: EXCLUIR PRODUTO =====
      // Remove do estado e tenta remover do backend
    
      const excluirProduto = async (id) => {
        setProdutos(prev => prev.filter(p => p.id !== id));
    
        await fetch(API + "/produtos/" + id, {
          method: "DELETE",
          headers: {}
        });
      };
    
    
    
      
    
    
      // ===== BLOCO: TOP PRODUTOS =====
      // Calcula os produtos mais vendidos
    const topProdutos = useMemo(() => {
      const mapa = {};
    
      vendas
        .filter(v => v.origem !== "quitacao" && v.status !== "cancelada")
        .forEach(v => {
    
          (v.itens || []).forEach(item => {
    
            const id = item.id;
            const qtd = item.qtd || 1;
    
            // 🔥 CORREÇÃO AQUI
            if (!mapa[id]) {
              mapa[id] = {
                id,
                nome: item.nome,
                total: 0,
                preco: item.precoVenda || 0,
                custo: item.preco || 0
              };
            }
    
            mapa[id].total += qtd;
    
          });
    
        });
    
      return Object.values(mapa)
        .sort((a, b) => b.total - a.total);
    
    }, [vendas]);
    
    
      // ===== BLOCO: FUNÇÃO AUXILIAR (toNumber) =====
     const toNumber = (value) => {
       if (!value) return 0;
       return parseFloat(String(value).replace(",", "."));
     };
 
 
     // ===== BLOCO: LOAD (CARREGAR TODOS OS DADOS DO BACKEND) =====
     // Uma única leitura carrega todos os módulos do caixa compartilhado.
     useEffect(() => {
       let isMounted = true;
       const carregarDados = async () => {
         try {
           const resposta = await fetch(API + "/dados");
           if (!resposta.ok) throw new Error(await resposta.text());
           const d = await resposta.json();
           if (!isMounted) return;
 
           setProdutos(Array.isArray(d.produtos) ? d.produtos : []);
           setVendas(Array.isArray(d.vendas) ? d.vendas : []);
           setPendentes(Array.isArray(d.pendentes) ? d.pendentes : []);
           setClientes(Array.isArray(d.clientes) ? d.clientes : []);
           setDespesas(Array.isArray(d.despesas) ? d.despesas : []);
           setAnotacoes(Array.isArray(d.anotacoes) ? d.anotacoes : []);
           setConsumos(Array.isArray(d.consumos) ? d.consumos : []);
           setCategoriasProdutos(Array.isArray(d.categoriasProdutos) ? d.categoriasProdutos : []);
           setCategoriasDespesas(Array.isArray(d.categoriasDespesas) ? d.categoriasDespesas : []);
           setAjusteCaixa(Number(d.ajusteCaixa) || 0);
           setCaixa(Number(d.caixa) || 0);
 
           setLoaded(true);
           setFirstLoadDone(true);
           console.log("✅ DADOS COMPLETOS CARREGADOS:", d);
         } catch (err) {
           console.error("❌ ERRO AO CARREGAR DADOS:", err);
         }
       };
       carregarDados();
       return () => { isMounted = false; };
     }, []);
 
     // ===== BLOCO: SAVE (SALVAR NO BACKEND - AUTO SAVE) =====
    // Salva automaticamente quando algo muda
    
    useEffect(() => {
      if (!firstLoadDone || !loaded) return;
 const timeout = setTimeout(() => {
        fetch(API + "/dados", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",},
          body: JSON.stringify({
      produtos,
      
      pendentes,
      clientes,
      
      
      anotacoes,
      categoriasProdutos,
    categoriasDespesas,
      
      caixa,
    
       ajusteCaixa
    })
        })
          .then(async r => {
            if (!r.ok) {
              const text = await r.text();
              throw new Error(text);
            }
            return r.json();
          })
          .then(() => console.log("💾 SALVO COM SUCESSO"))
          .catch(err => console.log("❌ ERRO SAVE:", err.message));
      }, 800);
    
      return () => clearTimeout(timeout);
    }, [
      produtos,
      vendas,
      pendentes,
      clientes,
    
      
      anotacoes,
    
      categoriasProdutos,
      categoriasDespesas,
    
      caixa,
      ajusteCaixa,
    
      firstLoadDone,
      loaded,
    ]);
    
    // ===== SAVE VENDAS SEPARADO =====
    useEffect(() => {
      if (!firstLoadDone || !loaded) return;
    
      const timeout = setTimeout(() => {
        fetch(API + "/vendas", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",},
          body: JSON.stringify(vendas)
        })
          .then(r => r.json())
          .then(() => console.log("💾 VENDAS SALVAS"))
          .catch(err => console.log("❌ ERRO VENDAS:", err));
      }, 800);
    
      return () => clearTimeout(timeout);
    }, [vendas, firstLoadDone, loaded]);
    
    // ===== SAVE DESPESAS SEPARADO =====
    useEffect(() => {
      if (!firstLoadDone || !loaded) return;
    
      const timeout = setTimeout(() => {
        fetch(API + "/despesas", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",},
          body: JSON.stringify(despesas)
        })
          .then(r => r.json())
          .then(() => console.log("💾 DESPESAS SALVAS"))
          .catch(err => console.log("❌ ERRO DESPESAS:", err));
      }, 800);
    
      return () => clearTimeout(timeout);
    }, [despesas, firstLoadDone, loaded]);
    
    
    // ===== SAVE CONSUMOS SEPARADO =====
    useEffect(() => {
      if (!firstLoadDone || !loaded) return;
    
      
    
      const timeout = setTimeout(() => {
        fetch(API + "/consumos", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",},
          body: JSON.stringify(consumos)
        })
        .then(r => r.json())
        .then(() => console.log("💾 CONSUMOS SALVOS"))
        .catch(err => console.log("❌ ERRO CONSUMOS:", err));
      }, 800);
    
      return () => clearTimeout(timeout);
    
    }, [consumos, firstLoadDone, loaded]);
    
    // HISTÓRICO DE CLIENTES: sincronizado com vendas do MongoDB.
   useEffect(() => {
     setHistoricoClientes(vendas);
     localStorage.setItem("historicoClientes", JSON.stringify(vendas));
   }, [vendas]);
    
    
      // ================= PRODUTOS =================
    const adicionarProduto = () => {
      const precoNum = toNumber(preco);
      const precoVendaNum = toNumber(precoVenda);
      const estoqueNum = parseInt(estoque);
    
      // 🔥 VALIDAÇÃO
      if (
        !nome ||
        !categoria ||
        precoNum <= 0 ||
        precoVendaNum <= 0 ||
        isNaN(estoqueNum)
      ) {
        alert("Preencha os valores corretamente");
        return;
      }
    
    if (!categoria || !categoria.trim()) {
      alert("⚠️ Selecione uma categoria para o produto.");
      return;
    }
    
      setProdutos(prev => [
      ...prev,
      {
        id: Date.now(),
    
        nome: nome.trim(),
    
        preco: safeNumber(preco),
        precoVenda: safeNumber(precoVenda),
    
        estoque: estoqueIlimitadoTemp
          ? 0
          : safeNumber(estoque),
    
        estoqueIlimitado: estoqueIlimitadoTemp,
    
        imagem,
    
        categoria: categoria.trim()
      }
    ]);
    
      // limpa categoria selecionada
      setCategoria("");
    
      // limpar campos
      setNome("");
      setPreco("");
      setPrecoVenda("");
      setEstoque("");
      setImagem("");
      setEstoqueIlimitadoTemp(false);
    };
    
    const produtosFiltrados =
      busca.trim().length > 0
        ? produtos
            .filter(p =>
              p.nome?.toLowerCase().includes(busca.toLowerCase())
            )
            .slice(0, 5)
        : [];
    
    const produtosConsumoFiltrados = Array.isArray(produtos)
      ? produtos.filter((p) => {
          if (!p?.nome) return false;
    
          return p.nome
            .toLowerCase()
            .includes((buscaConsumo || "").toLowerCase());
        })
      : [];
    
    const criarCategoriaProduto = () => {
      if (!novaCategoria.trim()) return;
    
      const existe = categoriasProdutos.some(
        c =>
          c.nome.toLowerCase() ===
          novaCategoria.trim().toLowerCase()
      );
    
      if (existe) {
        alert("Essa categoria já existe.");
        return;
      }
    
      setCategoriasProdutos(prev => [
        ...prev,
        {
          id: Date.now(),
          nome: novaCategoria.trim()
        }
      ]);
    
      setNovaCategoria("");
    };
    
    const criarCategoriaDespesa = () => {
    
      if (!novaCategoria.trim()) return;
    
      const existe = categoriasDespesas.some(
        c =>
          c.nome.toLowerCase() ===
          novaCategoria.trim().toLowerCase()
      );
    
      if (existe) {
        alert("Essa categoria já existe.");
        return;
      }
    
      setCategoriasDespesas(prev => [
        ...prev,
        {
          id: Date.now(),
          nome: novaCategoria.trim()
        }
      ]);
    
      setNovaCategoria("");
    
    };
      // ================= BLOCO: ADICIONAR PRODUTO NO CARRINHO =================
    // Adiciona um produto ao carrinho e reduz o estoque automaticamente
    
    const addCarrinho = (produto) => {
      if (
      !produto ||
      (
        !produto.estoqueIlimitado &&
        produto.estoque <= 0
      )
    ) return;
    
      setCarrinho(prev => {
    
        const existe = prev.find(
          p => p.id === produto.id
        );
    
        // 🔥 BLOQUEIA vender acima do estoque
        if (
      !produto.estoqueIlimitado &&
      (existe?.qtd || 0) >= produto.estoque
    ) {
      alert("Estoque máximo atingido");
      return prev;
    }
    
        // já existe no carrinho
        if (existe) {
          return prev.map(p =>
            p.id === produto.id
              ? {
                  ...p,
                  qtd: (p.qtd || 1) + 1
                }
              : p
          );
        }
    
        // novo item
        return [
          ...prev,
          {
            ...produto,
            qtd: 1
          }
        ];
      });
    };
    
    const addConsumo = (produto) => {
    
      if (
      !produto ||
      (
        !produto.estoqueIlimitado &&
        produto.estoque <= 0
      )
    ) return;
    
      setCarrinhoConsumo(prev => {
    
        const existe = prev.find(
          p => p.id === produto.id
        );
    
        if (
      !produto.estoqueIlimitado &&
      (existe?.qtd || 0) >= produto.estoque
    ) {
      alert("Estoque máximo atingido");
      return prev;
    }
    
        if (existe) {
    
          return prev.map(p =>
            p.id === produto.id
              ? {
                  ...p,
                  qtd: p.qtd + 1
                }
              : p
          );
    
        }
    
        return [
          ...prev,
          {
            id: produto.id,
            nome: produto.nome,
            preco: produto.preco,
            qtd: 1
          }
        ];
    
      });
    
    };
    
    
    // ================= BLOCO: REMOVER ITEM DO CARRINHO =================
    // Remove 1 unidade do item ou exclui se quantidade chegar a 0
    // E devolve o estoque automaticamente
    
    const removerConsumo = (id) => {
    
      setCarrinhoConsumo(prev =>
        prev
          .map(item =>
            item.id === id
              ? {
                  ...item,
                  qtd: item.qtd - 1
                }
              : item
          )
          .filter(item => item.qtd > 0)
      );
    
    };
    
    const removerItem = (id) => {
      setCarrinho(prev =>
        prev
          .map(p =>
            p.id === id
              ? { ...p, qtd: p.qtd - 1 }
              : p
          )
          .filter(p => p.qtd > 0)
      );
    
      
    };
    
    
    
    // ================= BLOCO: LIMPAR CARRINHO =================
    // Remove todos os produtos do carrinho
    
    const limparCarrinho = () => setCarrinho([]);
    
    // 🔥 Lucro da venda atual (somente carrinho)
    
    const lucroCarrinho = carrinho.reduce(
      (soma, item) => {
    
        const lucroUnitario =
          Number(item.precoVenda || 0) -
          Number(item.preco || 0);
    
        return soma + (
          lucroUnitario *
          Number(item.qtd || 1)
        );
    
      },
      0
    );
    
    // ================= BLOCO: TOTAL DO CARRINHO =================
    // Calcula o valor total da compra
    
    const subtotal = carrinho.reduce(
      (a, p) =>
        a + safeNumber(p.precoVenda) * safeNumber(p.qtd),
      0
    );
    
    const total = Math.max(
      0,
      subtotal - desconto
    );
    
    const totalConsumo = carrinhoConsumo.reduce(
      (soma, item) =>
        soma +
        Number(item.preco || 0) *
        Number(item.qtd || 1),
      0
    );
    
    // ================= BLOCO: FINALIZAR VENDA =================
    // Converte o carrinho em uma venda normal ou pendente
    
    const finalizar = () => {
    if (modoVenda === "anotacao") {
    
      if (!anotacaoTexto?.trim()) return;
    
      const agora = new Date();
    
      const dataAtual =
        agora.toLocaleDateString("pt-BR");
    
      const vendaAnotacao = {
        id: Date.now(),
        itens: carrinho.map(item => ({ ...item })),
        total: total,
        desconto: desconto || 0,
        modo: "anotacao",
        data: dataAtual,
        hora: agora.toTimeString().slice(0, 5),
        timestamp: Date.now()
      };
    
      const produtosTexto = carrinho
        .map(item => `${item.nome} x${item.qtd || 1}`)
        .join(", ");
    
      const novaAnotacao = {
      id: Date.now(),
      itens: [...carrinho],
      descricao: anotacaoTexto,
      valor: total,
      desconto: desconto || 0,
      hora: agora.toTimeString().slice(0, 5),
      data: dataAtual,
      timestamp: Date.now()
    };
    
      setAnotacoes(prev => [
        novaAnotacao,
        ...prev
      ]);
      // 🔥 ENTRA NO RANKING IMEDIATAMENTE
      setVendas(prev => [
        ...prev,
        vendaAnotacao
      ]);
    
      // 🔥 BAIXA ESTOQUE
      setProdutos(prev =>
      prev.map(produto => {
        const itemCarrinho = carrinho.find(
          item => item.id === produto.id
        );
    
        if (!itemCarrinho) return produto;
    
        // 🔥 NÃO baixa se for ilimitado
        if (produto.estoqueIlimitado) return produto;
    
        return {
          ...produto,
          estoque:
            produto.estoque - (itemCarrinho.qtd || 1)
        };
      })
    );
    
      setAnotacaoTexto("");
      limparCarrinho();
    
      return;
    }
    
      if (!carrinho.length) return;
    
      // 🚨 Se for venda pendente, cliente é obrigatório
      if (modoVenda === "pendente" && !cliente) {
        alert("Selecione um cliente");
        return;
      }
    
      // 🔥 Se cliente não existir, cadastra automaticamente
      if (modoVenda === "pendente" && cliente) {
        const existe = clientes.some(
          c => c.nome.toLowerCase() === cliente.toLowerCase()
        );
    
        if (!existe) {
          setClientes(prev => [
            ...prev,
            {
              id: Date.now(),
              nome: cliente
            }
          ]);
        }
      }
    
      const agora = new Date();
      const timestamp = Date.now();
    
      const venda = {
      id: timestamp,
      cliente: cliente,
      pagamento: modoVenda === "normal" ? pagamento : null,
      modo: modoVenda,
      desconto: desconto || 0,
      itens: carrinho.map(item => ({ ...item })),
      total,
      valorOriginal: total,
      lucroOriginal: calcularLucroVenda({
        itens: carrinho,
        desconto: desconto || 0
      }),
    
      data: agora.toLocaleDateString("pt-BR"),
      hora: agora.toTimeString().slice(0, 5),
      timestamp
    };
    
      // 🔥 NOVO BLOCO: ANOTAÇÃO
      if (modoVenda === "anotacao") {
    
      const anotacao = {
        id: timestamp,
        descricao: carrinho.map(i => i.nome).join(", "),
        itens: carrinho.map(item => ({ ...item })),
        valor: total,
        data: venda.data,
        hora: venda.hora,
        timestamp
      };
    
      setAnotacoes(prev => [
        ...prev,
        anotacao
      ]);
    
      // 🔥 Entra no ranking de produtos
      // mas NÃO entra no caixa
      setVendas(prev => [
        ...prev,
        {
          ...venda,
          tipo: "anotacao"
        }
      ]);
    
    }
    
      // 💰 PENDENTE
    if (modoVenda === "pendente") {
    
      setPendentes(prev => [
        ...prev,
        venda
      ]);
    
      setVendas(prev => [
        ...prev,
        venda
      ]);
    
      if (cliente) {
    
        const novoHistorico = [
          ...historicoClientes,
          venda
        ];
    
        setHistoricoClientes(novoHistorico);
    
        localStorage.setItem(
          "historicoClientes",
          JSON.stringify(novoHistorico)
        );
    
      }
    
    }
    
    // 💵 NORMAL
    else {
    
      setVendas(prev => [
        ...prev,
        venda
      ]);
    
      if (cliente) {
    
        setHistoricoClientes(prev => {
    
          const novoHistorico = [
            ...prev,
            venda
          ];
    
          localStorage.setItem(
            "historicoClientes",
            JSON.stringify(novoHistorico)
          );
    
          return novoHistorico;
        });
    
      }
    
      // 💰 entra no caixa
      setCaixa(prev => prev + total);
    
    }
    
    // 🔥 BAIXA ESTOQUE SOMENTE AO FINALIZAR
    
    setProdutos(prev =>
      prev.map(produto => {
    
        const itemCarrinho = carrinho.find(
          item => item.id === produto.id
        );
    
        if (!itemCarrinho) return produto;
    
        // 🔥 REGRA PRINCIPAL
        if (produto.estoqueIlimitado) return produto;
    
        return {
          ...produto,
          estoque: Math.max(
            0,
            produto.estoque - (itemCarrinho.qtd || 1)
          )
        };
      })
    );
    
      // 🔄 RESET
      setCarrinho([]);
      setCliente("");
      setPagamento("dinheiro");
      setModoVenda("normal");
    setDesconto(0);
    setValorDesconto("");
    
    };
    
    
    const marcarComoPago = (a) => {
    
      const agora = new Date();
    
      setCaixa(prev => prev + (a.valor || 0));
    
      // ✔️ atualiza anotação (vira venda válida pro sistema)
      setVendas(prev =>
      prev.map(v =>
        v.id === a.id
          ? {
              ...v,
              modo: "anotacao_paga",
              itens: a.itens || [],
              total: a.valor || 0,
              desconto: safeNumber(a.desconto),
              data: agora.toLocaleDateString("pt-BR"),
              hora: agora.toTimeString().slice(0, 5)
            }
          : v
      )
    );
    
      setAnotacoes(prev =>
        prev.filter(item => item.id !== a.id)
      );
    };
    
    const marcarComoPendente = (a) => {
    
      const agora = new Date();
    
      const vendaPendente = {
        ...a,
        modo: "pendente",
        total: a.valor,
    
        data:
          a.data ||
          agora.toLocaleDateString("pt-BR"),
    
        hora:
          a.hora ||
          agora.toLocaleTimeString("pt-BR", {
            hour: "2-digit",
            minute: "2-digit"
          }),
    
        timestamp:
          a.timestamp ||
          Date.now()
      };
    
      setPendentes(prev => [
        ...prev,
        vendaPendente
      ]);
    setRegistrosPendentes(prev => [
      ...prev,
      {
        ...vendaPendente,
        tipo: "registro_pendente"
      }
    ]);
    
      if (vendaPendente.cliente) {
    
        setHistoricoClientes(prev => {
    
          const novoHistorico = [
            ...prev,
            vendaPendente
          ];
    
          localStorage.setItem(
            "historicoClientes",
            JSON.stringify(novoHistorico)
          );
    
          return novoHistorico;
        });
    
      }
    
      setAnotacoes(prev =>
        prev.filter(item => item.id !== a.id)
      );
    };
    
    const excluirAnotacao = (id) => {
      setAnotacoes(prev => prev.filter(a => a.id !== id));
    };
    
    // ================= PENDENTES: REMOVER =================
    // Remove uma venda pendente pelo ID
    
    const removerPendente = (id) => {
      setPendentes(prev => prev.filter(p => p.id !== id));
    };
    
    
    // ================= CLIENTES: ADICIONAR =================
    // Adiciona um novo cliente manualmente
    
    const adicionarCliente = () => {
      if (!novoCliente) return;
    
      setClientes(prev => [
        ...prev,
        {
          id: Date.now(),
          nome: novoCliente
        }
      ]);
    
      setNovoCliente("");
    };
    
    
    // ================= RESUMO: VENDAS DO DIA =================
    // Filtra vendas do dia atual
    const cancelarVenda = (id) => {
      
    
      const venda = vendas.find(v => v.id === id);
      if (!venda) return;
    
      // 🟢 DEVOLVER PRODUTOS AO ESTOQUE
      const novosProdutos = produtos.map(prod => {
    
        // CASO SUA VENDA TENHA VARIOS ITENS
        if (venda.itens) {
          const item = venda.itens.find(
      i => i.id === prod.id
    );
    
    if (item) {
      return {
        ...prod,
        estoque: prod.estoque + (item.qtd || 1)
      };
    }
        }
    
        // CASO SEJA UM PRODUTO SÓ
        if (venda.produtoId === prod.id) {
          return {
            ...prod,
            estoque: prod.estoque + venda.quantidade
          };
        }
    
        return prod;
      });
    
      // 🔴 MARCAR VENDA COMO CANCELADA
      const novasVendas = vendas.map(v =>
        v.id === id ? { ...v, status: "cancelada" } : v
      );
    
    if (
      ["normal", "pendente_pago", "anotacao_paga"].includes(venda.modo) &&
      venda.status !== "cancelada"
    ) {
      setCaixa(prev =>
        prev - Number(venda.total || 0)
      );
    }
    
      setProdutos(novosProdutos);
      setVendas(novasVendas);
    };
    
    const hoje = new Date().toLocaleDateString("pt-BR");
    
    const registrosHoje = [
    
      ...vendas
        .filter(v => v.data === hojeBR)
        .map(v => ({
          ...v,
          tipo: "venda",
          status: v.status || "paga"
     
        })),
    
      ...registrosPendentes
        .filter(r => r.data === hoje),
    
      ...despesas
        .filter(d => d.data === hoje)
        .map(d => ({
          ...d,
          tipo: "despesa"
        }))
    
    ].sort(
      (a, b) =>
        (b.timestamp || 0) -
        (a.timestamp || 0)
    );
    
    const vendasHoje = vendas.filter(
      v =>
        v.data === hojeBR &&
        v.status !== "cancelada"
    );
    
    const totalHoje = vendasHoje.reduce(
      (soma, v) => soma + (v.total || 0),
      0
    );
    
    
    // ================= FILTRO: PERÍODO DE VENDAS =================
    // Filtra vendas por período selecionado (hoje, 7d, 1m etc)
    // + filtro por intervalo de datas personalizado
    
    const filtrarVendas = () => {
      const hoje = new Date();
    
      return vendas.filter(v => {
    
        const dataVenda = dataParaDate(v.data);
    
        // ================= FILTRO PERSONALIZADO =================
    
        if (filtroStats) {
    
          if (dataInicioStats) {
    
            const inicio = converterData(dataInicioStats);
            inicio.setHours(0, 0, 0, 0);
    
            if (dataVenda < inicio) {
              return false;
            }
    
          }
    
          if (dataFimStats) {
    
            const fim = converterData(dataFimStats);
            fim.setHours(23, 59, 59, 999);
    
            if (dataVenda > fim) {
              return false;
            }
    
          }
    
        }
    
        // ================= FILTRO POR PERÍODO =================
    
        const diff =
          (hoje - dataVenda) / (1000 * 60 * 60 * 24);
    
        if (periodo === "hoje") return diff < 1;
        if (periodo === "7d") return diff <= 7;
        if (periodo === "14d") return diff <= 14;
        if (periodo === "1m") return diff <= 30;
        if (periodo === "3m") return diff <= 90;
        if (periodo === "1y") return diff <= 365;
    
        return true;
      });
    };
    
    // ================= VENDAS: FILTRADAS =================
    // Resultado após aplicar filtro
    
    const vendasFiltradas = filtrarVendas();
    
    
    // ================= FINANCEIRO: FATURAMENTO =================
    // Soma total das vendas filtradas
    
    const faturamento = vendasFiltradas
      .filter(
        v =>
          [
            "normal",
            "pendente_pago",
            "pendente_pago_total",
            "anotacao_paga"
          ].includes(v.modo) &&
          v.status !== "cancelada"
      )
      .reduce(
        (soma, v) => soma + (v.total || 0),
        0
      );
    
    // ================= FINANCEIRO: CAIXA LÍQUIDO =================
    
    const caixaLiquido =
      caixa - totalDespesas + ajusteCaixa;
    
    
    // ================= FINANCEIRO: LUCRO REAL =================
    
    const vendasPagas = vendasFiltradas.filter(v =>
      v.modo === "normal" ||
      v.modo === "pendente_pago" ||
      v.modo === "pendente_pago_total" ||
      v.modo === "anotacao_paga"
    );
    
    const lucro = vendasPagas
      .filter(v => v.status !== "cancelada")
      .reduce((soma, v) => {
    
        console.log("VENDA", v);
    
        (v.itens || []).forEach(item => {
          console.log(
            "ITEM",
            item.precoVenda,
            item.preco,
            item.qtd
          );
        });
    
        if (v.lucroQuitacao !== undefined) {
    
          console.log(
            "ENTROU QUITAÇÃO",
            v.cliente,
            v.lucroQuitacao
          );
    
          return soma + Number(v.lucroQuitacao || 0);
        }
    
        const lucroVenda = (v.itens || []).reduce(
          (acc, item) => {
    
            const precoVenda = Number(
              String(item.precoVenda || 0).replace(",", ".")
            );
    
            const precoCompra = Number(
              String(item.preco || 0).replace(",", ".")
            );
    
            const lucroUnit =
              precoVenda - precoCompra;
    
            return acc + lucroUnit * (item.qtd || 1);
    
          },
          0
        );
    
        return soma + (
          lucroVenda - safeNumber(v.desconto)
        );
    
      }, 0);
    
    console.log("LUCRO FINAL:", lucro);
    // ================= ESTOQUE: INVESTIMENTO =================
    // Quanto dinheiro está parado em estoque
    
    const investimento = produtos.reduce(
      (s, p) => s + (p.preco || 0) * (p.estoque || 0),
      0
    );
    
    
    // ================= ESTOQUE: VALOR DE VENDA =================
    // Valor total do estoque se vendido pelo preço final
    
    const valorEstoqueVenda = produtos.reduce(
      (s, p) => s + (p.precoVenda || 0) * (p.estoque || 0),
      0
    );
    
    
    // ================= ESTOQUE: LUCRO POTENCIAL =================
    // Lucro possível se todo estoque for vendido
    
    const lucroEstoque = valorEstoqueVenda - investimento;
    
    
    // ================= ESTATÍSTICAS EXTRAS =================
    
    const despesasTotais = totalDespesasStats;
    
    const margemLucro =
      faturamento > 0
        ? (lucro / faturamento) * 100
        : 0;
    
    const totalVendas = vendasFiltradas.filter(
      v => v.origem !== "quitacao"
    ).length;
    
    const ticketMedio =
      totalVendas > 0
        ? faturamento / totalVendas
        : 0;
    
    
    
    
    
    // ================= PENDENTES: TOTAL =================
    // Soma total das vendas pendentes
    
    const totalPendentes = pendentes.reduce(
      (s, v) => s + (v.total || 0),
      0
    );
    
    
    // ================= PENDENTES: CLIENTES =================
    // Quantidade de clientes com dívida pendente
    
    const clientesPendentes = new Set(
      pendentes.map(p => p.cliente)
    ).size;
    
    
    // ================= BLOCO: GERAR EXTRATO PDF =================
    // Gera relatório completo em PDF usando jsPDF
    
    const baixarExtrato = () => {
      const doc = new jsPDF();
    
      let y = 10;
    
      // TÍTULO
      doc.setFontSize(16);
      doc.text("Extrato Completo - MAGNUS", 10, y);
    
      y += 10;
    
      // DATA
      doc.setFontSize(10);
      doc.text(`Data: ${new Date().toLocaleString()}`, 10, y);
    
      y += 10;
    
      // ================= RESUMO FINANCEIRO =================
      doc.text(`Faturamento: R$ ${faturamento.toFixed(2)}`, 10, y);
      y += 6;
    
      doc.text(`Lucro: R$ ${lucro.toFixed(2)}`, 10, y);
      y += 6;
    
      doc.text(`Investimento: R$ ${investimento.toFixed(2)}`, 10, y);
      y += 6;
    
      doc.text(`Pendentes: R$ ${totalPendentes.toFixed(2)}`, 10, y);
    
      y += 10;
    
      // ================= VENDAS =================
      doc.text("Vendas:", 10, y);
      y += 6;
    
      vendas.slice(0, 10).forEach(v => {
        doc.text(`R$ ${v.total} - ${v.data}`, 10, y);
        y += 5;
      });
    
      y += 10;
    
      // ================= PENDENTES =================
      doc.text("Pendentes:", 10, y);
      y += 6;
    
      pendentes.slice(0, 10).forEach(v => {
        doc.text(`R$ ${v.total} - ${v.cliente}`, 10, y);
        y += 5;
      });
    
      y += 10;
    
      // ================= PRODUTOS =================
      doc.text("Produtos:", 10, y);
      y += 6;
    
      produtos.slice(0, 10).forEach(p => {
        doc.text(
          `${p.nome} | Cat: ${p.categoria || "Sem categoria"} | Estoque: ${p.estoque}`,
          10,
          y
        );
        y += 5;
    
        // quebra automática de página
        if (y > 280) {
          doc.addPage();
          y = 10;
        }
      });
    
      // ================= SALVAR =================
      doc.save(`extrato-${Date.now()}.pdf`);
    };
    
    
      // ================= UI =================
      return (
        <div style={{ display: "flex", fontFamily: "Arial" }}>
    
          <div className={`sidebar ${menuAberto ? "open" : "closed"}`}>
    
      <div className="logo">
        MAGNUS
      </div>
    
      <button className="menu-btn" onClick={() => setTab("vendas")}>💰 Vendas</button>
      <button className="menu-btn" onClick={() => setTab("produtos")}>📦 Produtos</button>
      <button className="menu-btn" onClick={() => setTab("pendentes")}>👥 Cliente</button>
      <button className="menu-btn" onClick={() => setTab("stats")}>📊 Estatísticas</button>
      <button
      onClick={() => setTab("extrato")}
      style={{
        background:
          tab === "extrato"
            ? "#222"
            : "transparent",
        color: "#fff",
        display: "flex",
        alignItems: "center",
        gap: 8
      }}
    >
      📊 Analytics
    
      <span
        style={{
          fontSize: 10,
          fontWeight: "bold",
          padding: "2px 6px",
          borderRadius: 999,
          background: "#f59e0b",
          color: "#fff",
          letterSpacing: 1
        }}
      >
        BETA
      </span>
    </button>
      
      <button className="menu-btn" onClick={() => setTab("despesas")}>
      💸 Despesas
    </button>
    
    
    
      <div className="bottom">
    
        <small>MAGNUS</small>
      </div>
    
    </div>
    
          <div className="main">
            <button
      className="toggle-btn"
      onClick={() => setMenuAberto(!menuAberto)}
    >
      ☰
    </button>
    
            
    
             <div
        
      
    
      
      style={{
        maxWidth: 550,
        margin: "0 auto 12px auto",
        transform: "translateX(-80px)",
        padding: "3px 8px",
        borderLeft: "6px solid #ff6a00",
        background: "rgba(255,106,0,0.06)",
        borderRadius: 6,
        fontSize: 11,
        color: "#bdbdbd",
        textAlign: "center",
        whiteSpace: "nowrap"
      }}
    >
      ⚠️ Sincronização automática: após inatividade do servidor, os dados podem levar até 20 segundos para atualizar.
    </div>
      
     {tab === "despesas" && (
      <section className="despesas-page">
        <header className="despesas-header">
          <div>
            <span className="despesas-eyebrow">CONTROLE FINANCEIRO</span>
            <h2>💸 Despesas</h2>
            <p>Registre cada saída e acompanhe para onde o dinheiro está indo.</p>
          </div>
          <button
            type="button"
            className="despesas-btn-consumo"
            onClick={() => setOpenConsumo(true)}
          >
            🧃 Consumo interno
          </button>
        </header>
    
        <div className="despesas-resumo">
          <div className="despesas-resumo-icon">↘</div>
          <div>
            <span>Total de despesas registradas</span>
            <strong>R$ {totalDespesas.toFixed(2).replace(".", ",")}</strong>
            <small>{despesas.length} lançamento(s) no histórico</small>
          </div>
        </div>
    
        <div className="despesas-layout">
          <div className="despesas-coluna-principal">
            <section className="despesas-card despesas-cadastro">
              <div className="despesas-card-titulo">
                <div>
                  <span className="despesas-etiqueta">NOVO LANÇAMENTO</span>
                  <h3>Registrar despesa</h3>
                  <p>Escolha uma categoria antes de confirmar o lançamento.</p>
                </div>
                <span className="despesas-icone-card">＋</span>
              </div>
    
              <div className="despesas-form-grid">
                <label className="despesas-campo despesas-campo-categoria">
                  <span>Categoria <b>*</b></span>
                  <select
                    value={categoriaDespesa}
                    onChange={e => setCategoriaDespesa(e.target.value)}
                    required
                  >
                    <option value="">Selecione uma categoria</option>
                    {categoriasDespesas.map(cat => (
                      <option key={cat.id} value={cat.nome}>{cat.nome}</option>
                    ))}
                  </select>
                  {!categoriaDespesa && (
                    <small className="despesas-aviso-campo">Obrigatório para registrar.</small>
                  )}
                </label>
    
                <label className="despesas-campo">
                  <span>Descrição da despesa <b>*</b></span>
                  <input
                    type="text"
                    placeholder="Ex.: compra de mercadorias, energia..."
                    value={nomeDespesa}
                    onChange={e => setNomeDespesa(e.target.value)}
                  />
                </label>
    
                <label className="despesas-campo">
                  <span>Valor pago (R$) <b>*</b></span>
                  <div className="despesas-valor-wrap">
                    <span>R$</span>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      placeholder="0,00"
                      value={valorDespesa}
                      onChange={e => setValorDespesa(e.target.value)}
                    />
                  </div>
                </label>
              </div>
    
              <div className="despesas-form-acoes">
                <button
                  type="button"
                  className="despesas-btn-registrar"
                  disabled={!categoriaDespesa.trim() || !nomeDespesa.trim() || !valorDespesa || Number(valorDespesa) <= 0}
                  onClick={() => setConfirmarDespesa(true)}
                >
                  ✓ Revisar e registrar despesa
                </button>
                <button
                  type="button"
                  className="despesas-btn-secundario"
                  onClick={() => setOpenHistoricoConsumo(true)}
                >
                  📦 Histórico de consumo
                </button>
              </div>
    
              {!categoriasDespesas.length && (
                <div className="despesas-alerta-categoria">
                  <strong>⚠️ Você ainda não cadastrou categorias.</strong>
                  <span>Crie uma categoria abaixo antes de registrar sua primeira despesa.</span>
                </div>
              )}
            </section>
    
            <section className="despesas-card despesas-categorias">
              <div className="despesas-card-titulo">
                <div>
                  <span className="despesas-etiqueta">ORGANIZAÇÃO</span>
                  <h3>Categorias de gastos</h3>
                  <p>Separe as despesas para identificar onde o dinheiro é utilizado.</p>
                </div>
                <span className="despesas-icone-card">▦</span>
              </div>
    
              <div className="despesas-criar-categoria">
                <input
                  type="text"
                  placeholder="Nome da nova categoria"
                  value={novaCategoria}
                  onChange={e => setNovaCategoria(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter") criarCategoriaDespesa();
                  }}
                />
                <button type="button" onClick={criarCategoriaDespesa} disabled={!novaCategoria.trim()}>
                  ＋ Criar categoria
                </button>
              </div>
    
              <div className="despesas-categorias-lista">
                <button
                  type="button"
                  className={`despesas-categoria-chip ${filtroDespesaCategoria === "__TODAS__" ? "ativa" : ""}`}
                  onClick={() => {
                    setFiltroDespesaCategoria("__TODAS__");
                    setCategoriaDespesaSelecionada(null);
                    setDataInicioDespesa("");
                    setDataFimDespesa("");
                    setFiltroAplicadoDespesa(false);
                  }}
                >
                  <span>▦</span> Todas
                </button>
                {categoriasDespesas.map((cat, index) => (
                  <button
                    type="button"
                    key={cat.id}
                    className={`despesas-categoria-chip cor-${index % 6} ${filtroDespesaCategoria === cat.nome ? "ativa" : ""}`}
                    onClick={() => {
                      setFiltroDespesaCategoria(cat.nome);
                      setCategoriaDespesaSelecionada(cat.nome);
                      setDataInicioDespesa("");
                      setDataFimDespesa("");
                      setFiltroAplicadoDespesa(false);
                    }}
                  >
                    <span>●</span> {cat.nome}
                  </button>
                ))}
                {!categoriasDespesas.length && (
                  <p className="despesas-vazio-categorias">Nenhuma categoria criada ainda.</p>
                )}
              </div>
            </section>
          </div>
    
          <aside className="despesas-coluna-lateral">
            <section className="despesas-card despesas-dicas">
              <span className="despesas-etiqueta">DICA DE CONTROLE</span>
              <h3>Saiba para onde vai seu lucro</h3>
              <p>Registre cada gasto na categoria correta. Assim você consegue separar reposição de mercadorias, contas e outras despesas.</p>
              <div className="despesas-legenda">
                <span><i className="despesas-ponto ponto-verde"></i> Entradas: vendas</span>
                <span><i className="despesas-ponto ponto-vermelho"></i> Saídas: despesas</span>
                <span><i className="despesas-ponto ponto-azul"></i> Organização: categorias</span>
              </div>
            </section>
    
          </aside>
        </div>
    
        {filtroDespesaCategoria !== null && (
          <section className="despesas-card despesas-historico-categoria">
            <div className="despesas-lista-topo">
              <div>
                <span className="despesas-etiqueta">HISTÓRICO POR CATEGORIA</span>
                <h3>📁 {filtroDespesaCategoria === "__TODAS__" ? "Todas as categorias" : filtroDespesaCategoria}</h3>
                <p>{filtroDespesaCategoria === "__TODAS__" ? "Consulte todos os lançamentos e filtre por período." : "Consulte somente os lançamentos desta categoria e filtre por período."}</p>
              </div>
              <button
                type="button"
                className="despesas-limpar-filtro"
                onClick={() => {
                  setFiltroDespesaCategoria(null);
                  setCategoriaDespesaSelecionada(null);
                  setDataInicioDespesa("");
                  setDataFimDespesa("");
                  setFiltroAplicadoDespesa(false);
                }}
              >
                Fechar histórico ×
              </button>
            </div>
    
            <div className="despesas-filtros-periodo">
              <label className="despesas-campo">
                <span>Data inicial</span>
                <input
                  type="date"
                  value={dataInicioDespesa}
                  onChange={e => setDataInicioDespesa(e.target.value)}
                />
              </label>
              <label className="despesas-campo">
                <span>Data final</span>
                <input
                  type="date"
                  value={dataFimDespesa}
                  onChange={e => setDataFimDespesa(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="despesas-aplicar-filtro"
                onClick={() => setFiltroAplicadoDespesa(true)}
              >
                🔎 Aplicar período
              </button>
              <button
                type="button"
                className="despesas-limpar-periodo"
                onClick={() => {
                  setDataInicioDespesa("");
                  setDataFimDespesa("");
                  setFiltroAplicadoDespesa(false);
                }}
              >
                Limpar datas
              </button>
            </div>
    
            <div className="despesas-historico-resumo">
              <div>
                <span>Total nesta categoria</span>
                <strong>R$ {despesasFiltradas.reduce((soma, d) => soma + Number(d.valor || 0), 0).toFixed(2).replace(".", ",")}</strong>
              </div>
              <small>{despesasFiltradas.length} lançamento(s) encontrados</small>
            </div>
    
            {despesasFiltradas.length === 0 ? (
              <div className="despesas-estado-vazio">
                <span>🧾</span>
                <strong>Nenhuma despesa encontrada</strong>
                <p>Não há lançamentos desta categoria no período selecionado.</p>
              </div>
            ) : (
              <div className="despesas-itens">
                {despesasFiltradas.map((d, index) => (
                  <article className="despesas-item" key={d.id}>
                    <div className={`despesas-item-icone cor-${index % 6}`}>↘</div>
                    <div className="despesas-item-info">
                      <strong>{d.nome}</strong>
                      <span>{d.categoria || filtroDespesaCategoria}</span>
                      <small>📅 {converterData(d.data)?.toLocaleDateString("pt-BR") || d.data} {d.hora ? `• ${d.hora}` : ""}</small>
                    </div>
                    <strong className="despesas-item-valor">- R$ {Number(d.valor || 0).toFixed(2).replace(".", ",")}</strong>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </section>
    )}
    
    {/* ================= MODAL HISTÓRICO DESPESAS ================= */}
    
    {modalHistoricoDespesa && (
    
    <div
    style={{
    position:"fixed",
    top:0,
    left:0,
    width:"100%",
    height:"100%",
    background:"rgba(0,0,0,0.75)",
    display:"flex",
    justifyContent:"center",
    alignItems:"center",
    zIndex:9999
    }}
    >
    
    <div
    style={{
    width:"90%",
    maxWidth:500,
    maxHeight:"90vh",
    overflowY:"auto",
    background:"#151515",
    borderRadius:20,
    padding:20,
    border:"1px solid #333",
    color:"#fff"
    }}
    >
    
    
    {/* ================= TOPO ================= */}
    
    <div
    style={{
    display:"flex",
    justifyContent:"space-between",
    alignItems:"center",
    marginBottom:20
    }}
    >
    
    <h2>
    📁 Histórico de despesas
    </h2>
    
    
    <button
    onClick={()=>{
    
    setModalHistoricoDespesa(false);
    setCategoriaDespesaSelecionada(null);
    setDataInicioDespesa("");
    setDataFimDespesa("");
    
    }}
    style={{
    background:"#ef4444",
    border:"none",
    color:"#fff",
    padding:"8px 14px",
    borderRadius:10,
    cursor:"pointer",
    fontSize:18
    }}
    >
    ✕
    </button>
    
    
    </div>
    
    
    
    {/* ================= FILTRO ================= */}
    
    
    <label
    style={{
    fontSize:12,
    color:"#aaa"
    }}
    >
    Data inicial
    </label>
    
    
    <input
    type="date"
    value={dataInicioDespesa}
    onChange={e=>setDataInicioDespesa(e.target.value)}
    style={{
    width:"100%",
    padding:10,
    borderRadius:10,
    background:"#0f0f0f",
    color:"#fff",
    border:"1px solid #333"
    }}
    />
    
    
    
    <label
    style={{
    fontSize:12,
    color:"#aaa",
    display:"block",
    marginTop:10
    }}
    >
    Data final
    </label>
    
    
    <input
    type="date"
    value={dataFimDespesa}
    onChange={e=>setDataFimDespesa(e.target.value)}
    style={{
    width:"100%",
    padding:10,
    borderRadius:10,
    background:"#0f0f0f",
    color:"#fff",
    border:"1px solid #333"
    }}
    />
    
    
    
    <button
    onClick={()=>{
    setFiltroAplicadoDespesa(true);
    }}
    style={{
    background:"#ff6a00",
    color:"#fff",
    border:"none",
    padding:"10px 18px",
    borderRadius:10,
    cursor:"pointer",
    fontWeight:"bold",
    marginTop:10,
    width:"100%"
    }}
    >
    🔎 Aplicar filtro
    </button>
    
    
    
    
    <button
    onClick={()=>{
    
    setDataInicioDespesa("");
    setDataFimDespesa("");
    setFiltroAplicadoDespesa(false);
    
    }}
    style={{
    marginTop:10,
    width:"100%",
    padding:10,
    borderRadius:12,
    background:"#222",
    color:"#fff",
    border:"1px solid #444",
    cursor:"pointer"
    }}
    >
    🧹 Limpar período
    </button>
    
    
    
    
    
    {/* ================= RESUMO ================= */}
    
    
    <div
    style={{
    background:"#181818",
    borderRadius:15,
    padding:18,
    border:"1px solid #292929",
    marginTop:20,
    marginBottom:15
    }}
    >
    
    
    <div
    style={{
    color:"#aaa",
    fontSize:13
    }}
    >
    Total gasto no período
    </div>
    
    
    
    <div
    style={{
    fontSize:28,
    fontWeight:"bold",
    color:"#ff6b6b"
    }}
    >
    
    R$ {
    despesasFiltradas
    .reduce(
    (s,d)=>s + Number(d.valor || 0),
    0
    )
    .toFixed(2)
    }
    
    </div>
    
    
    <div
    style={{
    marginTop:5,
    color:"#777"
    }}
    >
    📄 {despesasFiltradas.length} despesas encontradas
    </div>
    
    
    </div>
    
    
    
    
    
    {/* ================= LISTA ================= */}
    
    
    <div
    style={{
    maxHeight:500,
    overflowY:"auto",
    background:"#111",
    border:"1px solid #222",
    borderRadius:16,
    padding:10,
    boxShadow:"0 10px 25px rgba(0,0,0,0.25)"
    }}
    >
    
    
    {
    despesasFiltradas.length === 0 ? (
    
    <div
    style={{
    textAlign:"center",
    padding:30,
    color:"#777"
    }}
    >
    📭 Nenhuma despesa encontrada neste período
    </div>
    
    )
    
    :
    
    (
    
    despesasFiltradas.map(d=>(
    
    
    <div
    key={d.id}
    style={{
    background:"#181818",
    border:"1px solid #262626",
    borderRadius:12,
    padding:14,
    marginBottom:10
    }}
    >
    
    
    <div
    style={{
    display:"flex",
    justifyContent:"space-between",
    alignItems:"center"
    }}
    >
    
    
    <div>
    
    
    <div
    style={{
    color:"#fff",
    fontSize:15,
    fontWeight:600,
    marginBottom:4
    }}
    >
    💸 {d.nome}
    </div>
    
    
    
    <div
    style={{
    fontSize:11,
    color:"#888"
    }}
    >
    📅 {d.data} • 🕒 {d.hora}
    </div>
    
    
    </div>
    
    
    
    
    <div
    style={{
    color:"#ff6b6b",
    fontWeight:"bold",
    fontSize:16
    }}
    >
    - R$ {Number(d.valor).toFixed(2)}
    </div>
    
    
    
    </div>
    
    
    </div>
    
    
    ))
    
    )
    
    }
    
    
    </div>
    
    
    
    </div>
    
    </div>
    
    )}
         {tab === "vendas" && (
      <div
        style={{
          display: "flex",
          gap: 20,
          alignItems: "flex-start"
        }}
      >
        
        {/* 🔥 COLUNA ESQUERDA */}
       <div
      style={{
        flex: 1,
        background: "linear-gradient(135deg, #0a0a0f 0%, #111111 40%, #ff6a00 120%)",
        minHeight: "100vh",
        padding: 20,
        borderRadius: 12,
        color: "#fff",
        position: "relative" // 👈 ADICIONA ISSO
      }}
    >
        
    
          <h2 style={{ marginTop: 20 }}>💰 Vendas</h2>
    
         <div
      onClick={() => setAjusteAberto(true)}
      style={{
        position: "absolute",
        top: 0,
        right: 20,
        background: "#111",
        padding: "2px 5px",
        borderRadius: 10,
        border: "1px solid #333",
        minWidth: 70,
        cursor: "pointer"
      }}
    >
    
      {/* TOPO */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 6
        }}
      >
    
        <div
          style={{
            fontSize: 11,
            color: "#888",
            textTransform: "uppercase",
            letterSpacing: 1
          }}
        >
          Caixa Total
        </div>
    
        {/* OLHO */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            setMostrarCaixa(prev => !prev);
          }}
          style={{
            background: "transparent",
            border: "none",
            color: "#fff",
            cursor: "pointer",
            fontSize: 14
          }}
        >
          {mostrarCaixa ? "👁️" : "🙈"}
        </button>
    
      </div>
    
      {/* VALOR */}
      <div
        style={{
          fontSize: 15,
          fontWeight: "bold",
          color: "#fff"
        }}
      >
        {mostrarCaixa
          ? `🔒 R$ ${caixaLiquido.toFixed(2)}`
          : "🔒 •••••••"}
      </div>
    
    </div>
    
          <input
            placeholder="Cliente (Pendente - Obrigatório)"
            value={cliente}
            onChange={e => setCliente(e.target.value)}
          />
       {cliente && clientesFiltrados.length > 0 && (
      <div
        style={{
          background: "#111",
          padding: 10,
          borderRadius: 8,
          marginTop: 5
        }}
      >
        {clientesFiltrados.map(c => (
          <div
            key={c.id}
            className="item-busca"
            onClick={() => setCliente(c.nome)}
          >
            👤 {c.nome}
          </div>
        ))}
      </div>
    )}
    {cliente && clientesFiltrados.length === 0 && (
      <div style={{
        marginTop: 8,
        color: "#ff6a00",
        fontSize: 12
      }}>
        ⚠️ Cliente não encontrado.  
        Ele será cadastrado automaticamente ao finalizar.
      </div>
    )}
    
      {/* ================= SELECT CUSTOM PREMIUM ================= */}
    
    <div style={{ position: "relative", marginBottom: 10 }}>
    
      {/* BOTÃO */}
      <div
        onClick={() =>
          setMenuModoVenda(prev => !prev)
        }
        style={{
          background: "#111",
          border: "1px solid #333",
          padding: 12,
          borderRadius: 10,
          color: "#fff",
          cursor: "pointer",
          userSelect: "none",
          transition: "0.25s",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center"
        }}
      >
        <span>
          {
            modoVenda === "normal"
              ? "💰 Venda normal"
              : modoVenda === "pendente"
              ? "⏳ Venda pendente"
              : "📝 Anotação do dia"
          }
        </span>
    
        <span>
          {menuModoVenda ? "▲" : "▼"}
        </span>
      </div>
    
      {/* DROPDOWN */}
      {menuModoVenda && (
    
        <div
          style={{
            position: "absolute",
            top: "105%",
            left: 0,
            width: "100%",
            background: "#111",
            border: "1px solid #333",
            borderRadius: 12,
            overflow: "hidden",
            zIndex: 999,
            boxShadow: "0 10px 30px rgba(0,0,0,0.4)",
            animation: "fadeIn 0.2s ease"
          }}
        >
    
          {[
            {
              value: "normal",
              label: "💰 Venda normal"
            },
            {
              value: "pendente",
              label: "⏳ Venda pendente"
            },
            {
              value: "anotacao",
              label: "📝 Anotação do dia"
            }
          ].map(item => (
    
            <div
              key={item.value}
              onClick={() => {
                setModoVenda(item.value);
                setMenuModoVenda(false);
              }}
              style={{
                padding: 12,
                color: "#fff",
                cursor: "pointer",
                transition: "0.25s",
                background: "transparent"
              }}
              onMouseEnter={e => {
                e.currentTarget.style.background =
                  "linear-gradient(135deg, #ff6a00, #ff8c00)";
              }}
              onMouseLeave={e => {
                e.currentTarget.style.background =
                  "transparent";
              }}
            >
              {item.label}
            </div>
    
          ))}
    
        </div>
    
      )}
    
    </div>
    
    {/* PAGAMENTO (só aparece em venda normal) */}
    {modoVenda === "normal" && (
    
      <div style={{ position: "relative", marginBottom: 10 }}>
    
        {/* BOTÃO */}
        <div
          onClick={() =>
            setMenuPagamento(prev => !prev)
          }
          style={{
            background: "#111",
            border: "1px solid #333",
            padding: 12,
            borderRadius: 10,
            color: "#fff",
            cursor: "pointer",
            userSelect: "none",
            transition: "0.25s",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }}
        >
          <span>
            {
              pagamento === "dinheiro"
                ? "💵 Dinheiro"
                : pagamento === "pix"
                ? "⚡ Pix"
                : "💳 Cartão"
            }
          </span>
    
          <span>
            {menuPagamento ? "▲" : "▼"}
          </span>
        </div>
    
        {/* DROPDOWN */}
        {menuPagamento && (
    
          <div
            style={{
              position: "absolute",
              top: "105%",
              left: 0,
              width: "100%",
              background: "#111",
              border: "1px solid #333",
              borderRadius: 12,
              overflow: "hidden",
              zIndex: 999,
              boxShadow: "0 10px 30px rgba(0,0,0,0.4)",
              animation: "fadeIn 0.2s ease"
            }}
          >
    
            {[
              {
                value: "dinheiro",
                label: "💵 Dinheiro"
              },
              {
                value: "pix",
                label: "⚡ Pix"
              },
              {
                value: "cartao",
                label: "💳 Cartão"
              }
            ].map(item => (
    
              <div
                key={item.value}
                onClick={() => {
                  setPagamento(item.value);
                  setMenuPagamento(false);
                }}
                style={{
                  padding: 12,
                  color: "#fff",
                  cursor: "pointer",
                  transition: "0.25s",
                  background: "transparent"
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.background =
                    "linear-gradient(135deg, #ff6a00, #ff8c00)";
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.background =
                    "transparent";
                }}
              >
                {item.label}
              </div>
    
            ))}
    
          </div>
    
        )}
    
      </div>
    
    )}
    
    {/* CAMPO DE ANOTAÇÃO */}
    {modoVenda === "anotacao" && (
      <textarea
        placeholder="Digite sua anotação do dia..."
        value={anotacaoTexto}
        onChange={e =>
          setAnotacaoTexto(e.target.value)
        }
        style={{
          width: "100%",
          height: 60,
          resize: "vertical",
          background: "#111",
          color: "#fff",
          border: "1px solid #333",
          padding: 12,
          borderRadius: 10,
          marginBottom: 10,
          outline: "none"
        }}
      />
    )}
    
    <input
      placeholder="Buscar produto"
      value={busca}
      onChange={e => setBusca(e.target.value)}
    />
    
    {busca && produtosFiltrados.length > 0 && (
      <div
        style={{
          background: "#111",
          padding: 10,
          borderRadius: 8,
          marginTop: 10
        }}
      >
        {produtosFiltrados.map(p => (
          <div
            key={p.id}
            className="item-busca"
            onClick={() => addCarrinho(p)}
          >
            {p.nome} - R$ {p.precoVenda}
          </div>
        ))}
      </div>
    )}
    
    <h3>Carrinho</h3>
    
    {carrinho.map((item, i) => (
      <div key={i}>
        {item.nome} x{item.qtd || 1}
        <button onClick={() => removerItem(item.id)}>
          ➖
        </button>
      </div>
    ))}
    
    <button onClick={limparCarrinho}>
      Limpar
    </button>
    
    <button
      onClick={() => setModalDesconto(true)}
    >
      💸 Desconto
    </button>
    
    {subtotal > 0 && desconto > 0 && (
      <div
        style={{
          color: "#ffb347",
          fontSize: 14,
          marginTop: 8,
          marginBottom: 5
        }}
      >
        💸 Desconto aplicado:
        R$ {desconto.toFixed(2)}
      </div>
    )}
    
    <h3>
      Total: R$ {total.toFixed(2)}
    </h3>
    
    <button
      onClick={() => setConfirmarVenda(true)}
    >
      Finalizar
    </button>
    
    <div style={{
      marginTop: 10,
      background: "#0f0f0f",
      padding: 8,
      borderRadius: 8,
      border: "1px solid #222",
      maxHeight: 220,
      overflowY: "auto"
    }}>
      <h3 style={{ marginBottom: 10 }}>
        📝 Anotações do Dia
      </h3>
    
      {anotacoes.length === 0 && (
        <p style={{ color: "#777" }}>
          Nenhuma anotação ainda
        </p>
      )}
    
      {anotacoes.map(a => (
        <div key={a.id} style={{
      background: "#111",
      padding: 8,
      borderRadius: 6,
      marginBottom: 6,
      border: "1px solid #222",
      fontSize: 12
    }}>
          <p style={{
      marginBottom: 3,
      fontSize: 12
    }}>
            <strong>{a.descricao}</strong>
          </p>
    
          <p style={{
      fontSize: 10,
      color: "#777",
      margin: 0
    }}>
            {a.hora} • R$ {a.valor}
          </p>
    
          <div style={{
      display: "flex",
      gap: 4,
      marginTop: 6
    }}>
            
    <div style={{
      display: "flex",
      gap: 4,
      marginTop: 6
    }}>
      
      <button
        onClick={() => marcarComoPago(a)}
        style={{
          fontSize: 10,
          padding: "4px 6px"
        }}
      >
        ✅ Pago
      </button>
    
      <button
        onClick={() => {
        setAnotacaoSelecionada(a);
        setAbrirClientePendente(true); }}
        style={{
          fontSize: 10,
          padding: "4px 6px"
        }}
      >
        ⏳ Pendente
      </button>
    
     <button
      onClick={() => {
        setAnotacaoExcluir(a);
        setConfirmarExclusao(true);
      }}
      style={{
        fontSize: 10,
        padding: "4px 6px"
      }}
    >
      ❌ Excluir
    </button>
    
    </div>
    
          </div>
        </div>
      ))}
    </div>
    
          <hr />
    
          <h3
      style={{
        marginTop: 20,
        marginBottom: 15,
        color: "#fff"
      }}
    >
      📊 Últimos Registros
    </h3>
    
    <div
      style={{
        background: "#111",
        borderRadius: 12,
        padding: 10,
        border: "1px solid #222",
        maxHeight: 500,
        overflowY: "auto"
      }}
    >
    
     {registrosHoje
      .slice(0, 30)
      .map(item => {
    
        // 💸 DESPESA
        if (item.nome) {
      return (
        <div
          key={item.id}
          style={{
            background: "#2b1212",
            padding: 12,
            borderRadius: 10,
            marginBottom: 8,
            border: "1px solid #662222"
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              marginBottom: 6
            }}
          >
            <strong style={{ color: "#ff6b6b" }}>
              - R$ {Number(item.valor).toFixed(2)}
            </strong>
    
            <span
              style={{
                color: "#888",
                fontSize: 12
              }}
            >
              🕒 {item.hora || "--:--"}
            </span>
          </div>
    
          <div
            style={{
              color: "#ddd",
              fontSize: 12,
              marginBottom: 4
            }}
          >
            💸 {item.nome}
          </div>
    
          <div
            style={{
              color: "#ff6b6b",
              fontSize: 12,
              fontWeight: "bold"
            }}
          >
            DESPESA
          </div>
        </div>
      );
    }
    
        // 📦 PRODUTOS
        const produtos = (item.itens || [])
          .map(i => `${i.nome} x${i.qtd || 1}`)
          .join(", ");
    
        return (
          <div
            key={item.id}
            style={{
              background: "#181818",
              padding: 12,
              borderRadius: 10,
              marginBottom: 8,
              border: "1px solid #2a2a2a"
            }}
          >
    
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                marginBottom: 6
              }}
            >
              <strong style={{ color: "#fff" }}>
                R$ {(item.total || 0).toFixed(2)}
              </strong>
    
              <span
                style={{
                  color: "#888",
                  fontSize: 12
                }}
              >
                🕒 {item.hora}
              </span>
            </div>
    
            <div
              style={{
                color: "#ccc",
                fontSize: 12,
                marginBottom: 4
              }}
            >
              📦 {produtos || item.descricao}
            </div>
    
            {item.modo === "pendente" && (
              <div
                style={{
                  color: "#ffb347",
                  fontSize: 12,
                  fontWeight: "bold"
                }}
              >
                ⏳ PENDENTE • {item.cliente}
              </div>
            )}
    
            {item.modo === "normal" && (
    
              <div
                style={{
                  color: "#00d26a",
                  fontSize: 12,
                  fontWeight: "bold"
                }}
              >
                ✅ PAGO • {item.pagamento || "Dinheiro"}
              </div>
            )}
    
    
            {item.modo === "anotacao_paga" && (
      <div
        style={{
          color: "#00d26a",
          fontSize: 12,
          fontWeight: "bold"
        }}
      >
        📝 ANOTAÇÃO PAGA
      </div>
    )}
    
    
    {item.modo === "pendente_pago" && (
      <div
        style={{
          color: "#00d26a",
          fontSize: 12,
          fontWeight: "bold"
        }}
      >
        ✅ PENDENTE PAGO • {item.cliente}
      </div>
    )}
    
    {(() => {
      const isCancelada = item.status === "cancelada";
    
      return (
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
    
          {/* BOTÃO (só se NÃO cancelada) */}
          {item.tipo === "venda" && !isCancelada && (
            <button
      onClick={() => {
        setVendaCancelar(item);
        setConfirmarCancelamento(true);
      }}
    >
      Cancelar
    </button>
          )}
    
          {/* STATUS CANCELADA */}
          {isCancelada && (
            <div>
              <div style={{
                color: "#ff3b3b",
                fontWeight: "bold",
                fontSize: 12
              }}>
                ❌ CANCELADA
              </div>
    
              <div style={{
                fontSize: 11,
                color: "#ff8a8a",
                lineHeight: "14px"
              }}>
                • Produtos devolvidos ao estoque<br/>
                • Lucro recalculado<br/>
                • Faturamento atualizado<br/>
                • Removido dos mais vendidos
              </div>
            </div>
          )}
    
        </div>
      );
    })()}
    
           
            {item.modo === "anotacao" && (
              <div
                style={{
                  color: "#7aa2ff",
                  fontSize: 12,
                  fontWeight: "bold"
                }}
              >
                📝 ANOTAÇÃO
              </div>
            )}
    
          </div>
        );
      })}
    
    </div>
    
        </div>
    
    
    {/* 🏆 COLUNA DIREITA (RANKING PREMIUM) */}
    <div
      style={{
        width: 320,
        background:
          "linear-gradient(180deg, rgba(25,25,35,0.95), rgba(10,10,15,0.98))",
        backdropFilter: "blur(18px)",
        borderRadius: 24,
        padding: 22,
        color: "#fff",
        height: "fit-content",
        position: "sticky",
        top: 90,
        border: "1px solid rgba(255,255,255,0.08)",
        boxShadow:
          "0 15px 40px rgba(0,0,0,0.45)",
        overflow: "hidden"
      }}
    >
    
      {/* GLOW */}
      <div
        style={{
          position: "absolute",
          width: 180,
          height: 180,
          background: "rgba(255,106,0,0.18)",
          filter: "blur(90px)",
          top: -50,
          right: -50,
          borderRadius: "50%"
        }}
      />
    
      {/* HEADER */}
      <div
        style={{
          position: "relative",
          zIndex: 2,
          marginBottom: 20
        }}
      >
        <p
          style={{
            fontSize: 12,
            color: "#888",
            letterSpacing: 2,
            textTransform: "uppercase",
            marginBottom: 8
          }}
        >
          Ranking
        </p>
    
        <h2
          style={{
            margin: 0,
            fontSize: 24,
            fontWeight: "bold"
          }}
        >
          🏆 Mais Vendidos
        </h2>
      </div>
    
      {/* 🔥 LISTA COM SCROLL */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 14,
          position: "relative",
          zIndex: 2,
    
          maxHeight: 520,          // 👈 ALTURA LIMITADA
          overflowY: "auto",       // 👈 SCROLL ATIVADO
          paddingRight: 6          // 👈 NÃO CORTA NO SCROLL
        }}
      >
    
        {topProdutos.length === 0 ? (
    
          <div
            style={{
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(255,255,255,0.06)",
              borderRadius: 16,
              padding: 20,
              textAlign: "center",
              color: "#777"
            }}
          >
            Nenhuma venda ainda
          </div>
    
        ) : (
    
          topProdutos.map((p, i) => {
    
      const medalhas = ["🥇", "🥈", "🥉"];
    
      return (
    
        <div
          key={p.id}
          style={{
            position: "relative", // 👈 IMPORTANTE
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: 16,
            borderRadius: 18,
    
            background:
              i === 0
                ? "linear-gradient(135deg, rgba(255,106,0,0.22), rgba(255,140,0,0.10))"
                : "rgba(255,255,255,0.04)",
    
            border:
              i === 0
                ? "1px solid rgba(255,140,0,0.35)"
                : "1px solid rgba(255,255,255,0.05)",
    
            transform:
              i === 0
                ? "scale(1.03)"
                : "scale(1)",
    
            boxShadow:
              i === 0
                ? "0 10px 30px rgba(255,106,0,0.15)"
                : "none",
    
            transition: "0.25s"
          }}
        >
    
          {/* ❓ BOTÃO INFO */}
          <div
            onClick={() =>
              setInfoAberta(infoAberta === p.id ? null : p.id)
            }
            style={{
              position: "absolute",
              top: 8,
              right: 8,
              width: 18,
              height: 18,
              borderRadius: "50%",
              background: "rgba(255,255,255,0.08)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 11,
              cursor: "pointer"
            }}
          >
            ?
          </div>
    
          {/* 🧾 MODAL */}
          {infoAberta === p.id && (
            <div
              style={{
                position: "absolute",
                top: 30,
                right: 8,
                width: 170,
                background: "#0f0f14",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 10,
                padding: 10,
                fontSize: 11,
                zIndex: 999,
                boxShadow: "0 10px 25px rgba(0,0,0,0.4)"
              }}
            >
              <div>💰 Custo: R$ {p.custo}</div>
              <div>💵 Venda: R$ {p.preco}</div>
              <div>📦 Vendas: {p.total}</div>
    
              <div style={{
                marginTop: 6,
                fontWeight: "bold",
                color: "#4caf50"
              }}>
                Lucro: R$ {(p.preco - p.custo) * p.total}
              </div>
            </div>
          )}
    
          {/* ESQUERDA */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14
            }}
          >
    
            {/* POSIÇÃO */}
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 14,
    
                background:
                  i === 0
                    ? "linear-gradient(135deg,#ff6a00,#ff9f43)"
                    : "#1f1f28",
    
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
    
                fontSize: 18,
                fontWeight: "bold",
    
                boxShadow:
                  i === 0
                    ? "0 6px 18px rgba(255,106,0,0.35)"
                    : "none"
              }}
            >
              {medalhas[i] || `#${i + 1}`}
            </div>
    
            {/* INFO */}
            <div>
              <div
                style={{
                  fontWeight: 600,
                  fontSize: 15
                }}
              >
                {p.nome}
              </div>
    
              <div
                style={{
                  fontSize: 11,
                  color: "#888",
                  marginTop: 2
                }}
              >
                Produto vendido
              </div>
            </div>
    
          </div>
    
          {/* TOTAL */}
          <div
            style={{
              fontSize: 22,
              fontWeight: "bold",
              color:
                i === 0
                  ? "#ff9f43"
                  : "#fff"
            }}
          >
            {p.total}
    </div>
    
              </div>
    
            );
          })
    
        )}
    
      </div>
    
    </div>
    
    
    </div>
    )}
            
           
            {/* ===== ATALHO DISCRETO DO AGENTE FINANCEIRO ===== */}
            {tab === "vendas" && (
              <button
                type="button"
                onClick={() => setAgenteAberto(true)}
                aria-label="Abrir Agente Financeiro"
                style={{
                  position: "fixed",
                  left: "50%",
                  bottom: "18px",
                  transform: "translateX(-50%)",
                  zIndex: 1100,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  padding: "9px 16px",
                  borderRadius: 24,
                  border: "1px solid rgba(255,106,0,0.32)",
                  background: "rgba(20,20,22,0.94)",
                  color: "#e8e8e8",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  boxShadow: "0 5px 20px rgba(0,0,0,0.28)",
                  backdropFilter: "blur(8px)"
                }}
              >
                <span aria-hidden="true" style={{ color: "#ff7a1a", fontSize: 15 }}>✦</span>
                Agente Financeiro
              </button>
            )}
  
            {/* ===== MODAL DE CONVERSA DO AGENTE FINANCEIRO ===== */}
            {agenteAberto && tab === "vendas" && (
              <div
                role="presentation"
                onClick={() => setAgenteAberto(false)}
                style={{
                  position: "fixed",
                  inset: 0,
                  zIndex: 2100,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 14,
                  background: "rgba(0,0,0,0.72)",
                  backdropFilter: "blur(5px)"
                }}
              >
                <section
                  role="dialog"
                  aria-modal="true"
                  aria-label="Agente Financeiro"
                  onClick={e => e.stopPropagation()}
                  style={{
                    width: "100%",
                    maxWidth: 480,
                    height: "min(640px, 86vh)",
                    display: "flex",
                    flexDirection: "column",
                    overflow: "hidden",
                    borderRadius: 18,
                    border: "1px solid rgba(255,106,0,0.25)",
                    background: "#111114",
                    color: "#fff",
                    boxShadow: "0 22px 75px rgba(0,0,0,0.65)"
                  }}
                >
                  {/* Cabeçalho */}
                  <div
                    style={{
                      flexShrink: 0,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                      padding: "15px 17px",
                      borderBottom: "1px solid #292929",
                      background: "linear-gradient(135deg,#1c1c20,#121212)"
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
                      <div
                        style={{
                          width: 38,
                          height: 38,
                          flexShrink: 0,
                          display: "grid",
                          placeItems: "center",
                          borderRadius: 12,
                          color: "#ff7a1a",
                          background: "rgba(255,106,0,0.12)",
                          border: "1px solid rgba(255,106,0,0.28)",
                          fontSize: 21
                        }}
                      >
                        ✦
                      </div>
                      <div>
                        <strong style={{ display: "block", fontSize: 14 }}>
                          Agente Financeiro
                        </strong>
                        <span style={{ display: "block", marginTop: 3, color: "#929292", fontSize: 11 }}>
                          Seu assistente de gestão
                        </span>
                      </div>
                    </div>
  
                    <button
                      type="button"
                      onClick={() => setAgenteAberto(false)}
                      aria-label="Fechar agente financeiro"
                      style={{
                        width: 34,
                        height: 34,
                        border: 0,
                        borderRadius: 9,
                        background: "transparent",
                        color: "#aaa",
                        fontSize: 25,
                        lineHeight: 1,
                        cursor: "pointer"
                      }}
                    >
                      ×
                    </button>
                  </div>
  
                  {/* Histórico da conversa */}
                  <div
                    style={{
                      flex: 1,
                      minHeight: 0,
                      overflowY: "auto",
                      display: "flex",
                      flexDirection: "column",
                      gap: 11,
                      padding: 16
                    }}
                  >
                    {historicoAgente.length === 0 && (
                      <div
                        style={{
                          margin: "auto",
                          maxWidth: 285,
                          textAlign: "center",
                          padding: "20px 8px"
                        }}
                      >
                        <div style={{ marginBottom: 12, color: "#ff7a1a", fontSize: 32 }}>
                          ✦
                        </div>
                        <strong style={{ fontSize: 16 }}>
                          Olá! Como posso ajudar?
                        </strong>
                        <p style={{ color: "#929292", fontSize: 12, lineHeight: 1.65 }}>
                          Pergunte sobre suas vendas, faturamento, lucro e organização financeira.
                        </p>
                      </div>
                    )}
  
                    {historicoAgente.map((item, index) => (
                      <div
                        key={`${index}-${item.role}`}
                        style={{
                          alignSelf: item.role === "user" ? "flex-end" : "flex-start",
                          maxWidth: "88%",
                          padding: "11px 13px",
                          borderRadius: 13,
                          border: item.role === "user"
                            ? "1px solid rgba(255,106,0,0.25)"
                            : "1px solid #303035",
                          background: item.role === "user"
                            ? "rgba(255,106,0,0.15)"
                            : "#202024",
                          color: "#eee",
                          fontSize: 13,
                          lineHeight: 1.6,
                          whiteSpace: "pre-wrap",
                          overflowWrap: "anywhere"
                        }}
                      >
                        {item.content}
                      </div>
                    ))}
  
                    {carregandoAgente && (
                      <div
                        style={{
                          alignSelf: "flex-start",
                          padding: "10px 13px",
                          border: "1px solid #303035",
                          borderRadius: 12,
                          background: "#202024",
                          color: "#ff9b50",
                          fontSize: 12
                        }}
                      >
                        Analisando suas informações...
                      </div>
                    )}
                  </div>
  
                  {/* Campo de envio */}
                  <form
                    onSubmit={e => {
                      e.preventDefault();
                      enviarMensagemAgente();
                    }}
                    style={{
                      flexShrink: 0,
                      padding: 13,
                      borderTop: "1px solid #292929",
                      background: "#151518"
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                      <input
                        type="text"
                        value={mensagemAgente}
                        onChange={e => setMensagemAgente(e.target.value)}
                        placeholder="Pergunte ao agente..."
                        aria-label="Mensagem para o agente financeiro"
                        disabled={carregandoAgente}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          padding: "13px 14px",
                          borderRadius: 11,
                          border: "1px solid #35353a",
                          background: "#202024",
                          color: "#fff",
                          outline: "none",
                          fontSize: 13
                        }}
                      />
                      <button
                        type="submit"
                        disabled={!mensagemAgente.trim() || carregandoAgente}
                        aria-label="Enviar mensagem"
                        style={{
                          width: 45,
                          height: 43,
                          flexShrink: 0,
                          border: 0,
                          borderRadius: 11,
                          background: mensagemAgente.trim() && !carregandoAgente
                            ? "#ff6a00"
                            : "#383838",
                          color: "#fff",
                          fontSize: 18,
                          cursor: mensagemAgente.trim() && !carregandoAgente
                            ? "pointer"
                            : "not-allowed"
                        }}
                      >
                        ➤
                      </button>
                    </div>
                    <small
                      style={{
                        display: "block",
                        marginTop: 9,
                        color: "#666",
                        textAlign: "center",
                        fontSize: 10
                      }}
                    >
                      Assistente financeiro
                    </small>
                  </form>
                </section>
              </div>
            )}
  
            {tab === "produtos" && (
      <div style={{ padding: 20 }}>
        <h2 style={{ marginBottom: 20 }}>📦 Produtos</h2>
    
        {/* SUB MENU */}
        <div style={{ marginBottom: 20 }}>
          <button onClick={() => setSubTab("cadastro")}>➕ Cadastrar</button>
          <button onClick={() => setSubTab("lista")}>📦 Produtos adicionados</button>
        </div>
    
        {/* ================= CADASTRO ================= */}
        {subTab === "cadastro" && (
          <div>
            <div>
              <input
                placeholder="Nome"
                value={nome}
                onChange={e => setNome(e.target.value)}
              />
            </div>
    <select
      value={categoria}
      onChange={e => setCategoria(e.target.value)}
      style={{
        padding: 10,
        borderRadius: 8,
        marginBottom: 10,
        background: "#1a1a2e",
        color: "#fff",
        border: "1px solid #a855f7",
        width: "100%"
      }}
    >
      <option
        value=""
        style={{
          background: "#1a1a2e",
          color: "#fff"
        }}
      >
        Selecione uma categoria
      </option>
    
      {categoriasProdutos.map(cat => (
      <option
        key={cat.id}
        value={cat.nome}
      >
        {cat.nome}
      </option>
    ))}
    </select>
    <div>
    
              <span>R$ </span>
              <input
                placeholder="Preço de compra"
                value={preco}
                onChange={e => setPreco(e.target.value)}
              />
            </div>
    
            <div>
              <span>R$ </span>
              <input
                placeholder="Preço de venda"
                value={precoVenda}
                onChange={e => setPrecoVenda(e.target.value)}
              />
            </div>
    
    <div>
      <input
        placeholder="Estoque"
        value={estoque}
        onChange={e => setEstoque(e.target.value)}
      />
    </div>
    
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8
      }}
    >
      <input
        type="checkbox"
        checked={estoqueIlimitadoTemp}
        onChange={e =>
          setEstoqueIlimitadoTemp(
            e.target.checked
          )
        }
      />
    
      <span>
        ♾️ Estoque ilimitado
      </span>
    </div>
    
    <div>
      <input
        type="file"
        onChange={e => {
          const file = e.target.files[0];
          if (file) {
            const reader = new FileReader();
            reader.onloadend = () => {
              setImagem(reader.result);
            };
            reader.readAsDataURL(file);
          }
        }}
      />
    </div>
    
            <button onClick={adicionarProduto}>
              ➕ Adicionar produto
            </button>
          </div>
        )}
    
    
     {editando && (
      <div
        style={{
          padding: 20,
          background: "#111",
          marginBottom: 20,
          borderRadius: 12,
          display: "flex",
          flexDirection: "column",
          gap: 15
        }}
      >
    
        <h3 style={{ color: "#fff" }}>
          ✏️ Editar Produto
        </h3>
    
        {/* 🏷️ NOME */}
        <div>
          <p style={{
            color: "#aaa",
            marginBottom: 5,
            fontSize: 13
          }}>
            Nome do produto
          </p>
    
          <input
            placeholder="Digite o nome..."
            value={editando.nome}
            onChange={e =>
              setEditando({
                ...editando,
                nome: e.target.value
              })
            }
          />
        </div>
    
        {/* 💰 PREÇO COMPRA */}
        <div>
          <p style={{
            color: "#aaa",
            marginBottom: 5,
            fontSize: 13
          }}>
            Preço de compra
          </p>
    
          <input
            placeholder="R$ 0,00"
            value={editando.preco}
            onChange={e =>
              setEditando({
                ...editando,
                preco: e.target.value
              })
            }
          />
        </div>
    
        {/* 💸 PREÇO VENDA */}
        <div>
          <p style={{
            color: "#aaa",
            marginBottom: 5,
            fontSize: 13
          }}>
            Preço de venda
          </p>
    
          <input
            placeholder="R$ 0,00"
            value={editando.precoVenda}
            onChange={e =>
              setEditando({
                ...editando,
                precoVenda: e.target.value
              })
            }
          />
        </div>
    
        
    {/* 📦 ESTOQUE */}
    <div>
      <p
        style={{
          color: "#aaa",
          marginBottom: 5,
          fontSize: 13
        }}
      >
        Controle de estoque
      </p>
    
      <select
        value={editando.tipoEstoque || "normal"}
        onChange={e =>
          setEditando({
            ...editando,
            tipoEstoque: e.target.value
          })
        }
        style={{
          width: "100%",
          marginBottom: 10
        }}
      >
        <option value="normal">
          Estoque normal
        </option>
    
        
        <option value="ilimitado">
          ♾️ Estoque ilimitado
        </option>
      </select>
    
      {editando.tipoEstoque !== "ilimitado" && (
        <input
          placeholder="Quantidade"
          value={editando.estoqueTemp || ""}
          onChange={e =>
            setEditando({
              ...editando,
              estoqueTemp: e.target.value
            })
          }
        />
      )}
    </div>
    
    {/* 🔥 BOTÕES */}
    <div
      style={{
        display: "flex",
        gap: 10,
        marginTop: 10
      }}
    >
      <button
        onClick={() => {
          setProdutos(prev =>
            prev.map(p => {
              if (p.id !== editando.id) return p;
    
             let novoEstoque =
      Number(editando.estoqueTemp || 0);
    
             return {
      ...editando,
    
      estoque:
      editando.tipoEstoque === "ilimitado"
        ? 0
        : Number(editando.estoqueTemp || 0),
    
      estoqueIlimitado:
        editando.tipoEstoque === "ilimitado"
    };
            })
          );
    
          setEditando(null);
        }}
      >
        💾 Salvar
      </button>
    
      <button
        onClick={() => setEditando(null)}
      >
        Cancelar
      </button>
    </div>
    
    </div>
    )}
    {/* ================= LISTA ================= */}
    {subTab === "lista" && (
    
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
    
        {/* 🔥 CRIAR CATEGORIA */}
        <div
          style={{
            background: "#111",
            padding: 15,
            borderRadius: 12,
            border: "1px solid #333"
          }}
        >
          <h3 style={{ marginBottom: 10 }}>
            ➕ Criar categoria
          </h3>
    
          <div
            style={{
              display: "flex",
              gap: 10
            }}
          >
            <input
              placeholder="Nome da categoria"
              value={novaCategoria}
              onChange={e => setNovaCategoria(e.target.value)}
              style={{ flex: 1 }}
            />
    
            <button onClick={criarCategoriaProduto}>
      Criar
    </button>
          </div>
        </div>
    
        <div style={{ display: "flex", gap: 20 }}>
    
         {/* 🔥 CATEGORIAS PROFISSIONAIS */}
    
    <div
      style={{
        width: "100%",
        display: "grid",
       gridTemplateColumns:
      "repeat(auto-fill,minmax(180px,1fr))",
        gap: 12
      }}
    >
    {categoriasProdutos.map(catObj => {
        const produtosCategoria =
    (produtos || []).filter(
      p =>
        (p.categoria || "")
          .trim()
          .toLowerCase() ===
        (catObj.nome || "")
          .trim()
          .toLowerCase()
    );
    
        const investido =
          produtosCategoria.reduce(
            (s, p) =>
              s +
              Number(p.preco || 0) *
              Number(p.estoque || 0),
            0
          );
    
        const venda =
          produtosCategoria.reduce(
            (s, p) =>
              s +
              Number(p.precoVenda || 0) *
              Number(p.estoque || 0),
            0
          );
    
        const lucro = venda - investido;
    
        return (
    
          <div
            key={catObj.id}
     onClick={() => {
    
      setCategoriaSelecionada(
        catObj.nome
      );
    
      setProdutoSelecionado(null);
    
      setBuscaProduto("");
    
      setModalCategoria(true);
    
    }}
            style={{
              background:
                "linear-gradient(180deg,#1a1a2e,#111)",
              border:
                categoriaSelecionada === catObj.nome
                  ? "2px solid #a855f7"
                  : "1px solid #2a2a40",
              borderRadius: 16,
              padding: 14,
              cursor: "pointer",
              color: "#fff",
              transition: ".2s",
              minHeight: 95,
              boxShadow:
                "0 5px 15px rgba(0,0,0,.25)"
            }}
          >
    
            {/* TOPO */}
    
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 12
              }}
            >
              <h3
                style={{
                  margin: 0,
                  color: "#a855f7",
                  fontSize: 15
                }}
              >
                📦 {catObj.nome}
              </h3>
    
              <button
                onClick={(e) => {
    
                  e.stopPropagation();
    
                  const confirmar =
                    window.confirm(
                      `Excluir categoria "${catObj.nome}" ?`
                    );
    
                  if (!confirmar) return;
    
             setCategoriasProdutos(prev =>
      prev.filter(c => c.id !== catObj?.id)
    );
    
                  setProdutos(prev =>
                    prev.map(p =>
                      p.categoria === catObj.nome
                        ? {
                            ...p,
                            categoria: "Sem categoria"
                          }
                        : p
                    )
                  );
    
                }}
                style={{
                  background: "#ef4444",
                  border: "none",
                  color: "#fff",
                  borderRadius: 6,
                  padding: "3px 7px",
                  fontSize: 11,
                  cursor: "pointer"
                }}
              >
                🗑
              </button>
            </div>
    
            {/* DADOS */}
    
            <div
              style={{
                display: "grid",
                gap: 6,
                fontSize: 13
              }}
            >
              <div>
                📦 Produtos:
                <strong>
                  {" "}
                  {produtosCategoria.length}
                </strong>
              </div>
    
              <div>
                💰 Investido:
                <strong>
                  {" "}
                  R$ {investido.toFixed(0)}
                </strong>
              </div>
    
              <div>
                🏷️ Venda:
                <strong>
                  {" "}
                  R$ {venda.toFixed(0)}
                </strong>
              </div>
    
              <div
                style={{
                  color: "#22c55e",
                  fontWeight: "bold"
                }}
              >
                📈 Lucro:
                {" "}
                R$ {lucro.toFixed(0)}
              </div>
            </div>
    
          </div>
    
        );
    
      })}
    </div>
    
    {produtoModal && (
    
      <div
        onClick={() =>
          setProdutoModal(null)
        }
        style={{
          position: "fixed",
          inset: 0,
          background:
            "rgba(0,0,0,.90)",
          zIndex: 10000,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          padding: 20
        }}
      >
    
        <div
          onClick={e =>
            e.stopPropagation()
          }
          style={{
            width: 500,
            maxWidth: "100%",
            background:
              "linear-gradient(180deg,#1a1a2e,#111)",
            border:
              "1px solid #333",
            borderRadius: 24,
            overflow: "hidden",
            color: "#fff"
          }}
        >
    
          {produtoModal.imagem && (
    
            <img
              src={produtoModal.imagem}
              style={{
                width: "100%",
                height: 260,
                objectFit: "cover"
              }}
            />
    
          )}
    
          <div
            style={{
              padding: 20
            }}
          >
    
            <div
              style={{
                display: "flex",
                justifyContent:
                  "space-between",
                alignItems: "center"
              }}
            >
    
              <h2
                style={{
                  color: "#a855f7",
                  margin: 0
                }}
              >
                {produtoModal.nome}
              </h2>
    
              <button
                onClick={() =>
                  setProdutoModal(null)
                }
                style={{
                  background:
                    "#ef4444",
                  border: "none",
                  color: "#fff",
                  padding:
                    "8px 12px",
                  borderRadius: 8,
                  cursor: "pointer"
                }}
              >
                ✕
              </button>
    
            </div>
    
            <div
              style={{
                marginTop: 20,
                display: "grid",
                gap: 10
              }}
            >
    
            <div>
      📦 Estoque:
      <strong>
        {produtoModal.estoqueIlimitado
          ? " ♾️ Ilimitado"
          : ` ${produtoModal.estoque}`}
      </strong>
    </div>
    
              <div>
                💰 Compra:
                <strong>
                  {" "}
                  R$
                  {Number(
                    produtoModal.preco
                  ).toFixed(2)}
                </strong>
              </div>
    
              <div>
                🏷️ Venda:
                <strong>
                  {" "}
                  R$
                  {Number(
                    produtoModal.precoVenda
                  ).toFixed(2)}
                </strong>
              </div>
    
              <div
                style={{
                  color: "#22c55e",
                  fontWeight: "bold"
                }}
              >
                📊 Lucro Unitário:
                {" "}
                R$
                {(
                  Number(
                    produtoModal.precoVenda
                  ) -
                  Number(
                    produtoModal.preco
                  )
                ).toFixed(2)}
              </div>
    
              <div
                style={{
                  color: "#67e8f9",
                  fontWeight: "bold"
                }}
              >
                📈 Lucro Total:
                {" "}
                R$
                {(
                  (
                    Number(
                      produtoModal.precoVenda
                    ) -
                    Number(
                      produtoModal.preco
                    )
                  ) *
                  Number(
                    produtoModal.estoque
                  )
                ).toFixed(2)}
              </div>
    
            </div>
    
            <div
              style={{
                display: "grid",
                gap: 10,
                marginTop: 25
              }}
            >
    
              <button
                onClick={() => {
                  setEditando(
                    produtoModal
                  );
                  setProdutoModal(
                    null
                  );
                }}
              >
                ✏️ Editar Produto
              </button>
    
             
              <button
                style={{
                  background:
                    "#ef4444"
                }}
              >
                🗑 Excluir Produto
              </button>
    
            </div>
    
          </div>
    
        </div>
    
      </div>
    
    )}
    
          {/* 🔥 DETALHE PRODUTO */}
          <div style={{ flex: 1 }}>
    
            {produtoSelecionado ? (
    
              <div>
    
                <h3>
                  {produtoSelecionado.nome}
                </h3>
    
                {produtoSelecionado.imagem && (
                  <img
                    src={produtoSelecionado.imagem}
                    style={{
                      width: 200,
                      borderRadius: 10
                    }}
                  />
                )}
    
                <p>
                  💰 Compra:
                  R$ {produtoSelecionado.preco}
                </p>
    
                <p>
                  💸 Venda:
                  R$ {produtoSelecionado.precoVenda}
                </p>
    
                <p>
                  📦 Estoque:
                  {produtoSelecionado.estoque}
                </p>
    
                <p>
                  📊 Lucro unit:
                  R$ {(
                    produtoSelecionado.precoVenda -
                    produtoSelecionado.preco
                  ).toFixed(2)}
                </p>
    
                <p>
                  📈 Lucro total:
                  R$ {(
                    (
                      produtoSelecionado.precoVenda -
                      produtoSelecionado.preco
                    ) *
                    produtoSelecionado.estoque
                  ).toFixed(2)}
                </p>
    
              </div>
    
            ) : (
    
              <p>Selecione um produto</p>
    
            )}
    
          </div>
    
        </div>
    
        {/* 🔥 ESTATÍSTICAS */}
       <div className="stats-grid">
    
      <div className="stat-card">
        <span className="stat-label">
          💰 Total Investido
        </span>
    
        <strong className="stat-value">
          R$ {totalInvestido.toFixed(2)}
        </strong>
      </div>
    
      <div className="stat-card">
        <span className="stat-label">
          🏷️ Valor de Venda
        </span>
    
        <strong className="stat-value">
          R$ {valorVenda.toFixed(2)}
        </strong>
      </div>
    
     <div className="stat-card">
        <span className="stat-label">
          📈 Lucro Estimado
        </span>
    
        <strong className="stat-value lucro">
          R$ {lucroEstimado.toFixed(2)}
        </strong>
      </div>
    
           <div className="stat-card">
      <span className="stat-label">
        📊 Margem Média de Lucro
      </span>
    
      <strong className="stat-value margem">
        {margemMediaEstoque.toFixed(1)}%
      </strong>
    </div>
    
      
    
        </div>
    
      </div>
    
    )}
    {modalCategoria && (
    
      <div
        onClick={() =>
          setModalCategoria(false)
        }
        style={{
          position: "fixed",
          inset: 0,
          background:
            "rgba(0,0,0,.85)",
          zIndex: 9999,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          padding: 20
        }}
      >
    
        <div
          onClick={e =>
            e.stopPropagation()
          }
          style={{
            width: "95%",
            maxWidth: 1400,
            height: "90vh",
            overflowY: "auto",
    
            background:
              "linear-gradient(180deg,#1a1a2e,#111)",
    
            border:
              "1px solid #333",
    
            borderRadius: 24,
    
            padding: 25,
    
            color: "#fff"
          }}
        >
    
          {/* CABEÇALHO */}
    
          <div
            style={{
              display: "flex",
              justifyContent:
                "space-between",
              alignItems: "center",
              marginBottom: 25
            }}
          >
    
            <h2
              style={{
                margin: 0,
                color: "#a855f7"
              }}
            >
              📦 {categoriaSelecionada}
            </h2>
    
            <button
              onClick={() =>
                setModalCategoria(false)
              }
              style={{
                background:
                  "#ef4444",
                border: "none",
                color: "#fff",
                padding:
                  "8px 14px",
                borderRadius: 10,
                cursor: "pointer"
              }}
            >
              ✕
            </button>
    
          </div>
    
          {/* ESTATÍSTICAS */}
    
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit,minmax(220px,1fr))",
              gap: 15,
              marginBottom: 25
            }}
          >
    
            <div
              style={{
                background:"#181825",
                padding:15,
                borderRadius:15
              }}
            >
              💰 Investido
              <h3>
                R$
                {produtos
                  .filter(
                    p =>
                      p.categoria ===
                      categoriaSelecionada
                  )
                  .reduce(
                    (s,p)=>
                      s +
                      Number(p.preco||0) *
                      Number(p.estoque||0),
                    0
                  )
                  .toFixed(2)}
              </h3>
            </div>
    
            <div
              style={{
                background:"#181825",
                padding:15,
                borderRadius:15
              }}
            >
              🏷️ Venda
              <h3>
                R$
                {produtos
                  .filter(
                    p =>
                      p.categoria ===
                      categoriaSelecionada
                  )
                  .reduce(
                    (s,p)=>
                      s +
                      Number(
                        p.precoVenda||0
                      ) *
                      Number(
                        p.estoque||0
                      ),
                    0
                  )
                  .toFixed(2)}
              </h3>
            </div>
    
            <div
              style={{
                background:"#181825",
                padding:15,
                borderRadius:15
              }}
            >
              📦 Produtos
              <h3>
                {
                  produtos.filter(
                    p =>
                      p.categoria ===
                      categoriaSelecionada
                  ).length
                }
              </h3>
            </div>
    
    <div
      style={{
        background:"#181825",
        padding:15,
        borderRadius:15
      }}
    >
      📈 Lucro Total
    
      <h3>
        R$
        {
          produtos
            .filter(
              p =>
                p.categoria ===
                categoriaSelecionada
            )
            .reduce(
              (s,p) =>
                s +
                (
                  (
                    Number(p.precoVenda || 0) -
                    Number(p.preco || 0)
                  ) *
                  Number(p.estoque || 0)
                ),
              0
            )
            .toFixed(2)
        }
      </h3>
    </div>
    
          </div>
    
    
    
             {/* PRODUTOS */}
    
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        marginBottom: 20,
        background: "#181825",
        border: "1px solid #333",
        borderRadius: 12,
        padding: "10px 15px"
      }}
    >
    
      <span style={{ fontSize: 18 }}>
        🔍
      </span>
    
      <input
        placeholder="Pesquisar produto..."
        value={buscaProduto}
        onChange={e =>
          setBuscaProduto(e.target.value)
        }
        style={{
          flex: 1,
          background: "transparent",
          border: "none",
          outline: "none",
          color: "#fff",
          fontSize: 15
        }}
      />
    
      <span
        style={{
          color: "#888",
          fontSize: 13
        }}
      >
        {
          produtos
            .filter(
              p =>
                p.categoria ===
                categoriaSelecionada
            )
            .filter(
              p =>
                p.nome
                  .toLowerCase()
                  .includes(
                    buscaProduto.toLowerCase()
                  )
            ).length
        } produtos
      </span>
    
    </div>
    
          <div
            style={{
              display:"grid",
              gridTemplateColumns:
                "repeat(auto-fill,minmax(230px,1fr))",
              gap:15
            }}
          >
    
         {produtos
      .filter(
        p =>
          p.categoria ===
          categoriaSelecionada
      )
    
      .filter(
        p =>
          p.nome
            .toLowerCase()
            .includes(
              buscaProduto.toLowerCase()
            )
      )
    
      .sort((a, b) =>
        a.nome.localeCompare(
          b.nome,
          "pt-BR"
        )
      )
    
      .map(p => (
    
               <div
      key={p.id}
      onClick={() => setProdutoModal(p)}
      style={{
        background:"#181825",
        border:"1px solid #333",
        borderRadius:18,
        padding:15,
        cursor:"pointer",
        transition:".2s"
      }}
    >
    
                  {p.imagem && (
                    <img
                      src={p.imagem}
                      style={{
                        width:"100%",
                        height:140,
                        objectFit:"cover",
                        borderRadius:12,
                        marginBottom:10
                      }}
                    />
                  )}
    
                  <h4>
                    {p.nome}
                  </h4>
    
                 <div>
      📦 Estoque:
      {p.estoqueIlimitado
        ? " ♾️ Ilimitado"
        : ` ${p.estoque}`}
    </div>
    
                  <div>
                    💰 Compra:
                    R$ {p.preco}
                  </div>
    
                  <div>
                    🏷️ Venda:
                    R$ {p.precoVenda}
                  </div>
    
                  <div
      style={{
        color: "#22c55e",
        marginTop: 6
      }}
    >
      📊 Lucro Unitário:
      R$ {(
        Number(p.precoVenda || 0) -
        Number(p.preco || 0)
      ).toFixed(2)}
    </div>
    
    <div
      style={{
        color: "#67e8f9",
        fontWeight: "bold",
        marginTop: 4
      }}
    >
      📈 Lucro Total:
      R$ {(
        (
          Number(p.precoVenda || 0) -
          Number(p.preco || 0)
        ) *
        Number(p.estoque || 0)
      ).toFixed(2)}
    </div>
    
                </div>
    
              ))}
    
          </div>
    
        </div>
    
      </div>
    
    )}
    
    </div>
    )}
    
      
    {tab === "extrato" && (
      <div style={{ padding: 20 }}>
    <div
      style={{
        width: "100%",
        padding: 40,
        boxSizing: "border-box",
        borderRadius: 24,
        background: "linear-gradient(180deg,#18181b,#0f0f12)",
        border: "1px solid rgba(255,255,255,0.08)",
        boxShadow: "0 20px 60px rgba(0,0,0,0.45)",
        textAlign: "center",
        color: "#fff"
      }}
    >
    
          <div
            style={{
              fontSize: 70,
              marginBottom: 20
            }}
          >
            📊
          </div>
    
          <h2
            style={{
              margin: 0,
              marginBottom: 15,
              fontSize: 34,
              fontWeight: "bold"
            }}
          >
            Analytics
          </h2>
    
          <p
            style={{
              color: "#888",
              fontSize: 13,
              letterSpacing: 2,
              textTransform: "uppercase",
              marginBottom: 30
            }}
          >
            Módulo Avançado de Inteligência de Dados
          </p>
    
          <div
            style={{
              maxWidth: 650,
              margin: "0 auto",
              lineHeight: 1.8,
              color: "#ccc",
              fontSize: 16
            }}
          >
            Este sistema encontra-se atualmente em
            <strong style={{ color: "#ff9f43" }}>
              {" "}versão beta
            </strong>.
            <br /><br />
    
            O módulo de Analytics ainda está em desenvolvimento e será
            disponibilizado em futuras atualizações.
    
            <br /><br />
    
            Em breve estarão disponíveis recursos avançados como:
    
            <br /><br />
    
            📈 Gráficos inteligentes de vendas<br />
            💰 Análise completa de faturamento e lucro<br />
            📦 Controle avançado de estoque<br />
            👥 Relatórios de clientes e pendências<br />
            🏆 Ranking de produtos e desempenho<br />
            🚀 Indicadores estratégicos em tempo real
    
          </div>
    
          <div
            style={{
              marginTop: 35
            }}
          >
            <span
              style={{
                background:
                  "linear-gradient(135deg,#ff6a00,#ff9f43)",
                padding: "12px 24px",
                borderRadius: 999,
                fontWeight: "bold",
                color: "#fff",
                boxShadow:
                  "0 10px 25px rgba(255,106,0,0.25)"
              }}
            >
              🚀 Em Desenvolvimento
            </span>
          </div>
    
        </div>
    
      </div>
    )}
    
    {tab === "pendentes" && (
      <div style={{ padding: 20 }}>
        <h2 style={{ marginBottom: 20 }}>👥 Clientes</h2>
    
        {/* ADICIONAR CLIENTE */}
        <div style={{ marginBottom: 20 }}>
          <input
            placeholder="Nome do cliente"
            value={novoCliente}
            onChange={e => setNovoCliente(e.target.value)}
          />
          <button onClick={adicionarCliente}>➕ Adicionar</button>
        </div>
    
       {/* LISTA DE CLIENTES */}
    <div
      style={{
        maxHeight: "600px",
        overflowY: "auto",
        paddingRight: 8,
        borderRadius: 12,
        border: "1px solid #333",
        background: "#111",
        padding: 10
      }}
    >
      {clientes.map(c => {
        const vendasCliente = pendentes.filter(
          p => p.cliente === c.nome
        );
    
        const totalCliente = vendasCliente.reduce(
          (soma, v) => soma + v.total,
          0
        );
    
        const primeiraVenda = vendasCliente.length
          ? vendasCliente.reduce((maisAntiga, atual) => {
              return new Date(atual.data) < new Date(maisAntiga.data)
                ? atual
                : maisAntiga;
            })
          : null;
    
        return (
          <div
            key={c.id}
            style={{
              border: "1px solid #333",
              padding: 10,
              marginBottom: 10,
              borderRadius: 8,
              background: "#181818"
            }}
          >
            <h3
              onClick={() =>
                setClienteSelecionado(
                  clienteSelecionado === c.nome
                    ? null
                    : c.nome
                )
              }
              style={{
                cursor: "pointer",
                marginBottom: 8
              }}
            >
              👤 {c.nome}
            </h3>
    
            <p>
              💰 Saldo em aberto: R$ {totalCliente.toFixed(2)}
            </p>
            <p style={{ color: "#9ca3af", fontSize: 12, marginTop: 4 }}>
              🧾 {vendasCliente.length} {vendasCliente.length === 1 ? "venda pendente" : "vendas pendentes"}
            </p>
   
    
            <p
              style={{
                color: "#facc15",
                fontSize: 12,
                marginTop: 4
              }}
            >
              📅 Primeira pendência:
              {primeiraVenda
                ? ` ${primeiraVenda.data}`
                : " Nenhuma"}
            </p>
    
            <div
              style={{
                display: "flex",
                gap: 8,
                marginTop: 8,
                marginBottom: 8
              }}
            >
              <button
                onClick={() => {
                  setClienteQuitar(c);
                  setValorQuitacao("");
                  setModalQuitar(true);
                }}
              >
                ✅ Quitar
              </button>
    
              <button
      onClick={() => {
        setClienteQuitarTotal(c);
        setModalQuitarTotal(true);
      }}
    >
      💰 Quitar Total
    </button>
    
           
    
    <button
      onClick={() => {
        setClienteHistorico(c);
        setModalHistorico(true);
      }}
    >
      📋 Histórico
    </button>
    
              <button
                onClick={() => {
                  setClienteExcluir(c);
                  setConfirmarExcluirCliente(true);
                }}
              >
                ❌ Excluir cliente
              </button>
    
             <button
      onClick={() => {
        setClienteReajuste(c);
        setNovoValorCliente(totalCliente);
        setModalReajuste(true);
      }}
    >
      🔧 Reajustar Valor
    </button>
            </div>
    
    
    
            {clienteSelecionado === c.nome && (
              <div
                style={{
                  marginTop: 10,
                  padding: 10,
                  background: "#0f0f0f",
                  borderRadius: 8,
                  border: "1px solid #222"
                }}
              >
                {vendasCliente.length === 0 ? (
                  <p
                    style={{
                      color: "#777",
                      margin: 0
                    }}
                  >
                    Nenhum pendente
                  </p>
                ) : (
                  vendasCliente.map(v => (
                    <div
                      key={v.id}
                      style={{
                        padding: "6px 0",
                        borderBottom: "1px solid #222"
                      }}
                    >
                      🧾 R$ {v.total.toFixed(2)} - {v.hora}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
        {/* TOTAL GERAL */}
        <h3>
          💵 Total geral: R${" "}
          {pendentes
            .reduce((soma, v) => soma + v.total, 0)
            .toFixed(2)}
        </h3>
      </div>
    )}
    
    {tab === "stats" && (
      <div style={{ padding: 20 }}>
        <h2 style={{ marginBottom: 20 }}>📊 Estatísticas</h2>
    
    {/* ================= FILTRO POR DATA ================= */}
    
    <div
      style={{
        background: "#111",
        border: "1px solid #333",
        borderRadius: 12,
        padding: 15,
        marginBottom: 20
      }}
    >
    
      <h3
        style={{
          marginTop: 0,
          marginBottom: 15,
          color: "#fff"
        }}
      >
        📅 Filtro personalizado
      </h3>
    
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
          alignItems: "end"
        }}
      >
    
        <div>
          <label
            style={{
              display: "block",
              color: "#aaa",
              marginBottom: 5,
              fontSize: 13
            }}
          >
            Data inicial
          </label>
    
          <input
            type="date"
            value={dataInicioStats}
            onChange={e => setDataInicioStats(e.target.value)}
            style={{
              padding: 8,
              borderRadius: 8,
              border: "1px solid #333",
              background: "#1b1b1b",
              color: "#fff"
            }}
          />
        </div>
    
        <div>
          <label
            style={{
              display: "block",
              color: "#aaa",
              marginBottom: 5,
              fontSize: 13
            }}
          >
            Data final
          </label>
    
          <input
            type="date"
            value={dataFimStats}
            onChange={e => setDataFimStats(e.target.value)}
            style={{
              padding: 8,
              borderRadius: 8,
              border: "1px solid #333",
              background: "#1b1b1b",
              color: "#fff"
            }}
          />
        </div>
    
        <button
          onClick={() => setFiltroStats(true)}
          style={{
            padding: "10px 18px",
            background: "#ff6a00",
            color: "#fff",
            border: "none",
            borderRadius: 8,
            cursor: "pointer",
            fontWeight: "bold"
          }}
        >
          🔎 Aplicar
        </button>
    
        <button
          onClick={() => {
            setDataInicioStats("");
            setDataFimStats("");
            setFiltroStats(false);
          }}
          style={{
            padding: "10px 18px",
            background: "#222",
            color: "#fff",
            border: "1px solid #444",
            borderRadius: 8,
            cursor: "pointer"
          }}
        >
          🧹 Limpar
        </button>
    
      </div>
    
    </div>
    
    
        {/* FILTRO */}
        <div style={{ marginBottom: 20, display: "flex", gap: 10 }}>
          {["hoje","7d","14d","1m","3m","1y"].map(p => (
            <button
              key={p}
              onClick={() => setPeriodo(p)}
              style={{
                padding: "8px 12px",
                background: periodo === p ? "#a855f7" : "#222",
                color: "#fff",
                border: "none",
                borderRadius: 6,
                cursor: "pointer"
              }}
            >
              {p}
            </button>
          ))}
        </div>
    
        {/* CARDS */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: 20
        }}>
    
          <div style={cardStyle}>
      <div
        style={{
          width: 50,
          height: 50,
          borderRadius: 14,
          background:
            "linear-gradient(135deg,#ff6a00,#ff9f43)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 24,
          marginBottom: 15
        }}
      >
        💰
      </div>
    
      <p
        style={{
          color: "#888",
          marginBottom: 8,
          fontSize: 13
        }}
      >
        FATURAMENTO
      </p>
    
      <h2
        style={{
          margin: 0,
          color: "#fff",
          fontSize: 28
        }}
      >
        R$ {faturamento.toFixed(2)}
      </h2>
    </div>
    
         
    
        <div style={cardStyle}>
      <div
        style={{
          width: 50,
          height: 50,
          borderRadius: 14,
          background:
            "linear-gradient(135deg,#22c55e,#16a34a)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 24,
          marginBottom: 15
        }}
      >
        📈
      </div>
    
      <p
        style={{
          color: "#888",
          marginBottom: 8,
          fontSize: 13
        }}
      >
        LUCRO
      </p>
    
      <h2
        style={{
          margin: 0,
          color: "#22c55e",
          fontSize: 28
        }}
      >
        R$ {lucro.toFixed(2)}
      </h2>
    </div>
    
       
    
         <div style={cardStyle}>
      <div
        style={{
          width: 50,
          height: 50,
          borderRadius: 14,
          background:
            "linear-gradient(135deg,#ef4444,#dc2626)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 24,
          marginBottom: 15
        }}
      >
        💵
      </div>
    
      <p
        style={{
          color: "#888",
          marginBottom: 8,
          fontSize: 13
        }}
      >
        DESPESAS
      </p>
    
      <h2
        style={{
          margin: 0,
          color: "#f87171",
          fontSize: 28
        }}
      >
        R$ {Number(despesasTotais || 0).toFixed(2)}
      </h2>
    </div>
    
    <div style={cardStyle}>
      <p>📈 Margem Média</p>
      <h2>
        {margemLucro.toFixed(1)}%
      </h2>
    </div>
    
    <div style={cardStyle}>
      <p>🧾 Total de Vendas</p>
    
      <h2>
        {totalVendas}
      </h2>
    </div>
    
    </div>
    
    {/* ================= ESTOQUE ================= */}
    
    <h3
      style={{
        marginTop: 35,
        marginBottom: 20,
        color: "#fff",
        fontSize: 22
      }}
    >
      📦 Estatísticas gerais do estoque
    </h3>
    
    <div
      style={{
        display: "grid",
        gridTemplateColumns:
          "repeat(auto-fit, minmax(240px, 1fr))",
        gap: 20,
        alignItems: "stretch"
      }}
    >
    
      {/* 📦 ESTOQUE TOTAL */}
      <div
        style={{
          ...cardStyle,
          height: "100%"
        }}
      >
    
        <div
          style={{
            width: 50,
            height: 50,
            borderRadius: 14,
            background:
              "linear-gradient(135deg,#a855f7,#9333ea)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 24,
            marginBottom: 15
          }}
        >
          📦
        </div>
    
        <p
          style={{
            color: "#888",
            marginBottom: 8,
            fontSize: 13
          }}
        >
          ESTOQUE TOTAL
        </p>
    
        <h2
          style={{
            margin: 0,
            color: "#c084fc",
            fontSize: 28
          }}
        >
          R$ {investimento.toFixed(2)}
        </h2>
    
      </div>
    
      {/* 📈 LUCRO POTENCIAL */}
      <div
        style={{
          ...cardStyle,
          height: "100%"
        }}
      >
    
        <div
          style={{
            width: 50,
            height: 50,
            borderRadius: 14,
            background:
              "linear-gradient(135deg,#06b6d4,#3b82f6)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 24,
            marginBottom: 15
          }}
        >
          📈
        </div>
    
        <p
          style={{
            color: "#888",
            marginBottom: 8,
            fontSize: 13
          }}
        >
          LUCRO POTENCIAL DO ESTOQUE
        </p>
    
        <h2
          style={{
            margin: 0,
            color: "#67e8f9",
            fontSize: 28
          }}
        >
          R$ {lucroEstoque.toFixed(2)}
        </h2>
    
      </div>
    
    </div>
    
    <hr style={{ margin: "30px 0" }} />
    
    {/* ================= PENDÊNCIAS ================= */}
    
    <div
      style={{
        display: "grid",
        gridTemplateColumns:
          "repeat(auto-fit, minmax(240px, 1fr))",
        gap: 20
      }}
    >
    
      <div style={cardStyle}>
        <p>📌 Total pendente</p>
    
        <h2>
          R$ {totalPendentes.toFixed(2)}
        </h2>
      </div>
    
      <div style={cardStyle}>
        <p>👥 Clientes devendo</p>
    
        <h2>
          {clientesPendentes}
        </h2>
      </div>
    
    </div>
    
    {/* FECHAMENTO DA ABA ESTATÍSTICAS */}
    </div>
    )}
    
    {/* ================= MODAL AJUSTE ================= */}
    {/* ================= MODAL AJUSTE ================= */}
    
    {ajusteAberto && (
      <div
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          background: "rgba(0,0,0,0.7)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 999
        }}
      >
        <div
          style={{
            background: "#111",
            padding: 20,
            borderRadius: 12,
            width: 300,
            color: "#fff",
            border: "1px solid #333"
          }}
        >
          <h3>🔒 Ajuste de Caixa</h3>
    
          <p style={{ fontSize: 12, opacity: 0.8 }}>
            Esse ajuste irá modificar o valor total do seu caixa. Tem certeza?
          </p>
    
          <input
            placeholder="Novo valor do caixa"
            value={valorAjuste}
            onChange={e => setValorAjuste(e.target.value)}
            style={{
              width: "100%",
              padding: 10,
              marginTop: 10,
              borderRadius: 8,
              border: "1px solid #333",
              background: "#000",
              color: "#fff"
            }}
          />
    
          <div style={{ display: "flex", gap: 10, marginTop: 15 }}>
            
            <button
              onClick={() => {
                const confirmar = window.confirm(
                  "Tem certeza que deseja alterar o valor do caixa?"
                );
    
                if (!confirmar) return;
    const novoValor = Number(valorAjuste) || 0;
    
    const diferenca =
      novoValor - (caixa - totalDespesas);
    
    setAjusteCaixa(diferenca);
    
    setValorAjuste("");
    setAjusteAberto(false);
              }}
              style={{
                flex: 1,
                background: "#22c55e",
                border: "none",
                padding: 10,
                borderRadius: 8,
                cursor: "pointer",
                color: "#fff"
              }}
            >
              Confirmar
            </button>
    
            <button
              onClick={() => setAjusteAberto(false)}
              style={{
                flex: 1,
                background: "#ef4444",
                border: "none",
                padding: 10,
                borderRadius: 8,
                cursor: "pointer",
                color: "#fff"
              }}
            >
              Cancelar
            </button>
    
          </div>
        </div>
      </div>
    )}
    
    {abrirClientePendente && (
      <div
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          background: "rgba(0,0,0,0.7)",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 999
        }}
      >
        <div
          style={{
            background: "#111",
            padding: 20,
            borderRadius: 12,
            width: 300,
            border: "1px solid #333"
          }}
        >
          <h3>Selecionar cliente</h3>
    
          <input
      type="text"
      placeholder="Nome do cliente"
      value={clientePendente}
      onChange={e => setClientePendente(e.target.value)}
      style={{
        width: "100%",
        padding: 10,
        marginTop: 10,
        background: "#000",
        color: "#fff",
        border: "1px solid #333",
        borderRadius: 8
      }}
    />
    
    {/* 🔥 SUGESTÕES */}
    {clientePendente && (
      <div
        style={{
          background: "#111",
          border: "1px solid #333",
          borderRadius: 8,
          marginTop: 5,
          maxHeight: 120,
          overflowY: "auto"
        }}
      >
        {clientes
          .filter(c =>
            c.nome
              .toLowerCase()
              .includes(clientePendente.toLowerCase())
          )
          .map(c => (
            <div
              key={c.id}
              onClick={() => setClientePendente(c.nome)}
              style={{
                padding: 8,
                cursor: "pointer",
                borderBottom: "1px solid #222"
              }}
            >
              {c.nome}
            </div>
          ))}
      </div>
    )}
    
    {/* 🔥 AVISO */}
    {clientePendente.trim() !== "" &&
     !clientes.some(
       c =>
         c.nome.trim().toLowerCase() ===
         clientePendente.trim().toLowerCase()
     ) && (
      <p
        style={{
          fontSize: 12,
          color: "#facc15",
          marginTop: 8
        }}
      >
        ⚠️ Esse cliente não existe no sistema.
        Ele será adicionado automaticamente.
      </p>
    )}
    
          <div style={{
            display: "flex",
            gap: 10,
            marginTop: 15
          }}>
            
            <button
      onClick={() => {
    
        const existe = clientes.some(
          c =>
            c.nome.toLowerCase() ===
            clientePendente.toLowerCase()
        );
    
        if (!existe) {
          setClientes(prev => [
            ...prev,
            {
              id: Date.now(),
              nome: clientePendente
            }
          ]);
        }
    
        marcarComoPendente({
          ...anotacaoSelecionada,
          cliente: clientePendente
        });
    
        setAbrirClientePendente(false);
        setClientePendente("");
        setAnotacaoSelecionada(null);
    
      }}
      style={{
        flex: 1
      }}
    >
      Confirmar
    </button>
    
            <button
              onClick={() => {
                setAbrirClientePendente(false);
                setClientePendente("");
                setAnotacaoSelecionada(null);
              }}
              style={{
                flex: 1
              }}
            >
              Cancelar
            </button>
    
          </div>
        </div>
      </div>
    )}
    
    {confirmarExclusao && (
      <div
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          background: "rgba(0,0,0,0.75)",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 9999
        }}
      >
        <div
          style={{
            width: 340,
            background: "#111",
            border: "1px solid #333",
            borderRadius: 14,
            padding: 20,
            color: "#fff",
            boxShadow: "0 0 25px rgba(0,0,0,0.5)"
          }}
        >
          <h3 style={{
            marginBottom: 15,
            color: "#ef4444"
          }}>
            ⚠️ Confirmar exclusão
          </h3>
    
          <p style={{
            fontSize: 14,
            lineHeight: 1.5,
            color: "#ccc"
          }}>
            O produto foi retirado do estoque.
            <br /><br />
            Confira por favor antes de excluir esta anotação.
          </p>
    
          <div style={{
            display: "flex",
            gap: 10,
            marginTop: 20
          }}>
            
            <button
              onClick={() => {
    
                excluirAnotacao(anotacaoExcluir.id);
    
                setConfirmarExclusao(false);
                setAnotacaoExcluir(null);
    
              }}
              style={{
                flex: 1,
                background: "#ef4444",
                border: "none",
                padding: 10,
                borderRadius: 8,
                color: "#fff",
                cursor: "pointer",
                fontWeight: "bold"
              }}
            >
              Excluir
            </button>
    
            <button
              onClick={() => {
                setConfirmarExclusao(false);
                setAnotacaoExcluir(null);
              }}
              style={{
                flex: 1,
                background: "#222",
                border: "1px solid #444",
                padding: 10,
                borderRadius: 8,
                color: "#fff",
                cursor: "pointer"
              }}
            >
              Cancelar
            </button>
    
          </div>
        </div>
      </div>
    )}
    {modalQuitar && clienteQuitar && (
    
      <div
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          background: "rgba(0,0,0,0.7)",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 9999
        }}
      >
    
        <div
          style={{
            background: "#111",
            padding: 20,
            borderRadius: 12,
            width: 320,
            color: "#fff",
            border: "1px solid #333"
          }}
        >
    
          <h3>
            💰 Quitar Cliente
          </h3>
    
          <p>
            👤 {clienteQuitar.nome}
          </p>
    
          <p>
            Dívida total: R$ {
              pendentes
                .filter(p =>
                  p.cliente === clienteQuitar.nome
                )
                .reduce((s, v) => s + v.total, 0)
                .toFixed(2)
            }
          </p>
    
          <input
            placeholder="Valor pago"
            value={valorQuitacao}
            onChange={e =>
              setValorQuitacao(e.target.value)
            }
            style={{
              width: "100%",
              padding: 10,
              marginTop: 10,
              background: "#000",
              color: "#fff",
              border: "1px solid #333",
              borderRadius: 8
            }}
          />
    
          <div
            style={{
              display: "flex",
              gap: 10,
              marginTop: 20
            }}
          >
    
            <button
              onClick={() => {
    
      const valorPago =
      resumoQuitacao?.valorPago ||
      Number(valorQuitacao.replace(",", "."));
      console.log("clienteQuitar", clienteQuitar);
    console.log("valorPago", valorPago);
    
      const vendasCliente = pendentes.filter(
        p => p.cliente === clienteQuitar.nome
      );
    
      const totalDivida = vendasCliente.reduce(
        (soma, v) => soma + (v.total || 0),
        0
      );
    
     const lucroEstimado = simularPagamentoCliente(
        vendasCliente,
        valorPago
      ).lucroReconhecido;
    
      setResumoQuitacao({
        totalDivida,
        valorPago,
        lucroEstimado
      });
    
      setConfirmarQuitacao(true);
    }}
            >
              Confirmar
            </button>
    
            <button
              onClick={() => {
                setModalQuitar(false);
                setClienteQuitar(null);
                setValorQuitacao("");
              }}
              style={{
                flex: 1,
                background: "#ef4444",
                border: "none",
                padding: 10,
                borderRadius: 8,
                color: "#fff",
                cursor: "pointer"
              }}
            >
              Cancelar
            </button>
    
          </div>
    
        </div>
    
      </div>
    
    )}
    
    {/* 🔥 MODAL CONFIRMAR EXCLUSÃO CLIENTE */}
    {confirmarExcluirCliente && (
    
      <div
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          background: "rgba(0,0,0,0.75)",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 9999,
          backdropFilter: "blur(4px)"
        }}
      >
    
        <div
          style={{
            width: 380,
            background:
              "linear-gradient(180deg,#161616,#0f0f0f)",
            border: "1px solid #2a2a2a",
            borderRadius: 18,
            padding: 24,
            color: "#fff",
            boxShadow:
              "0 20px 60px rgba(0,0,0,0.6)"
          }}
        >
    
          {/* HEADER */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              marginBottom: 18
            }}
          >
    
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 14,
                background:
                  "linear-gradient(135deg,#ef4444,#dc2626)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 24,
                boxShadow:
                  "0 10px 25px rgba(239,68,68,0.35)"
              }}
            >
              ⚠️
            </div>
    
            <div>
              <h3 style={{
                margin: 0,
                fontSize: 20
              }}>
                Excluir cliente
              </h3>
    
              <p style={{
                margin: 0,
                fontSize: 12,
                color: "#888"
              }}>
                Essa ação é irreversível
              </p>
            </div>
    
          </div>
    
          {/* TEXTO */}
          <div
            style={{
              background: "#111",
              border: "1px solid #222",
              borderRadius: 12,
              padding: 14,
              marginBottom: 20,
              lineHeight: 1.6
            }}
          >
    
            <p style={{
              marginTop: 0,
              fontSize: 14,
              color: "#ddd"
            }}>
              Tem certeza que deseja excluir o cliente:
            </p>
    
            <strong style={{
              fontSize: 18,
              color: "#fff"
            }}>
              👤 {clienteExcluir?.nome}
            </strong>
    
            <div style={{
              marginTop: 14,
              display: "flex",
              flexDirection: "column",
              gap: 8,
              fontSize: 13
            }}>
    
              <div style={{ color: "#f87171" }}>
                ❌ Todos os pendentes serão apagados
              </div>
    
              <div style={{ color: "#facc15" }}>
                💰 O valor NÃO irá para o caixa
              </div>
    
              <div style={{ color: "#fb7185" }}>
                📦 Os produtos NÃO voltarão ao estoque
              </div>
    
            </div>
    
          </div>
    
          {/* BOTÕES */}
          <div
            style={{
              display: "flex",
              gap: 12
            }}
          >
    
            <button
              onClick={() => {
    
                setPendentes(prev =>
                  prev.filter(
                    p =>
                      p.cliente !==
                      clienteExcluir.nome
                  )
                );
    
                setClientes(prev =>
                  prev.filter(
                    x =>
                      x.id !==
                      clienteExcluir.id
                  )
                );
    
                if (
                  clienteSelecionado ===
                  clienteExcluir.nome
                ) {
                  setClienteSelecionado(null);
                }
    
                setConfirmarExcluirCliente(false);
                setClienteExcluir(null);
    
              }}
              style={{
                flex: 1,
                background:
                  "linear-gradient(135deg,#ef4444,#dc2626)",
                border: "none",
                padding: 14,
                borderRadius: 12,
                color: "#fff",
                cursor: "pointer",
                fontWeight: "bold",
                fontSize: 14,
                boxShadow:
                  "0 10px 25px rgba(239,68,68,0.25)"
              }}
            >
              🗑 Excluir cliente
            </button>
    
            <button
              onClick={() => {
                setConfirmarExcluirCliente(false);
                setClienteExcluir(null);
              }}
              style={{
                flex: 1,
                background: "#1b1b1b",
                border: "1px solid #333",
                padding: 14,
                borderRadius: 12,
                color: "#fff",
                cursor: "pointer",
                fontWeight: "bold",
                fontSize: 14
              }}
            >
              Cancelar
            </button>
    
          </div>
    
        </div>
    
      </div>
    
    )}
    
    {confirmarVenda && (
    
      <div
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,0.75)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 9999,
          backdropFilter: "blur(5px)"
        }}
      >
    
        <div
          style={{
            width: 420,
            background: "#111",
            borderRadius: 20,
            padding: 25,
            border: "1px solid #333",
            boxShadow:
              "0 20px 60px rgba(0,0,0,0.6)",
            color: "#fff"
          }}
        >
    
          <h2
            style={{
              marginTop: 0,
              marginBottom: 15
            }}
          >
            ⚠️ Confirmar operação
          </h2>
    
          <p
            style={{
              color: "#bbb",
              lineHeight: 1.6
            }}
          >
            Esta operação irá baixar os produtos do estoque.
          </p>
    
          <div
            style={{
              marginTop: 15,
              padding: 12,
              background: "#181818",
              borderRadius: 10
            }}
          >
            <strong>
              Total:
            </strong>{" "}
            R$ {total.toFixed(2)}
          </div>
    
          <div
            style={{
              marginTop: 10,
              padding: 12,
              background: "#181818",
              borderRadius: 10
            }}
          >
            <strong>
              Tipo:
            </strong>{" "}
            {modoVenda === "normal"
              ? "💰 Venda Normal"
              : modoVenda === "pendente"
              ? "⏳ Venda Pendente"
              : "📝 Anotação"}
          </div>
    
          <div
            style={{
              display: "flex",
              gap: 10,
              marginTop: 25
            }}
          >
    
            <button
              onClick={() =>
                setConfirmarVenda(false)
              }
              style={{
                flex: 1
              }}
            >
              Cancelar
            </button>
    
            <button
              onClick={() => {
                setConfirmarVenda(false);
                finalizar();
              }}
              style={{
                flex: 1,
                background:
                  "linear-gradient(135deg,#ff6a00,#ff9f43)"
              }}
            >
              Confirmar
            </button>
    
          </div>
    
        </div>
    
      </div>
    
    )}
    
    {confirmarDespesa && (
    
      <div
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,0.75)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 9999,
          backdropFilter: "blur(5px)"
        }}
      >
    
        <div
          style={{
            width: 420,
            background: "#111",
            borderRadius: 20,
            padding: 25,
            border: "1px solid #333",
            boxShadow:
              "0 20px 60px rgba(0,0,0,0.6)",
            color: "#fff"
          }}
        >
    
          <h2
            style={{
              marginTop: 0,
              marginBottom: 15,
              color: "#ef4444"
            }}
          >
            ⚠️ Confirmar despesa
          </h2>
    
          <p
            style={{
              color: "#bbb",
              lineHeight: 1.6
            }}
          >
            Esta despesa será registrada no sistema e
            descontada dos resultados financeiros.
          </p>
    
          <div
            style={{
              marginTop: 15,
              padding: 12,
              background: "#181818",
              borderRadius: 10
            }}
          >
            <strong>Descrição:</strong>
            <br />
            {nomeDespesa || "-"}
          </div>
    
          <div
            style={{
              marginTop: 10,
              padding: 12,
              background: "#181818",
              borderRadius: 10
            }}
          >
            <strong>Valor:</strong>
            <br />
            R$ {Number(valorDespesa || 0).toFixed(2)}
          </div>
    
          <div
            style={{
              marginTop: 10,
              padding: 12,
              background: "#2b1212",
              borderRadius: 10,
              border: "1px solid #662222",
              color: "#ffb4b4"
            }}
          >
            💸 Esta despesa irá impactar o caixa e os
            relatórios financeiros do sistema.
          </div>
    
          <div
            style={{
              display: "flex",
              gap: 10,
              marginTop: 25
            }}
          >
    
            <button
              onClick={() =>
                setConfirmarDespesa(false)
              }
              style={{
                flex: 1
              }}
            >
              Cancelar
            </button>
    
            <button
              onClick={() => {
    
                adicionarDespesa();
    
                setConfirmarDespesa(false);
    
              }}
              style={{
                flex: 1,
                background:
                  "linear-gradient(135deg,#ef4444,#dc2626)",
                color: "#fff"
              }}
            >
              Confirmar despesa
            </button>
    
          </div>
    
        </div>
    
      </div>
    
    )}
    {modalHistorico && clienteHistorico && (
    
      <div
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          background: "rgba(0,0,0,0.75)",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 9999,
          backdropFilter: "blur(4px)"
        }}
      >
    
        <div
          style={{
            width: 650,
            maxHeight: "80vh",
            background: "#111",
            borderRadius: 16,
            padding: 20,
            color: "#fff",
            border: "1px solid #333",
            display: "flex",
            flexDirection: "column",
            boxShadow: "0 20px 50px rgba(0,0,0,0.5)"
          }}
        >
    
          <h2
            style={{
              marginTop: 0,
              marginBottom: 15,
              color: "#fff"
            }}
          >
            📋 Histórico de {clienteHistorico.nome}
          </h2>
   
          <div style={{ background: "#172033", border: "1px solid #334155", borderRadius: 10, padding: "10px 12px", marginBottom: 14, color: "#bfdbfe", fontSize: 13, fontWeight: 700 }}>
            📊 Total acumulado: {new Set(vendas.filter(v =>
              v.cliente === clienteHistorico.nome && v.origem !== "quitacao" &&
              v.modo !== "anotacao" && v.tipo !== "anotacao" && v.status !== "cancelada"
            ).map(v => String(v.id))).size} vendas
          </div>
    
          <div
            style={{
              overflowY: "auto",
              maxHeight: "55vh",
              paddingRight: 10
            }}
          >
    
      {historicoClientes
      .filter(v => v.cliente === clienteHistorico.nome)
      .sort((a, b) => safeNumber(b.timestamp) - safeNumber(a.timestamp))
              .map(venda => (
    
                <div
                  key={venda.id}
                  style={{
                    background: "linear-gradient(135deg, #ffffff 0%, #f4f7fb 100%)",
                    color: "#172033",
                    border: "1px solid #dbe3ef",
                    borderLeft: `5px solid ${
                      venda.origem === "quitacao"
                        ? venda.modo === "pendente_pago_total" ? "#16a34a" : "#0ea5e9"
                        : venda.modo === "pendente" ? "#f59e0b" : "#64748b"
                    }`,
                    borderRadius: 14,
                    padding: 15,
                    marginBottom: 13,
                    boxShadow: "0 6px 18px rgba(15,23,42,0.12)"
                  }}
                >
    
                  <div
                    style={{
                      marginBottom: 10,
                      color: "#9a6700",
                      fontSize: 13,
                      fontWeight: "bold"
                    }}
                  >
                    📅 {venda.data} • 🕒 {venda.hora}
                  </div>
   
    {venda.modo === "pendente" && venda.origem !== "quitacao" && (() => {
      const infoVenda = obterInfoVendaCliente(venda);
      return (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <strong style={{ color: "#172033", fontSize: 15 }}>Venda {infoVenda.numero}</strong>
          <span style={{ background: infoVenda.cor, color: "#fff", padding: "5px 9px", borderRadius: 20, fontSize: 10, fontWeight: 800 }}>
            {infoVenda.status}
          </span>
        </div>
      );
    })()}
    
    {venda.origem === "quitacao" && (
      <div
        style={{
          color: "#facc15",
          fontWeight: "bold",
          marginBottom: 8
        }}
      >
        👤 Cliente: {venda.cliente}
    
        <br />
    
        {venda.modo === "pendente_pago_total"
          ? "✅ Pagamento Total"
          : "💰 Pagamento Parcial"}
      </div>
    )}
    
                  {venda.itens?.map((item, index) => (
    
                    <div
                      key={index}
                      style={{
                        padding: "8px 0",
                        borderBottom:
                          "1px solid #2a2a2a"
                      }}
                    >
    
                      <div>
                        📦 {item.nome}
                      </div>
    
                      <div
                        style={{
                          color: "#64748b",
                          fontSize: 13
                        }}
                      >
                        Quantidade: {item.qtd || 1}
                      </div>
    
                      <div
                        style={{
                          color: "#15803d",
                          fontSize: 13,
                          fontWeight: "bold"
                        }}
                      >
                        R$ {(
                          (item.precoVenda ||
                            item.preco ||
                            0) *
                          (item.qtd || 1)
                        ).toFixed(2)}
                      </div>
    
                    </div>
    
                  ))}
    
                  <div
      style={{
        marginTop: 10,
        fontWeight: "bold",
        color: "#0f766e",
        fontSize: 15
      }}
    >
    
      {venda.origem === "quitacao" && (
        <div
          style={{
            color: "#facc15",
            marginBottom: 6
          }}
        >
          {venda.modo === "pendente_pago_total"
            ? "✅ Pagamento Total"
            : "💰 Pagamento Parcial"}
        </div>
      )}
    
      {venda.modo === "pendente_pago_total"
        ? "Pagamento total: R$ "
        : venda.origem === "quitacao"
        ? "Pagamento parcial: R$ "
        : "Total da venda: R$ "}
    
      {Number(venda.total || 0).toFixed(2)}
    
    </div>
    
    {venda.origem === "quitacao" && Array.isArray(venda.aplicacoes) && venda.aplicacoes.length > 0 && (
      <div style={{
        marginTop: 10,
        padding: 10,
        borderRadius: 8,
        background: "#101820",
        border: "1px solid #263746",
        fontSize: 12
      }}>
        <strong style={{ color: "#93c5fd" }}>Distribuição deste pagamento</strong>
        {venda.aplicacoes.map((aplicacao, index) => (
          <div key={`${venda.id}-${aplicacao.vendaId}-${index}`} style={{
            display: "flex",
            justifyContent: "space-between",
            gap: 8,
            marginTop: 6,
            color: "#475569"
          }}>
            <span>
              {(() => {
                const vendaOriginal = historicoClientes.find(v =>
                  v.cliente === venda.cliente && String(v.id) === String(aplicacao.vendaId)
                );
                const infoVenda = vendaOriginal ? obterInfoVendaCliente(vendaOriginal) : null;
                return infoVenda ? `Venda ${infoVenda.numero} · ${infoVenda.status}` : "Venda";
              })()}
            </span>
            <span>Abateu R$ {safeNumber(aplicacao.valorAplicado).toFixed(2)}</span>
            <strong style={{ color: "#4ade80" }}>
              Lucro R$ {safeNumber(aplicacao.lucroReconhecido).toFixed(2)}
            </strong>
          </div>
        ))}
      </div>
    )}
    
                </div>
    
              ))}
    
          </div>
    
          <div
            style={{
              marginTop: 20,
              borderTop: "1px solid #2a2a2a",
              paddingTop: 16
            }}
          >
    
            <div
              style={{
                background: "#171717",
                border: "1px solid #2d2d2d",
                borderLeft: "4px solid #facc15",
                borderRadius: 12,
                padding: 12,
                marginBottom: 16,
                fontSize: 12,
                color: "#a1a1aa",
                lineHeight: 1.6
              }}
            >
              <div
                style={{
                  color: "#facc15",
                  fontWeight: "bold",
                  marginBottom: 4
                }}
              >
                💡 Dica de Administração
              </div>
    
              É recomendado limpar o histórico após a quitação total do cliente,
              mantendo os registros organizados e facilitando futuras consultas.
            </div>
    
            <div
              style={{
                display: "flex",
                gap: 12
              }}
            >
    
       <button
      onClick={() => {
    
        if (
          window.confirm(
            `Deseja apagar todo o histórico de ${clienteHistorico.nome}?`
          )
        ) {
    
          const novoHistorico =
            historicoClientes.filter(
              venda =>
                venda.cliente !==
                clienteHistorico.nome
            );
    
          setHistoricoClientes(
            novoHistorico
          );
    
          localStorage.setItem(
            "historicoClientes",
            JSON.stringify(
              novoHistorico
            )
          );
    
        }
    
      }}
      style={{
        flex: 1,
        background:
          "linear-gradient(135deg,#991b1b,#dc2626)",
        border: "1px solid #ef4444",
        padding: "14px",
        borderRadius: 12,
        color: "#fff",
        fontWeight: "bold",
        fontSize: 14,
        cursor: "pointer",
        boxShadow:
          "0 4px 15px rgba(220,38,38,0.25)"
      }}
    >
      🗑️ Limpar Histórico
    </button>
              <button
                onClick={() => {
                  setModalHistorico(false);
                  setClienteHistorico(null);
                }}
                style={{
                  flex: 1,
                  background:
                    "linear-gradient(135deg,#1f2937,#111827)",
                  border: "1px solid #374151",
                  padding: "14px",
                  borderRadius: 12,
                  color: "#fff",
                  fontWeight: "bold",
                  fontSize: 14,
                  cursor: "pointer"
                }}
              >
                Fechar
              </button>
    
            </div>
    
          </div>
    
        </div>
    
      </div>
    
    )}
    
    {confirmarCancelamento && vendaCancelar && (
    
      <div className="modal-overlay">
    
        <div className="modal-box">
    
          <h2>⚠️ Cancelar Venda</h2>
    
          <p>
            Deseja realmente cancelar esta venda?
          </p>
    
          <div
            style={{
              background: "#111",
              padding: 12,
              borderRadius: 10,
              marginTop: 10,
              marginBottom: 15
            }}
          >
            💰 Valor: R$ {Number(vendaCancelar.total).toFixed(2)}
          </div>
    
          <p
            style={{
              color: "#ff6b6b",
              fontSize: 13
            }}
          >
            Os produtos retornarão ao estoque e o
            faturamento será recalculado.
          </p>
    
          <div
            style={{
              display: "flex",
              gap: 10,
              marginTop: 20
            }}
          >
            <button
              onClick={() => {
                cancelarVenda(vendaCancelar.id);
                setConfirmarCancelamento(false);
                setVendaCancelar(null);
              }}
            >
              ✅ Confirmar
            </button>
    
            <button
              onClick={() => {
                setConfirmarCancelamento(false);
                setVendaCancelar(null);
              }}
            >
              ❌ Fechar
            </button>
    
          </div>
    
        </div>
    
      </div>
    
    )}
    
    {confirmarQuitacao && resumoQuitacao && (
    
      <div className="modal-overlay">
    
        <div className="modal-box">
    
          <h2>💰 Confirmar Quitação</h2>
    
          <div
            style={{
              background:"#111",
              padding:15,
              borderRadius:12,
              marginTop:15
            }}
          >
    
            <p>
              👤 Cliente:
              <strong> {clienteQuitar?.nome}</strong>
            </p>
    
            <p>
              📦 Dívida:
              <strong>
                R$ {resumoQuitacao.totalDivida.toFixed(2)}
              </strong>
            </p>
    
            <p>
              💵 Pagamento:
              <strong>
                R$ {resumoQuitacao.valorPago.toFixed(2)}
              </strong>
            </p>
    
            <p>
              📈 Lucro reconhecido neste pagamento:
              <strong style={{ color:"#00d26a" }}>
                R$ {resumoQuitacao.lucroEstimado.toFixed(2)}
              </strong>
            </p>
    
          </div>
    
          <div
            style={{
              display:"flex",
              gap:10,
              marginTop:20
            }}
          >
    
            <button
              onClick={() => {
    
                quitarCliente();
    
                setConfirmarQuitacao(false);
                setResumoQuitacao(null);
    
              }}
            >
              ✅ Confirmar
            </button>
    
            <button
              onClick={() => {
    
                setConfirmarQuitacao(false);
                setResumoQuitacao(null);
    
              }}
            >
              ❌ Cancelar
            </button>
    
            
    
          </div>
    
        </div>
    
      </div>
    
    )}
    
    
    {modalDesconto && (
    
      <div className="modal-overlay">
    
        <div className="modal-box">
    
          <h2>💸 Aplicar Desconto</h2>
    
          <input
            placeholder="Valor do desconto"
            value={valorDesconto}
            onChange={e =>
              setValorDesconto(e.target.value)
            }
          />
    
          {Number(valorDesconto || 0) > 0 && (
    
            <div
              style={{
                marginTop: 12,
                padding: 12,
                background: "#111",
                border: "1px solid #333",
                borderRadius: 10,
                color: "#fff"
              }}
            >
    
              <div>
                📊 Lucro da venda:
                <strong style={{ color: "#00d26a" }}>
                  {" "}
                  R$ {Number(lucroCarrinho).toFixed(2)}
                </strong>
              </div>
    
              <div style={{ marginTop: 8 }}>
                💸 Desconto:
                <strong style={{ color: "#ffb347" }}>
                  {" "}
                  R$ {Number(valorDesconto || 0).toFixed(2)}
                </strong>
              </div>
    
              <div style={{ marginTop: 8 }}>
                🔥 Lucro com desconto:
                <strong style={{ color: "#ff4d4d" }}>
                  {" "}
                  R$ {(
                    Number(lucroCarrinho) -
                    Number(valorDesconto || 0)
                  ).toFixed(2)}
                </strong>
              </div>
    
            </div>
    
          )}
    
          <div
            style={{
              display: "flex",
              gap: 10,
              marginTop: 20
            }}
          >
    
            <button
              onClick={() => {
    
                const valor = Number(
                  valorDesconto.replace(",", ".")
                );
    
                if (isNaN(valor) || valor < 0)
                  return;
    
                setDesconto(valor);
    
                setModalDesconto(false);
                setValorDesconto("");
    
              }}
            >
              ✅ Aplicar
            </button>
         
            <button
              onClick={() => {
                setModalDesconto(false);
                setValorDesconto("");
              }}
            >
              ❌ Fechar
            </button>
    
          </div>
    
        </div>
    
      </div>
    
    )}
    
    {modalQuitarTotal && clienteQuitarTotal && (
    
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,.8)",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        zIndex: 9999
      }}
    >
    
    <div
      style={{
        width: 700,
        maxHeight: "80vh",
        overflowY: "auto",
        background: "#111",
        padding: 20,
        borderRadius: 16,
        color: "#fff",
        border: "1px solid #333"
      }}
    >
    
    {(() => {
    
    console.log("CLIENTE", clienteQuitarTotal?.nome);
    
    console.log(
      "TEM QUITAÇÃO PARCIAL",
      vendas.some(
        v =>
          v.cliente === clienteQuitarTotal?.nome &&
          v.modo === "pendente_pago" &&
          v.origem === "quitacao"
      )
    );
    
    console.log(
      "TEM PENDÊNCIAS",
      pendentes.some(
        p =>
          p.cliente === clienteQuitarTotal?.nome
      )
    );
    
    const possuiQuitacaoParcial =
      clienteQuitarTotal?.possuiQuitacaoParcial === true &&
      pendentes.some(
        p =>
          p.cliente === clienteQuitarTotal.nome
      );
    
      const vendasClienteQuitacao = pendentes.filter(
      p => p.cliente === clienteQuitarTotal.nome
    );
    
    const totalDividaQuitacao =
      vendasClienteQuitacao.reduce(
        (soma, venda) =>
          soma + Number(venda.total || 0),
        0
      );
    
    const lucroTotalQuitacao =
      vendasClienteQuitacao.reduce(
        (soma, venda) => soma + calcularLucroRestanteVenda(venda),
        0
      );
    
   
    return (
    <>
    
    <h2>
      💰 Quitação Total
    </h2>
    
    <h3>
      👤 {clienteQuitarTotal.nome}
    </h3>
    
    <hr />
    
    {pendentes
      .filter(
        p =>
          p.cliente ===
          clienteQuitarTotal.nome
      )
      .sort((a, b) => safeNumber(b.timestamp) - safeNumber(a.timestamp))
      .map(venda => (
    
    <div
      key={venda.id}
      style={{
        background: "linear-gradient(135deg, #ffffff 0%, #f3f6fb 100%)",
        color: "#172033",
        padding: 14,
        borderRadius: 12,
        marginBottom: 12,
        border: "1px solid #dbe3ef",
        borderLeft: "5px solid #f59e0b",
        boxShadow: "0 5px 16px rgba(0,0,0,0.16)"
      }}
    >
      
    <div>
      📅 {venda.data}
    </div>
    
    <div>
      🕒 {venda.hora}
    </div>
    
    <div>
      💰 R$ {Number(venda.total || 0).toFixed(2)}
    </div>
    
    {venda.itens?.map((item, i) => (
    <div key={i}>
      📦 {item.nome} x{item.qtd}
    </div>
    ))}
    
    </div>
    
    ))}
    
    <hr />
    
    <h3>
      💵 Dívida Total:
      R$ {totalDividaQuitacao.toFixed(2)}
    </h3>
    
    <h3
      style={{
        color: "#22c55e"
      }}
    >
      📈 Lucro Total:
      R$ {lucroTotalQuitacao.toFixed(2)}
    </h3>
    
    <div
      style={{
        display: "flex",
        gap: 10,
        marginTop: 20
      }}
    >
    
    <button
    
      onClick={() => {
        quitarClienteTotal(clienteQuitarTotal.nome);
        setModalQuitarTotal(false);
        setClienteQuitarTotal(null);
      }}
    
      style={{
        flex: 1,
        background: "#22c55e",
        color: "#fff",
        fontWeight: "bold"
      }}
    >
      ✅ Confirmar Quitação
    </button>
    
    <button
      onClick={() => {
        setModalQuitarTotal(false);
        setClienteQuitarTotal(null);
      }}
      style={{
        flex: 1
      }}
    >
      Cancelar
    </button>
    
    </div>
    
    </>
    );
    
    })()}
    
    </div>
    </div>
    
    )}
    
    {modalReajuste && clienteReajuste && (
    
    <div className="modal-overlay">
    
      <div className="modal-box">
    
        <h2>🔧 Reajuste Administrativo</h2>
    
        <div
          style={{
            background:"#111",
            padding:15,
            borderRadius:12,
            marginTop:10
          }}
        >
          <p>
            👤 Cliente:
            <strong> {clienteReajuste.nome}</strong>
          </p>
    
          <p>
            Valor atual:
            <strong>
              R$ {
                pendentes
                  .filter(
                    p => p.cliente === clienteReajuste.nome
                  )
                  .reduce(
                    (s,v) => s + (v.total || 0),
                    0
                  )
                  .toFixed(2)
              }
            </strong>
          </p>
        </div>
    
        <input
          placeholder="Novo valor"
          value={novoValorCliente}
          onChange={e =>
            setNovoValorCliente(e.target.value)
          }
          style={{
            width:"100%",
            marginTop:15
          }}
        />
    
        <div
          style={{
            background:"#3b2f00",
            border:"1px solid #facc15",
            color:"#fde68a",
            padding:12,
            borderRadius:10,
            marginTop:15,
            fontSize:13,
            lineHeight:1.6
          }}
        >
          ⚠️ Esta opção é destinada apenas para
          reajustes administrativos.
    
          <br /><br />
    
          Ela NÃO impactará:
          <br />
          • Caixa
          <br />
          • Lucro
          <br />
          • Faturamento
          <br />
          • Estatísticas
          <br />
          • Histórico financeiro
    
          <br /><br />
    
          Deseja continuar?
        </div>
    
        <div
          style={{
            display:"flex",
            gap:10,
            marginTop:20
          }}
        >
    <button
      onClick={() => {
    
        const novoValor =
          Number(
            novoValorCliente.replace(",", ".")
          ) || 0;
    
        if (!vendasCliente.length) {
    
          setPendentes(prev => [
            ...prev,
            {
              id: Date.now(),
              cliente: clienteReajuste.nome,
              total: novoValor,
              data: new Date().toLocaleDateString(),
              hora: new Date().toLocaleTimeString(),
              itens: [],
              origem: "reajuste"
            }
          ]);
    
          setClientes(prev =>
            prev.map(c =>
              c.nome === clienteReajuste.nome
                ? {
                    ...c,
                    possuiQuitacaoParcial: true
                  }
                : c
            )
          );
    
          setModalReajuste(false);
          setClienteReajuste(null);
          setNovoValorCliente("");
    
          return;
        }
    
        const totalAtual = vendasCliente.reduce(
          (s, v) => s + Number(v.total || 0),
          0
        );
    
        setPendentes(prev =>
          prev.map(p => {
    
            if (p.cliente !== clienteReajuste.nome)
              return p;
    
            const proporcao =
              totalAtual > 0
                ? Number(p.total || 0) / totalAtual
                : 0;
    
            return {
              ...p,
              total: Number(
                (novoValor * proporcao).toFixed(2)
              )
            };
    
          })
        );
    
        setClientes(prev =>
          prev.map(c =>
            c.nome === clienteReajuste.nome
              ? {
                  ...c,
                  possuiQuitacaoParcial: true
                }
              : c
          )
        );
    
        setModalReajuste(false);
        setClienteReajuste(null);
        setNovoValorCliente("");
    
      }}
    >
      Confirmar Reajuste
    </button>
    
          <button
            onClick={() => {
              setModalReajuste(false);
              setClienteReajuste(null);
            }}
          >
            Cancelar
          </button>
    
        </div>
    
      </div>
    
    </div>
    
    )}
    
    {openConsumo && (
      <div
        onClick={() => setOpenConsumo(false)}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,0.7)",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 9999
        }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            background: "#111",
            padding: 20,
            borderRadius: 12,
            width: 500,
            color: "#fff",
            maxHeight: "90vh",
            overflowY: "auto"
          }}
        >
          <h3>🧃 Consumo Interno</h3>
    
          {/* ALERTA */}
          <div
            style={{
              background: "#2a1a00",
              padding: 10,
              borderRadius: 8,
              fontSize: 12,
              marginBottom: 15,
              color: "#ffcf70"
            }}
          >
            ⚠️ Consumo baseado no PREÇO DE CUSTO
          </div>
    
          {/* ABAS */}
          <div style={{ display: "flex", gap: 10, marginBottom: 15 }}>
            <button
              onClick={() => setOpenHistoricoConsumo(false)}
              style={{
                flex: 1,
                padding: 10,
                background: !openHistoricoConsumo ? "#ff6a00" : "#222",
                color: "#fff",
                border: "none",
                borderRadius: 8
              }}
            >
              🛒 Novo
            </button>
    
            <button
              onClick={() => setOpenHistoricoConsumo(true)}
              style={{
                flex: 1,
                padding: 10,
                background: openHistoricoConsumo ? "#ff6a00" : "#222",
                color: "#fff",
                border: "none",
                borderRadius: 8
              }}
            >
              📜 Histórico
            </button>
          </div>
    
          {/* CONTEÚDO */}
          {!openHistoricoConsumo ? (
            <>
              {/* 🔍 BUSCA (MESMA LÓGICA DO ANTIGO) */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  background: "#1a1a1a",
                  borderRadius: 8,
                  padding: "8px 10px",
                  marginBottom: 10
                }}
              >
                <span>🔍</span>
                <input
                  placeholder="Buscar produto"
                  value={buscaConsumo}
                  onChange={(e) => setBuscaConsumo(e.target.value)}
                  style={{
                    flex: 1,
                    background: "transparent",
                    border: "none",
                    outline: "none",
                    color: "#fff",
                    marginLeft: 8
                  }}
                />
              </div>
    
              {/* ⚠️ AQUI É O PONTO CRÍTICO (mantido igual ao antigo) */}
              {buscaConsumo && produtosConsumoFiltrados?.length > 0 && (
                <div
                  style={{
                    background: "#1a1a1a",
                    borderRadius: 8,
                    padding: 10,
                    marginBottom: 15,
                    maxHeight: 200,
                    overflowY: "auto"
                  }}
                >
                  {produtosConsumoFiltrados.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => addConsumo(p)}
                      style={{
                        padding: 8,
                        cursor: "pointer",
                        borderBottom: "1px solid #222"
                      }}
                    >
                      {p.nome} - R$ {Number(p.preco || 0).toFixed(2)}
                    </div>
                  ))}
                </div>
              )}
    
              {/* CARRINHO */}
              <h4>📦 Carrinho</h4>
    
              {carrinhoConsumo.length === 0 && (
                <div style={{ color: "#777" }}>
                  Nenhum item adicionado
                </div>
              )}
    
              {carrinhoConsumo.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    background: "#1a1a1a",
                    padding: 10,
                    borderRadius: 8,
                    marginBottom: 6
                  }}
                >
                  <div>
                    {item.nome}
                    <br />
                    <small>
                      R$ {Number(item.preco || 0).toFixed(2)}
                    </small>
                  </div>
    
                  <div>
                    x{item.qtd}
                    <button onClick={() => removerConsumo(item.id)}>
                      ➖
                    </button>
                  </div>
                </div>
              ))}
    
              <h3 style={{ color: "#22c55e" }}>
                R$ {totalConsumo.toFixed(2)}
              </h3>
    
              {/* BOTÕES */}
              <div style={{ display: "flex", gap: 10 }}>
    
    <button
      onClick={async () => {
        console.log("CLICK OK");
    
        try {
          if (!carrinhoConsumo || carrinhoConsumo.length === 0) {
            console.log("Carrinho vazio");
            return;
          }
    
          console.log("CARRINHO:", carrinhoConsumo);
    
          // 🔥 ENVIO PARA BACKEND (PRODUÇÃO)
          const res = await fetch("https://caixa-ape-da-milla.onrender.com/consumo", {
            method: "POST",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              itens: carrinhoConsumo,
              descricao: "Consumo interno"
            })
          });
    
          console.log("STATUS:", res.status);
    
          const data = await res.json();
          console.log("RESPOSTA:", data);
    
          if (!res.ok) {
            console.log("ERRO NO BACKEND");
            return;
          }
    
          // 🔥 ATUALIZA DIRETO O ESTADO (SEM FETCH EXTRA)
          if (data?.consumo) {
            setConsumos((prev) => [data.consumo, ...prev]);
          }
    
    setProdutos(prev =>
      prev.map(produto => {
    
        const item = carrinhoConsumo.find(
          i => i.id === produto.id
        );
    
        if (!item) return produto;
    
        // estoque ilimitado não altera
        if (produto.estoqueIlimitado) {
          return produto;
        }
    
        return {
          ...produto,
          estoque: Math.max(
            0,
            Number(produto.estoque || 0) - Number(item.qtd || 1)
          )
        };
    
      })
    );
    
          setCarrinhoConsumo([]);
          setBuscaConsumo("");
          setOpenConsumo(false);
    
        } catch (err) {
          console.error("ERRO GERAL:", err);
        }
      }}
      style={{
        flex: 1,
        background: "#16a34a",
        color: "#fff",
        border: "none",
        padding: 12,
        borderRadius: 8,
        cursor: "pointer",
        fontWeight: "bold"
      }}
    >
      ✅ Confirmar Consumo
    </button>
    
                <button
                  onClick={() => {
                    setCarrinhoConsumo([]);
                    setBuscaConsumo("");
                    setOpenConsumo(false);
                  }}
                >
                  ❌ Fechar
                </button>
              </div>
            </>
          ) : (
         <>
      <h3>📜 Histórico</h3>
    
      {/* ================= FILTRO ================= */}
    
      <label
        style={{
          fontSize: 12,
          color: "#aaa"
        }}
      >
        Data inicial
      </label>
    
      <input
        type="date"
        value={dataInicioConsumo}
        onChange={e => setDataInicioConsumo(e.target.value)}
        style={{
          width: "100%",
          padding: 10,
          borderRadius: 10,
          background: "#0f0f0f",
          color: "#fff",
          border: "1px solid #333"
        }}
      />
    
      <label
        style={{
          fontSize: 12,
          color: "#aaa",
          display: "block",
          marginTop: 10
        }}
      >
        Data final
      </label>
    
      <input
        type="date"
        value={dataFimConsumo}
        onChange={e => setDataFimConsumo(e.target.value)}
        style={{
          width: "100%",
          padding: 10,
          borderRadius: 10,
          background: "#0f0f0f",
          color: "#fff",
          border: "1px solid #333"
        }}
      />
    
      <button
        onClick={() => {
          setFiltroAplicadoConsumo(true);
        }}
        style={{
          background: "#ff6a00",
          color: "#fff",
          border: "none",
          padding: "10px 18px",
          borderRadius: 10,
          cursor: "pointer",
          fontWeight: "bold",
          marginTop: 10,
          width: "100%"
        }}
      >
        🔎 Aplicar filtro
      </button>
    
      <button
        onClick={() => {
          setDataInicioConsumo("");
          setDataFimConsumo("");
          setFiltroAplicadoConsumo(false);
        }}
        style={{
          marginTop: 10,
          width: "100%",
          padding: 10,
          borderRadius: 12,
          background: "#222",
          color: "#fff",
          border: "1px solid #444",
          cursor: "pointer"
        }}
      >
        🧹 Limpar período
      </button>
    
      {/* ================= RESUMO ================= */}
    
      <div
        style={{
          background: "#181818",
          borderRadius: 15,
          padding: 18,
          border: "1px solid #292929",
          marginTop: 20,
          marginBottom: 15
        }}
      
        
      style={{
        color: "#aaa",
        fontSize: 13
      }}
    >
      📄 {consumosFiltrados.length} consumos encontrados
    </div>
    
    <h3 style={{ color: "#22c55e", marginTop: 10 }}>
      💰 Total gasto: R$ {totalGastoConsumo.toFixed(2)}
    </h3>
    
    
    {/* ================= LISTA ================= */}
    
      {consumosFiltrados.map((c) => (
        <div
          key={c.id}
          style={{
            background: "#1a1a1a",
            padding: 10,
            borderRadius: 8,
            marginBottom: 10
          }}
        >
          <div
            style={{
              fontSize: 12,
              color: "#999",
              marginBottom: 8
            }}
          >
            {new Date(c.data).toLocaleString("pt-BR")}
          </div>
    
          {c.itens?.map((i, idx) => (
            <div
              key={idx}
              style={{
                display: "flex",
                justifyContent: "space-between",
                marginBottom: 4
              }}
            >
              <span>{i.nome}</span>
              <span>x{i.qtd}</span>
            </div>
          ))}
        </div>
      ))}
    </>
          )}
        </div>
      </div>
    )}
      </div>
      </div>
    );
    }