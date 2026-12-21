import {decode,encode} from 'fast-png'
import jpeg from 'jpeg-js'
import {MediaError} from '@metaontic/media-shared'
import { imageMetadata } from './metadata.js'

export function pixels(bytes:Uint8Array){
 const meta=imageMetadata(bytes)
 if(meta.extension==='webp')throw new MediaError('IMAGE_UNSUPPORTED')
 try{
 if(meta.extension==='jpg')return jpeg.decode(bytes,{useTArray:true,tolerantDecoding:false,maxResolutionInMP:16,maxMemoryUsageInMB:192})
 const image=decode(bytes,{checkCrc:true})
 const {width,height,channels,data}=image
 if(image.depth!==8||image.palette||data.length!==width*height*channels)throw new MediaError('IMAGE_UNSUPPORTED')
 const rgba=new Uint8Array(width*height*4)
 for(let i=0;i<width*height;i++){
 const k=i*channels
 rgba[i*4]=data[k]
 rgba[i*4+1]=data[k+(channels>=3?1:0)]
 rgba[i*4+2]=data[k+(channels>=3?2:0)]
 rgba[i*4+3]=channels%2===0?data[k+channels-1]:255
 }
 return {data:rgba,width,height}
 }catch(e){if(e instanceof MediaError)throw e;throw new MediaError('IMAGE_INVALID')}
}

// 保持统一缩放因子，默认补透明边。只有明确选择 cover 才允许中心裁切。
export function resize(bytes:Uint8Array,width:number,height:number,fit:'contain'|'cover'){
 const src=pixels(bytes)
 const scale=(fit==='cover'?Math.max:Math.min)(width/src.width,height/src.height)
 const output=new Uint8Array(width*height*4)
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
 const u=(x+.5-width/2)/scale+src.width/2
 const v=(y+.5-height/2)/scale+src.height/2
 if(u<0||v<0||u>=src.width||v>=src.height)continue
 const a=Math.max(0,u-.5),b=Math.max(0,v-.5),i=Math.floor(a),j=Math.floor(b)
 const right=Math.min(i+1,src.width-1),bottom=Math.min(j+1,src.height-1)
 const dx=a-i,dy=b-j
 for(let c=0;c<4;c++){
 const sample=(r:number)=>src.data[(r*src.width+i)*4+c]*(1-dx)+src.data[(r*src.width+right)*4+c]*dx
 output[(y*width+x)*4+c]=Math.round(sample(j)*(1-dy)+sample(bottom)*dy)
 }
 }
 return encode({width,height,data:output,channels:4})
}
