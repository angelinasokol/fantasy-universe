'use strict';

const $ = selector => document.querySelector(selector);
const root = $('#content');
const demo = !$('meta[name=store-api]');
const preview=!!window.privatePreview;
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
const money=price=>Number(price).toLocaleString('ru-RU')+' ₽';
const unfinished=b=>b.status==='В процессе';
const FREE_CHAPTERS=2;
const owned=b=>state.orders.some(o=>o.book===b.id&&o.status==='paid');
const rate=b=>owned(b)?'В библиотеке':!b.price?'Скоро':(unfinished(b)?'По подписке · ':'')+money(b.price);
const accessTerms=b=>'<div class="offer">'+
  (unfinished(b)&&!owned(b)?'<p>Подписка оплачивается один раз. После завершения книга подорожает, но все главы останутся у вас без доплаты.</p>':'')+
  '<p>Читайте на сайте в личной библиотеке. Скачивание недоступно.</p></div>';
function priceTag(b){
  const showPrice=b.price&&!owned(b);
  const title=showPrice?money(b.price):rate(b);
  const target=owned(b)?'read':b.available?'checkout':'book';
  return '<a class="stone price" href="'+text(url(target,{id:b.id}))+'">'+
    (showPrice&&unfinished(b)?'<span>Подписка</span>':'')+
    '<strong>'+text(title)+'</strong></a>';
}
const cup='<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M3 9h14v4a7 7 0 0 1-14 0zM17 10h2a3 3 0 0 1 0 6h-3M2 22h17M7 6c2-2-2-3 0-5M12 6c2-2-2-3 0-5"/></svg>';
const gift=b=>'<button class="coffee" data-do="gift" data-book="'+text(b.id)+'" aria-label="Наградить книгу «'+text(b.title)+'»">'+cup+'На кофе автору</button>';
function popup(title,body,trigger){
  const dialog=document.createElement('dialog');
  dialog.className='popover';
  dialog.setAttribute('aria-labelledby','popup-name');
  dialog.innerHTML='<button autofocus class="dismiss" aria-label="Закрыть">×</button><h2 id="popup-name">'+text(title)+'</h2>'+body;
  root.append(dialog);
  dialog.querySelector('.dismiss').onclick=()=>dialog.close();
  dialog.onclick=e=>{
    const r=dialog.getBoundingClientRect();
    if(e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dialog.close();
  };
  dialog.onclose=()=>{dialog.remove();trigger?.focus({preventScroll:true})};
  dialog.showModal();
  return dialog;
}
function coffee(b,trigger){
  const d=popup('На чашечку кофе',`
    <p class="dedication">За книгу «${text(b.title)}»</p>
    <p>Когда я пишу, рядом всегда стоит чашка кофе. Спасибо за вдохновение для следующей главы!</p>
    <form><label for="gift-amount">Сумма подарка</label>
      <div class="amount"><input id="gift-amount" name="amount" type="number" required min="150" step="1" value="150" inputmode="numeric" aria-describedby="minimum"><span>₽</span></div>
      <small id="minimum">Можно указать любую сумму от 150 ₽</small>
      ${submit('Подарить 150 ₽')}
      <div role="status"></div>
      <small>${demo?'Демоверсия · без списания денег':'Подарок не открывает платные главы.'}</small>
    </form>`,trigger);
  d.classList.add('present');
  d.querySelector('h2').insertAdjacentHTML('beforebegin','<div class="cup-mark">'+cup+'</div>');
  const form=d.querySelector('form'), out=form.querySelector('[role=status]');
  form.oninput=()=>{
    out.textContent='';
    const field=form.elements.amount;
    form.querySelector('button').textContent=field.validity.valid?'Подарить '+money(field.valueAsNumber):'Подарить кофе';
  };
  form.onsubmit=async e=>{
    e.preventDefault();e.stopPropagation();
    const amount=form.elements.amount.valueAsNumber;
    form.querySelector('button').disabled=true;
    try{
      if(demo){
        form.innerHTML='<p class="gift-preview">Подарок на '+text(money(amount))+' выбран.</p><p>Это пример. Деньги не списаны, подарок не отправлен.</p><button type="button" class="action">Готово</button>';
        form.querySelector('button').onclick=()=>d.close();
        form.querySelector('button').focus();
        return;
      }
      const data=await api('gift',{book:b.id,amount});
      if(form.elements.amount.valueAsNumber===amount)out.textContent=money(amount)+' · '+data.instructions;
    }catch(error){out.textContent=error.message}
    finally{form.querySelector('button').disabled=false}
  };
}
function returnLinks(){
  if(page==='index'||root.classList.contains('reader-app')||root.querySelector('.returns'))return;
  const old=root.querySelector(':scope > .back');
  if(old?.getAttribute('href')===url('index'))old.remove();
  root.insertAdjacentHTML('afterbegin','<nav class="returns" aria-label="Переходы">'+ctl('back','← Назад','back')+a('index','На главную',{},'back')+'</nav>');
}
function backwards(){
  const prev=document.referrer;
  if(history.length>1&&((inline&&history.state?.internal)||prev&&new URL(prev).origin===location.origin&&new URL(prev).pathname.startsWith(new URL('.',location.href).pathname)))history.back();
  else if(page==='read')go('book',{id});
  else go('index');
}
function chapterMenu(trigger){
  const list=book.titles.map((title,i)=>{
    const current=i===activeChapter?.n;
    const locked=!readable()&&i>=book.free;
    const name='<span>'+String(i+1).padStart(2,'0')+'</span>'+text(title);
    if(locked&&!book.available)return '<div class="chapter">'+name+' · Закрыто</div>';
    return '<a class="chapter" '+(current?'aria-current="true" ':'')+'href="'+text(locked?url('checkout',{id}):url('read',{id,n:i}))+'">'+name+
      (locked?'<small>'+(unfinished(book)?'По подписке':'Купить')+'</small>':'')+'</a>';
  }).join('');
  const d=popup('Оглавление','<p class="dedication">'+text(book.title)+'</p><div class="chapters">'+list+'</div>',trigger);
  const current=d.querySelector('[aria-current]');
  if(current){
    current.scrollIntoView({block:'nearest'});
    current.onclick=e=>{e.preventDefault();d.close()};
  }
}

function artwork(b){
  const frame=unfinished(b);
  const tagged=frame&&!b.titles?.length&&b.id==='not-last'&&!b.cover;
  const alt=b.title+(frame?' — в процессе':'');
  const src=b.cover||img(tagged?'in-progress':b.id);
  return `<span class="jacket${tagged?' tagged':frame?' emerald':''}"><img src="${text(src)}" alt="${text(alt)}" loading="lazy"></span>`;
}
const progress=id=>'reading:'+(state.user||'guest')+':'+id;
const saved=id=>get(progress(id),{});
const sample = [
  {title:'Дверь в библиотеке',body:`В среду, за пять минут до открытия, Ася обнаружила в библиотеке лишнюю дверь. Ещё вчера на этом месте стоял шкаф с атласами. Ася помнила это совершенно точно. Она сама убрала на верхнюю полку последний том и зацепилась рукавом за торчащий гвоздь.

Гвоздь остался. На нём висела записка.

«Пожалуйста, верните море до четверга».

Ася перевернула листок. На обороте стоял библиотечный штамп, а в графе «Выдано на дом» её собственным почерком было выведено имя дедушки.

— Вот ты где, — пробормотала она.

Всё лето они искали дедушкин читательский билет. Перетряхнули пальто, разобрали старый письменный стол, даже заглянули в сахарницу, где дедушка хранил всё, что боялся потерять. После его отъезда на север билет исчез вместе с последней открыткой.

За дверью закричали чайки. По полу к Асиным туфлям покатилась маленькая белая ракушка.

Библиотечные часы пробили девять. Ася повернула ключ, и в читальный зал хлынул тёплый солёный ветер.`},
  {title:'Карта залива',body:`Прямо за порогом начинался деревянный причал. Под ним покачивалась лодка с облупившейся голубой полосой. На носу, там, где обычно пишут название, белела знакомая надпись «Книги сдавать до семи».

Ася ступила в лодку. На скамье лежал дедушкин билет, сложенный вчетверо. Стоило развернуть его, как по бумаге побежали тонкие синие линии. Показался берег, старый маяк и три крошечных островка.

В детстве дедушка рисовал ей такие карты на салфетках. Крестиком всегда отмечал место, где спрятан клад. Обычно это была карамелька в кармане её же куртки.

На этот раз крестик двигался. Он пересёк залив и замер у самого маяка.

— Подождите! — крикнула Ася, хотя вокруг не было ни души.

И тут на маяке вспыхнул свет. Два коротких сигнала, один длинный. Так дедушка звал её домой, когда на даче темнело и пора было ужинать.

Ася отвязала лодку. Теперь она знала, кого искать на другом берегу.`},
  {title:'Смотритель',body:`У подножия маяка пахло яблочным пирогом. На ступеньке сидел дедушка и терпеливо распутывал длинную нитку от воздушного змея.

— Я знал, что ты найдёшь билет, — сказал он. — Придержи-ка хвост.

Над башней поднялся синий бумажный змей. За ним потянулось море. Оно складывалось по линиям карты, пока весь залив не уместился у Аси на ладони.

До закрытия библиотеки оставалось ещё полчаса. Они успели вернуть атлас на полку, заварить чай и разделить пирог. А белую ракушку Ася оставила на столе. Иногда, когда в читальном зале становилось совсем тихо, в ней слышался плеск вёсел.`}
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
  const originals=(window.privatePreview||catalog).map((b,i)=>({...b,age:b.age||'',price:199,free:FREE_CHAPTERS,position:i+1,
    status:i===4?'В процессе':'Завершена',published:true,chapters:b.chapters??sample,sample:!b.chapters}));
  return [...originals.filter(b=>!Object.hasOwn(edits,b.id)),...Object.values(edits)].filter(b=>!b.deleted);
}
// Portable previews forget the role on reload. Multi-page demos keep it only in this tab.
const authorPreview=inline&&!!$('meta[name=author-preview]');
const demoKey='universe:demo:'+location.pathname.replace(/[^/]*$/,'');
let currentDemo=null;
function setDemoUser(value){
  currentDemo=value;
  if(inline)return;
  try{
    if(value)sessionStorage.setItem(demoKey,'reader');
    else sessionStorage.removeItem(demoKey);
  }catch{throw Error('Разрешите хранение данных вкладки для демонстрации.')}
}
function demoUser(){
  if(inline)return currentDemo;
  try{return sessionStorage.getItem(demoKey)==='reader'?'Читатель · демонстрация':null}
  catch{return null}
}
async function loadState(){
  if(demo){
    const user=demoUser(),admin=authorPreview&&user==='Автор · демонстрация';
    state={user,admin,orders:user?get('orders',[]):[],name:get(admin?'author-name':'name',admin?'Наталья':'Читатель')};
    books=demoBooks().map(b=>({...b,free:FREE_CHAPTERS,titles:b.chapters.filter(c=>!c.draft).map(c=>c.title),
      available:b.published&&b.chapters.filter(c=>!c.draft).length>FREE_CHAPTERS}));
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
  const extra=h/w*1672-941;
  const count=extra<=172?0:Math.round(extra/344);
  if(frame.dataset.n===String(count))return;
  frame.dataset.n=count;
  frame.innerHTML=!count?'':'<span class="cap"></span>'+'<span class="band"></span>'.repeat(count*2)+'<span class="foot"></span>';
}
new ResizeObserver(layout).observe($('.frame'));
const nav=(p,t)=>a(p,t,{},'nav-item');
function chrome(){
  $('.page').className='page'+(page==='read'?' reading'+(get('light',true)?' light':''):'');
  $('.page').dataset.page=page;
  $('#navigation').innerHTML=`<a class="brand" href="${url('index')}" aria-label="Вселенная фэнтези Натальи Маменишкис. Главная"></a>
    ${page==='menu'?'':`<a class="menu-button" aria-label="Меню" href="${url('menu')}">
    <img src="${img('menu')}" alt=""><span>Меню</span></a>`}`;
  const footer=$('#footer');
  footer.hidden=page!=='index';
  footer.innerHTML=footer.hidden?'':nav('author','Об авторе')+nav('books','Все книги')+nav('account','Личный кабинет')+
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
  const notice=window.homeNotice;
  if(notice?.title&&notice.body){
    root.insertAdjacentHTML('beforeend','<aside class="notice"><h2>'+text(notice.title)+'</h2><p>'+text(notice.body)+'</p></aside>');
  }
}
function menuPage(){
  view('Меню','<nav class="navigation" aria-label="Разделы сайта">'+
    btn('books','Все книги')+btn('author','Об авторе')+btn('account','Личный кабинет')+
    '</nav>',null);
  root.classList.add('menu-screen');
}
function authorPage(){
  document.title='Об авторе — Наталья Маменишкис';
  root.className='inner biography';
  root.innerHTML=`${a('index','← На главную',{},'back')}
    <article class="author-letter">
      <figure><img src="${img('author')}" alt="Наталья Маменишкис"></figure>
      <div class="letter-copy">
        <h1 class="silver">Наталья Маменишкис</h1>
        <div class="engraving" aria-hidden="true"></div>
        <p>Пишу фантастические повести и романтическое фэнтези. В моих книгах путешествие к океану может открыть тайну прошлого, а поездка в Ирландию — разбудить магический дар.</p>
        <p>Какой герой запомнился вам больше всего? Расскажите мне об этом ВКонтакте.</p>
        <nav class="vk-links" aria-label="ВКонтакте">
          <a href="https://vk.ru/id288601872" aria-label="Личная страница ВКонтакте">Моя страница <span aria-hidden="true">↗</span></a>
          <a href="https://vk.ru/club244021518" aria-label="Сообщество ВКонтакте">Сообщество <span aria-hidden="true">↗</span></a>
        </nav>
      </div>
    </article>
    <section class="author-titles"><h2 class="section-title">${a('books','Мои книги',{},'')}</h2>
      <div class="author-row">${publicBooks().slice(0,5).map(b=>'<a href="'+url('book',{id:b.id})+'">'+artwork(b)+'</a>').join('')}</div>
      ${btn('books','Все книги →')}
    </section>`;
}

function allBooks(){
  view('Все книги','<input type="search" id="search" aria-label="Поиск по названию" placeholder="Найти книгу"><div class="library-grid" id="list"></div>');
  const filter=()=>{
    const str=$('#search').value.toLowerCase().trim();
    $('#list').innerHTML=publicBooks().filter(b=>b.title.toLowerCase().includes(str)).map(b=>
      `<article class="listing"><a class="tile" aria-label="${text(b.title+(unfinished(b)?' — в процессе':''))}" href="${url('book',{id:b.id})}">${artwork(b)}<strong class="silver">${text(b.title)}</strong></a>${priceTag(b)}${gift(b)}</article>`).join('')||'<p>Книг по запросу нет.</p>';
  };
  $('#search').addEventListener('input',filter);filter();
}
const paid=()=>order?.status==='paid';
function buy(){
  if(readable()) return '';
  if(order?.status==='pending')return btn('payment','Перейти к оплате',{id});
  return book.available?btn('checkout',(unfinished(book)?'Оформить подписку за ':'Купить за ')+money(book.price),{id}):'';
}
function bookPage(){
  const hasText=book.titles.length>0;
  const label=readable()?(saved(id).chapter!=null?'Продолжить чтение':'Читать книгу'):book.titles.length>1?'Читать две главы бесплатно':'Читать 1-ю главу бесплатно';
  const info=[book.genre,book.age,unfinished(book)?'В процессе':''].filter(Boolean).join(' · ');
  document.title=book.title+' — Наталья Маменишкис';
  root.className='inner showcase';
  root.innerHTML=a('books','← Все книги',{},'back')+`
    <article class="feature">
      <div class="cover">${artwork(book)}</div>
      <div class="summary">
        <h1 class="silver">${text(book.title)}</h1>
        ${a('author','Наталья Маменишкис',{},'byline')}
        ${info?'<p class="genre">'+text(info)+'</p>':''}
        <div class="engraving" aria-hidden="true"></div>
        ${book.intro?'<p class="synopsis">'+text(book.intro)+'</p>':''}
        ${accessTerms(book)}
        <div class="purchase">
          ${hasText?btn('read',label,readable()?{id}:{id,n:0}):''}
          ${buy()}
          ${gift(book)}
        </div>
      </div>
    </article>`;
}
let activeChapter=null;
const readable=()=>paid()||(!demo&&state.admin);
const titleAt=i=>book.titles[i]||'';
function contents(){
  location.replace(book.titles.length?url('read',{id,toc:1}):url('book',{id}));
}
function format(body,photos=[]){
  let out=text(body).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/\*([^*\n]+)\*/g,'<em>$1</em>');
  return out.replace(/\[иллюстрация (\d+)\]/g,(_,n)=>photos[n-1]?'<img alt="Иллюстрация '+n+'" src="'+text(photos[n-1])+'">':'');
}
async function reader(){
  const limit=readable()?book.titles.length:Math.min(book.free,book.titles.length);
  const n=Number(query.get('n')??Math.min(saved(id).chapter||0,limit-1));
  if(!Number.isInteger(n)||n<0||n>=limit)return go('book',{id});
  const ticket=version, old=saved(id);
  const ch=demo?book.chapters.filter(c=>!c.draft)[n]:await api('chapter?book='+encodeURIComponent(id)+'&index='+n);
  if(version!==ticket)return;
  document.title=titleAt(n)+' — '+book.title;
  const last=n+1===limit;
  root.className='reader-app';
  root.innerHTML=`
    <nav class="reader-head" aria-label="Навигация по книге">
      ${ctl('back','← Назад','action')}${btn('index','Главная')}
      <strong>${text(book.title)}</strong>
      ${ctl('toc','Оглавление','action')}
      ${btn('account','Кабинет')}
    </nav>
    <div class="paper" tabindex="0" aria-label="Текст книги">
      <article class="leaf">
        <p class="chapter-number">${demo&&book.sample?'Демотекст · ':''}Глава ${n+1} из ${book.titles.length}</p>
        <h1>${text(titleAt(n))}</h1>
        <div class="prose">${format(ch.body??ch.text,ch.photos)}</div>
        <section class="chapter-end">
          <div class="engraving" aria-hidden="true"></div>
          ${!last?
            '<h2>Глава '+(n+2)+'. '+text(titleAt(n+1))+'</h2>'+btn('read','Следующая глава →',{id,n:n+1}):
            !readable()&&book.titles.length>limit?
            '<h2>Вы прочитали две бесплатные главы</h2><p>Дальше — «'+text(titleAt(limit))+'».</p>'+
            (book.available?buy():note('Продажа книги пока не открыта.')):
            '<h2>'+(unfinished(book)?'Продолжение следует':'Конец книги')+'</h2>'+gift(book)}
          <div class="chapter-links">${n?a('read','← Предыдущая глава',{id,n:n-1}):''}${a('book','К книге',{id})}</div>
        </section>
      </article>
    </div>
    <div class="reader-dock">
      <div class="r-progress"><span>${n+1} / ${book.titles.length}</span><input id="seek" type="range" min="0" max="1000" value="0" aria-label="Позиция в главе"><output id="percentage">0%</output></div>
      <div class="r-tools">
        ${ctl('prev-screen','←','action')}${ctl('smaller','А−','action')}${ctl('larger','А+','action')}
        ${ctl('theme',get('light',true)?'Тёмная':'Светлая','action')}
        ${ctl('focus','На весь экран','action')}${ctl('next-screen','→','action')}
      </div>
    </div>`;
  const paper=$('.paper');
  const label=(k,v)=>root.querySelector('[data-do="'+k+'"]').setAttribute('aria-label',v);
  label('prev-screen','Листать назад');label('next-screen','Листать вперёд');
  label('smaller','Уменьшить шрифт');label('larger','Увеличить шрифт');
  setSize(0);
  await document.fonts.ready;
  await Promise.all([...paper.querySelectorAll('img')].map(im=>im.decode().catch(()=>{})));
  if(ticket!==version)return;
  activeChapter={id,n,limit,paper};
  if(query.has('toc'))chapterMenu($('[data-do=toc]'));
  if(old.chapter===n)paper.scrollTop=old.ratio!=null?old.ratio*distance():old.top||0;
  paper.addEventListener('scroll',savePosition,{passive:true});
  $('#seek').oninput=e=>{paper.scrollTop=Number(e.target.value)*distance()/1000;savePosition()};
  savePosition();
}
function distance(){
  const p=activeChapter.paper;
  return Math.max(0,p.scrollHeight-p.clientHeight);
}
function savePosition(){
  if(!activeChapter)return;
  const {id,n,paper}=activeChapter;
  const ratio=distance()?Math.min(1,Math.max(0,paper.scrollTop/distance())):1;
  $('#seek').value=Math.round(ratio*1000);
  $('#percentage').textContent=Math.round(ratio*100)+'%';
  root.querySelector('[data-do="prev-screen"]').disabled=!n&&paper.scrollTop<=1;
  root.querySelector('[data-do="next-screen"]').disabled=ratio>=.999&&n+1>=activeChapter.limit;
  put(progress(id),{chapter:n,ratio,top:paper.scrollTop,time:Date.now()});
}
function turn(step){
  if(!activeChapter)return;
  const {paper,n,limit}=activeChapter;
  if(step>0&&paper.scrollTop>=distance()-1&&n+1<limit)return go('read',{id,n:n+1});
  if(step<0&&paper.scrollTop<=1&&n>0)return go('read',{id,n:n-1});
  paper.scrollBy({top:step*(paper.clientHeight-42),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
}
function focusReader(on){
  root.classList.toggle('focused',on);
  const button=root.querySelector('[data-do="focus"]');
  if(button)button.textContent=on?'Свернуть':'На весь экран';
}
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&activeChapter)focusReader(false)});
addEventListener('keydown',e=>{
  if($('dialog[open]')||!activeChapter||e.target.matches('input,textarea,select')||e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.key==='Escape')focusReader(false);
  if(['ArrowRight','PageDown','ArrowLeft','PageUp'].includes(e.key)){
    e.preventDefault();turn(['ArrowRight','PageDown'].includes(e.key)?1:-1);
  }
});
addEventListener('pagehide',savePosition);
addEventListener('resize',()=>{if(activeChapter)savePosition()});
function setSize(delta){
  const n=Math.max(16,Math.min(34,Number(get('font',23))+delta));
  const progressBefore=activeChapter?activeChapter.paper.scrollTop/(distance()||1):0;
  put('font',n);root.style.setProperty('--size',n+'px');
  if(activeChapter){activeChapter.paper.scrollTop=progressBefore*distance();savePosition();}
}

function destination(){
  if(id && book)return go('checkout',{id});
  return go(query.get('to')==='library'?'library':'account');
}
function loginPage(){
  if(demo)return portal('Демонстрация',note('Это пример кабинета. Почта и пароль не нужны.')+
    '<form data-kind="auth">'+submit(authorPreview?'Открыть демо автора':'Открыть демо читателя')+'</form>');
  const create=page==='register',reset=page==='recover',confirm=page==='verify';
  const next={id,to:query.get('to')||''};
  const token=query.get('token')||'';
  const pass='<label>Пароль<input required type="password" minlength="10" maxlength="128" name="password" autocomplete="'+(create||reset?'new-password':'current-password')+'" placeholder="От 10 символов"></label>';
  const addr='<label>Электронная почта<input type="email" name="email" required maxlength="254" autocomplete="email"></label>';
  const check=create?'<label><input type="checkbox" required name="consent">Согласие на обработку данных</label>'+a('consent','Условия обработки данных')+a('privacy','Политика конфиденциальности'):'';
  const caption=create?'Регистрация':reset?'Восстановление пароля':confirm?'Подтверждение почты':'Вход';
  const button=confirm?'Подтвердить адрес':create?'Зарегистрироваться':reset?(token?'Сменить пароль':'Получить ссылку'):'Войти';
  portal(caption,`${query.has('changed')?note('Пароль изменён. Войдите с новым паролем.'):''}<form data-kind="auth">
    ${confirm?'':reset?(token?pass:addr):addr+pass+check}${submit(button)}
    </form><div class="gate-links">${!create?a('register','Регистрация',next):''}
    ${page!=='login'?a('login','Войти',next):a('recover','Забыли пароль?',next)}</div>`);
}
function passwordForm(){
  return `<form data-kind="password">
    <label>Текущий пароль<input type="password" name="old" autocomplete="current-password" maxlength="128" required></label>
    <label>Новый пароль от 14 символов<input name="new" type="password" autocomplete="new-password" minlength="14" maxlength="128" required></label>
    <label>Повторите новый пароль<input type="password" name="again" autocomplete="new-password" required></label>
    ${submit('Сменить пароль')}</form>`;
}
function account(){
  if(state.temporary)return view('Смените временный пароль',passwordForm()+ctl('logout','Выйти'));
  if(!state.user){
    if(demo)return loginPage();
    return portal('Личный кабинет','<p>Войдите по почте и паролю, чтобы продолжить чтение.</p>'+
      '<div class="portal-actions">'+btn('login','Войти')+btn('register','Создать аккаунт')+'</div>'+a('recover','Забыли пароль?'));
  }
  const last=publicBooks().filter(b=>b.titles.length&&saved(b.id).chapter!=null)
    .sort((a,b)=>(saved(b.id).time||0)-(saved(a.id).time||0))[0];
  const mark=last&&saved(last.id);
  const access=last&&((state.admin&&!demo)||state.orders.some(o=>o.book===last.id&&o.status==='paid'));
  const resume=last&&mark.chapter<(access?last.titles.length:last.free);
  const feature=resume?`<a class="reading-now" href="${url('read',{id:last.id})}">
    ${artwork(last)}<span class="resume-copy"><strong class="silver">${text(last.title)}</strong>
    <span>${text(last.titles[mark.chapter])}</span>
    <progress max="100" value="${Math.round((mark.ratio||0)*100)}" aria-label="Прогресс чтения"></progress>
    <span>Продолжить чтение →</span></span></a>`:journal();
  const links=(state.admin?deskLink('admin','Мои произведения','edit')+deskLink('orders','Заказы','receipt'):'')+
      deskLink('library','Моя библиотека','books')+deskLink('settings','Мои настройки','settings');
  document.title='Личный кабинет — Вселенная фэнтези';
  root.className='inner desk';
  root.innerHTML=`${a('index','← На главную',{},'back')}
    <section class="study">
      <div class="study-art">${feature}${!resume?btn('books','Выбрать книгу'):''}</div>
      <div class="study-list"><h1 class="silver">${text(state.name||'Личный кабинет')}</h1>
      <div class="engraving" aria-hidden="true"></div>
      <nav aria-label="Личный кабинет">${links}</nav>
      ${ctl('logout','Выйти','action')}</div>
    </section>`;
}
function journal(){
  return `<img class="journal" alt="" src="${img('journal')}">`;
}
function portal(title,body){
  document.title=title+' — Вселенная фэнтези';
  root.className='inner gate';
  root.innerHTML=a('index','← На главную',{},'back')+`<div class="study">
    <div class="study-art">${journal()}</div>
    <section class="gate-form"><h1 class="silver">${text(title)}</h1>
      <div class="engraving" aria-hidden="true"></div>${body}</section></div>`;
}
function deskLink(dest,label,icon){
  const paths={
    edit:'M5 19l4-1L21 6l-3-3L6 15z M14 7l3 3 M4 21h16',
    books:'M3 4h4v16H3z M9 4h4v16H9z M15 5l4-1 3 15-4 1z M3 8h4 M9 16h4',
    settings:'M3 6h7 M14 6h7 M3 12h2 M9 12h12 M3 18h11 M18 18h3 M10 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M5 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M14 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
    receipt:'M5 3l2 1 2-1 3 1 3-1 2 1 2-1v18l-3-1-4 1-4-1-3 1z M9 8h6 M9 12h6 M9 16h3'
  };
  return `<a href="${url(dest)}"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[icon]}"/></svg>${label}<span aria-hidden="true">→</span></a>`;
}
function settings(){
  if(!state.user)return go('account');
  view('Мои настройки',`<div class="preference-columns"><section><h2>Профиль и чтение</h2>
    <p>${text(state.user)}</p>
    <form data-kind="profile"><label>Имя<input name="name" maxlength="80" required value="${text(state.name||'')}"></label>
    <label>Тема чтения<select name="theme"><option value="light">Светлая</option><option value="dark" ${get('light',true)?'':'selected'}>Тёмная</option></select></label>
    <label>Размер шрифта<input type="number" name="size" min="16" max="34" value="${Number(get('font',23))}"></label>
    ${submit('Сохранить настройки')}</form></section>
    ${demo?'':'<section><h2>Пароль</h2>'+passwordForm()+'</section>'}</div>`,'account','Личный кабинет');
}

function library(){
  if(!state.user)return view('Моя библиотека',btn('login','Войти в библиотеку',{to:'library'}),'menu','Меню');
  const list=state.orders.map(o=>{
    const b=books.find(b=>b.id===o.book);
    if(!b)return '';
    const ok=o.status==='paid';
    const target=ok?'read':o.status==='pending'?'payment':'result';
    return '<a class="entry" href="'+url(target,{id:b.id})+'">'+artwork(b)+'<span class="silver">'+text(b.title)+'</span>'+
      (ok?(saved(b.id).chapter!=null?'Продолжить':'Читать'):statusName(o.status))+'</a>';
  }).join('');
  view('Моя библиотека',(list||'<p>У вас пока нет приобретённых книг.</p>')+
    '<div class="controls">'+btn('books','Все книги')+(demo&&list?ctl('clear','Сбросить тестовые покупки'):'')+'</div>','account','Личный кабинет');
}
const statusName=status=>({paid:'Оплата подтверждена',pending:'Ожидает оплаты',failed:'Оплата не прошла',refunded:'Платёж возвращён'})[status]||'Заказ не найден';
function checkout(){
  if(paid()||(!book.available&&order?.status!=='pending'))return bookPage();
  if(order?.status==='pending')return payment();
  const confirm=`<form data-kind="order">
    <label class="agreement"><input type="checkbox" name="accepted" required><span>Принимаю условия ${a('terms','оферты')}</span></label>
    ${submit('Перейти к оплате')}
  </form>`;
  const actions=preview?note('Оплата в этом файле отключена.'):state.user?confirm:
    '<div class="sign-order">'+btn('login','Войти и оформить',{id})+(demo?'':a('register','Создать аккаунт',{id}))+'</div>';
  view(unfinished(book)?'Подписка на книгу':'Оформление заказа',`
    <section class="invoice">
      <a class="order-art" href="${text(url('book',{id}))}">${artwork(book)}</a>
      <div class="order-copy">
        <h2 class="silver">${text(book.title)}</h2>
        <p>Наталья Маменишкис</p>
        <div class="engraving" aria-hidden="true"></div>
        ${accessTerms(book)}
        <div class="total"><span>К оплате</span><strong>${money(book.price)}</strong></div>
        ${actions}
        <p class="payment-note">${demo||state.local?'Тестовый заказ · без списания денег':'После подтверждения оплаты книга появится в библиотеке.'}</p>
      </div>
    </section>`,null);
  root.classList.add('checkout');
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
const pages={index:home,menu:menuPage,books:allBooks,author:authorPage,book:bookPage,contents,read:reader,library,account,settings,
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
    if(state.temporary&&page!=='account')return go('account');
    if(!Object.hasOwn(pages,page)||(['book','read','contents','checkout','payment','result'].includes(page)&&(!book||(!book.published&&!paid()))))
      return view('Страница недоступна',btn('books','Все книги'));
    if(['admin','edit','orders','delete','review'].includes(page)&&!state.admin)return account();
    await pages[page]();
    layout();
  } catch(e){view('Не удалось открыть страницу',btn('index','На главную'));showError(e);}
  finally{if(serial===version)returnLinks();}
}
async function auth(data){
  if(demo){
    setDemoUser(authorPreview?'Автор · демонстрация':'Читатель · демонстрация');
    if(page==='account'||page==='admin')return render();
    return destination();
  }
  const action=page==='recover'&&query.get('token')?'reset':page;
  const response=await api(action,{...data,token:query.get('token')||''});
  if(response.sent)return view('Проверьте почту',(state.local?'<p>Скопируйте ссылку из окна локального сервера в браузер.</p>':'<p>Если адрес доступен, на него придёт письмо со ссылкой.</p>')+a('login','Вернуться ко входу'));
  if(action==='verify'||action==='reset')return go('login');
  destination();
}
async function formAction(form){
  const data=Object.fromEntries(new FormData(form));
  switch(form.dataset.kind){
    case 'auth':return auth(data);
    case 'password':
      if(data.new!==data.again)throw Error('Пароли не совпадают.');
      await api('password',{old:data.old,new:data.new});
      return go('login',{changed:1});
    case 'profile':
      if(!demo)await api('profile',{name:data.name});
      put(state.admin?'author-name':'name',data.name);put('font',Number(data.size));put('light',data.theme==='light');
      if(!$('#success'))form.insertAdjacentHTML('beforeend','<p id="success" role="status">Настройки сохранены</p>');
      return;
    case 'order':
      if(preview||!book?.available||!state.user||paid())return bookPage();
      if(demo)put('orders',[{book:id,price:book.price,status:'pending',id:Date.now().toString().slice(-6)},...state.orders.filter(o=>o.book!==id)]);
      else await api('order',{book:id,price:book.price,accepted:data.accepted==='on'});
      return go('payment',{id});
    case 'save':return saveBook();
  }
}
function demoStatus(status){put('orders',state.orders.map(o=>o.book===id?{...o,status}:o));go('result',{id});}
async function handle(name,el){
  switch(name){
    case 'toc':return chapterMenu(el);
    case 'gift':return coffee(books.find(b=>b.id===el.dataset.book),el);
    case 'back':return backwards();
    case 'pay':if(demo&&!preview)demoStatus('paid');break;
    case 'fail':if(demo)demoStatus('failed');break;
    case 'logout':if(!demo)await api('logout',{});else setDemoUser(null);go('index');break;
    case 'clear':if(demo){put('orders',[]);books.forEach(b=>put(progress(b.id),{}));await render();}break;
    case 'prev-screen':turn(-1);break;
    case 'next-screen':turn(1);break;
    case 'focus':{
      const on=!root.classList.contains('focused');
      if(on&&document.fullscreenEnabled){try{await document.documentElement.requestFullscreen()}catch{}}
      if(!on&&document.fullscreenElement)await document.exitFullscreen();
      focusReader(on);break;
    }
    case 'theme': put('light',!get('light',true));$('.page').classList.toggle('light',get('light'));el.textContent=get('light')?'Тёмная':'Светлая';break;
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
  const management=books.map(b=>`<article class="manage-book">
    ${artwork(b)}
    <div><h2>${text(b.title)}</h2>
      <p>${b.published?'На сайте':'Черновик'} · Главы — ${b.titles.length}${b.price?' · '+money(b.price):''}</p></div>
    <div class="controls">${btn('edit','Изменить',{id:b.id})}${b.published?btn('book','Открыть',{id:b.id}):''}</div>
    </article>`).join('');
  view('Мои произведения','<div class="controls">'+btn('edit','+ Добавить книгу')+btn('orders','Заказы и доступы')+'</div>'+
    '<section class="manage-list">'+management+'</section>','account','Личный кабинет');
}
const emptyChapter=()=>({title:'',body:'',draft:true,photos:[]});
let chapterIndex=0;
function chapterFields(){
  const rows=editorData.chapters;
  $('[data-do="chapters-tab"]').textContent='Главы · '+rows.length;
  chapterIndex=Math.max(0,Math.min(rows.length-1,chapterIndex));
  const c=rows[chapterIndex],i=chapterIndex;
  $('#chapters').innerHTML=!c?'<p>Добавьте первую главу.</p>':`
    <label>Перейти к главе<select id="chapter-picker">${rows.map((r,j)=>'<option value="'+j+'" '+(i===j?'selected':'')+'>'+text((r.title||'Новая глава')+(r.draft?' · черновик':''))+'</option>').join('')}</select></label>
    <fieldset data-no="${i}"><legend>${i+1} из ${rows.length}</legend>
    <label>Название главы<input class="chapter-title" maxlength="180" value="${text(c.title)}"></label>
    <div class="tools">${ctl('bold','Жирный')}${ctl('italic','Курсив')}${ctl('preview','Предпросмотр')}</div>
    <label class="editor-body">Текст<textarea class="body" rows="13">${text(c.body)}</textarea></label>
    <article class="prose" hidden></article>
    <label>Вставить иллюстрацию<input type="file" accept="image/jpeg,image/png,image/webp" data-photo></label>
    <label><input class="draft" type="checkbox" ${c.draft?'checked':''}>Черновик главы</label>
    <div class="tools">${i?ctl('up','Выше'):''}${i<rows.length-1?ctl('down','Ниже'):''}${ctl('remove','Убрать главу')}</div>
    </fieldset>`;
  if(c)$('#chapter-picker').onchange=e=>{syncChapters();chapterIndex=Number(e.target.value);chapterFields()};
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
  const b=editorData;chapterIndex=0;
  view(id?b.title:'Новая книга',`<form data-kind="save" class="wide">
  <div class="tabs">${ctl('cover-tab','Карточка')}${ctl('chapters-tab','Главы · '+b.chapters.length)}</div>
  <div id="book-form"><div class="cover-form">
  <figure id="art">${id?artwork(b):''}</figure><div>
  <label>Название<input name="title" value="${text(b.title)}" maxlength="180" required></label>
  <div class="grid"><label>Жанр<input name="genre" value="${text(b.genre)}" maxlength="90"></label>
  <label>Возрастное ограничение<input name="age" placeholder="Например, 18+" value="${text(b.age)}" maxlength="12"></label>
  <label>Цена в рублях<input type="number" name="price" value="${text(b.price)}" min="1" max="100000" required></label>
  
  <label>Позиция в каталоге<input name="position" type="number" min="1" max="100000" required value="${text(b.position||books.length+1)}"></label>
  <label>Статус<select name="status"><option>Завершена</option><option ${b.status==='В процессе'?'selected':''}>В процессе</option></select></label></div>
  <p class="note">Для книги в процессе укажите разовую цену подписки. При завершении выберите «Завершена» и увеличьте цену. У подписчиков доступ сохранится.</p>
  <label>Обложка · JPEG, PNG или WebP до 2 МБ<input type="file" data-cover accept="image/jpeg,image/png,image/webp"></label>
  </div></div>
  <label>Аннотация<textarea name="intro" maxlength="3000" rows="4">${text(b.intro)}</textarea></label>
  </div><div id="chapter-form" hidden><div id="chapters"></div>${ctl('add','+ Добавить главу','action')}</div>
  <label><input type="checkbox" name="published" ${b.published?'checked':''}>Опубликовать книгу</label>
  ${submit('Сохранить книгу')}${id?a('delete','Удалить книгу',{id}):''}</form>`,'admin','Кабинет автора');
  chapterFields();
  showEditorTab(false);
  $('form').addEventListener('invalid',()=>showEditorTab(false),true);
}
function showEditorTab(chapters){
  $('#book-form').hidden=chapters;
  $('#chapter-form').hidden=!chapters;
  $('[data-do="cover-tab"]').setAttribute('aria-pressed',String(!chapters));
  $('[data-do="chapters-tab"]').setAttribute('aria-pressed',String(chapters));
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
    free:FREE_CHAPTERS,position:Number(data.position),cover:editorData.cover||'',
    chapters:editorData.chapters,revision:editorData.revision||0};
  if(!b.title.trim()||(!b.cover&&!catalog.some(x=>x.id===id)))throw Error('Добавьте название и обложку.');
  if(b.chapters.some(c=>!c.draft&&(!c.title||!c.body.trim())))throw Error('Проверьте текст и названия публикуемых глав.');
  if(b.published && !unfinished(b) && b.chapters.filter(c=>!c.draft).length<b.free)throw Error('Опубликуйте первые две главы.');
  if(book&&unfinished(book)&&!unfinished(b)&&b.price<=book.price)throw Error('При завершении книги укажите цену выше цены подписки.');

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
    (o.status==='pending'?note(state.local?'Тестовое подтверждение открывает доступ без оплаты.':'Проверьте поступление средств до открытия доступа.')+ctl('approve','Подтвердить оплату','action')+' '+ctl('failed','Отметить отказ'):
    o.status==='paid'?note('Отметка о возврате закрывает доступ. Перевод средств выполняется отдельно.')+ctl('refunded','Зафиксировать выполненный возврат'):''),
    'orders','Заказы');
}
let removed;
async function adminAction(name,el){
  if(name==='cover-tab'||name==='chapters-tab')return showEditorTab(name==='chapters-tab');
  if(name==='undo'){syncChapters();editorData.chapters.splice(removed.i,0,removed.item);chapterIndex=removed.i;el.remove();chapterFields();return;}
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
  if(name==='add'){chapterIndex=rows.length;rows.push(emptyChapter());}
  if(name==='remove'){
    removed={i,item:rows.splice(i,1)[0]};
    if(!$('[data-do="undo"]'))$('#chapter-form').insertAdjacentHTML('beforeend',ctl('undo','Вернуть удалённую главу'));
  }
  if(name==='up'||name==='down'){chapterIndex=i+(name==='up'?-1:1);rows.splice(chapterIndex,0,rows.splice(i,1)[0]);}
  if(name==='preview'){
    const preview=set.querySelector('article');
    preview.hidden=!preview.hidden;
    set.querySelector('.editor-body').hidden=!preview.hidden;el.textContent=preview.hidden?'Предпросмотр':'К тексту';
    preview.innerHTML=format(rows[i].body,rows[i].photos);return;
  }
  if(name==='bold'||name==='italic'){
    const area=set.querySelector('textarea'), mark=name==='bold'?'**':'*';
    const start=area.selectionStart, end=area.selectionEnd;
    area.setRangeText(mark+(area.value.slice(start,end)||'текст')+mark,start,end,'select');area.focus();return;
  }
  chapterFields();
}
if(inline){
  if(!history.state)history.replaceState({internal:false},'');
  window.addEventListener('hashchange',()=>{
    if(!history.state)history.replaceState({internal:true},'');
    render();
  });
}
window.addEventListener('pageshow',e=>{if(e.persisted)render();});
render();
