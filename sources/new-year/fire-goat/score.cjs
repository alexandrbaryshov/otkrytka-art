const fs=require("fs");
const rate=48000, notes=new Float32Array(15*rate);
function pluck(start,n,gain,decay){
 const f=440*2**((n-69)/12);
 for(let i=Math.round(start*rate);i<notes.length;i++){
  const t=i/rate-start, a=t*f*2*Math.PI;
  notes[i]+=gain*Math.min(1,t*150)*Math.exp(-t/decay)*(Math.sin(a)+.35*Math.sin(2.002*a)+.16*Math.sin(3.01*a)+.12*Math.sin(5.1*a)*Math.exp(-6*t));
 }
}
const A=[45,52,57,61],D=[50,57,62,66],G=[43,50,59,62];
[A,D,D,D,D,A,A,G,G,G,D,A,D,G,D].forEach((ch,i)=>{
 const g=i<9?.036:.068;
 pluck(i,ch[0],g,.7);
 pluck(i+.02,ch[2],g*.8,.52);
 pluck(i+.5,ch[1],g*.7,.45);
 pluck(i+.52,ch[3],g*.7,.5);
 if(i>=9)pluck(i,ch[3]+12,.043,.7);
});
[81,78,76,73,74,78,79,83,81].forEach((n,i)=>pluck(10+i*.5,n,.049,.42));
fs.writeFileSync("score.f32",Buffer.from(notes.buffer));
