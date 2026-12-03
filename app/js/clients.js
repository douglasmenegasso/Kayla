// ============ CLIENTES ============

function renderizarClientes() {
    var html = '<div class="card"><div class="card-title">👥 Clientes (' + clientes.length + ')</div>';
    html += '<div class="form-group" style="margin-bottom:12px"><input class="form-input" id="busca-clientes" placeholder="🔍 Buscar por nome ou telefone" oninput="filtrarClientes(this.value)"></div>';
    if (!LIMITES.proAtivo && clientes.length >= (LIMITES.maxClientes || LIMITES.freeClientes || 3)) {
        html += '<div class="limit-warning">⚠️ Limite atingido!</div>';
    }
    html += '<button class="btn btn-primary" onclick="adicionarClienteComVerificacao()">+ Novo Cliente</button></div>';
    if (clientes.length === 0) {
        html += '<div class="card"><div class="empty-state">Nenhum cliente</div></div>';
    } else {
        html += '<div class="item-list" id="lista-clientes">';
        html += renderizarListaClientes(clientes);
        html += '</div>';
    }
    return html;
}

function renderizarListaClientes(lista) {
    if (lista.length === 0) return '<div class="empty-state">Nenhum cliente encontrado</div>';
    var html = '';
    lista.forEach(function(c) {
        html += '<div class="item-card"><div class="item-info"><div class="item-name">' + c.nome + '</div><div class="item-detail">' + (c.telefone || 'Sem tel') + '</div></div>';
        html += '<div style="display:flex;gap:8px">';
        html += '<button class="btn btn-sm btn-primary" onclick="iniciarPedidoCliente(\'' + c.id + '\')">🛒 Vender</button>';
        html += '<button class="btn btn-sm btn-outline" onclick="editarCliente(\'' + c.id + '\')">✏️</button>';
        html += '<button class="btn btn-sm btn-red" onclick="excluirCliente(\'' + c.id + '\')">🗑️</button>';
        html += '</div></div>';
    });
    return html;
}

function filtrarClientes(valor) {
    var v = (valor || '').toLowerCase().trim();
    var lista = clientes.filter(function(c) {
        if (!v) return true;
        return (c.nome || '').toLowerCase().indexOf(v) >= 0 || (c.telefone || '').toLowerCase().indexOf(v) >= 0;
    });
    var cont = document.getElementById('lista-clientes');
    if (cont) cont.innerHTML = renderizarListaClientes(lista);
}
window.filtrarClientes = filtrarClientes;

// ✅ NOVA FUNÇÃO: Verifica limite e mostra modal de planos se necessário
function adicionarClienteComVerificacao() {
    // 🚫 Bloqueio por dispositivo
    if (LIMITES.bloqueadoPorDispositivo) {
        toast('🔒 Ação bloqueada. Limite de dispositivos atingido. Libere um dispositivo nas Configurações.', 'error');
        return;
    }

    var maxClientes = LIMITES.maxClientes || LIMITES.freeClientes || 3;
    
    if (!LIMITES.proAtivo && clientes.length >= maxClientes) {
        toast('🔒 Limite do plano FREE atingido! (' + maxClientes + ' clientes)', 'error');
        setTimeout(function() {
            mostrarPlanos(); 
        }, 1000);
        return;
    }
    
    abrirModalCliente();
}

function abrirModalCliente(clienteId) {
if (!verificarLimite('clientes')) return;
var cliente = clienteId ? clientes.find(function(c) { return c.id === clienteId; }) : null;
var html = '<div class="modal-handle"></div>';
html += '<div class="modal-title">' + (cliente ? '✏️ Editar Cliente' : '📋 Cadastrar Cliente') + '</div>';
html += '<div class="form-group"><label class="form-label">Nome *</label><input class="form-input" id="cliente-nome" value="' + (cliente ? cliente.nome : '') + '" onkeypress="if(event.key===\'Enter\')salvarCliente(\'' + (cliente ? cliente.id : '') + '\')"></div>';
html += '<div class="form-group"><label class="form-label">Telefone</label><input class="form-input" id="cliente-telefone" value="' + (cliente ? cliente.telefone || '' : '') + '"></div>';
html += '<div class="form-group"><label class="form-label">Endereço</label><input class="form-input" id="cliente-endereco" value="' + (cliente ? cliente.endereco || '' : '') + '"></div>';
html += '<button class="btn btn-primary" onclick="salvarCliente(\'' + (cliente ? cliente.id : '') + '\')">💾 Salvar</button>';
html += '<button class="btn btn-outline" onclick="fecharModal()">Cancelar</button>';
document.getElementById('modal-body').innerHTML = html;
document.getElementById('modal-overlay').classList.add('show');
setTimeout(function() { document.getElementById('cliente-nome').focus(); }, 100);
}

function editarCliente(clienteId) {
    // 🚫 Bloqueio por dispositivo
    if (LIMITES.bloqueadoPorDispositivo) {
        toast('🔒 Ação bloqueada. Limite de dispositivos atingido. Libere um dispositivo nas Configurações.', 'error');
        return;
    }
    abrirModalCliente(clienteId);
}

async function excluirCliente(clienteId) {
    // 🚫 Bloqueio por dispositivo
    if (LIMITES.bloqueadoPorDispositivo) {
        toast('🔒 Ação bloqueada. Limite de dispositivos atingido. Libere um dispositivo nas Configurações.', 'error');
        return;
    }

    var cliente = clientes.find(function(c) { return c.id === clienteId; });
    var nomeCliente = cliente ? cliente.nome : 'este cliente';

    // ✅ CORREÇÃO: contar os pedidos do cliente ANTES de apagar
    var totalPedidos = 0;
    if (isOnline && supabaseClient) {
        try {
            var contagem = await supabaseClient
                .from('pedidos')
                .select('id', { count: 'exact', head: true })
                .eq('cliente_id', clienteId);
            totalPedidos = contagem.count || 0;
        } catch(e) { totalPedidos = 0; }
    } else {
        totalPedidos = pedidos.filter(function(p) { return p.cliente_id === clienteId; }).length;
    }

    var mensagem = 'Tem certeza que deseja excluir ' + nomeCliente + '?';
    if (totalPedidos > 0) {
        mensagem = '⚠️ ' + nomeCliente + ' tem ' + totalPedidos + ' pedido(s).\n\nExcluir o cliente APAGARÁ TAMBÉM esses pedidos e o histórico deles.\nEssa ação não pode ser desfeita.\n\nDeseja continuar?';
    }
    if (!confirm(mensagem)) return;

    if (isOnline && supabaseClient) {
        // ✅ CORREÇÃO: apagar na ordem certa (itens → pedidos → cliente)
        if (totalPedidos > 0) {
            var listaPedidos = await supabaseClient.from('pedidos').select('id').eq('cliente_id', clienteId);
            if (listaPedidos.data && listaPedidos.data.length > 0) {
                var idsPedidos = listaPedidos.data.map(function(p) { return p.id; });
                var delItens = await supabaseClient.from('pedido_itens').delete().in('pedido_id', idsPedidos);
                if (delItens.error) { toast('Erro ao apagar itens: ' + delItens.error.message, 'error'); return; }
                var delPedidos = await supabaseClient.from('pedidos').delete().in('id', idsPedidos);
                if (delPedidos.error) { toast('Erro ao apagar pedidos: ' + delPedidos.error.message, 'error'); return; }
            }
        }
        var result = await supabaseClient.from('clientes').delete().eq('id', clienteId);
        if (result.error) { toast('Erro: ' + result.error.message, 'error'); return; }
        await carregarDados();
    } else {
        clientes = clientes.filter(function(c) { return c.id !== clienteId; });
        pedidos = pedidos.filter(function(p) { return p.cliente_id !== clienteId; });
        salvarDadosLocais();
    }

    toast('✅ Cliente excluído!', 'success');
    mudarAba('clients');
}

async function salvarCliente(clienteId) {
    // 🚫 Bloqueio por dispositivo
    if (LIMITES.bloqueadoPorDispositivo) {
        toast('🔒 Ação bloqueada. Limite de dispositivos atingido. Libere um dispositivo nas Configurações.', 'error');
        return;
    }

    var nome = document.getElementById('cliente-nome').value.trim();
    if (!nome) { toast('Nome obrigatório', 'error'); return; }
    
    var clienteData = { 
        nome: nome, 
        telefone: document.getElementById('cliente-telefone').value.trim(), 
        endereco: document.getElementById('cliente-endereco').value.trim(),
        user_id: currentUser ? currentUser.id : 'local'
    };
    
    if (clienteId) {
        if (isOnline && supabaseClient) {
            var result = await supabaseClient.from('clientes').update(clienteData).eq('id', clienteId);
            if (result.error) { toast('Erro: ' + result.error.message, 'error'); return; }
            await carregarDados();
        } else {
            var idx = clientes.findIndex(function(c) { return c.id === clienteId; });
            if (idx >= 0) {
                clientes[idx] = Object.assign({}, clientes[idx], clienteData);
                salvarDadosLocais();
            }
        }
        toast('✅ Cliente atualizado!', 'success');
    } else {
        if (!verificarLimite('clientes')) return;
        clienteData.created_at = new Date().toISOString();
        if (isOnline && supabaseClient) {
            var result = await supabaseClient.from('clientes').insert(clienteData).select();
            if (result.error) { toast('Erro: ' + result.error.message, 'error'); return; }
            await carregarDados();
        } else {
            clienteData.id = 'local_' + Date.now();
            clientes.push(clienteData);
            salvarDadosLocais();
        }
        toast('✅ Cliente cadastrado!', 'success');
    }
    
    fecharModal();
    mudarAba('clients');
}

console.log('✅ Clients.js carregado (Modo Somente Leitura Ativo)');
