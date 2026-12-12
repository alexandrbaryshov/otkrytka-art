import path from 'node:path';
import {mkdir,cp,readdir,stat,readFile} from 'node:fs/promises';
const source=path.resolve('public');
const dest=path.resolve('dist');
await mkdir(dest,{recursive:true});
await cp(source,dest,{recursive:true});
const files=await readdir(source,{recursive:true});
let total=0, catsBytes=0, barbieBytes=0;
for(const name of files){
  const info=await stat(path.join(dest,name));
  if(!info.isFile()) continue;
  total+=info.size;
  if(name.split(path.sep).join('/').startsWith('assets/cards/wedding/barbie/')) barbieBytes+=info.size;
  if(name.split(path.sep).join('/').startsWith('assets/cards/wedding/cats/')) catsBytes+=info.size;
  if(name.endsWith('.html')){
    const html=await readFile(path.join(dest,name),'utf8');
    for(const entry of html.matchAll(/(?:src|href)="(\/(?:assets\/[^"]+|[^"/]+\.(?:css|js)))"/g))
      await stat(path.join(dest,entry[1]));
  }
}
const publicBudgetMiB = 30;
if(catsBytes>2*1024*1024) throw Error('Wedding cats assets exceed 2 MiB.');
if(barbieBytes>2*1024*1024) throw Error('Wedding Barbie assets exceed 2 MiB.');
if(total-catsBytes-barbieBytes>publicBudgetMiB*1024*1024) throw Error(`Public assets exceed ${publicBudgetMiB} MiB.`);
console.log('Production assets verified in dist ('+(total/1024/1024).toFixed(1)+' MiB).');
