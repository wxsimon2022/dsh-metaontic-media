import { studioTools } from '../system/studio.js'
import { videoTools } from '../video/index.js'
import { articleVersionTools } from '../article/versions.js'
import { historyTools } from '../system/history.js'
import { modelTools } from '../system/models.js'
import { mediaDeliverTool } from '../asset/deliver.js'
import { assetTools } from '../asset/index.js'
import {
  imageGenerateTool,
  imageEditTool,
  imageInspectTool,
} from '../image/index.js'
import { imageTaskTools } from '../image/tasks.js'
import { articleComposeTool } from '../article/index.js'
export { imageGenerateTool, imageEditTool, imageInspectTool }
export { articleComposeTool }
import { healthCheck } from '../health-check.js'
import { connectionTest } from '../connection-test.js'
export { healthCheck }

export const publicTools = Object.freeze([
  healthCheck,
  connectionTest,
  imageGenerateTool,
  imageEditTool,
  imageInspectTool,
  ...imageTaskTools,
  articleComposeTool,
  ...articleVersionTools,
  ...assetTools,
  ...modelTools,
  ...historyTools,
  mediaDeliverTool,
  ...videoTools,
  ...studioTools,
])
