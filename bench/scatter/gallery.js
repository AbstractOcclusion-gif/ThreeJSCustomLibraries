import './gallery.css';
import {cards,sections,heading,includesCard,results} from './shelf.js';
import {icon} from './gallery-icons.js';

const storageKey='scatter.shortlist';
function readFavourites(){
  try{
    const ids=JSON.parse(localStorage.getItem(storageKey)??'[]');
    return new Set(ids.filter(id=>cards.some(card=>card.id===id)));
  }catch{return new Set()}
}
function thumbnail({family,kind}){
  const file=family+'-'+kind;
  return typeof __SCATTER_PREVIEWS__!=='undefined'?__SCATTER_PREVIEWS__[file+'.webp']:
    new URL(`./thumb/${file}.webp`,import.meta.url).href;
}

export function createGallery(open,load){
  const app=document.createElement('div'),saved=readFavourites();
  app.id='library';
  app.hidden=true;
  app.innerHTML=`
    <div class="topline">
      <div class="logo">${icon('leaf')}Scatter Studio</div>
      <div class="searchbar">${icon('search')}<input type="search" aria-label="Search all assets and scenes" placeholder="Search assets and scenes" autocomplete="off"></div>
      <button id="open">${icon('open')}Open file</button>
    </div>
    <div class="shelf">
      <div class="sidebar"></div>
      <div class="results">
        <div class="headline">
          <div><h2></h2><span id="number" aria-live="polite"></span></div>
          <div class="sort">${icon('sort')}<select aria-label="Sort">
            <option value="type">By type</option><option value="az">Name A–Z</option><option value="za">Name Z–A</option>
          </select></div>
        </div>
        <div class="grid"></div>
      </div>
    </div>
    <div class="opening" role="status" hidden></div>
    <div class="notice" role="status"></div>`;
  document.body.append(app);
  const $=q=>app.querySelector(q);
  const grid=$('.grid'),search=$('input'),sort=$('select'),opening=$('.opening');
  const nodes=new Map();
  let group='all',last;
  $('.sidebar').innerHTML=sections.map(([title,keys])=>
    '<div class="group">'+title+'</div>'+keys.map(key=>
      `<button data-group="${key}">${icon(key)}<span>${heading(key)}</span>
        <small>${cards.filter(card=>includesCard(card,key,saved)).length}</small></button>`
    ).join('')).join('');

  // Keep the same buttons and decoded images while typing or changing sort order.
  function tile(card){
    const {id,family,title,label}=card;
    if(!nodes.has(id)){
      const el=document.createElement('div');
      el.className='card';
      el.innerHTML=`<button class="item" data-id="${id}">
        <span class="picture ${family}"><img alt="" loading="lazy" decoding="async"></span>
        <span class="caption"><div class="title"></div><div class="family">${label}</div></span>
      </button>
      <button class="favourite" aria-pressed="${saved.has(id)}" data-star="${id}">${icon('star')}</button>`;
      el.querySelector('img').src=thumbnail(card);
      el.querySelector('.title').textContent=title;
      el.querySelector('.favourite').setAttribute('aria-label','Favourite '+title);
      nodes.set(id,el);
    }
    return nodes.get(id);
  }
  function draw(reset=true){
    const query=search.value.trim();
    const matches=results(group,saved,query,sort.value);
    for(const button of app.querySelectorAll('.sidebar button')){
      button.setAttribute('aria-pressed',String(!query&&button.dataset.group===group));
    }
    $('h2').textContent=query?'Search results':heading(group);
    $('#number').textContent=matches.length;
    grid.replaceChildren(...matches.map(tile));
    if(!matches.length)grid.innerHTML=`<div class="empty">${query?'No matches. Try birch or bouleau.':'Tap a star to keep an item here.'}
      <br><button data-group="all">See all assets</button></div>`;
    if(reset)grid.scrollTop=0;
  }
  function favourite(button,id){
    if(saved.has(id))saved.delete(id);
    else saved.add(id);
    try{localStorage.setItem(storageKey,JSON.stringify([...saved]))}
    catch{report('Favourites are available for this session only.')}
    button.setAttribute('aria-pressed',String(saved.has(id)));
    $('[data-group=star] small').textContent=saved.size;
    if(group==='star'&&!search.value.trim())draw(false);
  }
  function report(message){$('.notice').textContent=message}
  search.oninput=()=>{report('');draw()};
  sort.onchange=()=>draw();
  app.onclick=event=>{
    const button=event.target.closest('button');
    if(!button||!opening.hidden)return;
    const {group:key,star,id}=button.dataset;
    report('');
    if(button.id==='open')load();
    else if(key){group=key;search.value='';draw()}
    else if(star)favourite(button,star);
    else if(id){
      last=button;
      const card=cards.find(item=>item.id===id);
      opening.textContent='Opening '+card.title+'…';
      opening.hidden=false;
      // Let the browser paint feedback before generating the selected model.
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        try{open(card)}
        catch(error){console.error(error);report('Could not open '+card.title+'. Check WebGL 2 support.')}
        finally{opening.hidden=true}
      }));
    }
  };
  return {
    report,
    show(){
      document.body.classList.add('browsing');
      app.hidden=false;
      if(!grid.childElementCount)draw();
      last?.focus({preventScroll:true});
    },
    hide(){
      if(app.hidden)return;
      app.hidden=true;
      document.body.classList.remove('browsing');
      window.scrollTo(0,0);
      document.getElementById('backToLibrary').focus({preventScroll:true});
    }
  };
}
