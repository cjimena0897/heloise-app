import { makeCameraVideos } from './camera.js';

export default async function globalSetup() {
  await makeCameraVideos();
}
