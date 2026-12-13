const fs=require('fs'),{spawn}=require('child_process'),{once}=require('events');
(async()=>{
const b=await require('playwright').chromium.launch({channel:'chrome',args:['--enable-gpu']})
try{
const page=await b.newPage()
await page.evaluate(async ({maps,w})=>{
function canvas(w,h){let c=document.createElement('canvas');c.width=w;c.height=h;return c}
let c=canvas(w,w*16/9),g=c.getContext('webgl2',{preserveDrawingBuffer:true}),p=g.createProgram()
function shader(type,src){let s=g.createShader(type);g.shaderSource(s,'#version 300 es\n'+src);g.compileShader(s);if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(s));g.attachShader(p,s)}
shader(g.VERTEX_SHADER,'void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}')
shader(g.FRAGMENT_SHADER,`
precision highp float;
uniform sampler2D earth,cloud,night,letters,sky;
uniform float t,W;
out vec4 frag;
float hash(vec2 q){vec3 a=fract(q.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fb(vec2 p){float h=0.,a=.55;for(int i=0;i<7;i++){h+=a*noise(p);p=mat2(1.6,1.3,-1.3,1.6)*p;a*=.5;}return h;}
void main(){
vec2 u=gl_FragCoord.xy/W, q=u-vec2(.5,.888889);
float k=smoothstep(-1.,6.65,t);
float R=.467+1.38*(1.-k)-.009*t/10.;
vec2 v=(q+vec2(0.,.034+1.41*(1.-k)))/R;
float d=length(v);
vec2 a=q*(.82+.18*k)+vec2(.01*t,.04);
float f=fb(a*3.+fb(a*4.));
vec3 col=vec3(.009,.019,.06)+mix(vec3(.05,.29,.60),vec3(.51,.11,.42),smoothstep(-.6,.6,a.x-a.y))*pow(f,3.)*1.7;
for(int i=0;i<3;i++){
vec2 z=a*(45.+float(i)*51.);float h=hash(floor(z));vec2 l=fract(z)-.5;
if(h>.933)col+=vec3(.8,.9,1.)*(.7+.29*sin(t*2.+h*700.))*exp(-length(l)*(20.+float(i)*9.));}
col+=texture(sky,vec2(u.x,1.-u.y*.5625)).rgb;
vec2 sun=normalize(vec2(-.14+.10*k,1.));
float dist=length(v-sun)*(1.+1.4*(1.-k));
if(d<1.){
vec3 n=vec3(v,sqrt(1.-d*d));vec3 m=vec3(mat2(.966,.2588,-.2588,.966)*n.xy,n.z);
vec2 uv=vec2(.56-.105*(1.-k)+atan(m.x,m.z)/6.283-t*.012,.5-asin(m.y)/3.14159);
float L=dot(n,normalize(vec3(-.52,.87,-.42+.66*k)));
vec3 land=texture(earth,uv).rgb;
vec4 clouds=texture(cloud,uv+vec2(.013*t,0));float cl=clouds.r*clouds.a;
col=mix(land*vec3(.82,.99,1.24),vec3(1.),cl*.68)*(.15+1.18*smoothstep(-.13,.85,L));
col+=texture(night,uv).rgb*vec3(1.65,1.05,.52)*(1.-smoothstep(-.24,.14,L));
col+=vec3(.08,.45,1.)*pow(1.-n.z,2.7)*(.4+max(L,0.));
}else col+=vec3(.07,.34,1.)*exp(-14.*(d-1.))*(.42+max(0.,dot(v,sun)));
col+=vec3(.38,.78,1.)*exp(-abs(d-1.)*114.)*(.45+max(0.,dot(v,sun)));
col+=vec3(1.,.76,.42)*(.45+.23*(1.-k))*(exp(-dist*4.)+2.*exp(-dist*19.)+exp(-abs(v.y-sun.y)*170.-abs(v.x-sun.x)*2.));
float rot=max(0.,2.78-.54*t+.54*max(0.,t-3.7)*max(0.,t-3.7)/5.85);
if(t>6.62)rot=0.;vec2 j=(q+vec2(0.,.48*(1.-k)))/(.504+.98*(1.-k));j.y+=.055-.12*j.x*(1.-smoothstep(3.,6.,t));
float theta=asin(clamp(j.x,-1.,1.));
vec2 st=vec2(.5+(theta-rot)/2.20,.5-(j.y-.145*(cos(theta)-1.))/.52);
if(abs(j.x)<1.&&all(greaterThan(st,vec2(0)))&&all(lessThan(st,vec2(1)))){
vec4 tx=texture(letters,st);
float shine=exp(-pow(abs(st.x-(t-5.65)*.68+st.y*.13)*15.,2.));
col=mix(col,tx.rgb*(.72+.36*cos(theta))+shine*tx.rgb*.86,tx.a);
}
col*=1.-.26*dot(q,q);
frag=vec4(col+(hash(gl_FragCoord.xy)-.5)*.006,1.);
}`)
g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));g.useProgram(p)
let unit=0
function bind(name,src){g.activeTexture(g.TEXTURE0+unit);g.bindTexture(g.TEXTURE_2D,g.createTexture());g.uniform1i(g.getUniformLocation(p,name),unit++);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);upload(src)}
function upload(src){g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,src)}
for(let name in maps){let img=new Image();img.src=maps[name];await img.decode();bind(name,img)}
let l=canvas(3600,850),x=l.getContext('2d')
x.textAlign='center';x.font='bold 460px Times New Roman'
for(let [title,y,width] of [['С ДНЁМ',380,2770],['РОЖДЕНИЯ!',758,3450]]){
x.save();x.translate(1800,y);x.scale(width/x.measureText(title).width,1)
x.shadowColor='#000';x.shadowBlur=35;x.shadowOffsetY=22;x.lineJoin='round'
for(let i=20;i>=0;i-=2){x.lineWidth=15;x.strokeStyle=i>4?'#642802':'#ffde86';x.strokeText(title,0,i);x.shadowBlur=x.shadowOffsetY=0}
let grad=x.createLinearGradient(0,-320,0,10)
;['#ffedac','#fffce5','#ffd574','#c97818','#ffcf5a','#fff1a6'].forEach((a,i)=>grad.addColorStop([0,.21,.48,.51,.75,1][i],a))
x.fillStyle=grad;x.fillText(title,0,0);x.strokeStyle='#fff5c6';x.lineWidth=3;x.strokeText(title,0,0);x.restore()}
bind('letters',l)
let s=canvas(1080,1920),h=s.getContext('2d');g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);bind('sky',s)
let seed=73,rnd=()=> (seed=seed*16807%2147483647)/2147483647
let bursts=[[6.35,235,510,370,'255,155,52'],[6.62,845,460,340,'254,66,114'],[7,505,350,390,'255,196,83'],[7.24,68,1330,320,'78,178,255'],[7.46,978,1320,380,'255,140,41'],[7.75,370,1530,300,'255,69,91'],[8.03,744,1510,320,'255,193,72'],[8.22,122,606,400,'255,84,59'],[8.37,935,612,380,'101,202,255'],[8.52,517,395,463,'255,180,57'],[8.8,572,1442,390,'255,184,71']]
bursts=[bursts[0],bursts[1],bursts[6],bursts[9]];bursts[1][0]=7.03;bursts[2][0]=7.72;bursts[3][0]=8.63;for(let b of bursts)b.push(Array.from({length:185},()=>{let a=rnd()*6.283,r=b[3]*Math.sqrt(1-rnd()**2)*(.65+.45*rnd());return [r*Math.cos(a),r*Math.sin(a),rnd()]}))
window.frame=(i)=>{
let t=i/30;h.globalCompositeOperation='source-over';h.fillStyle='black';h.fillRect(0,0,1080,1920);h.globalCompositeOperation='lighter'
for(let [start,X,Y,r,color,parts] of bursts){
let dt=t-start;if(dt<0||dt>2.5)continue
let grad=h.createRadialGradient(X,Y,0,X,Y,r);grad.addColorStop(0,'rgba('+color+','+(.12+Math.exp(-dt*11))*(1-dt/2.5)+')');grad.addColorStop(1,'transparent');h.fillStyle=grad;h.fillRect(X-r,Y-r,2*r,2*r)
for(let [dx,dy,z] of parts){
let power=Math.min(1,1.8+z-dt)*(.7+.3*Math.cos(z*300+t*16));if(power<=0)continue
for(let m=0;m<22;m++){
let age=dt-m*.010;if(age<0)break
let rad=1-Math.exp(-age*2.35),xx=X+dx*rad,yy=Y+dy*rad+age*age*44
h.fillStyle='rgba('+color+','+power*(1-m/22)*.055+')';h.fillRect(xx-6,yy-6,12,12)
h.fillStyle='rgba('+(m?color:'255,247,200')+','+power*(1-m/22)+')';h.fillRect(xx-1,yy-1,2+z,2+z)
}}}
if(t>=6.3)upload(s)
g.uniform1f(g.getUniformLocation(p,'t'),t);g.uniform1f(g.getUniformLocation(p,'W'),w);g.drawArrays(g.TRIANGLES,0,3)
return c.toDataURL('image/jpeg',.97).split(',')[1]}
},{w:+process.argv[2],maps:Object.fromEntries(['earth','cloud','night'].map((key,i)=>[key,'data:image/'+(i?'png':'jpeg')+';base64,'+fs.readFileSync(['earth_atmos_2048.jpg','earth_clouds_1024.png','earth_lights_2048.png'][i],'base64')]))})
let frame=async i=>Buffer.from(await page.evaluate(i=>window.frame(i),i),'base64')
if(process.argv[3]){for(let i of [25,133,283])fs.writeFileSync(i+'.jpg',await frame(i));return}
let ff=spawn('../../../data/package/ffmpeg.exe','-loglevel error -y -f image2pipe -framerate 30 -vcodec mjpeg -i - -i mix.wav -c:v libx264 -preset veryfast -crf 14 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart birthday.mp4'.split(' '),{stdio:['pipe','inherit','inherit']})
for(let i=0;i<300;i++){if(!ff.stdin.write(await frame(i)))await once(ff.stdin,'drain');if(!(i%30))console.log(i)}
ff.stdin.end();console.log(await once(ff,'exit'))
}finally{await b.close()}
})()
