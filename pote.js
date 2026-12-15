// Superfície de revolução do pote. Raio, altura, linha da foto e material.
function createJar(texture, lid) {
  const profile = [
    [0,-1.32,0,2],[.87,-1.32,0,2],[.89,-1.34,0,2],[.94,-1.34,0,2],
    [.97,-1.31,532,2],[.98,-1.27,522,0],[1, .81,174,0],
    [1.03,.83,170,1],[1.03,1.06,133,0],[1.13,1.07,130,1],
    [1.14,1.085,127,1],[1.09,1.16,112,1],[1.08,1.21,103,1],
    [1.05,1.23,100,1],[1.035,1.30,87,1],[1.01,1.32,84,1],
    [.98,1.33,0,2],[.94,1.33,0,2],[.92,1.30,0,2],
    [.88,1.30,0,2],[.86,1.32,0,2],[0,1.32,0,2]
  ];
  const segments = 128;
  const mesh = [];
  for (let row=1;row<profile.length;row++) {
    const [r0,y0,v0] = profile[row-1], [r1,y1,v1,material] = profile[row];
    const len = Math.hypot(y1-y0,r1-r0);
    const ring = [];
    for (let i=0;i<=segments;i++) {
      const a = (i/segments-.5)*2*Math.PI;
      const s = Math.sin(a), c = Math.cos(a);
      // Projeção da foto frontal. A parte posterior é uma aproximação sem rótulo.
      const back = Math.abs(a)>1.32 && material===0;
      const sample = back ? Math.cos((Math.abs(a)-1.32)*3.45)*.91 : s;
      for (const [r,y,v] of [[r0,y0,v0],[r1,y1,v1]]) {
        ring.push({x:r*s,y,z:r*c,nx:s*(y1-y0)/len,ny:(r0-r1)/len,nz:c*(y1-y0)/len,
          u:material===2 ? .5+.49*r*s : .5+sample*r*.410,
          v:material===2 ? .5+.49*r*c : v/600,back,material});
      }
    }
    mesh.push(ring);
  }

  // Tamponamento de profundidade por pixel para ocultar as faces traseiras.
  let depth;
  return function render(frame,yaw,pitch) {
    const pixels=frame.data, size=frame.width;
    if (depth?.length!==size*size) depth=new Float32Array(size*size);
    depth.fill(-10);
    pixels.fill(0);
    const ca=Math.cos(yaw), sa=Math.sin(yaw), cb=Math.cos(pitch), sb=Math.sin(pitch);
    for (const ring of mesh) {
      for (const p of ring) {
        const z=p.z*ca-p.x*sa;
        p.X=size*(.5+.286*(p.x*ca+p.z*sa));
        p.Y=size*(.5-.286*(p.y*cb-z*sb));
        p.Z=p.y*sb+z*cb;
        const nx=p.nx*ca+p.nz*sa, nz=p.nz*ca-p.nx*sa;
        const ny=p.ny*cb-nz*sb, facing=p.ny*sb+nz*cb;
        p.light=.70+.36*Math.max(0,-.38*nx+.55*ny+.78*facing);
        const glint=Math.max(0,1-Math.abs(nx+.62)*10)**3;
        p.shine=(glint*47+20*(1-Math.abs(facing))**3)*(p.material===1?1.8:1);
      }
      for (let i=2;i<ring.length;i+=2) {
        triangle(ring[i-2],ring[i-1],ring[i]);
        triangle(ring[i],ring[i-1],ring[i+1]);
      }
    }
    function triangle(a,b,c) {
      const dx=b.X-a.X, dy=b.Y-a.Y, ex=c.X-a.X, ey=c.Y-a.Y;
      const area=dx*ey-dy*ex;
      if (area<.00001) return;
      const left=Math.ceil(Math.min(a.X,b.X,c.X)),right=Math.floor(Math.max(a.X,b.X,c.X));
      const top=Math.ceil(Math.min(a.Y,b.Y,c.Y)),bottom=Math.floor(Math.max(a.Y,b.Y,c.Y));
      const map=a.material===2 ? lid : texture;
      const data=map.data;
      for(let y=top;y<=bottom;y++){
        let u=((left-a.X)*ey-(y-a.Y)*ex)/area;
        let v=((y-a.Y)*dx-(left-a.X)*dy)/area;
        for(let x=left;x<=right;x++,u+=ey/area,v-=dy/area){
          const w=1-u-v;
          if(u<-.00001||v<-.00001||w<-.00001)continue;
          const j=y*size+x, z=w*a.Z+u*b.Z+v*c.Z;
          if(z<=depth[j])continue;
          depth[j]=z;
          let tx=w*a.u+u*b.u+v*c.u;
          let ty=w*a.v+u*b.v+v*c.v;
          if(a.back) {
            // Amostras do doce acima do rótulo, sem replicar textos.
            const fraction = Math.abs((ty*4.8)%2-1);
            ty=.299+fraction*.128;
            if(Math.abs(tx-.5)<.134) tx=.37+Math.abs(tx-.5)*.56;
          }
          const src=4*((tx*map.width|0)+(ty*map.height|0)*map.width);
          const light=w*a.light+u*b.light+v*c.light;
          const spec=w*a.shine+u*b.shine+v*c.shine;
          const k=j*4;
          for(let ch=0;ch<3;ch++){
            const color=a.material===2 && a.y<0 ? 211 : data[src+3]<120 ? 215 : data[src+ch];
            pixels[k+ch]=color*light+spec;
          }
          pixels[k+3]=255;
        }
      }
    }
  };
}

// O canvas só substitui a foto depois que a primeira renderização funciona.
async function initJar() {
  const canvas=document.querySelector('#jar');
  const scene=canvas.closest('.scene');
  const photo=new Image();
  photo.src='assets/amendoleite-recorte.webp';
  await photo.decode();
  const source=document.createElement('canvas');
  source.width=photo.naturalWidth;
  source.height=photo.naturalHeight;
  const brush=source.getContext('2d',{willReadFrequently:true});
  brush.drawImage(photo,0,0);
  const texture=brush.getImageData(0,0,source.width,source.height);
  source.width=source.height=512;
  const gradient=brush.createRadialGradient(175,125,0,260,250,265);
  gradient.addColorStop(0,'#faf9f6');
  gradient.addColorStop(.85,'#dfdfe3');
  gradient.addColorStop(1,'#b6b5c2');
  brush.fillStyle=gradient;
  brush.fillRect(0,0,512,512);
  const render=createJar(texture,brush.getImageData(0,0,512,512));
  const ctx=canvas.getContext('2d');
  const still=ctx.createImageData(840,840);
  const resolution=matchMedia('(pointer:coarse)').matches?320:440;
  const moving=ctx.createImageData(resolution,resolution);
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  let yaw=0,pitch=.32,animation,drag,drawRequest;
  function paint(frame) {
    if(canvas.width!==frame.width)canvas.width=canvas.height=frame.width;
    render(frame,yaw,pitch);
    ctx.putImageData(frame,0,0);
  }
  function stop() {
    cancelAnimationFrame(animation);
    cancelAnimationFrame(drawRequest);
    drawRequest=null;
  }
  function spin(intro=false) {
    stop();
    const from=intro ? -1.65 : yaw;
    const to=intro ? 0 : yaw+2*Math.PI;
    const initialPitch=intro ? .88 : pitch;
    const start=performance.now();
    function tick(now) {
      const t=Math.min(1,Math.max(0,(now-start)/(intro?1500:3000)));
      const f=intro ? 1-(1-t)**3 : t*t*(3-2*t);
      yaw=from+(to-from)*f;
      pitch=initialPitch+(.32-initialPitch)*f;
      paint(t===1?still:moving);
      if(t<1)animation=requestAnimationFrame(tick);
    }
    animation=requestAnimationFrame(tick);
  }
  function reset() {
    stop();
    yaw=0;
    pitch=.32;
    paint(still);
  }
  const tilt=value=>Math.max(-Math.PI/2,Math.min(Math.PI/2,value));
  canvas.onpointerdown=e=>{
    if(!e.isPrimary || e.button!==0)return;
    stop();
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,yaw,pitch,id:e.pointerId};
  };
  canvas.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    const scale=2*Math.PI/canvas.clientWidth;
    yaw=drag.yaw+(e.clientX-drag.x)*scale;
    pitch=tilt(drag.pitch+(e.clientY-drag.y)*scale*.65);
    if(!drawRequest)drawRequest=requestAnimationFrame(()=>{
      paint(moving);
      drawRequest=null;
    });
  };
  canvas.onlostpointercapture=e=>{
    if(drag?.id!==e.pointerId)return;
    stop();
    drag=null;
    paint(still);
  };
  canvas.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(e.key))return;
    e.preventDefault();
    e.stopPropagation();
    stop();
    if(e.key==='Home')return reset();
    if(e.key==='ArrowLeft')yaw-=Math.PI/8;
    if(e.key==='ArrowRight')yaw+=Math.PI/8;
    if(e.key==='ArrowUp')pitch=tilt(pitch+.25);
    if(e.key==='ArrowDown')pitch=tilt(pitch-.25);
    paint(still);
  };
  document.querySelector('#spinJar').onclick=()=>{
    if(!reduce.matches)return spin();
    stop();
    yaw+=Math.PI/2;
    paint(still);
  };
  document.querySelector('#resetJar').onclick=reset;
  const tools=document.querySelector('.jar-tools');
  function syncJar() {
    const active=scene.querySelector('.pack').dataset.details==='amendoleite';
    stop();
    scene.classList.toggle('has-jar',active);
    canvas.hidden=tools.hidden=!active;
    if(active){
      reset();
      if(!reduce.matches)spin(true);
    }
  }
  new MutationObserver(syncJar).observe(scene.querySelector('.pack'),{attributes:true,attributeFilter:['data-details']});
  syncJar();
}
