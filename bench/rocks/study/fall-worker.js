import {settle} from './settle.js';

self.onmessage=({data})=>{
  const result=settle(data);
  self.postMessage(result,result.frames.map(frame=>frame.buffer));
};
