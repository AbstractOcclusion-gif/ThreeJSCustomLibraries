import {families,describe} from './library.js';
import {findTypes,collections} from './catalogue.js';

// Baker is an export step. Its items already belong to the source families.
const labels={trees:'Tree',hedges:'Shrub',plants:'Plant',rocks:'Rock',diorama:'Diorama',terrain:'Terrain'};
const scenes=['diorama','terrain'];
const assets=Object.keys(labels).filter(id=>!scenes.includes(id));
export const sections=[
  ['Library',['all','star']],['Asset types',assets],
  ['Collections',Object.keys(collections)],['Scenes',scenes]
];
export function heading(id){
  const special={all:'All assets',star:'Favourites',diorama:'Dioramas'};
  return special[id]??collections[id]?.title??families[id].title;
}

const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
const membership=new Map();
for(const collection of Object.keys(collections)){
  for(const {type} of findTypes({collection})){
    if(!membership.has(type))membership.set(type,[]);
    membership.get(type).push(collection);
  }
}
export const cards=Object.keys(labels).flatMap((family,order)=>
  Object.keys(families[family].items).map(kind=>{
    const id=family+'/'+kind,groups=membership.get(id)??[];
    const {title,subtitle}=describe(family,{kind});
    const terms=normalize([title,subtitle,kind,heading(family),...groups.map(heading)].join(' '));
    return {id,family,kind,title,label:labels[family],order,groups,terms};
  }));

export function includesCard(card,group,favourites){
  if(group==='star')return favourites.has(card.id);
  if(group==='all')return assets.includes(card.family);
  return card.family===group||card.groups.includes(group);
}

export function results(group,favourites,search='',sort='type'){
  const query=normalize(search);
  return cards.filter(card=>query?card.terms.includes(query):includesCard(card,group,favourites))
    .sort((a,b)=>(sort==='type'?a.order-b.order:0)||
      (sort==='za'?-1:1)*a.title.localeCompare(b.title,'en'));
}

// Run the same kind transition as the editor (clipped box, current, cove, etc.).
export function cardRecipe({family,kind}){
  const owner=families[family],recipe=structuredClone(owner.defaults);
  if(kind!==recipe.kind){
    const previous=recipe.kind;
    recipe.kind=kind;
    owner.change(recipe,'kind',previous);
  }
  if(owner.items[kind].life){
    recipe.view='life';owner.change(recipe,'view');
  }
  if(family==='rocks')recipe.view='stone';
  return recipe;
}
