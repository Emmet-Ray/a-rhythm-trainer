pal({
  k:"#10152e",n:"#181e3b",b:"#24294b",B:"#302e56",v:"#3e3762",V:"#4c4774",
  a:"#5a5184",s:"#705a8c",S:"#8a6493",p:"#ab7299",P:"#cf8499",f:"#f3998c",
  t:"#173450",T:"#244766",m:"#346589",M:"#5186a0",c:"#7abbc4",C:"#bbdee0",
  d:"#5d2b49",r:"#a83a51",R:"#e65450",o:"#ff9351",g:"#ffbf65",G:"#ffe099",w:"#fffad3"
})
const round=Math.round
function twilight(c){
  c.grad(0,0,480,175,"knbbBvvVaassSSppPff","v",.4)
  const random=c.rng(721)
  for(let i=0;i<108;i++){
    const x=round(random()*480),y=round(random()*92)
    c.px(x,y,i%5?"M":"G")
    if(i%14===0){c.hline(x-1,y,3,"c");c.vline(x,y-2,5,"C")}
  }
  for(let y=57;y<=101;y++)for(let x=380;x<=424;x++){
    const radius=(x-402)**2+(y-79)**2
    if(radius<=484&&(x-409)**2+(y-73)**2>441)c.px(x,y,radius>465?"f":"G")
  }
  for(const [x,y,len] of [[0,88,44],[93,115,100],[281,128,114],[358,99,140],[390,110,76],[303,73,56]]){
    for(let i=0;i<len;i++){
      const h=round((5+Math.sin(i*.17)*2+2*Math.cos(i*.37))*Math.sin(Math.PI*i/len))
      if(h>0)c.vline(x+i,y-h,h,y>115?"S":"a")
    }
    c.hline(x-12,y,len+28,y>115?"P":"s")
    c.hline(x+22,y+3,len-30,"S")
  }
  for(let x=0;x<480;x++){
    const h=round(21+12*Math.sin(x*.028)+5*Math.sin(x*.087)+2*Math.cos(x*.2))
    c.vline(x,176-h,h,"S")
    const near=round(12+7*Math.sin(x*.052)+3*Math.cos(x*.12)+2*Math.sin(x*.34))
    c.vline(x,176-near,near,"s")
    if(x>427)c.vline(x,175-round((x-427)*.52+3*Math.sin(x*.22)),40,"V")
  }
  // Bands of refracted light run above the navigation corridor.
  c.poly([86,79,464,-2,480,0,480,27,86,86],"a")
  c.poly([86,80,480,0,480,20,86,85],"s")
  c.poly([86,81,335,31,300,49,86,85],"p")
  c.poly([86,81,202,60,168,72,86,85],"f")
  c.poly([86,80,142,72,125,79,86,85],"G")
}

function channel(c){
  const random=c.rng(22)
  c.grad(0,175,480,95,"sVVVvvBTttnkk","v",.42)
  for(let i=0;i<530;i++){
    const x=round(480*random()),y=175+round(95*random())
    c.hline(x,y,round(random()*16)+2,"aVVvvmTtTb"[Math.floor((y-175)/10)])
  }
  for(let i=0;i<118;i++){
    const y=176+i*37%93,x=400+round((random()-.5)*(y-143))
    c.hline(x,y,2+i%14,(y<207?"PSfG":"SVpM")[i%4])
  }
  for(let i=0;i<9;i++){
    const x=437+i*5
    c.rect(x,171-i%3,2,2,"g")
    c.hline(x,177+i%4,3,"P")
  }
}

function trawler(c){
  c.poly([356,186,377,189,417,188,413,195,370,197],"k")
  c.line(359,187,377,190,"f")
  c.hline(378,190,37,"r")
  c.rect(380,177,27,11,"b")
  c.rect(383,171,13,11,"n")
  c.hline(381,170,18,"k")
  c.rect(384,173,10,5,"g")
  c.vline(389,173,5,"r")
  c.rect(398,166,4,14,"n")
  c.hline(398,167,4,"R")
  for(let x=382;x<407;x+=5)c.rect(x,183,3,2,"G")
  c.vline(374,151,38,"k")
  c.hline(369,158,12,"n")
  c.line(359,186,374,156,"v")
  c.line(374,156,412,188,"v")
  c.vline(413,166,24,"n")
  c.wire(374,155,413,166,6,"b")
  c.line(411,178,424,186,"n")
  c.line(397,167,401,173,"r")
  c.rect(373,151,3,2,"w")
  c.circ(380,179,2,"w")
  for(let i=0;i<13;i++)c.hline(362+i*13%61,195+i%3,7,"C")
  for(let i=0;i<18;i++)c.hline(373+i*7%39,200+i*7%18,3+i%7,"bnop"[i%4])
}

function beacon(c){
  c.poly([63,186,72,97,100,97,110,186],"k")
  c.poly([65,186,74,98,99,98,108,186],"V")
  c.poly([76,184,80,99,99,99,108,184],"c")
  c.poly([89,183,89,99,98,99,107,183],"G")
  c.poly([96,183,94,99,99,99,108,183],"f")
  for(const [y,width] of [[110,15],[149,19]]){
    for(const [left,right,key] of [[-width,width,"d"],[-6,width-1,"r"],[4,width-2,"R"],[10,width-3,"o"]])
      c.poly([86+left,y,86+right,y,88+right,y+18,84+left,y+18],key)
  }
  for(const y of [115,135,156]){
    c.rect(83,y,6,10,"k")
    c.rect(85,y+2,3,6,"g")
    c.hline(82,y+10,8,"b")
  }
  c.poly([65,96,107,96,101,104,71,104],"n")
  c.rect(63,94,46,4,"k")
  c.hline(65,95,43,"o")
  for(let x=64;x<=108;x+=4)c.vline(x,87,8,"n")
  c.hline(63,87,47,"n")
  c.rect(72,72,28,21,"k")
  c.rect(74,74,24,16,"o")
  c.rect(79,75,18,14,"g")
  c.rect(83,75,9,14,"G")
  c.circ(87,82,6,"w")
  for(const x of [78,95])c.vline(x,74,16,"d")
  c.rect(68,70,37,4,"k")
  c.poly([69,70,78,61,86,58,94,61,104,70],"r")
  c.poly([69,70,78,61,86,58,82,69],"d")
  c.poly([87,59,95,62,102,69,95,69],"R")
  c.hline(69,70,34,"o")
  c.vline(85,44,17,"k")
  c.circ(85,54,3,"k")
  c.circ(85,44,1,"g")
  c.rect(22,155,51,29,"b")
  c.rect(45,156,28,26,"M")
  c.poly([14,158,29,141,58,141,76,158],"d")
  c.poly([41,158,58,141,76,158],"n")
  c.poly([46,158,58,145,70,158],"M")
  c.rect(29,136,6,13,"n")
  c.rect(28,135,8,3,"R")
  for(const x of [26,36,49,63]){
    c.rect(x-1,161,8,11,"k")
    c.rect(x,162,6,9,"g")
    c.vline(x+2,162,9,"r")
    c.hline(x,165,6,"r")
  }
  c.circ(58,154,3,"b")
  c.circ(58,154,2,"G")
  c.line(45,157,58,143,"f")
  c.line(58,143,72,157,"R")
  c.rect(92,170,10,16,"b")
  c.rect(94,172,6,10,"o")
}

function cliff(c){
  c.poly([0,174,69,179,121,184,139,213,179,236,223,270,0,270],"k")
  const random=c.rng(11)
  for(let i=0;i<48;i++){
    const x=round(random()*164)-12,y=round(182+Math.max(0,x-97)*.85+random()*25)
    const size=9+round(random()*14)
    c.poly([x-size,y+39,x-10,y,x,y-6,x+size,y,x+size-6,y+30],"n")
    c.poly([x-10,y,x,y-6,x+size,y,x+4,y+4],"T")
    c.poly([x+4,y+4,x+size,y,x+size-6,y+22,x,y+32],"b")
    c.line(x,y-6,x+size,y,"M")
  }
  for(let i=0;i<42;i++){
    const x=round(random()*121),y=round(180+x*.055+random()*4)
    c.circ(x,y,6,"t")
    c.hline(x,y-6,6,"m")
  }
  for(let x=104;x<131;x+=8)c.rect(x,171+round((x-104)*.35),2,15,"n")
  c.line(105,174,129,182,"n")
  for(let i=0;i<45;i++){
    const x=154+round(random()*72),y=round(212+(x-154)*.64+random()*12)
    c.hline(x,y,2+round(random()*12),i%3?"m":"c")
  }
  for(let i=0;i<124;i++){
    const x=round(random()*174),y=round(221+random()*52+Math.sin(x*.1)*7)
    c.poly([x-6,y+23,x-8,y,x,y+11,x+4,y+4,x+4,y+25],"ktn"[i%3])
    if(i%4===0){
      c.line(x,y+16,x-4,y-4,"t")
      c.hline(x-6,y-4,5,"P")
      c.hline(x-5,y-5,3,"f")
      c.hline(x-4,y-3,3,"S")
    }
  }
  for(let i=0;i<45;i++){
    const x=round(random()*205),y=round(240+random()*36)
    c.line(x,270,x-4,y,"k",2)
    if(i%3===0)c.ellipse(x-4,y,2,4,"p")
  }
}

scene("scene",{w:480,h:270,bg:"n"},c=>{
  twilight(c)
  channel(c)
  trawler(c)
  beacon(c)
  cliff(c)
},glow("w",{r:16,strength:.86}),glow("g",{r:6,strength:.35}))
