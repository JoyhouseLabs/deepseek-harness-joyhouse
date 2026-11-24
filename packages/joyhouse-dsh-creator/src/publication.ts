import { fail, object, text } from './contracts.ts';
import type { Project } from './contracts.ts';
import { contentKey } from './media-types.ts';
import { reviewed } from './workflow.ts';
import { experimentGaps } from './experiment.ts';
export const PUBLICATION_LIMITS={title:200,coverText:120,caption:5000,tags:500,pinnedComment:2000,closingLine:300} as const;
export type PublicationFields={ -readonly [K in keyof typeof PUBLICATION_LIMITS]:string };
export interface PublicationRevision extends PublicationFields {id:string;key:string;created:string;confirmed:boolean}
export function emptyPublication():PublicationFields {return {title:'',coverText:'',caption:'',tags:'',pinnedComment:'',closingLine:''};}
export function publicationFields(value:unknown):PublicationFields {const v=object(value),out=emptyPublication();for(const key of Object.keys(PUBLICATION_LIMITS) as (keyof PublicationFields)[])out[key]=text(v[key],PUBLICATION_LIMITS[key]);return out;}
export function publicationReady(p:Project):boolean {const v=p.publications?.at(-1);return reviewed(p)&&!!v?.title.trim()&&v.confirmed&&v.key===contentKey(p)&&(!p.series?.snapshot.episode.experiment||!experimentGaps(p.series.snapshot.episode.experiment).length);}
export function requirePublication(p:Project):PublicationRevision {if(!reviewed(p))fail('REVIEW_REQUIRED');if(p.series?.snapshot.episode.experiment&&experimentGaps(p.series.snapshot.episode.experiment).length)fail('EXPERIMENT_INCOMPLETE');if(!publicationReady(p))fail('PUBLICATION_REQUIRED');return p.publications!.at(-1)!;}
