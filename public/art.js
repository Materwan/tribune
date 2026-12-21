const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('')
const rect=(x,y,w,h,fill='currentColor')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+fill+'"/>'
const line=(d,w=1,color='currentColor')=>'<path d="'+d+'" stroke="'+color+'" stroke-width="'+w+'" fill="none"/>'
const shape=(d,fill='currentColor')=>'<path d="'+d+'" fill="'+fill+'"/>'
const circle=(x,y,r,f)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+f+'"/>'
const palettes=[['#214c9a','#c4dcfa','#fff7db'],['#95492f','#ffd5bd','#fff2da'],['#286354','#c3e1cf','#fff5d5'],['#744886','#e4d6ef','#ffefe0']]
export function art(n){
 const [ink,paper,light]=palettes[n], hatch='url(#h'+n+')'
 let scene=''
 if(n===0){
   const tower=(x,y,s)=>'<g transform="translate('+x+' '+y+') scale('+s+')">'+
    shape('M-25 0Q-48 -8 -33 -14Q-41 -27 -22 -26Q-11 -39 7 -33Q23 -51 60 -48L105 -48Q101 -32 75 -33Q67 -21 44 -24Q38 -14 22 -16Q12 -7 25 0Z',light)+
    shape('M-26 0H26Q19 37 44 89H-44Q-21 39 -26 0Z')+
    shape('M-24 2H8Q5 43 14 85H-42Q-19 38 -24 2Z',paper)+
    repeat(14,i=>line('M'+(-24+i*2.7)+' 3Q'+(-20+i*2.3)+' 43 '+(-42+i*4.8)+' 86',.55+i*.08))+
    rect(-27,-2,54,4)+'</g>'
   scene=circle(46,45,24,light)+tower(167,57,.67)+tower(95,40,1)+
    repeat(3,i=>'<g transform="translate('+(15+i*19)+' '+(75-i*6)+') scale(.63)">'+line('M0 56L8 0L16 56M3 25H13M4 23L14 44H2L12 23M-4 14H20M0 7H16',1.8)+'</g>')+
    shape('M0 102Q85 119 161 100T260 98V135H0Z')+repeat(8,i=>line('M0 '+(107+i*4)+'Q100 '+(125+i*2)+' 255 '+(96+i*5),.7,paper))
 } else if(n===1){
   scene=circle(180,45,32,light)+line('M120 45V8',1.5)+shape('M121 8C130 4 137 15 150 8V21C137 29 131 18 121 22Z')+
   rect(32,66,176,69)+repeat(9,i=>rect(43+i*18,64,11,60,paper)+rect(46+i*18,66,6,56,hatch)+rect(41+i*18,68,15,4,light)+rect(41+i*18,112,15,5,light))+
   rect(27,57,186,10)+rect(29,60,182,2,light)+shape('M20 58L120 25L220 58Z')+shape('M32 56L120 28L208 56Z',light)+shape('M43 54L120 31L197 54Z',hatch)+
   repeat(5,i=>rect(30-i*5,120+i*4,180+i*10,1.5,paper))+
   repeat(2,i=>'<g transform="translate('+(i*240)+' 0) scale('+(i?-1:1)+' 1)">'+repeat(12,j=>circle(4+Math.sin(j)*13,88+j*4,12+j%4,ink))+'</g>')
 } else if(n===2){
   scene=circle(66,41,26,light)+repeat(9,i=>{
     const h=[60,45,75,60,96,55,80,67,48][i],x=i*30-12,y=130-h
     return rect(x,y,30,h)+rect(x+4,y-7,4,7)+shape('M'+x+' '+y+'l19 -10v'+(h+10)+'h-19Z',paper)+rect(x+19,y-10,11,h+10)+rect(x+20,y-9,9,h,hatch)+line('M'+x+' '+y+'l19 -10h11',2)+repeat(Math.floor(h/13),j=>rect(x+3,y+4+j*13,4,7)+rect(x+11,y+j*13,4,7)+rect(x+22,y+j*13,4,6,paper))
   })+repeat(18,i=>circle(i*15,126+5*Math.sin(i),8+i%6,ink))
 } else {
   const coin=(x,y,r)=>circle(x,y,r,ink)+circle(x,y,r-2,light)+circle(x,y,r-4,ink)+circle(x,y,r-5,paper)+'<text x="'+x+'" y="'+(y+r*.4)+'" font-size="'+r*1.25+'" text-anchor="middle" font-family="Georgia" font-weight="bold">€</text>'
   scene=repeat(17,i=>line('M120 100L'+(i*28-104)+' 0',.6))+circle(120,84,55,light)+coin(120,61,40)+repeat(3,i=>repeat([5,3,7][i],j=>{
     const x=18+i*72,y=121-j*8
     return rect(x,y,60,9)+rect(x+2,y,39,7,paper)+rect(x+3,y,44,7,hatch)+'<ellipse cx="'+(x+30)+'" cy="'+y+'" rx="30" ry="5" stroke="currentColor" stroke-width="2" fill="'+paper+'"/>'
   }))
 }
 return '<svg class="art" viewBox="0 0 240 130" aria-hidden="true" color="'+ink+'" fill="'+ink+'"><defs><pattern id="h'+n+'" patternUnits="userSpaceOnUse" width="3" height="3">'+rect(0,0,3,3,paper)+line('M0 3L3 0',1.2)+'</pattern><pattern id="d'+n+'" patternUnits="userSpaceOnUse" width="3" height="3">'+circle(1,1,.48,ink)+'</pattern></defs>'+rect(0,0,240,130,paper)+scene+rect(0,0,240,130,'url(#d'+n+')')+'</svg>'
}
