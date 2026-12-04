// ============ GERAÇÃO DE PDF (com quebra de página automática) ============

async function gerarPDFPedido(pedido) {
    if (typeof carregarConfigEmpresa === 'function') carregarConfigEmpresa();
    if (LIMITES.bloqueadoPorDispositivo) {
        toast('🔒 Ação bloqueada. Limite de dispositivos atingido.', 'error');
        return;
    }
    var isPro = LIMITES.proAtivo || localStorage.getItem('kayla_plano') === 'pro';
    if (!isPro) { mostrarModalUpgradePDF(); return; }

    try {
        var { jsPDF } = window.jspdf;
        var doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        var ALTURA_PAGINA = 297;
        var MARGEM_RODAPE = 20;
        var LIMITE_QUEBRA = ALTURA_PAGINA - MARGEM_RODAPE; // ~277mm
        var numPagina = 1;

        // ========== DESENHAR CABEÇALHO (página atual) ==========
        async function desenharCabecalho() {
            var nomeEmpresa = configEmpresa.nome || 'Kayla - Venda Consignada';
            var logoLocal = configEmpresa.logo || localStorage.getItem('kayla_logo_local') || '';
            var y = 15;
            var logoW = 0, logoH = 0;
            if (logoLocal) {
                try {
                    var dims = await new Promise(function(resolve) {
                        var img = new Image();
                        img.onload = function() {
                            var maxW = 30, maxH = 24;
                            var nw = img.naturalWidth || img.width || 1;
                            var nh = img.naturalHeight || img.height || 1;
                            var aspect = nw / nh;
                            var w, h;
                            if ((maxW / maxH) > aspect) { h = maxH; w = h * aspect; }
                            else { w = maxW; h = w / aspect; }
                            resolve({ w: w, h: h });
                        };
                        img.onerror = function() { resolve({ w: 0, h: 0 }); };
                        img.src = logoLocal;
                    });
                    logoW = dims.w; logoH = dims.h;
                } catch(e) { logoW = 0; logoH = 0; }
            }
            if (logoLocal && logoW > 0) {
                try { doc.addImage(logoLocal, 'PNG', 15, y, logoW, logoH); } catch(e) {}
                var textX = 15 + logoW + 6;
                doc.setFontSize(18); doc.setTextColor(124, 92, 252); doc.setFont('helvetica', 'bold');
                doc.text(nomeEmpresa, textX, y + 8);
                doc.setFontSize(8); doc.setTextColor(80); doc.setFont('helvetica', 'normal');
                var infoY = y + 13;
                if (configEmpresa.cnpj) { doc.text('CNPJ/CPF: ' + configEmpresa.cnpj, textX, infoY); infoY += 4; }
                if (configEmpresa.endereco) { doc.text(configEmpresa.endereco, textX, infoY); infoY += 4; }
                if (configEmpresa.telefone) { doc.text('Tel: ' + configEmpresa.telefone, textX, infoY); infoY += 4; }
                y = 15 + Math.max(logoH, 18);
            } else {
                doc.setFontSize(22); doc.setTextColor(124, 92, 252); doc.setFont('helvetica', 'bold');
                doc.text(nomeEmpresa, 105, y + 10, { align: 'center' });
                doc.setFontSize(8); doc.setTextColor(80); doc.setFont('helvetica', 'normal');
                var cy = y + 16;
                if (configEmpresa.cnpj) { doc.text('CNPJ/CPF: ' + configEmpresa.cnpj, 105, cy, { align: 'center' }); cy += 4; }
                if (configEmpresa.endereco) { doc.text(configEmpresa.endereco, 105, cy, { align: 'center' }); cy += 4; }
                if (configEmpresa.telefone) { doc.text('Tel: ' + configEmpresa.telefone, 105, cy, { align: 'center' }); cy += 4; }
                y = cy + 2;
            }
            y += 4;
            doc.setDrawColor(200, 200, 200); doc.setLineWidth(0.5); doc.line(15, y, 195, y);
            return y;
        }

        // ========== CABEÇALHO DA TABELA (✅ com colunas de devolução) ==========
        function desenharCabecalhoTabela(y) {
            doc.setFillColor(44, 44, 52); doc.setDrawColor(44, 44, 52);
            doc.rect(15, y - 4, 180, 8, 'FD');
            doc.setFontSize(7); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255);
            doc.text('PRODUTO', 20, y + 2);
            doc.text('ENV.', 106, y + 2, { align: 'center' });
            doc.text('DEV.', 120, y + 2, { align: 'center' });
            doc.text('REST.', 134, y + 2, { align: 'center' });
            doc.text('PREÇO UN.', 162, y + 2, { align: 'right' });
            doc.text('TOTAL', 190, y + 2, { align: 'right' });
            y += 10;
            doc.setDrawColor(0); doc.setLineWidth(0.2); doc.line(15, y, 195, y);
            return y + 4;
        }

        // ========== RODAPÉ DA PÁGINA ==========
        function desenharRodapePagina() {
            doc.setFontSize(7); doc.setTextColor(170); doc.setFont('helvetica', 'italic');
            doc.text('Página ' + numPagina, 195, ALTURA_PAGINA - 8, { align: 'right' });
        }

        // ========== QUEBRA DE PÁGINA ==========
        function novaPagina() {
            desenharRodapePagina();
            doc.addPage();
            numPagina++;
        }

        // ========== INÍCIO DO PDF ==========
        var y = await desenharCabecalho();

        // Título
        y += 12;
        doc.setFontSize(14); doc.setTextColor(40); doc.setFont('helvetica', 'bold');
        doc.text('PEDIDO DE VENDA', 105, y, { align: 'center' });

        // Info do pedido
        y += 10;
        doc.setDrawColor(220, 220, 220); doc.setFillColor(248, 249, 250);
        doc.rect(15, y - 5, 180, 35, 'F');
        doc.setFontSize(10); doc.setTextColor(80); doc.setFont('helvetica', 'normal');
        doc.text('Pedido #' + pedido.id.toString().substr(0,8), 20, y + 5);
        doc.text('Data: ' + new Date(pedido.created_at).toLocaleDateString('pt-BR'), 20, y + 12);
        doc.text('Status: ' + String(pedido.status || 'aberto').toUpperCase(), 20, y + 19);

        // Cliente
        y += 45;
        doc.setFillColor(242, 236, 255); doc.setDrawColor(124, 92, 252);
        doc.roundedRect(15, y - 6, 180, 14, 3, 3, 'FD');
        doc.setFontSize(12); doc.setFont('helvetica', 'bold'); doc.setTextColor(60);
        doc.text('Cliente: ' + pedido.cliente_nome, 20, y + 4);

        // Início dos itens
        y += 24;
        doc.setDrawColor(0); doc.setLineWidth(0.3); doc.line(15, y, 195, y);
        y += 8;
        doc.setFontSize(11); doc.setFont('helvetica', 'bold'); doc.setTextColor(0);
        doc.text('Itens do Pedido:', 15, y);
        y += 8;
        y = desenharCabecalhoTabela(y);

        // ========== BUSCAR ITENS ==========
        var itens = [];
        if (isOnline && supabaseClient) {
            try {
                var result = await supabaseClient
                    .from('pedido_itens').select('*').eq('pedido_id', pedido.id)
                    .order('created_at', { ascending: true });
                if (result.data) itens = result.data;
            } catch(e) { console.error('Erro ao buscar itens:', e); }
        }
        if (itens.length === 0 && pedido.itens_json) {
            try { itens = JSON.parse(pedido.itens_json); } catch(e) {}
        }

        // ========== ✅ HISTÓRICO DE DEVOLUÇÕES (mesma lógica da tela) ==========
        var historicoDevolucoes = [];
        if (pedido.historico_devolucoes) {
            try { historicoDevolucoes = JSON.parse(pedido.historico_devolucoes) || []; } catch(e) { historicoDevolucoes = []; }
        }

        var totalDevolvido = 0;
        var devPorChave = {};
        historicoDevolucoes.forEach(function(dev) {
            if (!dev.itens) return;
            dev.itens.forEach(function(itemDev) {
                var cod = String(itemDev.codigo || '');
                var chave = cod ? ('cod_' + cod) : ('nome_' + String(itemDev.nome || '').toLowerCase().trim());
                if (!devPorChave[chave]) {
                    devPorChave[chave] = {
                        qtd: 0,
                        nome: itemDev.nome || 'Sem nome',
                        codigo: cod,
                        preco: parseFloat(itemDev.preco) || 0
                    };
                }
                devPorChave[chave].qtd += (parseInt(itemDev.qtd) || 0);
                if (!devPorChave[chave].preco) devPorChave[chave].preco = parseFloat(itemDev.preco) || 0;
                totalDevolvido += parseFloat(itemDev.total || 0);
            });
        });

        // ✅ Lista completa: itens atuais + itens devolvidos integralmente
        var linhas = [];
        var chaveUsada = {};
        itens.forEach(function(item) {
            var cod = String(item.codigo || '');
            var chave = cod ? ('cod_' + cod) : ('nome_' + String(item.nome || '').toLowerCase().trim());
            var qtdAtual = parseInt(item.qtd) || 0;
            var qtdDev = 0;
            if (!chaveUsada[chave]) {
                qtdDev = devPorChave[chave] ? devPorChave[chave].qtd : 0;
                chaveUsada[chave] = true;
            }
            linhas.push({
                nome: item.nome || 'Sem nome',
                codigo: cod,
                preco: parseFloat(item.preco) || 0,
                enviado: qtdAtual + qtdDev,
                devolvido: qtdDev,
                restante: qtdAtual,
                valor: parseFloat(item.total) || ((parseFloat(item.preco) || 0) * qtdAtual),
                integral: false
            });
        });
        Object.keys(devPorChave).forEach(function(chave) {
            if (chaveUsada[chave]) return;
            var d = devPorChave[chave];
            linhas.push({
                nome: d.nome,
                codigo: d.codigo,
                preco: d.preco,
                enviado: d.qtd,
                devolvido: d.qtd,
                restante: 0,
                valor: 0,
                integral: true
            });
        });

        var totalOriginal = parseFloat(pedido.total) + totalDevolvido;
        var liquido = parseFloat(pedido.total);

        // ========== DESENHAR CADA ITEM (com quebra automática) ==========
        var ALTURA_ITEM = 16;
        if (linhas.length > 0) {
            linhas.forEach(function(l) {
                if (y + ALTURA_ITEM > LIMITE_QUEBRA) {
                    novaPagina();
                    y = 20;
                    y = desenharCabecalhoTabela(y);
                }

                doc.setFontSize(10); doc.setFont('helvetica', 'bold'); doc.setTextColor(0);
                doc.text(l.nome, 20, y);
                if (l.codigo) {
                    doc.setFontSize(7); doc.setFont('helvetica', 'normal'); doc.setTextColor(120);
                    doc.text('Cód: ' + l.codigo, 20, y + 4);
                }
                if (l.integral) {
                    doc.setFontSize(7); doc.setFont('helvetica', 'italic'); doc.setTextColor(180, 100, 20);
                    doc.text('devolvido integralmente', 20, y + 8);
                }

                doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(0);
                doc.text(String(l.enviado), 106, y + 2, { align: 'center' });
                if (l.devolvido > 0) { doc.setTextColor(180, 100, 20); }
                doc.text(String(l.devolvido), 120, y + 2, { align: 'center' });
                doc.setTextColor(0);
                doc.setFont('helvetica', 'bold');
                doc.text(String(l.restante), 134, y + 2, { align: 'center' });
                doc.setFont('helvetica', 'normal');
                doc.text('R$ ' + l.preco.toFixed(2).replace('.',','), 162, y + 2, { align: 'right' });
                doc.setFont('helvetica', 'bold');
                doc.text('R$ ' + l.valor.toFixed(2).replace('.',','), 190, y + 2, { align: 'right' });
                doc.setFont('helvetica', 'normal');

                y += 12;
                doc.setDrawColor(200, 200, 200); doc.setLineWidth(0.2); doc.line(15, y, 195, y);
                y += 4;
            });
        } else {
            doc.setFontSize(9); doc.setTextColor(150);
            doc.text('Nenhum item encontrado', 105, y + 4, { align: 'center' });
            y += 10;
        }

        // ========== ✅ RESUMO FINANCEIRO (se não couber, quebra página) ==========
        if (y + 52 > LIMITE_QUEBRA) {
            novaPagina();
            y = 20;
        }
        y += 6;
        doc.setDrawColor(0); doc.setLineWidth(0.3); doc.line(110, y, 195, y);
        y += 7;

        doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(80);
        doc.text('Total Vendido:', 150, y, { align: 'right' });
        doc.setTextColor(0);
        doc.text('R$ ' + totalOriginal.toFixed(2).replace('.',','), 190, y, { align: 'right' });
        y += 6;

        doc.setTextColor(80);
        doc.text('Total Devolvido:', 150, y, { align: 'right' });
        doc.setTextColor(180, 100, 20);
        doc.text('- R$ ' + totalDevolvido.toFixed(2).replace('.',','), 190, y, { align: 'right' });
        y += 4;

        doc.setDrawColor(0); doc.setLineWidth(0.8); doc.line(110, y, 195, y);
        y += 8;

        doc.setFontSize(11); doc.setFont('helvetica', 'bold'); doc.setTextColor(0);
        doc.text('LÍQUIDO A RECEBER:', 150, y, { align: 'right' });
        doc.setFontSize(15); doc.setTextColor(124, 92, 252);
        doc.text('R$ ' + liquido.toFixed(2).replace('.',','), 190, y, { align: 'right' });
        y += 5;
        doc.setDrawColor(0); doc.setLineWidth(0.8); doc.line(110, y, 195, y);

        // Rodapé final (última página)
        y += 16;
        doc.setFontSize(8); doc.setTextColor(150); doc.setFont('helvetica', 'italic');
        doc.text('Gerado em: ' + new Date().toLocaleString('pt-BR'), 105, y, { align: 'center' });
        doc.text('Obrigado pela preferência!', 105, y + 5, { align: 'center' });
        desenharRodapePagina();

        // ========== SALVAR / COMPARTILHAR ==========
        var pdfBlob = doc.output('blob');
        var filename = 'Pedido-' + pedido.id.toString().substr(0,8) + '.pdf';
        setTimeout(function() {
            if (confirm('✅ PDF gerado com sucesso!\n\nDeseja compartilhar com o cliente?')) {
                if (navigator.share && navigator.canShare) {
                    var file = new File([pdfBlob], filename, { type: 'application/pdf' });
                    if (navigator.canShare({ files: [file] })) {
                        navigator.share({
                            title: 'Pedido #' + pedido.id.toString().substr(0,8),
                            text: 'Segue o pedido de ' + pedido.cliente_nome,
                            files: [file]
                        }).catch(function() { doc.save(filename); });
                    } else { doc.save(filename); }
                } else { doc.save(filename); }
            } else { doc.save(filename); }
        }, 500);
        toast('📄 PDF gerado!', 'success');

    } catch(error) {
        toast('Erro ao gerar PDF: ' + error.message, 'error');
        console.error('Erro ao gerar PDF:', error);
    }
}

function gerarPDFPedidoPorId(pedidoId) {
    var pedido = null;
    try { pedido = pedidos.find(function(p){ return String(p.id) === String(pedidoId); }); } catch(e){}
    if (!pedido) { toast('Pedido não encontrado', 'error'); return; }
    return gerarPDFPedido(pedido);
}
window.gerarPDFPedidoPorId = gerarPDFPedidoPorId;

if (typeof window.mostrarModalUpgradePDF !== 'function') {
    window.mostrarModalUpgradePDF = function() {
        var html = '<div class="modal-handle"></div>';
        html += '<div class="modal-title">🔒 Recurso PRO</div>';
        html += '<div class="modal-sub">A geração de PDF está disponível apenas no plano PRO</div>';
        html += '<button class="btn btn-primary" onclick="fecharModal(); mostrarPlanos()">🚀 Ver Planos</button>';
        html += '<button class="btn btn-outline" onclick="fecharModal()">Cancelar</button>';
        document.getElementById('modal-body').innerHTML = html;
        document.getElementById('modal-overlay').classList.add('show');
    };
}

console.log('✅ PDF.js carregado (enviados / devolvidos / restantes + líquido a receber)');
