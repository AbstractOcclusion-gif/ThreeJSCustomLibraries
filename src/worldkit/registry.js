// Generic asset registry: runtime factories are registered by the host; documents contain only ids and parameters.
export function createAssetRegistry() {
  const entries=new Map();
  return {
    register({id,label,category,defaults={},fields=[],create}) {
      if(typeof id!=='string'||!id||entries.has(id)||typeof create!=='function')throw new Error('Invalid or duplicate asset '+id);
      entries.set(id,Object.freeze({id,label,category,defaults:Object.freeze({...defaults}),fields:Object.freeze(fields.map(f=>Object.freeze({...f}))),create}));return id;
    },
    list(){return [...entries.values()].map(({create,...entry})=>entry);},
    instantiate(asset,context){const entry=entries.get(asset.assetId);if(!entry)throw new Error('Unregistered asset '+asset.assetId);return entry.create({...entry.defaults,...asset.params},context,asset);}
  };
}
