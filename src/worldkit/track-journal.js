// Renderer-independent bounded contact journal. Tracks are simulation-only.
// A renderer may catch up after remount; old entries beyond capacity are discarded.
export const TRACK_HISTORY_LIMIT=512;
export function createTrackJournal(capacity=TRACK_HISTORY_LIMIT){
 if(!Number.isInteger(capacity)||capacity<1||capacity>TRACK_HISTORY_LIMIT)throw Error('Invalid track history capacity');
 const entries=new Array(capacity);let sequence=0,count=0,epoch=0;
 return {
  append(contact){const mark=Object.freeze({...contact,sequence:++sequence});entries[(sequence-1)%capacity]=mark;count=Math.min(capacity,count+1);return mark.sequence;},
  read(after=0){const first=sequence-count+1,marks=[];for(let i=Math.max(first,after+1);i<=sequence;i++)marks.push(entries[(i-1)%capacity]);return {epoch,sequence,missed:after<first-1,marks};},
  clear(){entries.fill(undefined);count=0;epoch++;},
  get size(){return count;},get epoch(){return epoch;}
 };
}
