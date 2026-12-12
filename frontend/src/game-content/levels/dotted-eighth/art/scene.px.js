pal({
  k:"#211d39",n:"#362845",v:"#523656",b:"#704668",m:"#865676",s:"#a75f79",
  u:"#c16c7d",p:"#dc807e",P:"#f3957c",f:"#ffaf77",g:"#ffc96f",G:"#ffe594",
  h:"#fff1ba",w:"#fffbdc",a:"#b14d4d",r:"#ed5a3f",o:"#fe883f",d:"#773b4d",
  T:"#19364c",t:"#24536a",c:"#41828b",l:"#97b6a5",e:"#ffd9a8",y:"#ffb95f"
})
const round=Math.round
function sky(c){
  c.grad(0,0,480,153,"bmssuppPPffgg","v",.32)
  for(const [r,key] of [[61,"f"],[51,"y"],[43,"g"],[36,"G"],[29,"h"],[27,"w"]])
    c.circ(384,118,r,key)
  // Low streaks of cirrus catch the sun below banks of violet clouds.
  for(const [x,y,len] of [[0,39,143],[71,47,110],[201,26,142],[291,19,168],[376,58,135],[287,69,54],[2,95,49]]){
    for(let i=0;i<len;i++){
      const height=round(Math.sin(i*Math.PI/len)*(15+6*Math.sin(i*.16)+3*Math.cos(i*.31)+2*Math.sin(i*.52)+1.3*Math.cos(i*1.2)))
      if(height>0){
        c.vline(x+i,y-height,height,"P")
        if(height>3)c.vline(x+i,y-height,height-3,"s")
        if(height>8)c.vline(x+i,y-height,height-8,"m")
      }
    }
    c.hline(x-9,y+2,len*.7|0,"f")
    c.hline(x+9,y-5,len*.45|0,"P")
    c.hline(x+19,y+6,len-21,"P")
  }
  for(const [x,y,l] of [[315,101,46],[331,104,39],[404,121,57],[413,118,21],[346,132,33],[106,79,67],[455,92,33]])
    c.hline(x,y,l,"g")
  for(let x=0;x<480;x++){
    const height=round((.16+Math.min(1,Math.abs(x-290)/220)**3)*(28+16*Math.sin(x*.04)+4*Math.sin(x*.15)+2*Math.cos(x*.27)))
    c.vline(x,153-height,height,"P")
    const ridge=round(Math.max(0,Math.abs(x-262)-106)*.13*(1+.32*Math.sin(x/14)))
    if(ridge)c.vline(x,153-ridge,ridge,"u")
  }
}

function shore(c){
  for(let j=0;j<2;j++)for(let i=0;i<14;i++){
    const x=403+i*8-j*7,y=145-round(i*2.6)+j*14+(i*29%9)
    const wall=j?"v":"m"
    c.rect(x,y,12,154-y,wall)
    c.rect(x,y,4,153-y,j?"s":"p")
    c.poly([x-2,y,x+5,y-5,x+14,y,x+14,y+1,x-2,y+1],"d")
    c.line(x-1,y,x+4,y-4,"g")
    c.rect(x+2,y+3,2,4,"d")
    c.rect(x+7,y+3,2,3,"g")
  }
  for(const x of [433,452,463,468,475]){
    const y=118-(x*7%21)
    c.ellipse(x,y,2,10,"b")
    c.vline(x,y,23,"b")
  }
  c.rect(445,103,12,44,"v")
  c.rect(445,103,5,41,"p")
  c.rect(444,114,14,2,"d")
  c.rect(444,104,14,2,"d")
  c.rect(446,107,3,5,"d")
  c.rect(452,107,3,5,"g")
  c.poly([443,104,450,87,459,104],"a")
  c.line(443,103,450,87,"g")
  c.vline(450,82,6,"d")
  c.circ(450,82,1,"h")
  for(let i=0;i<12;i++){
    c.rect(422+i*5,145-i%3*4,2,3,"g")
    c.vline(417+i*5,148,5,"n")
  }
  c.rect(401,151,79,3,"v")
  for(let i=0;i<7;i++){
    const x=4+i*19
    c.vline(x,121+i%4*6,33,"b")
    c.line(x,132,x+7,152,"s")
  }
  c.rect(0,150,110,4,"v")
}

function sea(c){
  c.grad(0,154,480,116,"PppuusmmbvntT","v",.48)
  const random=c.rng(18)
  for(let i=0;i<620;i++){
    const x=round(random()*480),y=154+round(random()*115)
    c.hline(x,y,2+(i*i%17),"pPuusbmmvbnct"[Math.floor((y-154)/9)])
  }
  for(let i=0;i<215;i++){
    const y=154+round(random()*115)
    const x=384+round(Math.sin(i*i)*(.36*(y-154)+12))
    c.hline(x-6,y,3+i*7%19,(y<183?"hGwg":y<228?"gfGP":"sPfu")[i%4])
  }
  for(let i=0;i<120;i++){
    const x=414+round(random()*71),y=155+round(random()*random()*58)
    c.hline(x,y,i%10+2,"vmbp"[i%4])
  }
  for(let i=0;i<86;i++){
    const y=200+round(random()*70)
    c.hline(36+round(random()*79),y,4+i%17,(y<215?"nkvb":"mbPp")[i%4])
  }
}

function yacht(c){
  c.line(80,39,80,180,"n",3)
  c.vline(81,40,140,"g")
  c.poly([79,42,67,40,56,44,46,42,59,50,69,47,79,50],"a")
  c.poly([79,42,67,40,56,44,46,42,59,47,69,44,79,46],"r")
  c.circ(80,39,2,"h")
  c.line(12,177,80,52,"d")
  c.line(80,56,151,172,"d")
  c.line(80,91,25,178,"a")
  // Wind fills both sails. Sewn panels follow the bowed leech.
  for(let y=52;y<=160;y++){
    const a=(y-52)/108
    const x=round(77-46*a-11*Math.sin(a*3.14)),w=78-x
    for(let i=0;i<w;i++){
      const z=i/w
      const panel=(y+round(3*Math.sin(z*3.14))+round(a*(1-z)*6))%19
      const key=z<.035?"w":z<.13?"p":z<.23?"f":z<.76?"G":z<.94?"h":"e"
      c.px(x+i,y,panel===0?"f":panel===1?"h":key)
    }
  }
  c.poly([31,160,78,160,78,169,54,166,41,164],"f")
  c.line(28,161,80,169,"n",2)
  c.line(29,160,79,168,"g")
  for(let y=64;y<166;y++){
    const a=(y-64)/102,x=round(84+54*a),w=round(42*a+14*Math.sin(Math.PI*a))
    for(let i=0;i<w;i++){
      const z=i/w
      const key=z<.07?"e":z<.26?"f":z<.55?"G":z<.92?"w":"h"
      c.px(x-i,y,(y+round(i*.26))%22===0?"e":key)
    }
  }
  c.poly([94,164,138,165,140,169,117,164,94,166],"g")
  c.line(51,169,80,96,"a")
  c.line(80,96,105,183,"a")
  c.hline(69,96,22,"n")
  c.line(19,171,16,184,"n")
  c.line(150,171,121,181,"k",2)
  c.poly([42,183,53,171,92,171,104,183],"n")
  c.rect(52,172,40,10,"e")
  for(let x=55;x<91;x+=9)c.rect(x,174,7,5,"t")
  c.rect(49,169,45,3,"k")
  c.hline(49,169,46,"h")
  for(let x=23;x<138;x+=12)c.vline(x,174+round(6*Math.sin((x-23)/36)),9,"n")
  c.wire(20,174,139,173,6,"v")
  c.poly([12,178,45,182,96,183,140,175,125,196,112,201,34,201,22,196],"k")
  c.poly([14,179,65,184,101,183,137,176,130,185,99,189,47,189,20,185],"a")
  c.poly([24,188,72,193,118,190,109,198,37,198],"t")
  c.wire(14,179,139,176,6,"G")
  c.wire(20,186,132,184,5,"g")
  for(let x=43;x<117;x+=13){
    c.circ(x,193,2,"k")
    c.hline(x-1,192,3,"g")
  }
  c.circ(33,183,6,"w")
  c.rect(27,181,13,4,"r")
  c.circ(33,183,3,"n")
  for(let i=0;i<40;i++)c.hline(5+i*23%131,198+i*3%7,3+i%9,"hlce"[i%4])
}

scene("scene",{w:480,h:270,bg:"s"},c=>{
  sky(c)
  shore(c)
  sea(c)
  yacht(c)
  const random=c.rng(31)
  for(let y=204;y<270;y++){
    const shift=round(6*Math.sin(y*.8)+5*random())
    for(let x=16;x<142;x+=3){
      const tone=c.key(x,400-y)
      if(random()<.56&&"kehnwatGT".includes(tone))
        c.hline(x+shift,y,round(2+random()*6),"knvTta".includes(tone)?"n":random()<.5?"u":"P")
    }
  }
  for(const [x,y] of [[375,169],[402,214],[363,194],[392,234],[123,202],[44,220]]){
    c.hline(x-3,y,7,"h")
    c.vline(x,y-2,5,"w")
  }
  for(const [x,y,r] of [[121,69,6],[154,55,4],[141,76,3],[341,94,4],[330,88,3]]){
    c.line(x-r,y-2,x,y+1,"n")
    c.line(x,y+1,x+r,y-3,"n")
  }
},glow("w",{r:9,strength:.36}))
