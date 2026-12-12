// 午后山湖。枝梢的蓝山雀对着风张开嘴。
pal({
  A:"#388fc7", B:"#54b1d9", C:"#7bcde5", D:"#9bddea", E:"#bae8e7", F:"#cceee7",
  G:"#def2dc", H:"#fff9d6", W:"#fffdec", L:"#fff4a1",
  a:"#95d0d2", b:"#7ebdc7", c:"#68a6b8", d:"#528ca5", e:"#3d7889", f:"#29596e",
  k:"#182744", n:"#203e58", t:"#205766", g:"#287561", r:"#40935c", v:"#75b84c",
  j:"#aed853", y:"#e3ef72", h:"#afcd7d", q:"#75b293",
  K:"#2d223b", N:"#563441", M:"#865044", P:"#be7249", O:"#ed9e57", S:"#ffd176",
  R:"#a3324b", U:"#ee4948", V:"#ff8060", I:"#ffb080",
  i:"#365788", l:"#2b83b4", u:"#41b8d8", o:"#82eced", m:"#fab234", p:"#f68a35",
})
scene("scene",{w:480,h:270,bg:"C"},c=>{
  let seed=1703
  const random=n=>Math.floor(n*((seed=seed*16807%2147483647)/2147483647))
  const round=Math.round
  const rect=(...args)=>c.rect(...args)
  const poly=(points,ink)=>c.poly(points,ink)
  const line=(...args)=>c.line(...args)
  // The sun sits just outside the upper-right edge of the frame.
  c.grad(0,0,480,205,"ABCCDDDEEEFGG","v",.56)
  function cloud(x,y,size){
    const lobes=[]
    for(let i=0;i<24;i++){
      const dx=random(size*3)-size
      const r=round((1-Math.abs(dx/size-.5)*.45)*(size*.35+random(size*.6)))
      lobes.push([dx+x,y-round(r*.76),r])
    }
    for(const [dx,dy,r] of lobes)c.circ(dx,dy,r,"W")
    for(const [dx,dy,r] of lobes)c.circ(dx-3,dy+5,r,"H")
    for(const [dx,dy,r] of lobes)c.ellipse(dx-7,dy+round(r*.68),r,round(r*.64),"F")
    for(const [dx,dy,r] of lobes)c.ellipse(dx-9,y,round(r*1.1),round(r*.37),"E")
    for(let i=0;i<22;i++)c.hline(x-size*2+random(size*5),y+random(14),random(58)+9,"F")
  }
  cloud(40,154,42)
  cloud(425,158,74)
  cloud(316,70,14)
  cloud(168,55,11)
  for(const [x,y,w] of [[108,66,83],[296,77,74],[239,49,56],[186,57,27],[372,40,61]])c.hline(x,y,w,"F")
  // A sunlit saddle behind the far ridge, with a last streak of snow.
  poly([265,194,309,166,325,164,359,131,374,142,382,140,425,187,429,212],"a")
  poly([348,154,359,131,375,142,385,158,370,149,363,141,365,153,355,143],"F")
  poly([312,175,332,157,341,153,359,131,341,162,345,158,340,166,348,169,337,173,350,184],"b")
  poly([292,191,334,166,309,186,342,173,355,161,366,166,387,174,316,202],"c")
  c.hline(278,166,45,"E");c.hline(311,164,25,"E")
  // Mountains, a narrow lake, and terraced fields.
  for(let layer=0;layer<3;layer++){
    for(let x=0;x<480;x++){
      const slope=Math.abs(x-254)/228
      const row=round(187+layer*16-(slope**2)*59+9*Math.sin(x/29+layer)+4*Math.sin(x/9)+Math.sin(x*.41))-random(3)
      c.vline(x,row,237-row,"abc"[layer])
      if(layer===2&&random(3)===0)c.vline(x,row-random(5),8,"c")
    }
  }
  c.grad(0,219,480,51,"bCCbcd","v",.38)
  poly([0,202,146,195,198,211,257,216,259,219,117,227,165,234,208,238,0,261],"e")
  poly([480,177,377,183,331,202,277,222,321,223,372,231,322,239,480,249],"e")
  poly([480,186,363,200,291,220,384,214,336,224,448,227],"q")
  poly([369,207,324,217,402,213,452,197],"h")
  for(let i=0;i<165;i++){
    const x=random(480),y=218+random(52)
    if(c.is(x,y,"bCc"))c.hline(x,y,random(23)+1,Math.abs(x-273)<random(49)?"H":"E")
  }
  for(const [x,y] of [[314,218],[350,214],[364,212],[371,210],[301,221],[327,216],[191,211],[176,206],[165,204]]){
    const h=7+x*71%11
    poly([x-3,y,x,y-h,x+4,y],x<200?"f":"e")
    line(x,y-h,x+2,y-4,"q")
  }
  for(const [x,y] of [[339,211],[354,209],[328,215],[371,207]]){
    rect(x,y,9,6,"H");rect(x,y,3,6,"c")
    poly([x-2,y+1,x+2,y-4,x+8,y-4,x+11,y+1],"P")
    rect(x+5,y+3,2,3,"e")
  }
  for(let x=0;x<490;x+=3){
    const y=round(277-48*(Math.abs(x-233)/230)**2)-random(6)
    c.circ(x,y,8,"e");c.circ(x,y+4,8,"f")
    c.vline(x,y,60,"f")
  }
  // Each leaf bends at its central vein. The two faces catch different amounts of light.
  function leaf(x,y,dx,dy,width,pair){
    const nx=round(-width*dy/Math.hypot(dx,dy)),ny=round(width*dx/Math.hypot(dx,dy))
    const pt=(f,s)=>[x+round(dx*f+nx*s),y+round(dy*f+ny*s)]
    const tip=pt(1,0),mid=pt(.48,.14)
    for(const sign of [-1,1]){
      const edge=[...pt(.17,sign*.67),...pt(.43,sign),...pt(.72,sign*.66)]
      poly([x,y,...edge,...tip,...mid],pair[sign===1?0:1])
      if(sign*ny<0)line(...pt(.43,sign),...pt(.72,sign*.66),pair[2])
      if(width>6)for(const f of [.24,.44])line(...pt(f,.1),...pt(f+.21,.76*sign),pair[1])
    }
    line(x,y,...mid,pair[2]);line(...mid,...pt(.81,.05),pair[2])
  }
  const greens=["ntg","tgr","grv","rvj","vjy","jyL"]
  function spray(x,y,dx,dy,w,lit){
    line(x,y,x+dx,y+dy,"n",3);line(x,y-1,x+dx,y+dy-1,"v")
    for(let i=0;i<7;i++){
      const a=Math.atan2(dy,dx)+(i===6?0:(i%2?-1:1)*(.65+random(60)/100))
      const r=w*2+random(w*2)
      leaf(x+round(dx*i/6),y+round(dy*i/6),round(r*Math.cos(a)),round(r*Math.sin(a)),w,greens[lit+random(3)])
    }
  }
  function cherries(x,y,length){
    for(const [dx,dy] of [[-8,length+7],[9,length]]){
      const u=x+dx,v=y+dy
      line(x,y,x+round(dx*.2),v-17,"g",2)
      line(x+round(dx*.2),v-17,u,v,"g",2)
      line(x+1,y,x+round(dx*.2)+1,v-17,"y")
      c.circ(u,v+5,10,"K");c.circ(u,v+4,10,"R")
      c.circ(u+2,v+2,8,"U");c.ellipse(u+4,v,5,5,"V")
      c.ellipse(u+5,v-2,2,1,"W");c.hline(u-2,v-3,4,"N")
      c.vline(u,v-7,5,"g")
    }
  }
  for(const [x,y,dx,dy] of [[-12,48,101,-26],[453,40,-104,-31],[462,45,-61,40],[451,42,20,71],[400,238,37,-63],[399,239,-14,-40]])spray(x,y,dx,dy,7,3)
  poly([480,19,409,30,345,9,329,11,405,43,466,50,480,64],"K")
  poly([480,20,408,31,350,11,408,36,480,31],"P")
  cherries(403,39,63)
  cherries(456,64,71)
  spray(434,39,-89,8,9,2);spray(480,45,-41,12,10,1)
  spray(483,34,-28,56,10,0);spray(473,-4,-98,19,9,0)
  spray(14,25,109,-7,9,2);spray(68,-3,78,14,10,2)
  spray(-9,-3,72,36,10,0);spray(-10,8,27,65,10,1)
  // Broad limb, peeling bark, sunlit ridge and fine fork.
  poly([0,179,37,181,76,175,128,178,160,188,198,192,206,196,160,195,128,189,79,191,27,204,0,221],"K")
  poly([0,180,38,182,75,176,129,179,160,189,196,193,163,193,129,185,68,186,25,198,0,207],"M")
  poly([0,180,42,182,76,175,127,178,163,189,131,184,65,182,32,190,0,190],"P")
  line(33,182,76,175,"O",2);line(76,175,128,178,"S",2)
  for(let i=0;i<38;i++){
    const x=random(156),y=176+random(28)
    if(c.is(x,y,"PM"))line(x,y,x+random(12),y-1,"N")
  }
  line(153,191,186,193,"M",2);line(186,193,204,195,"O")
  leaf(179,194,25,8,6,"rvj");leaf(189,194,25,-2,5,"vjy")
  spray(26,196,57,29,9,1)
  cherries(114,184,29)
  // Twigs and a tiny visitor on the end leaf.
  c.ellipse(199,190,4,3,"K");c.ellipse(198,189,3,3,"U")
  c.px(197,188,"K");c.px(199,190,"K");c.hline(196,187,2,"I")
  line(201,189,203,187,"K")
  // Feet grip the upper edge of the perch.
  for(const x of [77,96]){
    line(x-4,154,x,174,"K",3)
    line(x-3,155,x+1,173,"O")
    for(const d of [-3,3,7]){
      line(x,173,x+d,175,"K",3)
      line(x+d,175,x+d+1,179,"K",2)
      line(x,172,x+d,174,"S")
    }
  }
  // Tail, fluffed mantle, pale belly and golden bib.
  poly([66,131,63,158,18,176,22,170,13,171,22,162,51,144],"k")
  poly([61,138,54,153,19,169,25,163],"i")
  line(24,164,61,142,"u",2);line(26,171,55,156,"l",2)
  c.ellipse(83,133,36,32,"k");c.ellipse(84,131,36,32,"n")
  c.ellipse(89,133,32,31,"O");c.ellipse(91,130,31,31,"S")
  c.ellipse(95,128,28,30,"H");c.ellipse(97,121,25,31,"m")
  c.ellipse(99,119,23,25,"S");c.ellipse(104,122,18,14,"p")
  poly([61,145,72,158,80,165,77,158,88,166,85,158,96,163,90,152],"S")
  for(const [x,y] of [[94,148],[101,152],[109,144],[87,153],[105,139]])poly([x-3,y-2,x,y+2,x+2,y-3,x,y-1],"H")
  // Flight feathers.
  poly([87,122,80,141,67,153,40,163,45,157,35,158,47,143,51,123,65,108],"n")
  poly([82,122,77,139,62,150,40,156,55,136,56,116],"i")
  for(let i=0;i<4;i++){
    const x=41+i*5,y=155+i%2
    line(x,y,x+19,y-17,"l",4);line(x,y,x+18,y-17,"n")
  }
  c.ellipse(67,127,17,14,"l")
  poly([48,139,57,126,70,135,80,132,75,138,65,141,57,137],"W")
  line(54,143,68,146,"o",2)
  for(let i=0;i<4;i++)c.ellipse(58+i*6,123+i,4,5,"u")
  // Crown, white eyebrow and mask.
  c.circ(94,101,30,"k");c.circ(95,100,29,"H")
  c.ellipse(92,94,28,23,"l");c.ellipse(96,90,25,19,"u")
  poly([64,101,62,92,72,89,66,82,80,83,76,74,90,79,114,87,120,101,96,116,72,119,65,125],"i")
  poly([70,91,86,79,107,77,118,88,102,86,83,92,70,100],"u")
  poly([73,103,83,92,103,84,115,86,122,96,105,92,86,101,77,109],"W")
  poly([69,115,81,105,104,95,123,98,123,106,113,108,103,107,85,118],"k")
  c.ellipse(91,115,14,9,"H");c.ellipse(91,115,8,4,"I")
  c.circ(109,100,8,"K");c.circ(109,99,7,"k")
  c.ellipse(111,96,3,2,"W");c.px(106,102,"H");c.hline(107,105,5,"l")
  poly([120,98,137,94,131,101,122,104,134,108,123,112,119,108],"K")
  poly([121,99,134,96,127,100,121,102],"S")
  poly([121,105,131,108,123,109],"V")
  line(82,73,93,71,"W",2);line(96,71,107,73,"W",2);line(110,75,118,83,"L",2)
  // Fluffy cheek and breast feathers. Keep the rim against the light.
  line(122,116,121,134,"L",2)
  poly([80,122,93,126,109,124,101,129,89,128,93,132,83,128,81,131,75,125],"H")
  poly([79,112,73,118,80,117,73,123,82,121,79,127,96,121],"H")
  c.ellipse(88,114,5,2,"I")
  line(87,113,86,116,"V");line(91,113,90,116,"V")
  poly([110,112,118,108,122,110,121,115,117,121,106,124,111,119],"W")
  poly([61,106,64,89,68,98,77,95,68,111,59,118,61,111,52,119],"l")
  line(64,101,60,110,"u")
  for(const [x,y] of [[80,85],[91,78],[86,81],[99,80],[57,123],[61,126],[67,122]]){
    line(x,y,x+3,y-1,"o")
  }
  for(const [x,y] of [[77,141],[85,145],[96,134],[106,132],[84,154],[100,157]]){
    poly([x-3,y-1,x,y+2,x+4,y-1,x,y+4],"O")
  }
  poly([88,162,96,166,96,162,102,164,118,148,111,149,101,157],"H")
  line(118,145,111,154,"W",2)
  line(33,163,42,159,"o")
  c.hline(105,104,3,"i")
  c.hline(111,97,2,"W")
  for(const [x,y,dx,dy] of [[-7,216,66,19],[30,279,59,-28],[455,246,-60,-31],[476,252,-23,-85],[400,273,-52,-29],[131,275,-22,-36]])spray(x,y,dx,dy,10,1)
  spray(478,277,-68,-30,13,0);spray(0,257,72,12,13,0)
})
