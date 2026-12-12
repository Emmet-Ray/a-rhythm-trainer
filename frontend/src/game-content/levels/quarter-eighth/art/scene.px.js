pal({
  k:"#1c2338", n:"#283955", b:"#375875", t:"#457e91", m:"#6da7af", s:"#8cc2be",
  e:"#a5d7cd", u:"#b9e0cc", f:"#d6e9cd", h:"#ffe3a4", w:"#fff7d2", z:"#ffffff",
  g:"#186060", j:"#278676", l:"#65ac71", a:"#bad357", y:"#ffbe46",
  d:"#62394b", v:"#935057", r:"#d55b4a", c:"#fa8054", o:"#ec9a55", p:"#f3bd7b",
  q:"#d99d77", i:"#bc8071", x:"#27d1ba", C:"#7cf2cd", B:"#77cddf", S:"#50adc5"
})

function wheel(c,x,y){
  for(let step=0;step<20;step++){
    const angle=step*Math.PI/10
    const at=(a,r)=>[x+Math.round(r*Math.cos(a)),y+Math.round(r*Math.sin(a))]
    c.line(...at(angle+.58,4),...at(angle,25),step%2?"t":"w")
  }
  for(const [r,tone] of [[29,"k"],[28,"n"],[27,"k"],[26,"h"],[25,"b"]])c.ring(x,y,r,tone)
  for(let j=-19;j<21;j++){
    const height=Math.round(Math.sqrt(31*31-j*j))
    c.vline(x+j,y-height,3,"d"); c.px(x+j,y-height,"r")
  }
  c.circ(x,y,5,"k"); c.circ(x,y,3,"q")
}

function bicycle(c){
  c.ellipse(89,212,81,4,"i")
  c.ellipse(53,211,18,2,"v"); c.ellipse(135,211,19,2,"v")
  wheel(c,53,181); wheel(c,135,181)
  // Rack, chain, stays and far crank.
  c.line(35,149,53,181,"n",2); c.line(53,181,68,149,"n",2)
  c.rect(24,146,53,4,"k"); c.hline(24,146,53,"h")
  c.rect(25,147,6,5,"r"); c.rect(26,148,3,2,"c")
  c.line(53,177,87,173,"k",2); c.line(53,185,87,190,"k",2)
  c.line(87,181,100,170,"n",3); c.rect(96,169,10,3,"d")
  for(const [width,tone,dy] of [[6,"k",1],[4,"j",0],[2,"x",-1],[1,"C",-2]]){
    for(const [x1,y1,x2,y2] of [[53,181,75,145],[53,181,87,181],[87,181,71,134],
      [87,181,116,154],[116,154,120,142],[76,146,113,148],[115,132,130,176],[130,176,135,181]]){
      c.line(x1,y1+dy,x2,y2+dy,tone,width)
    }
  }
  c.line(71,134,68,123,"k",5); c.line(70,134,67,124,"w",2)
  c.poly([54,121,74,121,87,125,84,129,63,130,56,127],"k")
  c.line(56,121,74,121,"d",4); c.line(56,120,72,120,"o")
  c.hline(78,125,7,"v")
  c.line(115,133,111,114,"n",5); c.line(114,133,110,114,"w",2)
  c.line(111,114,102,108,"n",4); c.line(110,112,102,107,"w")
  c.line(102,108,94,110,"d",5)
  c.circ(108,107,4,"k"); c.circ(108,106,3,"y"); c.px(107,105,"z")
  c.line(103,111,106,133,"n"); c.line(106,133,118,141,"n")
  for(const x of [53,135]) {c.circ(x,181,3,"n"); c.circ(x,181,1,"w")}
  c.circ(87,181,10,"k"); c.circ(87,181,8,"t"); c.ring(87,181,6,"h")
  c.line(87,181,76,193,"k",4); c.line(87,181,76,193,"w",2)
  c.rect(69,193,13,4,"k"); c.hline(71,194,8,"o")
  c.line(96,182,105,208,"k",2); c.hline(102,209,7,"n")
  // Front wicker basket and flowers.
  c.line(122,133,141,140,"k",3); c.line(142,140,135,181,"n")
  for(let i=0;i<17;i++){
    const x=119+i*17%36,y=99+i*19%20
    c.line(134,129,x,y,"g",2)
    c.ellipse(x-3,y+4,4,2,i%2?"l":"j")
    if(i%3===0)continue
    const petal=i%3===1?"w":"r"
    c.ellipse(x,y,5,2,petal); c.ellipse(x,y,2,5,petal); c.circ(x,y,1,"y")
  }
  c.poly([117,117,155,117,150,141,124,141],"d")
  c.poly([119,118,153,118,149,139,125,139],"o")
  for(let i=0;i<7;i++) c.line(120+5*i,120,126+3*i,138,"v",2)
  for(let j=0;j<6;j++){
    const x=119+j, y=119+3*j
    c.hline(x,y,34-2*j,"p")
    for(let i=0;i<3;i++)c.hline(x+i*8,y,4,"h")
  }
  c.rect(116,115,40,4,"d"); c.hline(117,116,38,"h")
}

function house(c,x,y,width,tone,roof){
  c.rect(x,y,width,116-y,tone)
  c.rect(x,y,5,116-y,"m")
  c.rect(x+5,y-11,4,10,roof)
  c.poly([x-3,y,x+3,y-9,x+width-6,y-9,x+width+2,y],roof)
  c.hline(x-2,y,width+4,"v")
  for(let j=y+4;j<112;j+=10)for(let i=x+7;i<x+width-3;i+=7){
    c.rect(i,j,4,6,"b"); c.vline(i+2,j+1,4,"s"); c.hline(i-1,j+6,6,"w")
  }
}

scene("scene",{w:480,h:270,bg:"B"},c=>{
  let seed=437
  const rnd=n=>(seed=seed*16807%2147483647)%n
  c.grad(0,0,480,113,"SBBeeufw","v",.44)
  for(const [x,y] of [[43,51],[147,42],[302,32],[405,63]]){
    for(let k=0;k<18;k++){
      const u=rnd(100)-50
      c.ellipse(x+u,y,19,4,"f")
      c.ellipse(x+u,y-4,12,4+Math.round((50-Math.abs(u))*.32),"w")
    }
    c.ellipse(x,y-1,56,4,"w"); c.hline(x-42,y+7,105,"w")
  }
  for(let x=0;x<480;x++){
    const top=Math.round(89+8*Math.sin(x/51)+3*Math.cos(x/14))
    c.vline(x,top,120-top,"e")
    c.vline(x,top+12,120-top,"s")
  }
  for(let x=0;x<480;x+=10){
    const y=97+rnd(14)
    c.rect(x,y,11,120-y,"s"); c.hline(x-1,y,13,"m")
  }
  for(let x=0;x<480;x+=23){
    if(x>130&&x<345)continue
    house(c,x,79+rnd(20),23,"hpw"[rnd(3)],"rit"[rnd(3)])
  }
  c.rect(391,48,24,64,"h"); c.rect(391,48,6,65,"o")
  c.poly([387,51,403,20,419,51],"b")
  c.poly([403,20,411,51,419,51],"t")
  c.vline(403,13,11,"d"); c.circ(403,15,2,"y")
  for(let x=395;x<414;x+=7){c.circ(x,58,2,"v"); c.rect(x-2,58,5,10,"v")}
  c.rect(389,69,28,3,"r"); c.circ(403,80,7,"d"); c.circ(403,80,6,"w")
  c.line(403,80,403,75,"v"); c.line(403,80,407,81,"v")
  for(let x=0;x<480;x+=7){
    const tone=x<143||x>342
    c.circ(x,112,6+rnd(7),tone?"l":"s"); c.circ(x,115,6+rnd(6),tone?"j":"s")
  }
  c.grad(0,117,480,92,"sseeBBSS","v",.25)
  for(let i=0;i<265;i++){
    const x=rnd(480), y=118+rnd(81)
    c.hline(x,y,4+rnd(19),x>344||x<133?["w","s","B","e"][i%4]:y<158?"e":"B")
  }
  for(let j=0;j<62;j++){
    const x=350+rnd(132), y=118+rnd(23)
    c.hline(x,y,2+rnd(9),x>391&&x<415?"h":j%3?"s":"m")
  }
  // A small lateen sail on the far bank.
  c.line(363,91,363,142,"n")
  c.poly([361,96,361,135,346,135],"w")
  c.poly([365,101,381,135,365,135],"h")
  c.poly([365,108,376,132,365,132],"w")
  c.poly([343,138,386,138,377,144,349,144],"b")
  c.hline(345,139,37,"r"); c.hline(332,145,52,"z")
  c.hline(344,147,24,"w")
  for(const [x,y] of [[185,54],[208,45],[230,57],[303,67]]){
    c.line(x-5,y-2,x,y,"b"); c.line(x,y,x+5,y-3,"b"); c.px(x,y+1,"b")
  }
  // Embankment, sunlit coping stones and a shallow perspective railing.
  c.rect(0,197,480,80,"p")
  for(let j=0;j<5;j++){
    const y=200+j*17
    c.hline(0,y,480,"q"); c.hline(0,y+1,480,"h")
    for(let x=(j%2)*43;x<480;x+=84) c.line(x,y,x-12,y+17,"q")
  }
  for(let x=-5;x<480;x+=83){
    c.line(x,196,x+52,230,"i",4)
    c.rect(x,152,8,46,"t"); c.rect(x+2,152,4,46,"m")
    c.rect(x-3,193,14,6,"b"); c.rect(x-2,149,12,8,"t"); c.hline(x-2,149,11,"w")
  }
  for(const y of [152,181]){
    c.rect(0,y,480,5,"m"); c.hline(0,y,480,"e"); c.hline(0,y+4,480,"t")
  }
  c.rect(0,228,480,5,"i")
  // Near plane tree and sunlit sprays of leaves.
  c.poly([0,0,137,0,82,25,40,36,16,74,12,160,23,200,0,210],"n")
  c.poly([4,0,126,0,75,18,28,29,7,90],"g")
  c.line(10,121,9,74,"t",3); c.line(9,74,39,24,"t",3)
  c.line(3,165,9,143,"b",3)
  for(let j=0;j<16;j++){
    const x=rnd(169),y=46-Math.floor(x/3)+rnd(24)
    c.line(20,23,x,y,"g",3)
    c.ellipse(x,y,20,12,"g")
    for(let i=0;i<42;i++){
      const u=x+rnd(43)-21,v=y+rnd(27)-13
      const tone=v>y+6?i%2?"a":"l":i%2?"g":"j"
      c.ellipse(u,v,4,2,tone)
      c.line(u+2,v,u+6,v+3,tone,2)
    }
  }
  for(let i=0;i<52;i++){
    const x=rnd(480),y=204+rnd(26)
    if(x<121||x>411)c.ellipse(x,y,3+rnd(13),1,"q")
  }
  bicycle(c)
  for(let i=0;i<105;i++){
    const x=rnd(480), y=232+rnd(56)+Math.round(19*Math.sin(x/97))
    c.ellipse(x,y,18,10,i%2?"j":"g")
    for(let j=0;j<9;j++) c.line(x+j,y,x+rnd(22)-10,y-rnd(22),"jla"[rnd(3)],2)
  }
  for(let i=0;i<69;i++){
    const x=rnd(480),y=225+rnd(45)
    if(!c.is(x,y,"jlga"))continue
    c.ellipse(x,y,4,2,"w"); c.ellipse(x,y,2,4,"w"); c.circ(x,y,1,"y")
  }
},glow("z",{r:6,strength:.5}))
