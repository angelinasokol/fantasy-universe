'use strict';

const $ = selector => document.querySelector(selector);
const root = $('#content');
const demo = !$('meta[name=store-api]');
const inline = !!$('meta[name=portable]');
const text = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
const img = name => window.webImages?.[name] || 'assets/web/'+name+'.webp';
const memory = new Map();
function get(k, fallback=null) {
  try {return JSON.parse(localStorage.getItem('universe:'+k)) ?? memory.get(k) ?? fallback;}
  catch {return memory.get(k) ?? fallback;}
}
function put(k,v) {
  memory.set(k,v);
  try {localStorage.setItem('universe:'+k,JSON.stringify(v));}
  catch {if(k==='drafts') throw Error('В браузере нет места для рукописи. Сохраните её копию.');}
}
function url(page, params={}) {
  const search = new URLSearchParams(params).toString();
  return (inline ? '#/' + page : page+'.html') + (search ? '?'+search : '');
}
const go=(page,params)=>location.assign(url(page,params));
const a=(page,label,params={},cls='link')=>`<a class="${cls}" href="${text(url(page,params))}">${text(label)}</a>`;
const btn=(page,label,params)=>a(page,label,params,'action');
const note=s=>'<p class="note">'+text(s)+'</p>';
const submit=s=>'<button class="action" type="submit">'+text(s)+'</button>';
const ctl=(name,label,style='link')=>`<button type="button" class="${style}" data-do="${name}">${text(label)}</button>`;
const money=price=>Number(price).toLocaleString('ru-RU')+' ₽';
const artwork=b=>`<img src="${text(b.cover||img(b.id))}" alt="${text(b.title)}" loading="lazy">`;
const links='<a class="link" href="https://vk.ru/id288601872">Личная страница ВКонтакте</a><a class="link" href="https://vk.ru/club244021518">Сообщество ВКонтакте</a>';
const progress=id=>'reading:'+(state.user||'guest')+':'+id;
const saved=id=>get(progress(id),{});
const sample = [
  {title:'Дверь в библиотеке',body:'На рассвете в библиотеке обнаружилась лишняя дверь. Накануне здесь стоял шкаф с атласами, и Ася могла поклясться, что сама задвинула на верхнюю полку последний том.\n\nНа медной ручке висела записка. «Пожалуйста, верните море до четверга».\n\nСегодня была среда. За дверью кричали чайки.'},
  {title:'Карта залива',body:'В кармане нашёлся старый читательский билет. Чернила расплылись, но на обороте ещё можно было разобрать адрес и крошечную карту залива.\n\nАся прижала билет к замочной скважине. Шум прибоя стал отчётливее. На полу остались две мокрые ступни и тонкая полоска песка.'}
];
let state={}, books=[], page, query, id, book, order, version=0, editorData;
async function api(path, body) {
  const response=await fetch('/api/'+path,body?{
    method:'POST',headers:{'Content-Type':'application/json','X-Book-Request':'1'},body:JSON.stringify(body)
  }:{cache:'no-store'});
  if(response.status===413)throw Error('Размер книги превышает лимит загрузки. Уменьшите изображения.');
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Ошибка запроса');
  return data;
}
function demoBooks() {
  const edits=get('drafts',{});
  const originals=catalog.map((b,i)=>({...b,age:b.age||'',price:199,free:1,position:i+1,
    status:i===4?'В процессе':'Завершена',published:true,chapters:sample,sample:true}));
  return [...originals.filter(b=>!Object.hasOwn(edits,b.id)),...Object.values(edits)].filter(b=>!b.deleted);
}
async function loadState(){
  if(demo){
    state={user:get('user'),admin:true,orders:get('orders',[]),name:get('name','Читатель')};
    books=demoBooks().map(b=>({...b,titles:b.chapters.filter(c=>!c.draft).map(c=>c.title),
      available:b.published&&b.chapters.filter(c=>!c.draft).length>b.free}));
  }else{
    state=await api('state');
    books=Object.entries(state.books).map(([id,b])=>({...catalog.find(x=>x.id===id),...b,id}));
  }
  books.sort((a,b)=>a.position-b.position);
  book=books.find(b=>b.id===id);
  order=state.orders.find(o=>o.book===id);
}
function layout(){
  const frame=$('.frame'),w=frame.clientWidth,h=frame.clientHeight;
  if(!w) return;
  const count=Math.max(1,Math.round((h/w-941/1672)*1672/344));
  if(frame.dataset.n===String(count))return;
  frame.dataset.n=count;
  frame.innerHTML='<span class="cap"></span>'+'<span class="band"></span>'.repeat(count*2)+'<span class="foot"></span>';
}
new ResizeObserver(layout).observe($('.frame'));
const nav=(p,t)=>a(p,t,{},'nav-item');
function chrome(){
  $('.page').className='page'+(page==='read'?' reading'+(get('light',true)?' light':''):'');
  $('#navigation').innerHTML=`<a class="brand" href="${url('index')}" aria-label="Вселенная фэнтези Натальи Маменишкис. Главная"></a>
    <a class="menu-button" href="${url(page==='menu'?'index':'menu')}">
    <img src="${img('menu')}" alt=""><span>${page==='menu'?'Главная':'Меню'}</span></a>`;
  $('#footer').innerHTML=nav('author','Об авторе')+nav('books','Все книги')+nav('account','Личный кабинет')+
    nav('terms','Оферта')+nav('privacy','Конфиденциальность')+nav('consent','Согласие')+
    '<small>© 2026 Наталья Маменишкис</small>';
}
function view(title,body,back='index',label='На главную'){
  document.title=title+' — Вселенная фэнтези';
  root.className='inner';
  root.innerHTML=(back?a(back,'← '+label,{},'back'):'')+'<h1>'+text(title)+'</h1>'+body;
}
function showError(e){
  let node=$('#error');
  if(!node){node=document.createElement('p');node.id='error';node.className='error';node.setAttribute('role','alert');root.append(node);}
  node.textContent=e.message||String(e);
  node.scrollIntoView({block:'nearest'});
}
function publicBooks(){return books.filter(b=>b.published)}
function shelves(){
  if(!$('#rows'))return;
  const list=publicBooks(), n=innerWidth<=640?2:innerWidth<=760?3:5;
  let html='';
  for(let i=0;i<list.length;i+=n)html+='<div class="shelf">'+list.slice(i,i+n).map(b=>
    '<a class="book" href="'+url('book',{id:b.id})+'">'+artwork(b)+'</a>').join('')+'</div>';
  $('#rows').innerHTML=html;
}
for(const size of [640,760])matchMedia('(max-width:'+size+'px)').addEventListener('change',shelves);
function home(){
  document.title='Вселенная фэнтези — Наталья Маменишкис';
  root.className='';
  root.innerHTML=`<section class="hero">
    <a class="portrait" href="${url('author')}" aria-label="Об авторе"><img src="${img('author')}" width="443" height="538" alt="Наталья Маменишкис"></a>
    <div class="welcome"><h1>Добро пожаловать в<br>Мою Вселенную!</h1>
    <p>Я приглашаю вас в мир моих историй — туда, где реальность встречается с магией, где герои проходят через испытания, а каждая книга открывает новый мир.</p>
    <a href="${url('books')}" class="stone">К моим книгам <span class="arrow" aria-hidden="true">→</span></a></div>
  </section>
  <section id="shelves"><h2 class="section-title">${a('books','Мои книги',{},'')}</h2>
  <div id="rows"></div><div class="all-books">${btn('books','Все книги')}</div></section>`;
  shelves();
}
function menuPage(){
  view('Меню','<nav class="navigation">'+nav('index','Главная')+nav('books','Все книги')+
    nav('author','Об авторе')+nav('library','Моя библиотека')+nav('account','Личный кабинет')+
    (!state.user ? nav('login','Войти')+nav('register','Регистрация'):'')+
    (state.admin ? nav('admin',demo?'Кабинет автора · демо':'Кабинет автора'):'')+
    '</nav>'+(demo?note('Демонстрационная версия. Покупки тестовые, деньги не списываются.'):''));
}
function authorPage(){
  view('Об авторе',`<article class="details"><img src="${img('author')}" alt="Наталья Маменишкис">
  <div><h2>Наталья Маменишкис</h2>
  <p>Пишу фантастические повести и романтическое фэнтези. В моих книгах путешествие к океану может открыть тайну прошлого, а поездка в Ирландию — разбудить магический дар.</p>
  <p>Заглядывайте ко мне ВКонтакте. Буду рада узнать, кого из героев вы запомнили больше всего.</p>
  <div class="controls">${links}</div><div class="controls">${btn('books','Все книги')}</div></div></article>`);
}
function allBooks(){
  view('Все книги','<label>Поиск по названию<input type="search" id="search" placeholder="Например, Метеорит"></label><div class="library-grid" id="list"></div>');
  const filter=()=>{
    const str=$('#search').value.toLowerCase().trim();
    $('#list').innerHTML=publicBooks().filter(b=>b.title.toLowerCase().includes(str)).map(b=>
      `<a class="tile" href="${url('book',{id:b.id})}">${artwork(b)}<strong>${text(b.title)}</strong><small>${text([b.status,b.age].filter(Boolean).join(' · '))}</small></a>`).join('')||'<p>Книг по запросу нет.</p>';
  };
  $('#search').addEventListener('input',filter);filter();
}
const paid=()=>order?.status==='paid';
function buy(){
  if(paid()) return '';
  if(order?.status==='pending')return btn('payment','Перейти к оплате',{id});
  return book.available?btn('checkout','Купить электронную книгу · '+money(book.price),{id}):'';
}
function bookPage(){
  const first=book.titles.length && (paid()||book.free);
  const label=paid()?(saved(id).chapter!=null?'Продолжить чтение':'Читать книгу'):'Читать бесплатный фрагмент';
  const info=[book.genre,book.age,book.status,book.price&&!book.available&&!paid()?money(book.price):null].filter(Boolean).join(' · ');
  view(book.title,`<article class="details">${artwork(book)}<div>
    ${a('author','Наталья Маменишкис')}<p class="meta">${text(info)}</p>
    <p>${text(book.intro||'Аннотация готовится к публикации.')}</p>
    ${demo?note('Демо. Цена и статус для примера.'+(book.sample?' В читалке показан тестовый текст.':'')):''}
    ${!first&&!book.available?note('Главы готовятся к публикации.'):''}
    <div class="controls">${first?btn('read',label,{id}):''}${buy()}</div>
    ${first?'<div class="controls">'+a('contents','Оглавление',{id})+'</div>':''}
    </div></article>`,'books','Все книги');
}
function contents(){
  const list=book.titles.map((title,i)=>paid()||i<book.free ?
    a('read',(i+1)+'. '+title,{id,n:i},'entry'):'<p class="entry">'+(i+1)+'. '+text(title)+' · После покупки</p>').join('');
  view('Оглавление',a('book',book.title,{id})+list+'<div class="controls">'+buy()+'</div>','books','Все книги');
}
function format(body,photos=[]){
  let out=text(body).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/\*([^*\n]+)\*/g,'<em>$1</em>');
  return out.replace(/\[иллюстрация (\d+)\]/g,(_,n)=>photos[n-1]?'<img alt="Иллюстрация '+n+'" src="'+text(photos[n-1])+'">':'');
}
let activeChapter=null;
async function reader(){
  const limit=paid()?book.titles.length:Math.min(book.free,book.titles.length);
  const n=Number(query.get('n')??Math.min(saved(id).chapter||0,limit-1));
  if(!Number.isInteger(n)||n<0||n>=limit)return go('book',{id});
  const ticket=version;
  const ch=demo?book.chapters.filter(c=>!c.draft)[n]:await api('chapter?book='+encodeURIComponent(id)+'&index='+n);
  if(version!==ticket)return;
  document.title=book.titles[n]+' — '+book.title;
  const last=n+1===limit;
  root.className='inner';
  root.innerHTML=`<div class="tools">${a('book','← '+book.title,{id})}${a('contents','Оглавление',{id})}
    ${a('account','Личный кабинет')}${ctl('theme',get('light',true)?'Тёмная тема':'Светлая тема')}
    ${ctl('smaller','А−')}${ctl('larger','А+')}</div>
    ${demo&&book.sample?note('Образец вёрстки. Текст не из произведения автора.'):''}
    <h1>${text(book.titles[n])}</h1><article class="prose">${format(ch.body??ch.text,ch.photos)}</article>
    ${last?'<h2>'+(limit<book.titles.length?'Конец бесплатного фрагмента':'Конец книги')+'</h2>':''}
    <div class="controls">${n?a('read','← Предыдущая глава',{id,n:n-1}):a('book','К книге',{id})}
    ${!last?btn('read','Следующая глава',{id,n:n+1}):buy()||btn('books','Все книги')}</div>`;
  setSize(0);
  const y=saved(id).chapter===n?saved(id).top:0;
  activeChapter={id,n};
  await document.fonts.ready;
  if(ticket===version){window.scrollTo(0,y||0);savePosition();}
}
function savePosition(){
  if(activeChapter)put(progress(activeChapter.id),{chapter:activeChapter.n,top:scrollY});
}
addEventListener('scroll',savePosition,{passive:true});
addEventListener('pagehide',savePosition);
function setSize(delta){
  const n=Math.max(16,Math.min(32,Number(get('font',21))+delta));
  put('font',n);root.style.setProperty('--size',n+'px');
}
function destination(){
  if(id && book)return go('checkout',{id});
  return go(query.get('to')==='library'?'library':'account');
}
function loginPage(){
  const create=page==='register',reset=page==='recover',confirm=page==='verify';
  const next={id,to:query.get('to')||''};
  const token=query.get('token')||'';
  const pass='<label>Пароль<input required type="password" minlength="10" maxlength="128" name="password" autocomplete="'+(create||reset?'new-password':'current-password')+'" placeholder="От 10 символов"></label>';
  const addr='<label>Электронная почта<input type="email" name="email" required maxlength="254" autocomplete="email"></label>';
  const check=create?'<label><input type="checkbox" required name="consent">Согласие на обработку данных</label>'+a('consent','Условия обработки данных')+a('privacy','Политика конфиденциальности'):'';
  const caption=create?'Регистрация':reset?'Восстановление пароля':confirm?'Подтверждение почты':'Вход';
  const demoNotice=demo?note('Демо без сбора паролей. Для проверки можно войти как читатель.'):'';
  const button=demo?(reset?'Вернуться ко входу':'Войти как читатель'):confirm?'Подтвердить адрес':create?'Зарегистрироваться':reset?(token?'Сменить пароль':'Получить ссылку'):'Войти';
  view(caption,`${demoNotice}<form data-kind="auth">
    ${demo||confirm?'':reset?(token?pass:addr):addr+pass+check}${submit(button)}
    </form><div class="controls">${!create?a('register','Регистрация',next):''}
    ${page!=='login'?a('login','Войти',next):a('recover','Забыли пароль?',next)}</div>`,'menu','Меню');
}
function account(){
  if(!state.user)return view('Личный кабинет','<div class="controls">'+btn('login','Войти')+a('register','Регистрация')+'</div>','menu','Меню');
  view('Личный кабинет',`<p>${text(state.user)}</p><div class="controls">${btn('library','Моя библиотека')}
    ${state.admin?a('admin','Кабинет автора'):''}</div><h2>Настройки</h2>
    <form data-kind="profile"><label>Имя<input name="name" maxlength="80" required value="${text(state.name||'')}"></label>
    <label>Тема чтения<select name="theme"><option value="light">Светлая</option><option value="dark" ${get('light',true)?'':'selected'}>Тёмная</option></select></label>
    <label>Размер шрифта<input type="number" name="size" min="16" max="32" value="${Number(get('font',21))}"></label>
    ${submit('Сохранить настройки')}</form><div class="controls">${ctl('logout','Выйти')}</div>`,'menu','Меню');
}
function library(){
  if(!state.user)return view('Моя библиотека',btn('login','Войти в библиотеку',{to:'library'}),'menu','Меню');
  const list=state.orders.map(o=>{
    const b=books.find(b=>b.id===o.book);
    if(!b)return '';
    const ok=o.status==='paid';
    const target=ok?'read':o.status==='pending'?'payment':'result';
    return '<a class="entry" href="'+url(target,{id:b.id})+'">'+artwork(b)+'<span>'+text(b.title)+'</span>'+
      (ok?(saved(b.id).chapter!=null?'Продолжить':'Читать'):statusName(o.status))+'</a>';
  }).join('');
  view('Моя библиотека',(list||'<p>У вас пока нет приобретённых книг.</p>')+
    '<div class="controls">'+btn('books','Все книги')+(demo&&list?ctl('clear','Сбросить тестовые покупки'):'')+'</div>','account','Личный кабинет');
}
const statusName=status=>({paid:'Оплата подтверждена',pending:'Ожидает оплаты',failed:'Оплата не прошла',refunded:'Платёж возвращён'})[status]||'Заказ не найден';
function checkout(){
  if(paid()||(!book.available&&order?.status!=='pending'))return bookPage();
  const info='<p>«'+text(book.title)+'» · '+money(book.price)+'</p>';
  const confirm='<form data-kind="order"><label><input type="checkbox" name="accepted" required>Принимаю условия оферты</label>'+a('terms','Прочитать оферту')+submit('Перейти к оплате')+'</form>';
  view('Оформление заказа',info+note(demo?'Тестовый заказ. Деньги не списываются.':'После подтверждения оплаты книга появится в библиотеке.')+
    (state.user?confirm:'<div class="controls">'+btn('login','Войти и оформить',{id})+a('register','Регистрация',{id})+'</div>')+
    '<div class="controls">'+a('book','Вернуться к книге',{id})+'</div>','books','Все книги');
}
function payment(){
  if(!order)return checkout();
  if(order.status!=='pending')return result();
  const labels='Заказ №'+order.id+' · «'+book.title+'» · '+money(order.price);
  view('Оплата',`<p>${text(labels)}</p>`+(demo?note('Демонстрация оплаты без списания денег.')+
    '<div class="controls">'+ctl('pay','Подтвердить тестовую оплату','action')+ctl('fail','Отменить заказ')+'</div>':
    '<p class="prose">'+text(state.instructions)+'</p>'+btn('result','Проверить оплату',{id}))+
    '<div class="controls">'+a('library','Моя библиотека')+'</div>','books','Все книги');
}
function result(){
  if(!order)return checkout();
  const pending=order.status==='pending';
  view(statusName(order.status),'<p>«'+text(book.title)+'» · '+money(order.price)+'</p>'+
    (demo?note('Тестовый заказ. Списаний нет.'):pending?note('Доступ откроется после проверки платежа автором.'):'')+
    '<div class="controls">'+(paid()?btn('read','Читать',{id}):pending?btn('payment','К заказу',{id}):btn('checkout','Оформить заново',{id}))+a('library','Моя библиотека')+'</div>','books','Все книги');
}
const legal={terms:'Публичная оферта',privacy:'Политика конфиденциальности',consent:'Согласие на обработку персональных данных'};
function legalPage(){
  const copy=state.documents?.[page];
  view(legal[page],copy?'<div class="prose">'+text(copy)+'</div>':note('Документ ожидает утверждения автором. Реальные продажи по этой версии не ведутся.')+
    (demo?'<p>В демоверсии заказы, имя и настройки сохраняются только в вашем браузере. Данные банковских карт не запрашиваются.</p>':''),
    'menu','Меню');
}
const pages={index:home,menu:menuPage,books:allBooks,author:authorPage,book:bookPage,contents,read:reader,library,account,
  login:loginPage,register:loginPage,recover:loginPage,verify:loginPage,checkout,payment,result,
  privacy:legalPage,terms:legalPage,consent:legalPage,admin:adminPage,edit:editPage,orders:ordersPage,
  delete:deletePage,review:reviewPage};
async function render(){
  const serial=++version;
  activeChapter=null;
  const route=inline?location.hash.slice(2).split('?'):[location.pathname.split('/').pop().replace(/\.html$/,''), location.search];
  page=route[0]||'index';query=new URLSearchParams(route[1]);id=query.get('id')||'';
  try {
    await loadState();
    if(serial!==version)return;
    chrome();window.scrollTo(0,0);
    if(!Object.hasOwn(pages,page)||(['book','read','contents','checkout','payment','result'].includes(page)&&(!book||(!book.published&&!paid()))))
      return view('Страница недоступна',btn('books','Все книги'));
    if(['admin','edit','orders','delete','review'].includes(page)&&!state.admin)return view('Кабинет автора',btn('login','Войти'));
    await pages[page]();
    layout();
  } catch(e){view('Не удалось открыть страницу',btn('index','На главную'));showError(e);}
}
async function auth(data){
  if(demo){
    if(page==='recover')return go('login');
    put('user','Читатель · демонстрация');return destination();
  }
  const action=page==='recover'&&query.get('token')?'reset':page;
  const response=await api(action,{...data,token:query.get('token')||''});
  if(response.sent)return view('Проверьте почту','<p>Если адрес доступен, на него придёт письмо со ссылкой.</p>'+a('login','Вернуться ко входу'));
  if(action==='verify'||action==='reset')return go('login');
  destination();
}
async function formAction(form){
  const data=Object.fromEntries(new FormData(form));
  switch(form.dataset.kind){
    case 'auth':return auth(data);
    case 'profile':
      if(!demo)await api('profile',{name:data.name});
      put('name',data.name);put('font',Number(data.size));put('light',data.theme==='light');
      if(!$('#success'))form.insertAdjacentHTML('beforeend','<p id="success" role="status">Настройки сохранены</p>');
      return;
    case 'order':
      if(demo)put('orders',[{book:id,price:book.price,status:'pending',id:Date.now().toString().slice(-6)},...state.orders.filter(o=>o.book!==id)]);
      else await api('order',{book:id,price:book.price,accepted:data.accepted==='on'});
      return go('payment',{id});
    case 'save':return saveBook();
  }
}
function demoStatus(status){put('orders',state.orders.map(o=>o.book===id?{...o,status}:o));go('result',{id});}
async function handle(name,el){
  switch(name){
    case 'pay':if(demo)demoStatus('paid');break;
    case 'fail':if(demo)demoStatus('failed');break;
    case 'logout':if(!demo)await api('logout',{});put('user',null);go('index');break;
    case 'clear':if(demo){put('orders',[]);books.forEach(b=>put(progress(b.id),{}));await render();}break;
    case 'theme': put('light',!get('light',true));$('.page').classList.toggle('light',get('light'));el.textContent=get('light')?'Тёмная тема':'Светлая тема';break;
    case 'larger':setSize(2);break;
    case 'smaller':setSize(-2);break;
    default:await adminAction(name,el);
  }
}
document.addEventListener('submit',async e=>{
  e.preventDefault();const button=e.target.querySelector('[type=submit]');
  if(button.disabled)return;
  button.disabled=true;
  try {await formAction(e.target);}catch(error){showError(error);}finally{button.disabled=false;}
});
document.addEventListener('click',async e=>{
  const el=e.target.closest('[data-do]');
  if(!el||el.disabled)return;
  el.disabled=true;
  try{await handle(el.dataset.do,el);}catch(error){showError(error);}finally{el.disabled=false;}
});
function adminPage(){
  view('Кабинет автора',(demo?note('Демо. Изменения сохраняются только в вашем браузере.'): '')+
    '<div class="controls">'+btn('edit','Добавить книгу')+a('orders','Заказы и доступы')+'</div>'+
    books.map(b=>'<a class="entry" href="'+url('edit',{id:b.id})+'">'+artwork(b)+'<span>'+text(b.title)+'</span>'+(b.published?'На сайте':'Черновик')+' →</a>').join(''),'menu','Меню');
}
const emptyChapter=()=>({title:'',body:'',draft:true,photos:[]});
function chapterFields(){
  $('#chapters').innerHTML=editorData.chapters.map((c,i)=>`<fieldset data-no="${i}"><legend>Глава ${i+1}</legend>
    <label>Название главы<input class="chapter-title" maxlength="180" value="${text(c.title)}"></label>
    <div class="tools">${ctl('bold','Жирный')}${ctl('italic','Курсив')}${ctl('preview','Предпросмотр')}</div>
    <label>Текст<textarea class="body" rows="9">${text(c.body)}</textarea></label>
    <label>Добавить иллюстрацию<input type="file" accept="image/jpeg,image/png,image/webp" data-photo></label>
    <label><input class="draft" type="checkbox" ${c.draft?'checked':''}>Черновик главы</label>
    <div class="tools">${i?ctl('up','Выше'):''}${i<editorData.chapters.length-1?ctl('down','Ниже'):''}${ctl('remove','Убрать главу')}</div>
    <article class="prose" hidden></article></fieldset>`).join('');
}
function syncChapters(){
  root.querySelectorAll('[data-no]').forEach(el=>{
    const c=editorData.chapters[Number(el.dataset.no)];
    c.title=el.querySelector('.chapter-title').value.trim();c.body=el.querySelector('.body').value;
    c.draft=el.querySelector('.draft').checked;
  });
}
async function editPage(){
  const raw=id?(demo?book:await api('edit?book='+encodeURIComponent(id))):{};
  if(!raw)throw Error('Книга не найдена.');
  editorData=structuredClone({...book,...raw,chapters:raw.chapters??[]});
  const b=editorData;
  view(id?'Редактирование книги':'Новая книга',`<form data-kind="save" class="wide">
  <label>Название<input name="title" value="${text(b.title)}" maxlength="180" required></label>
  <div class="grid"><label>Жанр<input name="genre" value="${text(b.genre)}" maxlength="90"></label>
  <label>Возрастное ограничение<input name="age" placeholder="Например, 18+" value="${text(b.age)}" maxlength="12"></label>
  <label>Цена в рублях<input type="number" name="price" value="${text(b.price)}" min="1" max="100000" required></label>
  <label>Бесплатных глав<input type="number" name="free" value="${text(b.free??1)}" required min="0"></label>
  <label>Позиция в каталоге<input name="position" type="number" min="1" max="100000" required value="${text(b.position||books.length+1)}"></label>
  <label>Статус<select name="status"><option>Завершена</option><option ${b.status==='В процессе'?'selected':''}>В процессе</option></select></label></div>
  <label>Обложка · JPEG, PNG или WebP до 2 МБ<input type="file" data-cover accept="image/jpeg,image/png,image/webp"></label>
  <figure id="art">${id?artwork(b):''}</figure>
  <label>Аннотация<textarea name="intro" maxlength="3000" rows="4">${text(b.intro)}</textarea></label>
  <h2>Главы</h2><div id="chapters"></div>${ctl('add','Добавить главу','action')}
  <label><input type="checkbox" name="published" ${b.published?'checked':''}>Опубликовать книгу</label>
  ${submit('Сохранить книгу')}${id?a('delete','Удалить книгу',{id}):''}</form>`,'admin','Кабинет автора');
  chapterFields();
}
function upload(field){
  return new Promise((resolve,reject)=>{
    const f=field.files[0];
    if(!f||!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>2000000)
      return reject(Error('Выберите PNG, JPEG или WebP до 2 МБ.'));
    const reader=new FileReader();
    reader.onerror=()=>reject(Error('Не удалось прочитать изображение.'));
    reader.onload=()=>resolve(reader.result);
    reader.readAsDataURL(f);
  });
}
document.addEventListener('change',async e=>{
  if(e.target.type!=='file'||!e.target.files.length)return;
  try {
    const data=await upload(e.target);
    if(e.target.hasAttribute('data-cover')){
      editorData.cover=data;$('#art').innerHTML=artwork(editorData);
    }else{
      const set=e.target.closest('fieldset'), area=set.querySelector('textarea');
      const photos=editorData.chapters[Number(set.dataset.no)].photos??=[];
      photos.push(data);area.setRangeText('\n[иллюстрация '+photos.length+']\n',area.selectionStart,area.selectionEnd,'end');
      e.target.value='';
    }
  }catch(error){showError(error);}
});
async function saveBook(){
  syncChapters();
  const data=Object.fromEntries(new FormData($('form')));
  const b={...data,id:id||'book-'+Date.now(),published:data.published==='on',price:Number(data.price),
    free:Number(data.free),position:Number(data.position),cover:editorData.cover||'',
    chapters:editorData.chapters,revision:editorData.revision||0};
  if(!b.title.trim()||(!b.cover&&!catalog.some(x=>x.id===id)))throw Error('Добавьте название и обложку.');
  if(b.chapters.some(c=>!c.draft&&(!c.title||!c.body.trim())))throw Error('Проверьте текст и названия публикуемых глав.');
  if(b.published && b.chapters.filter(c=>!c.draft).length<b.free)throw Error('Укажите число бесплатных глав в пределах опубликованных.');
  if(demo){
    if(state.orders.some(o=>o.book===id&&['pending','paid'].includes(o.status)) &&
       (!b.published||b.chapters.filter(c=>!c.draft).length<book.titles.length))
      throw Error('Нельзя закрыть доступ к заказанным главам.');
    b.sample=b.chapters.some(c=>sample.some(s=>s.body===c.body));
    put('drafts',{...get('drafts',{}),[b.id]:b});
  }else {
    if(new Blob([JSON.stringify(b)]).size>8000000)throw Error('Книга с иллюстрациями превышает 8 МБ. Уменьшите изображения.');
    await api('store-book',b);
  }
  go('admin');
}
function deletePage(){
  if(!book)throw Error('Книга не найдена.');
  view('Удалить книгу?', '<p>«'+text(book.title)+'». Это действие удалит книгу и все главы.</p><div class="controls">'+
    ctl('delete','Удалить','action')+a('edit','Отмена',{id})+'</div>','admin','Кабинет автора');
}
async function getOrders(){return demo?state.orders:(await api('orders')).orders;}
async function ordersPage(){
  const orders=await getOrders();
  view('Заказы и доступы',orders.map(o=>'<a class="entry" href="'+url('review',{order:o.id})+'"><span>№'+o.id+' · '+text(books.find(b=>b.id===o.book)?.title)+' · '+money(o.price)+'</span>'+statusName(o.status)+'</a>').join('')||'<p>Заказов пока нет.</p>','admin','Кабинет автора');
}
async function reviewPage(){
  const o=(await getOrders()).find(o=>String(o.id)===query.get('order'));
  if(!o)throw Error('Заказ не найден.');
  view('Заказ №'+o.id,'<p>'+text(o.email||'Тестовый читатель')+' · '+text(books.find(b=>b.id===o.book)?.title)+' · '+money(o.price)+'</p><p>'+statusName(o.status)+'</p>'+
    (o.status==='pending'?note('Проверьте поступление средств до открытия доступа.')+ctl('approve','Подтвердить оплату','action')+' '+ctl('failed','Отметить отказ'):
    o.status==='paid'?note('Отметка о возврате закрывает доступ. Перевод средств выполняется отдельно.')+ctl('refunded','Зафиксировать выполненный возврат'):''),
    'orders','Заказы');
}
async function adminAction(name,el){
  if(name==='delete'){
    if(demo){
      if(state.orders.some(o=>o.book===id))throw Error('У книги есть заказы.');
      put('drafts',{...get('drafts',{}),[id]:{deleted:true}});
    }else await api('delete',{book:id,revision:book.revision});
    return go('admin');
  }
  if(['approve','refunded','failed'].includes(name)){
    const orderId=query.get('order');
    if(demo)put('orders',state.orders.map(o=>String(o.id)===orderId?{...o,status:name==='approve'?'paid':name}:o));
    else await api(name,{id:orderId});
    return go('orders');
  }
  syncChapters();
  const set=el.closest('fieldset'), i=Number(set?.dataset.no), rows=editorData.chapters;
  if(name==='add')rows.push(emptyChapter());
  if(name==='remove')rows.splice(i,1);
  if(name==='up'||name==='down')rows.splice(i+(name==='up'?-1:1),0,rows.splice(i,1)[0]);
  if(name==='preview'){
    const preview=set.querySelector('article');
    preview.hidden=!preview.hidden;
    preview.innerHTML=format(rows[i].body,rows[i].photos);return;
  }
  if(name==='bold'||name==='italic'){
    const area=set.querySelector('textarea'), mark=name==='bold'?'**':'*';
    const start=area.selectionStart, end=area.selectionEnd;
    area.setRangeText(mark+(area.value.slice(start,end)||'текст')+mark,start,end,'select');area.focus();return;
  }
  chapterFields();
}
if(inline)window.addEventListener('hashchange',render);
window.addEventListener('pageshow',e=>{if(e.persisted)render();});
render();
