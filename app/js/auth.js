// ============ AUTENTICAÇÃO ============

function mostrarTelaSelecao() {
    document.getElementById('login-screen').style.display = 'flex';
    document.getElementById('app').style.display = 'none';
}

// ✅ CORREÇÃO: fecha o modal ANTES de voltar, senão a tela fica presa
function voltarAoInicio() {
    fecharModal();
    mostrarTelaSelecao();
}

// ====================================================================
// 🔐 ACESSO OFFLINE SEGURO (PIN + BIOMETRIA)
// A senha real NUNCA mais é gravada no navegador.
// No lugar, um PIN definido pelo usuário, guardado como hash SHA-256,
// e opcionalmente desbloqueio por Face ID / digital (WebAuthn).
// ====================================================================

function _bufParaB64(buf) {
    return btoa(String.fromCharCode.apply(null, new Uint8Array(buf)));
}
function _b64ParaBuf(b64) {
    return Uint8Array.from(atob(b64), function(c) { return c.charCodeAt(0); });
}

function lerPinOffline() {
    try {
        var raw = localStorage.getItem('kayla_offline_pin');
        if (!raw) return null;
        return JSON.parse(raw);
    } catch(e) { return null; }
}

// ✅ CORREÇÃO: retrato mínimo do usuário (id + e-mail) para o login offline
// sobreviver ao logout. Não contém senha nem token.
function lerUsuarioOffline() {
    try {
        var raw = localStorage.getItem('kayla_offline_user');
        return raw ? JSON.parse(raw) : null;
    } catch(e) { return null; }
}

async function _hashPin(pin, saltB64) {
    var dados = new TextEncoder().encode(saltB64 + ':' + pin);
    var buf = await crypto.subtle.digest('SHA-256', dados);
    return _bufParaB64(buf);
}

async function verificarPinOffline(pin, cfg) {
    try {
        var h = await _hashPin(pin, cfg.salt);
        return h === cfg.hash;
    } catch(e) { return false; }
}

function temBiometriaCadastrada() {
    return !!localStorage.getItem('kayla_webauthn_id');
}

async function biometriaDisponivel() {
    try {
        if (!window.PublicKeyCredential) return false;
        return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch(e) { return false; }
}

async function cadastrarBiometria(email) {
    try {
        if (!(await biometriaDisponivel())) return false;
        var challenge = crypto.getRandomValues(new Uint8Array(32));
        var userId = crypto.getRandomValues(new Uint8Array(16));
        var cred = await navigator.credentials.create({
            publicKey: {
                challenge: challenge,
                rp: { name: 'Kayla Venda Consignada' },
                user: { id: userId, name: email, displayName: email },
                pubKeyCredParams: [ { type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 } ],
                authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
                timeout: 60000
            }
        });
        if (!cred) return false;
        localStorage.setItem('kayla_webauthn_id', _bufParaB64(cred.rawId));
        return true;
    } catch(e) {
        console.warn('[OFFLINE] Biometria não cadastrada:', e);
        return false;
    }
}

async function desbloquearComBiometria() {
    try {
        var idB64 = localStorage.getItem('kayla_webauthn_id');
        if (!idB64 || !window.PublicKeyCredential) return false;
        var assertion = await navigator.credentials.get({
            publicKey: {
                challenge: crypto.getRandomValues(new Uint8Array(32)),
                allowCredentials: [ { type: 'public-key', id: _b64ParaBuf(idB64), transports: ['internal'] } ],
                userVerification: 'required',
                timeout: 60000
            }
        });
        return !!assertion;
    } catch(e) {
        console.warn('[OFFLINE] Biometria falhou:', e);
        return false;
    }
}

function entrarOffline(userOffline, lembrarMe) {
    currentUser = userOffline;
    if (lembrarMe) {
        localStorage.setItem('kayla_lembrar_me', 'true');
        localStorage.setItem('kayla_email', userOffline.email);
    }
    carregarDadosLocais();
    fecharModal();
    toast('Bem-vindo (Offline)!', 'success');
    mostrarApp();
    atualizarBadgePlano();
}

async function tentarLoginBiometria() {
    var userOffline = lerUsuarioOffline();
    if (!userOffline) { toast('Acesso offline não configurado neste aparelho', 'warning'); return; }
    toast('Confirme sua biometria...', 'warning');
    var ok = await desbloquearComBiometria();
    if (!ok) { toast('Biometria não confirmada. Use o PIN.', 'error'); return; }
    entrarOffline(userOffline, true);
}
window.tentarLoginBiometria = tentarLoginBiometria;

// ---- Tela de configuração do PIN (aparece 1x, no login online) ----
async function configurarAcessoOffline(email) {
    var bio = await biometriaDisponivel();
    var html = '<div class="modal-handle"></div>';
    html += '<div class="modal-title">🔐 Acesso Offline</div>';
    html += '<div class="modal-sub">Crie um PIN para entrar sem internet.<br>Sua senha real nunca fica neste aparelho.</div>';
    html += '<div class="form-group"><label class="form-label">PIN (4 a 6 números)</label><input class="form-input" id="pin-novo" type="password" inputmode="numeric" maxlength="6" placeholder="Ex: 1 2 3 4"></div>';
    html += '<div class="form-group"><label class="form-label">Repetir PIN</label><input class="form-input" id="pin-novo2" type="password" inputmode="numeric" maxlength="6" placeholder="Repita"></div>';
    if (bio) {
        html += '<div class="checkbox-group"><input type="checkbox" id="pin-bio" checked><label for="pin-bio" style="color:var(--text2);font-size:13px">Habilitar desbloqueio por digital / Face ID</label></div>';
    } else {
        html += '<div style="font-size:11px;color:var(--text3);margin-bottom:12px">Este aparelho/navegador não oferece biometria para sites. O PIN já resolve.</div>';
    }
    html += '<button class="btn btn-primary" onclick="salvarPinOffline()">💾 Salvar acesso offline</button>';
    html += '<button class="btn btn-outline" onclick="fecharModal()">Agora não</button>';
    document.getElementById('modal-body').innerHTML = html;
    document.getElementById('modal-overlay').classList.add('show');
    setTimeout(function() { var el = document.getElementById('pin-novo'); if (el) el.focus(); }, 100);
}

async function salvarPinOffline() {
    var p1 = (document.getElementById('pin-novo') || {}).value || '';
    var p2 = (document.getElementById('pin-novo2') || {}).value || '';
    if (!/^\d{4,6}$/.test(p1)) { toast('O PIN deve ter de 4 a 6 números', 'error'); return; }
    if (p1 !== p2) { toast('Os PINs não conferem', 'error'); return; }
    try {
        var salt = _bufParaB64(crypto.getRandomValues(new Uint8Array(16)));
        var hash = await _hashPin(p1, salt);
        localStorage.setItem('kayla_offline_pin', JSON.stringify({ email: currentUser.email, salt: salt, hash: hash }));
        // ✅ CORREÇÃO: guarda o retrato do usuário para o login offline pós-logout
        localStorage.setItem('kayla_offline_user', JSON.stringify({ id: currentUser.id, email: currentUser.email }));
        var bioOk = false;
        var chk = document.getElementById('pin-bio');
        if (chk && chk.checked) { bioOk = await cadastrarBiometria(currentUser.email); }
        fecharModal();
        toast(bioOk ? '✅ PIN e biometria ativados!' : '✅ PIN offline ativado!', 'success');
    } catch(e) {
        toast('Não foi possível salvar o PIN neste navegador', 'error');
    }
}
window.salvarPinOffline = salvarPinOffline;
// ====================================================================

function abrirLogin() {
    var offlineComPin = (!isOnline) && !!lerPinOffline();
    var html = '<div class="modal-handle"></div>';
    html += '<div class="modal-title">🔐 Login</div>';
    html += '<div class="modal-sub">' + (offlineComPin ? 'Modo offline: use seu PIN' : 'Digite suas credenciais') + '</div>';
    html += '<div class="form-group"><label class="form-label">E-mail</label><input class="form-input" id="email" type="email" placeholder="seu@email.com" onkeypress="if(event.key===\'Enter\'){event.preventDefault();fazerLogin();}"></div>';
    html += '<div class="form-group"><label class="form-label">' + (offlineComPin ? 'PIN offline' : 'Senha') + '</label><input class="form-input" id="senha" type="password" ' + (offlineComPin ? 'inputmode="numeric" maxlength="6" placeholder="Seu PIN de 4 a 6 números"' : 'placeholder="Mínimo 6 caracteres"') + ' onkeypress="if(event.key===\'Enter\'){event.preventDefault();fazerLogin();}"></div>';
    html += '<div class="checkbox-group"><input type="checkbox" id="lembrar-me"><label for="lembrar-me" style="color:var(--text2);font-size:13px">Lembrar de mim</label></div>';
    if (offlineComPin && temBiometriaCadastrada()) {
        html += '<button class="btn btn-green" style="margin-bottom:10px" onclick="tentarLoginBiometria()">🔓 Desbloquear com digital / Face ID</button>';
    }
    html += '<div style="text-align:right;margin-bottom:12px"><button class="btn btn-sm btn-outline" onclick="recuperarSenha()" style="width:auto;padding:6px 12px;font-size:11px">🔑 Esqueci a senha</button></div>';
    html += '<button id="btn-fazer-login" class="btn btn-primary" onclick="fazerLogin()">Entrar</button>';
    html += '<button class="btn btn-outline" onclick="fecharModal()">Cancelar</button>';
    html += '<div style="text-align:center;margin-top:12px;font-size:11px;color:var(--text3)">Ao entrar você concorda com a <a href="/privacidade.html" target="_blank" rel="noopener" style="color:var(--accent)">Política de Privacidade</a></div>';
    document.getElementById('modal-body').innerHTML = html;
    document.getElementById('modal-overlay').classList.add('show');
    setTimeout(function() { document.getElementById('email').focus(); }, 100);
}

function abrirCadastro() {
    var html = '<div class="modal-handle"></div>';
    html += '<div class="modal-title">📝 Criar Conta</div>';
    html += '<div class="modal-sub">Preencha seus dados</div>';
    html += '<div class="form-group"><label class="form-label">Nome</label><input class="form-input" id="cadastro-nome" placeholder="Seu nome"></div>';
    html += '<div class="form-group"><label class="form-label">E-mail</label><input class="form-input" id="cadastro-email" type="email" placeholder="seu@email.com"></div>';
    html += '<div class="form-group"><label class="form-label">Senha</label><input class="form-input" id="cadastro-senha" type="password" placeholder="Mínimo 6 caracteres"></div>';
    html += '<div class="form-group"><label class="form-label">Confirmar Senha</label><input class="form-input" id="cadastro-senha2" type="password" placeholder="Repita a senha"></div>';
    html += '<button class="btn btn-primary" onclick="fazerCadastro()">Cadastrar</button>';
    html += '<button class="btn btn-outline" onclick="abrirLogin()">Já tenho conta</button>';
    html += '<button class="btn btn-outline" onclick="voltarAoInicio()">Voltar</button>';
    html += '<div style="text-align:center;margin-top:12px;font-size:11px;color:var(--text3)">Ao criar conta você concorda com a <a href="/privacidade.html" target="_blank" rel="noopener" style="color:var(--accent)">Política de Privacidade</a></div>';
    document.getElementById('modal-body').innerHTML = html;
    document.getElementById('modal-overlay').classList.add('show');
}

async function verificarSessao() {
    // ✅ CORREÇÃO DE SEGURANÇA: apaga qualquer senha antiga gravada por versões anteriores
    localStorage.removeItem('kayla_senha_hash');

    var lembrarMe = localStorage.getItem('kayla_lembrar_me');
    
    if (lembrarMe === 'true') {
        var emailSalvo = localStorage.getItem('kayla_email');
        var userSalvo = localStorage.getItem('kayla_user');
        
        if (userSalvo) {
            try {
                currentUser = JSON.parse(userSalvo);
            } catch(e) {
                currentUser = { email: emailSalvo, id: 'local' };
            }
            
            if (isOnline && supabaseClient) {
                try {
                    await carregarDados();
                    await verificarStatusPro();
                    
                    if (typeof verificarRetornoPagamento === 'function') {
                        verificarRetornoPagamento();
                    }
                } catch(e) {
                    console.warn('Falha ao sincronizar, usando dados locais');
                }
            } else {
                carregarDadosLocais();
            }
            
            mostrarApp();
            return;
        }
    }
    
    mostrarTelaSelecao();
}

async function fazerLogin() {
    var email = document.getElementById('email').value.trim();
    var senha = document.getElementById('senha').value;
    var lembrarMe = document.getElementById('lembrar-me').checked;
    
    if (!email || !senha) { 
        toast('Preencha e-mail e ' + (isOnline ? 'senha' : 'PIN'), 'error');
        return;
    }
    
    var btn = document.querySelector('.modal-content button[onclick="fazerLogin()"]');
    if (!btn) {
        btn = document.querySelector('button[onclick="fazerLogin()"]');
    }
    if (btn && btn.disabled) return;
    
    var textoOriginal = btn ? btn.innerText : 'Entrar';
    if (btn) {
        btn.innerText = 'Entrando...';
        btn.disabled = true;
    }
    
    console.log('[AUTH] Tentando login - Email:', email, 'Online:', isOnline);
    
    // ✅ CORREÇÃO: o login offline usa o retrato salvo com o PIN, não a sessão
    var userOfflineSalvo = lerUsuarioOffline();
    
    // ---- OFFLINE: valida contra o PIN (hash), nunca contra a senha ----
    if (!isOnline && userOfflineSalvo && userOfflineSalvo.email === email) {
        console.log('[AUTH] Login OFFLINE detectado');
        try {
            var cfg = lerPinOffline();
            if (!cfg || cfg.email !== email) {
                toast('Acesso offline não configurado para este e-mail.\nConecte-se uma vez para criar o PIN.', 'warning');
                if (btn) { btn.innerText = textoOriginal; btn.disabled = false; }
                return;
            }
            var pinOk = await verificarPinOffline(senha, cfg);
            if (!pinOk) {
                toast('PIN incorreto', 'error');
                if (btn) { btn.innerText = textoOriginal; btn.disabled = false; }
                return;
            }
            entrarOffline(userOfflineSalvo, lembrarMe);
            console.log('[AUTH] Login OFFLINE sucesso (PIN)');
            if (btn) { btn.innerText = textoOriginal; btn.disabled = false; }
            return;
        } catch(e) {
            console.error('[AUTH] Erro ao fazer login offline:', e);
            toast('Erro ao carregar sessão offline', 'error');
            if (btn) { btn.innerText = textoOriginal; btn.disabled = false; }
            return;
        }
    }
    
    // ONLINE: Tenta login no Supabase
    if (supabaseClient && isOnline) {
        console.log('[AUTH] Login ONLINE via Supabase');
        try {
            var result = await supabaseClient.auth.signInWithPassword({ 
                email: email, 
                password: senha 
            });
            console.log('[AUTH] Resultado Supabase:', result);
            
            if (result.error) {
                var errorMsg = result.error.message || 'Erro desconhecido';
                
                if (errorMsg.toLowerCase().includes('invalid login credentials') || 
                    errorMsg.toLowerCase().includes('bad request')) {
                    confirmar(
                        'E-mail não encontrado', 
                        'O e-mail "' + email + '" não está cadastrado no sistema.\n\nDeseja criar uma nova conta com este e-mail?', 
                        function(querCriar) {
                            if (querCriar) {
                                abrirCadastroComEmail(email);
                            }
                        }
                    );
                } else if (errorMsg.toLowerCase().includes('email not confirmed')) {
                    toast('Confirme seu e-mail antes de entrar', 'warning');
                } else {
                    toast('Erro: ' + errorMsg, 'error');
                }
                console.error('[AUTH] Erro login:', result.error);
                if (btn) { btn.innerText = textoOriginal; btn.disabled = false; }
                return;
            }
            
            if (result.data && result.data.user) {
                await loginSucesso(result.data.user, senha, lembrarMe);
            } else {
                toast('Erro ao fazer login', 'error');
            }
        } catch(error) {
            console.error('[AUTH] Exceção no login:', error);
            if (userOfflineSalvo && userOfflineSalvo.email === email) {
                console.log('[AUTH] Falha online, tentando offline...');
                toast('Sem conexão. Tentando login offline...', 'warning');
                try {
                    entrarOffline(userOfflineSalvo, lembrarMe);
                } catch(e) {
                    console.error('[AUTH] Erro no fallback offline:', e);
                    toast('Erro ao carregar sessão offline', 'error');
                }
            } else {
                toast('Erro de conexão: ' + error.message, 'error');
            }
        } finally {
            if (btn) {
                btn.innerText = textoOriginal;
                btn.disabled = false;
            }
        }
    } else {
        if (!isOnline) {
            toast('Sem conexão com a internet', 'warning');
        } else {
            toast('Serviço de autenticação indisponível', 'error');
        }
        if (btn) { btn.innerText = textoOriginal; btn.disabled = false; }
    }
}

// ✅ Abre o cadastro com o email já preenchido
function abrirCadastroComEmail(emailPreenchido) {
    var html = '<div class="modal-handle"></div>';
    html += '<div class="modal-title">📝 Criar Conta</div>';
    html += '<div class="modal-sub">Preencha seus dados</div>';
    html += '<div class="form-group"><label class="form-label">Nome *</label><input class="form-input" id="cadastro-nome" placeholder="Seu nome completo" onkeypress="if(event.key===\'Enter\')document.getElementById(\'cadastro-email\').focus()"></div>';
    html += '<div class="form-group"><label class="form-label">E-mail *</label><input class="form-input" id="cadastro-email" type="email" value="' + emailPreenchido + '" placeholder="seu@email.com" onkeypress="if(event.key===\'Enter\')document.getElementById(\'cadastro-senha\').focus()"></div>';
    html += '<div class="form-group"><label class="form-label">Senha *</label><input class="form-input" id="cadastro-senha" type="password" placeholder="Mínimo 6 caracteres" onkeypress="if(event.key===\'Enter\')document.getElementById(\'cadastro-senha2\').focus()"></div>';
    html += '<div class="form-group"><label class="form-label">Confirmar Senha *</label><input class="form-input" id="cadastro-senha2" type="password" placeholder="Repita a senha" onkeypress="if(event.key===\'Enter\')fazerCadastro()"></div>';
    html += '<div style="background:var(--bg3);padding:12px;border-radius:8px;margin-bottom:16px;font-size:12px;color:var(--text2)">💡 Dica: Use uma senha forte com pelo menos 6 caracteres</div>';
    html += '<button class="btn btn-primary" onclick="fazerCadastro()">✅ Criar Conta</button>';
    html += '<button class="btn btn-outline" onclick="abrirLogin()">Já tenho conta</button>';
    html += '<button class="btn btn-outline" onclick="voltarAoInicio()">Voltar</button>';
    html += '<div style="text-align:center;margin-top:12px;font-size:11px;color:var(--text3)">Ao criar conta você concorda com a <a href="/privacidade.html" target="_blank" rel="noopener" style="color:var(--accent)">Política de Privacidade</a></div>';
    document.getElementById('modal-body').innerHTML = html;
    document.getElementById('modal-overlay').classList.add('show');
    setTimeout(function() { document.getElementById('cadastro-nome').focus(); }, 100);
}

async function loginSucesso(user, senha, lembrarMe) {
    console.log('[AUTH] Login sucesso:', user.email);
    
    currentUser = user;
    
    try {
        localStorage.setItem('kayla_user', JSON.stringify(user));
        localStorage.setItem('kayla_email', user.email);
        // ✅ A senha NÃO é mais gravada no navegador (antes: btoa(senha))
        if (lembrarMe) {
            localStorage.setItem('kayla_lembrar_me', 'true');
        }
        console.log('[AUTH] Sessão salva no localStorage');
    } catch(e) {
        console.error('[AUTH] Erro ao salvar sessão:', e);
    }
    
    if (isOnline && supabaseClient) {
        await carregarDados();
    } else {
        carregarDadosLocais();
    }

    await verificarStatusPro();
    
    if (isOnline && supabaseClient && typeof registrarDispositivoAtual === 'function') {
        try {
            await registrarDispositivoAtual();
            await verificarStatusPro();
        } catch(e) {
            console.warn('[AUTH] Erro ao registrar dispositivo:', e);
        }
    }
    
    fecharModal();
    toast('Bem-vindo!', 'success');
    mostrarApp();
    atualizarBadgePlano();
    
    // ✅ Oferece configurar o acesso offline (1x por conta/aparelho)
    var cfg = lerPinOffline();
    if (isOnline && lembrarMe && (!cfg || cfg.email !== user.email)) {
        setTimeout(function() { configurarAcessoOffline(user.email); }, 1200);
    }
    
    setTimeout(function() {
        if (typeof verificarRetornoPagamento === 'function') {
            verificarRetornoPagamento();
        }
    }, 1000);
    
    console.log('[AUTH] Login completo!');
}

async function fazerLogout() {
    console.log('[AUTH] Logout iniciado');
    currentUser = null;

    if (supabaseClient && isOnline) {
        try {
            await supabaseClient.auth.signOut();
        } catch(e) {
            console.warn('[AUTH] Erro ao fazer logout no Supabase:', e);
        }
    }

    localStorage.removeItem('kayla_lembrar_me');
    localStorage.removeItem('kayla_email');
    localStorage.removeItem('kayla_user');
    localStorage.removeItem('kayla_senha_hash');
    localStorage.removeItem('perfilAcesso');
    // Nota: kayla_offline_pin, kayla_offline_user e kayla_webauthn_id ficam,
    // para o mesmo usuário conseguir voltar estando offline.

    if (typeof resetarStatusLocal === 'function') {
        resetarStatusLocal();
    } else {
        localStorage.removeItem('kayla_pro');
        localStorage.removeItem('kayla_pro_key');
        localStorage.removeItem('kayla_pro_expires');
        localStorage.removeItem('kayla_pro_devices');
    }

    clienteAtual = null;
    pedidoItens = [];

    toast('Logout realizado', 'success');
    document.getElementById('login-screen').style.display = 'flex';
    document.getElementById('app').style.display = 'none';
    console.log('[AUTH] Logout completo');
}

async function carregarDados() {
    if (!currentUser) return;
    if (isOnline && supabaseClient) {
        try {
            var userId = currentUser.id;
            async function buscarTudo(tabela, ordem) {
                var todos = [], page = 0, tam = 1000;
                while (true) {
                    var r = await supabaseClient
                        .from(tabela)
                        .select('*')
                        .eq('user_id', userId)
                        .order(ordem.col, { ascending: ordem.asc })
                        .range(page * tam, (page + 1) * tam - 1);
                    if (r.error) { console.error('Erro ' + tabela + ':', r.error); break; }
                    var dados = r.data || [];
                    todos = todos.concat(dados);
                    if (dados.length < tam) break;
                    page++;
                }
                return todos;
            }
            clientes = await buscarTudo('clientes', { col: 'nome', asc: true });
            produtos = await buscarTudo('produtos', { col: 'nome', asc: true });
            pedidos  = await buscarTudo('pedidos',  { col: 'created_at', asc: false });
            salvarDadosLocais();
            lastSync = new Date().toISOString();
            localStorage.setItem('kayla_last_sync', lastSync);
        } catch(e) {
            console.error('Erro ao sincronizar:', e);
            carregarDadosLocais();
        }
    } else {
        carregarDadosLocais();
    }
}

async function sincronizarDados() {
    if (!isOnline || !currentUser) return;
    toast('🔄 Sincronizando...', 'warning');
    await carregarDados();
    toast('✅ Dados sincronizados!', 'success');
}

// ============ RECUPERAÇÃO DE SENHA ============

function recuperarSenha() {
    var email = document.getElementById('email').value.trim();
    
    if (!email) {
        toast('Digite seu e-mail', 'warning');
        document.getElementById('email').focus();
        return;
    }
    
    var emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
        toast('E-mail inválido', 'error');
        return;
    }
    
    confirmar('Recuperar Senha', 'Será enviado um link de recuperação para:\n\n' + email + '\n\nDeseja continuar?', function(confirmed) {
        if (!confirmed) return;
        
        (async function() {
            try {
                if (supabaseClient) {
                    var result = await supabaseClient.auth.resetPasswordForEmail(email, {
                        redirectTo: window.location.origin + '/app/reset-password.html'
                    });
                    if (result.error) {
                        toast('Erro: ' + result.error.message, 'error');
                    } else {
                        toast('✅ E-mail de recuperação enviado!\n\nVerifique sua caixa de entrada e spam.', 'success');
                        fecharModal();
                    }
                } else {
                    toast('⚠️ Modo offline\n\nEm produção, o e-mail seria enviado para: ' + email, 'warning');
                }
            } catch(e) {
                toast('Erro de conexão: ' + e.message, 'error');
                console.error('Erro na recuperação:', e);
            }
        })();
    });
}

console.log('✅ Auth.js carregado (PIN offline + biometria + senha fora do navegador)');

// ============ FUNÇÕES DE EXCLUSÃO DE DADOS E CONTA ============

async function apagarDadosUsuario() {
    if (!currentUser) return;
    confirmar('⚠️ APAGAR TUDO (1/2)', 'Isso excluirá PERMANENTEMENTE todos os seus clientes, produtos e pedidos. Esta ação não pode ser desfeita. Deseja continuar?', function(confirmed) {
        if (!confirmed) return;
        setTimeout(function() {
            confirmar('🚨 CONFIRMAÇÃO FINAL (2/2)', 'VOCÊ TEM CERTEZA? Todos os seus dados de vendas, clientes e estoque serão perdidos para sempre.', async function(finalConfirmed) {
                if (!finalConfirmed) return;
                toast('⏳ Apagando dados...', 'warning');
                try {
                    if (isOnline && supabaseClient) {
                        await supabaseClient.from('clientes').delete().eq('user_id', currentUser.id);
                        await supabaseClient.from('produtos').delete().eq('user_id', currentUser.id);
                        await supabaseClient.from('pedidos').delete().eq('user_id', currentUser.id);
                    }
                    clientes = []; produtos = []; pedidos = [];
                    salvarDadosLocais();
                    toast('✅ Todos os dados foram apagados.', 'success');
                    if (typeof mudarAba === 'function') mudarAba('settings');
                } catch(e) {
                    toast('❌ Erro ao apagar dados.', 'error');
                }
            });
        }, 500);
    });
}

async function excluirContaUsuario() {
    if (!currentUser) return;
    confirmar('🚫 EXCLUIR CONTA (1/2)', 'ATENÇÃO: Sua conta e todos os seus dados serão excluídos permanentemente. Se você tem uma assinatura PRO, ela será perdida. Deseja realmente excluir sua conta?', function(confirmed) {
        if (!confirmed) return;
        setTimeout(function() {
            confirmar('🚨 EXCLUSÃO PERMANENTE (2/2)', 'ÚLTIMO AVISO: Esta ação é IRREVERSÍVEL. Você perderá seu acesso e sua assinatura imediatamente. Confirmar exclusão definitiva?', async function(finalConfirmed) {
                if (!finalConfirmed) return;
                toast('⏳ Excluindo conta...', 'warning');
                try {
                    if (isOnline && supabaseClient) {
                        var userId = currentUser.id;
                        try {
                            var response = await fetch(SUPABASE_EDGE_URL + '/delete-user', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + SUPABASE_KEY },
                                body: JSON.stringify({ user_id: userId, clean_all_data: true })
                            });
                            if (!response.ok) {
                                await Promise.allSettled([
                                    supabaseClient.from('clientes').delete().eq('user_id', userId),
                                    supabaseClient.from('produtos').delete().eq('user_id', userId),
                                    supabaseClient.from('pedidos').delete().eq('user_id', userId),
                                    supabaseClient.from('pedido_itens').delete().eq('user_id', userId)
                                ]);
                            }
                        } catch(e2) { console.error('Erro ao chamar Edge Function delete-user:', e2); }
                        await supabaseClient.auth.signOut();
                    }
                    localStorage.clear();
                    toast('✅ Conta excluída com sucesso.', 'success');
                    setTimeout(function() { window.location.reload(); }, 1500);
                } catch(e) {
                    console.error('Erro crítico na exclusão:', e);
                    toast('❌ Erro ao excluir conta.', 'error');
                }
            });
        }, 500);
    });
}
