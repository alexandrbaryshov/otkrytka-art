const secret=location.hash.slice(1);
if(secret) history.replaceState(null,'',location.pathname);
const id=encodeURIComponent(location.pathname.split('/').at(-1));
const button=document.querySelector('#restore');
const info=document.querySelector('#info');
if(!secret){button.disabled=true;info.textContent='Скопируйте личную ссылку целиком, включая часть после знака #.';}
button.addEventListener('click',async()=>{
  button.disabled=true;
  try {
    const response=await fetch('/api/drafts/'+id+'/restore',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret})});
    const data=await response.json();
    if(!response.ok) throw Error(data.error || 'Не удалось открыть ссылку.');
    location.replace(data.url);
  }catch(error){info.textContent=error.message;button.disabled=false;}
});
