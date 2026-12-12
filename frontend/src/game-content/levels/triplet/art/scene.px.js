// A low moon, a sleeping passenger and the tide at the willow roots.
pal({
  k:"#090f26", n:"#0e1e39", b:"#162d50", d:"#1d3d60", e:"#264f71",
  s:"#356584", u:"#43839b", t:"#5aabba", h:"#89dada", i:"#bcf1e3", w:"#fff9d9",
  v:"#353d68", m:"#555980", p:"#8579a0", l:"#ccabd0", f:"#ffcbd7",
  g:"#113446", j:"#145060", a:"#237075", z:"#429a88", y:"#84c89b",
  r:"#4c293e", o:"#975044", c:"#d77d47", q:"#ffbc69", L:"#fff299", F:"#ffdd82"
})

const round = Math.round
function moonrise(c,rand) {
  const sky="nbbdeesuth"
  for(let y=0;y<139;y++)for(let x=0;x<480;x++){
    const radius=Math.hypot(x-105,y-82)
    const light=Math.min(9,y/36+Math.max(0,7.4-radius*.084))
    c.px(x,y,sky[Math.floor(light+((x+2*y)%4)*.14)])
  }
  for(let i=0;i<116;i++){
    const x=rand(480),y=rand(99)
    if((y<80||x>345||x<145)&&Math.hypot(x-105,y-82)>38)c.px(x,y,i%4?"s":"i")
  }
  for(const [x,y] of [[66,43],[180,68],[256,32],[364,55],[410,29]]){
    c.hline(x-2,y,5,"u");c.vline(x,y-2,5,"u");c.px(x,y,"w")
  }
  c.circ(105,82,26,"h");c.circ(105,82,24,"i");c.circ(104,81,23,"w")
  for(const [x,y,r] of [[91,88,5],[97,91,3],[99,99,2],[118,74,3],[122,79,2],[110,63,2]]){
    c.circ(x,y,r,"i")
  }
  // Strands of mist separating the moon and the distant pass.
  for(const [x,y,w,shade] of [[54,95,43,"t"],[113,99,71,"u"],[130,88,34,"s"],
    [300,75,87,"d"],[388,86,102,"e"],[167,106,108,"s"],[0,111,120,"u"]]){
    for(let i=0;i<8;i++)c.hline(x+rand(w/2),y-rand(5),rand(w/2)+5,shade)
    c.hline(x-8,y+2,w+7,shade)
  }
  for(let row=0;row<3;row++){
    for(let x=0;x<480;x++){
      const slope=12*Math.sin(x/43+row*3)+3*Math.cos(x/11+row*4)+Math.cos(x/3)
      const y=Math.min(136,round(105+row*11+slope-(x>340?(x-340)*.14:0))-rand(2+row))
      const edge=rand(7)*.27
      for(let v=y;v<139;v++){
        const distance=Math.hypot(x-105,(v-82)*1.6)+edge+((x+2*v)%4)*2
        const tones=["use","sed","edb"][row]
        c.px(x,v,tones[distance<56?0:distance<92?1:2])
      }
      if(row===2&&x>348&&rand(3)===0){
        const h=4+rand(12)
        c.poly([x-3,y+3,x,y-h,x+3,y+3],"b")
      }
    }
  }
  for(const [x,y,len] of [[54,115,41],[75,119,37],[115,112,33],[132,114,26],[58,129,31],[117,127,29]]){
    c.hline(x,y,len,"s");c.hline(x+7,y+2,len-13,"s")
  }
  // Terraced banks merge the houses into the tree line.
  c.poly([333,137,360,131,380,124,394,126,402,119,420,122,446,110,480,106,480,138],"n")
  for(let x=351;x<480;x+=3){
    const y=round(135-(x-351)*.19+Math.cos(x*.25)*3)
    c.ellipse(x,y,4,3+rand(6),"n")
  }
  for(const [x,y] of [[362,125],[381,119],[407,113],[429,121],[449,109]]){
    c.rect(x,y,16,9,"n");c.rect(x+2,y,7,9,"v")
    c.poly([x-3,y+1,x+5,y-6,x+12,y-6,x+19,y+1],"k")
    c.line(x-2,y,x+5,y-6,"s");c.rect(x+3,y+2,4,4,"q");c.vline(x+5,y+2,4,"o")
    c.rect(x+11,y+3,2,2,"c")
  }
  for(let x=356;x<480;x+=2+rand(6)){
    const y=132+rand(5)
    c.ellipse(x,y,7,3,"k")
    c.hline(x-3,y-3,6,"d")
  }
  for(const [x,y] of [[356,127],[401,119],[422,115],[447,122],[464,104],[473,99]]){
    for(let j=0;j<4;j++)c.poly([x,y-12+j*4,x-3-j,y-4+j*4,x+3+j,y-4+j*4],"k")
    c.vline(x,y+4,8,"k")
  }
  c.hline(310,136,170,"n")
}

function lake(c,rand){
  const reflection={k:"n",n:"n",b:"n",d:"b",e:"d",s:"e",u:"s",t:"u",h:"t",i:"t",w:"h",q:"c",c:"o",v:"b",o:"r"}
  for(let y=139;y<270;y++){
    const depth=y-139
    for(let x=0;x<480;){
      const width=1+rand(4+depth/9)
      const from=Math.max(0,round(137-depth*.75)+rand(3+depth/6))
      const key=c.key(Math.min(479,Math.max(0,x+rand(9)-4)),from)
      c.hline(x,y,width,reflection[key]||"d")
      x+=width
    }
    if(rand(4)){
      const reach=6+depth*.28
      const x=105+rand(reach*2)-round(reach)
      c.hline(x,y,2+rand(15),depth<38?"h":"i")
    }
    for(let i=0;i<4;i++)c.hline(rand(480),y,2+rand(13),i%2?"d":"b")
    if(depth<65&&rand(2))c.hline([367,386,412,434,454][rand(5)]+rand(7)-3,y,1+rand(5),"o")
  }
}

function willow(c,rand){
  const shape=(tone,...pts)=>c.poly(pts,tone)
  c.poly([0,211,0,163,22,175,48,182,57,191,77,192,52,199,52,210],"n")
  for(let x=0;x<55;x+=3){
    const y=181+rand(13)
    c.line(x,y,x-4+rand(8),y-3-rand(8),"j")
  }
  shape("k",0,195,21,157,15,121,22,87,7,61,0,57,0,5,30,34,46,34,75,8,152,0,87,15,59,39,43,47,34,67,38,83,25,127,32,164,61,189)
  shape("b",51,181,28,162,22,133,25,160,18,153,20,168,13,180,29,172)
  shape("g",25,133,30,85,22,51,45,39,78,12,38,55,33,73,37,83)
  shape("j",24,121,34,85,29,69,36,55,32,72,38,83)
  shape("n",16,99,20,86,9,57,5,78,12,92,13,135)
  c.line(30,159,24,132,"j");c.line(25,130,29,114,"a")
  c.poly([0,10,0,0,178,0,145,7,104,7,64,22,44,37,11,31],"k")
  c.poly([480,1,480,32,458,16,412,10,384,0],"k")
  c.poly([0,134,8,143,6,164,16,174,2,188,0,182],"k")
  for(const [left,right,length,base] of [[0,62,93,33],[42,95,44,15],[85,173,44,0],[160,215,22,-8],[409,480,63,3]]){
    for(let x=left;x<right;x+=2+rand(4)){
      const top=round(base+6*Math.sin(x*.15))
      const end=top+rand(length)+9
      const shade=["nkg","kgj","gja","jaz"][rand(4)]
      c.ellipse(x,top-6,13,15,"k")
      let last=x
      for(let y=top-6;y<end;y++){
        const u=round(x+2*Math.sin(y*.095+x)+Math.sin(y*.17))
        c.line(last,y-1,u,y,shade[0]);last=u
        if(rand(3)===0){
          const dir=rand(2)?1:-1
          c.line(u,y,u+dir*2,y+4,shade[1],2)
          c.line(u+dir,y+1,u+dir*2,y+4,shade[2])
        }
      }
    }
  }
  // Long silver-tipped sprigs hang in front of the shadowed leaf masses.
  for(const [x,y,end] of [[11,29,129],[43,28,119],[64,20,77],[74,10,55],[119,2,41],[132,2,58],[157,2,36],[445,1,83],[462,7,60],[475,11,91]]){
    let last=x
    for(let v=y;v<end;v++){
      const u=x+round(Math.sin(v/13+x)*3)
      c.line(last,v-1,u,v,"j");last=u
      if((v-y)%5===0){
        const dir=rand(2)?1:-1
        c.poly([u,v,u+dir*4,v+3,u+dir*4,v+10,u+dir,v+5],"a")
        c.line(u+dir*2,v+3,u+dir*4,v+8,rand(4)?"z":"y")
      }
    }
  }
}

function dinghy(c){
  c.ellipse(95,189,49,4,"n")
  for(let j=0;j<7;j++)c.hline(60+j*13%19,192+j*2,50-j*6,j%2?"b":"d")
  c.wire(30,163,55,169,6,"c")
  c.poly([48,166,65,170,110,169,146,161,134,182,119,188,74,188,58,181],"k")
  c.poly([54,169,75,170,116,169,139,165,116,178,81,178],"o")
  c.ellipse(90,173,22,5,"r")
  // A curled-up cat peeking over a folded blanket.
  c.ellipse(87,167,14,8,"r")
  c.poly([90,166,91,152,98,157,104,156,111,151,111,167],"r")
  c.ellipse(87,167,13,7,"c");c.ellipse(86,166,11,6,"q")
  c.poly([91,166,92,154,98,159,104,157,110,153,109,167],"q")
  c.ellipse(100,165,10,7,"q");c.ellipse(101,168,7,4,"w")
  c.line(94,157,94,160,"o");c.line(108,156,107,160,"o")
  c.line(97,159,98,162,"c");c.line(101,159,101,161,"c")
  c.line(83,161,86,165,"c",2);c.line(78,163,80,166,"c")
  c.hline(95,165,3,"r");c.hline(103,165,3,"r");c.px(100,167,"o")
  c.line(75,166,81,171,"w",3);c.hline(80,171,12,"w")
  c.poly([54,171,72,174,113,174,142,165,132,179,117,185,76,185,63,180],"r")
  c.poly([55,171,77,175,112,174,142,165,132,173,113,178,74,178],"c")
  c.line(115,174,143,164,"q");c.hline(73,174,40,"q");c.hline(79,181,35,"o")
  c.line(76,171,111,199,"k",3);c.line(76,170,111,198,"c")
  c.poly([101,191,105,190,120,200,115,203,107,201],"o")
  c.hline(103,202,7,"u");c.hline(121,200,13,"t")
  c.hline(92,205,22,"t");c.hline(127,205,9,"u")
  c.line(105,191,118,200,"q")
  c.vline(126,146,25,"k");c.hline(116,146,12,"k");c.vline(118,146,5,"k")
  c.rect(113,150,11,14,"r");c.rect(114,152,9,10,"c");c.rect(115,153,7,8,"q")
  c.rect(116,154,5,6,"L");c.hline(113,151,11,"k");c.hline(114,162,9,"o")
  c.hline(115,188,16,"q");c.hline(119,191,8,"c");c.hline(114,195,11,"F")
}

function lily(c,x,y,r,flower){
  const h=round(r*.34)
  c.ellipse(x,y+2,r+1,h,"k");c.ellipse(x,y,r,h,"j");c.ellipse(x,y-1,r-1,h-1,"a")
  c.hline(x-round(r/2),y-h,r,"z")
  if(r>10){
    c.line(x,y,x-round(r*.45),y-h+1,"j")
    c.line(x,y,x-round(r*.55),y+h-2,"j")
    c.hline(x-round(r*.77),y-1,round(r*.56),"z")
    c.hline(x+2,y+1,round(r*.52),"j")
    c.hline(x-round(r/2),y+h+3,r,"b")
  }
  c.poly([x,y,x+r,y-2,x+r,y+2],"n")
  if(!flower)return
  for(const [dx,dy,color] of [[-11,6,"p"],[10,7,"p"],[0,13,"l"],[-7,11,"l"],[6,10,"f"],[-10,4,"f"],[8,4,"w"],[-3,7,"w"]]){
    c.poly([x,y,x-3,y-3,x+dx,y-dy,x+3,y-3],color)
  }
  c.hline(x-2,y-4,5,"q");c.hline(x-1,y-5,3,"w")
}

scene("scene",{w:480,h:270,bg:"n"},c=>{
  const random=c.rng(235)
  const rand=n=>Math.floor(random()*n)
  moonrise(c,rand)
  lake(c,rand)
  willow(c,rand)
  dinghy(c)
  for(let i=0;i<120;i++){
    const x=i%2?rand(86):480-rand(113)
    const y=round(185+Math.min(x,480-x)*.52)+rand(55)
    c.line(x,y,x+rand(18)-9,y-10-rand(34),"kgj"[rand(3)],2)
    c.ellipse(x,y,6,3,"k")
  }
  for(const [x,y] of [[12,193],[29,206],[56,213],[456,211],[468,196],[392,223]]){
    c.line(x,y,x-3,y-34,"a")
    c.rect(x-4,y-41,3,12,"r");c.vline(x-4,y-41,9,"c")
    c.line(x-5,y,x-12,y-21,"a");c.line(x-5,y,x+6,y-18,"j",2)
  }
  for(let j=0;j<74;j++){
    const x=rand(480),y=round(188+rand(90)+Math.min(x,480-x)*.24)
    if(x<148&&y<205)continue
    lily(c,x,y,4+rand(4+Math.max(0,y-192)/5),false)
  }
  for(const [x,y,r] of [[321,218,7],[301,217,4],[165,212,6],[28,207,9],[420,196,8]])lily(c,x,y,r,false)
  for(const [x,y,r] of [[42,229,17],[131,247,21],[357,231,18],[424,201,14],[457,249,26]])lily(c,x,y,r,true)
  for(const [x,y] of [[22,245],[53,234],[66,230],[366,247],[401,192],[428,221],[121,251],[158,241]]){
    c.hline(x,y+1,5,"n");c.hline(x,y,4,"p");c.hline(x+1,y-1,2,"l")
  }
  for(const [x,y] of [[42,139],[29,180],[53,209],[148,233],[385,203],[398,174],[454,164],[420,235]])c.rect(x,y,2,2,"F")
},glow("L",{r:18,strength:.85,color:"#ff832e"}),glow("F",{r:6,strength:.52}))
