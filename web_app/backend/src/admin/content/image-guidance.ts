import { IMAGE_TYPES, LIMITS } from "./inspect.js";

const formats = Object.keys(IMAGE_TYPES).join("/");
const edgeGuidance = "Keep important text and faces away from the edges.";
const megabytes = (bytes: number) => bytes / (1024 * 1024);

export const PROMO_IMAGE_GUIDANCE = `4:5 portrait, recommended 1080×1350 px, ${formats}, up to ${megabytes(LIMITS.imageBytes)} MB. ${edgeGuidance}`;
export const COVER_IMAGE_GUIDANCE = `4:5 portrait, recommended 1080×1350 px (${LIMITS.cover.minWidth}–${LIMITS.cover.maxWidth} px wide), ${formats}, up to ${megabytes(LIMITS.coverBytes)} MB. ${edgeGuidance}`;
export const QUESTION_IMAGE_GUIDANCE = `4:3 landscape, recommended 1600×1200 px, ${formats}, up to ${megabytes(LIMITS.imageBytes)} MB. ${edgeGuidance}`;
export const CLUE_CARD_GUIDANCE = "Each clue card replaces the main picture, so include any context players still need on it.";
