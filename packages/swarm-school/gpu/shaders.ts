/** The programs' source, each with the constants and the shared part in front of it. */
import common from './wgsl/common.wgsl?raw';
import perturb from './wgsl/perturb.wgsl?raw';
import reset from './wgsl/reset.wgsl?raw';
import simulate from './wgsl/simulate.wgsl?raw';
import update from './wgsl/update.wgsl?raw';
import draw from './wgsl/draw.wgsl?raw';
import { constants } from './constants.ts';

const sources = { perturb, reset, simulate, update };
export type Program = keyof typeof sources;
export const PROGRAMS = Object.keys(sources) as Program[];
export const sourceOf = (program: Program, workgroup?: number): string => `${constants(workgroup)}\n${common}\n${sources[program]}`;
/** The one module that draws. */
export const drawingSource = (): string => `${constants()}\n${common}\n${draw}`;
