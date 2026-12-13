const S=48000,N=S*15,a=new Float32Array(N),b=new Float32Array(N),tau=2*Math.PI
let seed=1,rand=()=> (seed=seed*16807%2147483647)/2147483647-.5
function add(start,dur,pan,fn){
for(let i=0,j=Math.round(start*S);i<dur*S&&j<N;i++,j++){
let t=i/S,v=fn(t)*Math.min(1,(dur-t)*4)
a[j]+=v*(1-pan);b[j]+=v*(1+pan)}}
function note(start,dur,n,vol,bell=false){
for(let k of (bell?[0]:[-1,0,1])){
let f=440*2**((n-69)/12)*(1+.0027*k)
add(start,dur,k*.44+rand()*.3,t=>{
let x=tau*f*t+.13*Math.sin(t*31)
return vol*(bell?Math.exp(-3*t)*Math.min(1,200*t)*(Math.sin(x)+.32*Math.sin(x*2.76)+.13*Math.sin(x*4.07)):Math.min(1,t*6)*(.28*Math.sin(x)+.13*Math.sin(2*x)+.085*Math.sin(3*x)+.05*Math.sin(4*x)+.028*Math.sin(5*x))*(.8+.2*Math.cos(4*t)))})}}
for(let [s,d,...ns] of [[0,1.9,38,45,57,62,66],[1.6,1.9,34,41,53,58,62],[3.2,1.9,31,43,55,59,62],[4.8,1.85,33,45,52,57,61,64],[6.4,3.6,26,38,45,54,57,62,66,69]]){
ns.forEach((n,i)=>note(s,d,n,i<2?.24:.13))
for(let i=0;i<(s>6?12:8);i++)note(s+i*.2,1.5,ns[2+i%3]+12,.086,true)}
;[62,66,69,70,69,65,67,71,74,73,76,81,78].forEach((n,i)=>note(.4+i*.5,i===12?3.5:.79,n,.19))
for(let s of [0,1.6,3.2,4.8,5.6,6,6.4,7.11,7.80,8.71]){
let low=0
add(s,1.2,rand()*.4,t=>{low=.91*low+rand();return (.53*Math.sin(tau*(47*t-.65*Math.exp(-t*24)))+.18*low)*Math.exp(-6*t)})}
for(let s of [0,4.8,6.4,8.4])add(s,2.2,rand(),t=>rand()*.19*Math.exp(-2*t))
for(let [start,notes] of [[9.6,[43,50,59,62,67]],[11.2,[45,52,57,61,64]],[12.8,[38,45,54,62,66,69]]]){
  notes.forEach((n,i)=>note(start,start===12.8?2.2:1.95,n,.105))
  notes.slice(2).forEach((n,i)=>note(start+.4*i,1.8,n+12,.078,true))
}
for(let y of [a,b])for(let i=0;i<N;i++)for(let j of [3761,5743,8121])if(i>j)y[i]+=.18*y[i-j]
let w=Buffer.alloc(44+4*N);w.write('RIFF');w.writeUInt32LE(w.length-8,4);w.write('WAVEfmt ',8);w.writeUInt32LE(16,16);w.writeUInt16LE(1,20);w.writeUInt16LE(2,22);w.writeUInt32LE(S,24);w.writeUInt32LE(S*4,28);w.writeUInt16LE(4,32);w.writeUInt16LE(16,34);w.write('data',36);w.writeUInt32LE(N*4,40)
for(let i=0;i<N;i++)for(let j=0;j<2;j++)w.writeInt16LE(30000*Math.tanh((j?b:a)[i])*Math.min(1,i/800,(N-i)/30000),44+i*4+j*2)
require('fs').writeFileSync('mix15.wav',w)
