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
  ok('a próxima aplicação abre a tela; o peso vem logo depois das ações rápidas', await d.page.evaluate(() => { const v = document.getElementById('view-hoje'), secs = Array.from(v.querySelectorAll(':scope > .section')).filter(x => !x.hidden).map(x => x.id || ''); return secs[0] === 'heroSec' && secs.indexOf('pesoSec') <= 4; }));
  ok('topo da tela: perda desde o início, peso de hoje e saudação', /−3,8 kg/.test(await txt(d.page, '#hello .hl-stats')) && /94,6 kg/.test(await txt(d.page, '#hello .hl-stats')) && /Bom dia/.test(await txt(d.page, '#hello .hl-t')));
  ok('peso atual, total perdido em verde, desde quando e em quanto tempo', /94,6kg/.test(c) && /−3,8 kg/.test(c) && /desde 17\/09 · 3 semanas/.test(c) && await d.page.evaluate(() => document.querySelector('.ph-lost').classList.contains('dn')), c);
  ok('há quantos dias foi a última pesagem e convite depois de 7 dias', /pesado há 7 dias/.test(c) && /Sua última pesagem foi há 7 dias/.test(c), c);
  ok('o convite oferece criar o lembrete semanal', /Criar lembrete semanal/.test(c), c);
  ok('ritmo das últimas semanas (−1,3 kg por semana em 3 semanas)', /Ritmo: −1,3 kg por semana nas últimas 3 semanas/.test(c), c);
  ok('mini gráfico com o ponto final destacado', await d.page.evaluate(() => !!document.querySelector('#pesoHome .ph-spark polyline') && !!document.querySelector('#pesoHome .ph-dot')));
  await d.page.click('#pesoHome [data-pmeta]'); await d.page.waitForSelector('#gVal'); await sleep(300);
  await d.page.fill('#gVal', '86'); await d.page.click('#gSave'); await sleep(450);
  c = await txt(d.page, '#pesoHome');
  ok('com meta: barra (31%) e "Faltam 8,6 kg para 86 kg"', /Faltam 8,6 kg para 86 kg/.test(c) && /31%/.test(c), c);
  ok('com meta: o topo mostra 31% da meta', /31%da meta/.test(await txt(d.page, '#hello .hl-stats')), await txt(d.page, '#hello .hl-stats'));
  await d.page.click('#pesoHome [data-pesorem]'); await sleep(300);
  ok('"Criar lembrete semanal" leva aos Ajustes', await d.page.evaluate(() => view === 'ajustes'));
  ok('sem erros de JavaScript', !d.errs.length, d.errs); await d.ctx.close();
  d = await dev(browser, seed(BASE_W), { now: '2026-10-12T10:00:00-03:00', vp: { width: 320, height: 568 } });
  ok('iPhone SE (320×568): a perda e o peso atual aparecem sem rolar', await d.page.evaluate(() => { const r = document.querySelector('#hello .hl-stats').getBoundingClientRect(); return r.bottom < innerHeight - 80 && r.top > 0; }));
  await d.ctx.close();
  d = await dev(browser, seed([]), { now: '2026-10-12T10:00:00-03:00' });
  ok('sem nenhum peso: nada de números no topo e convite no cartão do peso', await d.page.evaluate(() => !document.querySelector('#hello .hl-stats') && /Comece pelo ponto de partida/.test(document.getElementById('pesoHome').textContent)));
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
    const hs = {}, shown = [], posted = [], focou = [], abriu = [], apagou = []; let janelas = [];
    const jan = (nome, url) => ({ url, focus: async () => { focou.push(nome); }, postMessage: x => posted.push(x) });
    let nucleo = '';
    const sb = { self: { addEventListener: (t, f) => { hs[t] = f; }, skipWaiting: async () => {}, registration: { scope: 'https://x/pontual/', showNotification: async (t, o) => shown.push({ t, o }) }, clients: { claim: async () => {}, openWindow: async u => abriu.push(u), matchAll: async () => janelas } },
      location: { origin: 'https://x' }, caches: { open: async () => ({}), keys: async () => ['tg-v11.53.0', 'tg-gifs-v1', 'taura-2026.12.23.3', 'domino-v5', 'caca-v5', 'mergulho-v2026.12.21', 'pontual-core-v1', 'pontual-core-v6', 'pontual-fonts-v1', nucleo], delete: async n => apagou.push(n) }, fetch: async () => ({}), Response: { error: () => ({}) }, URL, Promise, setTimeout, clearTimeout };
    const fonteSw = fs.readFileSync(SW, 'utf8'); nucleo = fonteSw.match(/CORE = '([^']+)'/)[1];
    vm.runInNewContext(fonteSw, sb);
    let pend; const wu = p => { pend = p; };
    hs.push({ data: { json: () => ({ title: 'Dia de pesagem', body: 'x', tag: 'pontual-peso-1', url: './?acao=registrar' }) }, waitUntil: wu }); await pend;
    hs.push({ data: { json: () => ({ title: 'Hora da aplicação', body: 'y', tag: 'pontual-1-hora', url: './?acao=registrar' }) }, waitUntil: wu }); await pend;
    ok('service worker: aviso de pesagem abre a pesagem; o da aplicação, o registro', shown[0].o.data.url === './?acao=pesar' && shown[1].o.data.url === './?acao=registrar', shown.map(s => s.o.data.url));
    janelas = [jan('forgex', 'https://x/treino-gym/'), jan('pontual', 'https://x/pontual/?acao=registrar')];
    hs.notificationclick({ notification: { close() {}, data: shown[0].o.data }, waitUntil: wu }); await pend;
    ok('service worker: com o app aberto, o toque no aviso de pesagem pede a pesagem', posted[0] && posted[0].acao === 'pesar', posted);
    ok('service worker: o toque no aviso traz o Pontual, não outro app aberto do mesmo endereço', focou.join() === 'pontual' && !abriu.length, { focou, abriu });
    janelas = [jan('forgex', 'https://x/treino-gym/')]; focou.length = 0;
    hs.notificationclick({ notification: { close() {}, data: shown[1].o.data }, waitUntil: wu }); await pend;
    ok('service worker: só com outro app aberto, o toque abre o Pontual', !focou.length && abriu.join() === './?acao=registrar', { focou, abriu });
    hs.activate({ waitUntil: wu }); await pend;
    ok('service worker: ao atualizar, apaga só as versões antigas do Pontual e não mexe nos outros apps', apagou.join() === 'pontual-core-v1,pontual-core-v6', apagou);
  }

  sec('Configuração inicial (primeiro uso)');
  d = await dev(browser, null, { wait: 900 });
  ok('aparelho novo: abre "Bem-vindo ao Pontual"', /Bem-vindo ao Pontual/.test(await txt(d.page, '#sheetTitle') || ''));
  await d.page.click('#stGo'); await sleep(400);
  ok('passo 1: nome', /Como podemos te chamar/.test(await txt(d.page, '#sheetTitle')));
  await d.page.fill('#stNome', 'Christopher Mello'); await d.page.click('#stOk'); await sleep(400);
  ok('passo 2: medicamento, com as marcas', /Qual é o seu medicamento/.test(await txt(d.page, '#sheetTitle')) && await d.page.evaluate(() => ['mounjaro', 'ozempic', 'wegovy', 'ozivy', 'saxenda', 'tirz-manip', 'outro'].every(id => document.querySelector('[data-mp="' + id + '"]'))));
  await d.page.click('#stOk'); ok('sem escolher, não segue', /Escolha o seu medicamento/.test(await toast(d.page)));
  await d.page.click('[data-mp="outro"]'); await d.page.click('#stOk'); ok('"Outro" pede o nome', /Escreva o nome/.test(await toast(d.page)));
  await d.page.click('[data-mp="ozempic"]'); await d.page.click('#stOk'); await sleep(400);
  ok('passo 3: áreas, dose da marca escolhida e próxima aplicação', /Sua aplicação/.test(await txt(d.page, '#sheetTitle')) && /0,25 mg/.test(await txt(d.page, '#stDose')) && !/2,5 mg/.test(await txt(d.page, '#stDose')));
  await d.page.click('[data-sta="coxas"]'); await d.page.click('[data-sta="bracos"]'); await d.page.click('[data-sta="barriga"]');
  ok('não deixa ficar sem nenhuma área', /pelo menos uma área/.test(await toast(d.page)));
  await d.page.click('#stDose [data-d="0.5"]'); await d.page.click('#stOk'); await sleep(450);
  await d.page.fill('#stKg', '9'); await d.page.click('#stOk');
  ok('passo 4: peso inválido é recusado', /entre 20 e 400/.test(await toast(d.page)));
  await d.page.fill('#stKg', '98,4'); await d.page.fill('#stCm', '1,75'); await d.page.click('#stOk'); await sleep(450);
  ok('passo 5: referência de peso adequado para 1,75 m (até 76,3 kg)', /até 76,3 kg é a faixa de peso adequado/.test(await txt(d.page, '#sheetBody')));
  await d.page.fill('#stGoal', '100'); await d.page.click('#stOk');
  ok('meta acima do peso de hoje é recusada', /abaixo do peso de hoje \(98,4 kg\)/.test(await toast(d.page)), await toast(d.page));
  await d.page.click('#stRef'); await d.page.click('#stOk'); await sleep(500);
  const st = await d.page.evaluate(() => ({ w: db.weights.map(x => x.kg), goal: db.settings.goalKg, cm: db.settings.heightCm, dose: db.settings.dose, next: db.settings.next, done: db.settings.setupDone, nome: db.settings.nome, med: db.settings.medId, areas: db.settings.areas }));
  ok('concluído: nome, medicamento, área, dose, próxima, peso, altura e meta salvos', st.w.join() === '98.4' && st.goal === 76.3 && st.cm === 175 && st.dose === 0.5 && st.next > 0 && st.done === 1 && st.nome === 'Christopher Mello' && st.med === 'ozempic' && st.areas === 'barriga', st);
  ok('mensagem final; a tela Início cumprimenta pelo primeiro nome e mostra o peso', /Tudo pronto/.test(await toast(d.page)) && /Christopher$/.test(await txt(d.page, '#hello .hl-t')) && /98,4kg/.test(await txt(d.page, '#pesoHome')));
  ok('o herói mostra o medicamento e a dose', /Ozempic · 0,5 mg/.test(await txt(d.page, '#heroMed')), await txt(d.page, '#heroMed'));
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

  sec('2.0 · Medicamento e caneta');
  d = await dev(browser, seed(BASE_W));
  ok('quem já usava com frasco manipulado: "Seu frasco", tirzepatida e o cálculo da seringa', /Seu frasco/.test(await txt(d.page, '#penTitle')) && /Tirzepatida manipulada/.test(await txt(d.page, '#vialCard')) && /Confirmar/.test(await txt(d.page, '#vialCard')) && !!(await d.page.$('#vialCard .calc')));
  ok('herói: "Tirzepatida · 5 mg"', /Tirzepatida · 5 mg/.test(await txt(d.page, '#heroMed')), await txt(d.page, '#heroMed'));
  await d.page.click('#vialCard [data-remedio]'); await d.page.waitForSelector('#mpOk'); await sleep(300);
  await d.page.click('[data-mp="wegovy"]'); await d.page.click('#mpOk'); await sleep(450);
  ok('troca para Wegovy: aviso, caneta e a dose volta para a inicial da marca (0,25 mg)', /Medicamento: Wegovy/.test(await toast(d.page)) && /Sua caneta/.test(await txt(d.page, '#penTitle')) && await d.page.evaluate(() => db.settings.medId === 'wegovy' && db.settings.dose === 0.25));
  await go(d.page, 'ajustes');
  c = await txt(d.page, '#doseChips');
  ok('Ajustes: doses do Wegovy (0,25 a 2,4 e 7,2 mg) e "Outra dose"', /0,25 mg/.test(c) && /1,7 mg/.test(c) && /2,4 mg/.test(c) && /7,2 mg/.test(c) && /Outra dose/.test(c) && !/12,5 mg/.test(c), c);
  ok('Ajustes: o frasco some e o estoque de canetas aparece', await d.page.evaluate(() => document.getElementById('frascoSec').hidden && !document.getElementById('estoqueSec').hidden));
  await d.page.click('#doseChips [data-outra]'); await d.page.fill('#ajOutraIn', '3,75'); await d.page.click('[data-outraok="ajOutra"]'); await sleep(300);
  ok('"Outra dose" aceita 3,75 mg e vira a dose atual', await d.page.evaluate(() => db.settings.dose === 3.75) && /3,75 mg/.test(await txt(d.page, '#doseChips [aria-pressed="true"]')));
  await d.page.evaluate(() => setRemedio('saxenda')); await d.page.evaluate(() => render()); await sleep(200);
  ok('Saxenda: diário (intervalo 1 dia, sem a escolha de intervalo) e dose 0,6 mg', await d.page.evaluate(() => db.settings.interval === 1 && db.settings.dose === 0.6 && document.getElementById('intervalRow').hidden));
  ok('Saxenda: a próxima aplicação é no dia seguinte à última', await d.page.evaluate(() => Math.round((nextDue() - lastEntry().ts) / 864e5) === 1));
  await d.page.evaluate(async () => { db.settings.estoque = 2; db.settings.estoqueAt = Date.now() - 1000; db.settings.dose = 3; await persist(); render(); });
  ok('Saxenda: 2 canetas de 18 mg a 3 mg por dia dão para 12 dias', /Dá para 12 dias/.test(await txt(d.page, '#estoqueCard')), await txt(d.page, '#estoqueCard'));
  await d.page.evaluate(() => setRemedio('outro', 'Retatrutida', 'frasco')); await d.page.evaluate(() => render());
  ok('"Outro" com nome livre e frasco', await d.page.evaluate(() => remNome() === 'Retatrutida' && formaAtual() === 'frasco' && !document.getElementById('frascoSec').hidden));
  ok('sem erros de JavaScript', !d.errs.length, d.errs); await d.ctx.close();

  d = await dev(browser, seed(BASE_W, { conc: '', lot: '', medId: 'mounjaro', estoque: 2, estoqueAt: T('2026-10-01T12:00:00-03:00') }));
  ok('Mounjaro: "Sua caneta" e estoque contado (2 doses − 1 aplicação = 1)', /Sua caneta/.test(await txt(d.page, '#penTitle')) && /Última dose/.test(await txt(d.page, '#vialCard')), await txt(d.page, '#vialCard'));
  await d.page.click('#quickAdd'); await d.page.waitForSelector('#fSave'); await sleep(300);
  ok('formulário de caneta: lote da caneta, sem concentração nem conta de seringa', await d.page.evaluate(() => /Lote da caneta/.test(document.getElementById('sheetBody').textContent) && document.getElementById('fConc').type === 'hidden' && !document.getElementById('fCalc')));
  await d.page.click('#fDoses [data-outra]'); await d.page.fill('#fOutraIn', '6'); await d.page.click('[data-outraok="fOutra"]'); await sleep(200);
  await d.page.click('#fSave'); await sleep(600);
  ok('registrar com "Outra dose" (6 mg) salva a dose e avisa o estoque zerado', await d.page.evaluate(() => lastEntry().dose === 6) && /estoque zerado/.test(await toast(d.page)), await toast(d.page));
  ok('aviso no celular cita o medicamento', await d.page.evaluate(() => { const p = reminderPlan({ ts: Date.now() + 864e5, manual: false }); return p.some(x => /^Mounjaro 6 mg · local sugerido/.test(x.body)); }));
  ok('relatório traz o medicamento', await d.page.evaluate(() => /Medicamento: Mounjaro \(tirzepatida\)/.test(reportText(reportModel(0)))));
  ok('sem erros de JavaScript', !d.errs.length, d.errs); await d.ctx.close();

  sec('2.0 · Rodízio só nas áreas escolhidas');
  const BEL = ['abd-1', 'abd-5', 'abd-3', 'abd-7'].map((z, i) => Object.assign(E('b' + i, new Date(T('2026-09-17T21:00:00-03:00') + i * 7 * DAY).toISOString(), 5), { zoneId: z }));
  d = await dev(browser, seed(BASE_W, {}, BEL));
  ok('quem só aplicou na barriga: o app entende que é só barriga', await d.page.evaluate(() => areasOn().join() === 'barriga' && suggestZone().g === 'Barriga'));
  ok('a sugestão nunca manda para a coxa ou o braço', await d.page.evaluate(() => { const out = []; for (let i = 0; i < 12; i++) { const z = suggestZone(); out.push(z.g); db.entries.push({ id: 'x' + i, ts: lastEntry().ts + 7 * 864e5, zoneId: z.id, x: z.cx, y: z.cy, dose: 5, u: 1 }); } return out.every(g => g === 'Barriga'); }));
  await d.page.evaluate(() => { db.entries = db.entries.filter(e => !/^x/.test(e.id)); render(); });
  await go(d.page, 'mapa');
  ok('Aplicações: só os 8 pontos da barriga no descanso; coxas e braços apagados no mapa', await d.page.evaluate(() => document.querySelectorAll('#rotGrid .rot').length === 8 && document.querySelectorAll('#zones .zone.off').length === 6));
  await d.page.click('#areasCard [data-area="coxas"]'); await sleep(250);
  ok('marcar Coxas inclui as coxas no rodízio (12 pontos)', await d.page.evaluate(() => db.settings.areas === 'barriga,coxas' && document.querySelectorAll('#rotGrid .rot').length === 12));
  await d.page.click('#areasCard [data-area="barriga"]'); await sleep(250);
  ok('só Coxas: a sugestão vai para a coxa', await d.page.evaluate(() => suggestZone().g === 'Coxa' && db.settings.areas === 'coxas'));
  await d.page.click('#areasCard [data-area="coxas"]'); await sleep(250);
  ok('não deixa o rodízio sem nenhuma área', /pelo menos uma área/.test(await toast(d.page)) && await d.page.evaluate(() => db.settings.areas === 'coxas'));
  await d.page.click('#areasCard [data-jump]'); await sleep(300);
  ok('"Ver no mapa" seleciona o ponto sugerido', await d.page.evaluate(() => selectedZone === suggestZone().id && !document.getElementById('zoneInfo').hidden));
  await d.page.evaluate(() => openEntry(null, suggestZone().id, null)); await sleep(350);
  ok('formulário: áreas fora do rodízio ficam num grupo à parte', await d.page.evaluate(() => { const g = document.querySelector('#fZone optgroup'); return !!g && g.label === 'Fora do seu rodízio' && g.querySelectorAll('option').length === 10; }));
  await d.page.evaluate(() => closeSheet()); await sleep(350);
  ok('primeira vez: depois do ponto 1 a sugestão vai para o lado oposto (ponto 5)', await d.page.evaluate(() => { const keep = db.entries; db.entries = [{ id: 'q1', ts: Date.now() - 864e5, zoneId: 'abd-1', x: 180, y: 191, dose: 5, u: 1 }]; db.settings.areas = 'barriga'; const z = suggestZone().id; db.entries = keep; return z === 'abd-5'; }));
  ok('sem erros de JavaScript', !d.errs.length, d.errs); await d.ctx.close();

  sec('2.0 · Registro do dia');
  d = await dev(browser, seed(BASE_W));
  await d.page.click('#diaCard [data-agua]'); await sleep(250);
  ok('um toque soma um copo (250 mL)', /\+1 copo · 0,25 L hoje/.test(await toast(d.page)) && await d.page.evaluate(() => { const r = db.meas.find(m => m.id === 'd20261015-agua'); return r && r.v === 0.25 && r.k === 'agua'; }));
  await d.page.click('#plusBtn'); await d.page.waitForSelector('[data-q="dia"]'); await sleep(300);
  ok('botão +: seis atalhos', await d.page.evaluate(() => document.querySelectorAll('#qWrap [data-q]').length === 6));
  await d.page.click('[data-q="dia"]'); await d.page.waitForSelector('#dOk'); await sleep(300);
  await d.page.click('[data-h="4"]'); await d.page.click('[data-pr="10"]'); await d.page.click('[data-pr="10"]'); await d.page.click('[data-ag="0.25"]');
  await d.page.click('[data-sx="nausea"][data-n="2"]'); await d.page.click('[data-sx="dorab"][data-n="3"]');
  ok('dor forte na barriga mostra o alerta de procurar avaliação', /avaliação médica no mesmo dia/.test(await txt(d.page, '#dAlert')) && await d.page.evaluate(() => !document.getElementById('dAlert').hidden));
  await d.page.click('[data-sx="dorab"][data-n="3"]');
  ok('desmarcar tira o alerta', await d.page.evaluate(() => document.getElementById('dAlert').hidden));
  await d.page.click('#dOk'); await sleep(500);
  ok('salvo: humor, água, proteína e náusea média', await d.page.evaluate(() => { const D = diaInfo('2026-10-15'); return D.humor === 4 && D.agua === 0.5 && D.prot === 20 && D.sx.nausea === 2 && !D.sx.dorab; }));
  c = await txt(d.page, '#diaCard');
  ok('cartão "Seu dia" atualizado', /0,5 L de 2 L/.test(c) && /20 g/.test(c) && /Bem/.test(c) && /Náusea \(médio\)/.test(c), c);
  ok('semana: hoje marcado com registro do dia', await d.page.evaluate(() => { const b = document.querySelector('#weekStrip .wk.hoje'); return !!b && !!b.querySelector('.k-di') && !!b.querySelector('.k-ap') === false; }));
  ok('o registro do dia não aparece como medida em Medições', await d.page.evaluate(() => { renderMedResumo(); return !/medida/.test(document.getElementById('medResumo').textContent); }));
  ok('viaja pela sincronização das medidas (chave de até 16 letras)', await d.page.evaluate(() => db.meas.every(m => { const o = measOut(m), back = measIn(m.id, o); return back && back.k === m.k && back.v === m.v; })));
  await d.page.evaluate(() => openDia('2026-10-14')); await sleep(350);
  ok('dia anterior: título com a data e a aplicação do dia listada', /14 de outubro/.test(await txt(d.page, '#sheetTitle')));
  await d.page.evaluate(() => closeSheet()); await sleep(350);
  await go(d.page, 'diario');
  ok('Progresso: sintomas com a náusea', /Náusea1 dia/.test(await txt(d.page, '#sxCard')), await txt(d.page, '#sxCard'));
  ok('sem erros de JavaScript', !d.errs.length, d.errs); await d.ctx.close();

  sec('2.0 · Nível estimado e Progresso');
  d = await dev(browser, seed(BASE_W, { goalKg: 86, heightCm: 175 }, sd));
  const pk = await d.page.evaluate(() => { const p = PK.tirz, e = [{ ts: 0, dose: 5 }]; const v = h => nivelEm(h * 3600000, p, e); let pico = 0, ph = 0; for (let h = 1; h < 200; h++) if (v(h) > pico) { pico = v(h); ph = h; } return { ph, pico: +pico.toFixed(2), d7: +v(168).toFixed(2) }; });
  ok('modelo da tirzepatida: pico entre 18 e 36 h e perto da metade do pico em 7 dias (meia-vida de 5 dias)', pk.ph >= 18 && pk.ph <= 36 && pk.d7 / pk.pico > 0.38 && pk.d7 / pk.pico < 0.55, pk);
  ok('Início: cartão do nível com gráfico desenhado', await d.page.evaluate(() => !document.getElementById('nivelSec').hidden && document.querySelector('#nivelCard canvas').width > 0));
  await go(d.page, 'diario'); await sleep(500);
  c = await txt(d.page, '#resTiles');
  ok('Progresso: perdido, % do inicial, ritmo, IMC, meta e semanas', /−3,8 kg/.test(c) && /−3,9%/.test(c) && /IMC30,9/.test(c) && /8,6 kg/.test(c) && /sem\./.test(c), c);
  ok('peso por dose: legenda com as doses e uma linha por mudança de dose', await d.page.evaluate(() => !document.getElementById('pdSec').hidden && document.querySelectorAll('#pdCard .dleg span').length >= 1 && document.querySelectorAll('#pdCard .dsrow').length === mudancasDose().length));
  ok('nível: escolha de período e texto explicando que é estimativa', !!(await d.page.$('#nvCard [data-nvd]')) && /Não é exame de sangue/.test(await txt(d.page, '#nvCard')));
  await d.page.click('#nvCard [data-nvd="90"]'); await sleep(200);
  ok('período de 3 meses selecionado', await d.page.evaluate(() => nvDias === 90 && document.querySelector('#nvCard [data-nvd="90"]').getAttribute('aria-pressed') === 'true'));
  ok('jornada sem fotos: convite para a primeira foto', /Adicionar a primeira foto/.test(await txt(d.page, '#jorCard')));
  c = await txt(d.page, '#conqN');
  ok('conquistas: contagem e "Ver todas"', /^\d+ de 19$/.test(c) && await d.page.evaluate(() => document.querySelectorAll('#conqGrid .cq').length === 6), c);
  await d.page.click('[data-conqtodas]'); await sleep(150);
  ok('"Ver todas" mostra as 19', await d.page.evaluate(() => document.querySelectorAll('#conqGrid .cq').length === 19));
  await go(d.page, 'mapa'); await sleep(300);
  ok('Aplicações: calendário do mês com as aplicações e a próxima prevista', await d.page.evaluate(() => document.querySelectorAll('#calCard .cal-d.ap').length >= 1 && !!document.querySelector('#calCard .cal-d.prox, #calCard .cal-d.hoje')));
  await d.page.click('[data-cal="-1"]'); await sleep(150);
  ok('calendário volta um mês', /setembro de 2026/.test(await txt(d.page, '#calCard .cal-h')));
  ok('sem erros de JavaScript', !d.errs.length, d.errs); await d.ctx.close();

  sec('2.0 · Ajustes novos sincronizam');
  d = await dev(browser, seed(BASE_W, { nome: 'Ana', medId: 'ozivy', areas: 'barriga,bracos', estoque: 3, estoqueAt: 5, aguaMeta: 3, protMeta: 90 }));
  const sOut = await d.page.evaluate(() => settingsOut());
  ok('vão para a nuvem: nome, medicamento, áreas, estoque e metas', sOut.nome === 'Ana' && sOut.medId === 'ozivy' && sOut.areas === 'barriga,bracos' && sOut.estoque === 3 && sOut.estoqueAt === 5 && sOut.aguaMeta === 3 && sOut.protMeta === 90, sOut);
  const ar = await d.page.evaluate(() => { applyRemoteSettings({ u: Date.now(), dose: 1, interval: 7, nome: 'Bia', medId: 'mounjaro', areas: 'coxas', estoque: 4, estoqueAt: 9, aguaMeta: 2.5, protMeta: 0 }); return { n: db.settings.nome, m: db.settings.medId, a: db.settings.areas, e: db.settings.estoque, g: db.settings.aguaMeta, p: db.settings.protMeta }; });
  ok('e voltam de outro aparelho', ar.n === 'Bia' && ar.m === 'mounjaro' && ar.a === 'coxas' && ar.e === 4 && ar.g === 2.5 && ar.p === 0, ar);
  await d.ctx.close();

  sec('2.1 · O corpo no formulário de aplicação');
  const SOB = ['abd-1', 'abd-5', 'abd-3', 'abd-7'].map((z, i) => Object.assign(E('c' + i, new Date(T('2026-09-17T21:00:00-03:00') + i * 7 * DAY).toISOString(), 5), { zoneId: z }));
  const corpo = p => p.evaluate(() => { const s = document.getElementById('fCorpoSvg'), g = document.getElementById('fSave'), on = s.querySelector('.fz-on'), pt = s.querySelector('.fz-pt'), z = document.getElementById('fZone').value, zz = zoneById(z);
    return { cam: s.getAttribute('viewBox').split(' ').map(n => Math.round(+n)).join(' '), z, noLugar: !!on && +on.getAttribute('cx') === zz.cx && +on.getAttribute('cy') === zz.cy, x: g.dataset.x, y: g.dataset.y, ponto: pt ? pt.getAttribute('cx') + ' ' + pt.getAttribute('cy') : '', chips: document.getElementById('fAreas').hidden ? '' : document.getElementById('fAreas').textContent, outra: !document.getElementById('fOutraArea').hidden, info: document.getElementById('fZoneInfo').textContent, rotulo: s.getAttribute('aria-label') }; });
  const toca = async (p, x, y) => { const c = await p.evaluate(([x, y]) => { const s = document.getElementById('fCorpoSvg'), r = s.getBoundingClientRect(), v = s.viewBox.baseVal; return [r.left + (x - v.x) / v.width * r.width, r.top + (y - v.y) / v.height * r.height]; }, [x, y]); await p.mouse.click(c[0], c[1]); await sleep(120); };
  const abreForm = async p => { await p.click('#quickAdd'); await p.waitForSelector('#fCorpoSvg'); await sleep(1300); };
  d = await dev(browser, seed(BASE_W, {}, SOB));
  await abreForm(d.page); let k = await corpo(d.page); const sg = await d.page.evaluate(() => suggestZone().id);
  ok('"Registrar aplicação" na Início mostra o corpo perto da barriga, com o ponto sugerido marcado', k.cam === '70 167 220 162' && k.z === sg && k.noLugar && !k.ponto && /^Sugerido · ainda não usado/.test(k.info), k);
  ok('quem só usa a barriga não vê coxas nem braços, só "Foi em outra área?"', k.chips === '' && k.outra, k);
  ok('cada ponto da barriga tem tamanho de dedo (44 px ou mais)', await d.page.evaluate(() => Array.from(document.querySelectorAll('#fPontos .fz-n')).length === 8 && Array.from(document.querySelectorAll('#fPontos ellipse[stroke]')).every(e => { const r = e.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; })));
  await toca(d.page, 147, 240); k = await corpo(d.page);
  ok('tocar no corpo marca o ponto tocado, no lugar exato, e a lista de texto acompanha', k.z === 'abd-7' && k.noLugar && Math.abs(k.x - 147) < 1.2 && Math.abs(k.y - 240) < 1.2 && k.ponto === k.x + ' ' + k.y && /^Última vez aqui há 6 dias/.test(k.info) && /Marcado: Barriga 7/.test(k.rotulo), k);
  await toca(d.page, 180, 236); const nada = await corpo(d.page);
  ok('tocar no umbigo não muda nada', nada.z === 'abd-7' && nada.x === k.x, nada);
  await toca(d.page, 168, 281); ok('entre dois pontos vale o mais perto do dedo', (await corpo(d.page)).z === 'abd-5');
  await toca(d.page, 147, 240);
  await d.page.click('#fOutraArea'); await sleep(100); await d.page.click('[data-fa="Coxa"]'); await sleep(700); k = await corpo(d.page);
  ok('"Foi em outra área?" → Coxas: a câmera desce, já marca um ponto da coxa e avisa que é fora do rodízio', k.cam === '70 316 220 162' && /^cox-/.test(k.z) && k.noLugar && k.x === '' && /fora do seu rodízio/.test(k.info) && !k.outra && k.chips === 'BarrigaCoxasBraços', k);
  await d.page.click('[data-fa="Barriga"]'); await sleep(700); k = await corpo(d.page);
  ok('voltar para a Barriga devolve o ponto que estava marcado', k.cam === '70 167 220 162' && k.z === 'abd-7' && Math.abs(k.x - 147) < 1.2, k);
  await d.page.selectOption('#fZone', 'bra-e'); await sleep(700); k = await corpo(d.page);
  ok('escolher pela lista também funciona: o desenho vai para o braço', k.cam === '70 69 220 162' && k.z === 'bra-e' && k.noLugar && k.x === '', k);
  await d.page.selectOption('#fZone', 'abd-3'); await sleep(700); await toca(d.page, 221, 230);
  await d.page.click('#fSave'); await sleep(600);
  const sv = await d.page.evaluate(() => { const e = lastEntry(); return { z: e.zoneId, x: e.x, y: e.y, id: e.id }; });
  ok('salvar guarda o ponto e o lugar tocado', sv.z === 'abd-3' && Math.abs(sv.x - 221) < 1.2 && Math.abs(sv.y - 230) < 1.2, sv);
  await d.page.evaluate(id => openEntry(db.entries.find(e => e.id === id), null, null), sv.id); await sleep(1300); k = await corpo(d.page);
  ok('editar abre com o ponto no lugar em que foi salvo', k.z === 'abd-3' && k.ponto === sv.x + ' ' + sv.y && !/Sugerido/.test(k.info), k);
  await d.page.click('#fSave'); await sleep(600);
  ok('salvar a edição sem mexer não tira o ponto do lugar', await d.page.evaluate(s => { const e = db.entries.find(e => e.id === s.id); return e.zoneId === s.z && e.x === s.x && e.y === s.y; }, sv));
  await go(d.page, 'mapa'); await d.page.evaluate(() => { const s = document.getElementById('bodyMap'); s.scrollIntoView({ block: 'center' }); }); await sleep(250);
  const mp = await d.page.evaluate(() => { const r = document.getElementById('bodyMap').getBoundingClientRect(); return [r.left + 210 / 360 * r.width, r.top + 262 / 560 * r.height]; });
  await d.page.mouse.click(mp[0], mp[1]); await sleep(250); await d.page.click('#ziAdd'); await sleep(1300); k = await corpo(d.page);
  ok('tocar no mapa e "Registrar aqui" abre com aquele ponto marcado', k.z === 'abd-4' && Math.abs(k.x - 210) < 1.5 && Math.abs(k.y - 262) < 1.5 && k.ponto !== '', k);
  ok('sem erros de JavaScript', !d.errs.length, d.errs); await d.ctx.close();
  d = await dev(browser, seed(BASE_W, { areas: 'barriga,coxas' }, SOB), { calm: true });
  await d.page.click('#quickAdd'); await d.page.waitForSelector('#fCorpoSvg'); await sleep(60); k = await corpo(d.page);
  ok('duas áreas no rodízio: aparecem as duas e a sugestão abre na área certa', k.chips === 'BarrigaCoxas' && k.outra && k.noLugar, k);
  ok('com "reduzir movimento" ligado, abre direto na área, sem animação', k.cam !== '-208 -3 776 571' && /^70 (167|316) 220 162$/.test(k.cam), k.cam);
  await d.ctx.close();
  d = await dev(browser, seed(BASE_W, {}, SOB), { vp: { width: 320, height: 568 } });
  ok('Início: miniatura do corpo com o ponto sugerido em destaque', await d.page.evaluate(() => { const z = suggestZone(), on = document.querySelector('#heroMini .mc-on'); return +on.getAttribute('cx') === z.cx && +on.getAttribute('cy') === z.cy && document.querySelectorAll('#heroMini .mc-p').length === 7; }));
  await abreForm(d.page);
  ok('320×568: o corpo inteiro da área e o botão Salvar aparecem juntos, sem rolar', await d.page.evaluate(() => { const c = document.getElementById('fCorpo').getBoundingClientRect(), s = document.getElementById('fSave').getBoundingClientRect(); return c.top > 0 && c.bottom < s.top && s.bottom <= innerHeight; }));
  await d.page.evaluate(() => closeSheet()); await sleep(350);
  await go(d.page, 'mapa');
  const cal = await d.page.evaluate(() => { const c = document.getElementById('calCard').getBoundingClientRect(); return { cartao: c.right, coluna: Math.max(...Array.from(document.querySelectorAll('#calCard .cal-d')).map(x => x.getBoundingClientRect().right)) }; });
  ok('320 px: as sete colunas do calendário cabem dentro do cartão', cal.coluna <= cal.cartao - 8, cal);
  await d.ctx.close();

  sec('Acessibilidade');
  for (const tema of ['light', 'dark']) {
    d = await dev(browser, seed(BASE_W, { goalKg: 86, heightCm: 175, theme: tema }, sd));
    for (const v of ['hoje', 'mapa', 'diario', 'ajustes', 'medidas']) {
      await go(d.page, v); await sleep(900);
      const t = await d.page.evaluate(() => Array.from(document.querySelectorAll('.icon-btn, .linkbtn, .chip, .mhist, .btn')).filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top > 80 && r.bottom < innerHeight - 110; })
        .filter(e => { const r = e.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; const hit = y => { const x = document.elementFromPoint(cx, y); return x && (x === e || e.contains(x)); }; return !(hit(cy - 18) && hit(cy + 18)) && !(r.height >= 40); })
        .map(e => (e.id || e.className) + ' "' + e.textContent.trim().slice(0, 20) + '"'));
      ok('[' + tema + '/' + v + '] todo botão tem pelo menos 40 px de altura ou 44 px de área de toque', !t.length, t);
      if (AXE) {
        await d.page.addScriptTag({ content: AXE });
        const r = await d.page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(x => x.id + ' (' + x.nodes.length + '): ' + x.nodes.slice(0, 2).map(n => n.target[0]).join(' | ')));
        ok('[' + tema + '/' + v + '] axe: nenhuma falha de WCAG 2.1 AA (contraste, rótulos, papéis)', !r.length, r);
      }
    }
    await go(d.page, 'hoje'); await d.page.click('#quickAdd'); await d.page.waitForSelector('#fCorpoSvg'); await sleep(1300); await d.page.click('#fOutraArea'); await sleep(200);
    if (AXE) { const r = await d.page.evaluate(async () => (await axe.run(document.getElementById('sheet'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(x => x.id + ' (' + x.nodes.length + '): ' + x.nodes.slice(0, 3).map(n => n.target[0]).join(' | '))); ok('[' + tema + '] axe: formulário de aplicação com o corpo sem falhas', !r.length, r); }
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
    for (const [v, open, wait, close] of [['hoje', '#pesoHome [data-pesar]', '#wSave', '#wNo'], ['hoje', '#quickAdd', '#fSave', '#fCancel'], ['medidas', '#subAct', '#mrSave', '#mrNo'], ['medida', '#goalBtn', '#gSave', '#gNo'], ['medidas', '#mImc .mhist', '#icGoal', '#icNo'], ['diario', '#repBtn', '#repPrev', '#repNo'], ['hoje', '#plusBtn', '#qWrap', null], ['hoje', '#diaSec [data-dia]', '#dOk', '#dNo'], ['hoje', '#vialCard [data-remedio]', '#mpOk', '#mpNo'], ['hoje', '#vialCard [data-vial]', '#vSave', '#vNo']]) {
      await go(d.page, v, 'peso'); await d.page.click(open); await d.page.waitForSelector(wait); await sleep(330); if (close) await d.page.click(close); else await d.page.evaluate(() => closeSheet()); await sleep(380);
    }
    await go(d.page, 'hoje'); await d.page.click('#quickAdd'); await d.page.waitForSelector('#fSave'); await sleep(300); await d.page.click('#fSave'); await sleep(500);
    ok('[' + tema + '] registrar uma aplicação leva ao mapa com o aviso', await d.page.evaluate(() => view === 'mapa') && /Registrado em/.test(await toast(d.page)));
    ok('[' + tema + '] 9 telas e 11 folhas sem nenhum erro de JavaScript', !d.errs.length, d.errs);
    await d.ctx.close();
  }

  console.log(`\n════ ${pass} passaram · ${fail} falharam ════`);
  if (fail) console.log('Falhas:', failures.join(' | '));
  await browser.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ERRO NO TESTE:', e); process.exit(2); });
