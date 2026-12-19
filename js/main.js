'use strict';

const $ = selector => document.querySelector(selector);
const root = $('#content');
const demo=true,preview=true,inline=false;
const text = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
const img = name => window.webImages?.[name] || 'assets/web/'+name+'.webp';
const memory = new Map();
function get(k, fallback=null) {
  try {return JSON.parse(localStorage.getItem('fantasy-pages:'+k)) ?? memory.get(k) ?? fallback;}
  catch {return memory.get(k) ?? fallback;}
}
function put(k,v) {
  memory.set(k,v);
  try {localStorage.setItem('fantasy-pages:'+k,JSON.stringify(v));}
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
const unfinished=b=>b.status==='В процессе';
function artwork(b){
  const frame=unfinished(b);
  const tagged=frame&&b.id==='not-last'&&!b.cover;
  const alt=b.title+(frame?' — в процессе':'');
  const src=b.cover||img(tagged?'in-progress':b.id);
  return `<span class="jacket${tagged?' tagged':frame?' emerald':''}"><img src="${text(src)}" alt="${text(alt)}" loading="lazy"></span>`;
}
const progress=id=>'reading:'+id;
const saved=id=>get(progress(id),{});
let state={},books=[],page,query,id,book,order,version=0;
async function loadState(){
  state={user:get('user'),admin:false,orders:[],name:get('name','Читатель')};
  books=catalog.map(b=>({...b,published:true,available:false,free:1,
    titles:b.chapters.map(c=>c.title),status:b.id==='not-last'?'В процессе':'Завершена'}));
  book=books.find(b=>b.id===id);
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
  $('.page').dataset.page=page;
  $('#navigation').innerHTML=`<a class="brand" href="${url('index')}" aria-label="Вселенная фэнтези Натальи Маменишкис. Главная"></a>
    ${page==='menu'?'':`<a class="menu-button" href="${url('menu')}">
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
}
function menuPage(){
  view('Меню','<nav class="navigation" aria-label="Разделы сайта">'+
    btn('index','Главная')+btn('books','Все книги')+btn('author','Об авторе')+btn('account','Личный кабинет')+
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
      `<a class="tile" aria-label="${text(b.title+(unfinished(b)?' — в процессе':''))}" href="${url('book',{id:b.id})}">${artwork(b)}<strong class="silver">${text(b.title)}</strong></a>`).join('')||'<p>Книг по запросу нет.</p>';
  };
  $('#search').addEventListener('input',filter);filter();
}
function buy(){return ''}
function bookPage(){
  const hasText=book.titles.length>0;
  const label=readable()?(saved(id).chapter!=null?'Продолжить чтение':'Читать книгу'):'Читать 1-ю главу бесплатно';
  const info=[book.genre,book.age].filter(Boolean).join(' · ');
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
        <div class="purchase">
          ${hasText?btn('read',label,readable()?{id}:{id,n:0}):''}
          ${buy()}
          ${readable()&&hasText?btn('contents','Оглавление',{id}):''}
        </div>
      </div>
    </article>`;
}
let activeChapter=null;
const readable=()=>false;
const titleAt=i=>book.titles[i]||'';
function contents(){
  const list=book.titles.map((title,i)=>{
    const label=titleAt(i);
    if(readable()||i===0)return a('read',label,{id,n:i},'entry');
    if(unfinished(book))return '';
    return book.available?a('checkout',label+' · Купить',{id},'entry'):'<p class="entry">'+text(label)+'</p>';
  }).join('');
  view('Оглавление',a('book',book.title,{id})+list+'<div class="controls">'+buy()+'</div>','books','Все книги');
}
function format(body,photos=[]){
  let out=text(body).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/\*([^*\n]+)\*/g,'<em>$1</em>');
  return out.replace(/\[иллюстрация (\d+)\]/g,(_,n)=>photos[n-1]?'<img alt="Иллюстрация '+n+'" src="'+text(photos[n-1])+'">':'');
}
async function reader(){
  const limit=readable()?book.titles.length:Math.min(1,book.titles.length);
  const n=Number(query.get('n')??Math.min(saved(id).chapter||0,limit-1));
  if(!Number.isInteger(n)||n<0||n>=limit)return go('book',{id});
  const ticket=version, old=saved(id);
  const ch=book.chapters[n];
  if(version!==ticket)return;
  document.title=titleAt(n)+' — '+book.title;
  const last=n+1===limit;
  root.className='reader-app';
  root.innerHTML=`
    <nav class="reader-head" aria-label="Навигация по книге">
      ${a('book','← К книге',{id},'action')}
      <strong>${text(book.title)}</strong>
      ${btn('contents','Оглавление',{id})}
      ${btn('account','Кабинет')}
    </nav>
    <div class="paper" tabindex="0" aria-label="Текст книги">
      <article class="leaf">
        <h1>${text(titleAt(n))}</h1>
        ${demo&&book.sample?note('Демонстрационный текст для проверки читалки.'):''}
        <div class="prose">${format(ch.body??ch.text,ch.photos)}</div>
        ${last?'<h2>'+(!readable()?'Конец бесплатного фрагмента':'Конец книги')+'</h2>':''}
        <div class="controls">${n?btn('read','← Предыдущая глава',{id,n:n-1}):btn('book','К книге',{id})}
        ${!last?btn('read','Следующая глава →',{id,n:n+1}):(!readable()&&buy())||btn('books','Все книги')}</div>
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
  if(!activeChapter||e.target.matches('input,textarea,select')||e.ctrlKey||e.altKey||e.metaKey)return;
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


function account(){
  if(!state.user){
    portal('Личный кабинет','<p>Здесь можно продолжить чтение. Имя и закладки сохраняются в этом браузере.</p><div class="portal-actions">'+ctl('demo-reader','Открыть кабинет читателя','action')+'</div>');
    return;
  }
  const last=publicBooks().filter(b=>b.titles.length&&saved(b.id).chapter!=null)
    .sort((a,b)=>(saved(b.id).time||0)-(saved(a.id).time||0))[0];
  const mark=last&&saved(last.id);
  const access=last&&((state.admin&&!demo)||state.orders.some(o=>o.book===last.id&&o.status==='paid'));
  const resume=last&&mark.chapter<(access?last.titles.length:1);
  const feature=resume?`<a class="reading-now" href="${url('read',{id:last.id})}">
    ${artwork(last)}<span class="resume-copy"><strong class="silver">${text(last.title)}</strong>
    <span>${text(last.titles[mark.chapter])}</span>
    <progress max="100" value="${Math.round((mark.ratio||0)*100)}" aria-label="Прогресс чтения"></progress>
    <span>Продолжить чтение →</span></span></a>`:journal();
  const links=deskLink('library','Моя библиотека','books')+deskLink('settings','Мои настройки','settings');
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

    <form data-kind="profile"><label>Имя<input name="name" maxlength="80" required value="${text(state.name||'')}"></label>
    <label>Тема чтения<select name="theme"><option value="light">Светлая</option><option value="dark" ${get('light',true)?'':'selected'}>Тёмная</option></select></label>
    <label>Размер шрифта<input type="number" name="size" min="16" max="34" value="${Number(get('font',23))}"></label>
    ${submit('Сохранить настройки')}</form></section>
    </div>`,'account','Личный кабинет');
}

function library(){
  if(!state.user)return go('account');
  const list=publicBooks().filter(b=>b.titles.length&&saved(b.id).chapter!=null).sort((a,b)=>saved(b.id).time-saved(a.id).time);
  view('Моя библиотека', (list.map(b=>'<a class="entry" href="'+url('read',{id:b.id})+'">'+artwork(b)+'<span class="silver">'+text(b.title)+'</span>Продолжить</a>').join('')||'<p>Здесь появятся книги, которые вы начали читать.</p>')+'<div class="controls">'+btn('books','Все книги')+'</div>','account','Личный кабинет');
}
const legal={terms:'Публичная оферта',privacy:'Политика конфиденциальности',consent:'Согласие на обработку персональных данных'};
function legalPage(){
  const copy=state.documents?.[page];
  view(legal[page],copy?'<div class="prose">'+text(copy)+'</div>':note('Документ ожидает утверждения автором. Реальные продажи по этой версии не ведутся.')+
    (demo?'<p>В демоверсии позиция чтения, имя и настройки сохраняются только в вашем браузере. Данные банковских карт не запрашиваются.</p>':''),
    'menu','Меню');
}
const pages={index:home,menu:menuPage,books:allBooks,author:authorPage,book:bookPage,contents,read:reader,library,account,settings,
  privacy:legalPage,terms:legalPage,consent:legalPage};
async function render(){
  const serial=++version;
  activeChapter=null;
  const route=inline?location.hash.slice(2).split('?'):[location.pathname.split('/').pop().replace(/\.html$/,''), location.search];
  page=route[0]||'index';query=new URLSearchParams(route[1]);id=query.get('id')||'';
  try {
    await loadState();
    if(serial!==version)return;
    chrome();window.scrollTo(0,0);
    if(!Object.hasOwn(pages,page)||(['book','read','contents'].includes(page)&&!book))
      return view('Страница недоступна',btn('books','Все книги'));
    await pages[page]();
    layout();
  } catch(e){view('Не удалось открыть страницу',btn('index','На главную'));showError(e);}
}
async function formAction(form){
  const data=Object.fromEntries(new FormData(form));
  switch(form.dataset.kind){
    case 'profile':

      put(state.admin?'author-name':'name',data.name);put('font',Number(data.size));put('light',data.theme==='light');
      if(!$('#success'))form.insertAdjacentHTML('beforeend','<p id="success" role="status">Настройки сохранены</p>');
      return;
  }
}
async function handle(name,el){
  switch(name){
    case 'demo-reader':put('user','Читатель');await render();break;
    case 'logout':put('user',null);go('index');break;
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
    default:break;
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

window.addEventListener('pageshow',e=>{if(e.persisted)render();});
render();
