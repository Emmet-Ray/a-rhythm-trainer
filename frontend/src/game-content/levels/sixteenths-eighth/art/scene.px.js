// 林间拾果。光从树冠间穿进来，木阶沿坡通向右侧的树屋。
pal({
  k:"#1b2637", n:"#253f46", t:"#28544c", g:"#347158", r:"#518d52", v:"#7daa4e",
  j:"#aec754", y:"#d8df65", l:"#f8ed8a", w:"#fff8cb",
  a:"#759e74", b:"#8fb67a", c:"#aaca83", d:"#c2d98a", e:"#dce398", f:"#f1eda8",
  K:"#342134", N:"#522b35", B:"#713938", M:"#92503a", T:"#ac633d", A:"#db8848",
  O:"#ffb856", H:"#ffdc84", I:"#ffeabd", P:"#f2b682",
  R:"#a1332e", F:"#d54b26", S:"#f97729", U:"#ff9d3b",
  h:"#81383d", p:"#da5140", s:"#ff8b62", u:"#69b3a3", z:"#3b7a7a",
})
scene("scene",{w:480,h:270,bg:"d"},c=>{
  let seed=77
  const rnd=n=>Math.floor(n*((seed=seed*16807%2147483647)/2147483647))
  const round=Math.round
  const poly=(...a)=>c.poly(...a),line=(...a)=>c.line(...a),rect=(...a)=>c.rect(...a)
  // Small connected clusters keep the edges of the canopy irregular.
  function cluster(x,y,r,colors){
    for(let i=0;i<10;i++){
      const u=x+rnd(2*r)-r,v=y+rnd(r)-round(r/2)
      const width=round(r*.45)+rnd(6)
      c.ellipse(u,v,width,round(width*.7),colors[0])
      c.ellipse(u+1,v-4,width-1,round(width*.62),colors[1])
      for(let j=0;j<6;j++){
        const X=u+rnd(width*2)-width,Y=v-rnd(round(width*.8))-4
        c.hline(X,Y,3+rnd(4),colors[2])
        c.hline(X+1,Y-1,3,colors[2])
      }
    }
  }
  c.grad(0,0,480,270,"edddcbb","v",.36)
  for(let x=0;x<480;x+=18){
    const w=3+rnd(10),dx=rnd(23)-9
    const col=x>132&&x<354?"cd"[rnd(2)]:"ab"[rnd(2)]
    poly([x,225,x+dx,0,x+dx+w,0,x+w+3,225],col)
    const y=76+rnd(75)
    line(x+5,y,x+35,y-64,col,4)
    line(x+2,y-22,x-25,y-59,col,3)
  }
  for(let x=-10;x<490;x+=21){
    const drop=round(43*Math.abs(Math.sin(x/72+1)))
    cluster(x,drop+17,21,"bcd")
    cluster(x,drop-16,24,"abc")
    cluster(x,199+round(18*Math.sin(x/29)),15,"abc")
  }
  for(const [x,w] of [[163,35],[205,7],[221,14],[318,17],[347,3],[367,47]]){
    c.recolor({a:"b",b:"c",c:"d",d:"e",e:"f"},[x,0,x+w,0,x+w-108,245,x-135,245])
  }
  for(let x=0;x<480;x+=13){
    const y=round(227+9*Math.sin(x/26)-Math.abs(x-234)*.18)
    c.vline(x,y,135,"g")
    rect(x,y,14,106,"g")
    cluster(x,y,11,"grv")
  }
  // Bark follows the grain from the flared root to the fork.
  function trunk(x,width,slope){
    const edge=y=>x+round(slope*y/270+Math.sin(y/56)*4)
    for(let y=0;y<270;y++){
      const u=edge(y),w=width+Math.max(0,round((y-179)**2/320*(y>179)))
      c.hline(u,y,w,"K")
      c.hline(u+2,y,w-6,"N")
      c.hline(u+4,y,round(w*.55),"B")
      c.hline(u+5,y,round(w*.18),"T")
    }
    for(let i=0;i<100;i++){
      const y=rnd(280)-10,dx=rnd(width-5)+2,h=10+rnd(44)
      line(edge(y)+dx,y,edge(y+h)+dx+rnd(5)-2,y+h,dx<width*.3?"MBTA"[rnd(4)]:"KNBM"[rnd(4)],1+rnd(3))
    }
  }
  trunk(-33,67,7);trunk(391,60,-13);trunk(460,58,-24)
  poly([389,83,347,42,293,26,269,0,306,15,358,24,402,55],"N")
  poly([391,72,348,39,301,26,354,31,394,60],"M")
  // Brick chimney tucked under the canopy.
  rect(429,28,15,42,"K")
  for(let y=32;y<68;y+=6){
    rect(430,y,12,5,"M");rect(430,y,7,5,"T")
    c.vline(y%12===2?433:438,y,5,"N")
  }
  rect(426,26,21,7,"N");rect(426,26,20,3,"A")
  // Cedar cottage with an overlapping scalloped roof, round casement and a little porch.
  rect(359,87,106,82,"K")
  for(let y=91;y<165;y+=8){
    rect(362,y,99,7,"M");rect(362,y,61,7,"T")
    c.hline(363,y,59,"A")
    for(let j=0;j<4;j++)c.hline(364+rnd(76),y+3,8+rnd(11),"B")
  }
  poly([354,97,390,55,432,97],"B")
  for(let y=62;y<98;y+=6)rect(391-(y-58),y,2*(y-58),5,"T")
  poly([341,100,388,43,433,45,478,105,416,105,389,64,354,105],"K")
  for(let row=0;row<7;row++){
    const x=386+row*6,y=47+row*8
    for(let i=0;i<5;i++){
      const u=x+i*10
      c.ellipse(u+5,y+6,6,5,"N")
      rect(u,y,10,6,"h")
      c.ellipse(u+4,y+5,5,3,i%2?"p":"R")
      c.hline(u,y,9,"s")
    }
  }
  for(const sign of [-1,1]){
    line(388,48,388+sign*41,103,"K",10)
    line(388,47,388+sign*41,101,"B",7)
    line(388,45,388+sign*41,99,"O",2)
  }
  c.circ(389,86,9,"K");c.circ(389,86,7,"O")
  c.vline(389,79,15,"M");c.hline(382,86,15,"M")
  c.circ(387,125,17,"K");rect(370,125,35,43,"K")
  c.circ(387,125,14,"z");rect(373,125,29,40,"z")
  for(let x=375;x<=401;x+=6)c.vline(x,123,42,"t")
  c.circ(387,125,9,"K");c.circ(387,125,7,"H")
  c.line(382,120,392,130,"M",2);line(392,120,382,130,"M",2)
  c.circ(397,145,3,"K");c.circ(397,144,2,"O")
  rect(426,112,28,32,"N");rect(428,114,24,27,"O");rect(430,115,20,24,"H")
  rect(439,113,3,29,"M");rect(428,125,25,3,"M")
  rect(422,142,35,5,"K");rect(422,142,35,2,"A")
  rect(345,161,135,14,"K");rect(345,161,135,6,"A");rect(345,161,135,2,"H")
  for(let x=352;x<480;x+=38){
    line(x,171,x+26,203,"N",9)
    rect(x,171,8,56,"K");rect(x,171,3,56,"B")
  }
  // Steps widen as they come toward the foreground.
  for(let i=0;i<14;i++){
    const x=342-i*11,y=166+i*8,w=56+i*3
    rect(x,y,w,13,"K");rect(x+1,y+2,w-3,7,"B")
    rect(x,y,w,4,"A");c.hline(x,y,w,"H")
    c.hline(x+7+rnd(18),y+1,8+rnd(12),"T")
    rect(x+w-12,y,12,4,"M")
    if(i%3===0){
      rect(x+w-5,y-21,7,28,"N");rect(x+w-5,y-21,3,24,"T")
      rect(x+w-6,y-24,9,4,"O")
    }
  }
  for(let i=3;i<14;i++){
    const x=342-i*11,y=166+i*8
    c.hline(x+6+i*7%38,y+2,12,"O")
    c.hline(x+6+i*17%36,y+5,15,"M")
    c.hline(x+12+i*13%31,y+6,6,"T")
  }
  line(398,147,276,269,"N",6);line(398,144,276,266,"O",2)
  for(let x=0;x<480;x+=24){
    const edge=Math.abs(x-232)/230
    cluster(x,round(18+edge*edge*43)-rnd(21),22,"tgr")
    if(x<168||x>410)cluster(x,round(36+edge*20),14,"grj")
    if(x<194||x>339)cluster(x,round(276-edge*61)+rnd(18),20,"ntg")
  }
  // Square end post.
  rect(394,144,8,23,"N");rect(395,144,4,21,"M")
  rect(393,141,10,5,"A");c.hline(393,141,10,"H")
  function cone(x,y){
    c.ellipse(x,y,10,14,"K")
    for(let row=0;row<5;row++){
      const n=[2,3,3,3,2][row],v=y+8-row*5
      for(let j=0;j<n;j++){
        const u=x+j*6-(n-1)*3+row%2
        c.ellipse(u,v,3,4,"N")
        poly([u-3,v-2,u,v+2,u+4,v-2,u,v-4],"T")
        c.hline(u-2,v-2,4,"O")
      }
    }
    line(x,y-12,x+3,y-17,"M",3)
  }
  // A moss-covered limb crossing the lower landing.
  poly([-5,186,73,197,145,188,199,215,241,227,231,244,165,237,104,231,17,249,-5,246],"K")
  poly([0,191,75,198,143,189,198,218,232,227,170,221,107,216,46,225,0,223],"M")
  for(let x=0;x<206;x+=16)cluster(x,round(196+Math.max(0,x-143)*.44),11,"grj")
  cone(148,185);cone(168,194)
  // Squirrel's plume curls back toward the shoulder.
  for(const [x,y,r] of [[51,151,26],[33,130,26],[34,107,26],[48,91,26],[64,89,20],[70,100,17]]){
    c.circ(x,y,r,"N");c.circ(x,y-1,r-2,"R")
  }
  poly([60,168,28,153,11,131,8,105,19,81,40,67,60,65,77,73,87,93,76,110,64,110,58,100,65,91,47,95,39,110,42,123,64,148],"F")
  poly([10,116,11,99,25,77,47,66,67,69,81,81,85,97,75,106,66,105,63,98,69,89,58,85,36,93,26,108,24,125,16,112,16,132],"S")
  poly([11,103,22,78,35,72,31,69,50,66,43,62,66,65,75,72,84,85,67,75,49,74,27,86],"H")
  line(53,90,66,89,"U",3);line(66,89,72,96,"U",2)
  line(72,96,67,101,"U",2)
  // Wind-swept locks soften the inside of the spiral.
  poly([34,95,55,87,66,91,58,101,51,120,59,138,72,157,49,166,32,156,14,127],"R")
  c.ellipse(67,97,15,14,"F");c.circ(68,96,11,"S")
  poly([76,95,70,107,59,102,57,93,64,90,60,98,65,102,71,99],"U")
  poly([40,85,55,83,47,88,57,87,44,99,39,111,41,126,50,138,37,132,48,144,58,150,49,158,30,149,18,134,13,116,25,99],"F")
  poly([51,75,35,88,43,85,29,104,25,118,19,110,25,130,19,126,25,140,14,129,8,114,10,102,19,90],"S")
  poly([65,71,49,69,28,80,34,73,21,79,40,68,52,68],"w")
  line(43,82,32,90,"U",2);line(32,90,25,100,"U",2)
  line(33,117,40,132,"S",2);line(39,132,47,139,"S")
  poly([9,119,7,127,14,124,19,141,25,146,22,139,35,150,47,155,55,161,43,161,48,166,34,158,35,162,18,149],"R")
  line(14,130,24,147,"F",3)
  // Hindquarters, belly, feet and the small paws wrapped around a cone.
  c.ellipse(80,160,32,29,"N");c.ellipse(81,158,30,28,"F")
  c.ellipse(92,155,22,30,"P");c.ellipse(98,153,18,25,"I")
  c.ellipse(68,170,21,19,"R");c.ellipse(69,167,19,16,"S")
  c.ellipse(79,187,22,6,"N");c.ellipse(81,185,19,5,"F")
  c.ellipse(94,185,7,3,"U")
  for(const x of [89,95])line(x,184,x+2,188,"R")
  poly([75,120,72,101,75,81,89,90,95,104,100,82,109,76,115,96,109,111],"N")
  poly([77,111,74,88,85,94,92,108,103,88,109,82,113,99,105,111],"S")
  poly([79,106,77,93,88,104],"R");poly([102,102,109,88,110,102],"R")
  c.ellipse(98,122,29,24,"N");c.ellipse(99,121,28,23,"S")
  // Near ear, cheek tufts and rim-lit brow.
  poly([75,121,68,107,66,86,62,78,75,82,84,91,90,109],"N")
  poly([74,115,69,104,69,87,66,81,78,89,85,99,88,111],"U")
  poly([77,110,72,101,71,90,80,96,85,105],"R")
  poly([77,106,74,95,84,104],"s")
  poly([72,115,65,123,72,122,67,130,76,129,73,135,87,138,88,113],"S")
  poly([85,107,90,97,86,97,93,92,91,96,99,93,104,96,110,99],"U")
  c.ellipse(105,117,20,17,"U")
  c.ellipse(108,132,21,12,"I");c.ellipse(119,128,13,9,"w")
  c.ellipse(129,124,4,3,"K");c.hline(128,123,3,"P")
  line(125,128,122,131,"M");line(122,131,118,130,"M")
  c.circ(109,116,7,"N");c.circ(110,115,6,"k");c.circ(112,112,2,"w");c.px(107,117,"w")
  c.ellipse(96,127,6,3,"s")
  line(105,99,117,103,"H",2);line(118,103,124,110,"I",2)
  c.hline(84,121,4,"U");c.hline(84,125,2,"U")
  for(const [x,y] of [[51,161],[57,157],[62,156],[71,157],[55,172],[76,162]]){
    line(x,y,x+4,y-2,"U",2)
  }
  poly([79,154,85,160,83,156,87,160,83,152],"U")
  c.ellipse(125,151,5,5,"R")
  cone(119,162)
  line(86,148,106,162,"N",11);line(86,146,106,160,"F",10)
  c.ellipse(108,161,7,5,"U");c.hline(109,162,6,"M")
  line(85,144,96,148,"U",2);c.hline(108,158,6,"H")
  // Porch lamp, shutter hinges, window box and a few trailing vines.
  c.vline(353,103,13,"K")
  c.rect(348,115,11,16,"K")
  c.rect(349,117,9,11,"O");c.rect(351,118,5,8,"w")
  c.hline(347,114,13,"B");c.hline(349,113,9,"A")
  for(const y of [121,150]){rect(371,y,8,3,"K");c.px(377,y+1,"H")}
  rect(424,144,32,11,"B");rect(425,144,30,8,"A")
  c.hline(425,148,30,"T")
  for(const x of [427,434,445,452])c.vline(x,145,9,"M")
  for(const x of [361,417,430,439,452,463]){
    const y=x<430?101:141
    for(let i=0;i<5;i++){
      const u=x+rnd(15)-7
      c.ellipse(u,y-rnd(4),4,3,"g");c.ellipse(u+1,y-4,3,2,"v")
      if(i%2===1)c.hline(u,y-6,3,"y")
    }
    c.vline(x,y,13,"g")
    for(let j=0;j<4;j++)c.ellipse(x+(j%2?2:-2),y+j*4,2,2,j%2?"v":"r")
    c.circ(x+1,y-6,3,"p");c.circ(x,y-7,1,"w")
  }
  // Rim light and guard hairs.
  line(101,88,108,79,"H",2);line(109,81,112,95,"U",2)
  line(65,81,75,85,"H");line(76,86,85,95,"U",2)
  poly([75,114,70,121,82,119,73,125,86,123],"U")
  c.ellipse(92,169,4,5,"I")
  c.hline(103,126,4,"I")
  c.hline(106,120,5,"B");c.px(107,117,"w")
  line(119,122,125,121,"H")
  line(63,178,70,177,"F",2)
  line(11,106,15,95,"H",2)
  line(18,92,24,85,"H")
  for(const [x,y] of [[38,140],[34,138],[25,137],[29,108],[49,83],[16,112],[34,88]]){
    line(x,y,x+3,y+(y<95?-3:4),"U")
  }
  // Bark flakes follow the curve of the log.
  for(let i=0;i<125;i++){
    const x=rnd(210),y=199+rnd(44)
    if(c.is(x,y,"M"))line(x,y,x+5+rnd(12),y+rnd(4)-2,"NBT"[rnd(3)])
  }
  c.ellipse(43,216,12,5,"B",true);c.ellipse(43,216,8,3,"T",true)
  c.ellipse(43,216,4,2,"N")
  function cap(x,y,r){
    const h=round(r*.73)
    rect(x-3,y,7,h+5,"P");rect(x,y,3,h+5,"I")
    c.ellipse(x,y,r,4,"N")
    for(let i=0;i<h;i++){
      const len=round(Math.sqrt(1-(i/h)**2)*r)
      c.hline(x-len,y-i,2*len,"R");c.hline(x-round(len*.6),y-i,round(len*1.6),"p")
    }
    c.ellipse(x+4,y-h+3,3,2,"H");c.hline(x-6,y-3,3,"I");c.hline(x+8,y-3,2,"I")
  }
  for(const [x,y] of [[58,19],[107,35],[145,29],[455,28],[476,42]]){
    c.wire(x,y,x-14,y+30,6,"t")
    for(let i=0;i<5;i++){
      const u=x-i*3,v=y+i*6+5
      c.ellipse(u-3,v,3,2,"r");c.ellipse(u+3,v-2,3,2,"g")
      c.hline(u-5,v-2,4,"j")
    }
  }
  cap(29,177,13);cap(12,186,8)
  cap(392,222,15);cap(414,232,9);cap(184,238,9)
  for(let i=0;i<62;i++){
    const x=rnd(2)?345+rnd(146):rnd(188),y=244+rnd(21)
    const dx=rnd(37)-18,dy=12+rnd(24)
    poly([x,y,x+dx-5,y-dy+8,x+dx,y-dy,x+dx+4,y-dy+9],i%2?"t":"g")
    line(x,y,x+dx,y-dy+2,i%2?"r":"v")
  }
  for(let x=0;x<480;x+=25)if(x<174||x>313)cluster(x,254+rnd(23),22,"knt")
  for(const [x,y] of [[38,239],[63,252],[112,233],[146,253],[343,245],[445,236],[464,247]]){
    for(const sign of [-1,1]){
      for(let i=0;i<8;i++){
        const u=x+sign*(i*2),v=y-3*i+round(i*i*.22)
        line(u,v,u+sign*2,v-2,"r")
        line(u,v,u+sign*4,v+2,"g",2)
        line(u,v,u+sign,v-4,i>4?"v":"g",2)
      }
    }
  }
})
