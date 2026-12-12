pal({
  k:"#112733", n:"#163947", b:"#215055", t:"#296965", g:"#38846e", j:"#62a467",
  l:"#96c85e", a:"#d2e56e", h:"#fff1a1", w:"#fffbd5", z:"#ffffc0",
  m:"#64aa8a", s:"#8dc69e", e:"#acd7a5", f:"#cbe7ac", u:"#e3efb6",
  d:"#442c37", v:"#714346", o:"#a8623e", r:"#eb6840", y:"#ffa84e",
  p:"#f4cc78", q:"#d1a669", i:"#a7805e", c:"#77635a", x:"#74d5bd"
})
ramps("knbtgjlahw","tgmsefuhw","dvociqphw")

function tuft(c,x,y,side,tone){
  c.poly([x,y,x+side*3,y-7,x+side*7,y-10,x+side*4,y-5,x+side*10,y-7,x+side*4,y],tone)
}

function fern(c,x,y,sign,size){
  const pt=t=>[x+Math.round(sign*size*t),y-Math.round(size*(1.64*t-t*t))]
  for(let j=0;j<10;j++){
    const [u,v]=pt(j/10), [a,b]=pt((j+1)/10)
    c.line(u,v,a,b,"l")
    const len=Math.round(size*(12-j)/43)
    c.line(u,v,u+sign*len,v+3,"g",3)
    c.line(u,v-1,u+sign*Math.round(len*.38),v-len,"j",3)
    c.line(u,v-2,u+sign*Math.round(len*.38),v-len,"l")
  }
}

function mushroom(c,x,y,r){
  c.line(x,y,x-2,y-r,"q",Math.round(r*.6)); c.line(x-2,y-2,x-4,y-r,"w",3)
  c.ellipse(x-2,y-r,r,4,"d")
  for(let i=-r+2;i<r-2;i+=4)c.line(x-2+i,y-r,x-2+Math.round(i*.5),y-r+3,"p")
  c.ellipse(x-2,y-r-3,r,Math.round(r*.6),"o")
  c.ellipse(x-1,y-r-5,r-1,Math.round(r*.55),"r")
  c.ellipse(x+2,y-r-6,Math.round(r*.41),3,"y")
  c.circ(x-5,y-r-5,2,"h"); c.circ(x+2,y-r-7,1,"w"); c.hline(x+3,y-r-3,3,"w")
}

scene("scene",{w:480,h:270,bg:"u"},c=>{
  let state=177
  const rnd=n=>(state=state*16807%2147483647)%n
  function crown(x,y,r,shade,top){
    c.ellipse(x,y,r,Math.ceil(r*.56),shade)
    for(let j=0;j<22;j++){
      const dx=rnd(2*r)-r, dy=rnd(r)-Math.floor(r/2), u=x+dx,v=y+dy
      c.ellipse(u,v,rnd(8)+5,rnd(5)+4,shade)
      if(dy<0){
        c.ellipse(u,v-4,7,4,top)
        for(let a=0;a<5;a++) c.line(u+rnd(12)-6,v-5-rnd(6),u,v-4,top,2)
      }
    }
  }
  // Light through multiple depths of wet beech wood.
  c.grad(0,0,480,178,"eefuuuffe","v",.48)
  for(let pass=0;pass<3;pass++){
    for(let x=-20;x<510;x+=18+rnd(37)){
      const y=151+11*pass+rnd(11), w=2+rnd(5)+pass*2
      const color="fes"[pass], lean=rnd(38)-18
      if(pass===2&&x>145&&x<345)continue
      c.poly([x-w,y,x-3,y-39,x+lean,-5,x+lean+w,-5,x+w,y-21,x+w*2,y],color)
      for(const side of [-1,1]){
        const yy=64+rnd(50)
        c.line(x+Math.round(lean/2),yy,x+side*27,yy-42,color,3)
      }
      crown(x,126+rnd(28)+pass*8,23,color,color)
    }
    c.rect(0,153+pass*11,480,40,"fes"[pass])
  }
  for(let i=0;i<28;i++) crown(rnd(480),rnd(68)-28,30,"s","e")
  for(const [x,y,w] of [[37,194,23],[105,178,15],[131,183,8],[408,190,32],[359,172,9],[459,201,17]]){
    const sign=x<200?1:-1
    c.poly([x-w*2,y,x-w,y-27,x-w*2,0,x+w,0,x+4,y-87,x+w,y-17,x+2*w,y],"t")
    c.line(x,124,x+sign*39,40,"t",8)
    c.line(x,111,x+sign*44,69,"t",4)
    c.line(x+sign*4,129,x+sign*10,y-20,"m",4)
    crown(x,44,w+20,"g","j")
    crown(x,y-4,w+14,"g","s")
  }
  for(const x of [369,395,412,451]){
    for(let j=0;j<8;j++){
      const u=x+rnd(19)-9,y=60+rnd(82)
      c.line(u,y,u+3,y+17,"g",2)
    }
  }
  // The trail narrows to two bends in the mist.
  c.rect(0,182,480,90,"j")
  for(let y=157;y<270;y++){
    const depth=(y-157)/113
    const x=241+Math.round(34*Math.sin(depth*7-.65)-40*depth)
    const radius=4+Math.round(124*depth*depth)
    c.hline(x-radius,y,radius*2,y<182?"f":y<203?"p":"q")
    if(y>180) for(let j=0;j<4;j++){
      const u=x-radius+rnd(radius*2)
      c.hline(u,y,rnd(11)+2,j%2?"p":"q")
    }
    for(const side of [-1,1]){
      const edge=x+radius*side
      c.hline(edge-3,y,5+rnd(6),y<184?"e":"l")
      if(y>185)tuft(c,edge+side*rnd(25),y,side,y%3?"l":"a")
    }
  }
  for(let i=0;i<65;i++){
    const x=50+rnd(380),y=205+rnd(68)
    if(c.is(x,y,"pq")) c.ellipse(x,y,4+rnd(16),1+rnd(3),i%3?"p":"h")
  }
  for(let i=0;i<120;i++){
    const x=rnd(480),y=182+rnd(74)
    if(c.is(x,y,"jg")){
      c.ellipse(x,y,9+rnd(9),2,i%3?"g":"l")
      tuft(c,x,y,i%2?1:-1,i%3?"l":"a")
    }
  }
  for(const [x,width] of [[192,14],[227,53],[290,9],[368,22],[385,6]]){
    c.light([x,0,x+width,0,x+width-118,250,x-137,250])
  }
  for(let j=0;j<29;j++){
    const x=rnd(480), y=Math.round(44-64*Math.sin(x*Math.PI/480))+rnd(22)
    crown(x,y,24+rnd(21),"t","g")
  }
  for(let i=0;i<57;i++){
    const x=rnd(480), y=35+rnd(36)-Math.round(47*Math.sin(Math.PI*x/480))
    crown(x,y,10+rnd(9),"g",i%2?"l":"j")
  }
  for(let i=0;i<17;i++){
    const x=i%2?350+rnd(98):30+rnd(108)
    crown(x,150+rnd(53),14+rnd(18),"g",i%3?"j":"l")
  }
  // Root buttresses and crooked bark around the opening.
  for(const side of [-1,1]){
    const X=u=>side===1?u:479-u
    const shape=(tone,...pts)=>c.poly(pts.map((p,i)=>i%2?p:X(p)),tone)
    shape("k",0,0,58,0,42,107,46,165,75,197,137,220,76,217,19,250,0,258)
    shape("b",15,33,48,9,33,82,41,151,28,124,30,174,72,199,105,217,41,196,19,156)
    shape("n",0,112,63,54,133,41,179,11,137,51,73,62,0,146)
    c.line(X(39),100,X(68),63,"b",7)
    c.line(X(60),60,X(145),41,"g",4)
    for(let k=0;k<34;k++){
      const x=9+rnd(31),y=25+rnd(140)
      c.line(X(x),y,X(x+2),y+rnd(27),k%3?"n":"t",2)
    }
    for(let i=0;i<11;i++){
      crown(X(rnd(124)),rnd(36)-10,18+rnd(17),i%2?"n":"b",i%2?"b":"t")
    }
    for(let i=0;i<11;i++){
      const x=X(45+rnd(93)),h=30+rnd(63)
      c.vline(x,21,h-21,"t")
      for(let y=32;y<h;y+=7){
        const u=x+rnd(5)-2
        c.line(u,y,u-4,y-4,"g",3); c.line(u,y+3,u+4,y,"j",3)
      }
    }
    shape("n",0,207,68,221,113,251,157,270,0,270)
    for(let i=0;i<62;i++){
      const x=18+rnd(144),y=197+rnd(65)+Math.floor(x*.22)
      c.ellipse(X(x),y,14,11,"n")
      tuft(c,X(x),y-6,side,i%3?"b":"g")
    }
    for(let j=0;j<9;j++)fern(c,X(8+rnd(123)),218+rnd(55),side,17+rnd(19))
  }
  for(let i=0;i<130;i++){
    const x=rnd(480),y=202+rnd(73)
    if(!c.is(x,y,"nbk"))continue
    tuft(c,x,y,i%2?1:-1,"btg"[i%3])
    if(i%4===0){
      c.vline(x,y-13,14,"g")
      c.ellipse(x,y-14,4,2,"w"); c.ellipse(x,y-14,2,4,"w"); c.circ(x,y-14,1,"y")
    }
  }
  // Edge light on small leaf groups, kept outside the path's vanishing point.
  for(let j=0;j<245;j++){
    const x=rnd(480),y=rnd(100)
    if(!c.is(x,y,"ntgb")) continue
    const tone=c.is(x,y,"nt")?"g":"j"
    const side=x<220?1:-1
    for(let k=0;k<4;k++){
      const u=x+k*side*3,v=y+k*2+(j*k%3)
      if(c.is(u,v,"ntgb"))c.line(u,v,u+side*(2+j%3),v-(j%4),tone,2)
    }
  }
  for(let j=0;j<94;j++){
    const x=rnd(480),y=156+rnd(43)
    if(!c.is(x,y,"g"))continue
    c.line(x,y,x+3,y-3,"j",2); c.line(x,y,x-3,y-1,"j",2)
  }
  // Hanging nest box, split roof shingles, and a robin at the sill.
  c.vline(92,43,51,"d"); c.vline(93,46,50,"p")
  c.poly([64,112,92,88,118,112,118,157,64,157],"d")
  c.poly([67,112,92,93,114,112,114,154,67,154],"o")
  c.poly([77,107,92,93,114,112,114,154,77,154],"y")
  for(let x=74;x<114;x+=9)c.vline(x,111,43,"o")
  for(let j=0;j<16;j++) c.vline(70+rnd(42),108+rnd(33),5+rnd(8),j%2?"p":"o")
  c.line(59,115,92,87,"d",9); c.line(92,87,124,115,"d",9)
  c.line(59,111,92,83,"r",7); c.line(92,83,125,111,"r",7)
  c.line(92,80,125,108,"h",2)
  c.circ(92,120,11,"p"); c.circ(92,119,10,"d"); c.circ(92,118,9,"k")
  c.rect(60,153,64,7,"d"); c.rect(60,153,64,3,"p")
  c.poly([98,139,79,142,65,135,79,150,99,152],"k")
  c.ellipse(94,143,12,9,"n"); c.ellipse(98,144,9,8,"w")
  c.circ(101,136,8,"n"); c.ellipse(102,141,6,7,"r"); c.circ(104,134,2,"k"); c.px(105,133,"w")
  c.poly([108,134,115,137,108,138],"y")
  c.line(81,145,92,140,"m",3)
  for(const [x,y] of [[63,114],[121,116],[63,156],[120,156]])c.circ(x,y,1,"d")
  for(let j=0;j<19;j++){
    const x=335+rnd(110), y=90+rnd(120)
    c.px(x,y,"z")
  }
  for(const [x,y] of [[349,133],[354,108],[138,161]]){
    c.line(x,y,x-4,y-4,"o",3); c.line(x,y,x+3,y-5,"y",3)
    c.line(x,y,x-4,y-2,"h"); c.vline(x,y-2,4,"d")
  }
  mushroom(c,61,217,13); mushroom(c,82,221,8); mushroom(c,402,248,10)
},glow("h",{r:9,strength:.29}))
