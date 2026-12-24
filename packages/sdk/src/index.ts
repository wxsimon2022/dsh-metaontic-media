export interface ClientOptions {
  readonly getToken: () => Promise<string>
}
export { testConnection } from './connection.js'
export { createImageClient } from './image/index.js'

export { createVideoClient } from './video/index.js'
