/** Render layer public API. */
export { GameCanvas } from './GameCanvas';
export type { CameraView, CameraViewRequest, ViewInsets } from './scene/CameraRig';
export { QUALITIES, QUALITY, detectQuality, isQuality, type Quality } from './quality';
export { PLAYER_COLORS, RESOURCE_COLORS } from './palette';
export { drawResourceIcon } from './icons';
export type { PiecesData } from './scene/Pieces';
export type { Pick, TargetSet } from './scene/Targets';
export { cityGeometry, playerColor, roofColor } from './geometry/pieces';
export type { RollFx } from './scene/RollFx';
export type { IntroEvents } from './scene/IntroFlight';
export { INTRO_SECONDS } from './intro';
