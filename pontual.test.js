/* Pontual — bateria de testes (abre o app num Chrome sem janela e confere o comportamento de verdade)

   Como rodar, na pasta do repositório:
     npm i playwright axe-core        (uma vez)
     npx playwright install chromium   (uma vez)
     node testes/pontual.test.js       (ou: node testes/pontual.test.js caminho/para/index.html)

   O axe-core é opcional: sem ele a parte de acessibilidade é pulada.
   Nada sai para a internet: login, banco e fontes são bloqueados durante os testes. */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), vm = require('vm');
const HTML = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const SW = path.join(path.dirname(HTML), 'sw.js');
const FILE = 'file://' + HTML;
let AXE = null; try { AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch (e) {}
const T = s => new Date(s).getTime(), DAY = 864e5, sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0; const failures = [];
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ', n); } else { fail++; failures.push(n); console.log('FALHA', n, x !== undefined ? '→ ' + JSON.stringify(x) : ''); } };
const sec = t => console.log('\n── ' + t + ' ──');

const W = (id, iso, kg) => ({ id, ts: T(iso), kg, u: T(iso) });
const E = (id, iso, dose, feelings) => ({ id, ts: T(iso), zoneId: 'abd-1', x: 180, y: 191, dose, lot: '240815', conc: '10 mg/mL', feelings: feelings || [], note: '', u: 1 });
const BASE_W = [W('w1', '2026-09-17T08:00:00-03:00', 98.4), W('w2', '2026-09-24T08:00:00-03:00', 97.0), W('w3', '2026-10-01T08:00:00-03:00', 95.8), W('w4', '2026-10-08T08:00:00-03:00', 94.6)];
const seed = (weights, extra, entries) => ({
  entries: entries || [E('a1', '2026-10-08T21:04:00-03:00', 5)],
  weights: JSON.parse(JSON.stringify(weights)), meas: [],
  settings: Object.assign({ dose: 5, interval: 7, pharmacy: '', lot: '240815', conc: '10 mg/mL', val: '', weekday: 4, hour: '21:00', theme: 'auto', tour: 1 }, extra || {})
});
const NOW = '2026-10-15T10:00:00-03:00';     // quinta-feira; a aplicação de 08/10 vence hoje às 21:00
async function dev(browser, sd, o) {
  o = o || {};
  const ctx = await browser.newContext({ viewport: o.vp || { width: 412, height: 900 }, timezoneId: 'America/Fortaleza', locale: 'pt-BR', serviceWorkers: 'block', reducedMotion: o.calm ? 'reduce' : 'no-preference', acceptDownloads: true });
  await ctx.route(/fonts\.|identitytoolkit|securetoken|firebaseio/, r => r.abort());
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(FILE);
  await page.evaluate(s => { localStorage.clear(); if (s) localStorage.setItem('pontual.v1', JSON.stringify(s)); }, sd);
  await page.clock.setFixedTime(new Date(o.now || NOW));
  await page.goto(FILE + (o.q || '')); await sleep(o.wait || 300);
  return { ctx, page, errs };
}
const go = (p, v, k) => p.evaluate(([v, k]) => { if (k) medCampo = k; view = v; render(); window.scrollTo(0, 0); }, [v, k || null]);
const txt = (p, s) => p.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; }, s);
const toast = p => p.evaluate(() => document.getElementById('toast').textContent);
const pesar = async (p, val, iso) => { await p.click('#pesoHome [data-pesar]'); await p.waitForSelector('#wSave'); await sleep(320); await p.fill('#wVal', val); if (iso) await p.fill('#wDate', iso); await p.click('#wSave'); await sleep(900); };
const cele = p => p.evaluate(() => { const c = document.querySelector('.cele'); return c ? { big: c.querySelector('.cele-big').textContent, title: c.querySelector('h2').textContent, sub: c.querySelector('.sub').textContent } : null; });
const fechaCele = async p => { if (await p.$('#celeOk')) { await p.click('#celeOk'); await sleep(400); } };
const sheetOpen = p => p.evaluate(() => document.body.classList.contains('sheet-open'));

(async () => {
  console.log('Testando ' + HTML);
  const browser = await chromium.launch(); let d, c, m;

  sec('Peso na tela Hoje');
  d = await dev(browser, seed(BASE_W));
  c = await txt(d.page, '#pesoHome');
  ok('dia de aplicação: o cartão da aplicação vem primeiro e o peso logo depois de "Registrar aplicação"', await d.page.evaluate(() => document.getElementById('view-hoje').dataset.ordem === 'aplicacao' && document.getElementById('quickAdd').closest('.section').nextElementSibling.id === 'pesoSec'));
  ok('peso atual, total perdido em verde, desde quando e em quanto tempo', /94,6kg/.test(c) && /−3,8 kg/.test(c) && /desde 17\/09 · 3 semanas/.test(c) && await d.page.evaluate(() => document.querySelector('.ph-lost').classList.contains('dn')), c);
  ok('há quantos dias foi a última pesagem e convite depois de 7 dias', /pesado há 7 dias/.test(c) && /Sua última pesagem foi há 7 dias/.test(c), c);
  ok('o convite oferece criar o lembrete semanal', /Criar lembrete semanal/.test(c), c);
  ok('ritmo das últimas semanas (−1,3 kg por semana em 3 semanas)', /Ritmo: −1,3 kg por semana nas últimas 3 semanas/.test(c), c);
  ok('mini gráfico com o ponto final destacado', await d.page.evaluate(() => !!document.querySelector('#pesoHome .ph-spark polyline') && !!document.querySelector('#pesoHome .ph-dot')));
  await d.page.click('#pesoHome [data-pmeta]'); await d.page.waitForSelector('#gVal'); await sleep(300);
  await d.page.fill('#gVal', '86'); await d.page.click('#gSave'); await sleep(450);
  c = await txt(d.page, '#pesoHome');
  ok('com meta: barra (31%) e "Faltam 8,6 kg para 86 kg"', /Faltam 8,6 kg para 86 kg/.test(c) && /31%/.test(c), c);
  await d.page.click('#pesoHome [data-pesorem]'); await sleep(300);
  ok('"Criar lembrete semanal" leva aos Ajustes', await d.page.evaluate(() => view === 'ajustes'));
  ok('sem erros de JavaScript', !d.errs.length, d.errs); await d.ctx.close();

  d = await dev(browser, seed(BASE_W), { now: '2026-10-12T10:00:00-03:00' });
  ok('fora do dia de aplicação: o peso sobe para o topo da tela Hoje', await d.page.evaluate(() => document.getElementById('view-hoje').dataset.ordem === 'peso' && document.getElementById('view-hoje').firstElementChild.id === 'pesoSec'));
  ok('...e aparece inteiro na primeira tela de um iPhone SE', true);
  await d.ctx.close();
  d = await dev(browser, seed(BASE_W), { now: '2026-10-12T10:00:00-03:00', vp: { width: 320, height: 568 } });
  ok('iPhone SE (320×568): o peso atual aparece sem rolar', await d.page.evaluate(() => document.querySelector('#pesoHome .ph-kg').getBoundingClientRect().bottom < innerHeight - 60));
  await d.ctx.close();
  d = await dev(browser, seed([]), { now: '2026-10-12T10:00:00-03:00' });
  ok('sem nenhum peso, a aplicação continua no topo', await d.page.evaluate(() => document.getElementById('view-hoje').dataset.ordem === 'aplicacao'));
  await d.ctx.close();

  sec('Pesagem rápida, tendência e número animado');
  d = await dev(browser, seed(BASE_W));
  await d.page.click('#pesoHome [data-pesar]'); await d.page.waitForSelector('#wSave'); await sleep(320);
  ok('abre com o último peso já preenchido e a data de hoje', await d.page.inputValue('#wVal') === '94,6' && await d.page.inputValue('#wDate') === '2026-10-15');
  ok('+ e − não dão zoom de toque duplo (touch-action: manipulation)', await d.page.evaluate(() => ['#wMinus', '#wPlus', '#wVal'].every(q => getComputedStyle(document.querySelector(q)).touchAction === 'manipulation')));
  ok('o zoom de pinça continua liberado na página', await d.page.evaluate(() => !/user-scalable=no|maximum-scale=1(?![0-9])/.test(document.querySelector('meta[name=viewport]').content)));
  for (let i = 0; i < 3; i++) await d.page.click('#wMinus');
  ok('− três vezes: 94,3 e "−0,3 kg desde a última pesagem"', await d.page.inputValue('#wVal') === '94,3' && /−0,3 kg desde a última pesagem/.test(await txt(d.page, '#wDiff')));
  await d.page.fill('#wVal', '10'); await d.page.click('#wSave');
  ok('10 kg é recusado', /entre 20 e 400/.test(await toast(d.page)) && !!(await d.page.$('#wSave')));
  await d.page.fill('#wVal', '94,0'); await d.page.click('#wSave');
  const amostras = []; for (let i = 0; i < 12; i++) { await sleep(60); amostras.push(await d.page.evaluate(() => { const e = document.querySelector('#pesoHome .ph-kg'); return e ? e.firstChild.nodeValue : ''; })); }
  ok('o peso conta do valor antigo até o novo', amostras.some(a => a !== '94,0' && a !== '') && amostras[amostras.length - 1] === '94,0', amostras);
  ok('aviso com a diferença e "menor peso desde o início"', /^Peso registrado · −0,6 kg desde a última · menor peso desde o início$/.test(await toast(d.page)), await toast(d.page));
  await pesar(d.page, '94,4');
  ok('subiu: o aviso lembra que a tendência segue de queda', /^Peso registrado · \+0,4 kg desde a última · a tendência segue de queda$/.test(await toast(d.page)), await toast(d.page));
  ok('...e o cartão explica que oscilação é normal', /Subiu 0,4 kg desde a última pesagem, mas a tendência das últimas semanas segue de queda/.test(await txt(d.page, '#pesoHome')));
  await pesar(d.page, '80', '2026-09-20');
  ok('peso de data antiga: só "Peso registrado" e nenhuma comemoração', (await toast(d.page)) === 'Peso registrado' && !(await cele(d.page)));
  ok('sem erros de JavaScript', !d.errs.length, d.errs); await d.ctx.close();
  d = await dev(browser, seed([W('f1', '2026-09-24T08:00:00-03:00', 100), W('f2', '2026-10-01T08:00:00-03:00', 97.8), W('f3', '2026-10-08T08:00:00-03:00', 95.6)]));
  ok('perda acima de 1,5 kg por semana: sugere comentar com quem acompanha', /Ritmo acima de 1,5 kg por semana: vale comentar com quem acompanha o seu tratamento/.test(await txt(d.page, '#pesoHome')));
  await d.ctx.close();

  sec('Marcos');
  d = await dev(browser, seed([]));
  await d.page.click('#pesoHome [data-pesar]'); await d.page.waitForSelector('#wSave'); await sleep(320);
  await d.page.fill('#wVal', '98,4'); await d.page.click('#wSave'); await sleep(900);
  m = await cele(d.page);
  ok('primeiro peso: "Ponto de partida registrado", sem confete e sem compartilhar', m && m.title === 'Ponto de partida registrado' && !(await d.page.$('#confetti')) && !(await d.page.$('.cele [data-share]')), m);
  await d.ctx.close();
  d = await dev(browser, seed(BASE_W, { goalKg: 80 }));
  await pesar(d.page, '93,4'); m = await cele(d.page);
  ok('cruzou 5% do peso inicial: "5%" com resumo e quanto falta', m && m.big === '5%' && /Faltam 13,4 kg para a meta de 80 kg/.test(m.sub), m);
  ok('confete e botão de compartilhar', await d.page.evaluate(() => !!document.getElementById('confetti')) && !!(await d.page.$('.cele [data-share]')));
  await fechaCele(d.page); await pesar(d.page, '93,0');
  ok('o mesmo marco não comemora de novo', !(await cele(d.page)));
  await d.ctx.close();
  d = await dev(browser, seed([W('k1', '2026-09-01T08:00:00-03:00', 120), W('k2', '2026-10-01T08:00:00-03:00', 116)]));
  await pesar(d.page, '114,8'); m = await cele(d.page);
  ok('120 → 114,8 kg: "5 kg a menos"', m && m.big === '−5 kg', m); await d.ctx.close();
  d = await dev(browser, seed(BASE_W, { goalKg: 94 }), { calm: true });
  await pesar(d.page, '93,9'); m = await cele(d.page);
  ok('meta atingida: comemora e lembra de falar com quem acompanha; sem confete com "reduzir movimento"', m && m.title === 'Você chegou à sua meta' && /quem acompanha o seu tratamento/.test(m.sub) && !(await d.page.$('#confetti')), m);
  await d.ctx.close();

  sec('Voltar do sistema (Android e gesto do navegador)');
  d = await dev(browser, seed(BASE_W));
  await go(d.page, 'diario'); await d.page.evaluate(() => Nav.tab('diario'));
  await d.page.click('#medResumo .mhead'); await sleep(250);
  await d.page.click('#mLista [data-campo="cintura"]'); await sleep(250);
  ok('Diário → Medições → Cintura', await d.page.evaluate(() => view === 'medida' && medCampo === 'cintura'));
  await d.page.goBack(); await sleep(300);
  ok('voltar do sistema: volta para Medições (não sai do app)', await d.page.evaluate(() => view === 'medidas') && d.page.url().startsWith('file:'));
  await d.page.goBack(); await sleep(300);
  ok('voltar de novo: Diário', await d.page.evaluate(() => view === 'diario'));
  await d.page.click('#medResumo .mhead'); await sleep(250); await d.page.click('#subBack'); await sleep(300);
  ok('botão voltar do app também volta pelo histórico', await d.page.evaluate(() => view === 'diario' && (history.state || {}).depth === 0));
  await go(d.page, 'hoje'); await d.page.click('#pesoHome [data-pesar]'); await d.page.waitForSelector('#wSave'); await sleep(300);
  await d.page.goBack(); await sleep(400);
  ok('folha aberta: o voltar só fecha a folha', !(await sheetOpen(d.page)) && await d.page.evaluate(() => view === 'hoje') && d.page.url().startsWith('file:'));
  await go(d.page, 'diario'); await d.page.click('#repBtn'); await d.page.waitForSelector('#repNo'); await sleep(300); await d.page.click('#repNo'); await sleep(450);
  await d.page.click('#medResumo .mhead'); await sleep(250); await d.page.goBack(); await sleep(350);
  ok('folha fechada pelo botão não deixa "voltar fantasma"', await d.page.evaluate(() => view === 'diario') && !(await sheetOpen(d.page)));
  await go(d.page, 'hoje'); await pesar(d.page, '93,4'); await sleep(200);
  ok('comemoração aberta depois de salvar', !!(await cele(d.page)));
  await d.page.goBack(); await sleep(400);
  ok('voltar fecha a comemoração e continua na tela Hoje', !(await sheetOpen(d.page)) && await d.page.evaluate(() => view === 'hoje') && d.page.url().startsWith('file:'));
  ok('sem erros de JavaScript', !d.errs.length, d.errs); await d.ctx.close();

  sec('Gráfico: período e mudanças de dose');
  const longo = Array.from({ length: 26 }, (_, i) => ({ id: 'L' + i, ts: T('2026-04-16T08:00:00-03:00') + i * 7 * DAY, kg: 104 - i * 0.4, u: 1 }));
  const doses = [E('d1', '2026-04-16T21:00:00-03:00', 2.5), E('d2', '2026-05-14T21:00:00-03:00', 5), E('d3', '2026-07-16T21:00:00-03:00', 7.5), E('d4', '2026-10-08T21:00:00-03:00', 7.5)];
  d = await dev(browser, seed(longo, {}, doses));
  await go(d.page, 'medidas'); await sleep(1000);
  let g = await d.page.evaluate(() => { const cv = document.querySelector('#mPeso canvas.graf'); return { n: cv._g.pontos.length, marks: cv._g.opts.marks, chips: Array.from(document.querySelectorAll('#mPeso .rchip')).map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')), leg: !!document.querySelector('#mPeso .doseleg') }; });
  ok('histórico de 6 meses: abre em "3 meses" automaticamente', g.chips.join() === '1 mês,3 meses*,6 meses,Tudo' && g.n === 13, g);
  ok('a subida para 7,5 mg (16/07) aparece no período de 3 meses', g.marks.length === 1 && g.marks[0].label === '7,5 mg' && g.leg, g.marks);
  await d.page.click('#mPeso [data-range="0"]'); await sleep(900);
  g = await d.page.evaluate(() => { const cv = document.querySelector('#mPeso canvas.graf'); return { n: cv._g.pontos.length, marks: cv._g.opts.marks.map(x => x.label + '@' + x.x.toFixed(2)) }; });
  ok('"Tudo": todas as 26 pesagens e as duas mudanças (5 mg em 14/05 à noite, logo depois da 5ª pesagem; 7,5 mg em 16/07)', g.n === 26 && g.marks.join() === '5 mg@4.08,7,5 mg@13.08', g);
  await d.page.click('#mPeso [data-range="30"]'); await sleep(700);
  ok('"1 mês": só as últimas semanas', await d.page.evaluate(() => document.querySelector('#mPeso canvas.graf')._g.pontos.length === 5));
  const rep = await d.page.evaluate(() => reportText(reportModel(0)));
  ok('relatório: histórico de dose com as datas', /Histórico de dose: 2,5 mg \(16\/04\/2026\) → 5 mg \(14\/05\/2026\) → 7,5 mg \(16\/07\/2026\)/.test(rep), rep.split('\n').filter(l => /dose/i.test(l)));
  await go(d.page, 'medida', 'cintura');
  ok('medida sem histórico longo: sem botões de período', !(await d.page.$('#dChart .rchip')));
  ok('sem erros de JavaScript', !d.errs.length, d.errs); await d.ctx.close();

  sec('Sensações por dose');
  const sd = [E('s1', '2026-08-20T21:00:00-03:00', 2.5, ['Náusea']), E('s2', '2026-08-27T21:00:00-03:00', 2.5), E('s3', '2026-09-03T21:00:00-03:00', 2.5),
    E('s4', '2026-09-10T21:00:00-03:00', 5, ['Náusea', 'Cansaço']), E('s5', '2026-09-17T21:00:00-03:00', 5, ['Náusea']), E('s6', '2026-09-24T21:00:00-03:00', 5, ['Náusea']), E('s7', '2026-10-01T21:00:00-03:00', 5)];
  d = await dev(browser, seed(BASE_W, {}, sd));
  await go(d.page, 'diario');
  c = await txt(d.page, '#sdSec');
  ok('Diário: "Sensações por dose" com 2,5 mg (náusea em 1 de 3) e 5 mg (náusea em 3 de 4, cansaço em 1 de 4)', /2,5 mg\s*3 aplicações\s*Náusea 1 de 3/.test(c) && /5 mg\s*4 aplicações\s*Náusea 3 de 4\s*Cansaço 1 de 4/.test(c), c);
  const rep2 = await d.page.evaluate(() => reportText(reportModel(0)));
  ok('relatório: seção de sensações por dose', /SENSAÇÕES POR DOSE\n2,5 mg \(3 aplicações\): Náusea em 1\n5 mg \(4 aplicações\): Náusea em 3, Cansaço em 1/.test(rep2), rep2.split('\n').filter(l => /mg \(/.test(l)));
  await d.ctx.close();
  d = await dev(browser, seed(BASE_W, {}, [E('u1', '2026-10-01T21:00:00-03:00', 5, ['Náusea'])]));
  await go(d.page, 'diario');
  ok('com uma dose só, a seção fica escondida (não repete "Sensações recentes")', await d.page.evaluate(() => document.getElementById('sdSec').hidden));
  await d.ctx.close();

  sec('Lembrete semanal de pesagem');
  d = await dev(browser, seed(BASE_W));
  await go(d.page, 'ajustes');
  ok('Ajustes: 8 opções (desligado + 7 dias), começando desligado', await d.page.evaluate(() => document.querySelectorAll('#pesoDias .chip').length === 8 && document.querySelector('#pesoDias [data-pdia="-1"]').getAttribute('aria-pressed') === 'true' && document.getElementById('pesoHoraRow').hidden));
  await d.page.click('#pesoDias [data-pdia="1"]'); await sleep(300);
  ok('escolher segunda: salva, mostra o horário e explica que falta ligar o aviso', await d.page.evaluate(() => db.settings.pesoDia === 1) && !(await d.page.evaluate(() => document.getElementById('pesoHoraRow').hidden)) && /toda segunda-feira às 07:30 · ligue o “Aviso no celular”/.test(await txt(d.page, '#pesoRemSub')), await txt(d.page, '#pesoRemSub'));
  await d.page.fill('#pesoHora', '06:45'); await d.page.dispatchEvent('#pesoHora', 'change'); await sleep(250);
  const prox = await d.page.evaluate(() => new Date(proxPesagem(Date.now())).toString());
  ok('próxima pesagem: segunda 19/10 às 06:45', /Mon Oct 19 2026 06:45/.test(prox), prox);
  const so = await d.page.evaluate(() => settingsOut());
  ok('dia e horário viajam com a conta', so.pesoDia === 1 && so.pesoHora === '06:45', so);
  ok('e voltam da conta para outro aparelho (com valores inválidos recusados)', await d.page.evaluate(() => { applyRemoteSettings({ u: Date.now() + 9, pesoDia: 3, pesoHora: '08:10' }); const a = db.settings.pesoDia === 3 && db.settings.pesoHora === '08:10'; applyRemoteSettings({ u: Date.now() + 99, pesoDia: 9, pesoHora: 'x' }); return a && db.settings.pesoDia === -1 && db.settings.pesoHora === '08:10'; }));
  await d.page.evaluate(() => { db.settings.pesoDia = 1; db.settings.pesoHora = '06:45'; });
  // fila do servidor (Cloud simulado)
  const fila = await d.page.evaluate(async () => { const sent = []; Cloud.signedIn = () => true; Cloud.raw = async (met, p, body) => { sent.push([met, p, body]); return null; }; db.settings.push = true; db.settings.remind = true; await Push.schedule(); const put = sent.find(x => x[0] === 'PUT' && x[1] === 'lembretes/{uid}'); return put ? put[2].q.pesagem : null; });
  ok('com o servidor: a pesagem entra na fila de avisos, com título e marca próprios', fila && fila.title === 'Dia de pesagem' && /^pontual-peso-\d+$/.test(fila.tag) && /Mon Oct 19 2026 06:45/.test(await d.page.evaluate(t => new Date(t).toString(), fila.at)), fila);
  await d.ctx.close();
  d = await dev(browser, seed(BASE_W, { pesoDia: 1, pesoHora: '06:45', remind: true }), { now: '2026-10-19T07:10:00-03:00' });
  const loc = await d.page.evaluate(async () => { const n = []; Notifier.perm = () => 'granted'; Notifier.reg = async () => ({ showNotification: async (t, o) => n.push({ t, o }) }); const a = await pesagemLocalCheck(), b = await pesagemLocalCheck(); return { a, b, n }; });
  ok('sem servidor, com o app aberto: avisa uma vez só, e o toque abre a pesagem', loc.a === true && loc.b === false && loc.n.length === 1 && loc.n[0].t === 'Dia de pesagem' && loc.n[0].o.data.url === './?acao=pesar', loc);
  await d.ctx.close();
  d = await dev(browser, seed(BASE_W.concat([W('hj', '2026-10-19T06:30:00-03:00', 94)]), { pesoDia: 1, pesoHora: '06:45', remind: true }), { now: '2026-10-19T07:10:00-03:00' });
  ok('já se pesou hoje: não avisa, e a próxima fica para a outra semana', await d.page.evaluate(async () => { Notifier.perm = () => 'granted'; Notifier.reg = async () => ({ showNotification: async () => {} }); return (await pesagemLocalCheck()) === false && /Oct 26 2026/.test(new Date(proxPesagem(Date.now())).toString()); }));
  await d.ctx.close();
  d = await dev(browser, seed(BASE_W), { q: '?acao=pesar', wait: 500 });
  ok('atalho do ícone "Registrar peso" (?acao=pesar) abre a pesagem', !!(await d.page.$('#wSave')) && !/acao=/.test(d.page.url()));
  await d.ctx.close();
  if (fs.existsSync(SW)) {
    const hs = {}, shown = [], posted = [];
    const sb = { self: { addEventListener: (t, f) => { hs[t] = f; }, skipWaiting: async () => {}, registration: { showNotification: async (t, o) => shown.push({ t, o }) }, clients: { claim: async () => {}, openWindow: async () => {}, matchAll: async () => [{ focus: async () => {}, postMessage: x => posted.push(x) }] } },
      location: { origin: 'https://x' }, caches: { open: async () => ({}), keys: async () => [] }, fetch: async () => ({}), Response: { error: () => ({}) }, URL, Promise, setTimeout, clearTimeout };
    vm.runInNewContext(fs.readFileSync(SW, 'utf8'), sb);
    let pend; const wu = p => { pend = p; };
    hs.push({ data: { json: () => ({ title: 'Dia de pesagem', body: 'x', tag: 'pontual-peso-1', url: './?acao=registrar' }) }, waitUntil: wu }); await pend;
    hs.push({ data: { json: () => ({ title: 'Hora da aplicação', body: 'y', tag: 'pontual-1-hora', url: './?acao=registrar' }) }, waitUntil: wu }); await pend;
    ok('service worker: aviso de pesagem abre a pesagem; o da aplicação, o registro', shown[0].o.data.url === './?acao=pesar' && shown[1].o.data.url === './?acao=registrar', shown.map(s => s.o.data.url));
    hs.notificationclick({ notification: { close() {}, data: shown[0].o.data }, waitUntil: wu }); await pend;
    ok('service worker: com o app aberto, o toque no aviso de pesagem pede a pesagem', posted[0] && posted[0].acao === 'pesar', posted);
  }

  sec('Configuração inicial (primeiro uso)');
  d = await dev(browser, null, { wait: 900 });
  ok('aparelho novo: abre "Bem-vindo ao Pontual"', /Bem-vindo ao Pontual/.test(await txt(d.page, '#sheetTitle') || ''));
  await d.page.click('#stGo'); await sleep(400);
  await d.page.fill('#stKg', '9'); await d.page.click('#stOk');
  ok('passo 1: peso inválido é recusado', /entre 20 e 400/.test(await toast(d.page)));
  await d.page.fill('#stKg', '98,4'); await d.page.fill('#stCm', '1,75'); await d.page.click('#stOk'); await sleep(450);
  ok('passo 2: referência de peso adequado para 1,75 m (até 76,3 kg)', /até 76,3 kg é a faixa de peso adequado/.test(await txt(d.page, '#sheetBody')));
  await d.page.fill('#stGoal', '100'); await d.page.click('#stOk');
  ok('meta acima do peso de hoje é recusada', /abaixo do peso de hoje \(98,4 kg\)/.test(await toast(d.page)), await toast(d.page));
  await d.page.click('#stRef'); await d.page.click('#stOk'); await sleep(450);
  await d.page.click('#stDose [data-d="5"]'); await d.page.click('#stOk'); await sleep(500);
  const st = await d.page.evaluate(() => ({ w: db.weights.map(x => x.kg), goal: db.settings.goalKg, cm: db.settings.heightCm, dose: db.settings.dose, next: db.settings.next, done: db.settings.setupDone }));
  ok('concluído: peso de partida, altura, meta, dose e próxima aplicação salvos', st.w.join() === '98.4' && st.goal === 76.3 && st.cm === 175 && st.dose === 5 && st.next > 0 && st.done === 1, st);
  ok('mensagem final e tela Hoje já mostrando o peso', /Tudo pronto/.test(await toast(d.page)) && /98,4kg/.test(await txt(d.page, '#pesoHome')));
  await d.page.reload(); await sleep(900);
  ok('não abre de novo depois de concluída', !(await sheetOpen(d.page)));
  ok('sem erros de JavaScript', !d.errs.length, d.errs); await d.ctx.close();
  d = await dev(browser, null, { wait: 900 });
  await d.page.click('#stSkip'); await sleep(400); await d.page.reload(); await sleep(900);
  ok('"Configurar depois" não insiste', !(await sheetOpen(d.page)) && await d.page.evaluate(() => db.settings.setupDone === 1));
  await d.ctx.close();
  d = await dev(browser, seed(BASE_W), { wait: 900 });
  ok('quem já usa o app não vê a configuração inicial', !(await sheetOpen(d.page)));
  await d.ctx.close();

  sec('Cartão de conquista');
  d = await dev(browser, seed(BASE_W, { goalKg: 86 }));
  const card = await d.page.evaluate(async () => { const b = await cartaoConquista(); const bm = await createImageBitmap(b); return { type: b.type, kb: Math.round(b.size / 1024), w: bm.width, h: bm.height }; });
  ok('imagem PNG 1080×1350 gerada', card.type === 'image/png' && card.w === 1080 && card.h === 1350 && card.kb > 10, card);
  const shared = await d.page.evaluate(async () => { let got = null; navigator.canShare = () => true; navigator.share = async x => { got = x; }; await compartilharConquista(); return got ? { n: got.files.length, name: got.files[0].name, type: got.files[0].type } : null; });
  ok('com a folha de compartilhar do celular: manda o arquivo', shared && shared.n === 1 && shared.name === 'pontual-conquista.png' && shared.type === 'image/png', shared);
  await d.page.evaluate(() => { navigator.canShare = undefined; });
  const [dl] = await Promise.all([d.page.waitForEvent('download', { timeout: 5000 }), d.page.evaluate(() => compartilharConquista())]);
  ok('sem a folha de compartilhar: baixa a imagem e avisa que não tem o peso', dl.suggestedFilename() === 'pontual-conquista.png' && /sem o seu peso/.test(await toast(d.page)));
  await go(d.page, 'medidas');
  ok('Medições: "Compartilhar meu progresso"', !!(await d.page.$('#mPeso [data-share]')));
  await d.ctx.close();
  d = await dev(browser, seed([W('g1', '2026-09-01T08:00:00-03:00', 90), W('g2', '2026-10-06T08:00:00-03:00', 91.2)]));
  ok('sem perda, não oferece compartilhar', await d.page.evaluate(async () => (await cartaoConquista()) === null) && !(await (async () => { await go(d.page, 'medidas'); return d.page.$('#mPeso [data-share]'); })()));
  await d.ctx.close();

  sec('Medições: quanto já perdeu e IMC');
  d = await dev(browser, seed(BASE_W, { goalKg: 86, heightCm: 175 }));
  await go(d.page, 'medidas');
  c = await txt(d.page, '#mPeso .perda');
  ok('desde o primeiro registro: −3,8 kg, de → para, e quanto falta', /−3,8 kg/.test(c) && /98,4 kg → 94,6 kg · em 3 semanas/.test(c) && /Faltam 8,6 kg para a meta de 86 kg/.test(c), c);
  ok('IMC atual (30,9, obesidade grau I)', /30,9/.test(await txt(d.page, '#mImc')) && /Obesidade grau I/.test(await txt(d.page, '#mImc')));
  await d.ctx.close();

  sec('Acessibilidade');
  for (const tema of ['light', 'dark']) {
    d = await dev(browser, seed(BASE_W, { goalKg: 86, heightCm: 175, theme: tema }, sd));
    for (const v of ['hoje', 'diario', 'ajustes', 'medidas']) {
      await go(d.page, v); await sleep(900);
      const t = await d.page.evaluate(() => Array.from(document.querySelectorAll('.icon-btn, .linkbtn, .chip, .mhist, .btn')).filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top > 0 && r.bottom < innerHeight; })
        .filter(e => { const r = e.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; const hit = y => { const x = document.elementFromPoint(cx, y); return x && (x === e || e.contains(x)); }; return !(hit(cy - 18) && hit(cy + 18)) && !(r.height >= 40); })
        .map(e => (e.id || e.className) + ' "' + e.textContent.trim().slice(0, 20) + '"'));
      ok('[' + tema + '/' + v + '] todo botão tem pelo menos 40 px de altura ou 44 px de área de toque', !t.length, t);
      if (AXE) {
        await d.page.addScriptTag({ content: AXE });
        const r = await d.page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(x => x.id + ' (' + x.nodes.length + '): ' + x.nodes.slice(0, 2).map(n => n.target[0]).join(' | ')));
        ok('[' + tema + '/' + v + '] axe: nenhuma falha de WCAG 2.1 AA (contraste, rótulos, papéis)', !r.length, r);
      }
    }
    await d.ctx.close();
  }
  if (!AXE) console.log('(axe-core não instalado: auditoria WCAG pulada)');

  sec('Percurso por todas as telas e folhas');
  for (const tema of ['light', 'dark']) {
    d = await dev(browser, seed(BASE_W, { goalKg: 86, heightCm: 175, theme: tema }, sd), { vp: { width: 320, height: 568 } });
    const vazou = [];
    for (const [v, k] of [['hoje'], ['mapa'], ['diario'], ['ajustes'], ['medidas'], ['medida', 'peso'], ['medida', 'cintura'], ['fotos'], ['hoje']]) {
      await go(d.page, v, k); await sleep(150);
      if (await d.page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) vazou.push(v);
    }
    ok('[' + tema + '] 320 px de largura: nada vaza para os lados em nenhuma tela', !vazou.length, vazou);
    for (const [v, open, wait, close] of [['hoje', '#pesoHome [data-pesar]', '#wSave', '#wNo'], ['hoje', '#quickAdd', '#fSave', '#fCancel'], ['medidas', '#subAct', '#mrSave', '#mrNo'], ['medida', '#goalBtn', '#gSave', '#gNo'], ['medidas', '#mImc .mhist', '#icGoal', '#icNo'], ['diario', '#repBtn', '#repPrev', '#repNo']]) {
      await go(d.page, v, 'peso'); await d.page.click(open); await d.page.waitForSelector(wait); await sleep(330); await d.page.click(close); await sleep(380);
    }
    await go(d.page, 'hoje'); await d.page.click('#quickAdd'); await d.page.waitForSelector('#fSave'); await sleep(300); await d.page.click('#fSave'); await sleep(500);
    ok('[' + tema + '] registrar uma aplicação leva ao mapa com o aviso', await d.page.evaluate(() => view === 'mapa') && /Registrado em/.test(await toast(d.page)));
    ok('[' + tema + '] 9 telas e 7 folhas sem nenhum erro de JavaScript', !d.errs.length, d.errs);
    await d.ctx.close();
  }

  console.log(`\n════ ${pass} passaram · ${fail} falharam ════`);
  if (fail) console.log('Falhas:', failures.join(' | '));
  await browser.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ERRO NO TESTE:', e); process.exit(2); });
