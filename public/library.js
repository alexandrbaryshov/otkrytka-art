const list=document.querySelector('#library');
const status=document.querySelector('#library-status');
try {
  const response=await fetch('/api/library',{cache:'no-store'});
  if(!response.ok) throw Error('Не удалось загрузить открытки. Обновите страницу.');
  const cards=await response.json();
  status.textContent=cards.length?'':'Здесь появится ваша первая сохранённая открытка.';
  for(const card of cards){
    const li=document.createElement('li'),link=document.createElement('a'),title=document.createElement('strong'),meta=document.createElement('small');
    link.href=card.url;
    if(card.url.startsWith('/create/')) link.addEventListener('click',()=>{
      try { sessionStorage.setItem('editor-entry',card.url.split('/').at(-1)); } catch { /* Storage is optional. */ }
    });
    link.className='library-entry';
    title.textContent=card.name?'Для '+card.name:'Новая открытка';
    meta.textContent=[card.mode==='team'?'От коллектива':'Личная',card.state,new Date(card.date).toLocaleDateString('ru-RU')].join(' · ');
    link.append(title,meta);li.append(link);
    list.append(li);
  }
}catch(error){status.textContent=error.message;}

