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
    link.className='library-entry';
    title.textContent=card.name?'Для '+card.name:'Новая открытка';
    meta.textContent=[card.mode==='team'?'От коллектива':'Личная',card.state,new Date(card.date).toLocaleDateString('ru-RU')].join(' · ');
    link.append(title,meta);li.append(link);
    if(card.state!=='Срок завершён'){
      const button=document.createElement('button');
      button.className='text-button';
      button.textContent='Сохранить личную ссылку управления';
      button.addEventListener('click',async()=>{
        try {
          const id=encodeURIComponent(card.url.split('/').at(-1));
          const reply=await fetch('/api/drafts/'+id+'/management-link',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
          if(!reply.ok) throw Error('Не удалось получить ссылку. Обновите страницу.');
          const field=document.createElement('input');
          field.readOnly=true;
          field.value=new URL((await reply.json()).url,location.origin).href;
          field.setAttribute('aria-label','Личная ссылка управления');
          const hint=document.createElement('p');hint.textContent='Сохраните у себя. По этой ссылке можно управлять открыткой.';
          button.replaceWith(hint,field);field.select();
        }catch(error){status.textContent=error.message;}
      });
      li.append(button);
    }
    list.append(li);
  }
}catch(error){status.textContent=error.message;}

