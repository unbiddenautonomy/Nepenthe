import { data } from '../lib/data.ts';
import { robots } from '../lib/listing.ts';
export const GET = () => new Response(robots(data));
