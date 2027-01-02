import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {families,decode,encode,defaultLook} from './library.js';
import {cards,cardRecipe,results} from './shelf.js';
import {collections,sources} from './catalogue.js';
import {fromSource} from './baker/index.js';

test('one thumbnail and editable recipe per registered item, including scenes',()=>{
  const keys=Object.entries(families).filter(([id])=>id!=='baker')
    .flatMap(([id,owner])=>Object.keys(owner.items).map(kind=>id+'/'+kind));
  assert.deepEqual(cards.map(card=>card.id).sort(),keys.sort());
  for(const card of cards){
    const {family,kind}=card;
    const image=readFileSync(new URL('./thumb/'+family+'-'+kind+'.webp',import.meta.url));
    assert.equal(image.toString('ascii',8,12),'WEBP');
    const recipe=cardRecipe(card);
    assert.equal(recipe.kind,kind);
    assert.deepEqual(decode(encode(family,recipe,defaultLook)).recipe,recipe);
    if(Object.hasOwn(sources,family)){
      const exportRecipe=fromSource(family,recipe);
      assert.equal(exportRecipe.kind,kind);
      assert.ok(families.baker.validate(exportRecipe));
    }
    recipe.seed++;
    assert.notEqual(cardRecipe(card).seed,recipe.seed);
  }
});

test('collections, search and favourites return the same cards across views',()=>{
  const favourites=new Set(['rocks/schist','diorama/shallows']);
  for(const [id,collection] of Object.entries(collections)){
    assert.deepEqual(results(id,favourites).map(c=>c.id).sort(),[...collection.types].sort());
  }
  const schist=results('rocks',favourites).find(c=>c.kind==='schist');
  for(const group of ['star','all','shallows','pebbles'])assert.ok(results(group,favourites).includes(schist));
  const all=results('all',favourites);
  assert.equal(all.length,24);
  assert.equal(results('star',favourites).length,2);
  assert.equal(results('terrain',favourites).length+results('diorama',favourites).length,6);
  assert.deepEqual(results('all',favourites,'','za'),results('all',favourites,'','az').reverse());
  for(const search of [' BOULÉAU ','silver birch','Betula pendula']){
    assert.deepEqual(results('rocks',favourites,search).map(c=>c.id),['trees/birch']);
  }
  assert.deepEqual(results('all',favourites,'dry creek').map(c=>c.id),['terrain/playa']);
  assert.deepEqual(results('all',favourites,'missing entry'),[]);
});
