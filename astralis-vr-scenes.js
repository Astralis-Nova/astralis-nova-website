import {buildSaguaros} from './astralis-vr-toon.js?v=036.1.100';
import {regionFor,canWalkRegion} from './astralis-vr-worlds.js?v=032.2';

// Scene adapters own content and GPU resources. Holodeck owns the XR session,
// camera, locomotion and Nova, so travel never replaces the document/session.
export function createSpatialWorld(T,world,loader=new T.TextureLoader(), wildlifeCall=null) {
  if(!['rainbow','fathers','wild','emerald','first','scripture','faith'].includes(world.id)) throw new Error('No spatial adapter for '+world.id);
  const group=new T.Group(),regions=[],motions=[],textures=new Set(),assets=new Map();
  group.name=world.name;let current=0,disposed=false;
  const pose=new T.Object3D();
  function material(color,extra={}) {return new T.MeshStandardMaterial({color,roughness:.94,...extra});}
  function mesh(parent,geometry,mat,x=0,y=0,z=0) {
    const result=new T.Mesh(geometry,mat);result.position.set(x,y,z);parent.add(result);return result;
  }
  function box(parent,w,h,d,mat,x=0,y=0,z=0) {return mesh(parent,new T.BoxGeometry(w,h,d),mat,x,y,z);}
  function texture(url,onReady=()=>{}) {
    const existing=assets.get(url);
    if(existing){
      if(existing.ready)queueMicrotask(()=>{if(!disposed)onReady(existing.texture);});
      else existing.callbacks.push(onReady);
      return existing.texture;
    }
    const entry={ready:false,texture:null,callbacks:[onReady]};assets.set(url,entry);
    const tex=loader.load(url,loaded=>{
      if(disposed){loaded.dispose();return;}
      loaded.colorSpace=T.SRGBColorSpace;entry.ready=true;
      for(const callback of entry.callbacks)callback(loaded);entry.callbacks.length=0;
    },undefined,()=>console.warn('VR source asset unavailable',url));
    tex.colorSpace=T.SRGBColorSpace;entry.texture=tex;textures.add(tex);return tex;
  }
  function instances(parent,geometry,mat,count,place) {
    const batch=new T.InstancedMesh(geometry,mat,count);parent.add(batch);
    for(let i=0;i<count;i++) {
      pose.position.set(0,0,0);pose.rotation.set(0,0,0);pose.scale.set(1,1,1);
      place(pose,i);pose.updateMatrix();batch.setMatrixAt(i,pose.matrix);
    }
    batch.computeBoundingSphere();return batch;
  }
  function photo(parent,url,width,height,x,y,z) {
    const mat=new T.MeshBasicMaterial({color:0xffffff,side:T.DoubleSide});
    const picture=mesh(parent,new T.PlaneGeometry(width,height),mat,x,y,z);
    picture.visible=false;picture.userData.sourceAsset=url;
    mat.map=texture(url,()=>{mat.needsUpdate=true;picture.visible=true;});
    return picture;
  }
  function projectedScenery(parent,url) {
    // Hand-authored depth bands preserve the original image's projection from
    // the initial overlook. This is limited image relief, not recovered hidden geometry.
    const geometry=new T.PlaneGeometry(138,92,96,64),p=geometry.attributes.position,uv=geometry.attributes.uv;
    for(let i=0;i<p.count;i++) {
      const u=uv.getX(i),v=uv.getY(i),distance=75+70*Math.min(1,Math.max(0,(v-.4)/.35));
      p.setXYZ(i,(u-.5)*138*distance/100,1.65+(v-.5)*92*distance/100,8-distance);
    }
    geometry.computeVertexNormals();
    const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{art:{value:null}},
      vertexShader:'varying vec2 vUV;void main(){vUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`uniform sampler2D art;varying vec2 vUV;
        void main(){vec4 c=texture2D(art,vUV);float edge=smoothstep(0.,.035,vUV.x)*(1.-smoothstep(.965,1.,vUV.x));
        gl_FragColor=vec4(c.rgb,c.a*edge*smoothstep(.40,.485,vUV.y));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`
    });
    const landscape=mesh(parent,geometry,mat);landscape.visible=false;landscape.userData.sourceAsset=url;
    mat.uniforms.art.value=texture(url,()=>landscape.visible=true);return landscape;
  }
  function sky(parent,top,horizon) {
    const dome=mesh(parent,new T.SphereGeometry(140,24,16),new T.ShaderMaterial({
      side:T.BackSide,depthWrite:false,
      uniforms:{top:{value:new T.Color(top)},horizon:{value:new T.Color(horizon)}},
      vertexShader:'varying vec3 vDirection;void main(){vDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`uniform vec3 top;uniform vec3 horizon;varying vec3 vDirection;
        void main(){float h=max(0.,normalize(vDirection).y);vec3 color=mix(horizon,top,pow(h,.55));
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`
    }));
    dome.renderOrder=5;
  }
  function ground(parent,color,roughness=.2,wash=false) {
    const geo=new T.PlaneGeometry(120,120,wash?240:64,wash?160:64);geo.rotateX(-Math.PI/2);
    const p=geo.attributes.position,colors=[];
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i),z=p.getZ(i),edge=Math.min(1,Math.max(0,(Math.abs(x)-4)/7));
      p.setY(i,wash?washHeight(x,z):-.06+edge*roughness*(Math.sin(x*.7+z*.28)+.5*Math.cos(z*.8)));
      const value=.76+.14*Math.sin(x*3.17+z*4.1)*Math.cos(x*.71-z*2.3);
      colors.push(value,value,value);
    }
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
    return mesh(parent,geo,material(color,{vertexColors:true}));
  }
  function mountains(parent,color) {
    instances(parent,new T.IcosahedronGeometry(1,2),material(color),24,(p,i)=>{
      const a=i*Math.PI/12,r=48+i%4*8;p.position.set(Math.cos(a)*r,-2,Math.sin(a)*r);
      p.rotation.set(.1*i,i*.9,.2);p.scale.set(9+i%4*2,5+i%5*2,7+i%3*2);
    });
  }
  function trees(parent) {
    const locations=Array.from({length:36},(_,i)=>{
      const a=i*2.39996,r=12+i%6*4;return [Math.cos(a)*r,Math.sin(a)*r,2.7+i%4*.65];
    });
    instances(parent,new T.CylinderGeometry(.12,.22,1,7),material(0x65513f),36,(p,i)=>{
      const [x,z,h]=locations[i];p.position.set(x,h*.5,z);p.scale.y=h;
    });
    instances(parent,new T.IcosahedronGeometry(1,2),material(0x517456),72,(p,i)=>{
      const [x,z,h]=locations[i>>1];p.position.set(x+(i%2?-.5:.5),h+.55,z);p.scale.set(1.6,1.4,1.4);
    });
  }
  function flowers(parent) {
    const flowers=instances(parent,new T.IcosahedronGeometry(.12,1),material(0xffffff),170,(p,i)=>{
      const x=Math.sin(i*6.18)*(8+i%7*1.3),z=Math.cos(i*4.16)*(8+i%5*1.5);
      p.position.set(x,.25+i%3*.08,z);p.scale.set(1,.55,1);
    });
    [0xffd3e5,0xddc1ff,0xffe2a4].forEach((color,k)=>{
      for(let i=k;i<170;i+=3)flowers.setColorAt(i,new T.Color(color));
    });
  }
  function water(parent,width,depth,x,y,z,color=0x16465a,reflection=null) {
    const geo=new T.PlaneGeometry(width,depth,width>100?112:48,depth>100?112:48);geo.rotateX(-Math.PI/2);
    const mat=new T.ShaderMaterial({uniforms:{time:{value:0},base:{value:new T.Color(color)},
      hasArk:{value:!!reflection},arkImage:{value:reflection?texture('/assets/rainbow-promise/timber-ark.webp'):null},
      arkCenter:{value:new T.Vector2(reflection?.x||0,reflection?.z||0)},arkWidth:{value:reflection?.width||26}},
      vertexShader:`uniform float time;varying vec3 vWorld;varying vec3 vSurfaceNormal;
      void main(){vec3 p=position;float a=p.x*.38+p.z*.19+time*.7,b=p.z*.58-p.x*.27-time*.54;
      p.y+=.13*sin(a)+.065*sin(b);vSurfaceNormal=normalize(vec3(-.049*cos(a)+.018*cos(b),1.,-.025*cos(a)-.038*cos(b)));
      vWorld=(modelMatrix*vec4(p,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
      fragmentShader:`uniform vec3 base;uniform float time;uniform bool hasArk;uniform sampler2D arkImage;
      uniform vec2 arkCenter;uniform float arkWidth;varying vec3 vWorld;varying vec3 vSurfaceNormal;
      void main(){vec3 view=normalize(cameraPosition-vWorld),n=normalize(vSurfaceNormal);
      float fine=sin(vWorld.x*6.3+vWorld.z*3.1+time*1.7)*cos(vWorld.z*8.7-time*1.2);
      n=normalize(n+vec3(fine*.075,0.,sin(vWorld.z*7.2-vWorld.x*4.1+time)*.07));
      float fresnel=pow(1.-max(0.,dot(n,view)),3.);vec3 light=normalize(vec3(.72,.42,-.35)),halfLight=normalize(view+light);
      float glint=pow(max(0.,dot(n,halfLight)),85.);vec3 color=mix(base,vec3(.35,.43,.48),fresnel*.76)+glint*vec3(.75,.55,.3);
      if(hasArk){vec2 reflected=vec2((vWorld.x-arkCenter.x)/arkWidth+.5+(fine*.008),(vWorld.z-arkCenter.y)/15.);
        if(reflected.x>0.&&reflected.x<1.&&reflected.y>0.&&reflected.y<1.){
          vec4 ship=texture2D(arkImage,reflected);color=mix(color,ship.rgb*.45,ship.a*.36*(1.-reflected.y));}}
      float distanceToEye=length(vWorld.xz-cameraPosition.xz);color=mix(color,vec3(.35,.41,.45),smoothstep(65.,160.,distanceToEye)*.55);
      gl_FragColor=vec4(color,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`
    });
    const result=mesh(parent,geo,mat,x,y,z);motions.push({parent,tick:t=>mat.uniforms.time.value=t});return result;
  }
  function rainbow(parent) {
    const colors=[0xf48e93,0xf4b581,0xf5dfa4,0xaad9af,0x94c7ec,0xada6de,0xd1b2df];
    for(let i=0;i<7;i++) {
      const arc=mesh(parent,new T.TorusGeometry(28-i*.55,.28,5,96,Math.PI),
        new T.MeshBasicMaterial({color:colors[i],transparent:true,opacity:.3,depthWrite:false}),0,1,-48);
      arc.rotation.z=.06;
    }
  }
  function birds(parent) {
    const birds=[];
    for(let i=0;i<5;i++) {
      const mat=new T.SpriteMaterial({color:0xffffff,transparent:true,depthWrite:false,alphaTest:.025});
      const bird=new T.Sprite(mat);bird.visible=false;parent.add(bird);
      const path='/assets/rainbow-promise/'+(i===0?'raven':'dove')+'-flight-cycle.webp';
      const source=texture(path,()=>{mat.map.repeat.set(1/3,1/2);mat.map.needsUpdate=true;mat.needsUpdate=true;bird.visible=true;});
      mat.map=source.clone();textures.add(mat.map);
      bird.userData.sourceAsset=path;birds.push(bird);
    }
    motions.push({parent,tick:t=>birds.forEach((bird,i)=>{
      const a=t*(.07+i*.009)+i*1.8,r=11+i*3;
      bird.position.set(Math.cos(a)*r,5+i*.7+Math.sin(a*2)*1.4,Math.sin(a)*r);
      bird.scale.set(1.7,1.7,1);bird.material.rotation=Math.sin(a)*.15;
      const frame=Math.floor(t*(i===0?7:9)+i)%6;
      const flip=Math.sin(a)>0?-1:1;
      bird.material.map.repeat.set(flip/3,1/2);
      bird.material.map.offset.set((frame%3+(flip<0?1:0))/3,1-(Math.floor(frame/3)+1)/2);
    })});
  }
  function wood() {
    const canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#805736';ctx.fillRect(0,0,256,256);
    for(let i=0;i<256;i++) {
      ctx.strokeStyle=i%20===0?'#382719':i%3===0?'#996d46':'#705035';ctx.lineWidth=i%20===0?2:.5;
      ctx.beginPath();ctx.moveTo(0,i);for(let x=0;x<=256;x+=8)ctx.lineTo(x,i+Math.sin(x*.025+i*7)*.8);ctx.stroke();
    }
    const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;
    tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(3,8);textures.add(tex);
    return material(0xffffff,{map:tex,bumpMap:tex,bumpScale:.025});
  }
  function ark(parent,relief=true) {
    const timber=wood(),dark=material(0x31291f),pitch=material(0x302b25);
    const shape=new T.Shape();shape.moveTo(-4.3,0);shape.lineTo(4.3,0);shape.lineTo(3.2,-2.4);
    shape.quadraticCurveTo(0,-4,-3.2,-2.4);shape.closePath();
    mesh(parent,new T.ExtrudeGeometry(shape,{depth:26,bevelEnabled:true,bevelThickness:.6,bevelSize:.35,bevelSegments:2,steps:1}),timber,0,0,-13);
    box(parent,8.3,.18,26.5,timber,0,-.09,0);
    box(parent,6.4,2.8,21.6,timber,0,1.4,-.5);
    box(parent,6.45,.3,21.8,dark,0,2.95,-.5);
    // A continuous pitched roof, dark ventilation slot and side door match the source ark.
    for(const side of [-1,1]){
      const roof=box(parent,3.65,.18,23,timber,side*1.72,3.62,-.5);roof.rotation.z=-side*.22;
      box(parent,.10,1.7,1.55,dark,side*3.28,.95,-1.8);
      for(const yy of [.35,1.22,2.42])box(parent,.09,.09,21.5,dark,side*3.3,yy,-.5);
    }
    instances(parent,new T.BoxGeometry(.14,3.1,.16),timber,28,(p,i)=>p.position.set(i<14?-3.26:3.26,1.52,-10.3+i%14*1.5));
    instances(parent,new T.BoxGeometry(.07,.38,.11),timber,26,(p,i)=>p.position.set(i<13?-3.25:3.25,2.98,-9.8+i%13*1.55));
    box(parent,.25,.22,22.8,timber,0,4.03,-.5);
    for(const zz of [-11.3,10.3])box(parent,6.4,2.8,.14,timber,0,1.4,zz);
    // The exact desktop ark artwork is carried on shallow side relief, backed
    // by the hull/cabin geometry. It preserves the distinctive plank and pitch detail.
    if(relief)for(const side of [-1,1]){
      const geo=new T.PlaneGeometry(27,9,54,16),pos=geo.attributes.position;
      for(let i=0;i<pos.count;i++)pos.setZ(i,.18*Math.cos(pos.getX(i)/27*Math.PI));
      const mat=new T.MeshBasicMaterial({map:texture('/assets/rainbow-promise/timber-ark.webp'),transparent:true,alphaTest:.12,side:T.DoubleSide});
      const detail=mesh(parent,geo,mat,side*4.36,.75,0);detail.rotation.y=side*Math.PI/2;
      detail.userData.sourceAsset='/assets/rainbow-promise/timber-ark.webp';
    }
    box(parent,6.5,.16,22,pitch,0,-2.45,-.5);
    for(const side of [-1,1]) {
      box(parent,.12,.12,25.5,timber,side*4,1.05,0);
      box(parent,.12,.12,25.5,timber,side*4,.52,0);
      for(let j=0;j<5;j++)box(parent,.03,.4,.65,dark,side*2.62,1.8,-6.1+j*1.55);
    }
    for(const z of [-12.7,12.7])box(parent,8,.12,.12,timber,0,1.05,z);
    instances(parent,new T.BoxGeometry(.11,1.1,.11),timber,34,(p,i)=>{
      p.position.set(i<17?-4:4,.55,-12.5+i%17*1.56);
    });
  }
  function buildRainbow(parent,index) {
    sky(parent,0x33414c,0xaaa69b);projectedScenery(parent,world.regions[index].art);
    rainbow(parent);birds(parent);
    if(index===2){water(parent,260,260,0,-2.7,0,0x17303e);ark(parent,false);return;}
    // Barren, eroded banks are intentional: the desktop world is receding floodwater.
    const bank=new T.PlaneGeometry(100,38,64,24);bank.rotateX(-Math.PI/2);
    const p=bank.attributes.position,colors=[];
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i);p.setY(i,-.04+Math.max(0,(Math.abs(x)-5)/25)*(.22+.2*Math.sin(x*1.7+z*.8)));
      const c=.65+.16*Math.sin(x*2.4+z*3.7);colors.push(c,c*.92,c*.82);
    }
    bank.setAttribute('color',new T.Float32BufferAttribute(colors,3));bank.computeVertexNormals();
    mesh(parent,bank,material(0x9a9183,{vertexColors:true}),0,0,20);
    const ship=new T.Group();parent.add(ship);ship.position.set(index===0?1:13,2.4,index===0?-26:-34);ship.rotation.y=-Math.PI/2+.08;
    ark(ship);
    water(parent,260,260,0,-.32,0,0x193440,{x:ship.position.x,z:ship.position.z,width:27});
    motions.push({parent,tick:t=>{ship.position.y=2.4+Math.sin(t*.55)*.06;ship.rotation.z=Math.sin(t*.41)*.004;}});
    instances(parent,new T.IcosahedronGeometry(1,1),material(0x807e77,{flatShading:true}),48,(p,i)=>{
      const side=i%2?1:-1;p.position.set(side*(6+i%9*2),-.06+(i%3)*.15,1+i%8*1.9);
      p.scale.set(.55+i%4*.36,.25+i%3*.27,.55+i%3*.33);p.rotation.set(i*.17,i*.9,0);
    });
    const driftwood=material(0x51483d);
    for(let i=0;i<6;i++){
      const log=mesh(parent,new T.CylinderGeometry(.12,.18,2.7,7),driftwood,(i%2?1:-1)*(8+i),.1,3+i*1.6);log.rotation.z=Math.PI/2;log.rotation.y=i*.7;
    }
  }
  function buildFathers(parent,index) {
    sky(parent,index===0?0x25274f:0x7b92a5,index===0?0xd6c0b1:0xdfcdae);
    if(index===0) {
      const terrain=ground(parent,0x758455,.12);
      const positions=terrain.geometry.attributes.position;
      for(let i=0;i<positions.count;i++){
        const distance=Math.abs(positions.getX(i)-3);
        const channel=1-T.MathUtils.smoothstep(distance,1.9,3.1);
        positions.setY(i,positions.getY(i)-channel*.95);
      }
      terrain.geometry.computeVertexNormals();
      const nightSky=new T.ShaderMaterial({
        side:T.BackSide,transparent:true,depthWrite:false,
        uniforms:{stars:{value:texture('/assets/our-new-star/deep-universe.webp')}},
        vertexShader:'varying vec2 sphereUV;void main(){sphereUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:`uniform sampler2D stars;varying vec2 sphereUV;
          void main(){vec3 c=texture2D(stars,sphereUV).rgb;
          gl_FragColor=vec4(c,smoothstep(.49,.70,sphereUV.y)*.86);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          }`
      });
      mesh(parent,new T.SphereGeometry(132,48,24),nightSky).renderOrder=-2;
      mountains(parent,0x817a8b);
      const islandStone=material(0x81766b),islandGrass=material(0x788655);
      for(const [x,y,z,r] of [[-25,15,-42,4.5],[28,18,-45,5],[-37,12,18,3.5],[30,16,26,4]]){
        const island=mesh(parent,new T.IcosahedronGeometry(1,1),islandStone,x,y,z);
        island.scale.set(r,r*.68,r*.8);
        const lawn=mesh(parent,new T.SphereGeometry(1,16,8),islandGrass,x,y+r*.38,z);
        lawn.scale.set(r*.9,r*.23,r*.74);
      }
      trees(parent);flowers(parent);
      water(parent,5.2,110,3,-.23,0,0x318e91);
      const marble=material(0xe5ceaf,{roughness:.48}),gold=material(0xd3a658,{metalness:.35});
      const lightStone=material(0xf7e4c2,{emissive:0xb37938,emissiveIntensity:.18});
      function pavilion(x,z,r,h){
        const bays=8;
        mesh(parent,new T.CylinderGeometry(r*1.14,r*1.24,.28,32),marble,x,.07,z);
        for(let n=0;n<bays;n++){
          const a=n*Math.PI*2/bays,px=x+r*Math.cos(a),pz=z+r*Math.sin(a);
          mesh(parent,new T.CylinderGeometry(.14,.19,h,12),marble,px,h/2,pz);
          mesh(parent,new T.CylinderGeometry(.26,.18,.21,12),gold,px,h-.1,pz);
        }
        mesh(parent,new T.CylinderGeometry(r*1.1,r*1.13,.24,32),marble,x,h,z);
        const dome=mesh(parent,new T.SphereGeometry(r*1.09,32,12,0,Math.PI*2,0,Math.PI/2),lightStone,x,h+.1,z);
        dome.scale.y=.65;
      }
      pavilion(-9,-3,2.7,4.1);pavilion(11,-10,2,3.2);
      box(parent,6,.16,3.5,marble,3,.025,7);
      for(const z of [5.3,8.7]){
        box(parent,6,.12,.19,marble,3,.91,z);
        for(let x=.15;x<6;x+=.48)mesh(parent,new T.CylinderGeometry(.085,.11,.78,8),marble,x,.46,z);
      }
      // An extruded pointed arcade leaves a real opening through each bay.
      const archShape=new T.Shape();
      archShape.moveTo(-1.18,0);archShape.lineTo(-1,0);archShape.lineTo(-1,1.45);
      archShape.quadraticCurveTo(-.94,2.03,0,2.65);
      archShape.quadraticCurveTo(.94,2.03,1,1.45);
      archShape.lineTo(1,0);archShape.lineTo(1.18,0);archShape.lineTo(1.18,1.45);
      archShape.quadraticCurveTo(1.13,2.2,0,2.9);
      archShape.quadraticCurveTo(-1.13,2.2,-1.18,1.45);archShape.closePath();
      const archGeo=new T.ExtrudeGeometry(archShape,{depth:.48,bevelEnabled:true,bevelSegments:2,bevelSize:.035,bevelThickness:.035,curveSegments:10});
      const bays=[];
      for(let layer=0;layer<3;layer++)bays.push([3,-13-layer*.9,2.05-layer*.12,2.65-layer*.16,0,0]);
      for(const side of [-1,1])for(let n=0;n<6;n++){
        bays.push([3+side*(3.55+n*2.38),-15-n*.55,1,1.35,0,0]);
      }
      for(const [x,z,r,h] of [[-9,-3,2.7,4.1],[11,-10,2,3.2]]){
        for(let n=0;n<8;n++){
          const a=(n+.5)*Math.PI/4;
          bays.push([x+r*.924*Math.cos(a),z+r*.924*Math.sin(a),r*.383,h/2.95,Math.PI/2-a,0]);
        }
      }
      instances(parent,archGeo,lightStone,bays.length,(p,i)=>{
        const [x,z,w,h,angle,y]=bays[i];p.position.set(x,y,z);p.rotation.y=angle;p.scale.set(w,h,.85);
      });
      const towers=[[3,-30,4.4,18],[-4,-25,2.1,12],[10,-25,2.1,12],[-12,-34,2.6,10],[18,-34,2.6,10]];
      const profile=[[1,0],[1,.06],[.86,.08],[.83,.54],[.92,.55],[.92,.59],[.72,.61],[.64,.9],[.73,.93],[.73,1]];
      const towerGeo=new T.LatheGeometry(profile.map(([radius,y])=>new T.Vector2(radius,y)),16);
      instances(parent,towerGeo,marble,towers.length,(p,i)=>{
        const [x,z,r,h]=towers[i];p.position.set(x,0,z);p.scale.set(r,h,r);
      });
      instances(parent,new T.ConeGeometry(1,1,12),gold,towers.length*9,(p,i)=>{
        const [x,z,r,h]=towers[Math.floor(i/9)],n=i%9,a=n*Math.PI/4;
        const reach=n?r*.79:0,spire=n?h*.24:h*.51;
        p.position.set(x+reach*Math.cos(a),(n?h*.91:h)+spire/2,z+reach*Math.sin(a));
        p.scale.setScalar(n?r*.16:r*.72);p.scale.y=spire;
      });
      const cliffs=material(0x736f60,{roughness:.96});
      instances(parent,new T.IcosahedronGeometry(1,1),cliffs,46,(p,i)=>{
        const side=i%2?1:-1,step=Math.floor(i/2);
        p.position.set(3+side*(3.6+.55*Math.sin(step)),.38,-20+step*1.1);
        p.scale.set(1.65,1.15+.55*Math.cos(step*.6),1.6);p.rotation.y=i*1.71;
      });
      const fall=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{time:{value:0}},
        vertexShader:'varying vec2 vUV;void main(){vUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:`uniform float time;varying vec2 vUV;void main(){float lines=sin(vUV.y*44.+sin(vUV.x*27.-time*7.));
          float mist=sin(vUV.x*56.-time*9.+vUV.y*10.);gl_FragColor=vec4(.65,.84,.86,.38+.13*lines+.09*mist);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`});
      for(const [side,z,height,width] of [[-1,-5,1.65,2.4],[1,-11,1.75,2.8],[-1,-17,1.65,2]]){
        // Each channel starts on the bank, rounds the lip and drops into the river.
        for(let strand=0;strand<6;strand++){
          const offset=(strand-2.5)*width/6;
          const lip=3+side*(2.85+.14*Math.cos(strand*2));
          const landing=lip-side*(1.3+.14*Math.sin(strand));
          const curve=new T.CatmullRomCurve3([
            new T.Vector3(lip+side*.58,height-.28,z+offset),
            new T.Vector3(lip,height-.25,z+offset),
            new T.Vector3(lip-side*.65,height*.63,z+offset*.96),
            new T.Vector3(landing,-.24,z+offset*1.08)
          ]);
          mesh(parent,new T.TubeGeometry(curve,14,width/13,7,false),fall);
        }
        const foam=mesh(parent,new T.TorusGeometry(.66,.055,6,28),lightStone,3+side*1.4,-.16,z);
        foam.rotation.x=-Math.PI/2;
        motions.push({parent,tick:t=>{const pulse=1+.15*Math.sin(t*2+z);foam.scale.set(pulse,1.3*pulse,.65);}});
      }
      motions.push({parent,tick:t=>fall.uniforms.time.value=t});
    } else {
      ground(parent,0x9d8b70,.1);mountains(parent,0x8e8777);
      const rock=material(0x9c8b75,{flatShading:true});
      instances(parent,new T.IcosahedronGeometry(1,1),rock,13,(p,i)=>{
        const a=i*Math.PI/12;p.position.set(Math.cos(a)*4.7,Math.sin(a)*5,-7.8);
        p.scale.set(1.5,1.5,2);p.rotation.set(i*.3,i*.7,i*.13);
      });
      photo(parent,world.regions[index].art,7.5,5.5,0,2.7,-8.8);
      const stone=mesh(parent,new T.CylinderGeometry(2.1,2.1,.6,24),rock,7,1.7,-5);
      stone.rotation.z=Math.PI/2;stone.rotation.y=-.2;
      photo(parent,'/assets/lazarus-restored-v2.webp',3,4,-7,2.1,-4);
    }
  }
  function ocotillos(parent) {
    const up=new T.Vector3(0,1,0),start=new T.Vector3(),end=new T.Vector3();
    function canePoint(id,t,out){
      const plant=Math.floor(id/11),a=plant*2.39996,r=9+plant%4*3;
      const vigor=.76+.29*Math.sin(plant*4.13);
      const az=id*2.39996+.17*Math.sin(t*4+id),reach=(.38+.13*(id%8))*(1+.44*Math.sin(plant*2.73))*t*t;
      const baseX=plant===0?12.1:Math.cos(a)*r,baseZ=plant===0?2:Math.sin(a)*r;
      return out.set(baseX+reach*Math.cos(az)+.36*t*t*Math.sin(plant*1.7),washHeight(baseX,baseZ)+t*vigor*(2.4+.21*(id%9)),baseZ+reach*Math.sin(az));
    }
    for(let section=0;section<3;section++){
      instances(parent,new T.CylinderGeometry(.025-section*.009,.039-section*.011,1,5),material(0x68634f),154,(p,id)=>{
        canePoint(id,section/3,start);canePoint(id,(section+1)/3,end);
        p.position.copy(start).lerp(end,.5);end.sub(start);p.scale.y=end.length();p.quaternion.setFromUnitVectors(up,end.normalize());
      });
    }
    instances(parent,new T.IcosahedronGeometry(.032,0),material(0x778058),1540,(p,i)=>{
      canePoint(Math.floor(i/10),.16+(i%10)*.084,p.position);
      p.position.x+=.027*Math.cos(i);p.position.z+=.027*Math.sin(i);
      p.scale.set(.65,1.45,.4);p.rotation.z=Math.sin(i)*.85;
    });
  }
  const fieldLogs=[
  {
    "title": "The Ocotillo Harvest: Ants on the Move",
    "reading": "“Working near the wash, I noticed ants on the ocotillo. Tiny green leaves were falling. Down on the ground, ants picked them up and carried them away, all following the same path.”",
    "clips": [
      {
        "label": "🎥 The actual encounter",
        "src": "/wild-media/ocotillo-harvest-2026-11-16.mp4"
      }
    ]
  },
  {
    "title": "Jimmitty the Cricket",
    "reading": "Field commentary “I’m not lost. I’m conducting a hop-by inspection.”",
    "clips": []
  },
  {
    "title": "Hidden in Plain Sight",
    "reading": "“Before and after. First video—do you see the snake? Then I relocated the rattler and bumped the tote so he would move faster. That got him going.”",
    "clips": [
      {
        "label": "Can you see the rattler?",
        "folder": "sep-24-2026-rattler/before",
        "parts": 8
      },
      {
        "label": "The tote bump changed the mood",
        "folder": "sep-24-2026-rattler/after",
        "parts": 7
      }
    ]
  },
  {
    "title": "Double Snake Day",
    "reading": "“Found two snakes in the yard today. One was a gopher snake. The other was a baby rattlesnake that I almost stepped on because I didn't see it. Arizona apparently scheduled a double feature.”",
    "clips": [
      {
        "label": "Gopher Snake — yard video",
        "folder": "gopher-720",
        "parts": 7
      },
      {
        "label": "Young Rattlesnake — bucket video",
        "folder": "rattlesnake-720",
        "parts": 8
      }
    ]
  },
  {
    "title": "Two Rattlers, One Release Day",
    "reading": "“Two rattlesnakes in one day. Both were caught around the property and released away from the house. Apparently the desert had scheduled another double feature before I knew that was going to become a theme.”",
    "clips": [
      {
        "label": "Rattler #1 — close view",
        "folder": "oct-25-2025/container",
        "parts": 5
      },
      {
        "label": "Rattler #2 — nighttime release",
        "folder": "oct-25-2025/night",
        "parts": 18
      },
      {
        "label": "Rattler #1 — daylight release",
        "folder": "oct-25-2025/daylight",
        "parts": 2
      }
    ]
  },
  {
    "title": "Loss, Then a Little Life",
    "reading": "“It’s been a rough few days. Coyotes broke through what I thought was a secure zone on my property. I lost my duck and five of my chickens—including Trader Joe. That one hits the hardest.”",
    "clips": [
      {
        "label": "Coyote inside the secured area",
        "folder": "oct-2025-coyote-loss/coyote",
        "parts": 1
      },
      {
        "label": "Chick hatching · birth footage",
        "folder": "oct-2025-coyote-loss/hatching",
        "parts": 31
      },
      {
        "label": "Up on its feet",
        "folder": "oct-2025-coyote-loss/hatchling",
        "parts": 2
      }
    ]
  }
];
  let fieldPlayer=null;
  function stopFieldClip(){
    if(!fieldPlayer)return;
    const {video,screen,poster,map,url,controller,color}=fieldPlayer;
    fieldPlayer=null;controller.abort();video.pause();video.removeAttribute('src');video.load();
    screen.material.color.setHex(color);screen.material.map=poster;screen.material.needsUpdate=true;map.dispose();
    if(url)URL.revokeObjectURL(url);
  }
  async function playFieldClip(screen,clip,announce){
    const toggle=fieldPlayer?.screen===screen&&fieldPlayer.clip===clip;
    stopFieldClip();if(toggle)return;
    const video=document.createElement('video');video.playsInline=true;
    const controller=new AbortController(),map=new T.VideoTexture(video);map.colorSpace=T.SRGBColorSpace;
    const player={screen,clip,video,controller,map,poster:screen.material.map,color:screen.material.color.getHex(),url:null};fieldPlayer=player;
    try{
      if(clip.src)video.src=clip.src;
      else{
        announce('Loading '+clip.label+'.');
        const parts=[];
        for(let i=0;i<clip.parts;i++){
          const path='/wild-media/'+clip.folder+'/part-'+String(i).padStart(2,'0')+'.b64';
          const response=await fetch(path,{signal:controller.signal});
          if(!response.ok)throw Error('Footage unavailable');
          parts.push(Uint8Array.from(atob((await response.text()).trim()),c=>c.charCodeAt(0)));
        }
        if(fieldPlayer!==player)return;
        video.src=player.url=URL.createObjectURL(new Blob(parts,{type:'video/mp4'}));
      }
      await video.play();if(fieldPlayer!==player)return;
      screen.material.color.setHex(0xffffff);screen.material.map=map;screen.material.needsUpdate=true;
      video.onended=()=>{if(fieldPlayer===player)stopFieldClip();};
    }catch{if(fieldPlayer===player){stopFieldClip();announce('Footage could not play. Select the clip to try again.');}}
  }
  const fieldArticles=world.id==='wild'?fetch(world.path).then(async response=>{
    if(!response.ok)return new Map();
    const doc=new DOMParser().parseFromString(await response.text(),'text/html');
    return new Map(Array.from(doc.querySelectorAll('article.encounter-feature'),article=>{
      const title=article.querySelector('h2')?.textContent.trim();
      article.querySelectorAll('script,style,video,button').forEach(el=>el.remove());
      return [title,article.textContent.replace(/\s+/g,' ').trim()];
    }));
  }).catch(()=>new Map()):null;
  function instrumentDisplay(parent,x,y,width,height){
    const canvas=document.createElement('canvas');canvas.width=960;canvas.height=Math.round(960*height/width);
    const ctx=canvas.getContext('2d'),map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;textures.add(map);
    const surface=mesh(parent,new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map}),x,y,.105);
    exhibits.push(surface);
    function paint(heading,lines,action){
      ctx.fillStyle='#09232b';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.fillStyle='#d7f8ef';ctx.font='bold 36px system-ui';ctx.fillText(heading,22,38,916);
      ctx.font='30px system-ui';lines.forEach((line,i)=>ctx.fillText(line,22,82+i*33,916));
      ctx.fillStyle='#89d6bd';ctx.font='23px system-ui';ctx.fillText(action,22,canvas.height-9,916);
      map.needsUpdate=true;
    }
    function paginate(content){
      ctx.font='30px system-ui';const lines=[];let line='';
      for(const word of content.split(/\s+/)){
        const next=line?line+' '+word:word;
        if(line&&ctx.measureText(next).width>916){lines.push(line);line=word;}else line=next;
      }
      lines.push(line);const pages=[];
      for(let i=0;i<lines.length;i+=5)pages.push(lines.slice(i,i+5));
      return pages;
    }
    return {surface,paint,paginate};
  }
  const scanners=[];
  function rattlerScanner(parent,station,screen,clip){
    const pad=mesh(station,new T.CylinderGeometry(.44,.5,.16,32),material(0x274953),0,.97,2);
    mesh(station,new T.TorusGeometry(.39,.025,8,40),new T.MeshBasicMaterial({color:0x72ffe8}),0,1.06,2).rotation.x=Math.PI/2;
    const model=new T.Group();station.add(model);model.position.set(0,1.13,2);model.visible=false;
    const glow=new T.MeshBasicMaterial({color:0x65f5d9,transparent:true,opacity:.82});
    const points=[];
    for(let i=0;i<=60;i++){
      const t=i/60,a=t*Math.PI*4.4,r=.33-.14*t;
      points.push(new T.Vector3(r*Math.cos(a),.07+.14*t,r*Math.sin(a)));
    }
    points.push(new T.Vector3(.08,.35,.24),new T.Vector3(.11,.43,.33));
    const body=mesh(model,new T.TubeGeometry(new T.CatmullRomCurve3(points),70,.052,8,false),glow);
    const head=mesh(model,new T.SphereGeometry(.10,10,8),glow,.11,.43,.37);head.scale.set(1.05,.54,1.25);
    for(let i=0;i<4;i++)mesh(model,new T.SphereGeometry(.042-i*.004,8,6),glow,.33,.075+i*.026,-.034-i*.024);
    function launch(announce){playFieldClip(screen,clip,announce);}
    pad.userData.fieldClip=announce=>{
      if(model.visible)launch(announce);
      else{model.visible=true;announce('Rattlesnake scan. Select the snake to play the original footage.');}
    };
    body.userData.fieldClip=head.userData.fieldClip=pad.userData.fieldClip;
    exhibits.push(pad,body,head);
    scanners.push({parent,pad,model,launch,tracking:null});
  }
  const wristWorld=new T.Vector3(),padWorld=new T.Vector3(),wristRotation=new T.Quaternion(),handEuler=new T.Euler(0,0,0,'YXZ');
  function scanHands(frame,space,rig,announce){
    const scanner=scanners.find(s=>s.parent===regions[current]);if(!space||!scanner)return;
    scanner.pad.getWorldPosition(padWorld);
    for(const source of frame.session.inputSources){
      const hand=source.hand;if(!hand)continue;
      const joint=name=>{const jointSpace=hand.get(name);return jointSpace&&frame.getJointPose(jointSpace,space)?.transform;};
      const wrist=joint('wrist');if(!wrist)continue;
      wristWorld.copy(wrist.position);rig.localToWorld(wristWorld);
      if(Math.hypot(wristWorld.x-padWorld.x,wristWorld.z-padWorld.z)>.56||wristWorld.y<padWorld.y||wristWorld.y>padWorld.y+.82)continue;
      const tips=['index','middle','ring','pinky'].map(finger=>joint(finger+'-finger-tip'));
      if(tips.some(t=>!t))continue;
      const curled=tips.filter(t=>Math.hypot(t.position.x-wrist.position.x,t.position.y-wrist.position.y,t.position.z-wrist.position.z)<.109).length;
      const yaw=handEuler.setFromQuaternion(wristRotation.copy(wrist.orientation)).y;
      const previous=scanner.tracking;
      if(!previous||previous.hand!==hand)scanner.tracking={hand,yaw,angle:scanner.model.rotation.y,armed:false};
      const track=scanner.tracking;
      scanner.model.visible=true;scanner.model.rotation.y=track.angle+yaw-track.yaw;
      if(curled<=1)track.armed=true;
      if(curled===4&&track.armed){track.armed=false;scanner.launch(announce);}
      return;
    }
    scanner.tracking=null;
  }
  function wildTrail(parent){
    const images=['/wild-media/sep-24-2026-rattler/before-poster.jpg','/wild-media/jimmitty-original.jpg','/wild-media/sep-24-2026-rattler/after-poster.jpg','/wild-media/gopher-snake-original.jpg'];
    for(let i=0;i<4;i++){
      const arc=new T.CylinderGeometry(26,26,13,32,1,true,i*Math.PI/2,Math.PI/2);
      const mat=new T.MeshBasicMaterial({map:texture(images[i]),side:T.BackSide,color:0xc2b8a2});
      mesh(parent,arc,mat,0,5.8,0);
    }
    fieldLogs.forEach((log,i)=>{
      const angle=i*Math.PI/3,station=new T.Group();
      station.position.set(9*Math.sin(angle),0,-9*Math.cos(angle));station.rotation.y=-angle;parent.add(station);
      const image=[0,1,0,3,2,2][i];
      const screen=[1,2,3].includes(i)?photo(station,images[image],3.2,1.8,0,2.65,0):mesh(station,new T.PlaneGeometry(3.2,1.8),new T.MeshBasicMaterial({color:0x302e26}),0,2.65,0);
      if(i===5||i===2){
        const wood=material(0x70513c);
        for(let post=-3;post<=3;post++)box(station,.12,1.5,.13,wood,post,.75,-1.3);
        for(const height of [.46,1.14])box(station,6.3,.12,.12,wood,0,height,-1.3);
      }
      if(i===2)rattlerScanner(parent,station,screen,log.clips[0]);
      const alloy=material(0x21333d,{metalness:.65,roughness:.42});
      box(station,1.4,.94,.65,alloy,0,.47,.95);
      const deck=new T.Group();deck.position.set(0,1.14,1);deck.rotation.x=-.65;station.add(deck);
      box(deck,5.9,1.02,.18,alloy);
      const port=new T.MeshBasicMaterial({color:0x69cac0});
      box(deck,5.62,.025,.04,port,0,.47,.105);
      const notes=instrumentDisplay(deck,-1.4,0,2.72,.83);
      let pages=[],page=0;
      function showPage(){
        notes.paint(log.title,pages[page],pages.length>1?'SELECT TO ADVANCE   '+(page+1)+' / '+pages.length:'FIELD OBSERVATION');
      }
      function setNotes(content){
        pages=notes.paginate(content);page=0;showPage();
      }
      setNotes(log.reading);
      notes.surface.userData.advanceNotes=()=>{page=(page+1)%pages.length;showPage();};
      fieldArticles.then(articles=>{
        const content=articles.get(log.title);
        if(!disposed&&content)setNotes(content);
      });
      log.clips.forEach((clip,j)=>{
        const height=.8/log.clips.length;
        const control=instrumentDisplay(deck,1.43,.4-height*(j+.5),2.68,height-.025);
        control.paint(clip.label,[],'PLAY FIELD RECORDING');
        control.surface.userData.fieldClip=announce=>playFieldClip(screen,clip,announce);
      });
    });
  }
  function washHeight(x,z) {
    const center=9+2*Math.sin(z*.21);
    const offset=x-center;
    const width=1.6+.25*Math.sin(z*.63);
    const edge=Math.abs(offset)-width;
    const rim=Math.exp(-Math.pow((edge-.62)/.85,2));
    const bed=Math.max(0,Math.min(1,-edge));
    const fade=Math.min(1,Math.max(0,(24-Math.abs(z))/5));
    const bank=offset>0?.78:.46;
    const erosion=.11*Math.sin(z*1.9+x*.63)+.075*Math.sin(z*3.2-x);
    return -.06+fade*(rim*(bank+erosion)-bed*.19);
  }
  function desertRanges(parent) {
    // Each ridge runs across the horizon with a broad gravel apron at its foot.
    for (let layer=0;layer<2;layer++) {
      const positions=[],colors=[],indices=[],segments=240;
      const feet=[0,.22,.49,.72,.9,1],heights=[0,.10,.29,.57,.82,1];
      const low=new T.Color(layer?0xa39692:0xae9173);
      const high=new T.Color(layer?0x968a92:0x836d60);
      for(let i=0;i<=segments;i++){
        const a=2*Math.PI*i/segments,b=a+layer*1.3;
        const crest=8+3.8*Math.cos(3*b)+2.6*Math.sin(5*b)+1.8*Math.cos(11*b)+.9*Math.sin(29*b);
        for(let j=0;j<feet.length;j++){
          const t=feet[j],spur=Math.sin(17*b+.9*t)+.45*Math.sin(37*b-t);
          const r=34+layer*31+t*(18+4*Math.sin(4*b))+spur*(3-2*t);
          positions.push(r*Math.cos(a),-1+heights[j]*(crest+layer*6),r*Math.sin(a));
          const c=low.clone().lerp(high,t).multiplyScalar(1+.065*spur*t);
          colors.push(c.r,c.g,c.b);
          if(i<segments&&j<feet.length-1){
            const k=i*feet.length+j,l=k+feet.length;
            indices.push(k,l,k+1,l,l+1,k+1);
          }
        }
      }
      const geo=new T.BufferGeometry();
      geo.setIndex(indices);geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
      mesh(parent,geo,material(0xffffff,{vertexColors:true}));
    }
  }
  function desertPlants(parent) {
    const grove=new T.Group();parent.add(grove);grove.position.y=-.06;
    const sites=[];
    for(let i=0;i<27;i++){
      const angle=i*2.4+.14*Math.sin(i*5),radius=21+8*Math.sin(i*3.8);
      const x=radius*Math.cos(angle),z=radius*Math.sin(angle);
      if(Math.abs(x-9-2*Math.sin(z*.21))>4)sites.push({x,z,azimuth:i*2.39996,arms:i%6===0?0:i%3===0?1:2,h:2.4+2.1*(1+Math.sin(i*7.3))});
    }
    buildSaguaros(T,grove,sites,material(0x586b42));
    instances(parent,new T.SphereGeometry(1,12,10),material(0x778359),sites.length*5,(p,i)=>{
      const site=sites[Math.floor(i/5)],pad=i%5,x=site.x+1.7,z=site.z+.9;
      const angle=i*2.4,r=pad?.18:0;
      p.position.set(x+r*Math.cos(angle),washHeight(x,z)+(pad?.49:.21),z+r*Math.sin(angle));
      p.rotation.set(.12*Math.cos(i),angle,pad?.48:0);p.scale.set(.18,.30,.052);
    });
  }
  function buildWild(parent,index) {
    sky(parent,0x4b7795,0xe1c69e);ground(parent,0xa48e6b,.23,true);desertRanges(parent);ocotillos(parent);desertPlants(parent);
    instances(parent,new T.DodecahedronGeometry(.35,0),material(0x84755f),55,(p,i)=>{
      const a=i*2.39996,r=5+i%9;const x=Math.cos(a)*r,z=Math.sin(a)*r;
      p.position.set(x,washHeight(x,z)+.055,z);p.scale.set(1.15+.62*Math.sin(i*4),.55+.23*Math.cos(i*3),.88+.32*Math.sin(i*7));p.rotation.set(.14*Math.sin(i),i,.17*Math.cos(i));
    });
    // A winding gravel bed marks the dry wash beyond the deck.
    instances(parent,new T.DodecahedronGeometry(1,0),material(0x937e66),720,(p,i)=>{
      const z=(i%97)*.39-19, spread=Math.sin(i*78.23)*1.6;
      const x=9+2*Math.sin(z*.21)+spread;
      p.position.set(x,washHeight(x,z)+.018,z);
      const size=.06+.09*(1+Math.sin(i*16.3));
      p.scale.set(size*1.5,size*.46,size);p.rotation.y=i;
    });
    for(const [band,tone] of [0x817b70,0x776359,0x8d8071,0x696e66].entries()){
      const stone=new T.IcosahedronGeometry(1,1),vertices=stone.attributes.position;
      for(let v=0;v<vertices.count;v++){
        const x=vertices.getX(v),y=vertices.getY(v),z=vertices.getZ(v);
        const fracture=.92+.16*Math.sin(3*x+band)*Math.cos(4*z-y);
        vertices.setXYZ(v,x*fracture+.12*y,Math.min(.72,y*fracture),z*fracture);
      }
      stone.computeVertexNormals();
      instances(parent,stone,material(tone),105,(p,i)=>{
        const z=18*Math.sin(i*13.37+band),x=9+2*Math.sin(z*.21)+(1.7+.9*Math.sin(i*3.8))*(i%2?1:-1);
        const size=.07+.19*(.5+.5*Math.cos(i*2.7+band));
        p.position.set(x,washHeight(x,z)+size*.18,z);p.scale.set(size*1.4,size*.68,size);p.rotation.set(.2*i,i,.15*i);
      });
    }
    for(let n=0;n<2;n++){
      const rings=n===0?96:52,sides=12,positions=[],colors=[],indices=[];
      const rattler=n===0;
      const eyes=[-1,1].map(()=>mesh(parent,new T.SphereGeometry(rattler?.008:.006,8,6),material(0x211e17)));
      for(let k=0;k<=rings;k++)for(let side=0;side<sides;side++){
        const u=k/rings,theta=side*2*Math.PI/sides;
        positions.push(0,0,0);
        const dorsal=Math.cos(theta),diamond=Math.abs((u*12)%1-.5)*2+(1-dorsal)*.83;
        let tone=dorsal<-.3?0xb3a184:rattler?(diamond<.53?0x4b3e33:diamond<.72?0xc4b399:0x8e8070):(diamond<.78?0x39372d:0x958d72);
        if(rattler&&u>.79)tone=u>.94?0xad9370:Math.floor(u*62)%2?0x302e2c:0xd5cdbd;
        const c=new T.Color(tone);if(rattler && u<.79)c.multiplyScalar(.91+.12*(.5+.5*Math.sin(k*17.3+side*8.1)));colors.push(c.r,c.g,c.b);
        if(k<rings){const a=k*sides+side,b=k*sides+(side+1)%sides;indices.push(a,b,a+sides,b,b+sides,a+sides);}
      }
      const geo=new T.BufferGeometry();geo.setIndex(indices);
      const pos=new T.Float32BufferAttribute(positions,3);pos.setUsage(T.DynamicDrawUsage);geo.setAttribute('position',pos);
      geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      const body=mesh(parent,geo,material(0xffffff,{vertexColors:true,side:T.DoubleSide}));
      body.frustumCulled=false;
      function slither(t){
        const travel=t*(rattler?.05:.034)+.026*Math.sin(t*.48+n);
        const lead=travel+n*2.8;
        for(let k=0;k<=rings;k++){
          const u=k/rings,a=lead-u*(rattler?.25:.35),wave=a*28-travel*15+.28*Math.sin(t*1.6-u*5);
          const tail=rattler?Math.max(0,(u-.83)/.17):0;
          const amplitude=rattler?.28+.055*Math.sin(a*11):.26;
          const radius=8+n*3+amplitude*Math.sin(wave)+tail*.038*Math.sin(t*53);
          const x=radius*Math.cos(a),z=radius*Math.sin(a);
          const floorY=washHeight(x,z)+.007+tail*.079;
          const normal=a-Math.atan2(amplitude*28*Math.cos(wave)+(rattler?.605*Math.cos(a*11)*Math.sin(wave):0),radius);
          let girth=(rattler?.085:.047)*Math.min(1,(1-u)*4+.025);
          if(u<.13){
            const jaw=Math.sin(Math.min(1,u/.065)*Math.PI);
            girth*=u===0?.30:.58+jaw*(rattler?.76:.42);
          }
          if(rattler&&u>.94)girth=.008+.013*(1-(u-.94)/.06)+.005*Math.cos((u-.94)*Math.PI*160);
          if(k===(rattler?2:1))eyes.forEach((eye,i)=>{
            const offset=(i?1:-1)*girth*.84;
            eye.position.set(x+offset*Math.cos(normal),floorY+girth*1.04,z+offset*Math.sin(normal));
          });
          for(let side=0;side<sides;side++){
            const theta=side*2*Math.PI/sides,offset=girth*Math.sin(theta);
            pos.setXYZ(k*sides+side,x+offset*Math.cos(normal),floorY+girth*.74*(1+Math.cos(theta)),z+offset*Math.sin(normal));
          }
        }
        pos.needsUpdate=true;geo.computeVertexNormals();
      }
      slither(0);motions.push({parent,tick:slither});
    }
    {

      // Enlarged illustrative workers; the source log keeps species identification tentative.
      const antGroup=new T.Group();antGroup.scale.setScalar(.52);antGroup.position.set(0,0,-.56);parent.add(antGroup);
      const ants=new T.InstancedMesh(new T.SphereGeometry(.065,7,5),material(0x342f29),36*3);
      const antEyes=new T.InstancedMesh(new T.SphereGeometry(.013,6,4),material(0x15120f),72);
      antEyes.frustumCulled=false;antGroup.add(antEyes);
      const leaves=new T.InstancedMesh(new T.SphereGeometry(.061,7,4),material(0x78934f),36);
      ants.instanceMatrix.setUsage(T.DynamicDrawUsage);leaves.instanceMatrix.setUsage(T.DynamicDrawUsage);
      ants.frustumCulled=leaves.frustumCulled=false;antGroup.add(ants,leaves);
      const legs=new T.InstancedMesh(new T.CylinderGeometry(.009,.006,1,4),material(0x332820),36*6);
      legs.frustumCulled=false;antGroup.add(legs);
      const legStart=new T.Vector3(),legEnd=new T.Vector3(),direction=new T.Vector3(),up=new T.Vector3(0,1,0);
      motions.push({parent,tick:t=>{
        for(let i=0;i<36;i++) {
          const x=((i*.45+t*(.19+.065*Math.sin(i*3.2)))%16)-8,z=-2+Math.sin(x*.7)*.65+.085*Math.sin(i*2.1+x);
          const ground=washHeight(x*.52,z*.52-.56)/.52;
          for(let body=0;body<3;body++) {
            pose.position.set(x+body*.075,ground+.08+Math.sin(t*14+i)*.008,z);pose.rotation.set(0,0,0);pose.scale.set(body===0?1.24:body===1?.72:.87,body===1?.47:.66,body===1?.55:.82);
            pose.updateMatrix();ants.setMatrixAt(i*3+body,pose.matrix);
          }
          for(let side=0;side<2;side++){
            pose.position.set(x+.17,ground+.099+Math.sin(t*14+i)*.008,z+(side?1:-1)*.043);
            pose.rotation.set(0,0,0);pose.scale.setScalar(1);pose.updateMatrix();antEyes.setMatrixAt(i*2+side,pose.matrix);
          }
          antEyes.instanceMatrix.needsUpdate=true;
          for(let l=0;l<6;l++){
            const side=l%2?1:-1,row=Math.floor(l/2)-1;
            legStart.set(x+.075+row*.026,ground+.079,z+side*.023);
            legEnd.set(x+.075+row*.098+.029*Math.sin(t*12+i+(row+Number(side>0))*Math.PI),ground+.012+.019*Math.max(0,Math.cos(t*12+i+(row+Number(side>0))*Math.PI)),z+side*.113);
            direction.subVectors(legEnd,legStart);pose.position.copy(legStart).lerp(legEnd,.5);
            pose.scale.set(1,direction.length(),1);pose.quaternion.setFromUnitVectors(up,direction.normalize());
            pose.updateMatrix();legs.setMatrixAt(i*6+l,pose.matrix);
          }
          const fragment=.70+.25*Math.sin(i*2.4);
          pose.position.set(x+.205,ground+.109+.004*Math.sin(t*12+i),z);pose.scale.set(.7*fragment,fragment,.10);pose.rotation.set(.25+.13*Math.sin(i),0,.55+.09*Math.sin(t*9+i));pose.updateMatrix();leaves.setMatrixAt(i,pose.matrix);
        }
        legs.instanceMatrix.needsUpdate=ants.instanceMatrix.needsUpdate=leaves.instanceMatrix.needsUpdate=true;
      }});
    }
    {
      const mat=new T.SpriteMaterial({transparent:true,depthWrite:false,alphaTest:.02});
      const cricket=new T.Sprite(mat);cricket.visible=false;parent.add(cricket);
      mat.map=texture('/wild-media/jimmitty-cutout-v1.webp',()=>{mat.needsUpdate=true;cricket.visible=true;});
      cricket.center.set(.5,0);cricket.scale.set(.24,.28,1);cricket.userData.sourceAsset='/wild-media/jimmitty-cutout-v1.webp';
      motions.push({parent,tick:t=>{
        const step=Math.floor(t/3.4),phase=t%3.4,flight=Math.min(1,Math.max(0,(phase-1.65)/.48));
        const angle=(step+flight)*.17,arc=4*flight*(1-flight);
        cricket.position.set(5*Math.sin(angle),.05+.24*arc,-7+2.5*Math.cos(angle));
        const crouch=phase>1.42&&phase<1.65?(phase-1.42)/.23:0;
        cricket.scale.set(.24,.28*(1-.18*crouch),1);
        const landing=Math.max(0,1-Math.abs(phase-2.21)/.08);
        cricket.scale.y*=1-.12*landing+.015*Math.sin(t*5);
        cricket.material.rotation=.16*arc*(1-2*flight)+.025*Math.sin(t*6);
      }});
    }
  }
  const exhibits=[];
  function readingStand(parent,x,z,title,reading) {
    box(parent,.12,1.12,.12,material(0x715e42),x,.56,z);
    const canvas=document.createElement('canvas');canvas.width=640;canvas.height=144;
    const g=canvas.getContext('2d');g.fillStyle='#102631';g.fillRect(0,0,640,144);
    g.fillStyle='#fff5d7';g.textAlign='center';g.textBaseline='middle';
    g.font='bold 54px system-ui';g.fillText(title,320,72,600);
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;textures.add(map);
    const sign=mesh(parent,new T.BoxGeometry(2.1,.48,.07),new T.MeshBasicMaterial({map}),x,1.35,z);
    sign.userData.reading=reading;exhibits.push(sign);
  }
  let emeraldFrame;
  function buildGrove(parent) {
    emeraldFrame=document.createElement('iframe');
    emeraldFrame.title='Emerald Wisdom sky animation';
    emeraldFrame.tabIndex=-1;emeraldFrame.setAttribute('aria-hidden','true');
    emeraldFrame.style.cssText='position:fixed;inset:0;width:512px;height:320px;pointer-events:none;z-index:-2;border:0';
    emeraldFrame.onload=()=>{
      if(disposed)return;
      const doc=emeraldFrame.contentDocument,canvas=doc.getElementById('emeraldSkyCanvas');
      if(!canvas)return;
      const groveToggle=doc.getElementById('motionToggle');
      if(groveToggle?.getAttribute('aria-pressed')==='false')groveToggle.click();
      doc.getElementById('emeraldSky').scrollIntoView();
      doc.querySelector('button[data-sky-mode="night"]')?.click();
      const map=new T.CanvasTexture(canvas);textures.add(map);map.colorSpace=T.SRGBColorSpace;
      map.generateMipmaps=false;map.minFilter=T.LinearFilter;map.wrapS=T.MirroredRepeatWrapping;map.repeat.x=4;
      mesh(parent,new T.SphereGeometry(80,64,28,0,Math.PI*2,0,Math.PI/2),new T.MeshBasicMaterial({map,side:T.BackSide,fog:false}),0,0,2);
      let last=-1;motions.push({parent,tick:t=>{if(t-last>.25){map.needsUpdate=true;last=t;}}});
    };
    emeraldFrame.src=world.path+'#emeraldSky';document.body.prepend(emeraldFrame);
    sky(parent,0x669491,0xffe6ad);const soil=ground(parent,0x705d42,.09);
    function forestSurface(mat,asset,repeatX,repeatY){
      fetch('https://api.polyhaven.com/files/'+asset).then(response=>response.json()).then(files=>{
        const url=files.diffuse?.['1k']?.jpg?.url;
        if(disposed||!url)return;
        texture(url,map=>{
          map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(repeatX,repeatY);
          mat.color.setHex(0xffffff);mat.map=map;mat.needsUpdate=true;
        });
      }).catch(()=>{});
    }
    forestSurface(soil.material,'forrest_ground_01',48,48);
    const limbs=[],leaves=[];
    function limb(start,end,radius){limbs.push({start,end,radius});}
    for(let tree=0;tree<12;tree++){
      const angle=tree*2.39996,radius=15+tree%4*4.6;
      const foot=new T.Vector3(Math.sin(angle)*radius,0,2+Math.cos(angle)*radius);
      const crown=foot.clone().add(new T.Vector3(1.2*Math.sin(angle),5+tree%5,-1.1*Math.cos(angle)));
      limb(foot,crown,.48);
      for(let n=0;n<6;n++){
        const a=angle+n*1.047,anchor=foot.clone().add(new T.Vector3(1.9*Math.cos(a),.03,1.9*Math.sin(a)));
        limb(anchor,foot.clone().lerp(crown,.24+.035*(n%3)),.20);
      }
      for(let j=0;j<7;j++){
        const a=angle+j*2.4;
        const fork=crown.clone().add(new T.Vector3(2*Math.sin(a),.4+j%3,2*Math.cos(a)));
        const tip=fork.clone().add(new T.Vector3(1.7*Math.sin(a+.4),1,1.7*Math.cos(a+.4)));
        limb(crown,fork,.21);limb(fork,tip,.11);
        const root=fork.clone();root.y=j%3===0?0:1+j%4;limb(root,fork,.05);
        for(let n=0;n<44;n++){
          const b=n*2.4+a,d=2*Math.sqrt(n/44);
          leaves.push([tip.x+d*Math.cos(b),tip.y+.6*Math.cos(n*1.7)-.3*d,tip.z+d*Math.sin(b),b]);
        }
      }
    }
    const up=new T.Vector3(0,1,0);
    const bark=material(0x655441);forestSurface(bark,'chinese_hackberry_bark',1,2);
    instances(parent,new T.CylinderGeometry(.66,1,1,9),bark,limbs.length,(p,i)=>{
      const {start,end,radius}=limbs[i],axis=end.clone().sub(start);
      p.position.copy(start).lerp(end,.5);p.scale.set(radius,axis.length(),radius);p.quaternion.setFromUnitVectors(up,axis.normalize());
    });
    const blade=new T.Shape();blade.moveTo(0,0);blade.quadraticCurveTo(.19,.27,0,.54);blade.quadraticCurveTo(-.16,.29,0,0);
    const foliage=instances(parent,new T.ShapeGeometry(blade,3),material(0xffffff,{side:T.DoubleSide}),leaves.length,(p,i)=>{
      const [x,y,z,a]=leaves[i];p.position.set(x,y,z);p.rotation.set(.8+.5*Math.sin(a),a,a*.6);
    });
    const shade=new T.Color();
    leaves.forEach((leaf,i)=>foliage.setColorAt(i,shade.setHSL(.21+.025*Math.sin(i),.34,.18+.14*(.5+.5*Math.cos(i)))));
    const groveMaterial=new T.MeshBasicMaterial({side:T.DoubleSide,fog:false});
    const grove=mesh(parent,new T.CylinderGeometry(39,39,33,96,1,true),groveMaterial,0,11,2);
    grove.visible=false;
    groveMaterial.map=texture(world.regions[0].art,tex=>{
      tex.wrapS=T.MirroredRepeatWrapping;
      tex.repeat.set(4,1);
      tex.needsUpdate=true;
      groveMaterial.needsUpdate=true;
      grove.visible=true;
    });
    const wind={value:0};
    function breeze(batch,strength){
      batch.material.onBeforeCompile=shader=>{
        shader.uniforms.groveTime=wind;
        shader.vertexShader='uniform float groveTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\nfloat gust=sin(groveTime*1.4+instanceMatrix[3].x*.32+instanceMatrix[3].z*.18);transformed.x+=position.y*gust*'+strength.toFixed(3)+';');
      };
      batch.material.customProgramCacheKey=()=>'grove-wind-'+strength;
    }
    breeze(foliage,.28);
    const grass=instances(parent,new T.ShapeGeometry(blade,2),material(0x647742,{side:T.DoubleSide}),3200,(p,i)=>{
      const a=i*2.399963,r=10+23*Math.sqrt((i*.618034)%1);
      p.position.set(r*Math.sin(a),-.08,2+r*Math.cos(a));p.rotation.y=a;
      p.scale.set(.16,.5+.55*(i%13)/13,1);
    });
    breeze(grass,.48);
    const litter=instances(parent,new T.ShapeGeometry(blade,2),material(0xffffff,{side:T.DoubleSide}),1900,(p,i)=>{
      const a=i*2.399963,r=10+24*Math.sqrt((i*.618034)%1),x=r*Math.sin(a),z=2+r*Math.cos(a);
      const edge=Math.min(1,Math.max(0,(Math.abs(x)-4)/7));
      p.position.set(x,-.025+edge*.09*(Math.sin(x*.7+z*.28)+.5*Math.cos(z*.8)),z);
      p.rotation.set(-1.5,0,a);p.scale.setScalar(.25+.4*(i%11)/11);
    });
    for(let i=0;i<litter.count;i++)litter.setColorAt(i,shade.setHSL(.08+.02*Math.sin(i),.35,.18+.07*Math.cos(i)));

    motions.push({parent,tick:t=>{wind.value=t;}});
    // Shared geometry lets each animal present a solid silhouette from every angle.
    const sphere=new T.SphereGeometry(1,12,8), parts=[], actors=[];
    const shape=(group,x,y,z,w,h,d,color,tilt=0)=>{
      const piece=new T.Object3D();group.add(piece);piece.position.set(x,y,z);
      piece.scale.set(w,h,d);piece.rotation.z=tilt;parts.push({piece,color});return piece;
    };
    function contour(group,sections,color){
      const vertices=[],indices=[],sides=14;
      sections.forEach(([x,y,width,height],i)=>{
        const before=sections[Math.max(0,i-1)],after=sections[Math.min(sections.length-1,i+1)];
        const dx=after[0]-before[0],dy=after[1]-before[1],length=Math.hypot(dx,dy)||1;
        for(let j=0;j<sides;j++){
          const theta=2*Math.PI*j/sides,lift=height*Math.cos(theta);
          vertices.push(x-dy/length*lift,y+dx/length*lift,width*Math.sin(theta));
          if(i){const b=i*sides+j,c=i*sides+(j+1)%sides;indices.push(b-sides,c-sides,b,c-sides,c,b);}
        }
      });
      const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
      geom.setIndex(indices);geom.computeVertexNormals();return mesh(group,geom,material(color,{side:T.DoubleSide}));
    }
    const species=[
      ['deer',1.15,0x9a6844],['elephant',2.45,0x847d77],['dog',.73,0xa86c42],
      ['monkey',.67,0x92724e],['bull',1.54,0x53443b],['peacock',.85,0x19767c],
      ['mouse',.23,0x88776c],['serpent',.49,0x697749],['turtle',.46,0x717146],['hare',.48,0xb09a7c]
    ];
    species.forEach(([kind,size,color],i)=>{
      const root=new T.Group();parent.add(root);root.scale.setScalar(size);
      const legs=[],spine=[],extras=[];
      const low=kind==='turtle',bird=kind==='peacock',snake=kind==='serpent',elephant=kind==='elephant';
      // Hip and shoulder height, head height, rib width and depth, neck and muzzle radii.
      const profiles={
        deer:[.91,1.03,1.63,.21,.27,.11,.085],
        elephant:[.75,1.01,1.28,.42,.44,.26,.16],
        dog:[.64,.81,1.10,.205,.26,.14,.09],
        monkey:[.52,.73,1.11,.19,.23,.13,.105],
        bull:[.78,1.02,1.21,.36,.40,.25,.15],
        peacock:[.65,.79,1.40,.19,.20,.08,.045],
        mouse:[.25,.42,.49,.22,.20,.145,.052],
        turtle:[.18,.29,.33,.40,.15,.09,.07],
        hare:[.41,.62,.91,.23,.26,.14,.08]
      };
      const [hip,belly,face,girth,depth,neck,nose]=profiles[kind]||[];
      if(snake){
        const sections=Array.from({length:29},(_,j)=>{
          const u=j/28,r=j===28?.006:j<4?[.025,.14,.15,.085][j]:.13*(1-u)**.65;
          return [1.15-u*2.5,.14,r,r*.8];
        });
        const snakeMesh=contour(root,sections,color);
        spine.push(snakeMesh);snakeMesh.userData.rest=snakeMesh.geometry.attributes.position.array.slice();
      }else{
        contour(root,[
          [-.83,belly,.008,.015],[-.68,belly,girth*.8,depth*.83],[-.47,belly,girth,depth],
          [-.10,belly+.03,girth*.86,depth*.85],[.26,belly+.015,girth,depth*1.04],
          [.46,belly+.09,girth*.78,depth*.86],[.54,(belly+face)/2+.045,neck,neck*1.15],
          [.61,face,neck*1.10,neck*1.20],[.75,face+.015,elephant?.27:neck,elephant?.25:neck],
          [.93,face-.045,nose,nose*.82],[bird?1.18:1.04,face-.065,.007,.012]
        ],color);
        if(low)contour(root,[[-.82,.39,.01,.015],[-.58,.46,.38,.22],[-.15,.51,.48,.27],[.29,.48,.42,.24],[.56,.40,.23,.14],[.65,.38,.01,.01]],0x484d32);
        for(const side of [-1,1]){
          shape(root,.79,face+.055,side*(elephant?.26:neck*.92),.038,.04,.035,0x211d18);
          if(!low&&!bird)shape(root,.57,face+(kind==='hare'?.38:.17),side*.22,
            elephant?.27:.09,kind==='hare'?.34:elephant?.31:.16,elephant?.09:.07,color,.14);
          if(kind==='bull'||kind==='deer')shape(root,.59,face+.31,side*.22,.045,.22,.045,0xb4a385,-.28);
          if(elephant)shape(root,.96,.91,side*.17,.23,.05,.05,0xe6d6ac,.16);
        }
        if(elephant)extras.push(contour(root,[[.90,face-.04,.17,.18],[.99,.96,.14,.15],[1.02,.72,.115,.12],[1.04,.48,.092,.095],[1.13,.30,.074,.075],[1.23,.31,.057,.06],[1.27,.36,.035,.04]],color));
        if(bird)for(let j=-4;j<=4;j++)shape(root,-.81,.82,j*.067,.69,.075,.09,j%2?0x23775b:0x386e7b,-.18);
        if(['mouse','monkey','dog','bull','deer'].includes(kind))shape(root,-.76,belly,0,kind==='mouse'?.55:.34,.065,.07,color,kind==='monkey'?-.8:.35);
        for(const x of bird?[0]:[-.44,.45])for(const side of [-1,1]){
          const joint=new T.Group();root.add(joint);joint.position.set(x,hip,side*girth*.72);
          const width=elephant?.16:kind==='bull'?.105:kind==='hare'&&x<0?.12:low?.075:bird?.034:.06;
          const hind=x<0, bend=hind?.10:-.045;
          const upper=hip*.48, lower=hip-upper;
          contour(joint,[[0,.06,width*.65,width*.8],[0,0,width*1.35,width*1.55],[bend*.55,-upper*.58,width,width*1.1],[bend,-upper,width*.72,width*.77]],color);
          const shin=new T.Group();joint.add(shin);shin.position.set(bend,-upper,0);
          const hock=hind?-.16:.02;
          contour(shin,[[0,.015,width*.72,width*.77],[hock*.5,-lower*.3,width*.74,width*.82],[hock,-lower*.56,width*.59,width*.62],[-bend,-lower+.055,width*.51,width*.57],[.04-bend,-lower+.026,width*.61,width*.57]],color);
          shape(shin,.045-bend,-lower+.04,0,width*1.25,.04,width*.8,low?color:0x584d43);
          legs.push({joint,shin,phase:(x>0)!==(side>0)?Math.PI:0});
        }
      }
      actors.push({root,legs,spine,extras,kind,size,index:i});
    });
    const bodies=new T.InstancedMesh(sphere,material(0xffffff),parts.length);
    bodies.frustumCulled=false;bodies.instanceMatrix.setUsage(T.DynamicDrawUsage);parent.add(bodies);
    parts.forEach(({color},i)=>bodies.setColorAt(i,new T.Color(color)));
    const relative=new T.Matrix4(),matrix=new T.Matrix4();
    function poseWildlife(t){
      parent.updateWorldMatrix(true,false);relative.copy(parent.matrixWorld).invert();
      for(const actor of actors){
        const {root,index,kind,legs,spine,extras}=actor;
        const deck=['dog','hare','peacock'].includes(kind),r=deck?3.7:11+index%3;
        const speed=kind==='turtle'?.024:kind==='elephant'?.032:.089;
        const angle=index*.628+t*speed+.15*Math.sin(t*speed*2+index);
        const stride=t*speed*r*(kind==='elephant'?2.2:6)/actor.size+index;
        root.position.set(r*Math.sin(angle),kind==='hare'?.23*Math.max(0,Math.sin(stride)):0,2-r*Math.cos(angle));
        root.rotation.y=-angle;
        for(const {joint,shin,phase} of legs){
          const step=stride+phase;
          joint.rotation.z=.28*Math.sin(step);
          shin.rotation.z=-.42*Math.max(0,Math.cos(step));
        }
        for(const part of spine){
          const pos=part.geometry.attributes.position,rest=part.userData.rest;
          for(let j=0;j<pos.count;j++)pos.setZ(j,rest[j*3+2]+.23*Math.sin(stride+rest[j*3]*3));
          pos.needsUpdate=true;
        }
        extras.forEach(part=>part.rotation.x=.10*Math.sin(stride*.55));
        const cycle=Math.floor((t+index*2)/(kind==='dog'?37:29));
        if(wildlifeCall&&['dog','monkey','peacock'].includes(kind)&&actor.cycle!==undefined&&cycle!==actor.cycle)wildlifeCall(kind,root.position);
        actor.cycle=cycle;root.updateWorldMatrix(false,true);
      }
      parts.forEach(({piece},i)=>bodies.setMatrixAt(i,matrix.multiplyMatrices(relative,piece.matrixWorld)));
      bodies.instanceMatrix.needsUpdate=true;
    }
    poseWildlife(0);motions.push({parent,tick:poseWildlife});
  }
  function buildArchive(parent) {
    sky(parent,0x060a21,0x34335f);
    box(parent,18,.3,18,material(0x344663),0,-.17,2);
    const surface=texture('/assets/deep-space/worlds/cobalt-032.webp');
    const globe=mesh(parent,new T.SphereGeometry(3,64,40),material(0xffffff,{map:surface}),0,4,-9);
    const rings=new T.Group();
    rings.position.copy(globe.position);
    rings.rotation.set(1.15,.1,-.3);
    parent.add(rings);
    // Dust density varies across the disk, with a clear gap near the outer edge.
    for(let i=0;i<36;i++){
      if(i>=25&&i<=27)continue;
      const radius=3.48+i*.033;
      const opacity=.12+.32*Math.pow(Math.cos(i*1.71),2);
      mesh(rings,new T.RingGeometry(radius,radius+.032,96),
        material(0xaaa497,{side:T.DoubleSide,transparent:true,opacity,depthWrite:false}));
    }
    photo(parent,world.regions[0].art,3,3,-5,3,-4);
    motions.push({parent,tick:t=>{globe.rotation.y=t*.03;}});
    // A bank of piano keys recalls the recovered MIDI collection.
    const ivory=material(0xe8dfbf),ebony=material(0x212534);
    for(let i=0;i<14;i++){
      box(parent,.30,.13,1.1,ivory,(i-6.5)*.32,.78,-3);
      if(![2,6].includes(i%7))box(parent,.16,.12,.62,ebony,(i-6)*.32,.9,-3.2);
    }
    box(parent,4.8,.72,1.3,material(0x594838),0,.36,-3);
    readingStand(parent,-2.5,0,'Original MIDI Relics','First Orbit preserves a recovered 51-track MIDI jukebox and links back to the original web archive.');
    readingStand(parent,2.5,0,'Sandy’s Angels','Sandy’s Angels is one of the restored First Orbit memories. Its original MIDI file is angelswatching.mid.');
  }
  function buildReadingHall(parent) {
    sky(parent,0x040720,0x282247);
    const library=[
      ['/paths-of-wisdom.html',0x4fca9c,.95,1.18,.20],
      ['/scripture-nexus.html#life-restored',0xe68b61,.82,1.12,.32],
      ['/scripture-nexus.html#guidance',0x68bdec,.76,1.30,.16],
      ['/scripture-nexus.html#books',0xe4be60,1.02,1.02,.30],
      ['/beyond-the-grave.html',0xab83eb,.80,1.20,.23]
    ];
    library.forEach(([path,color,width,height,depth],index)=>{
      const orbit=new T.Group();parent.add(orbit);
      const titles=['Paths of Wisdom','Life Restored','Life Guidance','Book Explorer','Beyond the Grave'];
      const subtitles=['Explore paths of faith and wisdom','Ten accounts of life restored','Bring a question to Scripture','Choose a book, chapter and verse','Explore the resurrection accounts'];
      const leathers=['#154740','#743b42','#223e69','#674023','#403255'];
      const gold='#e6c48b', art=document.createElement('canvas');
      art.width=512;art.height=704;
      const ink=art.getContext('2d');
      ink.fillStyle=leathers[index];ink.fillRect(0,0,512,704);
      // Repeatable fine grain and individually drawn emblems.
      for(let i=0;i<9000;i++){
        ink.fillStyle=i%2?'rgba(255,236,205,.065)':'rgba(12,6,0,.12)';
        ink.fillRect((i*6719%9973)%512,(i*3779%9949)%704,2,2);
      }
      ink.strokeStyle=ink.fillStyle=gold;ink.lineWidth=3;
      for(const m of [20,30])ink.strokeRect(m,m,512-2*m,704-2*m);
      ink.save();ink.translate(256,290);
      const line=(points)=>{ink.beginPath();points.forEach(([x,y],i)=>i?ink.lineTo(x,y):ink.moveTo(x,y));ink.stroke();};
      const disc=(x,y,r)=>{ink.beginPath();ink.arc(x,y,r,0,Math.PI*2);ink.fill();};
      if(index===0){
        line([[-135,60],[-63,-46],[-10,16],[48,-76],[138,60]]);
        line([[0,90],[30,66],[-12,48],[4,30]]);disc(-85,-85,10);
      }else if(index===1){
        disc(0,-52,28);line([[-135,64],[-60,-5],[10,40],[66,4],[136,64]]);
        for(let i=0;i<9;i++){const t=Math.PI*i/8;line([[42*Math.cos(t),-52-42*Math.sin(t)],[62*Math.cos(t),-52-62*Math.sin(t)]]);}
      }else if(index===2){
        for(let i=0;i<4;i++){ink.beginPath();ink.moveTo(-130,16*i);ink.bezierCurveTo(-50,-70+16*i,45,66+16*i,130,-14+16*i);ink.stroke();}
        line([[0,-42],[0,-105],[45,-52],[0,-52]]);
      }else if(index===3){
        for(let i=0;i<5;i++){ink.save();ink.rotate((i-2)*.24);ink.strokeRect(-18,-92,36,122);ink.restore();}
        line([[-102,74],[0,92],[102,74]]);
      }else{
        const stars=[[-109,38],[-69,-32],[-10,-55],[44,-8],[112,-78]];
        line(stars);for(const [x,y] of stars)disc(x,y,6);
        ink.beginPath();ink.arc(-35,-85,24,.2,2.7);ink.stroke();
      }
      ink.restore();ink.textAlign='center';ink.font='bold 44px Georgia';ink.fillText(titles[index],256,493,410);
      ink.font='italic 25px Georgia';ink.fillText(subtitles[index],256,548,405);
      const map=new T.CanvasTexture(art);map.colorSpace=T.SRGBColorSpace;textures.add(map);
      const cover=material(leathers[index],{roughness:.72});
      mesh(orbit,new T.PlaneGeometry(width,height),material(0xffffff,{map}),0,0,depth/2+.052);
      const brass=material(0xb48a50,{metalness:.65,roughness:.4});
      if(index===0||index===3)for(const x of [-1,1])for(const y of [-1,1])
        box(orbit,.12,.10,.04,brass,x*(width/2-.035),y*(height/2-.035),depth/2+.055);
      if(index===1||index===3)for(const y of [-.31,.31])
        box(orbit,.15,.045,depth+.13,brass,width/2-.035,y,0);
      for(let i=1;i<7;i++)box(orbit,.009,height*.97,.003,cover,width/2,0,depth*(i/7-.5));

      box(orbit,width, height,depth,material(0xf1dec0),0,0,0);
      for(const side of [-1,1])box(orbit,width+.06,height+.07,.05,cover,0,0,side*(depth/2+.025));
      box(orbit,.09,height+.07,depth+.10,cover,-width/2,0,0);
      for(let band=0;band<=index;band++)
        box(orbit,.14,.035,depth+.12,material(0xc99b54),-width/2,(band-(index/2))*.16,0);
      // Feather the light on both sides of the thin core, as on the Nexus orb.
      const haloMaterial=new T.ShaderMaterial({
        uniforms:{tint:{value:new T.Color(color)},strength:{value:.4}},
        vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader:'uniform vec3 tint;uniform float strength;varying vec2 vUv;void main(){float d=abs(length(vUv-.5)*2.36-.98);float a=exp(-d*35.)*strength;gl_FragColor=vec4(tint,a);}',
        transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide
      });
      mesh(orbit,new T.PlaneGeometry(2.36,2.36),haloMaterial,0,0,0);
      mesh(orbit,new T.TorusGeometry(.98,.010,6,96),new T.MeshBasicMaterial({color}),0,0,0);
      const veil=new T.MeshBasicMaterial({color,transparent:true,opacity:.16,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending});
      const ribbons=[];
      for(let j=0;j<2;j++){
        const ribbon=mesh(orbit,new T.TorusGeometry(1.01+j*.055,.032,6,60,Math.PI*1.45),veil,0,0,0);
        ribbon.rotation.x=.22+j*.25;ribbons.push(ribbon);
      }
      const hit=mesh(orbit,new T.SphereGeometry(1,16,12),new T.MeshBasicMaterial({visible:false}),0,0,0);
      hit.userData.storyPath=path;exhibits.push(hit);
      hit.userData.bookGlow=veil;
      const move=t=>{
        haloMaterial.uniforms.strength.value=(.38+veil.opacity)*(.90+.10*Math.sin(t*1.6+index));
        const angle=index*Math.PI*2/library.length+t*.045;
        orbit.position.set(8*Math.sin(angle),2+.38*Math.sin(angle*2),31-4.2*Math.cos(angle));
        orbit.rotation.y=Math.atan2(-orbit.position.x,20-orbit.position.z);
        orbit.rotation.y+=.23*Math.sin(angle*2);
        orbit.rotation.z=.09*Math.sin(angle);
        ribbons.forEach((r,j)=>r.rotation.z=t*.19+j*Math.PI);
      };
      move(0);motions.push({parent,tick:move});
    });
  }
  function buildFaithArchive(parent) {
    sky(parent,0x090e26,0x504764);
    ground(parent,0x777384,.08);
    mountains(parent,0x56546b);
    const moon=photo(parent,world.regions[0].art,12,12,0,11,-30);
    moon.material.transparent=true;
    const stories=[
      ['Daniel and the Lions’ Den','daniel-lions-den','lion-den-faith','Daniel 6 follows Daniel as he continues to pray despite a royal decree and faces the lions’ den.'],
      ['Samson: Strength Given','samson-strength','samson-strength','Judges 13–16 follows Samson’s calling, his choices, their consequences, and his final prayer.'],
      ['Choice in the Garden','adam-eve-eden','adam-and-eve','Genesis 1–3 tells of Adam and Eve in the garden and explores choice, responsibility, and care after failure.'],
      ['The Ransom and the Promise','jesus-ransom-promise','jesus-ransom-promise','Matthew 20 and Luke 23 connect Jesus’ words about giving his life with the promise he makes to a man crucified beside him.'],
      ['Baby Moses','baby-moses-nile','baby-moses','Exodus 1–2 tells how a mother, a sister, and Pharaoh’s daughter help preserve a child’s life among the reeds.']
    ];
    stories.forEach(([title,art,path,reading],index)=>{
      const angle=(index-2)*.52;
      const station=new T.Group();
      station.position.set(6*Math.sin(angle),0,2-6*Math.cos(angle));
      station.rotation.y=-angle;
      parent.add(station);
      box(station,2.72,.15,.65,material(0x686379),0,.08,0);
      box(station,2.70,1.65,.14,material(0x928767),0,2.6,-.10);
      const panel=photo(station,'/assets/faith/'+art+'-hero.webp',2.6,1.55,0,2.6,0);
      panel.userData.storyPath='/'+path;exhibits.push(panel);
      readingStand(station,0,.32,title,reading);
    });
  }
  world.regions.forEach((region,index)=>{
    const child=new T.Group();child.name=region.name;child.visible=index===0;group.add(child);regions.push(child);
    if(world.id==='rainbow')buildRainbow(child,index);
    else if(world.id==='fathers')buildFathers(child,index);
    else if(world.id==='wild')buildWild(child,index);
    else if(world.id==='emerald')buildGrove(child);
    else if(world.id==='first')buildArchive(child);
    else if(world.id==='faith')buildFaithArchive(child);
    else buildReadingHall(child);
  });
  return {
    group,world,scanHands,get exhibits(){return exhibits.filter(target=>{let node=target;while(node&&node!==regions[current])node=node.parent;return !!node;});},
    get regionIndex(){return current;},
    get region(){return regionFor(world,current);},
    setRegion(index=0){stopFieldClip();const next=regionFor(world,index);current=world.regions.indexOf(next);regions.forEach((r,i)=>r.visible=i===current);return next;},
    canWalk(x,z){return canWalkRegion(regionFor(world,current),x,z);},
    update(time){if(!disposed)for(const motion of motions)if(motion.parent===regions[current])motion.tick(time);},
    dispose(){
      if(disposed)return;disposed=true;emeraldFrame?.remove();stopFieldClip();group.removeFromParent();
      const geometries=new Set(),materials=new Set();
      group.traverse(object=>{
        if(object.geometry)geometries.add(object.geometry);
        for(const mat of [object.material].flat().filter(Boolean))materials.add(mat);
        if(object.isInstancedMesh)object.dispose();
      });
      for(const geo of geometries)geo.dispose();for(const mat of materials)mat.dispose();for(const tex of textures)tex.dispose();
      group.clear();motions.length=0;assets.clear();
    }
  };
}
