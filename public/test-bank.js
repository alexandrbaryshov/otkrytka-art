const id=encodeURIComponent(location.pathname.split('/').at(-1));
const url='/api/orders/'+id;
const pay=document.querySelector('#pay');
const cancel=document.querySelector('#cancel');
const feedback=document.querySelector('#feedback-bank');
async function request(path,options) {
  const response=await fetch(path,options);
  const data=await response.json();
  if(!response.ok) throw Error(data.error || 'Не удалось загрузить заказ.');
  return data;
}
async function finish(result) {
  pay.disabled=cancel.disabled=true;
  try {
    const data=await request(url+'/test-payment',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({result})});
    location.replace(data.orderUrl);
  } catch(error) {
    feedback.textContent=error.message;
    pay.disabled=cancel.disabled=false;
  }
}
pay.addEventListener('click',()=>finish('success'));
cancel.addEventListener('click',()=>finish('cancel'));
try {
  const order=await request(url);
  if(order.status!=='pending') location.replace('/orders/'+id);
  else {
    document.querySelector('#summary').textContent=(order.mode==='team'?'Коллективная открытка':'Личная открытка')+' · '+order.amount+' ₽ · 90 дней доступа';
    pay.disabled=cancel.disabled=false;
  }
} catch(error) {feedback.textContent=error.message;document.querySelector('#summary').textContent='Заказ недоступен';}

