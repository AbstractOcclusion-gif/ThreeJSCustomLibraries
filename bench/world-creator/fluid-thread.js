import {creatorLoop} from './fluid-worker.js'
const processBatch=creatorLoop((state,buffers)=>self.postMessage(state,buffers))
self.onmessage=event=>processBatch(event.data)
