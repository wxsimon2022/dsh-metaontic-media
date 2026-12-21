import type {MediaModelCapabilities} from './media-types.js'
import type {ImageRatio,ImageResolution} from './image.js'
export interface ImageModelDefinition{
 id:string
 displayName:string
 aliases:readonly string[]
 type:'image'
 enabled:boolean
 operations:readonly string[]
 capabilities:MediaModelCapabilities<'image',ImageRatio,ImageResolution>&{
 textToImage:boolean
 imageToImage:boolean
 multiImage:boolean
 supportedSizes:readonly string[]
 }
}
export interface PreferencesProvider{
 readImageModel():Promise<string|null>
 setImageModel(model:string|null):Promise<void>
}
export interface ModelSelection{
 model:string
 modelName:string
 modelSource:'explicit'|'user'|'system'
}
