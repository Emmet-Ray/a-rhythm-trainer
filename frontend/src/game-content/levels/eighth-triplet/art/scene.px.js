// The observatory looks across a mountain pass to the bright arm of the Milky Way.
pal({
  k:"#0d1024", n:"#171a34", b:"#222646", d:"#2c3261", v:"#393f78",
  u:"#4b5196", s:"#536eb0", t:"#698ec2", h:"#94c8dd", i:"#cef3ef",
  p:"#67559f", l:"#9478bd", m:"#d6aede", w:"#fff9dc", L:"#ffda8b",
  q:"#f59456", r:"#af5344", e:"#713b49", a:"#57314a", f:"#f3b28c",
  g:"#163048", j:"#264859", z:"#37727a", y:"#77a698", S:"#cefaff"
})
const {sin,cos,round,PI}=Math

function milkyWay(c,rand){
  const axis=x=>-57+.275*x+9*sin(x*.017)
  // Dust lanes and two overlapping arms taper into cool blue to the east.
  for(let x=0;x<480;x++){
    const y0=axis(x)
    const curl=sin(x*.073)*4+sin(x*.29)*1.6+cos(x*.66)
    const band=21+8*sin(x*.05)+curl
    for(let y=0;y<150;y++){
      const dy=y-y0
      const core=dy+curl+3*sin(y*.21+x*.11)
      const dust=Math.abs(core-4+sin(x*.113)*3)
      const light=Math.max(0,1-Math.abs(core)/(band+26))**1.6
      const base=1.05+y/57
      const value=base+light*(5.5+1.4*cos(x*.041+y*.083))*(dust<5?.33+dust*.095:1)
      const ramp=x<356?"nbdvupslmhh":"nbdvupsthim"
      c.px(x,y,ramp[Math.min(10,Math.floor(value+rand(4)*light*.39+((x+2*y)%4)*.095))])
    }
  }
  for(let i=0;i<1600;i++){
    const x=rand(480),y=round(axis(x)+(rand(61)+rand(61)-60)*.94)
    if(y>0&&(y<75||x>350))c.px(x,y,"tlsihl"[rand(6)])
  }
  for(let i=0;i<310;i++){
    const x=rand(480),y=rand(124)
    if(y<80||x<145||x>345)c.px(x,y,"vuthil"[rand(6)])
  }
  // The two streaks just clear the finder and point back to the radiant.
  for(const [x,y,length] of [[197,49,55],[177,38,23]]){
    for(let j=0;j<length;j++){
      c.px(x+j,y-round(j*.48),"ihtsuv"[Math.floor(j*6/length)])
    }
  }
  for(const [x,y,r] of [[50,64,2],[120,38,2],[197,49,4],[263,26,2],[317,59,3],
    [342,28,2],[372,65,4],[397,47,3],[424,82,2],[451,94,3],[467,33,2]]){
    c.hline(x-r,y,2*r+1,"t");c.vline(x,y-r-1,2*r+3,"h")
    c.hline(x-1,y,3,"i");c.px(x,y,"S")
  }
}

function peaks(c,rand){
  for(let layer=0;layer<4;layer++){
    for(let x=0;x<480;x++){
      const y=round(122+layer*17+13*sin(x/40+layer*2)+6*cos(x/15+layer)+2*sin(x/3))-rand(3)
      const color="vdbn"[layer]
      c.vline(x,y,270-y,color)
      if(layer===3&&x>326&&rand(2))c.vline(x,y-rand(8),12,color)
    }
  }
  const face=(color,...pts)=>c.poly(pts,color)
  face("d",326,157,359,135,381,124,392,110,397,115,409,102,424,124,431,119,459,131,480,108,480,180,352,173)
  face("u",341,151,381,124,392,110,385,127,391,125,369,143,378,133)
  face("s",379,127,392,110,388,122,386,119)
  face("u",387,140,409,102,406,125,415,132,398,126,403,120)
  face("t",397,115,409,102,415,112,408,108,404,116,405,111)
  face("v",410,108,424,124,431,119,443,129,431,125,426,131,417,123)
  face("b",351,164,379,141,398,144,417,132,432,138,449,120,480,103,480,183)
  face("v",423,152,446,124,480,103,464,128,468,116,447,136,450,129)
  face("n",332,175,356,154,381,149,406,164,425,148,480,131,480,205)
  // The river of amber lights snakes between dark pine ridges.
  for(let y=165;y<264;y++){
    const x=round(394+sin(y*.12)*32+(y-180)*.32)
    c.hline(x-1,y,4,"a")
    if(rand(3))c.hline(x,y,1+rand(3),rand(4)?"q":"L")
    for(let j=0;j<4;j++){
      const u=x+rand(77)-38
      if(u<348)continue
      c.hline(u,y,1+rand(4),"e")
      if(rand(2))c.px(u,y,rand(3)?"q":"f")
    }
  }
}

function telescope(c){
  // Axial dimensions along a 3:2 incline, with separate lens and drive collars.
  const at=(x,y)=>[round(74+.832*x+.555*y),round(112-.555*x+.832*y)]
  function sleeve(a,b,r,colors){
    for(let j=0;j<colors.length;j++){
      const top=-r+round(j*2*r/colors.length)
      c.poly([...at(a,top),...at(b,top),...at(b,r),...at(a,r)],colors[j])
    }
  }
  sleeve(6,77,10,"ktsvbnk")
  sleeve(13,57,8,"hihtud")
  sleeve(25,32,12,"ktsvbn")
  sleeve(37,45,10,"fqrra")
  sleeve(47,63,7,"ihtsv")
  sleeve(59,79,11,"ktvsdbk")
  sleeve(63,76,10,"hhstvd")
  sleeve(74,81,12,"wihtvdn")
  sleeve(81,85,12,"kbdkn")
  sleeve(84,86,9,"tuhvd")
  c.line(...at(86,-7),...at(86,-2),"i")
  c.line(...at(47,4),...at(58,4),"v")
  c.line(...at(28,9),...at(33,9),"r",3)
  c.circ(...at(30,9),2,"k")
  c.px(...at(30,9),"q")
  c.line(...at(25,-10),...at(25,-15),"k",3)
  c.line(...at(18,-15),...at(41,-15),"b",5)
  c.line(...at(18,-17),...at(41,-17),"h")
  c.line(...at(40,-17),...at(40,-13),"q",2)
}

function village(c,rand){
  for(const [x,y] of [[369,179],[392,170],[398,177],[419,182],[441,190],[387,202],[365,216],[398,223],[416,230],[444,228]]){
    c.ellipse(x+4,y+7,16,5,"b")
    c.ellipse(x+6,y+10,12,4,"n")
    c.hline(x-6,y+7,22,"v")
    c.rect(x,y,13,7,"b")
    c.poly([x-2,y,x+4,y-6,x+10,y-6,x+16,y],"k")
    c.line(x-2,y,x+4,y-6,"u")
    for(let j=1;j<12;j+=4)c.rect(x+j,y+2,2,3,rand(3)?"q":"L")
  }
}
function observatory(c){
  // Rounded drum with a service gallery.
  c.rect(39,120,80,75,"k")
  for(const [x,w,color] of [[40,8,"b"],[48,17,"v"],[65,26,"s"],[91,18,"t"],[109,8,"u"]]){
    c.rect(x,128,w,65,color)
    c.vline(x,135,52,"d")
  }
  for(let j=0;j<9;j++)c.hline(40,141+j*6,77,j===0?"b":"v")
  for(const x of [48,64,83,103]){
    c.rect(x-2,149,12,22,"b");c.rect(x,150,8,19,"r")
    c.rect(x+1,151,6,15,"L");c.vline(x+4,151,17,"e");c.hline(x,157,8,"a")
    c.hline(x-3,169,14,"s");c.hline(x-2,170,12,"k")
    c.hline(x-2,148,12,"h")
  }
  c.poly([33,124,35,106,45,91,61,80,73,77,83,77,82,119],"n")
  for(let y=80;y<=124;y++){
    const w=round(Math.sqrt(42*42-(121-y)**2))
    for(const [f,tone] of [[1,"d"],[.93,"u"],[.7,"s"],[.35,"t"],[.06,"h"]]){
      c.hline(78+round(w*(1-2*f)),y,round(w*2*f)+1,tone)
    }
    for(const scale of [-.77,-.32,.28,.82]){
      const x=78+round(w*scale)
      c.px(x,y,"v");c.px(x+1,y,"h")
    }
  }
  c.poly([76,77,95,79,113,93,119,108,122,128,88,128,87,101],"k")
  c.poly([79,78,85,78,94,101,94,126,88,126,87,103],"b")
  c.line(90,100,90,121,"u",2);c.line(81,79,90,101,"t")
  telescope(c)
  c.rect(36,124,85,21,"b")
  c.rect(71,126,37,14,"d")
  c.hline(73,135,30,"u")
  for(const x of [38,57,76,95,114]){
    c.rect(x,126,3,3,"k")
    c.px(x+1,127,"h")
  }
  for(const [y,color] of [[124,"h"],[125,"s"],[127,"n"],[130,"v"],[135,"d"],[141,"k"]])c.hline(36,y,85,color)
  for(let x=32;x<129;x+=8)c.vline(x,130,13,"k")
  c.hline(32,130,97,"h");c.hline(32,131,97,"k")
  c.rect(30,142,100,4,"k");c.hline(30,142,100,"t")
  for(let x=36;x<124;x+=14)c.line(x,146,x+5,151,"n",2)
  c.vline(46,70,26,"n");c.hline(40,79,13,"b");c.hline(42,83,9,"b")
  c.rect(45,68,3,3,"L")
}

function pines(c,x,y,h){
  c.vline(x,y-h,h,"k")
  for(let j=2;j<h;j+=3){
    const width=round(j*.21+sin(j*3)*1.6)+1
    c.poly([x,y-h+j-5,x-width,y-h+j+2,x,y-h+j,x+width,y-h+j+3],"k")
    c.line(x-width,y-h+j+1,x-1,y-h+j-3,"g")
  }
}

function terrace(c,rand){
  // Staff entrance, a lit transom and a little weather station.
  c.rect(106,154,39,30,"k")
  c.rect(108,157,33,25,"v")
  for(let j=0;j<6;j++)c.hline(108,159+4*j,33,"b")
  c.poly([98,158,116,143,137,143,153,158],"n")
  c.poly([101,156,116,144,132,156],"s")
  c.poly([106,156,116,147,127,156],"v")
  for(let x=117;x<139;x+=4)c.line(x,144,x+13,156,"d")
  c.line(100,157,116,143,"h");c.line(116,143,132,157,"t")
  c.hline(130,157,23,"v")
  c.rect(110,159,13,24,"n");c.rect(112,161,9,20,"e")
  c.rect(113,162,7,9,"L");c.vline(116,162,9,"e");c.hline(113,166,7,"r")
  c.rect(126,162,11,9,"r");c.rect(127,163,9,6,"q")
  c.vline(131,163,6,"a");c.px(119,175,"L")
  c.hline(107,181,18,"t");c.hline(105,183,21,"f")
  c.vline(138,123,21,"k")
  c.line(132,127,144,121,"t")
  c.line(132,121,144,127,"t")
  c.rect(136,121,4,5,"q")
  // Individual treads grow wider as they approach the viewer.
  const path=[[116,185],[132,192],[125,200],[71,210],[59,217],[66,226],[125,239],[146,251],[130,270]]
  for(let j=1;j<path.length;j++){
    const [x0,y0]=path[j-1],[x1,y1]=path[j]
    for(let y=y0;y<y1;y++){
      const x=round(x0+(x1-x0)*(y-y0)/(y1-y0)),w=round(8+(y-180)*.39)
      c.hline(x-w,y,2*w,"b")
      if(y%4<2){
        c.hline(x-w+rand(4),y,2*w-5,y%4?"v":"s")
        c.hline(x-rand(w),y,rand(w),y<200?"f":"u")
        c.hline(x+rand(w)-5,y,2,"n")
      }
      if(y%5===0){
        c.hline(x-w-2,y,6,"z")
        c.hline(x+w-4,y+1,6,"j")
      }
    }
  }
  const posts=[[151,190],[125,205],[87,218],[120,228],[170,241],[193,262]]
  for(let i=0;i<posts.length;i++){
    const [x,y]=posts[i], h=12+2*i
    if(i){
      const [a,b]=posts[i-1]
      c.wire(a,b-h+7,x,y-h+5,4,"k")
      c.wire(a,b-h+6,x,y-h+4,4,"v")
    }
    c.rect(x-2,y-h,5,h,"k");c.vline(x-1,y-h,h-1,"r")
    c.rect(x-3,y-h,7,3,"n");c.hline(x-3,y-h,7,"t")
    if(i>0&&i%2===0){
      c.rect(x-3,y-h-7,7,8,"r")
      c.rect(x-2,y-h-6,5,6,"q");c.rect(x-1,y-h-5,3,5,"L")
      c.hline(x-4,y-h-8,9,"k")
    }
  }
}

function alpineGarden(c,rand){
  for(const [x,y,width] of [[9,213,28],[31,248,25],[57,268,44],[175,218,18],
    [228,264,52],[317,264,44],[466,261,64]]){
    for(let j=0;j<55;j++){
      const u=x+rand(width*2)-width,v=y+rand(16)-7
      const h=5+rand(18),dx=rand(13)-6
      c.line(u,v,u+dx,v-h,"g",2)
      c.line(u,v-2,u+dx,v-h,j%4?"j":"z")
      c.line(u+round(dx*.4),v-round(h*.4),u+dx-4,v-h+4,"z")
      if(j%6===1){
        for(let k=0;k<4;k++){
          c.hline(u+dx-k%2,v-h+k*2,2+k%2,"mlup"[k])
        }
      }
    }
  }
}

scene("scene",{w:480,h:270,bg:"n"},c=>{
  const r=c.rng(7362)
  const rand=n=>Math.floor(r()*n)
  milkyWay(c,rand)
  peaks(c,rand)
  village(c,rand)
  for(const [x,y,h] of [[351,213,25],[360,210,30],[380,232,15],[399,256,26],[440,215,18],[454,195,31],[421,202,10],[462,208,35],[346,244,54],[340,242,41],[371,249,18],[386,254,26]])pines(c,x,y,h)
  c.poly([274,249,320,224,354,232,385,250,406,269,480,218,480,270,274,270],"g")
  observatory(c)
  for(const [x,y,h] of [[8,197,92],[28,195,53],[144,190,41],[165,202,25],[475,265,117],[448,254,64],[320,251,45],[358,272,39]])pines(c,x,y,h)
  c.poly([0,172,41,180,112,176,159,190,175,211,219,220,261,248,334,229,386,266,480,223,480,270,0,270],"k")
  c.poly([0,180,94,175,152,188,165,202,134,200,94,192,17,200],"j")
  c.poly([1,237,48,214,76,206,107,208,142,220,184,218,237,256,97,236],"g")
  for(let j=0;j<84;j++){
    const x=rand(225),y=round(182+Math.max(0,x-117)*.56)+rand(75)
    const w=5+rand(21)
    c.poly([x,y,x+w,y-3,x+w+5,y+5,x+7,y+9],"n")
    c.poly([x,y,x+w,y-3,x+w-6,y+1,x+9,y+3],"b")
    c.line(x,y,x+w,y-3,j%4?"j":"v")
  }
  // Short retaining wall catching the windows' glow.
  c.poly([36,175,104,175,110,182,39,188],"n")
  for(let x=38;x<99;x+=16){
    c.hline(x,176,15,"s")
    c.hline(x+4,177,8,"r")
    c.hline(x-4,181,14,"v")
    c.vline(x,176,4,"d")
  }
  terrace(c,rand)
  alpineGarden(c,rand)
  // A portable refractor set up below the station.
  for(const [x,y] of [[34,214],[48,210],[62,214]]){
    c.line(48,183,x,y,"k",4)
    c.line(48,183,x,y,x===48?"v":"t")
  }
  c.hline(41,201,15,"k");c.rect(45,181,7,6,"e")
  c.line(37,186,63,171,"k",7)
  c.line(41,182,62,170,"h",4)
  c.line(42,184,64,172,"v",2)
  c.line(59,168,64,176,"k",3)
  c.line(60,167,65,175,"t",2)
  c.line(47,177,50,183,"q",2)
  c.line(32,188,38,185,"n",3)
  c.rect(31,186,3,4,"v")
},glow("L",{r:10,strength:.57,color:"#ff943d"}),glow("S",{r:6,strength:.62}))
