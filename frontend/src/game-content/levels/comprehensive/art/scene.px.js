// 海岬小火车。各时段独立调色，地形、街巷和铁路在四张画中共用坐标。
const colors = {
  // 天光 / 云层 / 海水 / 岛影 / 林木 / 砖石 / 瓦片 / 黄铜 / 铁 / 车漆 / 蒸汽 / 光源
  dawn: [
    "454b8f 6963a2 977bb4 c68eb9 eb9eaa ffb399 ffcea2 ffe0af",
    "a774a4 e599ac ffd3ab", "bd9fab 9195b4 707fab", "b38ead 88769d 665e8d",
    "282b50 384765 547477 8da584", "523b5a 8c6075 c88a87 f9c4a0",
    "733450 b34a56 f77d68", "bb7051 ffb566 fff2c2", "171a33 303153 655273",
    "172c47 23536a 449899 91d5c7", "a58ca8 eac1bd", "ffb865 fff6d0 fff7cf",
  ],
  day: [
    "1664b2 207bc6 278ed2 36a1d9 4ab5df 69cae4 8ddce7 b5ebe8",
    "81bddf c6eaf1 fffff3", "8ddbdc 5ec3d1 349bb9", "7fb5c6 5a9aae 477e93",
    "133b49 236457 4b9855 9dca52", "634454 956456 d29b72 ffe6b8",
    "92364b dc5038 ff9260", "c97b37 ffcb59 fffde0", "11233c 263e59 627789",
    "103851 0c6b76 21adb0 95f1d6", "aed2dd f9ffef", "ffe180 fffff1 fffde1",
  ],
  dusk: [
    "302963 513377 84428d ae5192 dd5a7d f47967 ff9c54 ffc261",
    "733774 c64e77 ff975b", "f89371 d56d80 914f80", "ce6179 964775 68376a",
    "231c44 3b2852 704254 c67948", "482049 8b3756 c66350 ffab67",
    "772041 c03537 ff6a31", "d55624 ff982e ffe094", "150f2b 302047 643650",
    "19213d 313c60 4f7081 e1b077", "9b557c f78c6e", "ff7c23 fff7b4 fff4d8",
  ],
  night: [
    "090b29 0e123d 111c50 1a2a67 25387a 34508f 466ba4 6895b9",
    "192960 29417b 537db4", "4278a7 2c5894 1a3871", "39568b 293c72 202956",
    "090f2c 11204a 1b3561 376287", "1e183e 352958 4e4573 7479a2",
    "361838 74304a c14c53", "9b4935 ffad44 fff5b2", "090923 151634 403968",
    "101538 182c54 276095 7cb7ce", "313c73 5976a6", "99ddff ffffe4 a1e0ff",
  ],
}

function random(seed) {
  return n => {
    seed = seed * 16807 % 2147483647
    return Math.floor(seed * n / 2147483647)
  }
}

function sky(c,t,sx,sy) {
  const rand = random(1147+t)
  c.grad(0,0,480,120,"01234567","v",.27)
  // 夜空银河和星座。细密的恒星只沿银河带出现。
  if(t===3){
    const milky=random(814)
    for(let i=0;i<1150;i++){
      const x=milky(368)
      const y=98-Math.round(x*.34)+milky(21)+milky(24)-22
      if(y<0||y>89)continue
      c.px(x,y,i%17===0?"I":i%4?"4":"6")
    }
    for(const [x,y] of [[87,43],[116,35],[147,48],[202,38],[243,65],[278,32],[317,52],[449,26]]){
      c.vline(x,y-3,7,"6");c.hline(x-2,y,5,"G");c.px(x,y,"H")
    }
    for(let j=0;j<31;j++)c.px(257+j,44-Math.round(j*.52),j<5?"I":j<15?"6":"4")
    c.circ(257,44,1,"H")
  }
  if(t===3 || t===0) {
    for(let i=0;i<(t===3?275:30);i++){
      const x=rand(480), y=rand(t===3?94:47)
      c.px(x,y,i%4?"5":"I")
      if(i%16===1) {
        c.vline(x,y-2,5,"6"); c.hline(x-2,y,5,"6")
        c.px(x,y,"H")
      }
    }
  }
  const radius=[21,15,27,19][t]
  c.circ(sx,sy,radius+3,"G");c.circ(sx,sy,radius,"H")
  if(t===3) {
    for(const [x,y,r] of [[-9,6,3],[-4,10,2],[7,-10,3],[11,-5,2],[-8,-9,2]])
      c.circ(sx+x,sy+y,r,"G")
  }
  const banks=[
    [[-37,71,187,19],[167,53,146,14],[354,89,182,31],[285,75,94,8],[96,101,77,4]],
    [[-40,93,189,46],[340,96,183,54],[138,69,108,21],[245,86,75,8]],
    [[-20,82,219,38],[334,54,169,37],[168,60,117,13],[270,101,136,7],[402,78,96,13]],
    [[-35,95,206,25],[304,99,193,15],[124,74,81,8]]
  ]
  for(const [left,y,width,height] of banks[t]){
    // 各片云用相叠的小云团塑形，让迎光一侧的轮廓断续露出。
    const cloud=random(left+1885+t*26)
    const puffs=[]
    const count=Math.floor(width/5)
    for(let i=0;i<count;i++){
      const f=i/count
      const peak=Math.round(height*Math.sin(f*Math.PI)*(.75+.22*Math.sin(i*.37)+.13*Math.cos(i*.79)))
      const r=2+cloud(3)+Math.floor(peak*.23)
      const x=left+Math.round(width*f),top=y-Math.floor(peak*.87)-cloud(4)
      puffs.push([x,top,r])
    }
    for(const [x,top,r] of puffs){
      c.circ(x,top+r,r,"c")
      c.rect(x-r,top+r,2*r+1,Math.max(1,y-top-r),"c")
    }
    for(const [x,top,r] of puffs){
      const base=top+cloud(4)+2
      if(base+r>=y)continue
      c.circ(x-2,base+r,r,"b")
      c.rect(x-r-2,base+r,2*r+1,y-base-r,"b")
    }
    for(const [x,top,r] of puffs){
      const base=top+Math.floor((y-top)*.56)+cloud(5)
      if(base+3>y)continue
      c.ellipse(x,y-2,r+3,Math.min(y-base,6),"a")
      c.ellipse(x+4,base+2,Math.max(2,r-1),3,"a")
    }
    c.rect(left,y-1,width,3,"b");c.hline(left+9,y+3,width-18,"c")
    for(let i=0;i<12;i++)c.hline(left+cloud(width-13),y+cloud(9)-5,6+cloud(18),i%2?"a":"b")
  }
  if(t<3){
    const birds=[[[180,78],[201,65],[219,71],[224,57],[241,62]],[[276,67],[291,72],[253,53],[269,51]],[[306,86],[316,76],[281,91],[299,70],[292,80],[335,79]]][t]
    for(const [x,y] of birds){
      const span=3+rand(4)
      c.line(x,y,x-span,y-3,"i");c.hline(x-span-2,y-3,3,"i")
      c.line(x,y,x+span,y-2,"i");c.hline(x+span,y-2,3,"i")
    }
  }
}

function bay(c,t,sx) {
  c.grad(0,119,480,118,"ddeeeff","v",.36)
  const rand=random(553)
  for(let i=0;i<385;i++) {
    const x=rand(480),y=rand(91)
    c.hline(x,119+y,rand(4+Math.floor(y/7))+1,y<26?i%4?"d":"7":y<69?"d":"e")
    if(i<(t===1?30:109)) {
      const offset=(rand(63)-31)*(.45+y/105)
      c.hline(sx+Math.round(offset)-4,119+y,rand(11)+2,t===1?"d":Math.abs(offset)<7?"H":i%3?"G":"7")
    }
  }
  // 悬崖层层伸入海湾；让最远的岛屿接近水色。
  for(const [x0,x1,y,h,color] of [[106,238,124,9,"g"],[265,468,122,12,"g"],[319,555,129,27,"h"],[-62,155,142,44,"h"],[-35,131,159,37,"i"],[387,529,152,43,"i"]]){
    for(let x=x0;x<x1;x++){
      const slope=Math.sin(Math.PI*(x-x0)/(x1-x0))
      const depth=Math.max(1,Math.round(slope*(h+4*Math.cos(x/6)+3*Math.sin(x/12)+2*Math.cos(x/3)))+rand(2))
      c.vline(x,y-depth,depth,color)
    }
    c.hline(x0-4,y,x1-x0+6,"d")
  }
  // 沿岸白色浪花、渔船和岬角上的树丛。
  for(const [x,y,w] of [[76,143,81],[61,159,68],[318,129,99],[388,152,74]]){
    for(let i=0;i<17;i++) {
      const a=x+rand(w),b=y+rand(5)
      c.hline(a,b,rand(13)+2,i%2?"d":"7")
      if(a>394||a<96)c.circ(a,y-4-rand(5),2+rand(4),"i")
    }
  }
  for(const [x,y,s] of [[160,154,4],[301,136,3],[363,161,8],[127,172,7]]){
    if(t===3){
      c.hline(x-s,y+1,s*2,"i");c.rect(x-1,y-1,3,2,"v")
      c.px(x,y-2,"H");c.hline(x-1,y+4,3,"G")
      continue
    }
    c.poly([x,y,x,y-s*2,x-s,y],"q")
    c.poly([x+2,y,x+2,y-s*2+3,x+s,y],"w")
    c.hline(x-s,y+1,s*2,"i");c.hline(x-3,y+4,7,"d")
  }
}

function house(c,x,y,size,t,rand) {
  const w=size,h=Math.floor(w*.72),r=Math.ceil(w*.4),roof=rand(4)?"s":"k"
  c.rect(x,y,w,h,"p");c.rect(x+w,y,2*r,h,"q")
  c.poly([x-2,y,x+r-1,y-r,x+w+r,y-r,x+w+2,y],roof)
  c.poly([x+w,y,x+w+r,y-r,x+w+2*r,y],"q")
  c.line(x+w+r,y-r,x+w+2*r+1,y,"r",2)
  c.hline(x+r,y-r,w,"t");c.hline(x-2,y,w+3,"r")
  c.rect(x+2,y-r,3,Math.max(2,r-2),"n");c.hline(x+2,y-r,3,"p")
  for(let a=2;a<w+r*2-1;a+=5){
    const lit=rand(10)<[3,0,6,8][t]
    c.rect(x+a,y+3,3,4,"n");c.rect(x+a+1,y+3,2,3,lit?"v":"i")
    if(lit)c.px(x+a+1,y+3,"J")
  }
  c.rect(x+w+r-1,y+h-5,3,5,"n")
}
function port(c,t) {
  const rand=random(325)
  c.poly([290,206,348,167,389,154,447,144,480,126,480,241,310,233],"k")
  for(let row=0;row<5;row++){
    if(row===1)belfry(c,t)
    for(const [cx,cy,h] of [[[455,154,42],[445,156,32],[381,163,27]],[[389,172,23],[427,163,39],[432,160,28],[473,151,50]],[[352,184,24],[365,181,17],[458,169,22]],[[328,197,14],[344,196,21]],[]][row]){
      c.vline(cx,cy-h,h,"j")
      for(let dy=4;dy<h;dy++) {
        const r=Math.round(Math.sin(Math.PI*dy/h*.86)*4)+dy%2
        c.hline(cx-r,cy-h+dy,2*r+1,"j")
        c.hline(cx,cy-h+dy,r,"k");c.px(cx+r-1,cy-h+dy,"l")
      }
    }
    for(let x=382-row*24;x<480;){
      const y=164+row*13-rand(9)-Math.floor((x-368)*.15)
      const size=10+rand(7)+row*2
      c.circ(x-2,y+4,9,"l")
      house(c,x,y,size,t,rand)
      x+=size+rand(13)+6
    }
  }
}

// 山坡上层叠的风剪灌木。枝叶的受光面顺地势改变。
function shrub(c,x,y,r,rand,deep=false) {
  const shades=deep?"jjkl":"jklm"
  c.ellipse(x,y,r+2,r,shades[0])
  for(let i=0;i<16;i++) {
    const dx=rand(2*r)-r, dy=rand(r)-r
    const b=y+dy+Math.floor(Math.abs(dx)*.4)
    const a=x+dx
    const size=2+rand(4)
    c.circ(a,b,size,shades[1])
    c.ellipse(a+1,b-2,size,Math.max(1,size-2),shades[2])
    c.hline(a+1,b-size,2+rand(3),shades[3])
  }
}

function headland(c) {
  const rand=random(419)
  c.poly([0,117,64,132,131,171,161,184,289,204,357,191,480,175,480,270,0,270],"i")
  for(let x=0;x<480;x+=7){
    const y=173+Math.round(41*Math.sin(x/162))
    c.vline(x,y,73,"k"); c.rect(x,y,9,270-y,"k")
    if(x<178||x>300)shrub(c,x,y,6+rand(6),rand)
    else shrub(c,x,y-5,4+rand(4),rand,true)
  }
}

function belfry(c,t) {
  c.rect(395,110,23,65,"n")
  c.rect(396,111,9,64,"o");c.rect(405,111,12,64,"q")
  for(const y of [115,135,139,155]){
    c.rect(393,y,27,3,"n");c.hline(393,y,27,"p")
  }
  c.poly([391,114,406,78,421,114],"r")
  c.poly([400,114,406,78,420,114],"s")
  c.line(406,78,420,113,"t")
  c.vline(406,71,14,"n");c.circ(406,75,2,"v")
  c.poly([405,71,392,74,397,76,391,79,406,77],"s")
  for(const x of [399,408,414]){
    c.rect(x-1,122,3,10,"n");c.px(x,121,"n")
    c.vline(x,124,6,t>=2?"v":"i")
  }
  c.circ(410,148,6,"r");c.circ(410,148,5,t===1?"w":"v")
  c.vline(410,145,4,"n")
  const [dx,dy]=[[0,3],[3,0],[-1,3],[-3,-2]][t]
  c.line(410,148,410+dx,148+dy,"n")
}

const track=x=>190+Math.round(20*(1-Math.cos(Math.max(0,x-115)/53)))
function railway(c) {
  const rand=random(261)
  for(let x=0;x<480;x++) {
    const y=track(x), arch=(x+25)%57-28
    const depth=Math.abs(arch)>=22?84:44-Math.round(Math.sqrt(22**2-arch**2))
    c.vline(x,y,depth,"n");c.vline(x,y,depth-5,"o")
    if(depth<84)c.vline(x,y+depth-10,5,"p")
    if(arch%6===0&&depth<84)c.vline(x,y+depth-10,5,"o")
    for(let j=9;j<depth-11;j+=5){
      if((x+j)%11===0)c.vline(x,y+j,4,"n")
      if(rand(4)===0)c.px(x,y+j,"p")
    }
    c.vline(x,y+5,3,"n"); c.vline(x,y,3,"p")
    c.vline(x,y-5,5,"x");c.px(x,y-5,"q")
    if(x%7<3)c.vline(x,y-3,3,"o")
    if(x>=139){
      if(x%6===0)c.vline(x,y-12,7,"y")
      c.px(x,y-12,"y")
    }
  }
  for(let x=23;x<480;x+=57){
    const y=track(x)
    c.rect(x+2,y+5,13,55,"n")
    c.rect(x+3,y+5,6,55,"o");c.vline(x+3,y+5,54,"p")
    c.rect(x,y+4,17,5,"n");c.rect(x,y+4,12,3,"p")
    for(let j=12;j<48;j+=7)c.hline(x+3,y+j,7,"n")
    if(x>=137){
      c.rect(x+7,y-16,2,11,"y")
      c.rect(x+5,y-20,6,6,"x")
      c.rect(x+6,y-19,4,4,"J")
      c.hline(x+4,y-21,8,"y")
      c.rect(x+7,y-23,2,2,"z")
    }
  }
}

function foreground(c,t){
  const rand=random(155)
  const bank=x=>Math.round(268-58*Math.pow(Math.abs(x-241)/241,1.8)+5*Math.sin(x/26))
  for(let x=0;x<480;x++){
    const y=bank(x)
    c.vline(x,y,Math.max(1,280-y),"j")
    if(x%13===0)shrub(c,x,y,6+rand(11),rand,x<53||x>438)
  }
  for(let i=0;i<457;i++){
    const x=rand(480), y=bank(x)+rand(41)-9
    const len=rand(8)+5
    c.line(x-4,y+len,x,y,"j",2)
    c.line(x-3,y+len,x+1,y,"k")
    c.line(x-2,y+6,x-5,y+2,"l",2)
    if(i%5===0){
      c.circ(x,y-2,2,i%3?"t":"p")
      c.ellipse(x,y-3,3,1,t===3?i%3?"F":"q":i%3?"v":"w")
      c.px(x,y-3,"u")
    }
  }
  // 近景大叶、野百合与暗处萤火。
  for(const [x,y] of [[4,223],[25,236],[51,246],[109,255],[144,267],[358,257],[398,246],[428,240],[462,222]]){
    for(let i=-3;i<=3;i++){
      const h=9+rand(13),w=i*5+rand(4)
      c.poly([x,y+25,x+w-4,y+21-h,x+w,y+16-h,x+w+3,y+24-h],i%2?"k":"j")
      c.line(x,y+23,x+w,y+19-h,"l")
    }
    c.line(x-2,y+21,x+6,y,"k",2)
    for(let i=0;i<5;i++){
      const a=i*Math.PI*.4-.3
      c.circ(x+6+Math.round(4*Math.cos(a)),y+Math.round(4*Math.sin(a)),2,t===3?"F":i%2?"q":"w")
    }
    c.circ(x+6,y,2,"u");c.hline(x+5,y-1,3,"v")
  }
  if(t===3||t===2) {
    for(let i=0;i<(t===3?43:14);i++){
      const x=rand(480),y=bank(x)+rand(34)-23
      c.px(x,y,"J")
      if(i%4===0)c.px(x+1,y,"v")
    }
  }
}

function train(c,t) {
  const rand=random(289+t)
  // 松软的蒸汽顺风舒展，烟囱口留下独立的气泡。
  const steam=[[89,94,3],[86,87,5],[79,79,7],[70,75,10],[62,62,11],[52,62,13],
    [41,54,16],[29,46,12],[18,52,10],[9,42,15],[1,31,19]]
    .map(([x,y,r],i)=>[x,y+Math.round(i*.85*Math.sin(i*.8+t)),r])
  for(const [x,y,r] of steam){
    c.circ(x,y,r,"E");c.circ(x+2,y-3,r-1,"F")
    c.circ(x+r-2,y+2,Math.ceil(r*.56),"E")
    c.circ(x+r-1,y,Math.ceil(r*.53),"F")
    c.circ(x-r+rand(5),y-r,Math.ceil(r*.56),"F")
  }
  for(let i=0;i<18;i++){
    const x=rand(82),y=26+Math.round(x*.68)+rand(37)
    c.circ(x,y,1+rand(3),"F")
  }
  c.rect(0,122,22,55,"x");c.rect(0,126,20,44,"s")
  for(let x=-4;x<21;x+=10){c.rect(x,132,8,18,"r");c.rect(x+1,133,6,15,t===1?"C":"v")}
  c.rect(24,114,41,60,"x");c.rect(26,116,37,52,"r");c.rect(30,117,32,48,"s")
  c.rect(29,120,31,30,"u");c.rect(31,121,27,26,"y")
  c.rect(20,109,48,7,"x");c.rect(23,106,41,6,"B");c.hline(24,106,39,"D")
  c.rect(20,114,48,2,"v")
  // 窗边趴着一只戴红领巾的小花猫。
  c.rect(32,122,25,24,t===1?"B":"u")
  c.rect(32,122,7,24,"A");c.rect(34,122,2,24,"C")
  c.poly([35,140,35,126,41,131,49,131,54,125,55,140],"w")
  c.ellipse(45,137,10,7,"w")
  c.poly([35,135,35,126,42,131,41,134],"u")
  c.poly([54,125,54,135,49,132],"u")
  if(t===3){
    c.hline(41,137,4,"x");c.hline(49,137,4,"x")
    c.px(43,138,"x");c.px(51,138,"x")
  }else{
    c.rect(42,135,2,3,"x");c.rect(50,135,2,3,"x")
  }
  c.hline(46,138,2,"r");c.hline(38,139,3,"t");c.hline(52,139,3,"t")
  c.rect(39,143,13,3,"r");c.hline(39,143,11,"t")
  c.rect(28,146,32,3,"u");c.hline(28,146,32,"v")
  c.ellipse(39,146,3,2,"w");c.ellipse(51,146,3,2,"w")
  c.rect(26,152,40,3,"v")
  c.rect(27,156,30,6,"r"); c.hline(28,156,28,"t")
  for(let x=31;x<56;x+=5)c.vline(x,157,3,"n")
  c.rect(53,94,5,12,"u"); c.rect(51,93,9,3,"v");c.px(56,94,"w")
  c.line(28,120,28,145,"v");c.vline(25,120,44,"u")
  c.hline(24,110,42,"C");c.hline(21,112,46,"A")
  for(const x of [7,17]){
    c.rect(x-2,154,4,8,"r");c.px(x,156,"v")
    c.circ(x-3,178,7,"x");c.ring(x-3,178,5,"z")
  }
  c.rect(0,125,20,4,"r");c.hline(0,129,20,"v");c.hline(0,151,20,"v");c.hline(0,122,22,"D")
  for(const x of [8,18]){
    c.vline(x,134,12,t===1?"D":"J")
    c.line(x-1,134,x-3,136,"w")
    c.hline(x-5,138,6,"u")
  }
  c.rect(84,106,10,35,"x");c.rect(86,108,6,22,"y")
  c.poly([78,99,100,99,94,115,84,115],"x")
  c.rect(77,98,24,5,"y");c.hline(78,98,22,"D");c.rect(83,113,12,3,"v")
  c.line(81,103,85,111,"z",2);c.hline(87,116,5,"u");c.vline(91,118,8,"z")
  c.rect(67,116,3,11,"u");c.hline(66,115,5,"v")
  c.circ(72,130,8,"u");c.circ(73,128,6,"v")
  c.rect(58,128,47,41,"A");c.rect(59,130,42,32,"B");c.rect(60,134,42,7,"C")
  for(const x of [61,77,90]){c.rect(x,129,3,38,"u");c.vline(x+2,131,33,"v")}
  for(const [r,color] of [[23,"x"],[21,"u"],[20,"v"],[18,"A"],[15,"B"],[12,"A"]])c.circ(104,149,r,color)
  for(let i=0;i<10;i++){
    const a=i*.628
    c.circ(104+Math.round(15*Math.cos(a)),149+Math.round(15*Math.sin(a)),1,"C")
  }
  // 锅炉门铸铜双翼徽章、铆钉和扶手。
  c.circ(104,149,10,"x")
  for(const sign of [-1,1]){
    for(let j=0;j<3;j++)c.line(104+4*sign,148+j*2,104+(10-j*2)*sign,145+j*3,j===0?"w":"u",2)
  }
  c.circ(104,149,5,"u");c.circ(104,149,4,"v");c.circ(104,149,3,"s")
  c.hline(103,147,3,"w");c.px(102,148,"w")
  c.line(61,132,77,132,"D")
  for(let j=0;j<5;j++)c.px(64+j*3,144,"C")
  c.vline(126,150,15,"u");c.vline(128,154,10,"v");c.hline(126,150,3,"v")
  c.rect(12,166,117,6,"x");c.rect(21,164,106,4,"s");c.hline(22,164,105,"v")
  for(const x of [35,62,87,111]){
    c.circ(x,175,11,"x");c.circ(x,175,9,"z");c.circ(x,175,7,"r")
    for(let i=0;i<4;i++) {
      const dx=Math.round(7*Math.cos(i*.785)),dy=Math.round(7*Math.sin(i*.785))
      c.line(x-dx,175-dy,x+dx,175+dy,"s")
    }
    c.circ(x,175,3,"x");c.px(x,175,"D")
  }
  c.line(34,178,111,174,"y",4);c.line(34,177,111,173,"q",2)
  c.poly([120,170,130,170,138,184,117,184],"x")
  for(let x=122;x<=130;x+=4)c.line(x,172,x+2,181,"s",2)
  c.line(64,154,84,154,"A",3);c.line(64,153,84,153,"D")
  for(const x of [67,82]){c.circ(x,154,2,"u");c.px(x,153,"w")}
  c.circ(108,124,8,"x");c.circ(108,124,6,"u");c.circ(109,123,5,t===1?"D":"J")
  c.circ(110,122,3,t===1?"w":"H")
  c.hline(103,117,9,"v")
}

for(const [t,name] of ["dawn","day","dusk","night"].entries()) {
  const palette=colors[name].join(" ").split(" ")
  pal(Object.fromEntries(palette.map((value,i)=>["01234567abcdefghijklmnopqrstuvwxyzABCDEFGHI"[i],"#"+value])))
  pal({J:["#ffdb9b","#ffde97","#ffce68","#ffdc76"][t]})
  scene(name,{w:480,h:270,bg:"0"},c=>{
    const [sx,sy]=[[127,91],[313,57],[354,100],[360,65]][t]
    sky(c,t,sx,sy)
    bay(c,t,sx)
    headland(c)
    port(c,t)
    railway(c)
    train(c,t)
    foreground(c,t)
  },glow("H",{r:7,strength:[.32,.15,.36,.44][t]}),
    glow("J",{r:5,strength:[.28,0,.26,.38][t]}),
    glow("J",{where:[109,123,6],r:15,strength:[.37,0,.41,.62][t]}))
}
