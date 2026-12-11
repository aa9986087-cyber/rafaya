import * as Three from 'three';
import { model, modelFar, modelKey, SETS } from './js/models.js';
import { unpack } from './js/sim.js';
import { B, ROAD_IDS } from './js/data.js';

const matRules={
 matte:{rough:.9}, paint:{rough:.62,metal:.18}, metal:{rough:.55,metal:.3}, shiny:{rough:.28,metal:.3},
 glass:{rough:.22,metal:.25}, glow:{basic:true,color:[1.5,1.18,.82]},
 lights:{basic:true,color:[1.3,1.0,.72]}, strata:{rough:.9}, asphalt:{color:[.078,.081,.09],rough:.94},
 curb:{color:[.267,.226,.154],rough:.85}, markings:{color:[.59,.50,.34],rough:.85},
};
function kind(id){
 if(id.includes('mosque'))return 'm';
 return {h:'h',biz:'s',mil:'x',z:'d',p:'p',road:'a',zra:'f'}[B[id]?.cat]||'v';
}
function joinGeometry(geometries){
 const positions=[],normals=[],colors=[];
 for(const g of geometries){
  const pos=g.attributes.position,n=g.attributes.normal,c=g.attributes.color,ix=g.index;
  for(let j=0;j<(ix?.count||pos.count);j++){
   const k=ix?ix.getX(j):j;
   positions.push(pos.getX(k),pos.getY(k),pos.getZ(k));
   normals.push(n?n.getX(k):0,n?n.getY(k):1,n?n.getZ(k):0);
   colors.push(c?c.getX(k):1,c?c.getY(k):1,c?c.getZ(k):1);
  }
 }
 const g=new Three.BufferGeometry();
 g.setAttribute('position',new Three.Float32BufferAttribute(positions,3));
 g.setAttribute('normal',new Three.Float32BufferAttribute(normals,3));
 g.setAttribute('color',new Three.Float32BufferAttribute(colors,3));
 return g;
}
export async function packet({plot,c,p,r=17,night=false,outpost=false}){
 const state=unpack(await (await fetch('town-'+plot+'.json')).text());
 const size=100,width=50;
 const parts=[],geos=[],mats={};
 const seen=new Map(), groups=new Map(),meshCache=new Map(),rows=[];
 const pos=new Three.Object3D();
 const flat=new Three.PlaneGeometry(1,1).rotateX(-Math.PI/2);
 const geoOf=g=>{
  if(seen.has(g))return seen.get(g);
  if(!g.boundingBox)g.computeBoundingBox();
  const attrs={};
  for(const [name,a] of Object.entries(g.attributes))attrs[name]={a:a.array,n:a.itemSize,norm:a.normalized};
  const id=geos.length;
  geos.push({attrs,index:g.index?.array||null,hy:g.boundingBox.max.y});seen.set(g,id);return id;
 };
 const put=(g,set,tile,x,z,y=0,sz=1,sy=sz,sx=sz,turn=0)=>{
  const geo=geoOf(g),key=geo+':'+set+':'+Math.floor((x-width)/7)+':'+Math.floor((z-width)/7);
  if(!groups.has(key))groups.set(key,{geo,set,m:[],tiles:[]});
  const batch=groups.get(key);
  pos.position.set(x,y,z);pos.rotation.set(0,turn,0);pos.scale.set(sx,sy,sz);pos.updateMatrix();
  batch.m.push(...pos.matrix.elements);batch.tiles.push(tile);
  mats[set]??={vc:!!g.attributes.color,...matRules[set]};
 };
 const at=(x,y)=>x>=0&&y>=0&&x<size&&y<size?state.tiles[y*size+x]:null;
 const isRoad=(x,y)=>ROAD_IDS.includes(at(x,y)?.b?.id);
 for(let y=c[1]-r;y<=c[1]+r;y++)for(let x=c[0]-r;x<=c[0]+r;x++){
  const tile=at(x,y),b=tile?.b;if(!b||!B[b.id]||b.id==='decopart')continue;
  const {id,lvl=0}=b;const index=y*size+x;
  const d=Math.hypot(x-c[0],y-c[1]);
  if(d>r+2||(outpost&&id==='airbase'))continue;
  if(ROAD_IDS.includes(id)){
   const h=isRoad(x-1,y)||isRoad(x+1,y),v=isRoad(x,y-1)||isRoad(x,y+1),w=id==='avenue'?.88:.72;
   put(flat,'curb',-1,x-width+.5,y-width+.5,.020,v?1:.96,1,h?1:.96);
   if(h||!v)put(flat,'asphalt',-1,x-width+.5,y-width+.5,.029,w,1,h?1:w);
   if(v)put(flat,'asphalt',-1,x-width+.5,y-width+.5,.030,1,1,w);
   if(h!==v)put(flat,'markings',-1,x-width+.5,y-width+.5,.031,v?.48:.031,1,h?.48:.031);
   continue;
  }
  const span=B[id].span||1,key=modelKey(id,lvl);
  const g=(d>6.5?modelFar(key,tile.t):null)||model(key,tile.t);if(!g)continue;
  const k=kind(id);
  rows.push([x,y,k,lvl,span]);
  if(!meshCache.has(g)){
   const luminous=SETS.filter(k=>g[k]&&(k==='lights'||k==='glow')).map(k=>g[k]);
   const solid=SETS.filter(k=>g[k]&&!['lights','glow'].includes(k)).map(k=>g[k]);
   meshCache.set(g,{solid:joinGeometry(solid),luminous:night&&luminous.length?joinGeometry(luminous):null});
  }
  const batch=meshCache.get(g);
  if(!batch.solid.attributes.position.count)continue;
  const render=(geo,set)=>put(geo,set,index,x-width+span/2,y-width+span/2,.035,span,span*(b.flat?.18:b.wd>=75?.88:1),span,(b.rot||0)*Math.PI/2);
  render(batch.solid,'matte');
  if(batch.luminous)render(batch.luminous,'lights');

 }
 for(const {geo,set,m,tiles} of groups.values())parts.push({geo,set,m:Float32Array.from(m),tiles:Int32Array.from(tiles)});
 return {c,p,b:rows,snap:{half:width,geos,mats,parts,road:null}};
}
