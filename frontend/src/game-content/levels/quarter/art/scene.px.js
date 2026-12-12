pal({
  k:"#352538", n:"#59344a", d:"#834655", r:"#b85850", c:"#e87550", a:"#f6a059",
  o:"#ffbc73", h:"#ffdb95", w:"#fff2c4", z:"#fffddd",
  u:"#85515d", v:"#a56365", p:"#bc7266", b:"#d98a6d", j:"#eea575", f:"#ffc985",
  t:"#244251", g:"#326265", m:"#408888", s:"#6db0a4", e:"#adcfaf",
  l:"#e5c197", i:"#bc9085", q:"#956775", y:"#efbd56"
})
ramps("kndrcaohwz","knuvpbjfhwz","ktgmsewz","nqilhwz")

function clock(c,x,y){
  c.ellipse(x+15,y+32,42,4,"d")
  c.ellipse(x,y-22,19,15,"n",true)
  c.ellipse(x,y-22,18,14,"h",true)
  c.rect(x-2,y-38,5,13,"d"); c.rect(x-5,y-40,11,5,"n"); c.hline(x-4,y-40,9,"z")
  for(const side of [-1,1]){
    const u=x+side*23
    c.line(x+side*12,y+19,x+side*19,y+31,"k",5)
    c.line(x+side*12,y+19,x+side*18,y+30,"a",2)
    c.line(x,y-5,u,y-34,"k",4)
    c.circ(u,y-30,12,"n"); c.circ(u-1,y-31,11,"a"); c.circ(u-3,y-34,8,"h")
    c.line(u-7,y-37,u-3,y-40,"z",3)
    c.line(u-side*11,y-34,u+side*11,y-19,"n",6)
    c.line(u-side*11,y-36,u+side*11,y-21,"o",3)
  }
  for(const [dx,radius,tone] of [[4,29,"k"],[4,28,"t"],[1,28,"g"],[-1,28,"s"],[-1,26,"m"],[-1,24,"t"],[-1,22,"l"],[-1,21,"w"]]){
    c.circ(x+dx,y,radius,tone)
  }
  c.line(x-22,y-17,x-17,y-22,"z",2); c.line(x+17,y+20,x+21,y+16,"e")
  for(let k=0;k<12;k++){
    const a=k*Math.PI/6
    const end=r=>[x-1+Math.round(r*Math.sin(a)),y-Math.round(r*Math.cos(a))]
    c.line(...end(17),...end(19),"d",k%3?1:3)
  }
  c.line(x-1,y,x-1,y-15,"t",2); c.line(x-1,y,x-8,y+10,"t",3)
  c.line(x-7,y+3,x+14,y-7,"c")
  c.circ(x-1,y,3,"r"); c.circ(x-2,y-1,1,"y")
}

function novel(c,x,y,width,height,cover){
  c.poly([x,y,x+15,y-6,x+width+15,y-6,x+width,y],"n")
  c.rect(x,y,width,height,cover); c.rect(x+4,y+2,width-5,height-4,"l")
  c.hline(x+6,y+2,width-7,"w"); c.hline(x+10,y+height-5,width-20,"i")
  c.vline(x+1,y+2,height-4,"h")
  c.poly([x+width,y,x+width+15,y-6,x+width+15,y+height-6,x+width,y+height],"d")
  c.line(x+width,y,x+width+14,y-6,"a")
}

function sprig(c,x,y,len){
  for(let j=0;j<len;j++){
    const u=x+Math.round(5*Math.sin(j*.85)),v=y+j*7,side=j%2?1:-1
    c.line(u,v,x+Math.round(5*Math.sin((j+1)*.85)),v+7,"g",2)
    c.poly([u,v,u+side*7,v-3,u+side*11,v+1,u+side*10,v+10,u+side*2,v+6],j%3?"g":"m")
    c.line(u+side*2,v+1,u+side*8,v+6,"e")
  }
}

function bed(c){
  c.rect(335,151,148,82,"n")
  for(let x=343;x<480;x+=19){
    c.rect(x,154,16,61,"d"); c.vline(x,154,60,"p")
  }
  c.rect(333,146,147,8,"r"); c.hline(333,146,147,"o")
  for(const x of [340,468]){
    c.rect(x-6,135,13,68,"d"); c.rect(x-5,136,3,60,"b")
    c.circ(x,132,11,"n"); c.circ(x,130,10,"r"); c.circ(x-3,126,5,"a")
    c.rect(x-9,140,19,4,"d"); c.hline(x-8,140,16,"o")
  }
  // Pinched corners and piped seams of the pillows.
  for(const [x,y] of [[357,168],[398,177]]){
    for(const [dy,tone] of [[5,"q"],[3,"i"],[0,"l"],[-2,"w"]]){
      const v=y+dy
      c.poly([x,v+2,x+12,v+4,x+26,v-1,x+55,v-8,x+83,v-10,x+91,v-18,x+87,v-6,
        x+95,v+17,x+99,v+28,x+77,v+25,x+17,v+38,x+1,v+34,x+6,v+27],tone)
    }
    c.line(x+9,y+5,x+21,y+11,"l",3); c.line(x+86,y-10,x+74,y-2,"l",2)
  }
  // Quilt stripes follow the folds instead of repeating in screen space.
  for(let x=104;x<480;x++){
    const edge=Math.round(202+6*Math.sin(x/22)+3*Math.cos(x/11)-.033*(x-250))
    const fold=Math.round(8*Math.sin(x/29)+4*Math.sin(x/11)+3*Math.cos(x/6))
    c.vline(x,edge,80,"m")
    c.vline(x,edge,17+Math.round(fold/2),"s")
    c.vline(x,edge,4,"e")
    c.vline(x,edge+19+Math.round(fold/2),4,"g")
    for(let y=231+fold;y<300;y+=22){
      c.vline(x,y,4,"e"); c.vline(x,y+6,1,"s")
    }
    if(fold>4)c.vline(x,edge+27+fold,2*(fold-4),"g")
  }
  c.poly([119,193,167,191,208,199,258,196,286,193,312,200,263,212,214,211,162,205,120,214],"w")
  c.poly([114,212,168,203,221,210,272,207,311,199,289,212,241,217,168,208,147,217,114,220],"l")
}

scene("scene",{w:480,h:270,bg:"p"},c=>{
  c.grad(0,0,480,226,"vppbbp","v",.45)
  // Morning light projected through the open casement.
  for(const [y,h,t] of [[-42,64,"b"],[32,51,"b"],[91,9,"j"]]){
    c.poly([126,y,391,y+132,391,y+132+h,126,y+h],t)
  }
  for(const [x,y] of [[195,48],[252,38],[305,43]]){
    c.line(x-6,y-12,x,y-23,"u"); c.line(x,y-23,x+9,y-11,"u")
    c.rect(x-14,y-12,30,28,"v"); c.rect(x-15,y-14,30,28,"h")
    c.rect(x-12,y-11,24,18,"e"); c.circ(x-5,y-6,3,"w")
    if(x===252){ c.rect(x-12,y-11,24,18,"c"); c.circ(x+5,y-4,5,"h") }
    c.poly([x-12,y+6,x-5,y-1,x+1,y+2,x+6,y-4,x+12,y,x+12,y+7],"m")
  }
  c.rect(293,33,24,18,"s")
  c.hline(293,44,24,"e"); c.hline(294,48,16,"m")
  c.poly([305,34,305,45,299,45],"w"); c.poly([307,37,307,45,313,45],"w")
  c.line(299,46,311,46,"r",2)
  c.rect(359,65,121,9,"n"); c.rect(357,62,123,5,"r"); c.hline(357,62,123,"h")
  for(let i=0;i<7;i++){
    const x=408+10*i, top=18+i*19%13
    c.rect(x,top,9,62-top,"ngbrldm"[i]); c.vline(x+1,top,62-top,"i")
    c.rect(x+2,top+5,5,2,"o"); c.hline(x+1,54,7,"l")
  }
  c.poly([367,39,403,39,398,62,372,62],"d")
  for(let i=0;i<18;i++) c.ellipse(365+i*19%37,20+i*17%24,8,6,i%2?"g":"m")
  for(let j=0;j<14;j++){
    const x=362+j*23%35,y=17+j*7%22
    c.line(x,y,x+6,y+4,"m",4); c.line(x,y,x+3,y+3,"e")
  }
  sprig(c,373,35,10); sprig(c,396,39,6)
  c.grad(0,0,133,145,"eshwzz","v",.33)
  c.circ(91,64,25,"z")
  for(let i=0;i<32;i++){
    const x=i*37%106,y=108+i*29%18
    c.ellipse(x,y,18,14,"h"); c.ellipse(x,y+4,18,14,i%3?"e":"s")
  }
  for(const x of [49,121]){
    c.rect(x,0,15,147,"r"); c.rect(x,0,7,147,"h"); c.vline(x+7,0,142,"z")
  }
  c.rect(0,68,128,9,"a"); c.rect(0,68,128,5,"w")
  c.rect(0,141,147,13,"r"); c.rect(0,141,147,4,"w")
  // Gathered linen curtain.
  for(let i=0;i<6;i++){
    c.poly([0,0,60-i*8,0,16-i*2,90,45-i*7,164,0,164],"lwiwlq"[i])
  }
  for(let j=0;j<5;j++) {
    c.line(20+j*8,0,9+j*2,76,"l")
    c.line(8+j*3,102,12+j*7,162,"l")
  }
  c.line(0,87,22,84,"r",8); c.line(1,84,20,81,"h",2)
  c.line(20,87,31,112,"a",2); c.ellipse(31,113,4,8,"y")
  bed(c)
  // A sleeping ginger cat nestles into the pillows.
  c.ellipse(400,197,45,8,"q")
  c.ellipse(413,183,32,17,"d"); c.ellipse(412,181,31,17,"a")
  c.ellipse(409,177,23,12,"o")
  for(let i=0;i<3;i++){
    const x=402+i*9
    c.poly([x,165,x+5,165,x+2,177,x-1,170],"r")
  }
  c.line(437,183,439,193,"d",10)
  c.line(439,194,428,201,"d",9); c.line(427,201,397,199,"d",9)
  c.line(437,182,438,193,"c",8); c.line(438,193,428,199,"a",8)
  c.line(428,199,393,198,"o",8)
  for(let x=402;x<429;x+=9)c.line(x,196,x-2,201,"r",3)
  c.ellipse(389,198,9,4,"w")
  c.poly([364,184,364,167,379,175,394,168,395,188],"r")
  c.poly([367,180,366,171,377,178],"l"); c.poly([385,177,392,172,392,182],"l")
  c.ellipse(379,186,17,12,"c"); c.ellipse(378,184,16,10,"o")
  c.ellipse(378,191,9,5,"w"); c.hline(376,188,4,"d")
  for(const x of [369,382]){
    c.hline(x,185,6,"n"); c.px(x-1,184,"n"); c.px(x+6,184,"n")
    c.line(x+1,176,x+3,180,"r",2)
    c.ellipse(x+1,196,7,3,"w")
  }
  for(const [x,y,width] of [[136,8,48],[136,74,27],[136,114,7]]){
    c.light([x,y,460,y+162,460,y+162+width,x,y+width])
  }
  c.poly([0,181,141,181,178,212,178,270,0,270],"n")
  c.poly([0,181,141,181,178,212,0,212],"a")
  c.rect(0,212,178,6,"r"); c.hline(0,212,178,"h")
  c.rect(0,224,168,42,"d"); c.box(4,226,161,38,"v")
  c.ellipse(84,246,11,8,"n"); c.ellipse(84,243,8,6,"a"); c.hline(80,240,8,"w")
  for(let k=0;k<13;k++){
    const x=k*43%139, y=225+k*53%41
    if(x<58||x>98)c.hline(x,y,7+k%11,"u")
    c.hline(x+3,185+k*7%24,8+k%12,"o")
  }
  for(const [x,y] of [[143,45],[170,59],[156,32],[144,111],[165,121],[125,161],[308,194],[317,199],[368,136]]){
    c.px(x,y,"z"); c.px(x+1,y,"h")
  }
  // Striped enamel mug at the edge of the bedside table.
  c.ellipse(19,205,18,3,"r")
  c.ellipse(29,191,10,8,"t",true); c.ellipse(29,191,9,7,"g",true)
  c.ellipse(29,191,8,6,"s",true)
  c.rect(1,179,28,23,"t"); c.ellipse(15,202,13,3,"t")
  c.rect(3,179,24,22,"m")
  c.ellipse(15,200,12,3,"m"); c.rect(4,182,7,18,"s")
  for(const y of [185,188]) c.hline(3,y,24,"w")
  c.vline(6,182,13,"e"); c.ellipse(15,179,14,4,"w")
  c.ellipse(15,179,12,3,"d"); c.hline(6,178,11,"o")
  novel(c,30,191,105,14,"t"); novel(c,42,178,94,12,"r")
  c.poly([112,197,121,197,121,222,116,216,110,221],"r")
  c.line(111,197,110,220,"c")
  clock(c,83,145)
},glow("z",{r:18,strength:.38}))
