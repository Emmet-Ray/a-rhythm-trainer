pal({
  k:"#17152b",n:"#281d34",v:"#40243a",d:"#5d2d3d",D:"#743a42",r:"#9d4644",R:"#c35642",
  o:"#f87b43",f:"#ffa650",g:"#ffcd75",G:"#ffe4a0",w:"#fff3cc",a:"#b96b55",h:"#f19e74",
  T:"#19303a",t:"#195052",l:"#207269",L:"#4c9a76",m:"#90bb7c",M:"#abd49c",
  b:"#332e49",B:"#3f3753",u:"#4b415e",U:"#574863",p:"#67506b",P:"#785971",
  s:"#895f78",S:"#966478",c:"#ad7181",C:"#db8991",y:"#f6b18b"
})
const round=Math.round
function street(c){
  c.grad(0,0,480,164,"pSsccCyy","v",.3)
  // Sunset in the narrow gap between apartment buildings.
  for(let i=0;i<24;i++){
    const x=105+13*i,y=54+i*19%28
    c.rect(x,y,16,130,"S")
    c.rect(x+2,y-6,5,6,"S")
    for(let j=0;j<4;j++)c.rect(x+4,y+7+j*12,4,6,"c")
  }
  for(const [x,y,width] of [[91,58,103],[188,85,38],[253,93,69],[311,66,71],[341,42,80]]){
    c.rect(x,y,width,169-y,"U")
    c.rect(x+3,y+4,width-6,161-y,"p")
    c.rect(x-2,y,width+4,4,"u")
    c.rect(x+width-12,y-16,7,16,"U")
    for(let j=y+10;j<139;j+=22){
      for(let i=x+7;i<x+width-7;i+=15){
        c.rect(i,j,9,14,"U")
        c.rect(i+1,j+2,6,10,(i+j)%3?"P":"s")
        c.vline(i+4,j+2,10,"U")
        c.hline(i-1,j+14,11,"U")
      }
    }
    c.rect(x,145,width,22,"u")
    c.rect(x,142,width,3,"P")
    for(let i=x+4;i<x+width-8;i+=12)c.rect(i,149,10,16,"U")
  }
  for(const x of [232,286,181]){
    c.rect(x,131,3,39,"u")
    for(let i=0;i<9;i++)c.circ(x+round(14*Math.sin(i*4)),134+i*7%15,9,"U")
  }
  c.rect(0,167,480,40,"B")
  c.hline(0,170,480,"U")
  for(let i=0;i<36;i++)c.hline(130+i*29%250,173+i*17%21,5+i%15,"u")
  for(const x of [156,301]){
    c.vline(x,131,37,"B")
    c.rect(x-3,164,7,4,"B")
    c.rect(x-4,128,9,10,"B")
    c.rect(x-3,129,7,7,x===156?"c":"s")
    c.vline(x,129,7,"B")
    c.poly([x-6,128,x,123,x+6,128],"B")
  }
  for(const x of [161,182]){
    c.ring(x,168,8,"b")
    c.line(x,168,172,164,"b")
    c.line(x,168,x-5,154,"b")
  }
  c.line(157,157,178,158,"b")
  c.hline(152,153,7,"b")
  c.line(175,151,181,150,"b")
  c.line(176,151,178,159,"b")
  c.line(178,158,171,164,"b")
  c.wire(126,48,372,38,32,"p")
  c.wire(126,47,372,31,26,"p")
}

function shelves(c){
  c.rect(0,0,144,194,"k")
  c.grad(0,47,133,130,"dDrrRrof","v",.38)
  for(const y of [94,132]){
    for(let i=0;i<10;i++){
      const x=2+i*13,height=12+i*5%13
      if(i%3===0){
        c.rect(x,y-13,11,13,"v")
        c.rect(x+1,y-11,9,10,"a")
        c.rect(x,y-15,11,3,"n")
        c.rect(x+3,y-9,5,5,"g")
      }else{
        const key="tvdT"[i%4]
        c.rect(x,y-height,9,height,key)
        c.rect(x+2,y-height-8,5,9,key)
        c.rect(x+2,y-height-9,5,3,"o")
        c.vline(x+7,y-height+2,height-4,"h")
        c.rect(x+1,y-9,7,6,i%2?"f":"l")
        c.hline(x+2,y-6,4,"n")
      }
    }
    c.rect(0,y,132,7,"v")
    c.hline(0,y,132,"h")
    c.hline(0,y+7,132,"f")
  }
  for(const x of [13,120,134,349,364]){
    c.rect(x,0,9,198,"k")
    c.rect(x+1,0,3,194,"D")
    c.vline(x+6,0,194,"a")
  }
  c.rect(0,42,370,12,"n")
  c.hline(0,53,363,"R")
  for(let i=0;i<20;i++){
    const x=i*19-4
    c.rect(x,0,19,29,i%2?"d":"r")
    c.ellipse(x+9,29,9,8,i%2?"d":"r")
    c.rect(x+1,0,4,28,i%2?"D":"R")
    c.hline(x,26,19,"v")
    c.hline(x,27,19,"a")
    c.hline(x+4,35,11,i%2?"a":"h")
  }
}

function lamp(c,x,y){
  c.rect(x-1,0,3,y-11,"k")
  c.rect(x-5,y-20,11,11,"n")
  c.hline(x-4,y-18,9,"o")
  c.ellipse(x,y+3,10,8,"w")
  c.poly([x-23,y+4,x-9,y-14,x+10,y-14,x+23,y+4],"k")
  c.poly([x-19,y,x-7,y-13,x+4,y-13,x+8,y],"t")
  c.line(x-18,y,x-7,y-12,"L")
  c.rect(x-24,y+1,48,5,"v")
  c.hline(x-23,y+2,46,"o")
  c.hline(x-21,y+6,42,"G")
}

function listeningCorner(c){
  c.rect(373,0,107,202,"v")
  for(let j=0;j<20;j++)for(let i=0;i<6;i++){
    const x=375+i*21-(j%2)*10
    c.rect(x,j*10,19,8,"dDDdr"[((i+3)*7+j*3)%5])
    c.hline(x+2,j*10,13,"D")
  }
  c.rect(384,41,80,88,"n")
  c.rect(387,44,74,82,"a")
  c.rect(389,46,70,78,"g")
  c.rect(392,49,64,72,"R")
  c.circ(424,84,29,"k")
  for(const r of [26,23,20,16,13])c.ring(424,84,r,"b")
  c.poly([397,78,405,64,416,74,412,81],"u")
  c.poly([435,87,450,92,443,103,432,95],"u")
  c.circ(424,84,10,"o")
  c.circ(424,84,7,"f")
  c.circ(424,84,2,"v")
  c.rect(375,182,105,14,"k")
  for(let x=380;x<454;x+=4){
    const h=24+x*3%17
    c.line(x,181,x+5,181-h,"ltaDog"[x%5],3)
    c.hline(x+3,187-h,3,"G")
  }
  c.rect(410,156,50,27,"n")
  c.rect(412,158,46,22,"a")
  c.rect(415,160,25,18,"v")
  for(let x=417;x<440;x+=3)c.vline(x,161,16,"d")
  c.rect(443,161,12,5,"g")
  c.vline(450,161,5,"R")
  for(const x of [446,453])c.circ(x,173,3,"k")
}

function leaves(c,x,y){
  for(let i=0;i<13;i++){
    const dx=round(32*Math.sin(i*2.3)),dy=-16-i*13%37
    c.line(x,y,x+dx,y+dy,"T",2)
    c.poly([x+dx,y+dy,x+dx-7,y+dy-7,x+dx+round(dx*.4),y+dy-18,x+dx+7,y+dy-9],"TtlL"[i%4])
    c.line(x+dx,y+dy,x+dx+round(dx*.4),y+dy-16,i%2?"L":"m")
  }
  c.poly([x-19,y,x+19,y,x+13,y+28,x-12,y+28],"d")
  c.poly([x-19,y,x+7,y,x+4,y+28,x-12,y+28],"R")
  c.rect(x-20,y,40,6,"r")
  c.hline(x-19,y,39,"h")
}

function latte(c){
  c.ellipse(86,227,72,10,"k")
  c.ellipse(79,220,66,13,"d")
  c.ellipse(79,218,66,12,"a")
  c.ellipse(79,216,66,11,"G")
  c.ellipse(79,216,57,9,"h")
  c.ellipse(79,216,43,6,"D")
  for(const [rx,ry,key] of [[22,17,"d"],[21,16,"g"],[19,14,"G"],[15,10,"D"],[14,9,"n"]])
    c.ellipse(119,183,rx,ry,key)
  for(let j=0;j<52;j++){
    const width=round(44*Math.sqrt(1-(j/57)**2))
    for(let i=-width;i<=width;i++){
      const f=i/width
      const key=f<-.93?"g":f<-.73?"h":f<-.52?"G":f<.28?"w":f<.57?"G":f<.85?"h":"a"
      c.px(78+i,164+j,j+f*f*6>47?"a":key)
    }
  }
  c.ellipse(78,215,21,4,"h")
  c.ellipse(78,164,45,16,"a")
  c.ellipse(78,163,45,15,"w")
  c.ellipse(78,163,41,13,"D")
  c.ellipse(78,165,39,11,"r")
  c.ellipse(78,166,34,9,"a")
  for(let j=0;j<5;j++){
    for(const side of [-1,1]){
      c.ellipse(78+side*(15-j*3),159+3*j,9-2*j,1,"G")
      c.line(78+side*(18-j*3),159+3*j,78,163+3*j,"w")
    }
  }
  c.ellipse(78,160,6,2,"w")
  c.line(78,159,78,173,"w")
  c.wire(39,190,117,190,10,"t")
  c.wire(40,193,116,193,10,"l")
  c.wire(42,196,114,196,10,"t")
  for(let i=0;i<3;i++)for(let j=0;j<31+i*4;j++){
    const x=58+i*18+round(4*Math.sin(j*.24+i*3))
    c.hline(x,144-j,j<14?3:2,j<18?"G":"h")
  }
}

scene("scene",{w:480,h:270,bg:"n"},c=>{
  street(c)
  shelves(c)
  listeningCorner(c)
  lamp(c,95,64)
  lamp(c,332,49)
  c.rect(0,193,480,77,"v")
  c.grad(0,194,480,76,"Dddvvn","v",.16)
  for(let i=0;i<155;i++)c.hline(i*67%480,196+i*29%73,3+i*13%29,"Ddv"[i%3])
  for(const y of [195,213,242,264]){
    c.rect(0,y,480,2,"n")
    c.hline(0,y+2,480,"D")
  }
  leaves(c,9,171)
  leaves(c,466,180)
  // Hardbound books set down beside the last cup of the evening.
  for(const [x,y,key,edge] of [[355,236,"d","r"],[339,223,"T","l"]]){
    c.poly([x,y,x+89,y,x+109,y-20,x+19,y-20],key)
    c.rect(x,y,91,12,key)
    c.rect(x+5,y+2,84,8,"a")
    c.hline(x+8,y+3,80,"h")
    c.hline(x+19,y+7,70,"D")
    c.poly([x+90,y,x+109,y-20,x+109,y-8,x+90,y+12],"k")
    c.hline(x,y,90,edge)
    c.line(x,y,x+19,y-20,edge)
  }
  c.poly([365,227,373,227,368,244,365,241,360,244],"R")
  c.poly([379,214,390,208,407,208,397,214],"l")
  c.hline(375,216,21,"m")
  for(const [x,y] of [[149,227],[168,232],[161,214],[177,221],[112,248],[126,246],[143,251]]){
    c.ellipse(x+2,y+3,7,3,"k")
    c.ellipse(x,y,6,4,"n")
    c.ellipse(x-1,y-1,5,3,"D")
    c.line(x-4,y+1,x+3,y-2,"n")
    c.hline(x-3,y-3,3,"a")
  }
  latte(c)
},glow("w",{r:8,strength:.26}),glow("g",{r:6,strength:.32}))
