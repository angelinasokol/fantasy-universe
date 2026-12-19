'use strict';

const $ = selector => document.querySelector(selector);
const menu = $('#menu');
const panel = $('#panel');
const content = $('#content');
const bookById = id => catalog.find(b => b.id === id);
const cover = b => '<img src="assets/web/' + b.id + '.webp" alt="' + b.title + '">';
const safe = str => String(str ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
const action = (name, title, id = '', style = 'action') =>
  '<button class="' + style + '" data-action="' + name + '" data-id="' + safe(id) + '">' + safe(title) + '</button>';
const link = (name, title, id) => action(name, title, id, 'text-link');

const mobile = matchMedia('(max-width:600px)');
const tablet = matchMedia('(max-width:760px)');
function shelves() {
  const count = mobile.matches ? 2 : tablet.matches ? 3 : 5;
  let html = '';
  for (let i=0; i<catalog.length; i+=count) {
    html += '<div class="shelf">' + catalog.slice(i,i+count).map(b =>
      '<button class="book" data-action="book" data-id="' + b.id + '" aria-haspopup="dialog">' +
      cover(b) + '</button>').join('') + '</div>';
  }
  $('#rows').innerHTML = html;
}
shelves();
[mobile,tablet].forEach(m => m.addEventListener('change', shelves));

const demo = !document.querySelector('meta[name=store-api]');
const cache = new Map();
function readKey(key) {
  try { return localStorage.getItem('fu:' + key) ?? cache.get(key); }
  catch { return cache.get(key); }
}
function writeKey(key, value) {
  cache.set(key,String(value));
  try { localStorage.setItem('fu:' + key, String(value)); } catch {}
}
const demoText = [
  'На рассвете в библиотеке обнаружилась лишняя дверь. Накануне здесь стоял шкаф с атласами, и Ася могла поклясться, что сама задвинула на верхнюю полку последний том.\n\nНа медной ручке висела записка. «Пожалуйста, верните море до четверга».\n\nСегодня была среда. За дверью кричали чайки.',
  'В кармане нашёлся старый читательский билет. Чернила расплылись, но на обороте ещё можно было разобрать адрес и крошечную карту залива.\n\nАся прижала билет к замочной скважине. Шум прибоя стал отчётливее. На полу остались две мокрые ступни и тонкая полоска песка.'
];
let state = {books:{}, orders:[], user:null, admin:false};
let current = '';
let chapterIndex = 0;
let requestNumber = 0;

async function api(path, data) {
  const response = await fetch('/api/' + path, {
    method: data ? 'POST' : 'GET',
    headers: data ? {'Content-Type':'application/json','X-Book-Request':'1'} : {},
    body: data ? JSON.stringify(data) : undefined
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Не удалось выполнить запрос.');
  return result;
}
async function refresh() {
  if (demo) {
    state.books = Object.fromEntries(catalog.map(b => [b.id, {
      price: 199, free: 1, titles:['Дверь в библиотеке','Карта залива'], available:true
    }]));
    state.orders = catalog.filter(b => readKey('demo-' + b.id) === 'yes')
      .map(b => ({book:b.id, status:'paid'}));
  } else {
    state = await api('state');
  }
  $('#manage').hidden = !state.admin;
  const session = $('#session');
  session.hidden = demo;
  session.dataset.action = state.user ? 'logout' : 'login';
  session.textContent = state.user ? 'Выйти' : 'Войти';
  $('#mode').textContent = demo ? 'Демонстрация магазина. Платежи отключены.' : state.user || '';
}
const ready = refresh().catch(() => { $('#mode').textContent = 'Магазин временно недоступен.'; });
const orderFor = id => state.orders.find(o => o.book === id);
const owned = id => orderFor(id)?.status === 'paid';
function show(html, mode = '') {
  requestNumber++;
  if (menu.open) menu.close();
  panel.className = mode;
  content.innerHTML = html;
  $('#error').textContent = '';
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
  panel.querySelector('.close').focus({preventScroll:true});
}
function title(s) { return '<h2 id="panelTitle">' + safe(s) + '</h2>'; }
function author() {
  show(`<div class="details">
    <img src="assets/web/portrait.webp" alt="Наталья Маменишкис">
    <div>${title('Наталья Маменишкис')}
    <p>Пишу фантастические повести и романтическое фэнтези. В моих книгах путешествие к океану может открыть тайну прошлого, а поездка в Ирландию — разбудить магический дар.</p>
    <p>Заглядывайте ко мне ВКонтакте. Буду рада узнать, кого из героев вы запомнили больше всего.</p>
    <div class="controls">
      <a class="text-link" href="https://vk.ru/id288601872" target="_blank" rel="noopener noreferrer">Личная страница</a>
      <a class="text-link" href="https://vk.ru/club244021518" target="_blank" rel="noopener noreferrer">Сообщество</a>
    </div></div></div>`);
}
const price = n => Number(n).toLocaleString('ru-RU') + ' ₽';
function buyButton(id) {
  const info = state.books[id];
  if (owned(id)) return '';
  if (orderFor(id)) return action('checkout','Мой заказ',id);
  if (!info?.available) return '';
  return action('checkout','Купить за ' + price(info.price),id);
}
function details(id) {
  current = id;
  const b = bookById(id);
  const info = state.books[id];
  const canRead = info?.titles.length && (info.free || owned(id));
  const readLabel = owned(id) ? (readKey(progressKey(id)) ? 'Продолжить чтение' : 'Читать книгу') : 'Читать фрагмент';
  const synopsis = info?.intro || b.intro;
  const unavailable = !canRead && !info?.available && !orderFor(id);
  show(`<article class="details">${cover(b)}<div>
    ${title(b.title)}<p class="meta">${safe(b.genre)}${b.age ? ' · '+b.age : ''}</p>
    ${synopsis ? '<p>'+safe(synopsis)+'</p>' : ''}
    ${unavailable ? '<p>Главы пока не опубликованы.</p>' : ''}
    ${demo ? '<p class="note">Демонстрация магазина. Цена условная, в читалке — образец вёрстки.</p>' : ''}
    <div class="controls">${canRead ? action('read',readLabel,id) : ''}${buyButton(id)}</div>
  </div></article>`);
}
function library() {
  if (!demo && !state.user) return login(false);
  const rows = state.orders.map(o => {
    const b = bookById(o.book);
    return '<button class="entry" data-action="book" data-id="'+b.id+'">'+cover(b)+'<span>'+b.title+
      '<br><small>'+(owned(b.id) ? 'Читать' : 'Ожидает подтверждения')+'</small></span></button>';
  }).join('');
  show(title('Моя библиотека') + (rows || '<p>В библиотеке пока нет книг.</p>') +
    (demo ? '<p class="note">Здесь хранятся тестовые покупки в этом браузере.</p>' : '') +
    '<div class="controls"><a class="action" href="#catalog" data-action="close">К книгам</a>' +
    (demo && rows ? link('reset','Очистить тестовые покупки') : '') + '</div>');
}
function checkout(id) {
  current = id;
  const b = bookById(id), info = state.books[id], order = orderFor(id);
  if (owned(id)) return details(id);
  if (order) {
    show(title('Заказ №' + order.id) + '<p>«'+b.title+'» · '+price(order.price)+'</p>'+
      '<p class="prose">'+safe(state.instructions)+'</p><p>Книга откроется после подтверждения оплаты автором.</p>'+
      '<div class="controls">'+action('library','В библиотеку')+link('recheck','Проверить статус',id)+'</div>');
    return;
  }
  if (!info?.available) return details(id);
  const notice = demo ? 'Тестовый заказ. Деньги не списываются. В библиотеке откроется демонстрационный текст.'
    : 'Оплату подтверждает автор. После оформления вы увидите номер заказа и инструкции по оплате.';
  show(title(demo ? 'Тестовая покупка' : 'Оформление заказа') +
    '<p>«'+b.title+'» · '+price(info.price)+'</p><p class="note">'+notice+'</p>'+
    '<div class="controls">'+ action('order',demo ? 'Проверить покупку' : state.user ? 'Оформить заказ' : 'Войти и оформить',id)+
    link('book','Вернуться к книге',id)+'</div>');
}
async function orderBook(id) {
  if (demo) writeKey('demo-' + id,'yes');
  else {
    if (!state.user) return login(false,id);
    await api('order',{book:id, price:state.books[id].price});
  }
  await refresh();
  if (!owned(id)) return checkout(id);
  show(title('Книга в библиотеке')+'<p>«'+bookById(id).title+'»</p>'+
    '<p class="note">Тестовая покупка завершена. Деньги не списаны.</p><div class="controls">'+
    action('read','Читать',id)+link('library','Моя библиотека')+'</div>');
}
function progressKey(id) { return 'progress-' + (demo ? 'demo' : state.user || 'guest') + '-' + id; }
function progress(id) {
  try { return JSON.parse(readKey(progressKey(id))) || {}; } catch { return {}; }
}
function setSize(delta) {
  const size = Math.min(30,Math.max(16,(Number(readKey('font')) || 20) + delta));
  panel.style.setProperty('--size',size+'px');
  writeKey('font',size);
}
async function reader(id,index) {
  current = id;
  const info = state.books[id];
  const limit = owned(id) ? info.titles.length : Math.min(info.free,info.titles.length);
  const previous = progress(id);
  const n = index ?? previous.index ?? 0;
  if (!Number.isInteger(n) || n < 0 || n >= limit) return details(id);
  const serial = ++requestNumber;
  const body = demo ? demoText[n] : (await api('chapter?book='+id+'&index='+n)).text;
  if (serial !== requestNumber) return;
  chapterIndex = n;
  const options = info.titles.slice(0,limit).map((name,i) =>
    '<option value="'+i+'" '+(n===i?'selected':'')+'>'+ (i+1)+'. '+safe(name)+'</option>').join('');
  const end = n+1 < limit ? action('next','Следующая глава',id) :
    limit < info.titles.length ? '<span>Конец бесплатного фрагмента</span>'+buyButton(id) : '<span>Конец книги</span>';
  show(`<div class="read-tools">
      ${link('book','К книге',id)}
      <button data-action="smaller" aria-label="Уменьшить шрифт">А−</button>
      <button data-action="larger" aria-label="Увеличить шрифт">А+</button>
      <button data-action="theme">${readKey('light')==='yes'?'Тёмная тема':'Светлая тема'}</button>
      <select aria-label="Оглавление" id="toc">${options}</select>
    </div>
    <p class="meta">${demo ? 'Образец вёрстки · Тестовый текст, не отрывок из книги' : bookById(id).title}</p>
    ${title(info.titles[n])}<div class="prose">${safe(body)}</div>
    <div class="controls">${n ? link('back','Назад',id) : ''}${end}</div>`,
    'reading' + (readKey('light')==='yes'?' light':''));
  setSize(0);
  panel.scrollTop = n === previous.index ? Number(previous.top) || 0 : 0;
  remember();
}
function remember() {
  if (panel.open && panel.classList.contains('reading'))
    writeKey(progressKey(current), JSON.stringify({index:chapterIndex,top:panel.scrollTop}));
}
panel.addEventListener('scroll',remember,{passive:true});
panel.addEventListener('change',e=>{
  if (e.target.id==='toc') reader(current, Number(e.target.value)).catch(problem);
});
function login(signup, id='') {
  show(title(signup ? 'Регистрация' : 'Вход в библиотеку') +
    `<form data-kind="${signup?'register':'login'}" data-id="${id}">
    <label>Электронная почта<input type="email" name="email" required autocomplete="email"></label>
    <label>Пароль<input type="password" name="password" required minlength="10" maxlength="128" placeholder="От 10 символов" autocomplete="${signup?'new':'current'}-password"></label>
    <div class="controls"><button class="action">${signup?'Создать аккаунт':'Войти'}</button></div>
    </form>`+link(signup?'login':'signup',signup?'Уже есть аккаунт':'Зарегистрироваться',id));
}
async function admin() {
  const orders = (await api('pending')).orders;
  const list = orders.map(o=>'<div class="entry"><span>№'+o.id+' · '+bookById(o.book).title+' · '+price(o.price)+'<br>'+safe(o.email)+'</span>'+link('approve','Подтвердить оплату',o.id)+'</div>').join('');
  show(title('Кабинет автора')+'<h3>Ожидают оплаты</h3>'+(list || '<p>Нет новых заказов.</p>')+
    '<h3>Книги и главы</h3>'+catalog.map(b=>action('editor',b.title,b.id,'entry')).join(''));
}
async function editor(id) {
  const info = await api('edit?book='+id);
  show(title(bookById(id).title)+`<form data-kind="save" data-id="${id}">
    <input type="hidden" name="revision" value="${info.revision}">
    <label>Аннотация<textarea name="intro" rows="4" maxlength="3000">${safe(info.intro ?? bookById(id).intro)}</textarea></label>
    <label>Цена в рублях<input type="number" min="1" max="100000" required name="price" value="${info.price||''}"></label>
    <label>Бесплатных глав<input type="number" name="free" min="1" required value="${info.free||1}"></label>
    <label>Главы по порядку. Перед каждым заголовком поставьте # и пробел.
      <textarea name="manuscript" rows="14" placeholder="# Глава первая&#10;Текст главы…">${safe(info.manuscript)}</textarea>
    </label>
    <label><input type="checkbox" name="published" ${info.published?'checked':''}> Опубликовать на сайте</label>
    <button class="action">Сохранить</button>
  </form>`+link('admin','Назад к списку'));
}
function problem(error) {
  if (!panel.open) show(title('Ошибка'));
  $('#error').textContent = error.message;
  $('#error').scrollIntoView({block:'nearest'});
}
document.addEventListener('submit',async e=>{
  e.preventDefault();
  const form = e.target, values = Object.fromEntries(new FormData(form));
  form.querySelector('button').disabled = true;
  try {
    await api(form.dataset.kind,{...values,book:form.dataset.id});
    await refresh();
    if (form.dataset.kind === "save" || state.admin) await admin();
    else if (form.dataset.id) checkout(form.dataset.id);
    else library();
  } catch (error) { problem(error); }
  finally { form.querySelector('button').disabled = false; }
});
const actions = {
  menu: () => menu.showModal(),
  close: () => { requestNumber++; menu.close(); panel.close(); },
  author, book:details, checkout, order:orderBook, admin, editor,
  read:id=>reader(id), next:id=>reader(id,chapterIndex+1), back:id=>reader(id,chapterIndex-1),
  larger:()=>setSize(2), smaller:()=>setSize(-2),
  theme:(_,el)=>{
    const light=panel.classList.toggle('light');
    el.textContent=light?'Тёмная тема':'Светлая тема';
    writeKey('light',light?'yes':'no');
  },
  library:async()=>{await refresh(); library();},
  recheck:async id=>{await refresh();checkout(id);},
  login:id=>login(false,id), signup:id=>login(true,id),
  logout:async()=>{await api('logout',{});content.replaceChildren();await refresh();menu.close();},
  reset:async()=>{
    catalog.forEach(b=>{writeKey('demo-'+b.id,'no');writeKey(progressKey(b.id),'{}');});
    await refresh();library();
  },
  approve:async id=>{
    if (confirm('Оплата заказа №'+id+' получена? Читатель сразу получит доступ.')) {
      await api('approve',{id});await admin();
    }
  }
};
document.addEventListener('click',async e=>{
  const el=e.target.closest('[data-action]');
  if (!el || el.getAttribute('aria-busy')==='true') return;
  el.setAttribute('aria-busy','true');
  try { await ready; await actions[el.dataset.action](el.dataset.id || '',el); }
  catch(error) { problem(error); }
  finally { el.removeAttribute('aria-busy'); }
});
[menu,panel].forEach(dialog=>{
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog) return;
    const rect=dialog.getBoundingClientRect();
    if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom) dialog.close();
  });
  dialog.addEventListener('cancel',()=>{ requestNumber++; });
});

// Alternate the lower sky strip with its reflection to keep borders continuous.
const frame = $('.frame');
const narrow = matchMedia('(max-aspect-ratio: 11/10), (max-width: 960px)');
function frameLayout() {
  const {width,height} = frame.getBoundingClientRect();
  const pairs = narrow.matches && height > width * .7
    ? Math.max(1,Math.round((height/width - 2/3) * 2.4)) : 0;
  if (frame.dataset.pairs === String(pairs)) return;
  frame.classList.toggle('tall', !!pairs);
  frame.dataset.pairs = String(pairs);
  frame.innerHTML = pairs ? '<span></span>' + '<span class="band"></span>'.repeat(2*pairs) + '<span></span>' : '';
}
new ResizeObserver(frameLayout).observe(frame);
narrow.addEventListener('change',frameLayout);
frameLayout();
