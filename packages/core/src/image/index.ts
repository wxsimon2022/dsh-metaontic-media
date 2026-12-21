import type {
ImageAsset,ImageReference,ImageEditInput,
  ImageClient,
  ImageGenerateInput,
  ImageGenerateResult,
  ImageRatio,
  StorageProvider,
} from '@metaontic/media-contracts'
import { MediaError,imageSizes as sizes } from '@metaontic/media-shared'
import { z } from 'zod/v4'
import { imageMetadata } from './metadata.js'

import {pixels,resize} from "./resize.js"
export const imageSchema = z.strictObject({
 replace:z.strictObject({articleId:z.string().uuid(),slot:z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),alt:z.string().trim().min(1).max(240).optional()}).optional().describe('指定当前实例的文章及插槽，仅替换该图，返回新文章'),
 size:z.string().regex(/^[1-9]\d{0,3}[x×][1-9]\d{0,3}$/).describe("最终像素宽x高，每边至多4096。原图另存，不自动升档").optional(),quality:z.enum(["preview","high"]).describe("默认 preview；high 可能增加费用，需明确授权").optional(),fit:z.enum(["contain","cover"]).describe("精确输出默认等比补透明边，cover 中心裁切需授权").optional(),
  prompt: z
    .string()
    .trim()
    .min(1)
    .max(12_000)
    .describe(
      'Required visual description, 1–12000 characters. Describe the subject, setting, action, composition, shot, lighting, color, visual style, and any necessary constraints. Be concrete and visually specific.',
    ),
  aspectRatio: z
    .enum(Object.keys(sizes) as ImageRatio[])
    .optional()
    .describe(
      'Optional image width-to-height ratio. Allowed values: 1:1, 4:3, 3:2, 16:9, 3:4, 2:3, or 9:16. Choose for the intended cover, article illustration, or portrait visual. Defaults to 16:9 for purpose=cover and 1:1 otherwise.',
    ),
  count: z
    .literal(1)
    .optional()
    .describe(
      'Number of images to generate. Only 1 is supported and is the default. Do not use repeated calls to bypass this limit.',
    ),
  purpose: z
    .enum(['cover', 'illustration', 'general'])
    .optional()
    .describe(
      'Optional intended use: cover for an article cover, illustration for an in-article image, or general for other visuals. Defaults to general; when aspectRatio is omitted, cover uses 16:9 and other purposes use 1:1.',
    ),
})
export const referenceSchema=z.union([
 z.strictObject({assetId:z.string().uuid().describe('当前实例明确指定的素材编号，优先使用')}),
 z.strictObject({localPath:z.string().min(1).max(160).describe('用户授权放入输出根目录 imports 下的 PNG/JPEG 文件名，不接受任意路径或 URL')})
])
export const inspectSchema=z.strictObject({image:referenceSchema})
export const editSchema=imageSchema.extend({
 images:z.array(referenceSchema).min(1).max(4).describe('按顺序，第一张是编辑底图，其余为已获授权的参考图，在 prompt 中注明用途'),
 aspectRatio:imageSchema.shape.aspectRatio.describe('默认沿用底图比例，偏离原比例时需明确指定目标'),
 prompt:imageSchema.shape.prompt.describe('写明修改区域、必须保持的特征和各图用途，禁止擅自整体重绘')
})
function gcd(a:number,b:number):number{return b?gcd(b,a%b):a}
function closest(value:number){
 return (Object.keys(sizes) as ImageRatio[]).reduce((best,current)=>{
 const distance=(r:ImageRatio)=>{const [w,h]=r.split(':').map(Number);return Math.abs(Math.log(w/h/value))}
 return distance(current)<distance(best)?current:best
 })
}
export class ImageService{
 constructor(private readonly client:ImageClient|undefined,private readonly storage:StorageProvider,private readonly assets=new Map<string,ImageAsset>()){}
 async generate(input:ImageGenerateInput){
 const parsed=imageSchema.safeParse(input)
 if(!parsed.success)throw new MediaError('INVALID_ARGUMENT')
 return this.create(parsed.data,[])
 }
 async edit(input:ImageEditInput){
 const parsed=editSchema.safeParse(input)
 if(!parsed.success)throw new MediaError('INVALID_ARGUMENT')
 return this.create(parsed.data,parsed.data.images)
 }
 private async resolve(ref:ImageReference){
 if('assetId' in ref){
 const asset=this.assets.get(ref.assetId)
 if(!asset)throw new MediaError('IMAGE_INVALID')
 const data=await this.storage.read(asset.path)
 if(!data||data.length!==asset.bytes||imageMetadata(data).mimeType!==asset.mimeType)throw new MediaError('IMAGE_INVALID')
 return {asset,data}
 }
 if(!this.storage.importImage)throw new MediaError('IMAGE_IMPORT_DENIED')
 const data=await this.storage.importImage(ref.localPath)
 pixels(data)
 return {asset:await this.save(data),data}
 }
 async inspect(image:ImageReference){
 const {asset,data}=await this.resolve(image)
 const meta=imageMetadata(data)
 if(meta.width!==asset.width||meta.height!==asset.height)throw new MediaError('IMAGE_INVALID')
 const history=[...this.assets.values()].filter(a=>a.rootId===asset.rootId).map(({id,parentId,version,createdAt})=>({assetId:id,parentId,version,createdAt}))
 return {image:asset,history,latestAssetId:history.at(-1)?.assetId}
 }
 private async save(bytes:Uint8Array,parent?:ImageAsset){
 const {extension,...meta}=imageMetadata(bytes)
 const assetId=crypto.randomUUID(),filename=assetId+'.'+extension
 let path=filename
 try{
 if(this.storage.saveImage)path=await this.storage.saveImage(filename,bytes)
 else await this.storage.write(filename,bytes)
 const actual=await this.storage.read(path)
 if(!actual||actual.length!==bytes.length||!actual.every((b,i)=>b===bytes[i]))throw new Error()
 imageMetadata(actual)
 }catch{throw new MediaError('IMAGE_SAVE_FAILED')}
 const div=gcd(meta.width,meta.height)
 const rootId=parent?.rootId??assetId
 const asset:ImageAsset={assetId,id:assetId,rootId,parentId:parent?.id??null,version:parent?[...this.assets.values()].filter(a=>a.rootId===rootId).length+1:1,createdAt:new Date().toISOString(),path,localPath:path,bytes:bytes.length,format:extension,ratio:meta.width/div+':'+meta.height/div,...meta}
 this.assets.set(assetId,asset)
 return asset
 }
 private async create(input:ImageGenerateInput,refs:ImageReference[]):Promise<ImageGenerateResult>{
 const {prompt,purpose='general',quality='preview',fit='contain'}=input
 const [width,height]=input.size?.split(/[x×]/).map(Number)??[]
 if(width>4096||height>4096||(!width&&input.fit))throw new MediaError('INVALID_ARGUMENT')
 if(!this.client)throw new MediaError('CONFIG_MISSING')
 let parent:ImageAsset|undefined,total=0
 const references=[]
 for(const ref of refs){
 const {data,asset}=await this.resolve(ref)
 total+=data.length
 if(total>24*1024*1024)throw new MediaError('IMAGE_INVALID')
 pixels(data)
 parent??=asset
 references.push({data,mimeType:asset.mimeType})
 }
 const aspectRatio=input.aspectRatio??(width?closest(width/height):parent?closest(parent.width/parent.height):purpose==='cover'?'16:9':'1:1')
 const size=sizes[aspectRatio][quality==='high'?1:0]
 const bytes=await this.client.generate({prompt,size,count:1,...(parent?{references}:{})})
 const meta=imageMetadata(bytes)
 if(meta.extension!=='webp')pixels(bytes)
 const original=await this.save(bytes,parent)
 const result={purpose,aspectRatio,count:1,images:[original]}
 if(!width||(width===original.width&&height===original.height))return result
 try{
 const output=await this.save(resize(bytes,width,height,fit),original)
 if(output.width!==width||output.height!==height)throw new Error()
 return {...result,images:[output],original}
 }catch{return {...result,warning:'未达到目标尺寸，仅交付模型原图。请勿自动重新生成。'}}
 }
}
