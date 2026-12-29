(function () {
  'use strict';
  /* ---------- utilidades ---------- */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var fmt = new Intl.NumberFormat('pt-BR');
  var n = function (v) { return fmt.format(Number(v) || 0); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ico = function (id) { return '<svg class="i"><use href="#i-' + id + '"/></svg>'; };
  var GEM = '<img class="vb" src="vb.png" alt="V-Bucks" width="18" height="18">';
  function load(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }

  /* ---------- dados (mesmas chaves e formato do aplicativo) ---------- */
  var KC = 'vbucks_contas_v1', KL = 'vbucks_logins_v1', KD = 'vbucks_web_dias', KU = 'vbucks_web_ui';
  var BONUS = 100, MAX_MIS = 3;
  var contas = load(KC, []), logins = load(KL, {}), dias = load(KD, {});
  var ui = Object.assign({ pg: 'contas', busca: '', filtro: 'todas', ordem: 'manual', abertos: {} }, load(KU, {}));
  var aplicando = false;

  function migra(c) {
    c.missoes = Math.min(MAX_MIS, Math.max(0, Math.round(+c.missoes) || 0));
    c.nivel = Math.max(0, Math.min(999, Math.round(+c.nivel) || 0));
    if (!Array.isArray(c.metas)) c.metas = [];
    c.metas.forEach(function (m, i) { if (!m.id) m.id = Date.now() + i; });
    return c;
  }
  contas = contas.map(migra);

  var sujo = {}, tSalvar = null;
  function salvar(k) {
    sujo[k] = 1;
    if (!tSalvar) tSalvar = setTimeout(function () {
      tSalvar = null;
      if (sujo.c) put(KC, contas);
      if (sujo.l) put(KL, logins);
      if (sujo.d) put(KD, dias);
      sujo = {};
      if (!aplicando && window.Nuvem) Nuvem.agendar();
    }, 200);
  }
  function salvarUI() { put(KU, ui); }

  function diaKey() { return new Date().toISOString().slice(0, 10); }
  function diasAte(data) {
    if (!data) return null;
    var p = data.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]), h = new Date(); h.setHours(0, 0, 0, 0);
    return Math.round((d - h) / 86400000);
  }
  function fmtData(d) { if (!d) return '—'; var p = d.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function porId(id) { for (var i = 0; i < contas.length; i++) if (String(contas[i].id) === String(id)) return contas[i]; return null; }
  function entrou(id) { var d = logins[diaKey()]; return !!(d && d[id]); }
  function feitas() { var k = 0; for (var i = 0; i < contas.length; i++) if (entrou(contas[i].id)) k++; return k; }
  function mis(c) { return Math.min(MAX_MIS, Math.max(0, +c.missoes || 0)); }

  function logMov(c, d, motivo) {
    if (!d) return;
    c.hist = c.hist || []; c.hist.push({ t: Date.now(), d: d, m: motivo });
    if (c.hist.length > 40) c.hist = c.hist.slice(-40);
  }
  function avaliar(c) {
    var total = +c.vbucks || 0, gasto = 0;
    var ord = (c.metas || []).slice().sort(function (a, b) { if (!a.data && !b.data) return 0; if (!a.data) return 1; if (!b.data) return -1; return a.data < b.data ? -1 : 1; });
    return ord.map(function (m) {
      var dd = diasAte(m.data), preco = +m.preco || 0, r = { m: m, dd: dd, preco: preco };
      if (dd != null && dd < 0) { r.st = 'saiu'; return r; }
      gasto += preco; r.acum = gasto;
      r.prev = total + (dd != null && dd > 0 ? dd * (+c.dia || 0) : 0);
      if (preco > 0 && total >= gasto) r.st = 'ja';
      else if (r.prev >= gasto) r.st = 'ok';
      else { r.st = 'no'; r.falta = gasto - r.prev; }
      return r;
    });
  }
  function previsao(c) {
    var dd = null;
    (c.metas || []).forEach(function (m) { var d = diasAte(m.data); if (d != null && d > 0 && (dd == null || d > dd)) dd = d; });
    return (+c.vbucks || 0) + (dd ? dd * (+c.dia || 0) : 0);
  }
  function diasMin(c) {
    var dd = null;
    (c.metas || []).forEach(function (m) { var d = diasAte(m.data); if (d != null && d >= 0 && (dd == null || d < dd)) dd = d; });
    return dd;
  }
  function sequencia(id) {
    var s = 0, d = new Date();
    if (!entrou(id)) d.setUTCDate(d.getUTCDate() - 1);
    for (; ;) { var k = d.toISOString().slice(0, 10); if (logins[k] && logins[k][id]) { s++; d.setUTCDate(d.getUTCDate() - 1); } else break; }
    return s;
  }
  /* dias seguidos em que TODAS as contas entraram (o mesmo número do aplicativo) */
  function sequenciaGeral() {
    if (!contas.length) return 0;
    var s = 0, d = new Date();
    var todos = function (k) { var l = logins[k]; return !!l && contas.every(function (c) { return l[c.id]; }); };
    if (!todos(d.toISOString().slice(0, 10))) d.setUTCDate(d.getUTCDate() - 1);
    for (; ;) { var k = d.toISOString().slice(0, 10); if (todos(k)) { s++; d.setUTCDate(d.getUTCDate() - 1); } else break; }
    return s;
  }
  var CORES = ['#3da0ff', '#f5a623', '#b45cf0', '#22c55e', '#e5484d', '#14b8a6', '#ec4899', '#6366f1'];
  function cor(c) { var k = contas.indexOf(c); return CORES[(k < 0 ? 0 : k) % CORES.length]; }
  function sigla(c) {
    var u = String(c.user || '?'), m = u.match(/(\d+)$/);
    var ts = u.split(/[^A-Za-z0-9]+/).filter(function (t) { return t && !/^\d+$/.test(t); }).sort(function (a, b) { return b.length - a.length; });
    return ((ts[0] || u).charAt(0).toUpperCase()) + (m && m[1].length <= 2 ? m[1] : '');
  }

  /* ---------- ações sobre os dados ---------- */
  function ajustar(c, delta, motivo) {
    var antes = +c.vbucks || 0;
    c.vbucks = Math.max(0, antes + delta);
    logMov(c, c.vbucks - antes, motivo);
  }
  function toggleLogin(c, ligar) {
    var k = diaKey(); logins[k] = logins[k] || {};
    var atual = logins[k][c.id];
    if (ligar === undefined) ligar = !atual;
    if (ligar === !!atual) return;
    var antes = +c.vbucks || 0;
    if (ligar) {
      var m0 = mis(c), somou = m0 < MAX_MIS;
      c.vbucks = antes + BONUS; logMov(c, BONUS, 'Login diário');
      c.missoes = Math.min(MAX_MIS, m0 + 1);
      logins[k][c.id] = somou ? 1 : 2;
    } else {
      c.vbucks = Math.max(0, antes - BONUS); logMov(c, c.vbucks - antes, 'Login desfeito');
      if (atual !== 2) c.missoes = Math.max(0, mis(c) - 1);
      delete logins[k][c.id];
    }
    salvar('c'); salvar('l');
  }

  /* ---------- desenho ---------- */
  var raf = 0, desenhando = false;
  function pedir() { if (!raf) raf = requestAnimationFrame(desenhar); }
  function desenhar() {
    raf = 0;
    if (document.documentElement.dataset.logado !== '1') return;
    desenharCabecalho();
    if (ui.pg === 'contas') desenharContas();
    else if (ui.pg === 'login') desenharLogin();
    else desenharMissoes();
  }
  function desenharCabecalho() {
    var f = contas.length - feitas(), b = $('#bLogin');
    b.hidden = !f; b.textContent = f;
    $$('.nav button').forEach(function (x) { if (x.dataset.pg === ui.pg) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
    ['contas', 'login', 'missoes'].forEach(function (p) { $('#pg-' + p).hidden = p !== ui.pg; });
  }

  function stat(t, v, s, cls) { return '<div class="stat ' + (cls || '') + '"><div class="t">' + t + '</div><div class="v num">' + v + '</div><div class="s">' + (s || '') + '</div></div>'; }
  function desenharContas() {
    var tt = 0, tp = 0, obj = 0, mt = 0, alerta = 0, sg = sequenciaGeral();
    contas.forEach(function (c) { tt += +c.vbucks || 0; tp += previsao(c); mt += mis(c); if (mis(c) >= MAX_MIS) alerta++; avaliar(c).forEach(function (r) { if (r.st !== 'saiu') obj += r.preco; }); });
    var f = feitas(), pend = contas.length - f;
    var lbl = new Date(diaKey() + 'T12:00:00Z').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    $('#hoje').textContent = lbl.charAt(0).toUpperCase() + lbl.slice(1) + ' · ' + contas.length + (contas.length === 1 ? ' conta' : ' contas');
    html('#stats',
      stat('V-Bucks total', GEM + n(tt), contas.length + (contas.length === 1 ? ' conta' : ' contas')) +
      stat('Previsão total', GEM + n(tp), 'até a saída dos objetivos') +
      stat('Login de hoje', f + '/' + contas.length, (pend ? pend + (pend === 1 ? ' pendente' : ' pendentes') + ' · reinicia em <span class="tim">' + timer() + '</span>' : 'Tudo certo por hoje') + (sg ? '<br>Sequência de ' + sg + (sg === 1 ? ' dia' : ' dias') + ' com todas as contas' : ''), pend ? 'warn' : 'ok') +
      stat('Missões acumuladas', mt, alerta ? alerta + (alerta === 1 ? ' conta' : ' contas') + ' no máximo (' + MAX_MIS + ')' : 'Máximo de ' + MAX_MIS + ' por conta', alerta ? 'no' : ''));
    var dif = tp - obj, pct = obj > 0 ? Math.min(100, Math.round(tp / obj * 100)) : 0, cmp = $('#cmp');
    cmp.className = 'cmp' + (obj > 0 ? (dif >= 0 ? ' ok' : ' no') : '');
    html('#cmp', '<div><div class="k">Objetivos</div><div class="big num">' + GEM + n(obj) + '</div></div>' +
      '<div>' + (obj > 0 ? '<div class="bar"><i style="width:' + pct + '%"></i></div><div class="mut" style="margin-top:6px;font-size:12px">' + pct + '% coberto pela previsão</div>' : '<div class="mut">Adicione skins como objetivo nas contas para comparar com a previsão.</div>') + '</div>' +
      '<div style="text-align:right"><div class="k">Previsão</div><div class="big num" style="justify-content:flex-end">' + GEM + n(tp) + '</div>' + (obj > 0 ? '<div class="res">' + (dif >= 0 ? 'Sobram ' + n(dif) : 'Faltam ' + n(-dif)) + '</div>' : '') + '</div>');
    // filtros
    $$('#filtros .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.f === ui.filtro)); });
    var q = ui.busca.trim().toLowerCase();
    var lista = contas.filter(function (c) {
      if (ui.filtro === 'pend' && entrou(c.id)) return false;
      if (ui.filtro === 'mis' && !mis(c)) return false;
      if (q && (c.user + ' ' + (c.mail || '') + ' ' + (c.tag || '')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var o = ui.ordem;
    if (o === 'vb') lista.sort(function (a, b) { return (+b.vbucks || 0) - (+a.vbucks || 0); });
    else if (o === 'nivel') lista.sort(function (a, b) { return (+b.nivel || 0) - (+a.nivel || 0); });
    else if (o === 'nome') lista.sort(function (a, b) { return String(a.user).localeCompare(String(b.user)); });
    else if (o === 'mis') lista.sort(function (a, b) { return mis(b) - mis(a); });
    var manual = o === 'manual' && !q && ui.filtro === 'todas';
    $('#ordem').value = o;
    if (!contas.length) vazioHtml(stLista, $('#lista'), '<div class="vazio"><b>Nenhuma conta ainda</b>Toque em “Nova conta” para cadastrar a primeira, ou entre com a conta do aplicativo para trazer as que já existem.</div>');
    else if (!lista.length) vazioHtml(stLista, $('#lista'), '<div class="vazio"><b>Nada encontrado</b>Ajuste a busca ou os filtros.</div>');
    else recon(stLista, $('#lista'), lista, function (c) { return linha(c, manual); });
  }

  function linha(c, manual) {
    var ent = entrou(c.id), ab = !!ui.abertos[c.id], m = mis(c), dd = diasMin(c);
    var s = '<article class="row" data-id="' + c.id + '"><div class="cols"' + (manual ? ' draggable="true"' : '') + '>' +
      '<div class="handle" title="' + (manual ? 'Arraste para reordenar' : '') + '">' + (manual ? '⋮⋮' : '') + '</div>' +
      '<div class="c-nome nome"><span class="av" style="background:' + cor(c) + '">' + esc(sigla(c)) + '</span><div class="tx"><b>' + esc(c.user) + (c.tag ? '<span class="tag">' + esc(c.tag) + '</span>' : '') + '</b><small>' + esc(c.mail || 'sem e-mail') + '</small></div></div>' +
      '<div class="c-niv lv">' + (c.nivel ? 'NV ' + c.nivel : '<span class="mut">—</span>') + '</div>' +
      '<div class="c-vb vbv num">' + GEM + n(c.vbucks) + '</div>' +
      '<div class="c-prev num mut">' + GEM + n(previsao(c)) + '</div>' +
      '<div class="c-dias num mut" title="Dias até o objetivo mais próximo">' + (dd == null ? '—' : dd + ' d') + '</div>' +
      '<div class="c-mis mis' + (m >= MAX_MIS ? ' max' : '') + '"><button class="btn sm ic gh" data-a="mis" data-d="-1" title="Fiz uma missão"' + (m <= 0 ? ' disabled' : '') + '>' + ico('minus') + '</button><b class="num">' + m + '</b><button class="btn sm ic gh" data-a="mis" data-d="1" title="Mais uma missão"' + (m >= MAX_MIS ? ' disabled' : '') + '>' + ico('plus') + '</button></div>' +
      '<div class="c-login"><button class="st ' + (ent ? 'ok' : 'no') + '" data-a="login" title="' + (ent ? 'Desfazer o login de hoje' : 'Confirmar o login de hoje (+100 V-Bucks)') + '">' + ico(ent ? 'check' : 'x') + (ent ? 'Entrei' : 'Pendente') + '</button></div>' +
      '<div class="c-acts acts"><button class="btn sm ic gh" data-a="edit" title="Editar">' + ico('edit') + '</button><button class="btn sm ic gh" data-a="del" title="Excluir">' + ico('trash') + '</button><button class="btn sm ic gh" data-a="exp" aria-expanded="' + ab + '" title="Detalhes">' + ico(ab ? 'up' : 'down') + '</button></div>' +
      '</div>';
    if (ab) s += detalhes(c);
    return s + '</article>';
  }

  function detalhes(c) {
    var q = [50, 100, 150, 200, 500], v = +c.vbucks || 0;
    var mets = avaliar(c).map(function (r) {
      var st = { ja: ['ok', 'Já dá'], ok: ['ok', 'Dá tempo'], no: ['no', 'Não dá'], saiu: ['wait', 'Já saiu'] }[r.st];
      var pct = r.preco > 0 ? Math.min(100, Math.round((r.prev || v) / (r.acum || r.preco) * 100)) : 0;
      var det = r.st === 'saiu' ? 'Saiu em ' + fmtData(r.m.data) : r.st === 'ja' ? 'V-Bucks suficientes' : r.st === 'ok' ? 'Sobram ' + n(r.prev - r.acum) : 'Faltam ' + n(r.falta);
      return '<div class="meta"><div class="l"><span>' + esc(r.m.nome || 'Skin') + ' · ' + n(r.preco) + '</span><span class="pill ' + st[0] + '">' + st[1] + '</span></div><small>Sai em ' + fmtData(r.m.data) + (r.dd != null && r.dd >= 0 ? ' (' + r.dd + ' d)' : '') + ' · ' + det + '</small>' + (r.st === 'saiu' ? '' : '<div class="bar" style="margin-top:6px"><i style="width:' + pct + '%"></i></div>') + '</div>';
    }).join('') || '<div class="mut">Sem objetivos. Use “Editar” para adicionar skins que você quer.</div>';
    var hist = (c.hist || []).slice(-12).reverse().map(function (x) {
      var dt = new Date(x.t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
      return '<div><b class="num ' + (x.d >= 0 ? 'p' : 'n') + '">' + (x.d >= 0 ? '+' : '−') + n(Math.abs(x.d)) + '</b><span class="mut">' + esc(x.m) + ' · ' + dt + '</span></div>';
    }).join('') || '<div class="mut">Sem movimentações ainda.</div>';
    var ult = ultimoLogin(c.id);
    return '<div class="det" data-id="' + c.id + '">' +
      '<div class="box"><h4>Ajustar V-Bucks</h4><div class="q">' + q.map(function (x) { return '<button data-a="aj" data-d="' + x + '">+' + x + '</button>'; }).join('') + '</div>' +
      '<div class="q neg">' + q.map(function (x) { return '<button data-a="aj" data-d="-' + x + '"' + (v <= 0 ? ' disabled' : '') + '>−' + x + '</button>'; }).join('') + '</div>' +
      '<div class="cust"><input class="inp" type="number" min="1" placeholder="Outro valor" aria-label="Outro valor"><button class="btn sm" data-a="ajmais">Adicionar</button><button class="btn sm" data-a="ajmenos"' + (v <= 0 ? ' disabled' : '') + '>Remover</button></div>' +
      '<div class="mut" style="margin-top:10px;font-size:12px">' + (ult ? 'Último login: ' + ultTxt(ult) : 'Último login: ainda não registrado') + ' · sequência de ' + sequencia(c.id) + ' dia(s)</div>' +
      '<div style="margin-top:10px;display:flex;gap:6px"><button class="btn sm" data-a="up"' + (contas.indexOf(c) === 0 ? ' disabled' : '') + '>' + ico('up') + 'Subir</button><button class="btn sm" data-a="down"' + (contas.indexOf(c) === contas.length - 1 ? ' disabled' : '') + '>' + ico('down') + 'Descer</button><button class="btn sm" data-a="zerarmis"' + (mis(c) ? '' : ' disabled') + '>Zerar missões</button></div></div>' +
      '<div class="box"><h4>Objetivos</h4>' + mets + '</div>' +
      '<div class="box"><h4>Observações</h4><div class="obs">' + (c.obs ? esc(c.obs) : '<span class="mut">Sem observações.</span>') + '</div><h4 style="margin-top:14px">Histórico de V-Bucks</h4><div class="hist">' + hist + '</div></div></div>';
  }
  function ultimoLogin(id) { var ks = Object.keys(logins).sort().reverse(); for (var i = 0; i < ks.length; i++) if (logins[ks[i]] && logins[ks[i]][id]) return ks[i]; return ''; }
  function ultTxt(k) { var d = Math.round((new Date(diaKey() + 'T00:00:00Z') - new Date(k + 'T00:00:00Z')) / 86400000); return (d <= 0 ? 'hoje' : d === 1 ? 'ontem' : 'há ' + d + ' dias') + ' (' + fmtData(k) + ')'; }

  function desenharLogin() {
    var f = feitas(), pend = contas.length - f, mt = 0;
    contas.forEach(function (c) { mt += mis(c); });
    html('#lstats', stat('Entraram hoje', f + '/' + contas.length, pend ? pend + ' pendente(s)' : 'Todas as contas', pend ? 'warn' : 'ok') + stat('Reinicia em', '<span class="tim">' + timer() + '</span>', '21:00 (Brasília)') + stat('Missões acumuladas', mt, 'Máximo de ' + MAX_MIS + ' por conta') + stat('Bônus de hoje', GEM + n(f * BONUS), BONUS + ' V-Bucks por login'));
    if (!contas.length) { vazioHtml(stLgrid, $('#lgrid'), '<div class="vazio">Sem contas.</div>'); return; }
    recon(stLgrid, $('#lgrid'), contas, function (c) {
      var e = entrou(c.id), s = sequencia(c.id);
      return '<div class="lc' + (e ? ' on' : '') + '" data-id="' + c.id + '"><div class="nome"><span class="av" style="background:' + cor(c) + '">' + esc(sigla(c)) + '</span><div class="tx"><b>' + esc(c.user) + '</b><small>' + (c.nivel ? 'Nível ' + c.nivel + ' · ' : '') + s + (s === 1 ? ' dia seguido' : ' dias seguidos') + ' · ' + mis(c) + (mis(c) === 1 ? ' missão' : ' missões') + '</small></div></div><button class="st ' + (e ? 'ok' : 'no') + '" data-a="login">' + ico(e ? 'check' : 'x') + (e ? 'Entrei' : 'Pendente') + '</button></div>';
    });
  }

  function desenharMissoes() {
    var ks = Object.keys(dias).sort().reverse(), hoje = diaKey();
    if (!ks.length) { html('#mlista', '<div class="vazio"><b>Ainda não há registros</b>O aplicativo Android busca as missões todo dia às 21:00 e sincroniza aqui. Entre com a mesma conta nos dois lugares.</div>'); return; }
    html('#mlista', ks.map(function (k, i) {
      var d = dias[k], ok = d.tipo === 'vbucks';
      var lbl = new Date(k + 'T12:00:00Z').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', timeZone: 'UTC' });
      var corpo = ok ? (d.missoes || []).map(function (m) { return '<div class="mrow"><b class="num">' + GEM + n(m.quantidade) + '</b><div><div>' + esc(m.tipo) + '</div><small class="mut">' + [m.zona, m.poder ? 'Poder ' + m.poder : '', m.biome].filter(Boolean).map(esc).join(' · ') + '</small></div></div>'; }).join('') : '<div class="mut" style="padding-top:10px">Sem V-Bucks nesse dia.</div>';
      return '<details class="mdia ' + (ok ? 'ok' : 'no') + '"' + (k === hoje || i === 0 ? ' open' : '') + '><summary><span>' + lbl + '</span><span class="num ' + (ok ? '' : 'mut') + '">' + (ok ? GEM + n(d.quantidade) + ' V-Bucks' : 'Sem V-Bucks') + '</span></summary><div class="corpo">' + corpo + '</div></details>';
    }).join(''));
  }

  var cache = {};
  function html(sel, h) { if (cache[sel] === h) return; cache[sel] = h; $(sel).innerHTML = h; }

  /* Lista por chave: cada item guarda o seu HTML; só o que mudou é recriado e só o que mudou de lugar é movido.
     Assim, mexer em uma conta não redesenha as outras (com centenas de contas a tela continua fluida). */
  var stLista = { nos: {}, vazio: null }, stLgrid = { nos: {}, vazio: null };
  var molde = document.createElement('template');
  function vazioHtml(st, cont, h) { if (st.vazio === h) return; cont.innerHTML = h; st.vazio = h; st.nos = {}; }
  function recon(st, cont, itens, fn) {
    if (st.vazio !== null) { cont.innerHTML = ''; st.vazio = null; st.nos = {}; }
    var usados = {}, ref = cont.firstChild;
    for (var i = 0; i < itens.length; i++) {
      var it = itens[i], id = String(it.id), h = fn(it), no = st.nos[id];
      if (!no || no.h !== h) {
        molde.innerHTML = h;
        var el = molde.content.firstElementChild;
        if (no) { if (no.el === ref) ref = ref.nextSibling; no.el.remove(); }
        cont.insertBefore(el, ref);
        st.nos[id] = { el: el, h: h };
      } else if (no.el === ref) ref = ref.nextSibling;
      else cont.insertBefore(no.el, ref);
      usados[id] = 1;
    }
    for (var k in st.nos) if (!usados[k]) { st.nos[k].el.remove(); delete st.nos[k]; }
  }
  function limparListas() { stLista.nos = {}; stLista.vazio = null; stLgrid.nos = {}; stLgrid.vazio = null; $('#lista').innerHTML = ''; $('#lgrid').innerHTML = ''; }

  /* contagem regressiva: só mexe no texto, sem redesenhar a tela */
  function timer() {
    var now = new Date(), nx = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1), s = Math.floor((nx - now) / 1000), p = function (x) { return (x < 10 ? '0' : '') + x; };
    return p(Math.floor(s / 3600)) + ':' + p(Math.floor(s % 3600 / 60)) + ':' + p(s % 60);
  }
  var diaAtual = diaKey();
  setInterval(function () {
    if (document.hidden || document.documentElement.dataset.logado !== '1') return;
    if (diaKey() !== diaAtual) { diaAtual = diaKey(); pedir(); return; }
    var t = timer();
    $$('.tim').forEach(function (e) { if (e.textContent !== t) e.textContent = t; });
  }, 1000);

  function toast(t) {
    var box = $('#toasts'); while (box.children.length >= 3) box.firstChild.remove();
    var e = document.createElement('div'); e.className = 'toast'; e.textContent = t; box.appendChild(e);
    setTimeout(function () { e.remove(); }, 2600);
  }
  function confirmar(titulo, texto, cb) {
    $('#kT').textContent = titulo; $('#kX').textContent = texto;
    var d = $('#dConf'); d.returnValue = '';
    d.onclose = function () { if (d.returnValue === 'ok') cb(); };
    d.showModal();
  }

  /* ---------- eventos (um só ouvinte por área, sem funções em cada linha) ---------- */
  function acao(e) {
    var b = e.target.closest('[data-a]'); if (!b) return;
    var raiz = b.closest('[data-id]'); if (!raiz) return;
    var c = porId(raiz.dataset.id); if (!c) return;
    var a = b.dataset.a, d = +b.dataset.d;
    if (a === 'exp') { if (ui.abertos[c.id]) delete ui.abertos[c.id]; else ui.abertos[c.id] = 1; salvarUI(); }
    else if (a === 'login') { toggleLogin(c); toast((entrou(c.id) ? '+' + BONUS + ' V-Bucks · ' : 'Login desfeito · ') + c.user); }
    else if (a === 'mis') { var m = mis(c); if ((d > 0 && m >= MAX_MIS) || (d < 0 && m <= 0)) return; c.missoes = m + d; salvar('c'); }
    else if (a === 'aj') { if (d < 0 && (+c.vbucks || 0) <= 0) return; ajustar(c, d, 'Ajuste manual'); salvar('c'); toast((d > 0 ? '+' : '−') + n(Math.abs(d)) + ' V-Bucks · ' + c.user); }
    else if (a === 'ajmais' || a === 'ajmenos') {
      var inp = raiz.querySelector('.cust input'), v = Math.round(+inp.value);
      if (!(v > 0)) { inp.focus(); return; }
      ajustar(c, a === 'ajmais' ? v : -v, 'Ajuste manual'); salvar('c'); toast((a === 'ajmais' ? '+' : '−') + n(v) + ' V-Bucks · ' + c.user);
    }
    else if (a === 'zerarmis') { c.missoes = 0; salvar('c'); }
    else if (a === 'up' || a === 'down') { var i = contas.indexOf(c), j = i + (a === 'up' ? -1 : 1); if (j < 0 || j >= contas.length) return; contas[i] = contas[j]; contas[j] = c; ui.ordem = 'manual'; salvar('c'); }
    else if (a === 'edit') { abrirConta(c); return; }
    else if (a === 'del') { confirmar('Excluir conta', 'Excluir "' + c.user + '"? Esta ação não pode ser desfeita.', function () { contas = contas.filter(function (x) { return x !== c; }); delete ui.abertos[c.id]; salvar('c'); pedir(); toast('Conta excluída'); }); return; }
    pedir();
  }
  $('#lista').addEventListener('click', acao);
  $('#lgrid').addEventListener('click', acao);
  $('#lista').addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.matches('.cust input')) { var b = e.target.parentNode.querySelector('[data-a="ajmais"]'); b.click(); } });

  // arrastar para reordenar
  var arrastando = null;
  $('#lista').addEventListener('dragstart', function (e) { var r = e.target.closest('.row'); if (!r) return; arrastando = r.dataset.id; r.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', arrastando); } catch (x) { } });
  $('#lista').addEventListener('dragover', function (e) { var r = e.target.closest('.row'); if (!r || !arrastando) return; e.preventDefault(); $$('.dragover').forEach(function (x) { x.classList.remove('dragover'); }); if (r.dataset.id !== arrastando) r.classList.add('dragover'); });
  $('#lista').addEventListener('drop', function (e) {
    var r = e.target.closest('.row'); if (!r || !arrastando) return; e.preventDefault();
    var de = porId(arrastando), para = porId(r.dataset.id); arrastando = null;
    if (!de || !para || de === para) { pedir(); return; }
    contas.splice(contas.indexOf(de), 1); contas.splice(contas.indexOf(para), 0, de);
    salvar('c'); pedir();
  });
  $('#lista').addEventListener('dragend', function () { arrastando = null; $$('.dragging,.dragover').forEach(function (x) { x.classList.remove('dragging', 'dragover'); }); });

  $$('.nav button').forEach(function (b) { b.addEventListener('click', function () { ui.pg = b.dataset.pg; salvarUI(); pedir(); window.scrollTo(0, 0); }); });
  var tBusca = null;
  $('#busca').addEventListener('input', function (e) { clearTimeout(tBusca); tBusca = setTimeout(function () { ui.busca = e.target.value; pedir(); }, 120); });
  $('#filtros').addEventListener('click', function (e) { var b = e.target.closest('.chip'); if (!b) return; ui.filtro = b.dataset.f; salvarUI(); pedir(); });
  $('#ordem').addEventListener('change', function (e) { ui.ordem = e.target.value; salvarUI(); pedir(); });
  $('#todasOn').addEventListener('click', function () { contas.forEach(function (c) { toggleLogin(c, true); }); pedir(); toast('Todas as contas marcadas'); });
  $('#todasOff').addEventListener('click', function () { confirmar('Desmarcar todas', 'Desfazer o login de hoje em todas as contas (tira o bônus e a missão)?', function () { contas.forEach(function (c) { toggleLogin(c, false); }); pedir(); }); });

  /* ---------- conta: criar/editar ---------- */
  var editando = null, metasForm = [];
  function metaRow(m, i) {
    return '<div class="mrow2" data-i="' + i + '"><input class="mn" placeholder="Nome da skin" value="' + esc(m.nome) + '" maxlength="60"><input class="mp" type="number" min="0" placeholder="Preço" value="' + (m.preco || '') + '"><input class="md" type="date" value="' + esc(m.data || '') + '"><button type="button" class="btn sm ic gh" data-rm="' + i + '" title="Remover">' + ico('trash') + '</button></div>';
  }
  function desenharMetas() { $('#cMetas').innerHTML = metasForm.map(metaRow).join('') || '<div class="mut" style="margin-bottom:6px">Nenhum objetivo.</div>'; }
  function abrirConta(c) {
    editando = c || null;
    $('#dcT').textContent = c ? 'Editar conta' : 'Nova conta';
    var x = c || { user: '', mail: '', vbucks: 0, dia: 100, nivel: 0, tag: '', obs: '', metas: [] };
    $('#cUser').value = x.user; $('#cMail').value = x.mail || ''; $('#cVb').value = x.vbucks || 0; $('#cDia').value = x.dia == null ? 100 : x.dia;
    $('#cNivel').value = x.nivel || ''; $('#cTag').value = x.tag || ''; $('#cObs').value = x.obs || '';
    metasForm = JSON.parse(JSON.stringify(x.metas || [])); desenharMetas();
    $('#dConta').showModal(); $('#cUser').focus();
  }
  $('#novaConta').addEventListener('click', function () { abrirConta(null); });
  $('#addMeta').addEventListener('click', function () { metasForm.push({ id: Date.now(), nome: '', preco: 0, data: '' }); desenharMetas(); var l = $$('#cMetas .mn'); l[l.length - 1].focus(); });
  $('#cMetas').addEventListener('input', function (e) {
    var r = e.target.closest('.mrow2'); if (!r) return; var m = metasForm[+r.dataset.i];
    if (e.target.classList.contains('mn')) m.nome = e.target.value; else if (e.target.classList.contains('mp')) m.preco = +e.target.value || 0; else if (e.target.classList.contains('md')) m.data = e.target.value;
  });
  $('#cMetas').addEventListener('click', function (e) { var b = e.target.closest('[data-rm]'); if (!b) return; metasForm.splice(+b.dataset.rm, 1); desenharMetas(); });
  $('#fConta').addEventListener('submit', function (e) {
    var d = $('#dConta');
    if (e.submitter && e.submitter.value !== 'ok') return;
    var user = $('#cUser').value.trim();
    if (!user) { e.preventDefault(); return; }
    var o = {
      user: user, mail: $('#cMail').value.trim(), vbucks: Math.max(0, Math.round(+$('#cVb').value) || 0), dia: Math.max(0, Math.round(+$('#cDia').value) || 0),
      nivel: Math.max(0, Math.min(999, Math.round(+$('#cNivel').value) || 0)), tag: $('#cTag').value.trim().slice(0, 14), obs: $('#cObs').value.trim().slice(0, 600),
      metas: metasForm.filter(function (m) { return (m.nome || '').trim() || m.preco; }).map(function (m) { return { id: m.id || Date.now(), nome: (m.nome || '').trim() || 'Skin', preco: +m.preco || 0, data: m.data || '' }; })
    };
    if (editando) { if (o.vbucks !== (+editando.vbucks || 0)) logMov(editando, o.vbucks - (+editando.vbucks || 0), 'Edição da conta'); Object.assign(editando, o); }
    else { o.id = Date.now(); o.missoes = 0; contas.push(migra(o)); }
    salvar('c'); pedir(); toast('Conta salva');
  });

  /* ---------- nuvem: entrada, menu e diálogos ---------- */
  var modo = 'entrar';
  function trocaModo(m) {
    modo = m;
    var criar = m === 'criar';
    $('#tEntrar').setAttribute('aria-selected', String(!criar)); $('#tCriar').setAttribute('aria-selected', String(criar));
    $('#aMailW').hidden = !criar; $('#aLbl').textContent = criar ? 'Usuário' : 'Usuário ou e-mail';
    $('#aOk').textContent = criar ? 'Criar conta' : 'Entrar';
    $('#aT').textContent = criar ? 'Criar conta' : 'Entrar';
    $('#aS').textContent = criar ? 'Escolha um usuário e uma senha. O e-mail é opcional e também serve para entrar.' : 'Use o mesmo usuário ou e-mail do aplicativo.';
    $('#aNota').hidden = criar; $('#aPass').autocomplete = criar ? 'new-password' : 'current-password';
    msg('#aMsg', null);
  }
  function msg(sel, t, ok) { var e = $(sel); if (!t) { e.hidden = true; return; } e.hidden = false; e.className = 'msg' + (ok ? ' ok' : ''); e.textContent = t; }
  $('#tEntrar').addEventListener('click', function () { trocaModo('entrar'); });
  $('#tCriar').addEventListener('click', function () { trocaModo('criar'); });
  $('#fAuth').addEventListener('submit', function (e) {
    e.preventDefault();
    var b = $('#aOk'); b.disabled = true; var rot = b.textContent; b.textContent = 'Aguarde...';
    var p = modo === 'criar' ? Nuvem.cadastrar($('#aUser').value, $('#aPass').value, $('#aMail').value) : Nuvem.entrar($('#aUser').value, $('#aPass').value);
    p.then(function (r) {
      b.disabled = false; b.textContent = rot;
      if (r.ok) { document.documentElement.dataset.logado = '1'; msg('#aMsg', null); $('#aPass').value = ''; iniciar(); return; }
      msg('#aMsg', r.msg || 'Não foi possível entrar.');
    });
  });

  function atualizaNuvem() {
    var e = Nuvem.estado();
    if (!e.logado) {
      if (document.documentElement.dataset.logado === '1') { document.documentElement.dataset.logado = '0'; if (e.msg) msg('#aMsg', e.msg); }
      return;
    }
    $('#menuNome').textContent = (perfil && perfil.nome) || e.usuario; fotoMenu(e.usuario);
    $('#dropUser').textContent = e.usuario; $('#dropMail').textContent = e.email || 'sem e-mail cadastrado';
    var dot = $('#syncDot'), tx = $('#syncTxt');
    var cls = e.status === 'sincronizando' || e.status === 'entrando' ? 'sync' : e.status === 'erro' ? 'err' : 'ok';
    dot.className = 'dot ' + cls;
    tx.textContent = cls === 'sync' ? 'Sincronizando…' : cls === 'err' ? (e.msg || 'Erro ao sincronizar') : 'Sincronizado' + (e.ultimo ? ' às ' + new Date(e.ultimo).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');
    $('#sync').title = cls === 'err' ? e.msg : '';
    $('#sync').hidden = cls !== 'err'; // só aparece se der erro
  }

  /* perfil (nome e foto) vem do aplicativo; o site só mostra, nunca altera */
  var KP = 'vbucks_perfil_v1', perfil = {};
  try { perfil = JSON.parse(localStorage.getItem(KP) || '{}') || {}; } catch (x) { perfil = {}; }
  function fotoMenu(usuario) {
    var av = $('#menuAv'), f = perfil.foto || '';
    if (f && f.indexOf('data:image/') === 0) { av.textContent = ''; av.style.backgroundImage = 'url("' + f + '")'; av.classList.add('foto'); }
    else { av.style.backgroundImage = ''; av.classList.remove('foto'); av.textContent = ((perfil.nome || usuario || '?').charAt(0)).toUpperCase(); }
  }

  var menu = $('#drop');
  $('#menuBtn').addEventListener('click', function (e) { e.stopPropagation(); menu.hidden = !menu.hidden; $('#menuBtn').setAttribute('aria-expanded', String(!menu.hidden)); if (!menu.hidden) Nuvem.atualizarPerfil(); });
  document.addEventListener('click', function (e) { if (!menu.hidden && !e.target.closest('#menu')) { menu.hidden = true; $('#menuBtn').setAttribute('aria-expanded', 'false'); } });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) menu.hidden = true; });
  menu.addEventListener('click', function (e) {
    var b = e.target.closest('[data-m]'); if (!b) return; menu.hidden = true;
    var m = b.dataset.m;
    if (m === 'sync') Nuvem.sincronizar().then(function (r) { toast(r.ok ? 'Tudo sincronizado' : r.msg); });
    else if (m === 'usuario') { var s = Nuvem.estado(); $('#uUser').value = s.usuario; $('#uMail').value = s.email; $('#uPass').value = ''; msg('#uMsg', null); $('#dUsuario').showModal(); }
    else if (m === 'senha') { $('#sAtual').value = ''; $('#sNova').value = ''; msg('#sMsg', null); $('#dSenha').showModal(); }
    else if (m === 'backup') { $('#bTxt').value = JSON.stringify({ contas: contas }); $('#dBackup').showModal(); }
    else if (m === 'sair') confirmar('Sair da conta', 'Os dados deste navegador serão apagados (continuam salvos na nuvem).', function () { Nuvem.sair().then(function () { [KC, KL, KD, KU, KP].forEach(function (k) { localStorage.removeItem(k); }); location.reload(); }); });
  });
  $('#fUsuario').addEventListener('submit', function (e) {
    if (e.submitter && e.submitter.value !== 'ok') return;
    e.preventDefault();
    Nuvem.definirUsuario($('#uPass').value, $('#uUser').value, $('#uMail').value).then(function (r) {
      if (r.ok) { $('#dUsuario').close(); toast('Usuário e e-mail salvos'); } else msg('#uMsg', r.msg);
    });
  });
  $('#fSenha').addEventListener('submit', function (e) {
    if (e.submitter && e.submitter.value !== 'ok') return;
    e.preventDefault();
    Nuvem.trocarSenha($('#sAtual').value, $('#sNova').value).then(function (r) {
      if (r.ok) { $('#dSenha').close(); toast('Senha alterada'); } else msg('#sMsg', r.msg);
    });
  });
  $('#bCopiar').addEventListener('click', function () { var t = $('#bTxt'); t.select(); try { navigator.clipboard.writeText(t.value); } catch (x) { document.execCommand('copy'); } toast('Copiado'); });
  $('#bImportar').addEventListener('click', function () {
    var d; try { d = JSON.parse($('#bTxt').value); if (d && !Array.isArray(d) && Array.isArray(d.contas)) d = d.contas; if (!Array.isArray(d)) throw 0; } catch (x) { toast('Backup inválido'); return; }
    $('#dBackup').close();
    confirmar('Importar backup', 'Substituir as ' + contas.length + ' conta(s) atuais por ' + d.length + ' do backup?', function () { contas = d.map(migra); salvar('c'); pedir(); toast('Backup importado'); });
  });

  /* ---------- integração com a nuvem ---------- */
  function igual(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  var adaptador = {
    ler: function () { return { contas: contas, logins: logins, dias: dias, perfil: perfil }; },
    aplicar: function (nv) {
      var mudou = false; aplicando = true;
      try {
        if (nv.contas && !igual(nv.contas, contas)) { contas = nv.contas.map(migra); put(KC, contas); mudou = true; }
        if (nv.logins && !igual(nv.logins, logins)) { logins = nv.logins; put(KL, logins); mudou = true; }
        if (nv.dias && !igual(nv.dias, dias)) { dias = nv.dias; put(KD, dias); mudou = true; }
        if (nv.perfil && !igual(nv.perfil, perfil)) { perfil = nv.perfil; put(KP, perfil); atualizaNuvem(); }
      } finally { aplicando = false; }
      if (mudou) { cache = {}; limparListas(); pedir(); }
    }
  };
  var iniciado = false;
  function iniciar() {
    atualizaNuvem();
    if (!iniciado) { iniciado = true; }
    cache = {}; limparListas(); pedir();
    Nuvem.sincronizar();
  }
  Nuvem.configurar(adaptador);
  Nuvem.ao(atualizaNuvem);
  trocaModo('entrar');
  if (Nuvem.estado().logado) iniciar();

  // sincroniza ao voltar para a aba e a cada minuto (só com a aba visível): sem redesenhar se nada mudou
  document.addEventListener('visibilitychange', function () { if (!document.hidden && Nuvem.estado().logado) Nuvem.sincronizar(); });
  setInterval(function () { if (!document.hidden && Nuvem.estado().logado) Nuvem.sincronizar(); }, 60000);
})();
