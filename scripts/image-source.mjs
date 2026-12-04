import { stat } from 'node:fs/promises';

export async function localImageAvailable(image) {
  if (!image) return false;
  if (!/^\/data\/images\/[a-zA-Z0-9][a-zA-Z0-9._-]*\.(png|jpe?g)$/.test(image)) throw new Error(`原图路径无效：${image}`);
  try {
    const info = await stat(new URL('..' + image, import.meta.url));
    return info.isFile() && info.size > 0;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}
